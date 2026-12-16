// =============================================================================
// CAMCARE - admin-users Edge Function
// Operations that need the service-role key: create user, delete users,
// reset password. The caller must be an active admin/superadmin.
//
// Deploy:  supabase functions deploy admin-users
// Secrets: supabase secrets set ALLOWED_ORIGIN=https://camcare.example.com AUTH_EMAIL_DOMAIN=users.camcare.internal
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGIN') ?? '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const AUTH_EMAIL_DOMAIN = Deno.env.get('AUTH_EMAIL_DOMAIN') ?? 'users.camcare.internal';

const USERNAME_RE = /^[a-z0-9._@-]{3,64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLES = ['superadmin', 'admin', 'employee', 'user'];
const MODULES = ['repairs', 'claims', 'borrows', 'installations', 'inventory'];
const ADMIN_ROLES = ['admin', 'superadmin'];

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = ALLOWED_ORIGINS.length === 0
    ? '*'
    : (origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]);
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function toAuthEmail(username: string): string {
  return username.includes('@') ? username : `${username}@${AUTH_EMAIL_DOMAIN}`;
}

function validUsername(u: unknown): string {
  const n = String(u ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(n) || (n.includes('@') && !EMAIL_RE.test(n))) {
    throw new HttpError(400, 'Username ต้องยาว 3-64 ตัวอักษร ใช้ได้เฉพาะ a-z 0-9 . _ - หรือเป็นอีเมล');
  }
  return n;
}

function validPassword(p: unknown): string {
  const s = String(p ?? '');
  if (s.length < 8 || s.length > 72) throw new HttpError(400, 'รหัสผ่านต้องยาว 8-72 ตัวอักษร');
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) throw new HttpError(400, 'รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข');
  return s;
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function audit(actorId: string, actorName: string, action: string, recordId: string, data: unknown) {
  await admin.from('audit_log').insert({
    table_name: 'auth.users', record_id: recordId, action, actor_id: actorId, actor_name: actorName, new_data: data,
  });
}

