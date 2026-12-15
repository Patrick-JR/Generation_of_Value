import { sendEmail } from './mail.js';
import { clean, httpError, validEmail } from './sales.js';
import { ageRanges, referralOptions } from '../src/data/membership.js';
import { ministries } from '../src/data/content.js';

const RETRY_WINDOW = 23 * 60 * 60 * 1000;
const phonePattern = /^\+?[0-9][0-9 ()-]{5,23}[0-9]$/;

export function applicationData(input) {
  const data = {
    name: clean(input.fullName, 120), phone: clean(input.phone, 25),
    email: clean(input.email, 254).toLowerCase(), age: clean(input.ageRange, 10),
    location: clean(input.location, 100) || null, department: clean(input.ministryInterest, 100) || null,
    referral: clean(input.hearAboutUs, 100) || null, message: clean(input.message, 800) || null,
    applicationKey: clean(input.applicationKey, 36),
  };
  if (!data.name || !phonePattern.test(data.phone) || !validEmail(data.email) || !ageRanges.includes(data.age)) {
    throw httpError(400, 'Enter your full name, phone, email and age range.');
  }
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(data.applicationKey)) {
    throw httpError(400, 'Refresh the form and try again.');
  }
  if (data.department && data.department !== 'No preference' && !ministries.some(row => row.name === data.department)) {
    throw httpError(400, 'Choose a listed department.');
  }
  if (data.referral && !referralOptions.includes(data.referral)) throw httpError(400, 'Choose a listed referral source.');

  if (data.age === '13-17') {
    data.guardianName = clean(input.guardianName, 120);
    data.guardianPhone = clean(input.guardianPhone, 25);
    if (!data.guardianName || !phonePattern.test(data.guardianPhone)) {
      throw httpError(400, 'Enter a parent or guardian’s name and valid phone number.');
    }
  }
  return data;
}

export async function registerMember(db, input) {
  const data = applicationData(input);
  const member = await db.membership.upsert({
    where: { applicationKey: data.applicationKey },
    update: {},
    create: data,
  });
  if (member.email !== data.email || member.name !== data.name) throw httpError(409, 'Start a new application to change these details.');
  return member;
}

export async function approveMember(db, id) {
  const current = await db.membership.findUnique({ where: { id } });
  if (!current || current.status === 'contact') throw httpError(404, 'Membership application not found.');
  if (!validEmail(current.email || '')) throw httpError(409, 'This application needs a valid email before approval.');
  await db.membership.updateMany({
    where: { id, status: { not: 'contact' }, membershipNumber: null },
    data: { status: 'approved', approvedAt: new Date(), membershipNumber: `GOV-Y-${String(id).padStart(6, '0')}` },
  });
  return db.membership.findUniqueOrThrow({ where: { id } });
}

const notices = [
  {
    type: 'application', started: 'registrationEmailStartedAt', sent: 'registrationEmailSentAt',
    shouldSend: member => Boolean(member.applicationKey),
    subject: 'GOV youth membership application received',
    body: member => `Hi ${member.name},\n\nThank you for registering for GOV youth membership. Our team is reviewing your application. We’ll email you when it is approved.\n\nGeneration of Value\nPraise Christian Centre Matero`,
  },
  {
    type: 'approval', started: 'approvalEmailStartedAt', sent: 'approvalEmailSentAt',
    shouldSend: member => member.status === 'approved' && Boolean(member.membershipNumber),
    subject: 'Your GOV youth membership has been approved',
    body: member => `Hi ${member.name},\n\nYour application has been approved. You are officially a GOV youth member!\n\nName: ${member.name}\nYouth membership ID: ${member.membershipNumber}\n\nWelcome to Generation of Value at Praise Christian Centre Matero.`,
  },
];

export async function sendMembershipNotices(db, env, id) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return;
  for (const notice of notices) {
    let member = await db.membership.findUnique({ where: { id } });
    if (!member?.email || member[notice.sent] || !notice.shouldSend(member)) continue;
    if (!member[notice.started]) {
      await db.membership.updateMany({ where: { id, [notice.started]: null }, data: { [notice.started]: new Date() } });
      member = await db.membership.findUnique({ where: { id } });
    }
    if (!member || member[notice.sent] || !notice.shouldSend(member) ||
        Date.now() - member[notice.started].getTime() > RETRY_WINDOW) continue;
    try {
      await sendEmail(env, member.email, notice.subject, notice.body(member), `gov-membership-${id}-${notice.type}`);
      await db.membership.updateMany({ where: { id, [notice.sent]: null }, data: { [notice.sent]: new Date() } });
    } catch {
      console.error('GOV membership email pending for application', id, notice.type);
    }
  }
}

export async function retryMembershipNotices(db, env) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return;
  const since = new Date(Date.now() - RETRY_WINDOW);
  const members = await db.membership.findMany({
    select: { id: true },
    where: {
      email: { not: null },
      OR: notices.map(notice => ({
        [notice.sent]: null,
        OR: [{ [notice.started]: null }, { [notice.started]: { gte: since } }],
        ...(notice.type === 'application' ? { applicationKey: { not: null } } : { status: 'approved', membershipNumber: { not: null } }),
      })),
    },
    orderBy: { id: 'asc' },
    take: 25,
  });
  for (const member of members) await sendMembershipNotices(db, env, member.id);
}
