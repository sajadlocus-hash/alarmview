import type { AppLanguage, ChartInterval } from '../../shared/types';

export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return '0';
  if (price >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (price >= 1) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  if (price >= 0.01) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 5,
    });
  }
  return price.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '$0';
  if (vol >= 1_000_000_000) return `$${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `$${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `$${(vol / 1_000).toFixed(1)}K`;
  return `$${vol.toFixed(0)}`;
}

export function formatBaseVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '0';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  if (vol >= 1) return vol.toFixed(1);
  return vol.toFixed(3);
}

export function getIntervalSeconds(interval: ChartInterval): number {
  switch (interval) {
    case '1m':
      return 60;
    case '5m':
      return 5 * 60;
    case '15m':
      return 15 * 60;
    case '30m':
      return 30 * 60;
    case '1h':
      return 60 * 60;
    case '4h':
      return 4 * 60 * 60;
    case '1d':
      return 24 * 60 * 60;
    case '1w':
      return 7 * 24 * 60 * 60;
    case '1M':
      return 30 * 24 * 60 * 60;
  }
}

export function getCandleRemainingSeconds(
  interval: ChartInterval,
  lastBarTimeSec?: number,
  nowMs = Date.now(),
): number {
  const nowSec = Math.floor(nowMs / 1000);
  if (interval === '1M') {
    const refDate =
      lastBarTimeSec &&
      Number.isFinite(lastBarTimeSec) &&
      lastBarTimeSec <= nowSec
        ? new Date(lastBarTimeSec * 1000)
        : new Date(nowMs);
    let nextMonthSec = Math.floor(
      Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() + 1, 1) / 1000,
    );
    if (nextMonthSec <= nowSec) {
      const nowD = new Date(nowMs);
      nextMonthSec = Math.floor(
        Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() + 1, 1) / 1000,
      );
    }
    return Math.max(0, nextMonthSec - nowSec);
  }

  const step = getIntervalSeconds(interval);
  if (
    lastBarTimeSec &&
    Number.isFinite(lastBarTimeSec) &&
    lastBarTimeSec <= nowSec &&
    nowSec - lastBarTimeSec < step
  ) {
    return Math.max(0, lastBarTimeSec + step - nowSec);
  }
  if (interval === '1w') {
    const mondayEpochOffset = 4 * 24 * 60 * 60;
    return step - ((nowSec - mondayEpochOffset) % step);
  }
  return step - (nowSec % step);
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  if (days >= 1) {
    const remHrs = Math.floor((s % 86400) / 3600);
    return `${days}d ${String(remHrs).padStart(2, '0')}h`;
  }
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatTimeLocale(iso: string, lang: AppLanguage = 'fa'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDateOnlyLocale(
  iso: string,
  lang: AppLanguage = 'fa',
): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatClockOnlyLocale(
  iso: string,
  lang: AppLanguage = 'fa',
): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getPricePrecision(price: number): {
  precision: number;
  minMove: number;
} {
  if (price >= 1000) return { precision: 2, minMove: 0.01 };
  if (price >= 1) return { precision: 4, minMove: 0.0001 };
  if (price >= 0.01) return { precision: 5, minMove: 0.00001 };
  return { precision: 8, minMove: 0.00000001 };
}

export function formatTimeframeDisplay(tf: ChartInterval | string): string {
  switch (tf) {
    case '1m':
    case '5m':
    case '15m':
    case '30m':
      return tf;
    case '1h':
      return '1H';
    case '4h':
      return '4H';
    case '1d':
      return '1D';
    case '1w':
      return '1W';
    case '1M':
      return '1M';
    default:
      return String(tf);
  }
}
