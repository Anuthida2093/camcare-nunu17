import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { Modal, Field, Spinner } from './ui';
import FileUploader from './FileUploader';
import { MODULES, ACCENTS, statusLabel } from '../lib/modules';
import { createTicket, uploadAttachments } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';

function initialValues(mod, profile) {
  const v = {};
  MODULES[mod].fields.forEach((f) => {
    if (f.auto) return;
    if (f.prefill) v[f.name] = profile?.[f.prefill] || '';
    else if (f.defaultValue) v[f.name] = f.defaultValue();
    else v[f.name] = '';
  });
  return v;
}

export default function TicketForm({ module: mod, onClose, onCreated }) {
  const m = MODULES[mod];
  const { profile, isAdmin } = useAuth();
  const { assignableStaff } = useData();
  const { toast } = useUI();
  const [values, setValues] = useState(() => initialValues(mod, profile));
  const [status, setStatus] = useState(m.statuses[0]);
  const [assignee, setAssignee] = useState('');
  const [images, setImages] = useState([]);
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const accent = ACCENTS[m.accent];

  const setField = (name, value) => setValues((v) => ({ ...v, [name]: value }));

  const geocode = async () => {
    const q = String(values.name || '').trim();
    if (q.length < 3) return toast('error', 'กรุณาพิมพ์ชื่อสถานที่อย่างน้อย 3 ตัวอักษร');
    setGeoBusy(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=th&q=${encodeURIComponent(q)}`,
        { headers: { 'Accept-Language': 'th' } });
      const data = await res.json();
      if (!data?.length) toast('error', 'ไม่พบพิกัดของสถานที่นี้ กรุณากรอกเอง');
      else setValues((v) => ({ ...v, lat: Number(data[0].lat).toFixed(6), lng: Number(data[0].lon).toFixed(6) }));
    } catch { toast('error', 'ค้นหาพิกัดไม่สำเร็จ'); }
    setGeoBusy(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (mod === 'borrows' && values.return_date && values.borrow_date && values.return_date < values.borrow_date) {
      return toast('error', 'วันที่คืนต้องไม่ก่อนวันที่ยืม');
    }
    setBusy(true);
    try {
      const payload = {};
      m.fields.forEach((f) => {
        if (f.auto) return;
        const raw = values[f.name];
        const v = typeof raw === 'string' ? raw.trim() : raw;
        payload[f.name] = v === '' ? null : (f.type === 'number' ? Number(v) : v);
      });
      if (m.chooseStatusOnCreate) payload.status = status;
      if (isAdmin && assignee) payload.assignee_id = assignee;
      const row = await createTicket(mod, payload);
      let uploadError = null;
      try {
        if (images.length) await uploadAttachments(mod, row.id, images, 'image');
        if (docs.length) await uploadAttachments(mod, row.id, docs, 'document');
      } catch (err) { uploadError = err; }
      if (uploadError) toast('error', `บันทึกรายการ ${row.id} แล้ว แต่อัปโหลดไฟล์บางไฟล์ไม่สำเร็จ: ${errorMessage(uploadError)}`);
      else toast('success', `บันทึกรายการ ${row.id} สำเร็จ`);
      onCreated?.(row);
      onClose();
    } catch (err) {
      toast('error', errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={m.formTitle} icon={m.icon} headerClass={accent.bg} onClose={onClose} busy={busy} size="max-w-2xl"
      footer={<>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>ยกเลิก</button>
        <button type="submit" form="ticket-form" className={`btn text-white ${accent.bg} ${accent.hover}`} disabled={busy}>บันทึกข้อมูล</button>
      </>}>
      <form id="ticket-form" onSubmit={submit} className="space-y-5 p-5 md:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {m.fields.filter((f) => !f.auto).map((f) => (
            <div key={f.name} className={f.full ? 'md:col-span-2' : ''}>
              <Field field={{ ...f, full: false }} value={values[f.name]} onChange={setField} disabled={busy} />
              {f.geocode && (
                <button type="button" onClick={geocode} disabled={geoBusy} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline">
                  {geoBusy ? <Spinner className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />} ค้นหาพิกัดจากชื่อสถานที่
                </button>
              )}
            </div>
          ))}
        </div>

        {m.chooseStatusOnCreate && (
          <div>
            <label className="label" htmlFor="create-status">สถานะเริ่มต้น</label>
            <select id="create-status" className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              {m.statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </div>
        )}

        {isAdmin && (
          <div className="border-t border-dashed pt-4">
            <label className="label" htmlFor="create-assignee">มอบหมายผู้รับผิดชอบ</label>
            <select id="create-assignee" className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">-- ยังไม่ระบุ --</option>
              {assignableStaff.map((p) => <option key={p.id} value={p.id}>{p.full_name} (@{p.username})</option>)}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 border-t pt-4 md:grid-cols-2">
          <FileUploader label="รูปภาพประกอบ" kind="image" files={images} onChange={setImages} disabled={busy} maxFiles={30} />
          <FileUploader label="เอกสารแนบ" kind="document" files={docs} onChange={setDocs} disabled={busy} maxFiles={10} />
        </div>
      </form>
    </Modal>
  );
}
