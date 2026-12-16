import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, ClipboardList, CheckCircle2, Hourglass, Pin, Search, History } from 'lucide-react';
import { PageHeader, StatusBadge, StatCard, Spinner, EmptyState } from '../components/ui';
import TicketForm from '../components/TicketForm';
import { MODULES, TICKET_MODULES, DONE_STATUSES, ACCENTS, ROLE_LABELS } from '../lib/modules';
import { countTickets, listTickets, listAllTickets } from '../lib/api';
import { fmtDate } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';

export default function DashboardPage() {
  const { isAdmin } = useAuth();
  return isAdmin ? <AdminDashboard /> : <UserDashboard />;
}

function AdminDashboard() {
  const { toast } = useUI();
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState({});

  useEffect(() => {
    (async () => {
      try {
        const s = {};
        await Promise.all(TICKET_MODULES.map(async (k) => {
          const [total, done] = await Promise.all([countTickets(k), countTickets(k, { statusIn: DONE_STATUSES })]);
          s[k] = { total, done };
        }));
        setStats(s);
        const r = {};
        await Promise.all(TICKET_MODULES.map(async (k) => { r[k] = (await listTickets(k, { pageSize: 5 })).data; }));
        setRecent(r);
      } catch (err) { toast('error', errorMessage(err)); }
    })();
  }, [toast]);

  if (!stats) return <div className="flex justify-center py-20"><Spinner className="h-10 w-10 text-indigo-600" /></div>;
  const total = TICKET_MODULES.reduce((a, k) => a + stats[k].total, 0);
  const done = TICKET_MODULES.reduce((a, k) => a + stats[k].done, 0);
  const pending = total - done;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
  const maxModule = Math.max(1, ...TICKET_MODULES.map((k) => stats[k].total));

  return (
    <div className="space-y-6">
      <PageHeader title="ภาพรวมระบบ (Dashboard)" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {TICKET_MODULES.map((k) => (
          <StatCard key={k} label={`${MODULES[k].label}ทั้งหมด`} value={stats[k].total} icon={MODULES[k].icon}
            tone={`${ACCENTS[MODULES[k].accent].text} ${ACCENTS[MODULES[k].accent].soft}`} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h3 className="mb-4 font-bold">สัดส่วนสถานะงานทั้งหมด</h3>
          <div className="mb-3 flex h-9 w-full overflow-hidden rounded-full bg-slate-100">
            <div style={{ width: `${pct(pending)}%` }} className="flex items-center justify-center bg-amber-400 text-xs font-bold text-white">{pct(pending) > 6 && `${pct(pending)}%`}</div>
            <div style={{ width: `${pct(done)}%` }} className="flex items-center justify-center bg-emerald-500 text-xs font-bold text-white">{pct(done) > 6 && `${pct(done)}%`}</div>
          </div>
          <div className="flex justify-between text-sm font-semibold text-slate-500">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-amber-400" /> รอดำเนินการ ({pending})</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-emerald-500" /> เสร็จสิ้น ({done})</span>
          </div>
        </div>
        <div className="card p-6">
          <h3 className="mb-4 font-bold">ปริมาณงานแต่ละประเภท</h3>
          <div className="flex h-32 items-end gap-3 border-b pb-2">
            {TICKET_MODULES.map((k) => (
              <div key={k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                <div style={{ height: `${Math.max((stats[k].total / maxModule) * 100, 4)}%` }} className={`w-full rounded-t-lg ${ACCENTS[MODULES[k].accent].bar}`} />
                <span className="mt-2 w-full truncate text-center text-[11px] font-semibold text-slate-500 md:text-xs">{MODULES[k].label} ({stats[k].total})</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {TICKET_MODULES.map((k) => (
          <div key={k} className="card p-6">
            <div className="mb-4 flex items-center justify-between border-b pb-2">
              <h3 className="font-bold">{MODULES[k].label}ล่าสุด</h3>
              <Link to={`/app/m/${k}`} className="text-xs font-semibold text-indigo-600 hover:underline">ดูทั้งหมด</Link>
            </div>
            <div className="space-y-2">
              {(recent[k] || []).map((r) => (
                <Link key={r.id} to={`/app/m/${k}/${r.id}`} className="flex items-center justify-between gap-2 rounded-xl border bg-slate-50 p-3 hover:bg-slate-100">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-700">{r[MODULES[k].titleField]}</span>
                    <span className="text-xs text-slate-500">{r.id} • {fmtDate(r[MODULES[k].dateField] || r.created_at)}</span>
                  </span>
                  <StatusBadge status={r.status} />
                </Link>
              ))}
              {recent[k] && recent[k].length === 0 && <p className="py-4 text-center text-sm text-slate-400">ไม่มีข้อมูล</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TaskSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef(null);

  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (!q.trim()) { setResults([]); return undefined; }
    const t = setTimeout(async () => {
      try {
        const res = await listAllTickets({ search: q, unassigned: true, pageSize: 8 });
        setResults(res.data.filter((r) => r.module !== 'inventory'));
        setOpen(true);
      } catch { setResults([]); }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="relative w-full md:w-80" ref={ref}>
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input className="input pl-9" placeholder="พิมพ์ค้นหา ID, โครงการ, อุปกรณ์..." value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => q && setOpen(true)} />
      {open && q && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border bg-white shadow-2xl">
          {results.length === 0 ? <p className="p-4 text-center text-sm text-slate-500">ไม่พบงานที่ยังไม่มีผู้รับผิดชอบ</p> : results.map((r) => (
            <button key={r.id} className="block w-full border-b p-3 text-left hover:bg-indigo-50" onClick={() => navigate(`/app/m/${r.module}/${r.id}`)}>
              <span className="flex items-center justify-between"><span className="font-mono text-sm font-black text-indigo-700">{r.id}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{MODULES[r.module].label}</span></span>
              <span className="mt-1 block truncate text-xs text-slate-500">{r.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserDashboard() {
  const { profile, isEmployee, canModule } = useAuth();
  const { toast } = useUI();
  const [recent, setRecent] = useState(null);
  const [stats, setStats] = useState(null);
  const [creating, setCreating] = useState(null);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const res = await listAllTickets({ scope: 'mine', userId: profile.id, pageSize: 10 });
      setRecent(res.data);
      if (isEmployee) {
        const s = { total: 0, done: 0 };
        await Promise.all(TICKET_MODULES.map(async (k) => {
          const [t, d] = await Promise.all([countTickets(k, { assignee: profile.id }), countTickets(k, { assignee: profile.id, statusIn: DONE_STATUSES })]);
          s.total += t; s.done += d;
        }));
        setStats(s);
      }
    } catch (err) { toast('error', errorMessage(err)); }
  };
  useEffect(() => { load(); }, [profile.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const quick = ['repairs', 'installations', 'claims', 'borrows'].filter((k) => canModule(k));
  const perms = isEmployee ? 'พนักงาน (เข้าถึงทุกเมนู)' : (profile.permissions || []).map((p) => MODULES[p]?.label).join(', ') || 'ไม่มีสิทธิ์พิเศษ';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 rounded-3xl bg-gradient-to-r from-indigo-600 to-blue-700 p-6 text-white shadow-lg md:flex-row md:items-center md:justify-between md:p-8">
        <div>
          <h1 className="text-xl font-black md:text-2xl">สวัสดี, {profile.full_name}</h1>
          <p className="mt-1 text-xs text-indigo-100 md:text-sm">{ROLE_LABELS[profile.role]} • สิทธิ์การใช้งาน: {perms}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {quick.map((k) => (
            <button key={k} onClick={() => setCreating(k)} className="btn border border-white/30 bg-white/15 px-3 py-2 text-xs text-white hover:bg-white hover:text-indigo-700 md:text-sm">
              <Plus className="h-4 w-4" /> {MODULES[k].label}
            </button>
          ))}
        </div>
      </div>

      {isEmployee && stats && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard label="งานที่รับผิดชอบทั้งหมด" value={stats.total} icon={ClipboardList} />
          <StatCard label="งานที่เสร็จสิ้นแล้ว" value={stats.done} icon={CheckCircle2} tone="bg-emerald-100 text-emerald-600" />
          <StatCard label="รอดำเนินการ" value={stats.total - stats.done} icon={Hourglass} tone="bg-amber-100 text-amber-600" />
        </div>
      )}

      {isEmployee && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-indigo-100 bg-indigo-50 p-5 md:flex-row">
          <Pin className="h-8 w-8 shrink-0 text-indigo-400" />
          <div className="flex-1">
            <h3 className="text-lg font-black text-indigo-900">ดึงงานเข้ารับผิดชอบ</h3>
            <p className="text-xs text-indigo-700/70">ค้นหางานที่ยังไม่มีผู้รับผิดชอบ เปิดอ่านรายละเอียด แล้วกด "ดึงงานเข้ารับผิดชอบ"</p>
          </div>
          <TaskSearch />
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b bg-slate-50/60 p-5"><h3 className="flex items-center gap-2 font-black"><History className="h-4 w-4 text-indigo-500" /> กิจกรรมและงานที่เกี่ยวข้องล่าสุด</h3></div>
        {!recent ? <div className="flex justify-center py-10"><Spinner className="h-8 w-8 text-indigo-500" /></div> : recent.length === 0 ? <EmptyState text="ยังไม่มีรายการ" /> : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead><tr><th className="th">วันที่</th><th className="th">ประเภท</th><th className="th">รายการ</th><th className="th text-center">สถานะ</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/app/m/${r.module}/${r.id}`)}>
                    <td className="td text-xs text-slate-600">{fmtDate(r.ticket_date || r.created_at)}</td>
                    <td className="td text-[11px] font-bold uppercase text-slate-400">{MODULES[r.module].label}</td>
                    <td className="td"><span className="block font-bold text-slate-800">{r.title}</span><span className="font-mono text-[10px] text-slate-400">{r.id}</span></td>
                    <td className="td text-center"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {creating && <TicketForm module={creating} onClose={() => setCreating(null)} onCreated={load} />}
    </div>
  );
}
