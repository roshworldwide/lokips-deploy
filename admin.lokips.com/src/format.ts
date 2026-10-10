/** 19200 → 19K, 4100 → 4.1K, 840 → 840. */
export function formatCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  const rounded = Math.round(n);
  if (rounded < 1000) return String(rounded);
  if (rounded < 10000) {
    const tenths = Math.round(rounded / 100) / 10;
    return `${Number.isInteger(tenths) ? tenths.toFixed(0) : tenths.toFixed(1)}K`;
  }
  if (rounded < 1000000) return `${Math.round(rounded / 1000)}K`;
  const millions = Math.round(rounded / 100000) / 10;
  return `${Number.isInteger(millions) ? millions.toFixed(0) : millions.toFixed(1)}M`;
}

export function parseCount(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : 0;
}

export function sinceLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function badgePulses(label: string): boolean {
  return /live|breaking/i.test(label);
}
