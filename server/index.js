import express from 'express';
import { hashPassword, matchesPassword } from './passwords.js';
import jwt from 'jsonwebtoken';
import { createHash, createHmac, randomInt } from 'node:crypto';
import { sendEmail } from './mail.js';
import { approveMember, registerMember, sendMembershipNotices } from './membership.js';
import {
  clean, createOrder, customersCsv, httpError, markPaid, minorUnits, orderFilter, orderItems,
  salesCsv, sendReceipt, summarizeSales, validEmail, validFlutterwaveSignature, verifyFlutterwave,
} from './sales.js';

function productData(input) {
  const name = clean(input.name);
  const price = Number(input.price);
  if (!name || !Number.isFinite(price) || price <= 0 || price > 1000000) throw httpError(400, 'Enter a valid name and price.');
  return {
    name, price: minorUnits(price) / 100, description: clean(input.description, 4000),
    category: clean(input.category), sizes: clean(input.sizes), colors: clean(input.colors),
    image: clean(input.image), inStock: input.in_stock === false || input.in_stock === 0 ? 0 : 1,
  };
}

function eventData(input) {
  if (!clean(input.title) || !clean(input.date)) throw httpError(400, 'Enter the event title and date.');
  return {
    title: clean(input.title), date: clean(input.date), description: clean(input.description, 4000),
    time: clean(input.time), location: clean(input.location), category: clean(input.category),
    highlight: input.highlight ? 1 : 0,
  };
}

