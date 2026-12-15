import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { createApi } from './index.js';
import { createDatabase } from './prismaClient.js';
import { retryReceipts } from './sales.js';
import { retryMembershipNotices } from './membership.js';

const database = () => createDatabase(env.DATABASE_URL, { worker: true });
let server;

async function maintenance(bindings) {
  const db = createDatabase(bindings.DATABASE_URL, { worker: true });
  try {
    await retryReceipts(db, bindings);
    await retryMembershipNotices(db, bindings);
    await db.rateLimit.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  } finally {
    await db.$disconnect();
  }
}

export default {
  fetch(request, bindings, ctx) {
    server ??= httpServerHandler(createApi(database, {
      ...env,
      ...bindings,
      TRUST_CLOUDFLARE: 'true',
    }).listen(3000));
    const headers = new Headers(request.headers);
    headers.set('x-gov-origin', new URL(request.url).origin);
    return server.fetch(new Request(request, { headers }), bindings, ctx);
  },
  scheduled(_controller, bindings, ctx) {
    ctx.waitUntil(maintenance(bindings));
  },
};