async function activeSuperadminCount(): Promise<number> {
  const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true })
    .eq('role', 'superadmin').eq('status', 'active');
  return count ?? 0;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('Origin'));
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  try {
    // ---- authenticate caller ------------------------------------------------
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
    const { data: authData, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !authData?.user) throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');

    const { data: actor } = await admin.from('profiles')
      .select('id, role, status, full_name').eq('id', authData.user.id).single();
    if (!actor || actor.status !== 'active' || !ADMIN_ROLES.includes(actor.role)) {
      throw new HttpError(403, 'คุณไม่มีสิทธิ์จัดการผู้ใช้งาน');
    }
    const isSuper = actor.role === 'superadmin';

    const body = await req.json().catch(() => ({}));

    switch (body?.action) {
      // ---- create ------------------------------------------------------------
      case 'create': {
        const username = validUsername(body.username);
        const password = validPassword(body.password);
        const fullName = String(body.full_name ?? '').trim();
        if (fullName.length < 1 || fullName.length > 120) throw new HttpError(400, 'กรุณากรอกชื่อ-นามสกุล (ไม่เกิน 120 ตัวอักษร)');
        const role = String(body.role ?? 'user');
        if (!ROLES.includes(role)) throw new HttpError(400, 'ระดับสิทธิ์ไม่ถูกต้อง');
        if (ADMIN_ROLES.includes(role) && !isSuper) throw new HttpError(403, 'เฉพาะ Super Admin เท่านั้นที่สร้างผู้ดูแลระบบได้');
        const permissions = role === 'user'
          ? [...new Set((Array.isArray(body.permissions) ? body.permissions : []).filter((p: string) => MODULES.includes(p)))]
          : [];
        if (role === 'user' && permissions.length === 0) throw new HttpError(400, 'กรุณาเลือกสิทธิ์การใช้งานอย่างน้อย 1 รายการ');

        const { data: created, error } = await admin.auth.admin.createUser({
          email: toAuthEmail(username),
          password,
          email_confirm: true,
          user_metadata: { username, full_name: fullName, created_by_admin: true },
        });
        if (error || !created?.user) {
          const msg = String(error?.message ?? '');
          if (/already|exists|registered|duplicate/i.test(msg)) throw new HttpError(409, 'Username นี้ถูกใช้งานแล้ว');
          throw new HttpError(400, msg || 'สร้างผู้ใช้ไม่สำเร็จ');
        }
        const { error: upErr } = await admin.from('profiles').update({
          role, permissions, status: 'active', must_change_password: body.must_change_password !== false,
          updated_at: new Date().toISOString(),
        }).eq('id', created.user.id);
        if (upErr) {
          await admin.auth.admin.deleteUser(created.user.id);
          throw new HttpError(500, 'บันทึกสิทธิ์ผู้ใช้ไม่สำเร็จ');
        }
        await audit(actor.id, actor.full_name, 'CREATE_USER', created.user.id, { username, role, permissions });
        return json(200, { id: created.user.id });
      }

      // ---- delete (also used to reject pending registrations) ---------------
      case 'delete': {
        const ids: string[] = Array.isArray(body.user_ids) ? body.user_ids.map(String) : [];
        if (ids.length === 0 || ids.length > 100) throw new HttpError(400, 'กรุณาเลือกผู้ใช้ 1-100 รายการ');
        const { data: targets } = await admin.from('profiles').select('id, username, role, status').in('id', ids);
        const results: { id: string; ok: boolean; error?: string }[] = [];
        let superCount = await activeSuperadminCount();
        for (const id of ids) {
          const t = targets?.find((x) => x.id === id);
          if (!t) { results.push({ id, ok: false, error: 'ไม่พบผู้ใช้' }); continue; }
          if (t.id === actor.id) { results.push({ id, ok: false, error: 'ไม่สามารถลบบัญชีของตัวเองได้' }); continue; }
          if (ADMIN_ROLES.includes(t.role) && !isSuper) {
            results.push({ id, ok: false, error: 'เฉพาะ Super Admin เท่านั้นที่ลบผู้ดูแลระบบได้' }); continue;
          }
          if (t.role === 'superadmin' && t.status === 'active' && superCount <= 1) {
            results.push({ id, ok: false, error: 'ต้องมี Super Admin อย่างน้อย 1 บัญชี' }); continue;
          }
          const { error } = await admin.auth.admin.deleteUser(id);
          if (error) { results.push({ id, ok: false, error: error.message }); continue; }
          if (t.role === 'superadmin' && t.status === 'active') superCount--;
          await audit(actor.id, actor.full_name, 'DELETE_USER', id, { username: t.username, role: t.role });
          results.push({ id, ok: true });
        }
        return json(200, { results });
      }

      // ---- reset password ---------------------------------------------------
      case 'reset_password': {
        const id = String(body.user_id ?? '');
        const password = validPassword(body.password);
        const { data: t } = await admin.from('profiles').select('id, username, role').eq('id', id).single();
        if (!t) throw new HttpError(404, 'ไม่พบผู้ใช้');
        if (ADMIN_ROLES.includes(t.role) && !isSuper && t.id !== actor.id) {
          throw new HttpError(403, 'เฉพาะ Super Admin เท่านั้นที่รีเซ็ตรหัสผ่านผู้ดูแลระบบได้');
        }
        const { error } = await admin.auth.admin.updateUserById(id, { password });
        if (error) throw new HttpError(400, error.message);
        await admin.from('profiles').update({ must_change_password: true, updated_at: new Date().toISOString() }).eq('id', id);
        await audit(actor.id, actor.full_name, 'RESET_PASSWORD', id, { username: t.username });
        return json(200, { ok: true });
      }

      default:
        throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof HttpError ? e.message : 'เกิดข้อผิดพลาดภายในระบบ';
    if (!(e instanceof HttpError)) console.error(e);
    return json(status, { error: message });
  }
});
