#!/usr/bin/env node
// Prepares a separate demo project: schema, fictional data, and a static build for Netlify.
//   npm run setup-demo -- --ref <demo-project-ref>
//   npm run setup-demo -- --ref <demo-project-ref> --build-only
// Needs `npx supabase login`. Keys are read through the CLI and stored only in scripts/.env.demo.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { args, ask } from './lib.mjs';

const scripts = dirname(fileURLToPath(import.meta.url));
const root = join(scripts, '..');
const frontend = join(root, 'frontend');
const envFile = join(scripts, '.env.demo');
const AUTH_EMAIL_DOMAIN = 'users.camcare.internal';

const fail = (msg) => { console.error(`\n✖ ${msg}`); process.exit(1); };
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const readEnv = (file) => Object.fromEntries(read(file).split(/\r?\n/)
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));

// every argument below is a constant or the validated ref, so running through the shell is safe
function run(command, { cwd = root, env = {}, capture = false } = {}) {
  const r = spawnSync(command, {
    cwd, shell: true, encoding: 'utf8', env: { ...process.env, ...env }, stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (r.status !== 0) fail(`คำสั่งไม่สำเร็จ: ${command}`);
  return r.stdout;
}

const a = args();
const ref = String(a.ref || '');
if (!/^[a-z]{20}$/.test(ref)) fail('ต้องระบุ --ref เป็นรหัสโปรเจกต์เดโม (ตัวอักษรเล็ก 20 ตัว)');

// Never touch the project the real system uses.
const inUse = [join(root, 'supabase', '.temp', 'project-ref'), join(root, '.env'), join(scripts, '.env'), join(frontend, '.env.local')];
if (inUse.some((f) => read(f).includes(ref))) fail(`${ref} คือโปรเจกต์ของระบบจริง ต้องใช้โปรเจกต์ที่สร้างแยกไว้สำหรับเดโม`);

const url = `https://${ref}.supabase.co`;
let env = readEnv(envFile);

if (!a['build-only']) {
  console.log('\n[1/5] อ่าน API key ของโปรเจกต์เดโม');
  const { keys } = JSON.parse(run(`npx --yes supabase projects api-keys --remote=${ref} --reveal --output-format json`, { capture: true }));
  const pick = (type, legacy) => (keys.find((k) => k.type === type) || keys.find((k) => k.id === legacy))?.api_key;
  let password = env.DEMO_PASSWORD || '';
  if (!password) password = String(await ask('ตั้งรหัสผ่านบัญชีทดลอง (จะแจกให้คนอื่นใช้ ห้ามซ้ำกับรหัสส่วนตัว): ', { hidden: true }));
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข');
  env = {
    SUPABASE_URL: url, SUPABASE_ANON_KEY: pick('publishable', 'anon'), SUPABASE_SERVICE_ROLE_KEY: pick('secret', 'service_role'),
    AUTH_EMAIL_DOMAIN, DEMO_PASSWORD: password,
  };
  if (!env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) fail('อ่าน API key ไม่ได้ ลองใหม่เมื่อโปรเจกต์พร้อมใช้งาน');
  writeFileSync(envFile, `${Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);

  console.log('\n[2/5] สร้างตารางและกฎสิทธิ์');
  run(`npx --yes supabase db push --remote=${ref}`);

  console.log('\n[3/5] ใส่ข้อมูลสมมติ');
  run(`node --env-file=.env.demo seed-demo.mjs --confirm-ref ${ref}`, { cwd: scripts });

  console.log('\n[4/5] ทดสอบล็อกอินด้วยบัญชีทดลอง');
  const sb = createClient(url, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  for (const username of ['demo.user', 'demo.staff']) {
    const { error } = await sb.auth.signInWithPassword({ email: `${username}@${AUTH_EMAIL_DOMAIN}`, password: env.DEMO_PASSWORD });
    if (error) fail(`${username} ล็อกอินไม่ได้: ${error.message}`);
    const { count, error: e2 } = await sb.from('all_tickets').select('id', { count: 'exact' }).limit(1);
    if (e2 || !count) fail(`${username} มองไม่เห็นข้อมูลงาน: ${e2?.message || 'ไม่พบรายการ'}`);
    console.log(`✔ ${username} เห็นงาน ${count} รายการ`);
    await sb.auth.signOut();
  }
}

if (env.SUPABASE_URL !== url || !env.SUPABASE_ANON_KEY) fail('scripts/.env.demo ไม่ตรงกับ --ref ให้รันใหม่โดยไม่ใส่ --build-only');

console.log('\n[5/5] build เว็บเดโม');
const out = join(frontend, 'dist-demo');
if (!existsSync(join(frontend, 'node_modules'))) run('npm install', { cwd: frontend });
// real environment variables take priority over frontend/.env.local
run('npx vite build --outDir dist-demo --emptyOutDir --logLevel warn', {
  cwd: frontend,
  env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY, VITE_AUTH_EMAIL_DOMAIN: AUTH_EMAIL_DOMAIN },
});
// the Content-Security-Policy must allow the demo project instead of the real one
const headers = join(out, '_headers');
writeFileSync(headers, read(headers).replace(/[a-z]{20}\.supabase\.co/g, `${ref}.supabase.co`));
console.log(`\n✔ เสร็จแล้ว ลากโฟลเดอร์นี้ไปวางที่ https://app.netlify.com/drop\n  ${fileURLToPath(pathToFileURL(out))}`);
