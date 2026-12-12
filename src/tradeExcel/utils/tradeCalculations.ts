export function formatUsd(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatSignedUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (val > 0.00001) return `+$${formatted}`;
  if (val < -0.00001) return `-$${formatted}`;
  return `$0.00`;
}

export function formatDecimal(val: number | null, maxDecimals = 4): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}
