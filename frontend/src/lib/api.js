import { supabase } from './supabase';
import { MODULES } from './modules';
import { config } from './config';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function check({ data, error, count }) {
  if (error) throw error;
  return count !== undefined && count !== null ? { data, count } : data;
}

/** Removes characters that have meaning inside PostgREST filter strings. */
export function sanitizeSearch(s) {
  return String(s || '').replace(/[,()"'\\*%:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

// ---------------------------------------------------------------- tickets ---
export async function listTickets(mod, { page = 0, pageSize = 25, search = '', status = 'all', scope = 'all', userId, all = false } = {}) {
  const m = MODULES[mod];
  let q = supabase.from(m.table).select('*', { count: 'exact' });
  if (status && status !== 'all') q = q.eq('status', status);
  if (scope === 'mine' && UUID_RE.test(userId || '')) q = q.or(`created_by.eq.${userId},assignee_id.eq.${userId}`);
  if (scope === 'unassigned') q = q.is('assignee_id', null);
  const s = sanitizeSearch(search);
  if (s) q = q.or(m.searchFields.map((f) => `${f}.ilike.*${s}*`).join(','));
  q = q.order('created_at', { ascending: false });
  if (all) {
    const rows = [];
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return { data: rows, count: rows.length };
  }
  return check(await q.range(page * pageSize, page * pageSize + pageSize - 1));
}

export async function getTicket(mod, id) {
  return check(await supabase.from(MODULES[mod].table).select('*').eq('id', id).maybeSingle());
}

export async function createTicket(mod, values) {
  return check(await supabase.from(MODULES[mod].table).insert(values).select().single());
}

export async function updateTicket(mod, id, patch) {
  const res = await supabase.from(MODULES[mod].table).update(patch).eq('id', id).select().maybeSingle();
  const row = check(res);
  if (!row) throw new Error('คุณไม่มีสิทธิ์แก้ไขรายการนี้ หรือรายการถูกลบไปแล้ว');
  return row;
}

export async function deleteTickets(mod, ids) {
  // remove stored files first while the storage policy can still verify ownership
  const { data: atts } = await supabase.from('attachments').select('storage_path').eq('entity_type', mod).in('entity_id', ids);
  if (atts?.length) await supabase.storage.from('attachments').remove(atts.map((a) => a.storage_path));
  const { data, error } = await supabase.from(MODULES[mod].table).delete().in('id', ids).select('id');
  if (error) throw error;
  return data?.length || 0;
}

export async function countTickets(mod, filters = {}) {
  let q = supabase.from(MODULES[mod].table).select('id', { count: 'exact', head: true });
  if (filters.statusIn) q = q.in('status', filters.statusIn);
  if (filters.status) q = q.eq('status', filters.status);
  if (filters.assignee) q = q.eq('assignee_id', filters.assignee);
  const { count, error } = await q;
  if (error) throw error;
  return count || 0;
}

export async function listAllTickets({ page = 0, pageSize = 25, search = '', module = 'all', userId, scope = 'all', unassigned = false, all = false } = {}) {
  let q = supabase.from('all_tickets').select('*', { count: 'exact' });
  if (module !== 'all') q = q.eq('module', module);
  if (scope === 'mine' && UUID_RE.test(userId || '')) q = q.or(`created_by.eq.${userId},assignee_id.eq.${userId}`);
  if (unassigned) q = q.is('assignee_id', null);
  const s = sanitizeSearch(search);
  if (s) q = q.or(['id', 'title', 'detail', 'person'].map((f) => `${f}.ilike.*${s}*`).join(','));
  q = q.order('created_at', { ascending: false });
  if (all) return check(await q.range(0, 4999));
  return check(await q.range(page * pageSize, page * pageSize + pageSize - 1));
}

// ------------------------------------------------------------ attachments ---
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const DOC_TYPES = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};
const EXT_MIME = { pdf: 'application/pdf', doc: 'application/msword', docx: Object.keys(DOC_TYPES)[2], xls: 'application/vnd.ms-excel', xlsx: Object.keys(DOC_TYPES)[4], jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export function detectMime(file) {
  if (file.type && (IMAGE_TYPES.includes(file.type) || DOC_TYPES[file.type])) return file.type;
  const ext = file.name.split('.').pop().toLowerCase();
  return EXT_MIME[ext] || null;
}

/** Downscales large photos (keeps quality readable, unlike the old 720px/40%). */
export async function compressImage(file, maxDim = 1920, quality = 0.82) {
  if (!file.type.startsWith('image/') || file.size < 400 * 1024) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่ได้'));
      i.src = url;
    });
    let { width: w, height: h } = img;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.round(w * scale); h = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function validateFile(file, kind) {
  const mime = detectMime(file);
  if (!mime) return `ไม่รองรับไฟล์ ${file.name}`;
  if (kind === 'image' && !IMAGE_TYPES.includes(mime)) return `${file.name} ไม่ใช่ไฟล์รูปภาพ (JPG, PNG, WEBP)`;
  if (kind === 'document' && !DOC_TYPES[mime]) return `${file.name} ไม่ใช่เอกสาร (PDF, Word, Excel)`;
  if (kind === 'document' && file.size > config.maxFileBytes) return `${file.name} มีขนาดใหญ่เกิน 10MB`;
  if (kind === 'image' && file.size > 25 * 1024 * 1024) return `${file.name} มีขนาดใหญ่เกิน 25MB`;
  return null;
}

export async function uploadAttachments(entityType, entityId, files, kind) {
  const uploaded = [];
  for (const original of files) {
    const file = kind === 'image' ? await compressImage(original) : original;
    if (file.size > config.maxFileBytes) throw new Error(`${original.name} มีขนาดใหญ่เกิน 10MB หลังบีบอัด`);
    const mime = detectMime(file);
    const ext = kind === 'image' ? (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg') : DOC_TYPES[mime];
    const path = `${entityType}/${entityId}/${kind}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('attachments').upload(path, file, { contentType: mime, upsert: false });
    if (upErr) throw upErr;
    const { data, error } = await supabase.from('attachments').insert({
      entity_type: entityType, entity_id: entityId, kind, storage_path: path,
      file_name: original.name.slice(0, 255), mime_type: mime, size_bytes: file.size,
    }).select().single();
    if (error) {
      await supabase.storage.from('attachments').remove([path]);
      throw error;
    }
    uploaded.push(data);
  }
  return uploaded;
}

export async function listAttachments(entityType, entityId) {
  return check(await supabase.from('attachments').select('*').eq('entity_type', entityType).eq('entity_id', entityId).order('created_at'));
}

export async function deleteAttachment(att) {
  const { error } = await supabase.storage.from('attachments').remove([att.storage_path]);
  if (error) throw error;
  return check(await supabase.from('attachments').delete().eq('id', att.id));
}

export async function signedUrls(paths, expires = 3600) {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from('attachments').createSignedUrls(paths, expires);
  if (error) throw error;
  return Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

export async function downloadUrl(att) {
  const { data, error } = await supabase.storage.from('attachments')
    .createSignedUrl(att.storage_path, 300, { download: att.file_name });
  if (error) throw error;
  return data.signedUrl;
}

// --------------------------------------------------------------- comments ---
export async function listComments(entityType, entityId) {
  return check(await supabase.from('comments').select('*').eq('entity_type', entityType).eq('entity_id', entityId).order('created_at'));
}

export async function addComment(entityType, entityId, body) {
  return check(await supabase.from('comments').insert({ entity_type: entityType, entity_id: entityId, body }).select().single());
}

// --------------------------------------------------------------- profiles ---
export async function listProfiles() {
  return check(await supabase.from('profiles').select('id, username, full_name, role, permissions, status, created_at, must_change_password').order('created_at'));
}

export async function adminUpdateUser(id, role, permissions, status) {
  const { error } = await supabase.rpc('admin_update_user', { p_user_id: id, p_role: role, p_permissions: permissions, p_status: status });
  if (error) throw error;
}

// ---------------------------------------------------------- notifications ---
export async function listNotifications({ limit = 300 } = {}) {
  return check(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit));
}

export async function markNotificationsRead(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  if (error) throw error;
}

export async function deleteNotifications(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('notifications').delete().in('id', ids);
  if (error) throw error;
}