export function createApi(database, env) {
  const app = express();
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  if (env.TRUST_CLOUDFLARE === 'true') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use((req, res, next) => {
    req.db = typeof database === 'function' ? database() : database;
    if (typeof database === 'function') res.once('finish', () => {
      req.db.$disconnect().catch(() => console.error('GOV database disconnect failed'));
    });
    next();
  });
  app.use(express.json({
    limit: '32kb',
    verify(req, _res, buffer) { req.rawBody = buffer; },
  }));

  const identify = req => {
    try {
      const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
      return token && jwt.verify(token, env.JWT_SECRET, { algorithm: 'HS256', algorithms: ['HS256'], issuer: 'gov' });
    } catch {
      return null;
    }
  };

  const authenticate = (req, res, next) => {
    const session = identify(req);
    if (!session?.id) return res.status(401).json({ error: 'Sign in again to continue.' });
    req.adminId = session.id;
    next();
  };

  const limit = (scope, max, seconds) => async (req, res, next) => {
    const source = env.TRUST_CLOUDFLARE === 'true' ? (req.get('cf-connecting-ip') || req.ip) : req.ip;
    const actor = createHash('sha256').update(String(source)).digest('hex');
    const now = Date.now();
    const slot = Math.floor(now / (seconds * 1000));
    const window = await req.db.rateLimit.upsert({
      where: { key: `${scope}:${actor}:${slot}` },
      create: { key: `${scope}:${actor}:${slot}`, expiresAt: new Date((slot + 1) * seconds * 1000) },
      update: { hits: { increment: 1 } },
    });
    if (window.hits > max) return res.status(429).json({ error: 'Too many requests. Try again later.' });
    next();
  };

  const queueReceipt = async (db, order) => {
    try {
      await sendReceipt(db, env, order);
    } catch {
      console.error('GOV receipt delivery failed for order', order?.id);
    }
  };

  app.post('/api/auth/login', limit('login', 8, 600), async (req, res) => {
    const username = clean(req.body.username);
    const password = clean(req.body.password, 200);
    if (!username || !password) throw httpError(400, 'Enter your username and password.');
    const user = await req.db.adminUser.findUnique({ where: { username } });
    if (!user || !(await matchesPassword(password, user.password))) throw httpError(401, 'Invalid credentials.');
    res.json({ token: jwt.sign({ id: user.id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '8h', issuer: 'gov' }) });
  });

  const codeDigest = (email, code) => createHmac('sha256', env.JWT_SECRET).update(`${email}:${code}`).digest('hex');

  app.post('/api/auth/forgot-password', limit('reset-send', 4, 900), async (req, res) => {
    const email = clean(req.body.email, 254).toLowerCase();
    const user = validEmail(email) && await req.db.adminUser.findFirst({ where: { email } });
    if (user) {
      const code = String(randomInt(100000, 1000000));
      const record = await req.db.passwordResetCode.create({
        data: { email, code: codeDigest(email, code), expiresAt: new Date(Date.now() + 15 * 60_000) },
      });
      try {
        await sendEmail(env, email, 'GOV admin password reset', `Your GOV reset code is ${code}. It expires in 15 minutes.`);
      } catch {
        await req.db.passwordResetCode.delete({ where: { id: record.id } });
        console.error('GOV reset email delivery failed');
      }
    }
    res.json({ message: 'If that email is registered, a reset code will be sent.' });
  });

  app.post('/api/auth/verify-reset-code', limit('reset-verify', 8, 900), async (req, res) => {
    const email = clean(req.body.email, 254).toLowerCase();
    const code = clean(req.body.code);
    const password = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    if (!validEmail(email) || !/^\d{6}$/.test(code) || password.length < 12 || Buffer.byteLength(password) > 72) {
      throw httpError(400, 'Enter a valid reset code and a password of at least 12 characters (maximum 72 bytes).');
    }
    const hash = await hashPassword(password);
    const rows = await req.db.$queryRaw`
      WITH reset AS (
        UPDATE "password_reset_codes" SET "used" = 1
        WHERE id = (SELECT id FROM "password_reset_codes"
          WHERE email = ${email} AND code = ${codeDigest(email, code)} AND used = 0 AND "expires_at" > NOW()
          ORDER BY id DESC LIMIT 1)
        AND used = 0 RETURNING email
      )
      UPDATE "admin_users" SET password = ${hash} FROM reset WHERE "admin_users".email = reset.email
      RETURNING "admin_users".id
    `;
    if (!rows.length) throw httpError(400, 'Invalid or expired code.');
    res.json({ message: 'Password reset successfully.' });
  });

  app.get('/api/auth/me', authenticate, async (req, res) => {
    const user = await req.db.adminUser.findUnique({
      where: { id: req.adminId }, select: { id: true, username: true, email: true },
    });
    if (!user) return res.sendStatus(404);
    res.json(user);
  });

  app.get('/api/dashboard/stats', authenticate, async (req, res) => {
    const where = orderFilter(req.query);
    const [memberships, pendingMemberships, products, activeEvents, recent, orders, memberDates] = await Promise.all([
      req.db.membership.count({ where: { status: { not: 'contact' } } }),
      req.db.membership.count({ where: { status: 'pending' } }),
      req.db.product.count(),
      req.db.event.count(),
      req.db.membership.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
      req.db.order.findMany({ where }),
      req.db.membership.findMany({ where: { status: { not: 'contact' } }, select: { createdAt: true } }),
    ]);
    const sales = summarizeSales(orders);
    const monthKey = date => new Date(date.getTime() + 7200_000).toISOString().slice(0, 7);
    const today = new Date(Date.now() + 7200_000);
    const lastMonth = req.query.to ? new Date(req.query.to + 'T12:00:00Z') : today;
    const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(lastMonth.getUTCFullYear(), lastMonth.getUTCMonth() + i - 5, 1)).toISOString().slice(0, 7));
    const popularity = new Map();
    for (const order of orders.filter(row => row.paidAt && row.status !== 'refunded')) {
      for (const item of orderItems(order)) {
        popularity.set(item.name, (popularity.get(item.name) || 0) + item.quantity);
      }
    }
    res.json({
      stats: { memberships, pendingMemberships, products, events: activeEvents, totalOrders: orders.length,
        pendingOrders: sales.pendingOrders, paidOrders: sales.paidOrders, totalRevenue: sales.grossMinor / 100,
        refunded: sales.refundedMinor / 100 },
      membershipByMonth: months.map(month => ({ month, count: memberDates.filter(row => monthKey(row.createdAt) === month).length })),
      ordersByMonth: months.map(month => ({
        month, revenue: summarizeSales(orders.filter(row => row.paidAt && monthKey(row.paidAt) === month)).grossMinor / 100,
      })),
      recentMemberships: recent.map(row => ({ ...row, full_name: row.name, created_at: row.createdAt })),
      popularProducts: [...popularity].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([name, sold], index) => ({ id: index, name, sold, order_count: sold })),
    });
  });
