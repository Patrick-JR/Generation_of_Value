import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApi } from './index.js';
import { createDatabase } from './prismaClient.js';

const prisma = createDatabase(process.env.DATABASE_URL);
const app = createApi(prisma, process.env);
if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
app.listen(process.env.PORT || 3000, '0.0.0.0');
