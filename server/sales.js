import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { sendEmail } from './mail.js';

export const httpError = (status, message) => Object.assign(new Error(message), { status });
export const clean = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const minorUnits = value => Math.round(Number(value) * 100);
const CHARGE_URL = 'https://api.flutterwave.com/v3';

async function gatewayRequest(env, path, body) {
  if (!env.FLUTTERWAVE_SECRET_KEY) throw httpError(503, 'Online payment is unavailable.');
  const response = await fetch(CHARGE_URL + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env.FLUTTERWAVE_SECRET_KEY}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw httpError(502, 'The payment provider could not complete the request.');
  const result = await response.json();
  if (result.status !== 'success' || !result.data) throw httpError(502, 'The payment provider returned an unexpected result.');
  return result.data;
}

export function orderItems(order) {
  try {
    const items = JSON.parse(order.items || '[]');
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function createOrder(db, env, input, origin) {
  const name = clean(input.customer?.name);
  const phone = clean(input.customer?.phone, 40);
  const email = clean(input.customer?.email, 254).toLowerCase();
  const quantity = Number(input.quantity);
  const productId = Number(input.productId ?? input.product?.id);
  const color = clean(input.color);
  const size = clean(input.size);
  if (!name || !validEmail(email) || !/^[+\d\s()-]{7,25}$/.test(phone) ||
      !Number.isSafeInteger(productId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
    throw httpError(400, 'Enter a valid name, email, phone, product and quantity.');
  }
  const product = await db.product.findUnique({ where: { id: productId } });
  if (!product || !product.inStock) throw httpError(409, 'This product is unavailable.');
  const options = value => (value || '').split(',').map(entry => entry.trim()).filter(Boolean);
  if ((options(product.colors).length && !options(product.colors).includes(color)) ||
      (options(product.sizes).length && !options(product.sizes).includes(size))) {
    throw httpError(400, 'Select an available size and color.');
  }
  const totalMinor = minorUnits(product.price) * quantity;
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) throw httpError(409, 'This product has an invalid price.');

  const provider = env.PAYMENT_PROVIDER || 'manual';
  if (!['manual', 'flutterwave'].includes(provider)) throw httpError(503, 'Payment provider is unavailable.');
  if (provider === 'flutterwave' && (!env.FLUTTERWAVE_SECRET_KEY || !env.FLUTTERWAVE_WEBHOOK_SECRET)) {
    throw httpError(503, 'Online payment is unavailable.');
  }
  const paymentRef = `gov-${randomUUID()}`;
  const order = await db.order.create({
    data: {
      name, phone, email, totalMinor, provider, paymentRef,
      items: JSON.stringify([{ productId, name: product.name, size, color, quantity, unitMinor: minorUnits(product.price) }]),
    },
  });

  if (provider === 'manual') {
    const settings = await db.setting.findUnique({ where: { id: 1 } });
    const number = (settings?.phone || '').replace(/\D/g, '');
    const message = `GOV order #${order.id}\n${product.name} × ${quantity}\nSize: ${size}\nColor: ${color}\nTotal: K${(totalMinor / 100).toFixed(2)}\nName: ${name}`;
    return { id: order.id, status: order.status, provider, url: number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null };
  }

  const redirectUrl = new URL('/api/payments/flutterwave/return', env.PUBLIC_ORIGIN || origin);
  const result = await gatewayRequest(env, '/payments', {
    tx_ref: paymentRef,
    amount: totalMinor / 100,
    currency: 'ZMW',
    redirect_url: redirectUrl.href,
    payment_options: 'mobilemoneyzambia',
    customer: { email, name, phonenumber: phone },
    customizations: { title: 'GOV Shop', description: `Order #${order.id}` },
  });
  const checkout = new URL(result.link);
  if (checkout.protocol !== 'https:' || !checkout.hostname.endsWith('.flutterwave.com')) {
    throw httpError(502, 'The payment provider returned an invalid checkout link.');
  }
  return { id: order.id, status: order.status, provider, url: checkout.href };
}

export function validFlutterwaveSignature(raw, signature, secret) {
  if (!secret || !signature || !raw) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('base64'));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function verifyFlutterwave(db, env, transactionId) {
  if (!/^\d+$/.test(String(transactionId))) throw httpError(400, 'Invalid payment reference.');
  const payment = await gatewayRequest(env, `/transactions/${transactionId}/verify`);
  const order = await db.order.findUnique({ where: { paymentRef: String(payment.tx_ref) } });
  if (!order || order.provider !== 'flutterwave') return null;
  if (payment.status !== 'successful') return order;
  if (payment.currency !== 'ZMW' || minorUnits(payment.amount) !== order.totalMinor) {
    throw httpError(409, 'The payment does not match the order.');
  }
  return markPaid(db, order.id, 'flutterwave', String(payment.id));
}

export async function markPaid(db, id, provider, providerId) {
  await db.order.updateMany({
    where: { id, provider, status: 'pending', paidAt: null },
    data: { status: 'paid', paidAt: new Date(), providerId },
  });
  const order = await db.order.findUnique({ where: { id } });
  if (!order || order.provider !== provider || !order.paidAt || order.providerId !== providerId) {
    throw httpError(409, 'This order cannot be marked paid.');
  }
  return order;
}

export async function sendReceipt(db, env, order) {
  if (!order?.paidAt || !order.email || order.receiptSentAt || order.status !== 'paid') return;
  const items = orderItems(order).map(item => `${item.name} × ${item.quantity}`).join('\n');
  const amount = (order.totalMinor / 100).toFixed(2);
  const instructions = env.PICKUP_INSTRUCTIONS || 'The GOV team will contact you to arrange collection.';
  const message = `Thank you for shopping with Generation of Value!\n\nOrder #${order.id}\n${items}\nAmount paid: K${amount}\n\n${instructions}`;
  const receiptEmailId = await sendEmail(env, order.email, `GOV order #${order.id} — payment received`, message, `gov-order-${order.id}-receipt`);
  await db.order.updateMany({
    where: { id: order.id, receiptSentAt: null },
    data: { receiptSentAt: new Date(), receiptEmailId },
  });
}

export async function retryReceipts(db, env) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return;
  const orders = await db.order.findMany({
    where: { status: 'paid', email: { not: null }, receiptSentAt: null, paidAt: { gte: new Date(Date.now() - 23 * 3600_000) } },
    orderBy: { paidAt: 'asc' },
    take: 25,
  });
  for (const order of orders) {
    try {
      await sendReceipt(db, env, order);
    } catch {
      console.error('GOV receipt delivery failed for order', order.id);
    }
  }
}

function reportDay(value, end = false) {
  if (!value) return undefined;
  const day = new Date(`${value}T00:00:00+02:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(day.getTime()) ||
      new Date(day.getTime() + 7200_000).toISOString().slice(0, 10) !== value) throw httpError(400, 'Invalid date filter.');
  return end ? new Date(day.getTime() + 86400_000) : day;
}

export function orderFilter(query) {
  const { from, to, status } = query;
  if (from && to && from > to) throw httpError(400, 'The start date must precede the end date.');
  if (status && !['pending', 'paid', 'refunded'].includes(status)) throw httpError(400, 'Invalid order status.');
  const range = { ...(from && { gte: reportDay(from) }), ...(to && { lt: reportDay(to, true) }) };
  return {
    ...(status && { status }),
    ...((from || to) && { OR: [{ paidAt: range }, { paidAt: null, createdAt: range }] }),
  };
}

export function summarizeSales(orders) {
  return orders.reduce((total, order) => {
    if (order.paidAt) {
      total.grossMinor += order.totalMinor || 0;
      total.refundedMinor += order.refundedMinor || 0;
      total.paidOrders++;
    } else if (order.status === 'pending') total.pendingOrders++;
    return total;
  }, { grossMinor: 0, refundedMinor: 0, paidOrders: 0, pendingOrders: 0 });
}

export function csv(rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@])/u.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function salesCsv(orders) {
  return csv([
    ['Order ID', 'Customer', 'Email', 'Phone', 'Items', 'Amount ZMW', 'Refunded ZMW', 'Status', 'Provider', 'Reference', 'Placed', 'Paid'],
    ...orders.map(order => [order.id, order.name, order.email, order.phone,
      orderItems(order).map(item => `${item.name} x ${item.quantity}`).join('; '),
      order.totalMinor == null ? order.total : order.totalMinor / 100, (order.refundedMinor || 0) / 100,
      order.status, order.provider, order.providerId || order.paymentRef,
      order.createdAt.toISOString(), order.paidAt?.toISOString()]),
  ]);
}

export function customersCsv(orders) {
  const customers = new Map();
  for (const order of orders) {
    const key = order.email?.toLowerCase() || order.phone?.replace(/\D/g, '') || order.id;
    const entry = customers.get(key) || { name: order.name, email: order.email, phone: order.phone, paid: 0, spent: 0 };
    if (order.paidAt) {
      entry.paid++;
      entry.spent += (order.totalMinor || 0) - (order.refundedMinor || 0);
    }
    customers.set(key, entry);
  }
  return csv([
    ['Customer', 'Email', 'Phone', 'Paid orders', 'Net spent ZMW'],
    ...Array.from(customers.values(), row => [row.name, row.email, row.phone, row.paid, row.spent / 100]),
  ]);
}
