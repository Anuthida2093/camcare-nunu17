#!/usr/bin/env node
// =============================================================================
// Migrate CAMCARE data from the old Google Sheets database into Supabase.
//
// 1) In Google Sheets: File > Download > Microsoft Excel (.xlsx)
// 2) cd scripts && cp .env.example .env   (fill SUPABASE_URL + SERVICE_ROLE key)
// 3) npm install
// 4) npm run migrate -- ./camcare.xlsx --dry-run     (check the report first)
// 5) npm run migrate -- ./camcare.xlsx               (real run; safe to re-run)
//
// Options:
//   --dry-run      read and validate only, write nothing
//   --skip-files   do not download attachments from Google Drive
//
// What happens:
//   * Users are re-created in Supabase Auth with NEW random temporary passwords
//     (passwords from the old system are never imported and must not
//     be reused). Credentials are written to migration-credentials-<ts>.csv.
//     Every migrated user must change the password at first login.
//   * Tickets keep their original IDs; re-running updates them (upsert).
//   * Comments (JSON) become rows in `comments`.
//   * Files referenced by Google Drive links are downloaded and uploaded to the
//     private `attachments` bucket (Drive files must still be shared by link).
//   * Old notifications are not migrated.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { adminClient, args, isValidUsername, normalizeUsername, randomPassword, toAuthEmail, findUserIdByEmail } from './lib.mjs';

const opts = args();
const file = opts._?.[0];
if (!file || !fs.existsSync(file)) {
  console.error('Usage: npm run migrate -- <export.xlsx> [--dry-run] [--skip-files]');
  process.exit(1);
}
const DRY = !!opts['dry-run'];
const SKIP_FILES = !!opts['skip-files'];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const report = { started: new Date().toISOString(), dryRun: DRY, users: {}, tables: {}, files: { ok: 0, failed: [] }, warnings: [] };
const warn = (m) => { report.warnings.push(m); console.warn('  ⚠', m); };

const sb = DRY ? null : adminClient();

// ------------------------------------------------------------------ helpers --
function cellValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text;
    if ('hyperlink' in v) return v.hyperlink;
    if ('error' in v) return null;
  }
  return v;
}

function readSheet(wb, name) {
  const ws = wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());
  if (!ws) { warn(`ไม่พบชีต "${name}" — ข้าม`); return []; }
  const headers = (ws.getRow(1).values || []).map((h) => String(cellValue(h) ?? '').trim());
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o = {};
    headers.forEach((h, i) => { if (h) o[h] = cellValue(row.values[i]); });
    if (Object.values(o).some((x) => x !== null && x !== '')) rows.push(o);
  });
  return rows;
}

const str = (v, max = 300) => {
  if (v === null || v === undefined) return null;
  const s = (v instanceof Date ? v.toISOString() : String(v)).trim();
  return s ? s.slice(0, max) : null;
};
const longStr = (v) => str(v, 5000);

