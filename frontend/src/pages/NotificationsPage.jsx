import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, ListChecks, RotateCcw, Wrench, ShieldCheck, Handshake, Hammer, Package, UserPlus, Video, MessageSquare } from 'lucide-react';
import { PageHeader, EmptyState } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';
import { MODULES } from '../lib/modules';

const ICONS = { repairs: Wrench, claims: ShieldCheck, borrows: Handshake, installations: Hammer, inventory: Package, cctv: Video, users: UserPlus };

export default function NotificationsPage() {
  const { notifications, markRead, removeNotifications } = useData();
  const { toast, confirm } = useUI();
  const navigate = useNavigate();
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState([]);

  const list = useMemo(() => notifications.filter((n) => {
    if (status === 'unread' && n.is_read) return false;
    if (status === 'read' && !n.is_read) return false;
    if (type !== 'all' && (n.entity_type || 'system') !== type) return false;
    const d = new Date(n.created_at);
    if (from && d < new Date(`${from}T00:00:00+07:00`)) return false;
    if (to && d > new Date(`${to}T23:59:59+07:00`)) return false;
    return true;
  }), [notifications, status, type, from, to]);

  const open = (n) => {
    if (selectMode) { setSelected((s) => (s.includes(n.id) ? s.filter((x) => x !== n.id) : [...s, n.id])); return; }
    markRead([n.id]).catch(() => {});
    if (n.entity_type === 'users') navigate('/app/users');
    else if (n.entity_type && MODULES[n.entity_type] && n.entity_id) navigate(`/app/m/${n.entity_type}/${n.entity_id}`);
  };

  const del = async () => {
    if (!selected.length) return toast('error', 'กรุณาเลือกรายการที่ต้องการลบ');
    if (!(await confirm(`ลบการแจ้งเตือน ${selected.length} รายการ?`, { danger: true, confirmText: 'ลบ' }))) return;
    try { await removeNotifications(selected); setSelected([]); setSelectMode(false); toast('success', 'ลบการแจ้งเตือนสำเร็จ'); }
    catch (err) { toast('error', errorMessage(err)); }
  };

  const readAll = async () => {
    try { await markRead(notifications.filter((n) => !n.is_read).map((n) => n.id)); }
    catch (err) { toast('error', errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader title="การแจ้งเตือน" subtitle="ความเคลื่อนไหวของงานแบบเรียลไทม์" actions={selectMode ? <>
        <button className="btn-danger" onClick={del}><Trash2 className="h-4 w-4" /> ลบที่เลือก ({selected.length})</button>
        <button className="btn-secondary" onClick={() => { setSelectMode(false); setSelected([]); }}>ยกเลิก</button>
      </> : <>
        <button className="btn-secondary" onClick={readAll}><CheckCheck className="h-4 w-4 text-indigo-500" /> อ่านทั้งหมด</button>
        <button className="btn-secondary" onClick={() => setSelectMode(true)}><ListChecks className="h-4 w-4 text-indigo-500" /> จัดการหลายรายการ</button>
      </>} />

      <div className="card mb-4 flex flex-col flex-wrap gap-3 p-4 md:flex-row md:items-center">
        <select className="input md:w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">สถานะ: ทั้งหมด</option><option value="unread">ยังไม่ได้อ่าน</option><option value="read">อ่านแล้ว</option>
        </select>
        <select className="input md:w-auto" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">หมวดหมู่: ทั้งหมด</option>
          {Object.values(MODULES).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          <option value="users">ผู้ใช้งาน</option><option value="system">ระบบ</option>
        </select>
        <div className="flex flex-1 items-center gap-2">
          <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="ตั้งแต่วันที่" />
          <span className="text-slate-400">-</span>
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="ถึงวันที่" />
        </div>
        {(status !== 'all' || type !== 'all' || from || to) && (
          <button className="btn-ghost text-xs text-indigo-600" onClick={() => { setStatus('all'); setType('all'); setFrom(''); setTo(''); }}><RotateCcw className="h-3.5 w-3.5" /> ล้างตัวกรอง</button>
        )}
      </div>

      <div className="card overflow-hidden">
        {selectMode && list.length > 0 && (
          <label className="flex items-center gap-3 border-b bg-indigo-50/60 p-4 text-sm font-bold text-indigo-900">
            <input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={selected.length === list.length}
              onChange={(e) => setSelected(e.target.checked ? list.map((n) => n.id) : [])} /> เลือกทั้งหมด ({list.length})
          </label>
        )}
        <div className="max-h-[65vh] divide-y overflow-y-auto">
          {list.length === 0 && <EmptyState text="ไม่พบการแจ้งเตือน" />}
          {list.map((n) => {
            const Icon = n.kind === 'comment' ? MessageSquare : ICONS[n.entity_type] || Bell;
            return (
              <button key={n.id} onClick={() => open(n)}
                className={`flex w-full items-start gap-4 border-l-4 p-4 text-left transition ${n.is_read ? 'border-transparent bg-white hover:bg-slate-50' : 'border-indigo-500 bg-indigo-50/70 hover:bg-indigo-100/60'}`}>
                {selectMode && <input type="checkbox" readOnly checked={selected.includes(n.id)} className="pointer-events-none mt-3 h-5 w-5 accent-indigo-600" />}
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${n.is_read ? 'bg-slate-100 text-slate-400' : 'bg-indigo-600 text-white'}`}><Icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className={`block whitespace-pre-wrap break-words text-sm ${n.is_read ? 'text-slate-600' : 'font-bold text-indigo-900'}`}>
                    {!n.is_read && <span className="mr-2 rounded-full bg-red-500 px-2 py-0.5 text-[10px] text-white">ใหม่</span>}{n.message}
                  </span>
                  <span className="mt-1 block text-xs text-slate-400">{fmtDateTime(n.created_at)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
