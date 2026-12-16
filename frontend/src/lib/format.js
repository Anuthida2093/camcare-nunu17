const TZ = 'Asia/Bangkok';

export function fmtDate(v) {
  if (!v) return '-';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+07:00`) : new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('th-TH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtDateTime(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('th-TH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
}

export function fmtValue(field, v) {
  if (v === null || v === undefined || v === '') return '-';
  if (field?.type === 'date') return fmtDate(v);
  if (field?.type === 'time') return String(v).slice(0, 5);
  if (field?.name === 'price') return fmtMoney(v);
  return String(v);
}

export function fmtBytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function todayStamp() {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ }).replaceAll('-', '');
}

/** Converts a YouTube watch/short link to an embeddable URL; only https URLs are allowed. */
export function toEmbedUrl(url) {
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (u.pathname === '/watch' && u.searchParams.get('v')) return `https://www.youtube.com/embed/${encodeURIComponent(u.searchParams.get('v'))}`;
    if (u.pathname.startsWith('/live/')) return `https://www.youtube.com/embed/${encodeURIComponent(u.pathname.split('/')[2])}`;
  }
  if (host === 'youtu.be') return `https://www.youtube.com/embed/${encodeURIComponent(u.pathname.slice(1))}`;
  return u.toString();
}