// ==================== MEMBERSHIP ROUTES ====================
app.get('/api/memberships', authenticate, async (req, res) => {
  const memberships = await req.db.membership.findMany({ where: { status: { not: 'contact' } }, orderBy: { createdAt: 'desc' } });
  const mapped = memberships.map(m => ({
    ...m,
    full_name: m.name || m.full_name || '',
    age_range: m.age || m.age_range || '',
    created_at: m.createdAt || m.created_at || new Date().toISOString()
  }));
  res.json({ memberships: mapped, success: true });
});
app.put('/api/memberships/:id', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw httpError(400, 'Invalid application ID.');
  if (req.body.status === 'approved') {
    await approveMember(req.db, id);
    await sendMembershipNotices(req.db, env, id);
    const member = await req.db.membership.findUniqueOrThrow({ where: { id } });
    return res.json({ success: true, member });
  }
  if (!['pending', 'contacted'].includes(req.body.status)) throw httpError(400, 'Invalid application status.');
  const result = await req.db.membership.updateMany({
    where: { id, status: { in: ['pending', 'contacted'] }, membershipNumber: null },
    data: { status: req.body.status },
  });
  if (!result.count) throw httpError(409, 'This application cannot be updated.');
  return res.json({ success: true });
});
app.delete('/api/memberships/:id', authenticate, async (req, res) => {
  await req.db.membership.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
});

// ==================== PRODUCTS ROUTES ====================
app.get('/api/products', async (req, res) => {
  const products = await req.db.product.findMany({ orderBy: { id: 'asc' } });
  const mapped = products.map(p => ({
    ...p,
    in_stock: p.inStock ?? 1,
    created_at: p.createdAt || p.created_at || new Date().toISOString()
  }));
  res.json({ products: mapped, success: true });
});
app.post('/api/products', authenticate, async (req, res) => {
  const data = productData(req.body);
  const product = await req.db.product.create({ data });
  res.json(product);
});
app.put('/api/products/:id', authenticate, async (req, res) => {
  const data = productData(req.body);
  await req.db.product.update({
    where: { id: Number(req.params.id) },
    data
  });
  res.json({ success: true });
});
app.delete('/api/products/:id', authenticate, async (req, res) => {
  await req.db.product.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
});

// ==================== EVENTS ROUTES ====================
app.get('/api/events', async (req, res) => {
  const events = await req.db.event.findMany({ orderBy: { id: 'asc' } });
  const mapped = events.map(e => ({
    ...e,
    ...e.details,
    isPast: e.past || (Number.isFinite(Date.parse(e.date)) && new Date(e.date).getTime() < Date.now() - 86400_000),
    created_at: e.createdAt || e.created_at || new Date().toISOString()
  }));
  res.json({ events: mapped, success: true });
});
app.post('/api/events', authenticate, async (req, res) => {
  const data = eventData(req.body);
  const event = await req.db.event.create({ data });
  res.json(event);
});
app.put('/api/events/:id', authenticate, async (req, res) => {
  const data = eventData(req.body);
  await req.db.event.update({
    where: { id: Number(req.params.id) },
    data
  });
  res.json({ success: true });
});
app.delete('/api/events/:id', authenticate, async (req, res) => {
  await req.db.event.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
});


