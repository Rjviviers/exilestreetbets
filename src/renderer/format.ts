export function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  if (a >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (a >= 10) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (a >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return n.toLocaleString(undefined, { maximumSignificantDigits: 3 });
}
export const fmtPct = (p: number) => `${p >= 0 ? '+' : ''}${(p * 100).toFixed(1)}%`;

export const loadPref = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
export const savePref = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));
