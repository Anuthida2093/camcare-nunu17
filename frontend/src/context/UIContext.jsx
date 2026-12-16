import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle, Info, X, HelpCircle } from 'lucide-react';

const UIContext = createContext(null);

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [printContent, setPrintContent] = useState(null);
  const idRef = useRef(0);

  const toast = useCallback((type, message) => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 7000 : 3500);
  }, []);

  const confirm = useCallback((message, { danger = false, confirmText = 'ยืนยัน' } = {}) =>
    new Promise((resolve) => setConfirmState({ message, danger, confirmText, resolve })), []);

  const closeConfirm = (result) => {
    confirmState?.resolve(result);
    setConfirmState(null);
  };

  /** Renders `content` into the print portal, waits for images, then prints. */
  const print = useCallback(async (content, title) => {
    const oldTitle = document.title;
    if (title) document.title = title;
    setPrintContent(content);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const imgs = [...document.querySelectorAll('.print-root img')];
    await Promise.race([
      Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })))),
      new Promise((r) => setTimeout(r, 6000)),
    ]);
    const cleanup = () => {
      document.title = oldTitle;
      setPrintContent(null);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  }, []);

  return (
    <UIContext.Provider value={{ toast, confirm, print }}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[30000] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg ${t.type === 'error' ? 'border-red-200' : t.type === 'success' ? 'border-emerald-200' : 'border-slate-200'}`}>
            {t.type === 'success' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
              : t.type === 'error' ? <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              : <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />}
            <p className="flex-1 whitespace-pre-wrap break-words text-sm text-slate-700">{t.message}</p>
            <button className="text-slate-400 hover:text-slate-700" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="ปิด">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {confirmState && <ConfirmDialog state={confirmState} onClose={closeConfirm} />}
      {printContent && createPortal(<div className="print-root">{printContent}</div>, document.body)}
    </UIContext.Provider>
  );
}

function ConfirmDialog({ state, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[25000] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
        <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${state.danger ? 'bg-red-100 text-red-500' : 'bg-amber-100 text-amber-500'}`}>
          <HelpCircle className="h-7 w-7" />
        </div>
        <h3 className="mb-2 text-lg font-bold">ยืนยันการดำเนินการ</h3>
        <p className="mb-6 whitespace-pre-wrap text-sm text-slate-600">{state.message}</p>
        <div className="flex gap-3">
          <button className="btn-secondary flex-1" onClick={() => onClose(false)}>ยกเลิก</button>
          <button autoFocus className={`flex-1 ${state.danger ? 'btn bg-red-600 text-white hover:bg-red-700' : 'btn-primary'}`} onClick={() => onClose(true)}>
            {state.confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export const useUI = () => useContext(UIContext);
