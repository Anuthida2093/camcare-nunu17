import { useRef, useState } from 'react';
import { UploadCloud, Trash2, FileText, ImageIcon } from 'lucide-react';
import { validateFile } from '../lib/api';
import { fmtBytes } from '../lib/format';
import { useUI } from '../context/UIContext';

/** Controlled list of File objects waiting to be uploaded. */
export default function FileUploader({ label, kind = 'image', files, onChange, maxFiles = 20, disabled }) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const { toast } = useUI();
  const accept = kind === 'image' ? 'image/jpeg,image/png,image/webp' : '.pdf,.doc,.docx,.xls,.xlsx';

  const add = (list) => {
    if (disabled) return;
    const next = [...files];
    for (const f of Array.from(list || [])) {
      const problem = validateFile(f, kind);
      if (problem) { toast('error', problem); continue; }
      if (next.length >= maxFiles) { toast('error', `แนบได้สูงสุด ${maxFiles} ไฟล์`); break; }
      next.push(f);
    }
    onChange(next);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div>
      <p className="label">{label} <span className="font-normal text-slate-400">(สูงสุด {maxFiles} ไฟล์, ไฟล์ละไม่เกิน 10MB)</span></p>
      <div
        role="button" tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed p-5 text-center transition ${drag ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:bg-slate-50'} ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
        <UploadCloud className="mb-2 h-8 w-8 text-indigo-400" />
        <p className="text-sm font-semibold text-slate-700">คลิกหรือลากไฟล์มาวางที่นี่</p>
        <p className="mt-1 text-xs text-slate-400">{kind === 'image' ? 'JPG, PNG, WEBP (ระบบย่อขนาดให้อัตโนมัติ)' : 'PDF, Word, Excel'}</p>
        <input ref={inputRef} type="file" className="hidden" accept={accept} multiple onChange={(e) => add(e.target.files)} disabled={disabled} />
      </div>
      {files.length > 0 && (
        <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                {kind === 'image' ? <ImageIcon className="h-4 w-4 shrink-0 text-blue-500" /> : <FileText className="h-4 w-4 shrink-0 text-slate-500" />}
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{fmtBytes(f.size)}</span>
              </span>
              <button type="button" disabled={disabled} onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="rounded-md p-1.5 text-red-500 hover:bg-red-50" aria-label="ลบไฟล์"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
