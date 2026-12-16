#!/usr/bin/env node
// Creates (or promotes) the first Super Admin account.
//   cd scripts && cp .env.example .env && npm install
//   npm run create-superadmin -- --username superadmin --name "ผู้ดูแลระบบสูงสุด"
// The password is asked interactively (or pass --password, not recommended).
import {
  adminClient, args, ask, isValidUsername, normalizeUsername, toAuthEmail, findUserIdByEmail,
} from './lib.mjs';

const a = args();
const username = normalizeUsername(a.username || await ask('Username: '));
if (!isValidUsername(username)) { console.error('Username ไม่ถูกต้อง (a-z 0-9 . _ - หรืออีเมล, 3-64 ตัวอักษร)'); process.exit(1); }
const fullName = String(a.name || await ask('ชื่อ-นามสกุล: ')).trim() || username;
const password = String(a.password || await ask('Password (อย่างน้อย 8 ตัว มีตัวอักษรและตัวเลข): ', { hidden: true }));
if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร และมีทั้งตัวอักษรและตัวเลข'); process.exit(1);
}

const sb = adminClient();
const email = toAuthEmail(username);
let id;
const { data, error } = await sb.auth.admin.createUser({
  email, password, email_confirm: true, user_metadata: { username, full_name: fullName, created_by_admin: true },
});
if (error) {
  if (!/already|registered|exists/i.test(error.message)) { console.error(error.message); process.exit(1); }
  id = await findUserIdByEmail(sb, email);
  if (!id) { console.error('มีบัญชีนี้อยู่แล้วแต่หาไม่พบ'); process.exit(1); }
  const { error: pe } = await sb.auth.admin.updateUserById(id, { password });
  if (pe) { console.error(pe.message); process.exit(1); }
  console.log(`พบบัญชี @${username} อยู่แล้ว — อัปเดตรหัสผ่านและยกระดับเป็น Super Admin`);
} else {
  id = data.user.id;
}

const { error: upErr } = await sb.from('profiles')
  .update({ role: 'superadmin', status: 'active', permissions: [], must_change_password: false, full_name: fullName })
  .eq('id', id);
if (upErr) { console.error('อัปเดต profile ไม่สำเร็จ:', upErr.message, '\n(ได้รัน SQL migration แล้วหรือยัง?)'); process.exit(1); }
console.log(`✔ Super Admin พร้อมใช้งาน: @${username}`);
