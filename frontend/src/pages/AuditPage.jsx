import { useEffect, useState } from 'react';
import { PageHeader, Pagination, Spinner, EmptyState } from '../components/ui';
import { supabase } from '../lib/supabase';
import { fmtDateTime } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { useUI } from '../context/UIContext';
import { sanitizeSearch } from '../lib/api';

const PAGE_SIZE = 50;
const TABLES = {
  all: 'ทั้งหมด', repairs: 'แจ้งซ่อม', claims: 'เคลม', borrows: 'ยืม-คืน', installations: 'ติดตั้ง',
  inventory: 'คลังสินค้า', cctv_cameras: 'กล้อง', profiles: 'ผู้ใช้งาน', 'auth.users': 'บัญชี (Auth)',
};
const ACTION = { INSERT: 'สร้าง', UPDATE: 'แก้ไข', DELETE: 'ลบ', CREATE_USER: 'สร้างผู้ใช้', DELETE_USER: 'ลบผู้ใช้', RESET_PASSWORD: 'รีเซ็ตรหัสผ่าน' };

function summarize(row) {
  const d = row.new_data || row.old_data || {};
  if (row.action === 'UPDATE') {
    return Object.keys(row.new_data || {}).map((k) => `${k}: ${JSON.stringify(row.old_data?.[k])} → ${JSON.stringify(row.new_data[k])}`).join(', ');
  }
  return d.username || d.name || d.item_name || d.borrow_item || d.project || '';
}

export default function AuditPage() {
  const { toast } = useUI();
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [table, setTable] = useState('all');
  const [record, setRecord] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(0); }, [table, record]);
  useEffect(() => {
    setLoading(true);
    let q = supabase.from('audit_log').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (table !== 'all') q = q.eq('table_name', table);
    const r = sanitizeSearch(record);
    if (r) q = q.ilike('record_id', `%${r}%`);
    q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1).then(({ data, count: c, error }) => {
      if (error) toast('error', errorMessage(error));
      else { setRows(data); setCount(c || 0); }
      setLoading(false);
    });
  }, [page, table, record, toast]);

  return (
    <div>
      <PageHeader title="ประวัติการใช้งานระบบ (Audit Log)" subtitle="บันทึกทุกการสร้าง แก้ไข และลบข้อมูล พร้อมผู้ดำเนินการ" />
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b bg-slate-50/60 p-4 sm:flex-row">
          <select className="input sm:w-auto" value={table} onChange={(e) => setTable(e.target.value)}>
            {Object.entries(TABLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="input sm:w-64" placeholder="ค้นหารหัสรายการ..." value={record} onChange={(e) => setRecord(e.target.value)} />
        </div>
        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="th">เวลา</th><th className="th">ผู้ดำเนินการ</th><th className="th">การกระทำ</th><th className="th">ตาราง / รหัส</th><th className="th">รายละเอียด</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="td whitespace-nowrap text-xs">{fmtDateTime(r.created_at)}</td>
                  <td className="td whitespace-nowrap text-xs font-semibold">{r.actor_name || (r.actor_id ? r.actor_id.slice(0, 8) : 'ระบบ')}</td>
                  <td className="td whitespace-nowrap text-xs">{ACTION[r.action] || r.action}</td>
                  <td className="td whitespace-nowrap text-xs"><span className="block">{TABLES[r.table_name] || r.table_name}</span><span className="font-mono text-[10px] text-slate-500">{r.record_id}</span></td>
                  <td className="td max-w-[480px] break-words text-xs text-slate-600">{summarize(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && rows.length === 0 && <div className="flex justify-center py-10"><Spinner className="h-8 w-8 text-indigo-500" /></div>}
          {!loading && rows.length === 0 && <EmptyState />}
        </div>
        <Pagination page={page} pageSize={PAGE_SIZE} count={count} onPage={setPage} />
      </div>
    </div>
  );
}
