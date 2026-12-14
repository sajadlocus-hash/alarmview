import type { AppLanguage, SessionTimezoneMode, TradingSessionId } from './types';

export interface SessionDefinition {
  id: TradingSessionId;
  timeZone: string;
  openHour: number;
  openMinute: number;
  closeHour: number;
  closeMinute: number;
  accentBar: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  nameFa: string;
  nameEn: string;
  shortFa: string;
  shortEn: string;
  cityFa: string;
  cityEn: string;
  liquidityFa: string;
  liquidityEn: string;
  liquidityLevel: 1 | 2 | 3 | 4;
  pairsFa: string;
  pairsEn: string;
  tipFa: string;
  tipEn: string;
}

export const SESSION_DEFINITIONS: SessionDefinition[] = [
  {
    id: 'sydney',
    timeZone: 'Australia/Sydney',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    accentBar: 'bg-cyan-500',
    accentBg: 'bg-cyan-500/12',
    accentBorder: 'border-cyan-500/30',
    accentText: 'text-cyan-600 dark:text-cyan-300',
    nameFa: 'سشن سیدنی',
    nameEn: 'Sydney Session',
    shortFa: 'سیدنی',
    shortEn: 'Sydney',
    cityFa: 'استرالیا (اقیانوسیه)',
    cityEn: 'Sydney, AU',
    liquidityFa: 'نقدینگی پایین تا متوسط',
    liquidityEn: 'Low–Medium Liquidity',
    liquidityLevel: 1,
    pairsFa: 'BTC · ETH · AUD · NZD',
    pairsEn: 'BTC · ETH · AUD · NZD',
    tipFa: 'ابتدای سشن روزانه؛ مناسب رصد گپ‌ها، کف/سقف‌های کلیدی و واکنش اولیه بازار به کندل روزانه.',
    tipEn: 'Start of the global forex day; observe daily open reactions and quiet range accumulation.',
  },
  {
    id: 'tokyo',
    timeZone: 'Asia/Tokyo',
    openHour: 9,
    openMinute: 0,
    closeHour: 18,
    closeMinute: 0,
    accentBar: 'bg-amber-500',
    accentBg: 'bg-amber-500/12',
    accentBorder: 'border-amber-500/30',
    accentText: 'text-amber-600 dark:text-amber-300',
    nameFa: 'سشن توکیو (آسیا)',
    nameEn: 'Tokyo (Asia)',
    shortFa: 'توکیو',
    shortEn: 'Tokyo',
    cityFa: 'ژاپن (آسیا)',
    cityEn: 'Tokyo, JP',
    liquidityFa: 'نقدینگی متوسط (رنج آسیا)',
    liquidityEn: 'Medium · Asian Range',
    liquidityLevel: 2,
    pairsFa: 'BTC · SOL · XRP · JPY',
    pairsEn: 'BTC · SOL · XRP · JPY',
    tipFa: 'تشکیل محدوده Asian High و Asian Low که معمولاً در باز شدن لندن هدف هانت نقدینگی می‌شود.',
    tipEn: 'Establishes the Asian High/Low range that frequently serves as liquidity fuel for London open.',
  },
  {
    id: 'london',
    timeZone: 'Europe/London',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    accentBar: 'bg-indigo-500',
    accentBg: 'bg-indigo-500/12',
    accentBorder: 'border-indigo-500/30',
    accentText: 'text-indigo-600 dark:text-indigo-300',
    nameFa: 'سشن لندن (اروپا)',
    nameEn: 'London Session',
    shortFa: 'لندن',
    shortEn: 'London',
    cityFa: 'بریتانیا (اروپا)',
    cityEn: 'London, UK',
    liquidityFa: 'نقدینگی بالا · شکست‌های اصلی',
    liquidityEn: 'High Liquidity · Trend Driver',
    liquidityLevel: 3,
    pairsFa: 'BTC · ETH · EUR · GBP',
    pairsEn: 'BTC · ETH · EUR · GBP',
    tipFa: 'آغاز مومنتوم واقعی روز؛ شکار نقدینگی رنج آسیا و شکل‌گیری روند اصلی میان‌روز.',
    tipEn: 'Major volume expansion; commonly sweeps Asian range extremes before setting intraday direction.',
  },
  {
    id: 'new_york',
    timeZone: 'America/New_York',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    accentBar: 'bg-emerald-500',
    accentBg: 'bg-emerald-500/12',
    accentBorder: 'border-emerald-500/30',
    accentText: 'text-emerald-600 dark:text-emerald-300',
    nameFa: 'سشن نیویورک (آمریکا)',
    nameEn: 'New York Session',
    shortFa: 'نیویورک',
    shortEn: 'New York',
    cityFa: 'ایالات متحده',
    cityEn: 'New York, US',
    liquidityFa: 'اوج نقدینگی و نوسان وال‌استریت',
    liquidityEn: 'Peak Liquidity · Wall St',
    liquidityLevel: 4,
    pairsFa: 'BTC · ETH · ETF · S&P500',
    pairsEn: 'BTC · ETH · ETF · S&P500',
    tipFa: 'بیشترین همبستگی رمزارزها با بازار سهام آمریکا، ETF بیت‌کوین و اخبار اقتصادی (CPI / FOMC).',
    tipEn: 'Peak crypto volume driven by US macro data, spot ETF flows, and NYSE cash equity open.',
  },
];