app.get('/api/orders', authenticate, async (req, res) => {
  const orders = await req.db.order.findMany({ where: orderFilter(req.query), orderBy: { createdAt: 'desc' } });
  res.json({ orders: orders.map(order => ({
    id: order.id, customer_name: order.name, customer_phone: order.phone, email: order.email,
    total_amount: order.totalMinor == null ? order.total : order.totalMinor / 100,
    refunded_amount: order.refundedMinor / 100, status: order.status, items: orderItems(order),
    created_at: order.createdAt, paid_at: order.paidAt, provider: order.provider,
    receipt_sent_at: order.receiptSentAt,
  })), success: true });
});
app.post('/api/orders', limit('order', 25, 600), async (req, res) => {
  const origin = env.TRUST_CLOUDFLARE === 'true' ? req.get('x-gov-origin') : `${req.protocol}://${req.get('host')}`;
  res.status(201).json(await createOrder(req.db, env, req.body, origin));
});
app.post('/api/orders/:id/paid', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  const order = await markPaid(req.db, id, 'manual', `manual-${id}`);
  await queueReceipt(req.db, order);
  res.json({ success: true });
});
app.post('/api/orders/:id/refund-records', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  const amount = Number(req.body.amount);
  const refundedMinor = minorUnits(amount);
  const order = await req.db.order.findUnique({ where: { id } });
  if (!order?.paidAt || !Number.isSafeInteger(refundedMinor) || amount <= 0 ||
      refundedMinor < order.refundedMinor || refundedMinor > order.totalMinor) {
    throw httpError(400, 'Enter the cumulative refunded amount, up to the amount paid.');
  }
  const result = await req.db.order.updateMany({
    where: { id, refundedMinor: order.refundedMinor },
    data: { refundedMinor, status: refundedMinor === order.totalMinor ? 'refunded' : 'paid' },
  });
  if (!result.count) throw httpError(409, 'The refund record changed. Reload and try again.');
  res.json({ success: true });
});
for (const [name, exportRows] of [['sales', salesCsv], ['customers', customersCsv]]) {
  app.get(`/api/reports/${name}.csv`, authenticate, async (req, res) => {
    const orders = await req.db.order.findMany({ where: orderFilter(req.query), orderBy: { createdAt: 'desc' } });
    res.attachment(`gov-${name}.csv`).type('text/csv').send(exportRows(orders));
  });
}
app.get('/api/checkout', (_req, res) => res.json({ provider: env.PAYMENT_PROVIDER || 'manual' }));
app.post('/api/payments/flutterwave/webhook', async (req, res) => {
  if (!validFlutterwaveSignature(req.rawBody, req.get('flutterwave-signature'), env.FLUTTERWAVE_WEBHOOK_SECRET)) {
    return res.sendStatus(401);
  }
  if (req.body.event === 'charge.completed' && req.body.data?.id) {
    await queueReceipt(req.db, await verifyFlutterwave(req.db, env, req.body.data.id));
  }
  return res.sendStatus(200);
});
app.get('/api/payments/flutterwave/return', limit('payment-return', 30, 300), async (req, res) => {
  let status = 'pending';
  if (req.query.transaction_id) {
    const order = await verifyFlutterwave(req.db, env, req.query.transaction_id);
    if (order?.paidAt) {
      status = 'paid';
      await queueReceipt(req.db, order);
    }
  }
  res.redirect(303, `/shop?payment=${status}`);
});

// ==================== SETTINGS ROUTES ====================
app.get('/api/settings', async (req, res) => {
  const settings = await req.db.setting.findUnique({ where: { id: 1 } });
  res.json({ settings: settings ? {
    ...settings, church_name: settings.churchName, service_time: settings.serviceTimes,
    word_of_year: settings.wordOfYear,
  } : {} });
});
app.put('/api/settings', authenticate, async (req, res) => {
  const { church_name, tagline, address, phone, email, whatsapp, service_time, declaration, vision, mission, word_of_year } = req.body;
  await req.db.setting.upsert({
    where: { id: 1 },
    update: { churchName: church_name, tagline, address, phone, email, whatsapp, serviceTimes: service_time, declaration, vision, mission, wordOfYear: word_of_year },
    create: { id: 1, churchName: church_name, tagline, address, phone, email, whatsapp, serviceTimes: service_time, declaration, vision, mission, wordOfYear: word_of_year }
  });
  res.json({ success: true });
});

