import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, RefreshCw, Search, Trash2, UserCheck, UserX, ShieldCheck, KeyRound, ClipboardList } from 'lucide-react';
import { PageHeader, Modal, StatusBadge, EmptyState } from '../components/ui';
import { ROLE_LABELS, PERMISSION_OPTIONS, MODULES } from '../lib/modules';
import { adminUpdateUser, listAllTickets } from '../lib/api';
import { callAdminUsers } from '../lib/supabase';
import { isValidUsername, normalizeUsername, passwordProblem } from '../lib/username';
import { errorMessage } from '../lib/errors';
import { fmtDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useUI } from '../context/UIContext';

function PermissionPicker({ value, onChange, disabled }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {PERMISSION_OPTIONS.map((p) => (
        <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-slate-50 p-2.5 text-sm hover:bg-slate-100">
          <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={value.includes(p.id)} onChange={() => toggle(p.id)} disabled={disabled} />
          {p.label}
        </label>
      ))}
    </div>
  );
}

function RoleSelect({ value, onChange, isSuper, disabled }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      <option value="user">User (ผู้ใช้งานทั่วไป / ลูกค้า)</option>
      <option value="employee">Employee (พนักงาน / ช่าง)</option>
      {(isSuper || value === 'admin') && <option value="admin">Admin (ผู้ดูแลระบบ)</option>}
      {(isSuper || value === 'superadmin') && <option value="superadmin">Super Admin</option>}
    </select>
  );
}

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(12);
  crypto.getRandomValues(arr);
  const p = Array.from(arr, (n) => chars[n % chars.length]).join('');
  return /\d/.test(p) ? p : `${p.slice(0, 11)}7`;
}

function AddUserModal({ onClose, onDone }) {
  const { isSuper } = useAuth();
  const { toast } = useUI();
  const [f, setF] = useState({ full_name: '', username: '', password: genPassword(), role: 'user', permissions: [] });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!isValidUsername(f.username)) return toast('error', 'Username ไม่ถูกต้อง (a-z 0-9 . _ - หรืออีเมล, 3-64 ตัวอักษร)');
    const pp = passwordProblem(f.password);
    if (pp) return toast('error', pp);
    if (f.role === 'user' && f.permissions.length === 0) return toast('error', 'กรุณาเลือกสิทธิ์อย่างน้อย 1 รายการ');
    setBusy(true);
    try {
      await callAdminUsers({ action: 'create', ...f, username: normalizeUsername(f.username) });
      toast('success', `เพิ่มผู้ใช้ @${normalizeUsername(f.username)} สำเร็จ\nรหัสผ่านชั่วคราว: ${f.password}\n(ผู้ใช้จะต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก)`);
      onDone();
      onClose();
    } catch (err) { toast('error', errorMessage(err)); setBusy(false); }
  };

  return (
    <Modal title="เพิ่มผู้ใช้งานใหม่" icon={UserPlus} headerClass="bg-indigo-600" onClose={onClose} busy={busy} size="max-w-lg"
      footer={<><button className="btn-secondary" onClick={onClose}>ยกเลิก</button><button className="btn-primary" type="submit" form="add-user">บันทึกข้อมูล</button></>}>
      <form id="add-user" onSubmit={submit} className="space-y-4 p-5">
        <div><label className="label" htmlFor="au-name">ชื่อ-นามสกุล</label><input id="au-name" className="input" required maxLength={120} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
        <div><label className="label" htmlFor="au-user">Username</label><input id="au-user" className="input" required maxLength={64} autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></div>
        <div>
          <label className="label" htmlFor="au-pass">รหัสผ่านชั่วคราว</label>
          <div className="flex gap-2">
            <input id="au-pass" className="input font-mono" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            <button type="button" className="btn-secondary px-3" onClick={() => setF({ ...f, password: genPassword() })}>สุ่มใหม่</button>
          </div>
        </div>
        <div><label className="label">ระดับสิทธิ์</label><RoleSelect value={f.role} isSuper={isSuper} onChange={(role) => setF({ ...f, role, permissions: [] })} /></div>
        {f.role === 'user' && <div><label className="label">สิทธิ์การเข้าถึงเมนู *</label><PermissionPicker value={f.permissions} onChange={(permissions) => setF({ ...f, permissions })} /></div>}
      </form>
    </Modal>
  );
}

