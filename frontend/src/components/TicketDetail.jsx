import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText, Printer, Pencil, X, Trash2, Send, Download, Lock, UserCog, Hand, ImageIcon, MessageSquare, ZoomIn,
} from 'lucide-react';
import { Modal, StatusBadge, Field, FullPageSpinner, Spinner } from './ui';
import FileUploader from './FileUploader';
import ImageLightbox from './ImageLightbox';
import OfficialReport from './OfficialReport';
import { MODULES, statusLabel, ROLE_LABELS } from '../lib/modules';
import {
  getTicket, updateTicket, deleteTickets, listAttachments, uploadAttachments, deleteAttachment,
  signedUrls, downloadUrl, listComments, addComment,
} from '../lib/api';
import { fmtValue, fmtDateTime, fmtBytes } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';

export default function TicketDetail({ module: mod, id, onClose, onChanged }) {
  const m = MODULES[mod];
  const { profile, isAdmin, isEmployee, role } = useAuth();
  const { profileName, assignableStaff } = useData();
  const { toast, confirm, print } = useUI();
  const uid = profile?.id;

  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [atts, setAtts] = useState([]);
  const [urls, setUrls] = useState({});
  const [newImages, setNewImages] = useState([]);
  const [newDocs, setNewDocs] = useState([]);
  const [lightbox, setLightbox] = useState(null);
  const [comments, setComments] = useState([]);
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const chatRef = useRef(null);

  const loadAttachments = useCallback(async () => {
    const list = await listAttachments(mod, id);
    setAtts(list);
    const imgPaths = list.filter((a) => a.kind === 'image').map((a) => a.storage_path);
    setUrls(await signedUrls(imgPaths).catch(() => ({})));
  }, [mod, id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const t = await getTicket(mod, id);
      if (!t) { setNotFound(true); return; }
      setTicket(t);
      setForm(t);
      await Promise.all([loadAttachments(), listComments(mod, id).then(setComments)]);
    } catch (err) {
      toast('error', errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [mod, id, loadAttachments, toast]);

  useEffect(() => { load(); }, [load]);

  // live chat
  useEffect(() => {
    const ch = supabase.channel(`comments-${mod}-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comments', filter: `entity_id=eq.${id}` }, (p) => {
        if (p.new.entity_type !== mod) return;
        setComments((c) => (c.some((x) => x.id === p.new.id) ? c : [...c, p.new]));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [mod, id]);

  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight }); }, [comments]);

  const perms = useMemo(() => {
    if (!ticket) return {};
    const isCreator = ticket.created_by === uid;
    const isInitial = m.initial && ticket.status === m.initial;
    const assignedToMe = ticket.assignee_id === uid;
    const canEdit = isAdmin
      || (isEmployee && (mod === 'cctv' ? assignedToMe : (assignedToMe || !ticket.assignee_id)))
      || (role === 'user' && isCreator && isInitial);
    return {
      canEdit,
      canDelete: isAdmin || (mod !== 'cctv' && isCreator && isInitial),
      canTake: isEmployee && mod !== 'cctv' && !ticket.assignee_id,
      canStatus: canEdit && (isAdmin || isEmployee),
      canAssign: isAdmin,
      editable: (name) => isAdmin || m.userEditable.includes(name),
    };
  }, [ticket, uid, isAdmin, isEmployee, role, mod, m]);

  const images = atts.filter((a) => a.kind === 'image');
  const docs = atts.filter((a) => a.kind === 'document');
  const imageUrls = images.map((a) => urls[a.storage_path]).filter(Boolean);

  const setField = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  const save = async () => {
    if (busy) return;
    const patch = {};
    m.fields.forEach((f) => {
      if (!perms.editable(f.name)) return;
      let v = form[f.name];
      if (typeof v === 'string') v = v.trim();
      if (v === '') v = null;
      if (f.type === 'number' && v !== null) v = Number(v);
      const old = ticket[f.name] ?? null;
      if (String(v ?? '') !== String(old ?? '')) {
        if (f.required && v === null) patch.__invalid = f.label;
        patch[f.name] = v;
      }
    });
    if (patch.__invalid) return toast('error', `กรุณากรอก ${patch.__invalid}`);
    if (perms.canStatus && form.status !== ticket.status) patch.status = form.status;
    if (perms.canAssign && (form.assignee_id || null) !== (ticket.assignee_id || null)) patch.assignee_id = form.assignee_id || null;
    if (mod === 'borrows') {
      const b = patch.borrow_date ?? ticket.borrow_date; const r = patch.return_date ?? ticket.return_date;
      if (b && r && r < b) return toast('error', 'วันที่คืนต้องไม่ก่อนวันที่ยืม');
    }
    setBusy(true);
    try {
      let updated = ticket;
      if (Object.keys(patch).length) updated = await updateTicket(mod, id, patch);
      if (newImages.length) await uploadAttachments(mod, id, newImages, 'image');
      if (newDocs.length) await uploadAttachments(mod, id, newDocs, 'document');
      setTicket(updated); setForm(updated);
      setNewImages([]); setNewDocs([]); setEdit(false);
      await loadAttachments();
      toast('success', 'บันทึกข้อมูลสำเร็จ');
      onChanged?.();
    } catch (err) {
      toast('error', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const takeTask = async () => {
    if (!(await confirm(`ต้องการรับผิดชอบงาน ${id} ใช่หรือไม่?`))) return;
    setBusy(true);
    try {
      const updated = await updateTicket(mod, id, { assignee_id: uid });
      setTicket(updated); setForm(updated);
      toast('success', 'คุณรับผิดชอบงานนี้แล้ว');
      onChanged?.();
    } catch (err) { toast('error', errorMessage(err)); }
    setBusy(false);
  };

  const remove = async () => {
    if (!(await confirm(`ยืนยันการลบ/ยกเลิกรายการ ${id} อย่างถาวร?`, { danger: true, confirmText: 'ลบรายการ' }))) return;
    setBusy(true);
    try {
      const n = await deleteTickets(mod, [id]);
      if (!n) throw new Error('ไม่สามารถลบรายการนี้ได้ (อาจไม่มีสิทธิ์ หรือสถานะเปลี่ยนไปแล้ว)');
      toast('success', 'ลบรายการสำเร็จ');
      onChanged?.();
      onClose();
    } catch (err) { toast('error', errorMessage(err)); setBusy(false); }
  };

  const removeAttachment = async (att) => {
    if (!(await confirm(`ลบไฟล์ "${att.file_name}"?`, { danger: true, confirmText: 'ลบไฟล์' }))) return;
    try { await deleteAttachment(att); await loadAttachments(); toast('success', 'ลบไฟล์แล้ว'); }
    catch (err) { toast('error', errorMessage(err)); }
  };

  const download = async (att) => {
    try { window.location.assign(await downloadUrl(att)); }
    catch (err) { toast('error', errorMessage(err)); }
  };

  const send = async () => {
    const body = msg.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const c = await addComment(mod, id, body);
      setComments((list) => (list.some((x) => x.id === c.id) ? list : [...list, c]));
      setMsg('');
    } catch (err) { toast('error', errorMessage(err)); }
    setSending(false);
  };

  const printReport = () => print(
    <OfficialReport module={mod} ticket={ticket} imageUrls={imageUrls} assigneeName={ticket.assignee_id ? profileName(ticket.assignee_id) : ''} />,
    `Report_${id}`,
  );

  const cancelEdit = () => { setForm(ticket); setNewImages([]); setNewDocs([]); setEdit(false); };

  return (
    <Modal title={`รายละเอียด${m.label}`} icon={FileText} onClose={onClose} busy={busy} size="max-w-4xl"
      footer={ticket && <>
        {!edit && perms.canDelete && (
          <button className="btn-danger mr-auto" onClick={remove}><Trash2 className="h-4 w-4" /> {mod === 'cctv' ? 'ลบกล้อง' : 'ลบ/ยกเลิกรายการ'}</button>
        )}
        {edit ? (
          <>
            <button className="btn-secondary" onClick={cancelEdit}><X className="h-4 w-4" /> ยกเลิก</button>
            <button className="btn-primary" onClick={save}>บันทึกการแก้ไข</button>
          </>
        ) : (
          <>
            {mod !== 'cctv' && <button className="btn-secondary" onClick={printReport}><Printer className="h-4 w-4" /> พิมพ์ / PDF</button>}
            {perms.canEdit && <button className="btn-primary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /> แก้ไขข้อมูล</button>}
            <button className="btn bg-slate-800 text-white hover:bg-slate-700" onClick={onClose}>ปิด</button>
          </>
        )}
      </>}>
      {loading ? <FullPageSpinner /> : notFound ? (
        <div className="p-10 text-center text-slate-500">ไม่พบรายการ {id} หรือคุณไม่มีสิทธิ์เข้าถึง</div>
      ) : (
        <div className="space-y-5 bg-slate-50 p-4 md:p-6">
          {/* header */}
          <div className="card relative p-5 md:p-6">
            {!perms.canEdit && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">
                <Lock className="h-3 w-3" /> ดูได้อย่างเดียว
              </span>
            )}
            <span className="inline-block rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-1.5 font-mono text-xs font-black text-indigo-700">ID: {ticket.id}</span>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StatusBadge status={ticket.status} />
              {ticket.assignee_id ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  <UserCog className="h-3.5 w-3.5 text-indigo-500" /> ผู้รับผิดชอบ: {profileName(ticket.assignee_id)}
                </span>
              ) : perms.canTake && (
                <button className="btn bg-emerald-500 px-3 py-1.5 text-xs text-white hover:bg-emerald-600" onClick={takeTask}>
                  <Hand className="h-3.5 w-3.5" /> ดึงงานเข้ารับผิดชอบ
                </button>
              )}
              <span className="text-xs text-slate-400">สร้างเมื่อ {fmtDateTime(ticket.created_at)}{ticket.created_by && ` โดย ${profileName(ticket.created_by)}`}</span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t pt-5 md:grid-cols-2">
              {m.fields.map((f) => (edit ? (
                <Field key={f.name} field={f} value={form[f.name]} onChange={setField} disabled={!perms.editable(f.name)} />
              ) : (
                <div key={f.name} className={f.full || f.type === 'textarea' ? 'md:col-span-2' : ''}>
                  <p className="text-xs font-semibold text-slate-500">{f.label}</p>
                  <p className={`mt-0.5 break-words text-sm font-medium text-slate-900 ${f.type === 'textarea' ? 'whitespace-pre-wrap rounded-xl border bg-slate-50 p-3' : ''}`}>
                    {fmtValue(f, ticket[f.name])}
                  </p>
                </div>
              )))}
            </div>

            {edit && (perms.canStatus || perms.canAssign) && (
              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-dashed pt-5 md:grid-cols-2">
                {perms.canStatus && (
                  <div>
                    <label className="label" htmlFor="d-status">อัปเดตสถานะงาน</label>
                    <select id="d-status" className="input font-semibold" value={form.status} onChange={(e) => setField('status', e.target.value)}>
                      {m.statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
                    </select>
                  </div>
                )}
                {perms.canAssign && (
                  <div>
                    <label className="label" htmlFor="d-assignee">มอบหมายผู้รับผิดชอบ</label>
                    <select id="d-assignee" className="input" value={form.assignee_id || ''} onChange={(e) => setField('assignee_id', e.target.value)}>
                      <option value="">-- ไม่ระบุ --</option>
                      {assignableStaff.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({ROLE_LABELS[p.role]})</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* images */}
          {(images.length > 0 || edit) && (
            <div className="card p-5 md:p-6">
              <h4 className="mb-4 flex items-center gap-2 border-b pb-3 text-sm font-black"><ImageIcon className="h-4 w-4 text-blue-500" /> ภาพประกอบ ({images.length})</h4>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((a) => (
                  <div key={a.id} className="group relative aspect-square overflow-hidden rounded-xl border bg-slate-100">
                    {urls[a.storage_path]
                      ? <img src={urls[a.storage_path]} alt={a.file_name} loading="lazy" className="h-full w-full cursor-pointer object-cover"
                          onClick={() => setLightbox(imageUrls.indexOf(urls[a.storage_path]))} />
                      : <div className="flex h-full items-center justify-center"><Spinner /></div>}
                    {!edit && <ZoomIn className="pointer-events-none absolute bottom-2 right-2 h-5 w-5 text-white opacity-0 drop-shadow group-hover:opacity-100" />}
                    {edit && perms.canEdit && (
                      <button onClick={() => removeAttachment(a)} className="absolute right-2 top-2 rounded-full border-2 border-white bg-red-500 p-1.5 text-white shadow" aria-label="ลบรูป">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {edit && perms.canEdit && <div className="mt-4"><FileUploader label="เพิ่มรูปภาพ" kind="image" files={newImages} onChange={setNewImages} maxFiles={30} /></div>}
            </div>
          )}

          {/* documents */}
          {(docs.length > 0 || edit) && (
            <div className="card p-5 md:p-6">
              <h4 className="mb-4 flex items-center gap-2 border-b pb-3 text-sm font-black"><FileText className="h-4 w-4 text-red-500" /> เอกสารแนบ ({docs.length})</h4>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {docs.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl border bg-slate-50 p-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{a.file_name}</span>
                      <span className="text-xs text-slate-400">{fmtBytes(a.size_bytes)}</span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button className="rounded-lg p-2 text-blue-600 hover:bg-blue-50" onClick={() => download(a)} aria-label="ดาวน์โหลด"><Download className="h-4 w-4" /></button>
                      {edit && perms.canEdit && <button className="rounded-lg p-2 text-red-500 hover:bg-red-50" onClick={() => removeAttachment(a)} aria-label="ลบไฟล์"><Trash2 className="h-4 w-4" /></button>}
                    </span>
                  </li>
                ))}
              </ul>
              {edit && perms.canEdit && <div className="mt-4"><FileUploader label="เพิ่มเอกสาร" kind="document" files={newDocs} onChange={setNewDocs} maxFiles={10} /></div>}
            </div>
          )}

          {/* chat */}
          <div className="card p-5 md:p-6">
            <h4 className="mb-4 flex items-center gap-2 border-b pb-3 text-sm font-black"><MessageSquare className="h-4 w-4 text-indigo-500" /> ช่องสนทนา / สอบถามข้อมูล</h4>
            <div ref={chatRef} className="mb-4 max-h-80 space-y-3 overflow-y-auto rounded-xl border bg-slate-50 p-4">
              {comments.length === 0 && <p className="py-8 text-center text-xs text-slate-400">ยังไม่มีข้อความ เริ่มพิมพ์เพื่อพูดคุยได้เลย</p>}
              {comments.map((c) => {
                const mine = c.author_id === uid;
                return (
                  <div key={c.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <span className="mb-1 px-1 text-[10px] font-semibold text-slate-400">
                      {c.author_name} ({ROLE_LABELS[c.author_role] || c.author_role}) • {fmtDateTime(c.created_at)}
                    </span>
                    <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm shadow-sm ${mine ? 'rounded-tr-sm bg-indigo-600 text-white' : 'rounded-tl-sm border bg-white text-slate-800'}`}>
                      {c.body}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input className="input" value={msg} maxLength={2000} placeholder="พิมพ์ข้อความสอบถามหรืออัปเดตงาน..."
                onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} disabled={sending} />
              <button className="btn-primary px-4" onClick={send} disabled={!msg.trim() || sending} aria-label="ส่งข้อความ">
                {sending ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
      {lightbox !== null && lightbox >= 0 && <ImageLightbox images={imageUrls} index={lightbox} onClose={() => setLightbox(null)} />}
    </Modal>
  );
}