// ==================== CAROUSEL ROUTES ====================
app.get('/api/carousel', async (req, res) => {
  if (req.query.all === '1' && !identify(req)) return res.sendStatus(401);
  const slides = await req.db.carouselSlide.findMany({ where: req.query.all === '1' ? {} : { active: 1 }, orderBy: { orderNum: 'asc' } });
  const mapped = slides.map(s => ({
    ...s,
    cta_text: s.ctaText || s.cta_text || '',
    cta_link: s.ctaLink || s.cta_link || '',
    order_num: s.orderNum
  }));
  res.json({ slides: mapped, success: true });
});
app.put('/api/carousel/:id', authenticate, async (req, res) => {
  const { title, subtitle, description, cta_text, cta_link, secondaryText, secondaryLink, active } = req.body;
  const safeLink = value => typeof value === 'string' && /^\/(?![\/\\])/.test(value);
  if (!clean(title) || (cta_link && !safeLink(cta_link)) || (secondaryLink && !safeLink(secondaryLink))) {
    throw httpError(400, 'Provide a title and valid site-relative links.');
  }
  await req.db.carouselSlide.update({
    where: { id: Number(req.params.id) },
    data: { title, subtitle, description, ctaText: cta_text, ctaLink: cta_link, secondaryText, secondaryLink,
      ...(typeof active === 'boolean' && { active: active ? 1 : 0 }) },
  });
  res.json({ success: true });
});

  app.post('/api/membership', limit('membership', 10, 600), async (req, res) => {
    const member = await registerMember(req.db, req.body);
    await sendMembershipNotices(req.db, env, member.id);
    res.status(201).json({ success: true });
  });

  for (const [type, subject] of [['contact', 'New GOV contact message'],
    ['mystery', 'New anonymous GOV note'], ['feedback', 'New GOV feedback']]) {
    app.post(`/api/${type}`, limit(type, 10, 600), async (req, res) => {
      const { message, name, email, phone } = req.body;
      const anonymous = type === 'mystery' || type === 'feedback';
      const text = clean(message, 10000);
      if (!text) throw httpError(400, 'Enter a message.');
      if (!anonymous && (!clean(name) || (email && !validEmail(clean(email, 254))))) {
        throw httpError(400, 'Enter a valid name and email.');
      }
      const settings = await req.db.setting.findUnique({ where: { id: 1 } });
      const recipient = settings?.email || env.MINISTRY_EMAIL;
      const body = anonymous ? text : [
        `Name: ${clean(name)}`, `Email: ${clean(email, 254)}`, `Phone: ${clean(phone, 40)}`,
        clean(req.body.subject), text,
      ].filter(Boolean).join('\n');
      try {
        await sendEmail(env, recipient, subject, body);
      } catch {
        throw httpError(503, 'The message could not be sent. Please try again later.');
      }
      if (!anonymous) {
        await req.db.membership.create({
          data: { name: clean(name), email: clean(email, 254) || null, phone: clean(phone, 40) || null,
            message: text, status: 'contact' },
        });
      }
      res.json({ success: true });
    });
  }

  app.get('/api/health', async (req, res) => {
    await req.db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = new URL(env.PUBLIC_ORIGIN || req.get('x-gov-origin') || `${req.protocol}://${req.get('host')}`).origin;
    const urls = ['', 'about', 'leadership', 'events', 'voice', 'contact', 'shop', 'members']
      .map(path => `<url><loc>${new URL('/' + path, origin).href}</loc></url>`).join('');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.use((error, _req, res, _next) => {
    const status = error.code === 'P2025' ? 404 : (error.status || 500);
    if (status >= 500) console.error('GOV API error', error.code || error.name);
    res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again later.' : error.message });
  });
  return app;
}
