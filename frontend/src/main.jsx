import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/prompt/300.css';
import '@fontsource/prompt/400.css';
import '@fontsource/prompt/600.css';
import '@fontsource/prompt/800.css';
import './index.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { UIProvider } from './context/UIContext';
import { isConfigured } from './lib/config';

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('CAMCARE crashed:', error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="card max-w-md p-8 text-center">
          <h1 className="mb-2 text-xl font-black">ระบบทำงานผิดพลาดชั่วคราว</h1>
          <p className="mb-6 text-sm text-slate-500">กรุณาโหลดหน้าใหม่ หากยังพบปัญหาโปรดติดต่อผู้ดูแลระบบ</p>
          <button className="btn-primary w-full" onClick={() => window.location.reload()}>โหลดหน้าเว็บใหม่</button>
        </div>
      </div>
    );
  }
}

function NotConfigured() {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="card max-w-lg p-8">
        <h1 className="mb-2 text-xl font-black">ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase</h1>
        <p className="text-sm text-slate-600">กรุณากำหนด <code>SUPABASE_URL</code> และ <code>SUPABASE_ANON_KEY</code> ในไฟล์ <code>.env</code> แล้วรัน <code>docker compose up -d</code> ใหม่ (ดู README.md)</p>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {isConfigured ? (
        <BrowserRouter>
          <UIProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </UIProvider>
        </BrowserRouter>
      ) : <NotConfigured />}
    </ErrorBoundary>
  </StrictMode>,
);
