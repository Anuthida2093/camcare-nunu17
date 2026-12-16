import { useEffect, useState } from 'react';
import CctvMap from '../components/CctvMap';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { errorMessage } from '../lib/errors';

/** Admins see every camera; employees see only cameras assigned to them (enforced by RLS). */
export default function MapPage() {
  const { isAdmin } = useAuth();
  const { toast } = useUI();
  const [cameras, setCameras] = useState([]);
  useEffect(() => {
    supabase.from('cctv_cameras').select('id, name, lat, lng, status, stream_url, assignee_id').limit(5000)
      .then(({ data, error }) => { if (error) toast('error', errorMessage(error)); else setCameras(data); });
  }, [toast]);
  return (
    <div className="card relative h-[calc(100dvh-140px)] overflow-hidden p-1">
      {!isAdmin && cameras.length === 0 && (
        <p className="absolute z-[600] m-4 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-500 shadow">ยังไม่มีกล้องที่มอบหมายให้คุณ</p>
      )}
      <CctvMap cameras={cameras} />
    </div>
  );
}
