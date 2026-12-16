import { useState } from 'react';
import { PageHeader } from '../components/ui';
import { ChangePasswordForm } from './AuthPages';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { supabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { ROLE_LABELS, MODULES } from '../lib/modules';

export default function AccountPage() {
  const { profile, refreshProfile } = useAuth();
  const { toast } = useUI();
  const [name, setName] = useState(profile.full_name);
  const [busy, setBusy] = useState(false);

  const saveName = async (e) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc('update_my_profile', { p_full_name: name });
    if (error) toast('error', errorMessage(error));
    else { await refreshProfile(); toast('success', 'บันทึกชื่อแล้ว'); }
    setBusy(false);
  };

  return (
    <div>
      <PageHeader title="บัญชีของฉัน" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h3 className="mb-4 font-bold">ข้อมูลบัญชี</h3>
          <dl className="mb-6 grid grid-cols-3 gap-y-2 text-sm">
            <dt className="text-slate-500">Username</dt><dd className="col-span-2 font-mono">@{profile.username}</dd>
            <dt className="text-slate-500">ระดับสิทธิ์</dt><dd className="col-span-2">{ROLE_LABELS[profile.role]}</dd>
            {profile.role === 'user' && <><dt className="text-slate-500">เมนูที่ใช้ได้</dt><dd className="col-span-2">{(profile.permissions || []).map((p) => MODULES[p]?.label).join(', ') || '-'}</dd></>}
          </dl>
          <form onSubmit={saveName} className="space-y-3">
            <label className="label" htmlFor="acc-name">ชื่อ-นามสกุล</label>
            <input id="acc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
            <button className="btn-primary" disabled={busy || name.trim() === profile.full_name}>บันทึกชื่อ</button>
          </form>
        </div>
        <div className="card p-6">
          <h3 className="mb-4 font-bold">เปลี่ยนรหัสผ่าน</h3>
          <ChangePasswordForm />
        </div>
      </div>
    </div>
  );
}
