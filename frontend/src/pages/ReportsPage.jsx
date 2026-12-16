import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileSpreadsheet, FileDown, Search } from 'lucide-react';
import { PageHeader, StatusBadge, EmptyState, Pagination, Spinner } from '../components/ui';
import { PrintTable } from '../components/OfficialReport';
import { MODULES, ALL_MODULE_KEYS, statusLabel } from '../lib/modules';
import { listAllTickets } from '../lib/api';
import { fmtDate, todayStamp } from '../lib/format';
import { exportExcel } from '../lib/export';
import { errorMessage } from '../lib/errors';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';

const PAGE_SIZE = 25;

export default function ReportsPage() {
  const { profileName } = useData();
  const { toast, print } = useUI();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [module, setModule] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(0); }, 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setPage(0); }, [module]);
  useEffect(() => {
    setLoading(true);
    listAllTickets({ page, pageSize: PAGE_SIZE, search: q, module })
      .then((r) => { setRows(r.data); setCount(r.count); })
      .catch((err) => toast('error', errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, q, module, toast]);

  const columns = [
    { header: 'วันที่', key: 'ticket_date', value: (r) => fmtDate(r.ticket_date || r.created_at) },
    { header: 'ID', key: 'id', width: 22 },
    { header: 'หมวดหมู่', key: 'module', value: (r) => MODULES[r.module].label },
    { header: 'รายการ', key: 'title', width: 30 },
    { header: 'รายละเอียด', key: 'detail', width: 40 },
    { header: 'ผู้แจ้ง', key: 'person' },
    { header: 'ผู้รับผิดชอบ', key: 'assignee_id', value: (r) => (r.assignee_id ? profileName(r.assignee_id) : '-') },
    { header: 'สถานะ', key: 'status', value: (r) => statusLabel(r.status) },
  ];

  const fetchAll = async () => (await listAllTickets({ search: q, module, all: true })).data;
  const doExcel = async () => {
    setBusy(true);
    try { await exportExcel(`All_Reports_${todayStamp()}.xlsx`, columns, await fetchAll(), 'Reports'); }
    catch (err) { toast('error', errorMessage(err)); }
    setBusy(false);
  };
  const doPdf = async () => {
    setBusy(true);
    try { await print(<PrintTable title="รายงานรวมทุกประเภท" columns={columns.filter((c) => c.key !== 'detail')} rows={await fetchAll()} />, `All_Reports_${todayStamp()}`); }
    catch (err) { toast('error', errorMessage(err)); }
    setBusy(false);
  };

  return (
    <div>
      <PageHeader title="แบบฟอร์มรายงาน (Reports)" subtitle="ค้นหารายการทุกประเภท คลิกเพื่อเปิดและพิมพ์ใบรายงาน PDF" actions={<>
        <button className="btn-secondary" onClick={doExcel} disabled={busy}><FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Excel</button>
        <button className="btn-secondary" onClick={doPdf} disabled={busy}><FileDown className="h-4 w-4 text-red-500" /> PDF</button>
      </>} />
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b bg-slate-50/60 p-4 md:flex-row md:items-center md:justify-between">
          <h3 className="text-sm font-bold text-slate-700">เอกสารทั้งหมด ({count})</h3>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9 sm:w-64" placeholder="ค้นหา ID หรือข้อมูล..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <select className="input sm:w-auto" value={module} onChange={(e) => setModule(e.target.value)}>
              <option value="all">หมวดหมู่: ทั้งหมด</option>
              {ALL_MODULE_KEYS.map((k) => <option key={k} value={k}>{MODULES[k].label}</option>)}
            </select>
          </div>
        </div>
        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead><tr><th className="th">วันที่ / ID</th><th className="th">หมวดหมู่</th><th className="th">รายละเอียด / ผู้แจ้ง</th><th className="th">ผู้รับผิดชอบ</th><th className="th text-center">สถานะ</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={`${r.module}-${r.id}`} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/app/m/${r.module}/${r.id}`)}>
                  <td className="td"><span className="block font-semibold">{fmtDate(r.ticket_date || r.created_at)}</span><span className="font-mono text-[10px] text-slate-500">{r.id}</span></td>
                  <td className="td"><span className="rounded border bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">{MODULES[r.module].label}</span></td>
                  <td className="td max-w-[280px]"><span className="block truncate font-semibold">{r.title}</span><span className="text-[11px] text-slate-500">{r.person}</span></td>
                  <td className="td text-xs font-semibold text-indigo-600">{r.assignee_id ? profileName(r.assignee_id) : '-'}</td>
                  <td className="td text-center"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && rows.length === 0 && <div className="flex justify-center py-10"><Spinner className="h-8 w-8 text-indigo-500" /></div>}
          {!loading && rows.length === 0 && <EmptyState text="ไม่พบเอกสาร" />}
        </div>
        <Pagination page={page} pageSize={PAGE_SIZE} count={count} onPage={setPage} />
      </div>
    </div>
  );
}
