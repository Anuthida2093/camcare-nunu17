// Runtime config (Docker writes /env-config.js) with build-time fallback (Vite .env.local)
const runtime = (typeof window !== 'undefined' && window.__CAMCARE_CONFIG__) || {};

export const config = {
  supabaseUrl: runtime.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: runtime.SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
  authEmailDomain: runtime.AUTH_EMAIL_DOMAIN || import.meta.env.VITE_AUTH_EMAIL_DOMAIN || 'users.camcare.internal',
  mapCenter: [13.7461, 100.5298],
  mapZoom: 12,
  idleTimeoutMinutes: Number(runtime.IDLE_TIMEOUT_MINUTES || import.meta.env.VITE_IDLE_TIMEOUT_MINUTES || 30),
  maxFileBytes: 10 * 1024 * 1024,
};

export const isConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
