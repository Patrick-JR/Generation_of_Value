import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createApi } from '../server/index.js';
import { createDatabase } from '../server/prismaClient.js';
import { hashPassword } from '../server/passwords.js';

const enabled = process.env.GOV_INTEGRATION_TEST === '1';

test('Postgres-backed API syncs the site and accounts for verified payments', { skip: !enabled }, async t => {
  const db = createDatabase(process.env.DATABASE_URL);
  t.after(() => db.$disconnect());
  const email = 'ci-admin@example.test';
  const password = 'CI-only password 2026';
  const username = `ci-${Date.now()}`;
  await db.adminUser.create({ data: { username, email, password: await hashPassword(password) } });

  const env = {
    JWT_SECRET: 'test-secret-for-ci-never-in-production-2026',
    FLUTTERWAVE_SECRET_KEY: 'fake-ci-api-key',
    FLUTTERWAVE_WEBHOOK_SECRET: 'fake-ci-webhook-key',
    RESEND_API_KEY: 'fake-ci-email-key',
    EMAIL_FROM: 'GOV <orders@example.test>',
    PAYMENT_PROVIDER: 'flutterwave',
  };
  const original = globalThis.fetch;
  let gatewayOrder;
  let paymentAmount;
  const receipts = [];

  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (String(url) === 'https://api.flutterwave.com/v3/payments') {
      gatewayOrder = JSON.parse(options.body);
      return Promise.resolve(Response.json({ status: 'success', data: { link: 'https://checkout.flutterwave.com/pay/ci-order' } }));
    }
    if (String(url) === 'https://api.flutterwave.com/v3/transactions/123/verify') {
      return Promise.resolve(Response.json({ status: 'success', data: {
        id: 123, tx_ref: gatewayOrder.tx_ref, currency: 'ZMW',
        amount: paymentAmount ?? gatewayOrder.amount, status: 'successful',
      } }));
    }
    if (String(url) === 'https://api.resend.com/emails') {
      receipts.push({ ...JSON.parse(options.body), key: options.headers['Idempotency-Key'] });
      return Promise.resolve(Response.json({ id: 'receipt-ci' }));
    }
    return original(url, options);
  });

  const server = createApi(db, env).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let token;
  const request = (path, method = 'GET', body, headers = {}) => fetch(origin + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }), ...headers },
    ...(body && { body: JSON.stringify(body) }),
  });
  assert.equal((await request('/api/health')).status, 200);
  assert.equal((await request('/api/reports/sales.csv')).status, 401);
  assert.equal((await request('/api/unknown')).status, 404);

  const login = await request('/api/auth/login', 'POST', { username, password });
  assert.equal(login.status, 200);
  token = (await login.json()).token;
  const product = { name: 'CI stock', price: '45.50', sizes: 'M,L', colors: 'Gold', in_stock: true };
  const added = await request('/api/products', 'POST', product);
  assert.equal(added.status, 200);
  const { id } = await added.json();
  assert.equal((await request(`/api/products/${id}`, 'PUT', { ...product, price: '50.25' })).status, 200);
  const { products } = await (await request('/api/products')).json();
  assert.equal(products.find(item => item.id === id).price, 50.25);

  const started = await request('/api/orders', 'POST', {
    productId: id, quantity: 2, color: 'Gold', size: 'M', total: 1,
    customer: { name: 'CI customer', email: 'buyer@example.test', phone: '+260 970 000 001' },
  });
  assert.equal(started.status, 201);
  const order = await started.json();
  assert.equal(gatewayOrder.amount, 100.50);
  assert.equal(order.status, 'pending');

  const hook = { event: 'charge.completed', data: { id: 123 } };
  const signature = createHmac('sha256', env.FLUTTERWAVE_WEBHOOK_SECRET).update(JSON.stringify(hook)).digest('base64');
  assert.equal((await request('/api/payments/flutterwave/webhook', 'POST', hook)).status, 401);
  paymentAmount = 1;
  assert.equal((await request('/api/payments/flutterwave/webhook', 'POST', hook, { 'flutterwave-signature': signature })).status, 409);
  paymentAmount = undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await request('/api/payments/flutterwave/webhook', 'POST', hook, { 'flutterwave-signature': signature })).status, 200);
  }
  assert.equal(receipts.length, 1);
  assert.deepEqual(receipts[0].to, ['buyer@example.test']);
  const stats = await (await request('/api/dashboard/stats')).json();
  assert.equal(stats.stats.totalRevenue, 100.50);
  assert.equal(stats.stats.paidOrders, 1);

  const sales = await request('/api/reports/sales.csv?status=paid');
  assert.match(sales.headers.get('content-type'), /text\/csv/);
  assert.match(await sales.text(), /CI stock x 2/);
  assert.match(await (await request('/api/reports/customers.csv')).text(), /buyer@example\.test/);
  assert.equal((await request(`/api/orders/${order.id}/refund-records`, 'POST', { amount: 10 })).status, 200);

  const contact = await request('/api/contact', 'POST', { name: 'CI visitor', email: 'visitor@example.test', message: 'Hello' });
  assert.equal(contact.status, 200);
  assert.equal((await request('/api/products/' + id, 'DELETE')).status, 200);
  assert.match(await (await request('/api/reports/sales.csv')).text(), /CI stock x 2/);
});
