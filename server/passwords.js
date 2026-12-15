import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { promisify } from 'node:util';

const rounds = 600000;
const pbkdf2Async = promisify(pbkdf2);
const derive = (password, salt) => pbkdf2Async(password, salt, rounds, 32, 'sha256');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `pbkdf2:${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

export async function matchesPassword(password, stored) {
  if (!stored.startsWith('pbkdf2:')) return bcrypt.compare(password, stored);
  const [, salt, hash] = stored.split(':');
  if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{64}$/.test(hash)) return false;
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex')), Buffer.from(hash, 'hex'));
}
