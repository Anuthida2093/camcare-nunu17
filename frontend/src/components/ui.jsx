import { useEffect } from 'react';
import { Loader2, X, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { statusClass, statusLabel, CATEGORIES } from '../lib/modules';

export function Spinner({ className = 'h-5 w-5' }) {
  return <Loader2 className={`animate-spin ${className}`} />;
}

export function FullPageSpinner({ text = 'กำลังโหลด...' }) {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 text-slate-500">
      <Spinner className="h-10 w-10 text-indigo-600" />
      <p className="text-sm font-medium">{text}</p>
    </div>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${statusClass(status)}`}>
      {statusLabel(status)}
    </span>
  );
}

export function EmptyState({ text = 'ไม่พบข้อมูล' }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-slate-400">
      <Inbox className="h-10 w-10" />
      <p className="text-sm">{text}</p>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div>
        <h1 className="text-2xl font-black text-slate-800 md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({ open = true, onClose, title, icon: Icon, headerClass = 'bg-slate-800', children, footer, size = 'max-w-2xl', busy = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose, busy]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-stretch justify-center bg-slate-900/70 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className={`relative flex w-full ${size} flex-col overflow-hidden bg-white shadow-2xl sm:max-h-[94vh] sm:rounded-2xl`}>
        <div className={`flex shrink-0 items-center justify-between gap-3 px-5 py-4 text-white ${headerClass}`}>
          <h3 className="flex min-w-0 items-center gap-2 truncate text-lg font-bold">{Icon && <Icon className="h-5 w-5 shrink-0" />}{title}</h3>
          <button onClick={onClose} disabled={busy} className="rounded-lg p-1 hover:bg-white/10 disabled:opacity-50" aria-label="ปิด"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t bg-slate-50 px-5 py-4">{footer}</div>}
        {busy && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/70 backdrop-blur-[1px]">
            <Spinner className="h-10 w-10 text-indigo-600" />
            <p className="font-semibold text-indigo-800">กำลังประมวลผล...</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function Field({ field, value, onChange, disabled, inputProps = {} }) {
  const common = {
    id: `f-${field.name}`, name: field.name, disabled, required: field.required && !disabled,
    value: value ?? '', onChange: (e) => onChange(field.name, e.target.value), className: 'input', ...inputProps,
  };
  let input;
  if (field.type === 'textarea') input = <textarea rows={3} maxLength={5000} {...common} />;
  else if (field.type === 'category') {
    input = (
      <select {...common}>
        <option value="">-- เลือกหมวดหมู่ --</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        {value && !CATEGORIES.includes(value) && <option value={value}>{value}</option>}
      </select>
    );
  } else {
    const type = { tel: 'tel', date: 'date', time: 'time', number: 'number', url: 'url' }[field.type] || 'text';
    input = <input type={type} step={field.step} maxLength={type === 'text' || type === 'tel' || type === 'url' ? 300 : undefined} min={field.name === 'price' ? 0 : undefined} {...common} />;
  }
  return (
    <div className={field.full ? 'md:col-span-2' : ''}>
      <label htmlFor={common.id} className="label">{field.label} {field.required && !disabled && <span className="text-red-500">*</span>}</label>
      {input}
    </div>
  );
}

export function Pagination({ page, pageSize, count, onPage }) {
  const pages = Math.max(1, Math.ceil((count || 0) / pageSize));
  if (count <= pageSize) return <div className="px-4 py-3 text-xs text-slate-500">ทั้งหมด {count || 0} รายการ</div>;
  return (
    <div className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm">
      <span className="text-xs text-slate-500">
        {page * pageSize + 1}-{Math.min(count, (page + 1) * pageSize)} จาก {count} รายการ
      </span>
      <div className="flex items-center gap-1">
        <button className="btn-ghost px-2 py-1.5" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="ก่อนหน้า"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2 text-xs font-semibold">{page + 1} / {pages}</span>
        <button className="btn-ghost px-2 py-1.5" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)} aria-label="ถัดไป"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, tone = 'text-indigo-600 bg-indigo-100', border = '' }) {
  return (
    <div className={`card flex items-center gap-4 p-4 md:p-5 ${border}`}>
      {Icon && <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-6 w-6" /></div>}
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-slate-500">{label}</p>
        <p className="text-2xl font-black text-slate-800 md:text-3xl">{value}</p>
      </div>
    </div>
  );
}
