import type { QuoteCurrency } from '../shared/types.ts';

export function cleanCoinSymbol(code: string | null | undefined): string {
  if (!code) return '';
  const stripped = code.replace(/^_+/, '').trim();
  return stripped || code;
}

export function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  if (val === 0) return '$0.00';
  const abs = Math.abs(val);
  if (abs >= 1000) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }
  if (abs >= 0.01) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 5,
    })}`;
  }
  if (abs >= 0.0001) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 5,
      maximumFractionDigits: 7,
    })}`;
  }
  return `$${val.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function formatQuotePrice(
  val: number | null | undefined,
  currency: QuoteCurrency = 'USD',
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (currency === 'BTC') {
    if (val === 0) return '0';
    const abs = Math.abs(val);
    if (Math.abs(val - 1) < 1e-8) return '1';
    if (abs >= 1000) {
      return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
    }
    if (abs >= 1) {
      return val.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      });
    }
    if (abs >= 0.01) {
      return val.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    }
    if (abs >= 0.00001) {
      return val.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
    }
    if (abs >= 1e-8) {
      return val.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
    }
    return val.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }
  return formatPrice(val);
}

export function formatCompactUsd(
  val: number | null | undefined,
  currency: QuoteCurrency = 'USD',
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const abs = Math.abs(val);
  const prefix = currency === 'USD' ? '$' : '';
  const suffix = currency === 'BTC' ? ' ₿' : '';
  if (abs >= 1e12) return `${prefix}${(val / 1e12).toFixed(2)}T${suffix}`;
  if (abs >= 1e9) return `${prefix}${(val / 1e9).toFixed(2)}B${suffix}`;
  if (abs >= 1e6) return `${prefix}${(val / 1e6).toFixed(2)}M${suffix}`;
  if (abs >= 1e3) return `${prefix}${(val / 1e3).toFixed(2)}K${suffix}`;
  if (abs >= 1) return `${prefix}${val.toFixed(2)}${suffix}`;
  if (abs === 0) return `${prefix}0${suffix}`;
  return `${prefix}${val.toFixed(4)}${suffix}`;
}

export function formatCardMetric(
  val: number | null | undefined,
  currency: QuoteCurrency = 'USD',
): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return '—';
  }
  const abs = Math.abs(val);
  const prefix = currency === 'USD' ? '$' : '';
  const suffix = currency === 'BTC' ? ' ₿' : '';
  if (abs >= 1e12) return `${prefix}${(val / 1e12).toFixed(2)}T${suffix}`;
  if (abs >= 1e9) return `${prefix}${(val / 1e9).toFixed(2)}B${suffix}`;
  if (abs >= 1e6) return `${prefix}${(val / 1e6).toFixed(2)}M${suffix}`;
  if (abs >= 1e3) return `${prefix}${(val / 1e3).toFixed(1)}k${suffix}`;
  if (abs >= 10) return `${prefix}${Math.round(val).toLocaleString('en-US')}${suffix}`;
  return `${prefix}${val.toFixed(2)}${suffix}`;
}

export function formatPercent(val: number | null | undefined): {
  text: string;
  direction: 'up' | 'down' | 'neutral';
} {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { text: 'N/A', direction: 'neutral' };
  }
  if (Math.abs(val) < 0.005) {
    return { text: '0.00%', direction: 'neutral' };
  }
  const direction = val > 0 ? 'up' : 'down';
  return {
    text: `${Math.abs(val).toFixed(2)}%`,
    direction,
  };
}

export function formatSignedDelta(val: number | null | undefined): {
  text: string;
  direction: 'up' | 'down' | 'neutral';
} {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { text: '—', direction: 'neutral' };
  }
  if (Math.abs(val) < 0.005) {
    return { text: '0%', direction: 'neutral' };
  }
  const direction = val > 0 ? 'up' : 'down';
  const sign = val > 0 ? '+' : '-';
  return {
    text: `${sign}${Math.abs(val).toFixed(2)}%`,
    direction,
  };
}

export function formatSupply(
  val: number | null | undefined,
  code?: string,
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const suffix = code ? ` ${code}` : '';
  const abs = Math.abs(val);
  if (abs >= 1e12) return `${(val / 1e12).toFixed(2)}T${suffix}`;
  if (abs >= 1e9) return `${(val / 1e9).toFixed(2)}B${suffix}`;
  if (abs >= 1e6) return `${(val / 1e6).toFixed(2)}M${suffix}`;
  if (abs >= 1e3) return `${(val / 1e3).toFixed(1)}K${suffix}`;
  return `${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}${suffix}`;
}

export function formatTimestamp(ts: number, locale = 'en-US'): string {
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  try {
    return new Date(ts).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '—';
  }
}