export interface TimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekdayIndex: number; // 0 = Sun ... 6 = Sat
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const TIME_PARTS_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function getCachedTimePartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = TIME_PARTS_FORMATTER_CACHE.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    TIME_PARTS_FORMATTER_CACHE.set(timeZone, fmt);
  }
  return fmt;
}

export function getTimePartsInZone(date: Date, timeZone: string): TimeParts {
  const parts = getCachedTimePartsFormatter(timeZone).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    year: Number(map.year || 2026),
    month: Number(map.month || 1),
    day: Number(map.day || 1),
    hour: Number(map.hour === '24' ? 0 : map.hour || 0),
    minute: Number(map.minute || 0),
    second: Number(map.second || 0),
    weekdayIndex: WEEKDAY_MAP[map.weekday || 'Mon'] ?? 1,
  };
}

export function getZoneOffsetMinutes(date: Date, timeZone: string): number {
  const p = getTimePartsInZone(date, timeZone);
  const asUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const roundedNowMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtcMs - roundedNowMs) / 60000);
}

export function resolveDisplayTimeZoneName(
  mode: SessionTimezoneMode,
  browserFallback = 'Asia/Tehran',
): string {
  if (mode === 'tehran') return 'Asia/Tehran';
  if (mode === 'utc') return 'UTC';
  return browserFallback || 'Asia/Tehran';
}