/** Sheets dates arrive as UTC-midnight Date objects or as strings. Returns YYYY-MM-DD. */
function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) {
    // a timestamp produced by the old toISOString() at Bangkok midnight shows as 17:00Z the day before
    const d = v.getUTCHours() >= 17 ? new Date(v.getTime() + 7 * 3600 * 1000) : v;
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function toTime(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(11, 16);
  const m = String(v).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}
function toTimestamp(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
function toNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[,\s฿]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function parseJsonish(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string') return v;
  let s = v.trim();
  if (s.startsWith('"') && s.endsWith('"')) { try { s = JSON.parse(s); } catch { /* keep */ } }
  if (typeof s === 'string' && (s.startsWith('[') || s.startsWith('{'))) { try { return JSON.parse(s); } catch { return s; } }
  return s;
}
function fileList(v) {
  const p = parseJsonish(v);
  if (!p) return [];
  const arr = Array.isArray(p) ? p : [p];
  return arr.map((x) => (typeof x === 'object' && x?.url ? x.url : x)).filter((x) => typeof x === 'string' && x.trim());
}

// ---------------------------------------------------------- file transfer ---
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };

function driveId(url) {
  const m = url.match(/[?&]id=([\w-]{10,})/) || url.match(/\/d\/([\w-]{10,})/);
  return m ? m[1] : null;
}

async function fetchFile(src) {
  if (src.startsWith('data:')) {
    const m = src.match(/^data:([^;,]+)(;base64)?,(.*)$/s);
    if (!m) throw new Error('data URI ไม่ถูกต้อง');
    return { mime: m[1], buf: Buffer.from(m[3], m[2] ? 'base64' : 'utf8'), key: `data-${Buffer.from(m[3].slice(0, 64)).toString('hex').slice(0, 16)}` };
  }
  const id = driveId(src);
  if (!id) throw new Error('ไม่ใช่ลิงก์ Google Drive');
  const res = await fetch(`https://drive.google.com/uc?export=download&id=${id}`, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const mime = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!EXT[mime]) throw new Error(`ไฟล์ไม่ได้แชร์แบบลิงก์ หรือชนิดไฟล์ไม่รองรับ (${mime || 'unknown'})`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { mime, buf, key: `drive-${id}` };
}

async function migrateFiles(entityType, entityId, urls, uploadedBy) {
  if (SKIP_FILES || DRY || !urls.length) return;
  const { data: existing } = await sb.from('attachments').select('file_name').eq('entity_type', entityType).eq('entity_id', entityId);
  const have = new Set((existing || []).map((a) => a.file_name.replace(/\.[^.]+$/, '')));
  for (const src of urls) {
    try {
      const { mime, buf, key } = await fetchFile(src);
      if (have.has(key)) continue;
      if (buf.length > 10 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 10MB');
      const kind = mime.startsWith('image/') ? 'image' : 'document';
      const ext = EXT[mime];
      const storagePath = `${entityType}/${entityId}/${kind}/${crypto.randomUUID()}.${ext}`;
      const up = await sb.storage.from('attachments').upload(storagePath, buf, { contentType: mime });
      if (up.error) throw up.error;
      const ins = await sb.from('attachments').insert({ entity_type: entityType, entity_id: entityId, kind, storage_path: storagePath,
        file_name: `${key}.${ext}`, mime_type: mime, size_bytes: buf.length, uploaded_by: uploadedBy });
      if (ins.error) { await sb.storage.from('attachments').remove([storagePath]); throw ins.error; }
      report.files.ok++;
    } catch (e) {
      report.files.failed.push({ entity: `${entityType}/${entityId}`, src: src.slice(0, 120), error: e.message });
    }
  }
}

// -------------------------------------------------------------------- users --
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
console.log(`อ่านไฟล์ ${path.basename(file)}: ${wb.worksheets.map((w) => w.name).join(', ')}`);

const userMap = new Map();   // username -> uuid
const nameMap = new Map();   // full name -> uuid (for comments)
const credentials = [['username', 'full_name', 'role', 'status', 'temporary_password']];
const ROLES = ['superadmin', 'admin', 'employee', 'user'];
const MODS = ['repairs', 'claims', 'borrows', 'installations', 'inventory'];

const users = readSheet(wb, 'Users');
report.users = { total: users.length, created: 0, existing: 0, skipped: 0 };
console.log(`\n== Users (${users.length}) ==`);
for (const u of users) {
  const username = normalizeUsername(u.username);
  if (!isValidUsername(username)) { warn(`ข้ามผู้ใช้ "${u.username}" — username ไม่ถูกต้องตามรูปแบบใหม่`); report.users.skipped++; continue; }
  if (userMap.has(username)) { warn(`username ซ้ำ: ${username}`); report.users.skipped++; continue; }
  const role = ROLES.includes(String(u.role)) ? String(u.role) : 'user';
  const status = String(u.status) === 'active' ? 'active' : 'pending';
  const permsRaw = parseJsonish(u.permissions);
  const permissions = role === 'user' ? (Array.isArray(permsRaw) ? permsRaw : []).filter((p) => MODS.includes(p)) : [];
  const fullName = str(u.name, 120) || username;
  if (DRY) { userMap.set(username, `dry-${username}`); continue; }

  const email = toAuthEmail(username);
  const password = randomPassword();
  let id;
  const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { username, full_name: fullName, created_by_admin: true } });
  if (error) {
    if (!/already|registered|exists/i.test(error.message)) { warn(`สร้างผู้ใช้ ${username} ไม่สำเร็จ: ${error.message}`); report.users.skipped++; continue; }
    id = await findUserIdByEmail(sb, email);
    report.users.existing++;
  } else {
    id = data.user.id;
    report.users.created++;
    credentials.push([username, fullName, role, status, password]);
  }
  if (!id) continue;
  const { error: pe } = await sb.from('profiles').update({ role, status, permissions, full_name: fullName,
    must_change_password: error ? undefined : true, created_at: toTimestamp(u.createdAt) || undefined }).eq('id', id);
  if (pe) warn(`อัปเดตสิทธิ์ ${username} ไม่สำเร็จ: ${pe.message}`);
  userMap.set(username, id);
  nameMap.set(fullName, id);
}
if (!DRY) {
  // users that already existed before this run
  const { data } = await sb.from('profiles').select('id, username, full_name');
  (data || []).forEach((p) => { if (!userMap.has(p.username)) userMap.set(p.username, p.id); nameMap.set(p.full_name, p.id); });
}
const uid = (username) => (username ? userMap.get(normalizeUsername(username)) || null : null);

// ------------------------------------------------------------------ tickets --
const TABLES = [
  { sheet: 'CCTV', module: 'cctv', table: 'cctv_cameras', statuses: ['normal', 'abnormal', 'stream', 'external'], initial: 'normal',
    map: (r) => {
      let stream = str(r.streamUrl);
      if (stream && !/^https:\/\//i.test(stream)) { warn(`กล้อง ${r.id}: ตัด streamUrl ที่ไม่ใช่ https ออก`); stream = null; }
      return { name: str(r.name) || '(ไม่มีชื่อ)', lat: Number(r.lat), lng: Number(r.lng), stream_url: stream };
    },
    valid: (o) => Number.isFinite(o.lat) && Number.isFinite(o.lng) && Math.abs(o.lat) <= 90 && Math.abs(o.lng) <= 180 },
  { sheet: 'Repairs', module: 'repairs', table: 'repairs', statuses: ['Rep_Pending', 'Rep_Purchasing', 'Rep_Completed'], initial: 'Rep_Pending',
    map: (r) => ({ report_date: toDate(r.date), customer_name: str(r.customerName) || '-', phone: str(r.phone) || '-', category: str(r.category),
      item_name: str(r.itemName) || '-', project: str(r.project), serial: str(r.serial), problem: longStr(r.problem) || '-' }) },
  { sheet: 'Claims', module: 'claims', table: 'claims', statuses: ['Clm_Pending', 'Clm_Reviewing', 'Clm_Approved', 'Clm_Rejected'], initial: 'Clm_Pending',
    map: (r) => ({ report_date: toDate(r.date), customer_name: str(r.customerName) || '-', phone: str(r.phone) || '-', vendor: str(r.vendor),
      project: str(r.project), category: str(r.category), item_name: str(r.itemName) || '-', serial: str(r.serial), reason: longStr(r.reason) || '-' }) },
  { sheet: 'Borrows', module: 'borrows', table: 'borrows', statuses: ['Brw_Pending', 'Brw_Reviewing', 'Brw_Borrowed', 'Brw_Returned'], initial: 'Brw_Pending',
    map: (r) => {
      const borrow = toDate(r.borrowDate); let ret = toDate(r.returnDate);
      if (borrow && ret && ret < borrow) ret = null;
      return { borrower_name: str(r.adminName) || str(r.borrowerName) || '-', department: str(r.adminNote), phone: str(r.phone) || '-',
        category: str(r.category), borrow_item: str(r.borrowName) || '-', item_model: str(r.itemName), borrow_date: borrow, return_date: ret, reason: longStr(r.reason) };
    } },
  { sheet: 'Installations', module: 'installations', table: 'installations', statuses: ['Inst_Pending', 'Inst_InProgress', 'Inst_Completed'], initial: 'Inst_Pending',
    map: (r) => ({ install_date: toDate(r.date), install_time: toTime(r.time), customer_name: str(r.customerName) || '-', phone: str(r.phone) || '-',
      project: str(r.project) || '-', location: str(r.location), details: longStr(r.problem) }) },
  { sheet: 'Inventory', module: 'inventory', table: 'inventory', statuses: ['Inv_Available', 'Inv_Pending', 'Inv_Broken'], initial: 'Inv_Available',
    map: (r) => ({ item_date: toDate(r.date), project: str(r.project), category: str(r.category), name: str(r.name) || '-', serial: str(r.serial),
      price: toNumber(r.price), notes: longStr(r.notes) }) },
];

const PREFIX = { cctv: 'CAM', repairs: 'REP', claims: 'CLM', borrows: 'BRW', installations: 'INS', inventory: 'INV' };

for (const t of TABLES) {
  const rows = readSheet(wb, t.sheet);
  const stat = { total: rows.length, upserted: 0, skipped: 0, comments: 0 };
  report.tables[t.table] = stat;
  console.log(`\n== ${t.sheet} (${rows.length}) ==`);
  let n = 0;
  for (const r of rows) {
    n++;
    const id = str(r.id, 60) || `${PREFIX[t.module]}-MIG-${String(n).padStart(5, '0')}`;
    const base = t.map(r);
    if (t.valid && !t.valid(base)) { warn(`${t.sheet} ${id}: ข้อมูลไม่ถูกต้อง (พิกัด) — ข้าม`); stat.skipped++; continue; }
    let status = str(r.status);
    if (!t.statuses.includes(status)) { if (status) warn(`${t.sheet} ${id}: สถานะ "${status}" ไม่รู้จัก → ${t.initial}`); status = t.initial; }
    const createdBy = uid(r.username);
    const assignee = uid(r.assignee);
    if (r.assignee && !assignee) warn(`${t.sheet} ${id}: ไม่พบผู้รับผิดชอบ "${r.assignee}"`);
    const created = toTimestamp(r.createdAt) || (base.report_date || base.item_date || base.install_date || base.borrow_date
      ? `${base.report_date || base.item_date || base.install_date || base.borrow_date}T09:00:00+07:00` : null);
    const row = { id, ...base, status, created_by: createdBy, assignee_id: assignee, ...(created ? { created_at: created } : {}) };
    if (DRY) { stat.upserted++; continue; }

    const { error } = await sb.from(t.table).upsert(row, { onConflict: 'id' });
    if (error) { warn(`${t.sheet} ${id}: ${error.message}`); stat.skipped++; continue; }
    stat.upserted++;

    // comments
    const comments = parseJsonish(r.comments);
    if (Array.isArray(comments) && comments.length) {
      await sb.from('comments').delete().eq('entity_type', t.module).eq('entity_id', id);
      const list = comments.filter((c) => c && c.text).map((c) => ({
        entity_type: t.module, entity_id: id,
        author_id: nameMap.get(c.senderName) || null,
        author_name: str(c.senderName, 120) || '-',
        author_role: ROLES.includes(c.senderRole) ? c.senderRole : 'user',
        body: String(c.text).slice(0, 2000),
        created_at: toTimestamp(c.timestamp) || new Date().toISOString(),
      }));
      if (list.length) {
        const { error: ce } = await sb.from('comments').insert(list);
        if (ce) warn(`${t.sheet} ${id}: ย้ายแชทไม่สำเร็จ: ${ce.message}`); else stat.comments += list.length;
      }
    }

    // attachments
    await migrateFiles(t.module, id, [...fileList(r.imgUrl), ...fileList(r.attachedFile)], createdBy);
    if (n % 25 === 0) console.log(`  ... ${n}/${rows.length}`);
  }
}

// -------------------------------------------------------------------- report --
report.finished = new Date().toISOString();
const reportFile = `migration-report-${stamp}.json`;
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
if (!DRY && credentials.length > 1) {
  const csvFile = `migration-credentials-${stamp}.csv`;
  const csv = credentials.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  fs.writeFileSync(csvFile, '﻿' + csv, { mode: 0o600 });
  console.log(`\n🔑 รหัสผ่านชั่วคราวของผู้ใช้ถูกบันทึกใน ${csvFile} — แจกจ่ายให้ผู้ใช้อย่างปลอดภัย แล้วลบไฟล์ทิ้ง`);
}
console.log(`\nสรุป: ผู้ใช้ ${JSON.stringify(report.users)}`);
Object.entries(report.tables).forEach(([k, v]) => console.log(`  ${k}: ${JSON.stringify(v)}`));
console.log(`  ไฟล์แนบ: สำเร็จ ${report.files.ok}, ล้มเหลว ${report.files.failed.length}`);
console.log(`  คำเตือน: ${report.warnings.length} รายการ`);
console.log(`รายงานฉบับเต็ม: ${reportFile}${DRY ? '  (DRY RUN — ยังไม่มีการเขียนข้อมูล)' : ''}`);
