import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Marker, Popup, ZoomControl, useMap } from 'react-leaflet';
import { Search, SlidersHorizontal, X, Navigation, MapPinned } from 'lucide-react';
import { config } from '../lib/config';
import { supabase } from '../lib/supabase';
import { toEmbedUrl } from '../lib/format';
import { statusLabel } from '../lib/modules';
import { StatusBadge } from './ui';

// static camera glyph (no user data is ever inserted into marker HTML)
const ICON_HTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';
const icons = Object.fromEntries(['normal', 'stream', 'external', 'abnormal'].map((s) => [s, L.divIcon({
  className: '', html: `<div class="cctv-marker cctv-${s}">${ICON_HTML}</div>`, iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -16],
})]));

function FlyTo({ target }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo([target.lat, target.lng], 17, { duration: 1.2 }); }, [target, map]);
  return null;
}

function CameraPopup({ cam }) {
  const [img, setImg] = useState(null);
  const embed = toEmbedUrl(cam.stream_url);
  useEffect(() => {
    if (embed) return;
    let alive = true;
    (async () => {
      const { data } = await supabase.from('attachments').select('storage_path')
        .eq('entity_type', 'cctv').eq('entity_id', cam.id).eq('kind', 'image').order('created_at').limit(1);
      if (!data?.[0]) return;
      const { data: s } = await supabase.storage.from('attachments').createSignedUrl(data[0].storage_path, 600);
      if (alive && s?.signedUrl) setImg(s.signedUrl);
    })();
    return () => { alive = false; };
  }, [cam.id, embed]);

  return (
    <div className="w-64 overflow-hidden">
      {embed ? (
        <iframe title={cam.name} src={embed} className="h-36 w-full rounded" allow="autoplay; encrypted-media; fullscreen" allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer" />
      ) : img ? (
        <img src={img} alt={cam.name} className="h-36 w-full rounded object-cover" />
      ) : (
        <div className="flex h-24 items-center justify-center rounded bg-slate-100 text-xs text-slate-400">ไม่มีภาพ / ไม่มีสตรีม</div>
      )}
      <p className="mt-2 text-base font-black leading-tight text-slate-800">{cam.name}</p>
      <div className="mt-1 flex items-center gap-2">
        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-500">{cam.id}</span>
        <StatusBadge status={cam.status} />
      </div>
      <div className="mt-3 flex gap-2">
        <a className="flex-1 rounded-lg bg-indigo-50 py-2 text-center text-xs font-bold text-indigo-600 hover:bg-indigo-100" target="_blank" rel="noopener noreferrer"
          href={`https://www.google.com/maps?layer=c&cbll=${Number(cam.lat)},${Number(cam.lng)}`}>Street View</a>
        <a className="flex-1 rounded-lg bg-emerald-50 py-2 text-center text-xs font-bold text-emerald-600 hover:bg-emerald-100" target="_blank" rel="noopener noreferrer"
          href={`https://www.google.com/maps/search/?api=1&query=${Number(cam.lat)},${Number(cam.lng)}`}>Google Maps</a>
      </div>
    </div>
  );
}

const FILTERS = [
  { key: 'normal', label: 'กล้องปกติ', color: 'accent-emerald-500' },
  { key: 'stream', label: 'VDO Stream', color: 'accent-blue-500' },
  { key: 'external', label: 'หน่วยงานภายนอก', color: 'accent-yellow-500' },
  { key: 'abnormal', label: 'พบปัญหา/ขัดข้อง', color: 'accent-red-500' },
];

export default function CctvMap({ cameras }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [target, setTarget] = useState(null);
  const [panel, setPanel] = useState(false);

  const active = useMemo(() => Object.keys(filters).filter((k) => filters[k]), [filters]);
  const visible = useMemo(() => cameras.filter((c) => Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng))
    && (active.length === 0 || active.includes(c.status))), [cameras, active]);
  const results = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? visible.filter((c) => c.name?.toLowerCase().includes(s) || c.id?.toLowerCase().includes(s)).slice(0, 20) : [];
  }, [search, visible]);

  const go = (c) => { setTarget({ lat: Number(c.lat), lng: Number(c.lng), id: c.id, t: Date.now() }); setPanel(false); setSearch(''); };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapContainer center={config.mapCenter} zoom={config.mapZoom} zoomControl={false} className="absolute inset-0 z-0 h-full w-full">
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors' />
        <ZoomControl position="bottomright" />
        <FlyTo target={target} />
        {visible.map((c) => (
          <Marker key={c.id} position={[Number(c.lat), Number(c.lng)]} icon={icons[c.status] || icons.normal} title={`${c.name} (${statusLabel(c.status)})`}>
            <Popup maxWidth={300} minWidth={260}><CameraPopup cam={c} /></Popup>
          </Marker>
        ))}
      </MapContainer>

      {!panel && (
        <button onClick={() => setPanel(true)} className="absolute left-4 top-4 z-[500] flex items-center gap-2 rounded-xl border bg-white/95 px-4 py-3 text-xs font-bold text-slate-700 shadow-lg md:hidden">
          <Search className="h-4 w-4 text-indigo-600" /> ค้นหาและตัวกรอง
        </button>
      )}
      <div className={`absolute left-4 top-4 z-[500] w-[calc(100%-32px)] flex-col rounded-2xl border bg-white/95 shadow-2xl backdrop-blur sm:w-80 ${panel ? 'flex' : 'hidden md:flex'}`}>
        <div className="flex items-center justify-between border-b px-4 py-3 md:hidden">
          <span className="flex items-center gap-2 text-xs font-black uppercase text-slate-500"><SlidersHorizontal className="h-4 w-4 text-indigo-500" /> ค้นหาและตัวกรอง</span>
          <button onClick={() => setPanel(false)} className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-500" aria-label="ปิด"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="ค้นหาสถานที่ หรือรหัสกล้อง..." value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) go(results[0]); }} />
            {results.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-10 mt-2 max-h-56 overflow-y-auto rounded-xl border bg-white shadow-lg">
                {results.map((c) => (
                  <button key={c.id} onClick={() => go(c)} className="flex w-full items-center gap-3 border-b p-3 text-left hover:bg-indigo-50">
                    <Navigation className="h-4 w-4 shrink-0 text-indigo-500" />
                    <span className="min-w-0"><span className="block truncate text-sm font-bold">{c.name}</span><span className="font-mono text-[10px] text-slate-500">{c.id}</span></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <p className="mb-2 text-[10px] font-black uppercase text-slate-400">ตัวกรองสถานะ</p>
            {FILTERS.map((f) => (
              <label key={f.key} className="flex cursor-pointer items-center gap-3 rounded-lg p-1.5 text-sm hover:bg-slate-50">
                <input type="checkbox" className={`h-4 w-4 ${f.color}`} checked={!!filters[f.key]} onChange={() => setFilters((x) => ({ ...x, [f.key]: !x[f.key] }))} />
                <span className="flex-1">{f.label}</span>
                <span className="text-xs text-slate-400">{cameras.filter((c) => c.status === f.key).length}</span>
              </label>
            ))}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-slate-400"><MapPinned className="h-3.5 w-3.5" /> แสดง {visible.length} จาก {cameras.length} กล้อง</p>
        </div>
      </div>
    </div>
  );
}
