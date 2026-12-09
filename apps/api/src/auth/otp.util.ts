import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** Keyed hash with a domain prefix, so an OTP hash can never be confused with a captcha hash. */
export function keyedHash(domain: 'otp' | 'captcha', id: string, value: string, secret = process.env.JWT_ACCESS_SECRET ?? ''): string {
  return createHmac('sha256', secret).update(`${domain}:${id}:${value}`).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** 6-digit code from a cryptographically secure source. */
export const generateOtp = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

export function maskEmail(email: string): string {
  const [name, domain = ''] = email.split('@');
  const shown = name.slice(0, Math.min(2, name.length));
  return `${shown}${'*'.repeat(Math.max(1, name.length - shown.length))}@${domain}`;
}

export const loginKey = (restaurantCode: string, username: string) =>
  `${restaurantCode.trim().toLowerCase()}|${username.trim().toLowerCase()}`;

export const normalizeCaptcha = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
