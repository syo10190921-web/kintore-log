// 共通ユーティリティ（日付は日本時間基準）
export const TZ = 'Asia/Tokyo';

export function todayJST(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return p; // YYYY-MM-DD
}

export function pad2(n) { return String(n).padStart(2, '0'); }
export function ymd(y, m, d) { return `${y}-${pad2(m)}-${pad2(d)}`; }

export function dateNum(s) { // 'YYYY-MM-DD' -> 日数（UTC基準の通し番号）
  const [y, m, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}
export function numDate(n) {
  const dt = new Date(n * 86400000);
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
export function addDays(s, k) { return numDate(dateNum(s) + k); }

const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function fmtDate(s, withYear = false) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  const wd = WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${withYear ? y + '/' : ''}${m}/${d}(${wd})`;
}
export function fmtMD(s) { const [, m, d] = s.split('-').map(Number); return `${m}/${d}`; }

export function round(n, k = 1) { const f = 10 ** k; return Math.round(n * f) / f; }
export function fmtNum(n, k = 1) {
  if (n == null || Number.isNaN(n)) return '—';
  const r = round(n, k);
  return Number.isInteger(r) ? String(r) : r.toFixed(k).replace(/0+$/, '').replace(/\.$/, '');
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uid(prefix = 'id') {
  return `${prefix}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function fmtSec(sec) {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return s ? `${m}分${s}秒` : `${m}分`;
}
