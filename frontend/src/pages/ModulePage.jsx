import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Plus, FileSpreadsheet, FileDown, Search, Trash2, RefreshCw } from 'lucide-react';
import { PageHeader, StatusBadge, EmptyState, Pagination, Spinner, StatCard } from '../components/ui';
import TicketForm from '../components/TicketForm';
import TicketDetail from '../components/TicketDetail';
import { PrintTable } from '../components/OfficialReport';
import { MODULES, ACCENTS, statusLabel } from '../lib/modules';
import { listTickets, deleteTickets, countTickets } from '../lib/api';
import { fmtDate, fmtValue, todayStamp } from '../lib/format';
import { exportExcel } from '../lib/export';
import { errorMessage } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';

const PAGE_SIZE = 25;

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export default function ModulePage() {
  const { module: mod, id: openId } = useParams();
  const m = MODULES[mod];
  const { profile, isAdmin, isEmployee, canModule } = useAuth();
  const { profileName, markModuleRead } = useData();
  const { toast, confirm, print } = useUI();
  const navigate = useNavigate();

  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [scope, setScope] = useState(isEmployee ? 'mine' : 'all');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [stats, setStats] = useState(null);
  const q = useDebounced(search);

  const allowed = m && (mod === 'cctv' ? isAdmin : canModule(mod));

  useEffect(() => { setPage(0); setSelected([]); }, [q, status, scope, mod]);
  useEffect(() => { setScope(isEmployee ? 'mine' : 'all'); setStatus('all'); setSearch(''); }, [mod, isEmployee]);
  useEffect(() => { if (allowed) markModuleRead(mod); }, [mod, allowed, markModuleRead]);

  const load = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    try {
      const res = await listTickets(mod, { page, pageSize: PAGE_SIZE, search: q, status, scope, userId: profile.id });
      setRows(res.data); setCount(res.count);
      if (m.showStats) {
        const s = {};
        await Promise.all(m.statuses.map(async (st) => { s[st] = await countTickets(mod, { status: st }); }));
        setStats(s);
      }
    } catch (err) { toast('error', errorMessage(err)); }
    setLoading(false);
  }, [allowed, mod, page, q, status, scope, profile.id, m, toast]);

  useEffect(() => { load(); }, [load]);

  if (!m) return <Navigate to="/app" replace />;
  if (!allowed) return <div className="card p-10 text-center text-slate-500">คุณไม่มีสิทธิ์เข้าถึงเมนูนี้</div>;

  const accent = ACCENTS[m.accent];
  const canCreate = m.adminOnlyCreate ? isAdmin : canModule(mod);
  const pageTitle = isAdmin || mod === 'cctv' ? m.title : isEmployee && scope === 'mine' ? `${m.label} (งานของฉัน)` : `${m.label}ของฉัน`;

  const exportColumns = [
    { header: 'ID', key: 'id', width: 22 },
    ...m.fields.map((f) => ({ header: f.label, key: f.name, width: f.type === 'textarea' ? 40 : 20, value: (r) => (f.type === 'number' ? r[f.name] : fmtValue(f, r[f.name])) })),
    { header: 'สถานะ', key: 'status', value: (r) => statusLabel(r.status) },
    { header: 'ผู้รับผิดชอบ', key: 'assignee_id', value: (r) => (r.assignee_id ? profileName(r.assignee_id) : '-') },
    { header: 'วันที่สร้าง', key: 'created_at', value: (r) => new Date(r.created_at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) },
  ];

  const fetchAll = async () => (await listTickets(mod, { search: q, status, scope, userId: profile.id, all: true })).data;

  const doExcel = async () => {
    setExporting(true);
    try { await exportExcel(`${mod}_${todayStamp()}.xlsx`, exportColumns, await fetchAll(), m.label); }
    catch (err) { toast('error', errorMessage(err)); }
    setExporting(false);
  };

  const doPdf = async () => {
    setExporting(true);
    try {
      const data = await fetchAll();
      const cols = [
        { header: 'ID', key: 'id' },
        ...(m.dateField ? [{ header: 'วันที่', key: 'd', value: (r) => fmtDate(r[m.dateField]) }] : []),
        { header: m.fields.find((f) => f.name === m.titleField)?.label || 'รายการ', key: m.titleField },
        ...(m.subField ? [{ header: m.fields.find((f) => f.name === m.subField)?.label, key: m.subField }] : []),
        { header: 'ผู้รับผิดชอบ', key: 'a', value: (r) => (r.assignee_id ? profileName(r.assignee_id) : '-') },
        { header: 'สถานะ', key: 's', value: (r) => statusLabel(r.status) },
      ];
      await print(<PrintTable title={m.title} columns={cols} rows={data} />, `${mod}_${todayStamp()}`);
    } catch (err) { toast('error', errorMessage(err)); }
    setExporting(false);
  };

  const bulkDelete = async () => {
    if (!selected.length) return;
    if (!(await confirm(`ยืนยันการลบ ${selected.length} รายการอย่างถาวร?`, { danger: true, confirmText: 'ลบ' }))) return;
    try {
      const n = await deleteTickets(mod, selected);
      toast('success', `ลบสำเร็จ ${n} รายการ`);
      setSelected([]);
      load();
    } catch (err) { toast('error', errorMessage(err)); }
  };

  const toggleAll = (e) => setSelected(e.target.checked ? rows.map((r) => r.id) : []);
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div>
      <PageHeader title={pageTitle} subtitle="ค้นหา กรอง และจัดการข้อมูลในระบบ" actions={<>
        <button className="btn-secondary" onClick={doExcel} disabled={exporting}><FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Excel</button>
        <button className="btn-secondary" onClick={doPdf} disabled={exporting}><FileDown className="h-4 w-4 text-red-500" /> PDF</button>
        {canCreate && <button className={`btn text-white ${accent.bg} ${accent.hover}`} onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> สร้างรายการใหม่</button>}
      </>} />

      {m.showStats && stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="ทั้งหมด" value={Object.values(stats).reduce((a, b) => a + b, 0)} />
          {m.statuses.map((s) => <StatCard key={s} label={statusLabel(s)} value={stats[s]} />)}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b bg-slate-50/60 p-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-700"><m.icon className={`h-4 w-4 ${accent.text}`} /> ข้อมูล ({count})</h3>
            {isAdmin && selected.length > 0 && (
              <button className="btn-danger px-3 py-1.5 text-xs" onClick={bulkDelete}><Trash2 className="h-3.5 w-3.5" /> ลบ ({selected.length})</button>
            )}
            <button className="btn-ghost px-2 py-1.5" onClick={load} aria-label="รีเฟรช"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9 sm:w-64" placeholder="ค้นหาข้อมูล..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="input sm:w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">สถานะ: ทั้งหมด</option>
              {m.statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
            {(isAdmin || isEmployee) && mod !== 'cctv' && (
              <select className="input sm:w-auto" value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="all">งานทั้งหมด</option>
                <option value="mine">งานของฉัน</option>
                <option value="unassigned">ยังไม่มีผู้รับผิดชอบ</option>
              </select>
            )}
          </div>
        </div>

        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead>
              <tr>
                {isAdmin && <th className="th w-10"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={rows.length > 0 && selected.length === rows.length} onChange={toggleAll} aria-label="เลือกทั้งหมด" /></th>}
                <th className="th">ID / วันที่</th>
                <th className="th">{mod === 'cctv' ? 'ชื่อสถานที่ / พิกัด' : 'รายการ'}</th>
                <th className="th">ผู้รับผิดชอบ</th>
                <th className="th text-center">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/app/m/${mod}/${r.id}`)} className={`cursor-pointer hover:bg-slate-50 ${selected.includes(r.id) ? accent.soft : ''}`}>
                  {isAdmin && <td className="td" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`เลือก ${r.id}`} /></td>}
                  <td className="td">
                    <span className={`block font-mono text-xs font-black ${accent.text}`}>{r.id}</span>
                    <span className="text-[11px] text-slate-500">{m.dateField ? fmtDate(r[m.dateField]) : fmtDate(r.created_at)}</span>
                  </td>
                  <td className="td max-w-[320px]">
                    <span className="block truncate font-semibold text-slate-800">{r[m.titleField] || '-'}</span>
                    <span className="block truncate text-[11px] text-slate-500">{mod === 'cctv' ? `${r.lat}, ${r.lng}` : r[m.subField] || ''}</span>
                  </td>
                  <td className="td text-xs font-semibold text-indigo-600">{r.assignee_id ? profileName(r.assignee_id) : '-'}</td>
                  <td className="td text-center"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && rows.length === 0 && <div className="flex justify-center py-10"><Spinner className="h-8 w-8 text-indigo-500" /></div>}
          {!loading && rows.length === 0 && <EmptyState />}
        </div>
        <Pagination page={page} pageSize={PAGE_SIZE} count={count} onPage={setPage} />
      </div>

      {creating && <TicketForm module={mod} onClose={() => setCreating(false)} onCreated={() => load()} />}
      {openId && <TicketDetail key={openId} module={mod} id={openId} onClose={() => navigate(`/app/m/${mod}`)} onChanged={load} />}
    </div>
  );
}
