import { PrismaClient } from '@prisma/client';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';

export function createDatabase(url, { worker = false } = {}) {
  if (!url) throw new Error('DATABASE_URL must be configured');
  return worker
    ? new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) })
    : new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}
