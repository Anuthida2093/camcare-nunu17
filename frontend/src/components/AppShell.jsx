import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Video, Map, Bell, FileBarChart, UserCog, History, LogOut, Menu, Camera, KeyRound,
} from 'lucide-react';
import { MODULES, ROLE_LABELS } from '../lib/modules';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { config } from '../lib/config';

function NavItem({ to, icon: Icon, label, badge, onClick, end }) {
  return (
    <NavLink to={to} end={end} onClick={onClick}
      className={({ isActive }) => `flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>
      <span className="flex min-w-0 items-center gap-3"><Icon className="h-4 w-4 shrink-0" /><span className="truncate">{label}</span></span>
      {badge > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-black text-white">{badge > 99 ? '99+' : badge}</span>}
    </NavLink>
  );
}

function useIdleLogout(minutes, onIdle) {
  useEffect(() => {
    if (!minutes) return undefined;
    let timer;
    const reset = () => { clearTimeout(timer); timer = setTimeout(onIdle, minutes * 60 * 1000); };
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)); };
  }, [minutes, onIdle]);
}

export default function AppShell() {
  const { profile, isAdmin, isEmployee, canModule, signOut } = useAuth();
  const { unreadCount, profiles } = useData();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname]);

  const logout = async () => { await signOut(); navigate('/login', { replace: true }); };
  useIdleLogout(config.idleTimeoutMinutes, logout);

  const pendingUsers = isAdmin ? profiles.filter((p) => p.status === 'pending').length : 0;
  const moduleOrder = isAdmin ? ['installations', 'inventory', 'repairs', 'claims', 'borrows'] : ['repairs', 'installations', 'claims', 'borrows', 'inventory'];

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-100">
      {open && <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-slate-300 shadow-2xl transition-transform duration-300 lg:relative lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-800 px-6 text-xl font-black tracking-wider text-white">
          <Camera className="h-6 w-6 text-indigo-400" /> CAMCARE
        </div>
        <div className="shrink-0 border-b border-slate-800 bg-slate-800/50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">ยินดีต้อนรับ</p>
          <p className="truncate font-bold text-white">{profile?.full_name}</p>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-400">{ROLE_LABELS[profile?.role]}</p>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <NavItem to="/app" end icon={LayoutDashboard} label="หน้าหลัก" />
          {isAdmin && <NavItem to="/app/m/cctv" icon={Video} label="กล้อง CCTV" />}
          {(isAdmin || isEmployee) && <NavItem to="/app/map" icon={Map} label="แผนที่กล้อง CCTV" />}
          <NavItem to="/app/notifications" icon={Bell} label="การแจ้งเตือน" badge={unreadCount} />
          {moduleOrder.filter((k) => canModule(k)).map((k) => (
            <NavItem key={k} to={`/app/m/${k}`} icon={MODULES[k].icon} label={isAdmin ? MODULES[k].title : MODULES[k].label} />
          ))}
          {isAdmin && <NavItem to="/app/reports" icon={FileBarChart} label="แบบฟอร์มรายงาน" />}
          {isAdmin && <NavItem to="/app/users" icon={UserCog} label="จัดการสิทธิ์ผู้ใช้งาน" badge={pendingUsers} />}
          {isAdmin && <NavItem to="/app/audit" icon={History} label="ประวัติการใช้งานระบบ" />}
          <NavItem to="/app/account" icon={KeyRound} label="บัญชีของฉัน" />
        </nav>
        <div className="shrink-0 border-t border-slate-800 p-3">
          <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-red-400 transition hover:bg-red-500/10">
            <LogOut className="h-4 w-4" /> ออกจากระบบ
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b bg-white px-4 shadow-sm md:px-8">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="เปิดเมนู"><Menu className="h-5 w-5" /></button>
          <h2 className="flex-1 truncate text-lg font-bold text-slate-800">{isAdmin ? 'ADMIN PORTAL' : isEmployee ? 'ระบบจัดการของพนักงาน' : 'ระบบจัดการของผู้ใช้งาน'}</h2>
          <NavLink to="/app/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="การแจ้งเตือน">
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
          </NavLink>
        </header>
        <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl"><Outlet /></div>
        </div>
      </main>
    </div>
  );
}
