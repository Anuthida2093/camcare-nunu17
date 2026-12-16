import { createClient } from '@supabase/supabase-js';
import readline from 'node:readline';

export const USERNAME_RE = /^[a-z0-9._@-]{3,64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function env(name) {
  const v = process.env[name];
  if (!v) { console.error(`Missing ${name} (copy scripts/.env.example to scripts/.env)`); process.exit(1); }
  return v;
}

export function adminClient() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const authDomain = () => process.env.AUTH_EMAIL_DOMAIN || 'users.camcare.internal';
export const normalizeUsername = (u) => String(u ?? '').trim().toLowerCase();
export const isValidUsername = (u) => USERNAME_RE.test(u) && (!u.includes('@') || EMAIL_RE.test(u));
export const toAuthEmail = (u) => (u.includes('@') ? u : `${u}@${authDomain()}`);

export function randomPassword(len = 14) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  const p = Array.from(buf, (n) => chars[n % chars.length]).join('');
  return /\d/.test(p) ? p : `${p.slice(0, -1)}8`;
}

export function args() {
  const out = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith('--')) {
      const key = a[i].slice(2);
      if (a[i + 1] && !a[i + 1].startsWith('--')) { out[key] = a[i + 1]; i++; } else out[key] = true;
    } else (out._ ||= []).push(a[i]);
  }
  return out;
}

export function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    }
    rl.question(question, (ans) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(ans); });
  });
}

/** Finds an auth user id by email (paginates the admin list). */
export async function findUserIdByEmail(sb, email) {
  for (let page = 1; page < 200; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const hit = data.users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}
