import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ShieldCheck, LogIn, UserPlus, Clock, Ban, KeyRound, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { supabase } from '../lib/supabase';
import { isValidUsername, passwordProblem, toAuthEmail } from '../lib/username';
import { errorMessage } from '../lib/errors';
import { Spinner } from '../components/ui';

function AuthCard({ icon: Icon, title, subtitle, children }) {
  return (
    <div className="flex min-h-[100dvh] items-start justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 p-4 pt-16 sm:items-center sm:pt-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="px-8 pb-4 pt-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-200"><Icon className="h-7 w-7" /></div>
          <h1 className="text-2xl font-black text-slate-800">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        </div>
        <div className="px-6 pb-8 sm:px-8">{children}</div>
      </div>
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete, disabled }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} className="input pr-10" value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete} required disabled={disabled} maxLength={72} />
      <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700" onClick={() => setShow((s) => !s)}
        aria-label={show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  );
}

export function LoginPage() {
  const { signIn, session, profile, loading } = useAuth();
  const { toast } = useUI();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  if (!loading && session && profile) return <Navigate to="/app" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await signIn(u, p);
      navigate('/app', { replace: true });
    } catch (err) {
      toast('error', errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthCard icon={ShieldCheck} title="เข้าสู่ระบบ" subtitle="CAMCARE Integrated Management System">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="login-u" className="label">Username</label>
          <input id="login-u" className="input" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" required disabled={busy} maxLength={64} autoCapitalize="none" />
        </div>
        <div>
          <label htmlFor="login-p" className="label">Password</label>
          <PasswordInput id="login-p" value={p} onChange={setP} autoComplete="current-password" disabled={busy} />
        </div>
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>
          {busy ? <><Spinner className="h-4 w-4" /> กำลังตรวจสอบ...</> : <><LogIn className="h-4 w-4" /> เข้าสู่ระบบ</>}
        </button>
        <div className="flex items-center justify-between border-t pt-4 text-xs">
          <Link to="/" className="text-slate-500 hover:underline">← กลับหน้าแผนที่</Link>
          <span className="text-slate-500">ผู้ใช้งานใหม่? <Link to="/register" className="font-bold text-indigo-600 hover:underline">ลงทะเบียน</Link></span>
        </div>
      </form>
    </AuthCard>
  );
}

export function RegisterPage() {
  const { signUp, signOut } = useAuth();
  const { toast } = useUI();
  const [f, setF] = useState({ fullName: '', username: '', password: '', confirm: '', requestedRole: 'user' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!f.fullName.trim()) return toast('error', 'กรุณากรอกชื่อ-นามสกุล');
    if (!isValidUsername(f.username)) return toast('error', 'Username ต้องยาว 3-64 ตัวอักษร ใช้ได้เฉพาะ a-z 0-9 . _ - หรือเป็นอีเมล');
    const pp = passwordProblem(f.password);
    if (pp) return toast('error', pp);
    if (f.password !== f.confirm) return toast('error', 'รหัสผ่านยืนยันไม่ตรงกัน');
    setBusy(true);
    try {
      await signUp(f);
      await signOut();
      setDone(true);
    } catch (err) {
      toast('error', errorMessage(err));
    }
    setBusy(false);
  };

  if (done) {
    return (
      <AuthCard icon={Clock} title="ส่งคำขอลงทะเบียนแล้ว" subtitle="โปรดรอผู้ดูแลระบบอนุมัติบัญชีของคุณ">
        <Link to="/login" className="btn-primary w-full py-3">ไปหน้าเข้าสู่ระบบ</Link>
      </AuthCard>
    );
  }

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: typeof v === 'string' ? v : v.target.value }));
  return (
    <AuthCard icon={UserPlus} title="ลงทะเบียนผู้ใช้ใหม่" subtitle="สำหรับเจ้าหน้าที่ / ลูกค้า เพื่อเข้าใช้งานระบบ">
      <form onSubmit={submit} className="space-y-4">
        <div><label className="label" htmlFor="r-name">ชื่อ-นามสกุล</label><input id="r-name" className="input" value={f.fullName} onChange={set('fullName')} maxLength={120} required disabled={busy} /></div>
        <div>
          <label className="label" htmlFor="r-user">Username</label>
          <input id="r-user" className="input" value={f.username} onChange={set('username')} maxLength={64} required disabled={busy} autoCapitalize="none" autoComplete="username" />
          <p className="mt-1 text-[11px] text-slate-400">ตัวอักษรภาษาอังกฤษพิมพ์เล็ก ตัวเลข . _ - หรืออีเมล</p>
        </div>
        <div><label className="label" htmlFor="r-pass">Password</label><PasswordInput id="r-pass" value={f.password} onChange={set('password')} autoComplete="new-password" disabled={busy} />
          <p className="mt-1 text-[11px] text-slate-400">อย่างน้อย 8 ตัวอักษร มีทั้งตัวอักษรและตัวเลข</p></div>
        <div><label className="label" htmlFor="r-confirm">ยืนยัน Password</label><PasswordInput id="r-confirm" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" disabled={busy} /></div>
        <div>
          <label className="label" htmlFor="r-role">ลงทะเบียนในฐานะ</label>
          <select id="r-role" className="input" value={f.requestedRole} onChange={set('requestedRole')} disabled={busy}>
            <option value="user">ผู้ใช้งานทั่วไป (ลูกค้า / แจ้งงาน)</option>
            <option value="employee">พนักงาน (เจ้าหน้าที่ / ช่าง)</option>
          </select>
        </div>
        <p className="rounded-xl border border-dashed bg-slate-50 p-3 text-center text-[11px] text-slate-500">สิทธิ์การใช้งานจะถูกกำหนดโดยผู้ดูแลระบบหลังอนุมัติ</p>
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : 'ส่งคำขอลงทะเบียน'}</button>
        <p className="text-center text-xs text-slate-500">มีบัญชีแล้ว? <Link to="/login" className="font-bold text-indigo-600 hover:underline">เข้าสู่ระบบ</Link></p>
      </form>
    </AuthCard>
  );
}