export function formatHm(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatHms(hour: number, minute: number, second: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
}

export function formatCountdownSeconds(totalSec: number, lang: AppLanguage): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(clamped / 86400);
  const h = Math.floor((clamped % 86400) / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (d > 0) {
    return `${d}${lang === 'fa' ? ' روز ' : 'd '}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCountdownMs(diffMs: number, lang: AppLanguage): string {
  return formatCountdownSeconds(Math.floor(Math.max(0, diffMs) / 1000), lang);
}

export function isSessionOpenNow(
  now: Date,
  def: Pick<SessionDefinition, 'timeZone' | 'openHour' | 'openMinute' | 'closeHour' | 'closeMinute'>,
  weekdayOnly = true,
): boolean {
  const p = getTimePartsInZone(now, def.timeZone);
  if (weekdayOnly && (p.weekdayIndex === 0 || p.weekdayIndex === 6)) return false;
  const nowMin = p.hour * 60 + p.minute;
  const openMin = def.openHour * 60 + def.openMinute;
  const closeMin = def.closeHour * 60 + def.closeMinute;
  return nowMin >= openMin && nowMin < closeMin;
}

function formatDateKeyWithOffsetDays(
  year: number,
  month: number,
  day: number,
  addDays: number,
): string {
  const dt = new Date(Date.UTC(year, month - 1, day + addDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ComputedWindowStatus {
  isActive: boolean;
  isWeekend: boolean;
  isCalendarWeekend: boolean;
  localClockStr: string;
  localDateKey: string;
  localWeekday: number;
  displayStartMin: number;
  displayEndMin: number;
  displayWindowStr: string;
  secondsRemaining: number;
  secondsUntilNextOpen: number;
  secondsSinceTodayOpen: number | null;
  nextOpenDateKey: string;
  progressPct: number;
}

export function computeWindowStatus(
  now: Date,
  sourceTz: string,
  openHour: number,
  openMinute: number,
  closeHour: number,
  closeMinute: number,
  displayOffsetMin: number,
  weekdayOnly: boolean,
): ComputedWindowStatus {
  const src = getTimePartsInZone(now, sourceTz);
  const srcOffsetMin = getZoneOffsetMinutes(now, sourceTz);
  const diffOffset = displayOffsetMin - srcOffsetMin;

  const openSrcMin = openHour * 60 + openMinute;
  const closeSrcMin = closeHour * 60 + closeMinute;
  const nowSrcMin = src.hour * 60 + src.minute;
  const nowSrcSec = nowSrcMin * 60 + src.second;
  const openSrcSec = openSrcMin * 60;
  const closeSrcSec = closeSrcMin * 60;

  const displayStartMin = ((openSrcMin + diffOffset) % 1440 + 1440) % 1440;
  const displayEndMin = ((closeSrcMin + diffOffset) % 1440 + 1440) % 1440;
  const displayWindowStr = `${formatHm(displayStartMin)} – ${formatHm(displayEndMin)}`;

  const isCalendarWeekend = src.weekdayIndex === 0 || src.weekdayIndex === 6;
  const isWeekday = !weekdayOnly || !isCalendarWeekend;
  const isWeekend = weekdayOnly && isCalendarWeekend;
  const isWithinDayWindow = nowSrcSec >= openSrcSec && nowSrcSec < closeSrcSec;
  const isActive = !isWeekend && isWithinDayWindow;

  const localDateKey = formatDateKeyWithOffsetDays(src.year, src.month, src.day, 0);
  const secondsSinceTodayOpen =
    isWeekday && nowSrcSec >= openSrcSec ? nowSrcSec - openSrcSec : null;

  let daysUntilNextOpen = 0;
  if (!weekdayOnly) {
    daysUntilNextOpen = nowSrcSec < openSrcSec ? 0 : 1;
  } else if (src.weekdayIndex === 6) {
    daysUntilNextOpen = 2; // Saturday -> Monday
  } else if (src.weekdayIndex === 0) {
    daysUntilNextOpen = 1; // Sunday -> Monday
  } else if (nowSrcSec < openSrcSec) {
    daysUntilNextOpen = 0;
  } else if (src.weekdayIndex === 5) {
    daysUntilNextOpen = 3; // Friday at/after open -> Monday
  } else {
    daysUntilNextOpen = 1; // Mon-Thu at/after open -> tomorrow
  }

  const secondsUntilNextOpen = Math.max(
    0,
    daysUntilNextOpen * 86400 + (openSrcSec - nowSrcSec),
  );
  const nextOpenDateKey = formatDateKeyWithOffsetDays(
    src.year,
    src.month,
    src.day,
    daysUntilNextOpen,
  );

  let secondsRemaining = 0;
  let progressPct = 0;
  const durationSec = Math.max(60, closeSrcSec - openSrcSec);

  if (isActive) {
    secondsRemaining = closeSrcSec - nowSrcSec;
    progressPct = Math.min(100, Math.max(0, ((nowSrcSec - openSrcSec) / durationSec) * 100));
  } else {
    secondsRemaining = secondsUntilNextOpen;
  }

  return {
    isActive,
    isWeekend,
    isCalendarWeekend,
    localClockStr: formatHms(src.hour, src.minute, src.second),
    localDateKey,
    localWeekday: src.weekdayIndex,
    displayStartMin,
    displayEndMin,
    displayWindowStr,
    secondsRemaining,
    secondsUntilNextOpen,
    secondsSinceTodayOpen,
    nextOpenDateKey,
    progressPct,
  };
}
