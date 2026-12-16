import { config } from './config';

export const USERNAME_RE = /^[a-z0-9._@-]{3,64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const normalizeUsername = (u) => String(u ?? '').trim().toLowerCase();

export function isValidUsername(u) {
  const n = normalizeUsername(u);
  return USERNAME_RE.test(n) && (!n.includes('@') || EMAIL_RE.test(n));
}

/** Supabase Auth needs an email; a plain username maps to a synthetic internal address. */
export function toAuthEmail(u) {
  const n = normalizeUsername(u);
  return n.includes('@') ? n : `${n}@${config.authEmailDomain}`;
}

export function passwordProblem(p) {
  if (!p || p.length < 8) return 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร';
  if (p.length > 72) return 'รหัสผ่านยาวเกิน 72 ตัวอักษร';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข';
  return null;
}
