import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, TowerControl, LayoutDashboard } from 'lucide-react';
import CctvMap from '../components/CctvMap';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export default function PublicMapPage() {
  const { session } = useAuth();
  const [cameras, setCameras] = useState([]);
  useEffect(() => {
    supabase.from('cctv_public').select('*').limit(5000).then(({ data }) => setCameras(data || []));
  }, []);

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-slate-100">
      <header className="z-10 flex h-16 shrink-0 items-center justify-between bg-slate-900 px-4 shadow-xl md:px-8">
        <div className="flex items-center gap-3">
          <TowerControl className="h-6 w-6 text-blue-400" />
          <h1 className="text-xl font-black tracking-wider text-white md:text-2xl">CCTV <span className="text-blue-400">COMMAND</span></h1>
        </div>
        <Link to={session ? '/app' : '/login'} className="btn-primary px-4 py-2 text-xs md:text-sm">
          {session ? <><LayoutDashboard className="h-4 w-4" /> เข้าสู่ระบบจัดการ</> : <><Lock className="h-4 w-4" /> เข้าสู่ระบบ</>}
        </Link>
      </header>
      <div className="relative flex-1"><CctvMap cameras={cameras} /></div>
    </div>
  );
}
