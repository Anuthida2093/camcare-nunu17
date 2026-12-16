#!/usr/bin/env node
// Fills a demo project with fictional data. Never run this on production.
//   npm run seed-demo -- --dry-run
//   npm run seed-demo -- --confirm-ref <demo-project-ref>
// Use accounts that already exist instead of creating demo.user / demo.staff
// (existing rows are kept; only rows with a *-DEMO-* id are written):
//   node --env-file=.env seed-demo.mjs --confirm-ref <ref> --user <username> --staff <username>
import { adminClient, args, env, findUserIdByEmail, toAuthEmail } from './lib.mjs';
import { DEMO_USERS, buildDemoRows } from './demo-data.mjs';

const fail = (msg) => { console.error(msg); process.exit(1); };
const must = ({ data, error }) => { if (error) fail(error.message); return data; };

const a = args();
if (a['dry-run']) {
  const { tickets, comments } = buildDemoRows({ 'demo.user': 'demo-user-id', 'demo.staff': 'demo-staff-id' });
  console.log(`บัญชี: ${DEMO_USERS.map((u) => u.username).join(', ')}`);
  for (const [table, rows] of Object.entries(tickets)) console.log(`${table}: ${rows.length} รายการ`);
  console.log(`comments: ${comments.length} รายการ\n(dry-run: ยังไม่ได้เขียนข้อมูล)`);
  process.exit(0);
}

// Safety check: the caller must name the project.
const ref = new URL(env('SUPABASE_URL')).hostname.split('.')[0];
if (a['confirm-ref'] !== ref) fail(`ยกเลิก: ต้องระบุ --confirm-ref ให้ตรงกับโปรเจกต์ใน .env.demo (${ref}) และต้องเป็นโปรเจกต์เดโมเท่านั้น`);
const sb = adminClient();
const ids = {};
const names = {};

async function useExistingAccounts() {
  const wanted = { 'demo.user': a.user, 'demo.staff': a.staff };
  for (const [slot, username] of Object.entries(wanted)) {
    if (typeof username !== 'string') fail('ต้องระบุทั้ง --user และ --staff');
    const p = must(await sb.from('profiles').select('id, full_name, role, status').eq('username', username).maybeSingle());
    if (!p || p.status !== 'active') fail(`ไม่พบบัญชี ${username} ที่ใช้งานอยู่`);
    if (slot === 'demo.staff' && p.role === 'user') fail(`${username} ไม่ใช่พนักงาน จึงรับผิดชอบงานไม่ได้`);
    ids[slot] = p.id;
    names[p.id] = p.full_name;
  }
}

async function createDemoAccounts() {
  const password = env('DEMO_PASSWORD');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail('DEMO_PASSWORD ต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข');

  // new shared accounts must never be added next to real tickets
  const tables = Object.keys(buildDemoRows({}).tickets);
  for (const table of tables) {
    const { count, error } = await sb.from(table).select('id', { count: 'exact' }).not('id', 'like', '%-DEMO-%').limit(1);
    if (error) fail(error.message);
    if (count) fail(`ยกเลิก: ตาราง ${table} มีข้อมูลที่ไม่ใช่เดโม ${count} รายการ โปรเจกต์นี้อาจเป็นระบบจริง`);
  }

  for (const u of DEMO_USERS) {
    const email = toAuthEmail(u.username);
    const { data, error } = await sb.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { username: u.username, full_name: u.full_name, created_by_admin: true },
    });
    let id = data?.user?.id;
    if (error) {
      id = await findUserIdByEmail(sb, email);
      if (!id) fail(error.message);
      must(await sb.auth.admin.updateUserById(id, { password }));
    }
    must(await sb.from('profiles').update({
      full_name: u.full_name, role: u.role, permissions: u.permissions, status: 'active', must_change_password: false,
    }).eq('id', id));
    ids[u.username] = id;
  }
}

if (a.user || a.staff) await useExistingAccounts(); else await createDemoAccounts();

const { tickets, comments } = buildDemoRows(ids);
for (const [table, rows] of Object.entries(tickets)) {
  must(await sb.from(table).upsert(rows));
  console.log(`✔ ${table}: ${rows.length} รายการ`);
}
must(await sb.from('comments').delete().eq('entity_type', 'repairs').eq('entity_id', comments[0].entity_id));
must(await sb.from('comments').insert(comments.map((c) => ({ ...c, author_name: names[c.author_id] || c.author_name }))));
console.log(`✔ ใส่ข้อมูลเดโมเรียบร้อย ล็อกอินด้วย ${a.user ? `${a.user} หรือ ${a.staff}` : DEMO_USERS.map((u) => u.username).join(' หรือ ')}`);
