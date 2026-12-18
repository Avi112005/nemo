export const CURRENCIES: Record<string, { symbol: string; locale: string; name: string }> = {
  INR: { symbol: '₹', locale: 'en-IN', name: 'Indian rupee' },
  USD: { symbol: '$', locale: 'en-US', name: 'US dollar' },
  GBP: { symbol: '£', locale: 'en-GB', name: 'British pound' },
  EUR: { symbol: '€', locale: 'de-DE', name: 'Euro' },
  AED: { symbol: 'AED ', locale: 'en-AE', name: 'UAE dirham' },
};

let current = 'INR';
export const setCurrency = (c?: string) => {
  if (c && CURRENCIES[c]) current = c;
};
export const currency = () => current;
export const symbol = (c = current) => CURRENCIES[c]?.symbol ?? '';

function group(n: number, c: string) {
  const s = Math.round(Math.abs(n)).toString();
  if (c === 'INR') {
    // Indian grouping: 12,34,567 — done by hand because Hermes Intl support varies.
    if (s.length <= 3) return s;
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return `${rest},${last3}`;
  }
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** ₹12,340 · −₹500 · +₹85,000 */
export function money(n: number | null | undefined, opts: { sign?: boolean; c?: string } = {}) {
  if (n == null || Number.isNaN(n)) return '—';
  const c = opts.c ?? current;
  const neg = n < 0;
  const pre = neg ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${pre}${symbol(c)}${group(n, c)}`;
}

/** Compact for charts and chips: ₹1.2L, ₹85k, $1.2M */
export function moneyShort(n: number, c = current) {
  const a = Math.abs(n);
  const sym = symbol(c);
  const neg = n < 0 ? '−' : '';
  if (c === 'INR') {
    if (a >= 1e7) return `${neg}${sym}${trim(a / 1e7)}Cr`;
    if (a >= 1e5) return `${neg}${sym}${trim(a / 1e5)}L`;
  } else if (a >= 1e6) return `${neg}${sym}${trim(a / 1e6)}M`;
  if (a >= 1e3) return `${neg}${sym}${trim(a / 1e3)}k`;
  return `${neg}${sym}${Math.round(a)}`;
}
const trim = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(1).replace(/\.0$/, ''));

export function parseAmount(s: string): number | null {
  const clean = s.replace(/[^\d.]/g, '');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function isoToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayLabel(iso: string) {
  const today = isoToday();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yIso = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (iso === today) return 'Today';
  if (iso === yIso) return 'Yesterday';
  const [Y, M, D] = iso.split('-').map(Number);
  const wd = new Date(Y, M - 1, D).toLocaleDateString('en-US', { weekday: 'short' });
  return `${wd}, ${D} ${MON[M - 1]}${Y !== new Date().getFullYear() ? ` ${Y}` : ''}`;
}
export const shortDate = (iso: string) => {
  const [, M, D] = iso.split('-').map(Number);
  return `${D} ${MON[M - 1]}`;
};
export const monthLabel = (key: string, long = true) => {
  const [Y, M] = key.split('-').map(Number);
  return long ? `${MONTHS_LONG[M - 1]} ${Y}` : `${MON[M - 1]}`;
};
export const shiftMonth = (key: string, delta: number) => {
  const [Y, M] = key.split('-').map(Number);
  const d = new Date(Y, M - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return shortDate(new Date(iso).toISOString().slice(0, 10));
}
