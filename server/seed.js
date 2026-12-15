import 'dotenv/config';
import { hashPassword } from './passwords.js';
import { createDatabase } from './prismaClient.js';
import { churchInfo, shopProducts } from '../src/data/content.js';
import { initialEvents, initialSlides } from '../src/data/initialContent.js';

const db = createDatabase(process.env.DATABASE_URL);
const { ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

try {
  if (ADMIN_USERNAME || ADMIN_EMAIL || ADMIN_PASSWORD) {
    if (!ADMIN_USERNAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 ||
        Buffer.byteLength(ADMIN_PASSWORD) > 72) throw new Error('Provide all admin fields and a password of 12–72 bytes.');
    const password = await hashPassword(ADMIN_PASSWORD);
    await db.adminUser.upsert({
      where: { username: ADMIN_USERNAME },
      update: { email: ADMIN_EMAIL.trim().toLowerCase(), password },
      create: { username: ADMIN_USERNAME, email: ADMIN_EMAIL.trim().toLowerCase(), password },
    });
  }

  if (process.argv.includes('--admin-only')) {
    if (!ADMIN_USERNAME) throw new Error('Admin credentials are required.');
  } else {
    const marker = 'gov-initial-content-v1';
    await db.$transaction(async tx => {
      const markerCount = await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(12136232) AS locked`;
      if (!markerCount[0].locked) throw new Error('Another seed operation is running.');
      const seeded = await tx.rateLimit.findUnique({ where: { key: marker } });
      if (seeded) return;
      await tx.setting.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1, churchName: churchInfo.name, email: churchInfo.email, phone: churchInfo.phone,
          address: 'Off Chitanda Road, opposite Hillside Primary School', serviceTimes: '09:00 AM to 12:00 PM',
          wordOfYear: churchInfo.wordOfYear, mission: churchInfo.mission },
      });
      if (!await tx.product.count()) {
        await tx.product.createMany({ data: shopProducts.map(product => ({
          name: product.name, description: product.description, price: product.price, category: product.category,
          sizes: product.sizes.join(','), colors: product.colors.join(','), image: product.image,
        })) });
      }
      if (!await tx.event.count()) {
        await tx.event.createMany({ data: initialEvents.map(event => ({
          title: event.title, date: event.date, time: event.time, location: event.location,
          description: event.description, category: event.category, highlight: event.highlight ? 1 : 0,
          past: Boolean(event.isPast),
          ...(event.hasDetails && { details: {
            hasDetails: true, theme: event.theme, dressCode: event.dressCode,
            themeScripture: event.themeScripture, activities: event.activities,
          } }),
        })) });
      }
      if (!await tx.carouselSlide.count()) {
        await tx.carouselSlide.createMany({ data: initialSlides.map((slide, index) => ({
          title: slide.title, subtitle: slide.subtitle, description: slide.description, orderNum: index + 1,
          ctaText: slide.primaryBtn.text, ctaLink: slide.primaryBtn.link,
          secondaryText: slide.secondaryBtn.text, secondaryLink: slide.secondaryBtn.link,
        })) });
      }
      await tx.rateLimit.create({ data: { key: marker, expiresAt: new Date('9999-01-01T00:00:00Z') } });
    });
  }
} finally {
  await db.$disconnect();
}
