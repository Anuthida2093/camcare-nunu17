import { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

export default function ImageLightbox({ images, index = 0, onClose }) {
  const [i, setI] = useState(index);
  const n = images.length;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % n);
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [n, onClose]);
  if (!n) return null;
  return (
    <div className="fixed inset-0 z-[5000] flex select-none items-center justify-center bg-black/95 p-4" onClick={onClose}>
      <button className="absolute right-4 top-4 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" onClick={onClose} aria-label="ปิด"><X /></button>
      {n > 1 && (
        <button className="absolute left-3 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="ก่อนหน้า"
          onClick={(e) => { e.stopPropagation(); setI((x) => (x - 1 + n) % n); }}><ChevronLeft /></button>
      )}
      <img src={images[i]} alt="" className="max-h-[88vh] max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
      {n > 1 && (
        <button className="absolute right-3 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="ถัดไป"
          onClick={(e) => { e.stopPropagation(); setI((x) => (x + 1) % n); }}><ChevronRight /></button>
      )}
      {n > 1 && <div className="absolute bottom-6 rounded-full bg-white/20 px-4 py-1.5 text-sm font-bold text-white">{i + 1} / {n}</div>}
    </div>
  );
}