export function PendingPage() {
  const { signOut, profile, refreshProfile } = useAuth();
  useEffect(() => { const t = setInterval(() => refreshProfile(), 30000); return () => clearInterval(t); }, [refreshProfile]);
  const suspended = profile?.status === 'suspended';
  return (
    <AuthCard icon={suspended ? Ban : Clock} title={suspended ? 'บัญชีถูกระงับ' : 'รอการอนุมัติ'}
      subtitle={suspended ? 'กรุณาติดต่อผู้ดูแลระบบ' : `บัญชี @${profile?.username} กำลังรอผู้ดูแลระบบอนุมัติ`}>
      <button className="btn-secondary w-full" onClick={signOut}>ออกจากระบบ</button>
    </AuthCard>
  );
}

/** Used both as forced first-login change and in "บัญชีของฉัน". */
export function ChangePasswordForm({ onDone }) {
  const { profile, refreshProfile } = useAuth();
  const { toast } = useUI();
  const [cur, setCur] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const pp = passwordProblem(p1);
    if (pp) return toast('error', pp);
    if (p1 !== p2) return toast('error', 'รหัสผ่านยืนยันไม่ตรงกัน');
    if (p1 === cur) return toast('error', 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
    setBusy(true);
    try {
      const { error: e1 } = await supabase.auth.signInWithPassword({ email: toAuthEmail(profile.username), password: cur });
      if (e1) throw new Error('รหัสผ่านปัจจุบันไม่ถูกต้อง');
      const { error: e2 } = await supabase.auth.updateUser({ password: p1 });
      if (e2) throw e2;
      const { error: e3 } = await supabase.rpc('password_changed');
      if (e3) throw e3;
      await refreshProfile();
      toast('success', 'เปลี่ยนรหัสผ่านสำเร็จ');
      setCur(''); setP1(''); setP2('');
      onDone?.();
    } catch (err) {
      toast('error', errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div><label className="label" htmlFor="cp-cur">รหัสผ่านปัจจุบัน</label><PasswordInput id="cp-cur" value={cur} onChange={setCur} autoComplete="current-password" disabled={busy} /></div>
      <div><label className="label" htmlFor="cp-1">รหัสผ่านใหม่</label><PasswordInput id="cp-1" value={p1} onChange={setP1} autoComplete="new-password" disabled={busy} />
        <p className="mt-1 text-[11px] text-slate-400">อย่างน้อย 8 ตัวอักษร มีทั้งตัวอักษรและตัวเลข</p></div>
      <div><label className="label" htmlFor="cp-2">ยืนยันรหัสผ่านใหม่</label><PasswordInput id="cp-2" value={p2} onChange={setP2} autoComplete="new-password" disabled={busy} /></div>
      <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : 'เปลี่ยนรหัสผ่าน'}</button>
    </form>
  );
}

export function ForcePasswordPage() {
  const { signOut } = useAuth();
  return (
    <AuthCard icon={KeyRound} title="กรุณาตั้งรหัสผ่านใหม่" subtitle="เพื่อความปลอดภัย คุณต้องเปลี่ยนรหัสผ่านก่อนเริ่มใช้งาน">
      <ChangePasswordForm />
      <button className="btn-ghost mt-3 w-full" onClick={signOut}>ออกจากระบบ</button>
    </AuthCard>
  );
}