function ManageUserModal({ user, onClose, onDone }) {
  const { isSuper, profile: me } = useAuth();
  const { toast, confirm } = useUI();
  const navigate = useNavigate();
  const [role, setRole] = useState(user.role);
  const [perms, setPerms] = useState(user.permissions || []);
  const [status, setStatus] = useState(user.status === 'pending' ? 'active' : user.status);
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState(null);
  const isPending = user.status === 'pending';
  const protectedTarget = ['admin', 'superadmin'].includes(user.role) && !isSuper;
  const isSelf = user.id === me.id;

  useEffect(() => {
    listAllTickets({ scope: 'mine', userId: user.id, pageSize: 50 }).then((r) => setTasks(r.data)).catch(() => setTasks([]));
  }, [user.id]);

  const save = async () => {
    if (role === 'user' && perms.length === 0) return toast('error', 'กรุณาเลือกสิทธิ์อย่างน้อย 1 รายการ');
    setBusy(true);
    try {
      await adminUpdateUser(user.id, role, role === 'user' ? perms : [], status);
      toast('success', isPending ? 'อนุมัติผู้ใช้สำเร็จ' : 'บันทึกข้อมูลสำเร็จ');
      onDone(); onClose();
    } catch (err) { toast('error', errorMessage(err)); setBusy(false); }
  };

  const resetPassword = async () => {
    const pw = genPassword();
    if (!(await confirm(`รีเซ็ตรหัสผ่านของ @${user.username}?\nรหัสผ่านชั่วคราวใหม่คือ: ${pw}`))) return;
    setBusy(true);
    try {
      await callAdminUsers({ action: 'reset_password', user_id: user.id, password: pw });
      toast('success', `รีเซ็ตรหัสผ่านแล้ว\nรหัสผ่านชั่วคราว: ${pw}`);
    } catch (err) { toast('error', errorMessage(err)); }
    setBusy(false);
  };

  return (
    <Modal title={isPending ? 'พิจารณาอนุมัติผู้ใช้' : 'จัดการสิทธิ์ผู้ใช้'} icon={isPending ? UserCheck : ShieldCheck}
      headerClass={isPending ? 'bg-amber-500' : 'bg-indigo-600'} onClose={onClose} busy={busy} size="max-w-lg"
      footer={<>
        {!isPending && !protectedTarget && <button className="btn-secondary mr-auto" onClick={resetPassword}><KeyRound className="h-4 w-4" /> รีเซ็ตรหัสผ่าน</button>}
        <button className="btn-secondary" onClick={onClose}>ยกเลิก</button>
        <button className={isPending ? 'btn bg-emerald-600 text-white hover:bg-emerald-700' : 'btn-primary'} onClick={save} disabled={protectedTarget}>
          {isPending ? 'อนุมัติการใช้งาน' : 'บันทึกการแก้ไข'}
        </button>
      </>}>
      <div className="space-y-5 p-5">
        <div className="flex items-center gap-4 rounded-xl border bg-slate-50 p-4">
          <div className="min-w-0"><p className="truncate text-lg font-black">{user.full_name}</p><p className="truncate font-mono text-sm text-slate-500">@{user.username}</p>
            <p className="text-xs text-slate-400">สมัครเมื่อ {fmtDateTime(user.created_at)}</p></div>
        </div>
        {protectedTarget && <p className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-600">เฉพาะ Super Admin เท่านั้นที่แก้ไขบัญชีผู้ดูแลระบบได้</p>}
        <div><label className="label">ระดับสิทธิ์ (Role)</label><RoleSelect value={role} isSuper={isSuper} onChange={(r) => { setRole(r); setPerms([]); }} disabled={protectedTarget || isSelf} /></div>
        {!isPending && (
          <div>
            <label className="label" htmlFor="mu-status">สถานะบัญชี</label>
            <select id="mu-status" className="input" value={status} onChange={(e) => setStatus(e.target.value)} disabled={protectedTarget || isSelf}>
              <option value="active">ใช้งานปกติ</option><option value="suspended">ระงับการใช้งาน</option>
            </select>
          </div>
        )}
        {role === 'user'
          ? <div><label className="label">สิทธิ์การเข้าถึงเมนู *</label><PermissionPicker value={perms} onChange={setPerms} disabled={protectedTarget} /></div>
          : <p className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-700">ระดับพนักงานขึ้นไปเข้าถึงทุกเมนูงานโดยอัตโนมัติ</p>}
        <div className="border-t pt-4">
          <p className="label flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-indigo-500" /> งานที่เกี่ยวข้อง ({tasks?.length ?? '...'})</p>
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {tasks?.length === 0 && <p className="rounded-xl border border-dashed py-4 text-center text-xs text-slate-400">ยังไม่มีรายการ</p>}
            {tasks?.map((t) => (
              <button key={`${t.module}-${t.id}`} onClick={() => navigate(`/app/m/${t.module}/${t.id}`)} className="flex w-full items-center justify-between gap-2 rounded-xl border bg-white p-2.5 text-left hover:bg-indigo-50">
                <span className="min-w-0"><span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold">{MODULES[t.module].label}</span>
                  <span className="text-xs font-bold">{t.id}</span><span className="block truncate text-[11px] text-slate-500">{t.title}</span></span>
                <StatusBadge status={t.status} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const { profiles, refreshProfiles } = useData();
  const { profile: me, isSuper } = useAuth();
  const { toast, confirm } = useUI();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selected, setSelected] = useState([]);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { refreshProfiles(); }, [refreshProfiles]);

  const pending = profiles.filter((p) => p.status === 'pending');
  const users = useMemo(() => {
    const s = search.trim().toLowerCase();
    return profiles.filter((p) => p.status !== 'pending')
      .filter((p) => roleFilter === 'all' || p.role === roleFilter)
      .filter((p) => !s || p.full_name.toLowerCase().includes(s) || p.username.includes(s))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [profiles, search, roleFilter]);

  const deletable = (p) => p.id !== me.id && (isSuper || !['admin', 'superadmin'].includes(p.role));

  const remove = async (ids, verb = 'ลบ') => {
    if (!ids.length) return;
    if (!(await confirm(`ยืนยันการ${verb}ผู้ใช้ ${ids.length} รายการอย่างถาวร?`, { danger: true, confirmText: verb }))) return;
    try {
      const { results } = await callAdminUsers({ action: 'delete', user_ids: ids });
      const failed = results.filter((r) => !r.ok);
      if (failed.length) toast('error', failed.map((f) => f.error).join('\n'));
      if (results.length > failed.length) toast('success', `${verb}สำเร็จ ${results.length - failed.length} รายการ`);
      setSelected([]);
      refreshProfiles();
    } catch (err) { toast('error', errorMessage(err)); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="จัดการสิทธิ์ผู้ใช้งาน" subtitle="ตรวจสอบคำขอและจัดการบุคลากรในระบบ" actions={<>
        <button className="btn-secondary" onClick={async () => { setRefreshing(true); await refreshProfiles(); setRefreshing(false); }}>
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> รีเฟรช</button>
        <button className="btn-primary" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> เพิ่มผู้ใช้</button>
      </>} />

      <div className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50">
        <div className="border-b border-amber-200 p-4"><h3 className="flex items-center gap-2 font-bold text-amber-800"><UserCheck className="h-4 w-4" /> ผู้ใช้งานรออนุมัติ ({pending.length})</h3></div>
        <div className="overflow-x-auto bg-white">
          <table className="w-full whitespace-nowrap text-sm">
            <tbody className="divide-y">
              {pending.map((u) => (
                <tr key={u.id}>
                  <td className="td"><span className="font-bold">{u.full_name}</span> <span className="font-mono text-xs text-slate-500">@{u.username}</span>
                    <span className="ml-2 text-xs text-slate-400">ขอเป็น: {ROLE_LABELS[u.role]}</span></td>
                  <td className="td text-xs text-slate-500">{fmtDateTime(u.created_at)}</td>
                  <td className="td text-right">
                    <button className="btn-secondary mr-2 px-3 py-1.5 text-xs" onClick={() => setManaging(u)}><UserCheck className="h-3.5 w-3.5" /> พิจารณา</button>
                    <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => remove([u.id], 'ปฏิเสธ')}><UserX className="h-3.5 w-3.5" /> ปฏิเสธ</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pending.length === 0 && <p className="p-6 text-center text-sm text-slate-400">ไม่มีผู้ใช้งานรออนุมัติ</p>}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <h3 className="font-bold">รายชื่อผู้ใช้ ({users.length})</h3>
            {selected.length > 0 && <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => remove(selected)}><Trash2 className="h-3.5 w-3.5" /> ลบ ({selected.length})</button>}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9 sm:w-64" placeholder="ค้นหาชื่อ หรือ Username..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <select className="input sm:w-auto" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">สิทธิ์ทั้งหมด</option>
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead><tr>
              <th className="th w-10"><input type="checkbox" className="h-4 w-4 accent-indigo-600" aria-label="เลือกทั้งหมด"
                checked={selected.length > 0 && selected.length === users.filter(deletable).length}
                onChange={(e) => setSelected(e.target.checked ? users.filter(deletable).map((u) => u.id) : [])} /></th>
              <th className="th">ชื่อ / Username</th><th className="th">ระดับสิทธิ์</th><th className="th">สถานะ</th><th className="th text-center">ลบ</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setManaging(u)}>
                  <td className="td" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" disabled={!deletable(u)} checked={selected.includes(u.id)} aria-label={`เลือก ${u.username}`}
                      onChange={() => setSelected((s) => (s.includes(u.id) ? s.filter((x) => x !== u.id) : [...s, u.id]))} />
                  </td>
                  <td className="td"><span className="block font-bold">{u.full_name}{u.id === me.id && ' (คุณ)'}</span><span className="font-mono text-[11px] text-slate-400">@{u.username}</span></td>
                  <td className="td text-xs">
                    <span className="rounded border bg-slate-50 px-2 py-1 font-bold">{ROLE_LABELS[u.role]}</span>
                    {u.role === 'user' && <span className="ml-2 text-slate-500">{(u.permissions || []).map((p) => MODULES[p]?.label).join(', ') || 'ไม่มีสิทธิ์'}</span>}
                  </td>
                  <td className="td"><StatusBadge status={u.status} /></td>
                  <td className="td text-center" onClick={(e) => e.stopPropagation()}>
                    {deletable(u) && <button className="rounded-lg p-2 text-red-500 hover:bg-red-50" onClick={() => remove([u.id])} aria-label={`ลบ ${u.username}`}><Trash2 className="h-4 w-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {users.length === 0 && <EmptyState text="ไม่พบรายชื่อผู้ใช้งาน" />}
        </div>
      </div>

      {adding && <AddUserModal onClose={() => setAdding(false)} onDone={refreshProfiles} />}
      {managing && <ManageUserModal user={managing} onClose={() => setManaging(null)} onDone={refreshProfiles} />}
    </div>
  );
}
