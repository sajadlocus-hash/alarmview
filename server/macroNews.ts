import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  EconomicCalendarEvent,
  MacroDashboardResponse,
  MacroImpactLevel,
  MacroIndicatorSnapshot,
} from '../shared/types.ts';

interface CacheEntry {
  fetchedAtMs: number;
  data: MacroDashboardResponse;
}

const CACHE_TTL_MS = 2 * 60 * 1000;
const HOT_RELEASE_TTL_MS = 25 * 1000;
const CALENDAR_FORCE_MIN_INTERVAL_MS = 4 * 1000;
const MACRO_CACHE_PATH = path.resolve(process.cwd(), 'data', 'macro-dashboard-cache.json');

let cachedDashboard: CacheEntry | null = null;
let inflightPromise: Promise<MacroDashboardResponse> | null = null;
let lastCalendarFetchAttemptMs = 0;
let ffCooldownUntilMs = 0;

function hydrateMacroCacheFromDisk(): void {
  try {
    if (!fs.existsSync(MACRO_CACHE_PATH)) return;
    const raw = fs.readFileSync(MACRO_CACHE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CacheEntry>;
    if (
      parsed &&
      typeof parsed.fetchedAtMs === 'number' &&
      parsed.data &&
      Array.isArray(parsed.data.calendarEvents)
    ) {
      cachedDashboard = {
        fetchedAtMs: parsed.fetchedAtMs,
        data: {
          ...parsed.data,
          headlines: [],
          sources: {
            fredOk: Boolean(parsed.data.sources?.fredOk),
            calendarOk: Boolean(parsed.data.sources?.calendarOk),
            headlinesOk: false,
          },
        },
      };
    }
  } catch {
    // Ignore unreadable cache file
  }
}

function persistMacroCacheToDisk(entry: CacheEntry): void {
  try {
    const dir = path.dirname(MACRO_CACHE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${MACRO_CACHE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entry), 'utf8');
    fs.renameSync(tmp, MACRO_CACHE_PATH);
  } catch {
    // Non-fatal cache write error
  }
}

hydrateMacroCacheFromDisk();

interface FredPoint {
  date: string;
  value: number;
}

async function fetchFredSeries(seriesId: string): Promise<FredPoint[]> {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return [];
    const text = await res.text();
    const lines = text.trim().split('\n');
    const points: FredPoint[] = [];
    const startIdx = Math.max(1, lines.length - 48);
    for (let i = startIdx; i < lines.length; i += 1) {
      const line = lines[i]?.trim();
      if (!line) continue;
      const commaIdx = line.indexOf(',');
      if (commaIdx === -1) continue;
      const dateStr = line.slice(0, commaIdx).trim();
      const valStr = line.slice(commaIdx + 1).trim();
      if (!valStr || valStr === '.') continue;
      const num = Number(valStr);
      if (Number.isFinite(num)) {
        points.push({ date: dateStr, value: num });
      }
    }
    return points;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function findPointMonthsAgo(points: FredPoint[], latestDate: string, monthsAgo: number): FredPoint | null {
  const [yStr, mStr, dStr] = latestDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m) return null;

  const targetDate = new Date(Date.UTC(y, m - 1 - monthsAgo, d || 1));
  const ty = targetDate.getUTCFullYear();
  const tm = String(targetDate.getUTCMonth() + 1).padStart(2, '0');
  const td = String(targetDate.getUTCDate()).padStart(2, '0');
  const exactKey = `${ty}-${tm}-${td}`;

  const exact = points.find((p) => p.date === exactKey);
  if (exact) return exact;

  const ymPrefix = `${ty}-${tm}-`;
  const sameMonth = points.find((p) => p.date.startsWith(ymPrefix));
  return sameMonth ?? null;
}

async function buildFredIndicators(): Promise<{
  indicators: MacroIndicatorSnapshot[];
  ok: boolean;
}> {
  const [upperPts, lowerPts, fedFundsPts, cpiPts, ppiPts, unratePts, payemsPts, us10yPts] =
    await Promise.all([
      fetchFredSeries('DFEDTARU'),
      fetchFredSeries('DFEDTARL'),
      fetchFredSeries('FEDFUNDS'),
      fetchFredSeries('CPIAUCSL'),
      fetchFredSeries('PPIFIS'),
      fetchFredSeries('UNRATE'),
      fetchFredSeries('PAYEMS'),
      fetchFredSeries('DGS10'),
    ]);

  const indicators: MacroIndicatorSnapshot[] = [];

  // 1. US Federal Reserve Target Rate
  if (upperPts.length > 0 && lowerPts.length > 0) {
    const uNow = upperPts[upperPts.length - 1];
    const lNow = lowerPts[lowerPts.length - 1];
    const uPrev = upperPts.length >= 2 ? upperPts[upperPts.length - 2] : uNow;
    const distinctUpper = [...upperPts].reverse().find((p) => p.value !== uNow.value);
    const prevRateStr = distinctUpper
      ? `${(distinctUpper.value - 0.25).toFixed(2)}%–${distinctUpper.value.toFixed(2)}%`
      : `${uPrev.value.toFixed(2)}%`;
    const diff = uNow.value - (distinctUpper?.value ?? uPrev.value);
    indicators.push({
      id: 'fed_rate',
      seriesId: 'DFEDTARL–DFEDTARU',
      labelFa: 'نرخ بهره آمریکا (فدرال رزرو)',
      labelEn: 'US Fed Interest Rate',
      sublabelFa: 'محدوده هدف نرخ وجوه فدرال (FOMC)',
      sublabelEn: 'Federal Funds Target Range',
      valueDisplay: `${lNow.value.toFixed(2)}% – ${uNow.value.toFixed(2)}%`,
      previousDisplay: prevRateStr,
      secondaryDisplay:
        fedFundsPts.length > 0
          ? `Effective: ${fedFundsPts[fedFundsPts.length - 1].value.toFixed(2)}%`
          : undefined,
      deltaDisplay: diff === 0 ? 'Hold' : `${diff > 0 ? '+' : ''}${diff.toFixed(2)}%`,
      deltaDirection: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      observationDate: uNow.date,
      cryptoHintFa:
        'کاهش نرخ بهره یا لحن نرم (Dovish) فدرال رزرو نقدینگی را افزایش داده و معمولاً به نفع بیت‌کوین و رمزارزهاست.',
      cryptoHintEn:
        'Rate cuts or dovish FOMC guidance expand dollar liquidity and typically support BTC & risk assets.',
    });
  } else if (fedFundsPts.length > 0) {
    const cur = fedFundsPts[fedFundsPts.length - 1];
    const prev = fedFundsPts[fedFundsPts.length - 2] ?? cur;
    const diff = cur.value - prev.value;
    indicators.push({
      id: 'fed_rate',
      seriesId: 'FEDFUNDS',
      labelFa: 'نرخ بهره آمریکا (فدرال رزرو)',
      labelEn: 'US Fed Interest Rate',
      sublabelFa: 'نرخ موثر وجوه فدرال',
      sublabelEn: 'Effective Federal Funds Rate',
      valueDisplay: `${cur.value.toFixed(2)}%`,
      previousDisplay: `${prev.value.toFixed(2)}%`,
      deltaDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`,
      deltaDirection: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'افزایش غیرمنتظره نرخ بهره موجب تقویت دلار (DXY) و فشار فروش بر رمزارزها می‌شود.',
      cryptoHintEn: 'Unexpected hikes lift USD and pressure risk assets.',
    });
  }

  // 2. US CPI (YoY & MoM computed accurately from CPIAUCSL index)
  if (cpiPts.length >= 2) {
    const cur = cpiPts[cpiPts.length - 1];
    const prevMo = cpiPts[cpiPts.length - 2];
    const momPct = ((cur.value - prevMo.value) / prevMo.value) * 100;

    let yoyRef = cur;
    let prevYr = findPointMonthsAgo(cpiPts, cur.date, 12);
    if (!prevYr) {
      for (let idx = cpiPts.length - 2; idx >= 1; idx -= 1) {
        const candidate = cpiPts[idx];
        const match12 = findPointMonthsAgo(cpiPts, candidate.date, 12);
        if (match12) {
          yoyRef = candidate;
          prevYr = match12;
          break;
        }
      }
    }

    const yoyRefIdx = cpiPts.indexOf(yoyRef);
    const prevForYoy = yoyRefIdx > 0 ? cpiPts[yoyRefIdx - 1] : null;
    const prevMoYr = prevForYoy ? findPointMonthsAgo(cpiPts, prevForYoy.date, 12) : null;

    const yoyPct = prevYr ? ((yoyRef.value - prevYr.value) / prevYr.value) * 100 : null;
    const prevYoyPct =
      prevForYoy && prevMoYr
        ? ((prevForYoy.value - prevMoYr.value) / prevMoYr.value) * 100
        : null;

    const yoyDelta =
      yoyPct !== null && prevYoyPct !== null ? yoyPct - prevYoyPct : momPct;

    indicators.push({
      id: 'cpi',
      seriesId: 'CPIAUCSL',
      labelFa: 'تورم مصرف‌کننده آمریکا (CPI)',
      labelEn: 'US CPI Inflation',
      sublabelFa: 'تغییرات سالانه (YoY) و ماهانه (MoM)',
      sublabelEn: 'Consumer Price Index (YoY / MoM)',
      valueDisplay: yoyPct !== null ? `${yoyPct.toFixed(2)}% YoY` : `${momPct.toFixed(2)}% MoM`,
      previousDisplay: prevYoyPct !== null ? `${prevYoyPct.toFixed(2)}%` : `${prevMo.value.toFixed(1)}`,
      secondaryDisplay: `MoM: ${momPct >= 0 ? '+' : ''}${momPct.toFixed(2)}%`,
      deltaDisplay: `${yoyDelta >= 0 ? '+' : ''}${yoyDelta.toFixed(2)}%`,
      deltaDirection: yoyDelta > 0.01 ? 'up' : yoyDelta < -0.01 ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'CPI کمتر از پیش‌بینی نشانه مهار تورم و نزدیک‌تر شدن کاهش نرخ بهره (صعودی برای کریپتو) است.',
      cryptoHintEn:
        'Cooler-than-expected CPI strengthens rate-cut odds and is generally bullish for crypto.',
    });
  }

  // 3. US PPI
  if (ppiPts.length >= 2) {
    const cur = ppiPts[ppiPts.length - 1];
    const prevMo = ppiPts[ppiPts.length - 2];
    const prevYr = findPointMonthsAgo(ppiPts, cur.date, 12);
    const prevMoYr = findPointMonthsAgo(ppiPts, prevMo.date, 12);

    const momPct = ((cur.value - prevMo.value) / prevMo.value) * 100;
    const yoyPct = prevYr ? ((cur.value - prevYr.value) / prevYr.value) * 100 : null;
    const prevYoyPct =
      prevMoYr ? ((prevMo.value - prevMoYr.value) / prevMoYr.value) * 100 : null;
    const yoyDelta =
      yoyPct !== null && prevYoyPct !== null ? yoyPct - prevYoyPct : momPct;

    indicators.push({
      id: 'ppi',
      seriesId: 'PPIFIS',
      labelFa: 'تورم تولیدکننده آمریکا (PPI)',
      labelEn: 'US PPI Inflation',
      sublabelFa: 'شاخص قیمت تولیدکننده (پیش‌نگر تورم)',
      sublabelEn: 'Producer Price Index (Final Demand)',
      valueDisplay: yoyPct !== null ? `${yoyPct.toFixed(2)}% YoY` : `${momPct.toFixed(2)}% MoM`,
      previousDisplay: prevYoyPct !== null ? `${prevYoyPct.toFixed(2)}%` : `${prevMo.value.toFixed(1)}`,
      secondaryDisplay: `MoM: ${momPct >= 0 ? '+' : ''}${momPct.toFixed(2)}%`,
      deltaDisplay: `${yoyDelta >= 0 ? '+' : ''}${yoyDelta.toFixed(2)}%`,
      deltaDirection: yoyDelta > 0.01 ? 'up' : yoyDelta < -0.01 ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'PPI شاخص پیشرو برای CPI است؛ رشد شدید PPI می‌تواند نشانگر فشار تورمی آینده و تقویت دلار باشد.',
      cryptoHintEn:
        'PPI is a leading signal for CPI; hotter PPI warns of sticky inflation and firmer USD yields.',
    });
  }

  // 4. US Unemployment Rate
  if (unratePts.length >= 2) {
    const cur = unratePts[unratePts.length - 1];
    const prev = unratePts[unratePts.length - 2];
    const diff = cur.value - prev.value;
    indicators.push({
      id: 'unemployment',
      seriesId: 'UNRATE',
      labelFa: 'نرخ بیکاری آمریکا',
      labelEn: 'US Unemployment Rate',
      sublabelFa: 'درصد بیکاری رسمی نیروی کار (BLS)',
      sublabelEn: 'Official Labor Force Unemployment %',
      valueDisplay: `${cur.value.toFixed(1)}%`,
      previousDisplay: `${prev.value.toFixed(1)}%`,
      deltaDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`,
      deltaDirection: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'افزایش کنترل‌شده بیکاری فشار دستمزد را کم می‌کند و فدرال رزرو را به سمت سیاست انبساطی می‌برد.',
      cryptoHintEn:
        'Gradually rising unemployment eases wage inflation, though sharp spikes can spark risk-off selling.',
    });
  }

  // 5. US Non-Farm Payrolls Monthly Change
  if (payemsPts.length >= 3) {
    const cur = payemsPts[payemsPts.length - 1];
    const prev = payemsPts[payemsPts.length - 2];
    const prev2 = payemsPts[payemsPts.length - 3];
    const jobsDiff = cur.value - prev.value;
    const prevJobsDiff = prev.value - prev2.value;
    const fmtK = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n)}K`;
    const delta = jobsDiff - prevJobsDiff;

    indicators.push({
      id: 'nfp',
      seriesId: 'PAYEMS',
      labelFa: 'اشتغال غیرکشاورزی (NFP)',
      labelEn: 'US Non-Farm Payrolls',
      sublabelFa: 'تغییر خالص مشاغل جدید ماهانه',
      sublabelEn: 'Monthly Net Job Creation',
      valueDisplay: fmtK(jobsDiff),
      previousDisplay: fmtK(prevJobsDiff),
      deltaDisplay: fmtK(delta),
      deltaDirection: jobsDiff > prevJobsDiff ? 'up' : jobsDiff < prevJobsDiff ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'عددی بسیار بالاتر از پیش‌بینی باعث جهش دلار (فشار موقت روی طلا و کریپتو) می‌شود.',
      cryptoHintEn:
        'Strong NFP beats delay rate cuts and boost DXY; softer prints weaken USD.',
    });
  }

  // 6. US 10-Year Treasury Yield
  if (us10yPts.length >= 2) {
    const cur = us10yPts[us10yPts.length - 1];
    const prev = us10yPts[us10yPts.length - 2];
    const diff = cur.value - prev.value;
    indicators.push({
      id: 'us10y',
      seriesId: 'DGS10',
      labelFa: 'بازده اوراق ۱۰ ساله آمریکا',
      labelEn: 'US 10-Year Treasury Yield',
      sublabelFa: 'نرخ بازده اوراق خزانه‌داری (بسترساز DXY)',
      sublabelEn: 'Benchmark Sovereign Bond Yield',
      valueDisplay: `${cur.value.toFixed(2)}%`,
      previousDisplay: `${prev.value.toFixed(2)}%`,
      deltaDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`,
      deltaDirection: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      observationDate: cur.date,
      cryptoHintFa:
        'رشد شدید بازده اوراق ۱۰ ساله معمولاً ریسک‌گریزی ایجاد می‌کند؛ افت آن به نفع رمزارزهاست.',
      cryptoHintEn:
        'Falling 10Y Treasury yields lower the risk-free hurdle rate and favor crypto.',
    });
  }

  return {
    indicators,
    ok: indicators.length > 0,
  };
}

interface NormalizedCalendarMeta {
  canonicalKey: string;
  displayTitle: string;
  titleFa: string;
  category: EconomicCalendarEvent['category'];
  explanationFa: string;
  explanationEn: string;
  directionality?: 'lower_is_bullish' | 'higher_is_bullish' | 'neutral';
  impactOverride?: MacroImpactLevel;
}

function isNoiseCalendarTitle(lower: string): boolean {
  return (
    lower.includes('bond auction') ||
    lower.includes('bill auction') ||
    lower.includes('note auction') ||
    lower.includes('oil inventories') ||
    lower.includes('crude oil stocks') ||
    lower.includes('crude oil exports') ||
    lower.includes('gasoline stocks') ||
    lower.includes('ethanol') ||
    lower.includes('natural gas') ||
    lower.includes('wholesale inventories') ||
    lower.includes('business inventories') ||
    lower.includes('pork') ||
    lower.includes('soybean') ||
    lower.includes('wheat') ||
    lower.includes('corn ') ||
    lower.includes('cotton') ||
    lower.includes('wasde') ||
    lower.includes('rig count') ||
    lower.includes('mba ') ||
    lower.includes('mortgage') ||
    lower.includes('redbook') ||
    lower.includes('tic flows') ||
    lower.includes('cpi-w') ||
    lower.includes('cpi seasonally adjusted') ||
    lower.includes('inflation rate mom nsa') ||
    lower.includes('cpi index') ||
    lower === 'cpi' ||
    lower.includes('real average weekly earnings') ||
    lower.includes('interest rate on reserve') ||
    lower.includes('interest rate projection -') ||
    lower.includes('ppi machinery')
  );
}

function normalizeCalendarEventMeta(
  rawTitle: string,
  indicator = '',
): NormalizedCalendarMeta | null {
  const cleanTitle = rawTitle.trim();
  const lower = `${cleanTitle} ${indicator}`.toLowerCase().trim();
  const titleLower = cleanTitle.toLowerCase().trim();

  if (!cleanTitle || isNoiseCalendarTitle(titleLower)) return null;

  // --- Core CPI m/m ---
  if (
    titleLower === 'core cpi m/m' ||
    titleLower.includes('core inflation rate mom') ||
    lower.includes('core cpi mm')
  ) {
    return {
      canonicalKey: 'core_cpi_mom',
      displayTitle: 'Core CPI m/m',
      titleFa: 'تورم هسته ماهانه آمریکا | Core CPI m/m',
      category: 'inflation',
      explanationFa:
        'تغییر ماهانه قیمت کالاها و خدمات مصرفی بدون احتساب غذا و انرژی؛ عدد پایین‌تر از پیش‌بینی معمولاً برای کریپتو مثبت است و عدد بالاتر می‌تواند فشار فروش ایجاد کند.',
      explanationEn:
        'Monthly US inflation excluding food & energy. Cooler prints usually boost crypto; hotter prints pressure risk assets.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }

  // --- Core CPI y/y ---
  if (
    titleLower === 'core cpi y/y' ||
    titleLower.includes('core inflation rate yoy') ||
    lower.includes('core cpi yy')
  ) {
    return {
      canonicalKey: 'core_cpi_yoy',
      displayTitle: 'Core CPI y/y',
      titleFa: 'تورم هسته سالانه آمریکا | Core CPI y/y',
      category: 'inflation',
      explanationFa:
        'تغییر قیمت کالاها و خدمات بدون احتساب غذا و انرژی نسبت به سال گذشته؛ عدد بالاتر از انتظار احتمال کاهش نرخ بهره را کمتر کرده و برای کریپتو منفی است.',
      explanationEn:
        'Annual core inflation gauge. Higher-than-expected prints reduce Fed rate-cut odds and weigh on crypto.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }

  // --- Headline CPI m/m ---
  if (
    titleLower === 'cpi m/m' ||
    titleLower === 'inflation rate mom' ||
    (lower.includes('cpi mm') && !titleLower.includes('nsa') && !titleLower.includes('core'))
  ) {
    return {
      canonicalKey: 'cpi_mom',
      displayTitle: 'CPI m/m',
      titleFa: 'تورم ماهانه آمریکا | CPI m/m',
      category: 'inflation',
      explanationFa:
        'میزان افزایش یا کاهش قیمت کالاها و خدمات مصرفی نسبت به ماه قبل؛ تورم پایین‌تر از انتظار معمولاً به نفع مارکت کریپتو خواهد بود.',
      explanationEn:
        'Headline month-over-month CPI inflation. Cooler prints generally spark bullish momentum in BTC & altcoins.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }

  // --- Headline CPI y/y ---
  if (
    titleLower === 'cpi y/y' ||
    titleLower === 'inflation rate yoy' ||
    (lower.includes('cpi yy') && !titleLower.includes('core'))
  ) {
    return {
      canonicalKey: 'cpi_yoy',
      displayTitle: 'CPI y/y',
      titleFa: 'تورم سالانه آمریکا | CPI y/y',
      category: 'inflation',
      explanationFa:
        'میزان تغییر قیمت کالاها و خدمات مصرفی نسبت به سال گذشته؛ کاهش تورم احتمال کاهش نرخ بهره را بیشتر کرده و برای کریپتو مثبت است.',
      explanationEn:
        'Headline annual CPI rate. Easing inflation raises rate-cut expectations and favors crypto liquidity.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }

  // --- Core PPI m/m & y/y ---
  if (titleLower === 'core ppi m/m' || titleLower.includes('core ppi mom') || lower.includes('ppi exfood/energy mm')) {
    return {
      canonicalKey: 'core_ppi_mom',
      displayTitle: 'Core PPI m/m',
      titleFa: 'تورم هسته تولیدکننده ماهانه | Core PPI m/m',
      category: 'inflation',
      explanationFa:
        'شاخص پیشرو برای تورم مصرف‌کننده بدون غذا و انرژی؛ کمتر بودن از پیش‌بینی سیگنال مثبتی برای بیت‌کوین است.',
      explanationEn:
        'Leading wholesale core inflation print; softer readings relieve Fed tightening pressure.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }
  if (titleLower === 'ppi m/m' || titleLower === 'ppi mom' || lower.includes('ppi final demand mm')) {
    return {
      canonicalKey: 'ppi_mom',
      displayTitle: 'PPI m/m',
      titleFa: 'تورم تولیدکننده ماهانه آمریکا | PPI m/m',
      category: 'inflation',
      explanationFa:
        'تغییر ماهانه قیمت تولیدکنندگان آمریکا (پیش‌نگر CPI)؛ تورم تولیدی پایین‌تر معمولاً به رشد بازار کریپتو کمک می‌کند.',
      explanationEn:
        'Producer inflation m/m — often leads consumer CPI and shifts short-term USD/crypto volatility.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('ppi y/y') || titleLower.includes('ppi yoy')) {
    return {
      canonicalKey: 'ppi_yoy',
      displayTitle: cleanTitle.includes('Core') ? 'Core PPI y/y' : 'PPI y/y',
      titleFa: cleanTitle.includes('Core')
        ? 'تورم هسته تولیدکننده سالانه | Core PPI y/y'
        : 'تورم تولیدکننده سالانه آمریکا | PPI y/y',
      category: 'inflation',
      explanationFa:
        'تغییر سالانه قیمت تولیدکنندگان؛ رقم کمتر از انتظار فشار تورمی را کاهش داده و برای رمزارزها مثبت است.',
      explanationEn:
        'Annual producer price inflation; cooler prints support risk assets.',
      directionality: 'lower_is_bullish',
    };
  }

  // --- PCE ---
  if (titleLower.includes('pce')) {
    const isCore = titleLower.includes('core');
    const isYoy = titleLower.includes('y/y') || titleLower.includes('yoy');
    return {
      canonicalKey: `${isCore ? 'core_' : ''}pce_${isYoy ? 'yoy' : 'mom'}`,
      displayTitle: `${isCore ? 'Core ' : ''}PCE Price Index ${isYoy ? 'y/y' : 'm/m'}`,
      titleFa: `${isCore ? 'تورم هسته' : 'شاخص تورم'} ترجیحی فدرال رزرو (${isYoy ? 'سالانه' : 'ماهانه'}) | ${isCore ? 'Core ' : ''}PCE`,
      category: 'inflation',
      explanationFa:
        'معیار اصلی تورم مورد رصد فدرال رزرو برای تصمیم نرخ بهره؛ عدد پایین‌تر از پیش‌بینی به نفع بیت‌کوین و بازارهای ریسکی است.',
      explanationEn:
        'The Federal Reserve’s preferred inflation gauge; lower readings strengthen dovish policy expectations.',
      directionality: 'lower_is_bullish',
      impactOverride: isCore ? 'High' : undefined,
    };
  }

  // --- FOMC / Interest Rate ---
  if (
    titleLower === 'federal funds rate' ||
    titleLower === 'interest rate' ||
    titleLower.includes('fed interest rate')
  ) {
    return {
      canonicalKey: 'fed_rate',
      displayTitle: 'Federal Funds Rate',
      titleFa: 'اعلام نرخ بهره آمریکا (فدرال رزرو) | Federal Funds Rate',
      category: 'rate',
      explanationFa:
        'تصمیم رسمی نرخ بهره فدرال رزرو؛ کاهش نرخ بهره یا توقف افزایش، نقدینگی دلاری و تقاضا برای رمزارزها را افزایش می‌دهد.',
      explanationEn:
        'Official US Federal Reserve rate decision; lower rates or dovish surprises propel crypto higher.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('fomc statement')) {
    return {
      canonicalKey: 'fomc_statement',
      displayTitle: 'FOMC Statement',
      titleFa: 'بیانیه رسمی فدرال رزرو | FOMC Statement',
      category: 'rate',
      explanationFa:
        'متن بیانیه سیاست پولی فدرال رزرو؛ تغییر واژگان درباره تورم و نرخ بهره نوسان شدید در بیت‌کوین ایجاد می‌کند.',
      explanationEn:
        'Monetary policy statement from the Fed; wording shifts on inflation & cuts drive high crypto volatility.',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('fomc economic projections')) {
    return {
      canonicalKey: 'fomc_projections',
      displayTitle: 'FOMC Economic Projections',
      titleFa: 'پیش‌بینی اقتصادی و نمودار نقطه‌ای فدرال رزرو | Dot Plot',
      category: 'rate',
      explanationFa:
        'مسیر پیش‌بینی‌شده نرخ بهره اعضای فدرال رزرو (Dot Plot)؛ پیش‌بینی کاهش بیشتر نرخ بهره برای کریپتو بسیار صعودی است.',
      explanationEn:
        'FOMC Summary of Economic Projections (Dot Plot) revealing officials’ rate path for upcoming years.',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('fomc press conference')) {
    return {
      canonicalKey: 'fomc_press_conference',
      displayTitle: 'FOMC Press Conference',
      titleFa: 'کنفرانس خبری رئیس فدرال رزرو | FOMC Press Conference',
      category: 'rate',
      explanationFa:
        'پاسخ‌های زنده رئیس فدرال رزرو درباره زمان تغییر نرخ بهره؛ لحن نرم موجب رشد و لحن سخت‌گیرانه باعث ریزش موقت کریپتو می‌شود.',
      explanationEn:
        'Live Fed Chair Q&A; dovish remarks often trigger sharp crypto rallies, hawkish warnings pressure BTC.',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('fomc minutes')) {
    return {
      canonicalKey: 'fomc_minutes',
      displayTitle: 'FOMC Meeting Minutes',
      titleFa: 'صورت‌جلسه نشست فدرال رزرو | FOMC Minutes',
      category: 'rate',
      explanationFa:
        'جزئیات بحث‌های داخلی اعضای فدرال رزرو در نشست اخیر؛ سرنخ‌های مهمی درباره سیاست نرخ بهره در ماه‌های آینده می‌دهد.',
      explanationEn:
        'Detailed record of FOMC policy discussions shaping expectations for the next rate decision.',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('powell') || (titleLower.includes('fomc') && titleLower.includes('speak'))) {
    return {
      canonicalKey: cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      displayTitle: cleanTitle,
      titleFa: `سخنرانی مقام فدرال رزرو | ${cleanTitle}`,
      category: 'rate',
      explanationFa:
        'اظهارات مقامات فدرال رزرو درباره تورم و مسیر نرخ بهره می‌تواند نوسان لحظه‌ای در شاخص دلار و بیت‌کوین ایجاد کند.',
      explanationEn:
        'Federal Reserve policymaker remarks guiding market expectations around rates and USD liquidity.',
    };
  }

  // --- Labor / NFP / Unemployment / Jobless Claims ---
  if (titleLower.includes('non-farm employment') || titleLower === 'non farm payrolls') {
    return {
      canonicalKey: 'nfp',
      displayTitle: 'Non-Farm Payrolls (NFP)',
      titleFa: 'اشتغال غیرکشاورزی آمریکا | Non-Farm Payrolls (NFP)',
      category: 'employment',
      explanationFa:
        'آمار مشاغل جدید آمریکا؛ اشتغال بسیار بالاتر از انتظار به نفع دلار و منفی برای کریپتو است و تعدیل ملایم آن به نفع کاهش نرخ بهره است.',
      explanationEn:
        'Key monthly US jobs creation report; surprisingly strong NFP lifts USD, while cooling labor supports rate-cut bets.',
      directionality: 'lower_is_bullish',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('adp') && (titleLower.includes('employment') || titleLower.includes('non-farm'))) {
    const isWeekly = titleLower.includes('weekly');
    return {
      canonicalKey: isWeekly ? 'adp_weekly' : 'adp_monthly',
      displayTitle: isWeekly ? 'ADP Weekly Employment' : 'ADP Non-Farm Employment',
      titleFa: isWeekly
        ? 'تغییر اشتغال هفتگی بخش خصوصی | ADP Weekly'
        : 'اشتغال بخش خصوصی آمریکا | ADP Non-Farm Employment',
      category: 'employment',
      explanationFa:
        'گزارش اشتغال بخش خصوصی به‌عنوان پیش‌نگر NFP؛ سرد شدن ملایم بازار کار احتمال سیاست انبساطی فدرال رزرو را تقویت می‌کند.',
      explanationEn:
        'Private-sector payrolls gauge often viewed as a preview for NFP.',
      directionality: 'lower_is_bullish',
    };
  }
  if (titleLower === 'unemployment rate') {
    return {
      canonicalKey: 'unemployment_rate',
      displayTitle: 'Unemployment Rate',
      titleFa: 'نرخ بیکاری آمریکا | Unemployment Rate',
      category: 'employment',
      explanationFa:
        'درصد بیکاری رسمی آمریکا؛ افزایش کنترل‌شده بیکاری فشار دستمزد را کم کرده و احتمال کاهش نرخ بهره را بالا می‌برد.',
      explanationEn:
        'Official US unemployment rate; gradual cooling eases inflation pressure, though sudden spikes may trigger risk-off moves.',
      directionality: 'higher_is_bullish',
      impactOverride: 'High',
    };
  }
  if (
    titleLower === 'initial jobless claims' ||
    titleLower === 'unemployment claims'
  ) {
    return {
      canonicalKey: 'jobless_claims',
      displayTitle: 'Initial Jobless Claims',
      titleFa: 'مدعیان بیکاری هفتگی آمریکا | Initial Jobless Claims',
      category: 'employment',
      explanationFa:
        'تعداد متقاضیان جدید بیمه بیکاری در هفته؛ عدد بالاتر از پیش‌بینی نشانه سرد شدن بازار کار و معمولاً حمایتی برای کریپتو است.',
      explanationEn:
        'Weekly first-time unemployment filings; higher claims signal labor cooling and soften Fed hawkishness.',
      directionality: 'higher_is_bullish',
      impactOverride: 'Medium',
    };
  }
  if (titleLower.includes('jolts')) {
    return {
      canonicalKey: 'jolts',
      displayTitle: 'JOLTS Job Openings',
      titleFa: 'فرصت‌های شغلی جولتز | JOLTS Job Openings',
      category: 'employment',
      explanationFa:
        'تعداد موقعیت‌های شغلی باز در آمریکا؛ کاهش فرصت‌های شغلی فشار تورم دستمزد را پایین می‌آورد.',
      explanationEn:
        'US job vacancies tracked closely by the Fed to gauge labor demand tightness.',
      directionality: 'lower_is_bullish',
    };
  }

  // --- Retail Sales, GDP, PMIs, Consumer Sentiment ---
  if (titleLower.includes('retail sales')) {
    const isCore = titleLower.includes('core') || titleLower.includes('ex autos');
    return {
      canonicalKey: isCore ? 'core_retail_sales' : 'retail_sales',
      displayTitle: isCore ? 'Core Retail Sales m/m' : 'Retail Sales m/m',
      titleFa: isCore
        ? 'خرده‌فروشی هسته ماهانه | Core Retail Sales m/m'
        : 'خرده‌فروشی ماهانه آمریکا | Retail Sales m/m',
      category: 'growth',
      explanationFa:
        'میزان مخارج مصرف‌کنندگان آمریکا؛ رشد بیش از حد می‌تواند نگرانی تورمی ایجاد کند و افت ملایم آن به کاهش نرخ بهره کمک می‌کند.',
      explanationEn:
        'Measures US consumer spending strength, influencing Treasury yields and Fed policy expectations.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('gdp')) {
    return {
      canonicalKey: cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      displayTitle: cleanTitle,
      titleFa: `تولید ناخالص داخلی آمریکا | ${cleanTitle}`,
      category: 'growth',
      explanationFa:
        'نرخ رشد اقتصاد آمریکا؛ نشان‌دهنده سلامت کلی اقتصاد و اثرگذار بر تمایل سرمایه‌گذاران به دارایی‌های ریسکی.',
      explanationEn:
        'US economic growth release shaping recession vs. soft-landing narratives and crypto risk appetite.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('ism manufacturing') || titleLower.includes('ism services')) {
    const isServices = titleLower.includes('services');
    return {
      canonicalKey: isServices ? 'ism_services_pmi' : 'ism_manufacturing_pmi',
      displayTitle: isServices ? 'ISM Services PMI' : 'ISM Manufacturing PMI',
      titleFa: isServices
        ? 'شاخص مدیران خرید خدماتی | ISM Services PMI'
        : 'شاخص مدیران خرید تولیدی | ISM Manufacturing PMI',
      category: 'growth',
      explanationFa:
        'نبض بخش خدمات/تولید اقتصاد آمریکا (بالای ۵۰ نشانه انبساط)؛ نوسان شاخص دلار را در تایم کوتاه تحریک می‌کند.',
      explanationEn:
        'Key US business activity index (above 50 signals expansion); drives short-term DXY & crypto volatility.',
      directionality: 'neutral',
      impactOverride: 'High',
    };
  }
  if (titleLower.includes('s&p global') && titleLower.includes('pmi')) {
    return {
      canonicalKey: cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      displayTitle: cleanTitle,
      titleFa: `شاخص PMI آمریکا | ${cleanTitle}`,
      category: 'growth',
      explanationFa:
        'برآورد اولیه فعالیت‌های تولیدی و خدماتی آمریکا؛ برای سنجش شتاب رشد اقتصاد و واکنش دلار مهم است.',
      explanationEn:
        'Flash US PMI reading measuring private-sector business momentum.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('michigan consumer sentiment') || titleLower.includes('uom consumer sentiment')) {
    return {
      canonicalKey: titleLower.includes('final') ? 'uom_sentiment_final' : 'uom_sentiment_prelim',
      displayTitle: cleanTitle,
      titleFa: `اعتماد مصرف‌کننده میشیگان | ${cleanTitle}`,
      category: 'growth',
      explanationFa:
        'گزارش احساسات مصرف‌کنندگان و انتظارات تورمی دانشگاه میشیگان؛ انتظارات تورمی پایین‌تر به نفع کریپتو است.',
      explanationEn:
        'University of Michigan consumer confidence and inflation expectations survey.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('consumer confidence')) {
    return {
      canonicalKey: 'cb_consumer_confidence',
      displayTitle: cleanTitle,
      titleFa: `شاخص اعتماد مصرف‌کننده آمریکا | ${cleanTitle}`,
      category: 'growth',
      explanationFa:
        'میزان خوش‌بینی خانوارهای آمریکایی به اقتصاد و بازار کار؛ مؤثر بر رفتار شاخص دلار و وال‌استریت.',
      explanationEn:
        'Conference Board US consumer confidence gauge.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('philadelphia fed') || titleLower.includes('philly fed')) {
    return {
      canonicalKey: 'philly_fed_mfg',
      displayTitle: 'Philly Fed Manufacturing Index',
      titleFa: 'شاخص تولیدی فدرال رزرو فیلادلفیا | Philly Fed',
      category: 'growth',
      explanationFa:
        'شاخص منطقه‌ای وضعیت تولید و سفارش‌ها در حوزه فدرال رزرو فیلادلفیا.',
      explanationEn:
        'Regional Federal Reserve manufacturing sentiment survey.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('empire state manufacturing')) {
    return {
      canonicalKey: 'empire_state_mfg',
      displayTitle: 'Empire State Manufacturing Index',
      titleFa: 'شاخص تولیدی امپایر استیت نیویورک | Empire State',
      category: 'growth',
      explanationFa:
        'شاخص فعالیت تولیدی ایالت نیویورک؛ اولین گزارش کارخانه‌ای ماه که دید اولیه از اقتصاد آمریکا می‌دهد.',
      explanationEn:
        'First monthly regional US manufacturing gauge.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('housing starts')) {
    return {
      canonicalKey: 'housing_starts',
      displayTitle: 'Housing Starts',
      titleFa: 'شروع ساخت‌وساز مسکن آمریکا | Housing Starts',
      category: 'growth',
      explanationFa:
        'تعداد پروژه‌های جدید مسکن در آمریکا؛ بازتاب اثر نرخ بهره بالا بر بخش مسکن و اقتصاد کلان.',
      explanationEn:
        'US residential construction starts, reflecting rate sensitivity in housing.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('building permits')) {
    return {
      canonicalKey: 'building_permits',
      displayTitle: 'Building Permits',
      titleFa: 'مجوزهای ساخت‌وساز آمریکا | Building Permits',
      category: 'growth',
      explanationFa:
        'شاخص پیشرو در بخش مسکن و سرمایه‌گذاری ساختمانی آمریکا.',
      explanationEn:
        'Forward-looking indicator of US residential construction activity.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('industrial production')) {
    return {
      canonicalKey: 'industrial_production_mom',
      displayTitle: 'Industrial Production m/m',
      titleFa: 'تولید صنعتی ماهانه آمریکا | Industrial Production m/m',
      category: 'growth',
      explanationFa:
        'میزان تغییر تولید کارخانه‌ها، معادن و خدمات پایه آمریکا نسبت به ماه قبل.',
      explanationEn:
        'Monthly change in total inflation-adjusted US industrial output.',
      directionality: 'neutral',
    };
  }
  if (titleLower.includes('durable goods')) {
    return {
      canonicalKey: cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      displayTitle: cleanTitle,
      titleFa: `سفارشات کالاهای بادوام | ${cleanTitle}`,
      category: 'growth',
      explanationFa:
        'حجم سفارش کارخانه‌ای کالاهای بادوام آمریکا؛ شاخصی مهم برای سرمایه‌گذاری شرکت‌ها.',
      explanationEn:
        'Measures new US orders for long-lasting manufactured goods.',
      directionality: 'neutral',
    };
  }

  return null;
}

function parseNumericMetric(valStr: string): number | null {
  if (!valStr) return null;
  const cleaned = valStr.replace(/[,$%\s]/g, '').replace(/[KMBT]$/i, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function computeCryptoSignal(
  actualStr: string,
  forecastStr: string,
  directionality?: NormalizedCalendarMeta['directionality'],
): EconomicCalendarEvent['cryptoSignal'] {
  if (!actualStr || !forecastStr || !directionality || directionality === 'neutral') {
    return undefined;
  }
  const actual = parseNumericMetric(actualStr);
  const forecast = parseNumericMetric(forecastStr);
  if (actual === null || forecast === null) return undefined;
  const diff = actual - forecast;
  if (Math.abs(diff) < 1e-6) return 'neutral';
  if (directionality === 'lower_is_bullish') {
    return diff < 0 ? 'bullish' : 'bearish';
  }
  return diff > 0 ? 'bullish' : 'bearish';
}

function formatTvValue(
  val: number | null | undefined,
  unit?: string | null,
  scale?: string | null,
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '';
  const unitClean = (unit ?? '').trim();
  const scaleClean = (scale ?? '').trim();
  const numStr = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
  if (unitClean === '$') {
    return val < 0
      ? `-$${Math.abs(val)}${scaleClean}`
      : `$${numStr}${scaleClean}`;
  }
  return `${numStr}${scaleClean}${unitClean}`;
}

interface TradingViewEventItem {
  id?: string;
  title?: string;
  country?: string;
  indicator?: string;
  date?: string;
  importance?: number;
  actual?: number | null;
  forecast?: number | null;
  previous?: number | null;
  unit?: string | null;
  scale?: string | null;
}

async function fetchTradingViewUsCalendar(): Promise<{
  events: Array<{
    meta: NormalizedCalendarMeta;
    timestampMs: number;
    dateIso: string;
    impact: MacroImpactLevel;
    actual: string;
    forecast: string;
    previous: string;
    source: string;
  }>;
  ok: boolean;
}> {
  const now = Date.now();
  const fromIso = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();
  const toIso = new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString();
  const url = `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&countries=US`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Origin: 'https://www.tradingview.com',
        Referer: 'https://www.tradingview.com/',
      },
    });
    if (!res.ok) return { events: [], ok: false };
    const json = (await res.json()) as { status?: string; result?: TradingViewEventItem[] };
    const rows = Array.isArray(json?.result) ? json.result : [];
    const mapped: Array<{
      meta: NormalizedCalendarMeta;
      timestampMs: number;
      dateIso: string;
      impact: MacroImpactLevel;
      actual: string;
      forecast: string;
      previous: string;
      source: string;
    }> = [];

    for (const item of rows) {
      const country = (item.country ?? 'US').toUpperCase();
      if (country !== 'US' && country !== 'USD') continue;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const dateIso = typeof item.date === 'string' ? item.date.trim() : '';
      if (!title || !dateIso) continue;
      const timestampMs = Date.parse(dateIso);
      if (!Number.isFinite(timestampMs)) continue;

      const meta = normalizeCalendarEventMeta(title, item.indicator ?? '');
      if (!meta) continue;

      const rawImp = Number(item.importance);
      const impact: MacroImpactLevel =
        meta.impactOverride ??
        (rawImp >= 1 ? 'High' : rawImp === 0 ? 'Medium' : 'Low');

      if (impact === 'Low' || impact === 'Holiday') continue;

      mapped.push({
        meta,
        timestampMs,
        dateIso,
        impact,
        actual: formatTvValue(item.actual, item.unit, item.scale),
        forecast: formatTvValue(item.forecast, item.unit, item.scale),
        previous: formatTvValue(item.previous, item.unit, item.scale),
        source: 'TradingView',
      });
    }

    return { events: mapped, ok: true };
  } catch {
    return { events: [], ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

interface RawFfItem {
  title?: string;
  country?: string;
  date?: string;
  impact?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
}

async function fetchFfXmlEvents(): Promise<{ items: RawFfItem[]; ok: boolean }> {
  if (Date.now() < ffCooldownUntilMs) return { items: [], ok: false };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.xml', {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (res.status === 429) {
      const retryHdr = Number(res.headers.get('retry-after'));
      const retrySec = Number.isFinite(retryHdr) && retryHdr > 0 ? Math.min(retryHdr + 10, 600) : 180;
      ffCooldownUntilMs = Date.now() + retrySec * 1000;
      return { items: [], ok: false };
    }
    if (!res.ok) return { items: [], ok: false };
    const xml = await res.text();
    const blocks = xml.match(/<event\b[\s\S]*?<\/event>/gi) ?? [];
    const items: RawFfItem[] = [];
    for (const block of blocks) {
      const title = extractXmlTag(block, 'title');
      const country = extractXmlTag(block, 'country').toUpperCase();
      const dateStr = extractXmlTag(block, 'date'); // e.g. 12-10-2026
      const timeStr = extractXmlTag(block, 'time'); // e.g. 8:30am (US/Eastern or UTC? FF XML is EST/EDT unless checked, wait: parse safely)
      const impact = extractXmlTag(block, 'impact');
      const forecast = extractXmlTag(block, 'forecast');
      const previous = extractXmlTag(block, 'previous');
      const actual = extractXmlTag(block, 'actual');
      if (country !== 'USD' || !title || !dateStr) continue;
      // FF XML date is MM-DD-YYYY and time is ET like "8:30am" or "2:00pm"
      const mDate = dateStr.match(/^(\d{2})-(\d{2})-(\d{4})$/);
      const mTime = timeStr.match(/^(\d{1,2}):(\d{2})(am|pm)$/i);
      if (!mDate || !mTime) continue;
      const [, mm, dd, yyyy] = mDate;
      let hh = Number(mTime[1]);
      const min = Number(mTime[2]);
      const ap = mTime[3].toLowerCase();
      if (ap === 'pm' && hh !== 12) hh += 12;
      if (ap === 'am' && hh === 12) hh = 0;
      // December is standard EST (-05:00); general US ET offset helper:
      const monthNum = Number(mm);
      const offset = monthNum >= 3 && monthNum <= 10 ? '-04:00' : '-05:00';
      const iso = `${yyyy}-${mm}-${dd}T${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}:00${offset}`;
      items.push({ title, country, date: iso, impact, actual, forecast, previous });
    }
    return { items, ok: items.length > 0 };
  } catch {
    return { items: [], ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFfJsonFallback(): Promise<{ items: RawFfItem[]; ok: boolean }> {
  if (Date.now() < ffCooldownUntilMs) return { items: [], ok: false };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (res.status === 429) {
      const retryHdr = Number(res.headers.get('retry-after'));
      const retrySec = Number.isFinite(retryHdr) && retryHdr > 0 ? Math.min(retryHdr + 10, 600) : 180;
      ffCooldownUntilMs = Date.now() + retrySec * 1000;
      return { items: [], ok: false };
    }
    if (!res.ok) return { items: [], ok: false };
    const text = await res.text();
    if (!text.trim().startsWith('[')) return { items: [], ok: false };
    const raw = JSON.parse(text) as RawFfItem[];
    return Array.isArray(raw) ? { items: raw, ok: true } : { items: [], ok: false };
  } catch {
    return { items: [], ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchEconomicCalendar(forceFresh = false): Promise<{
  events: EconomicCalendarEvent[];
  ok: boolean;
}> {
  const now = Date.now();
  if (
    !forceFresh &&
    cachedDashboard &&
    cachedDashboard.data.calendarEvents.length > 0 &&
    now - lastCalendarFetchAttemptMs < CACHE_TTL_MS
  ) {
    return { events: cachedDashboard.data.calendarEvents, ok: true };
  }
  if (
    forceFresh &&
    cachedDashboard &&
    cachedDashboard.data.calendarEvents.length > 0 &&
    now - lastCalendarFetchAttemptMs < CALENDAR_FORCE_MIN_INTERVAL_MS
  ) {
    return { events: cachedDashboard.data.calendarEvents, ok: true };
  }

  lastCalendarFetchAttemptMs = now;

  // Fetch TradingView (fast & unblocked, 16-day window) + ForexFactory XML/JSON in parallel
  const [tvRes, ffJsonRes] = await Promise.all([
    fetchTradingViewUsCalendar(),
    fetchFfJsonFallback(),
  ]);

  let ffItems = ffJsonRes.items;
  let ffOk = ffJsonRes.ok;
  if (!ffOk) {
    const ffXmlRes = await fetchFfXmlEvents();
    ffItems = ffXmlRes.items;
    ffOk = ffXmlRes.ok;
  }

  interface MergedEntry {
    meta: NormalizedCalendarMeta;
    timestampMs: number;
    dateIso: string;
    impact: MacroImpactLevel;
    actual: string;
    forecast: string;
    previous: string;
    source: string;
  }

  const mergedMap = new Map<string, MergedEntry>();

  const upsertEntry = (entry: MergedEntry) => {
    // Round timestamp to nearest minute so TV & FF match cleanly
    const minuteBucket = Math.round(entry.timestampMs / 60_000) * 60_000;
    const dedupKey = `${minuteBucket}|${entry.meta.canonicalKey}`;
    const existing = mergedMap.get(dedupKey);
    if (!existing) {
      mergedMap.set(dedupKey, entry);
      return;
    }
    // Prefer whichever has actual, then higher impact, then non-empty forecast/previous
    const impactRank = (i: MacroImpactLevel) => (i === 'High' ? 3 : i === 'Medium' ? 2 : 1);
    mergedMap.set(dedupKey, {
      meta: existing.meta,
      timestampMs: existing.timestampMs,
      dateIso: existing.dateIso,
      impact: impactRank(entry.impact) > impactRank(existing.impact) ? entry.impact : existing.impact,
      actual: existing.actual || entry.actual,
      forecast: existing.forecast || entry.forecast,
      previous: existing.previous || entry.previous,
      source: existing.source.includes(entry.source)
        ? existing.source
        : `${existing.source}+${entry.source}`,
    });
  };

  for (const ev of tvRes.events) {
    upsertEntry(ev);
  }

  for (const item of ffItems) {
    const country = (item.country ?? 'USD').toUpperCase();
    if (country !== 'USD') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const dateIso = typeof item.date === 'string' ? item.date.trim() : '';
    if (!title || !dateIso) continue;
    const timestampMs = Date.parse(dateIso);
    if (!Number.isFinite(timestampMs)) continue;

    const rawImpact = (item.impact ?? '').trim();
    const parsedImpact: MacroImpactLevel =
      rawImpact === 'High' || rawImpact === 'Medium' || rawImpact === 'Low' || rawImpact === 'Holiday'
        ? rawImpact
        : 'Low';
    if (parsedImpact === 'Low' || parsedImpact === 'Holiday') continue;

    const meta = normalizeCalendarEventMeta(title);
    if (!meta) continue;

    const finalImpact = meta.impactOverride ?? parsedImpact;
    upsertEntry({
      meta,
      timestampMs,
      dateIso,
      impact: finalImpact,
      actual: typeof item.actual === 'string' ? item.actual.trim() : '',
      forecast: typeof item.forecast === 'string' ? item.forecast.trim() : '',
      previous: typeof item.previous === 'string' ? item.previous.trim() : '',
      source: 'ForexFactory',
    });
  }

  const events: EconomicCalendarEvent[] = [];
  for (const entry of mergedMap.values()) {
    const id = crypto
      .createHash('sha1')
      .update(`USD|${entry.timestampMs}|${entry.meta.canonicalKey}`)
      .digest('hex')
      .slice(0, 14);
    const signal = computeCryptoSignal(entry.actual, entry.forecast, entry.meta.directionality);
    events.push({
      id,
      title: entry.meta.displayTitle,
      titleFa: entry.meta.titleFa,
      country: 'USD',
      dateIso: entry.dateIso,
      timestampMs: entry.timestampMs,
      impact: entry.impact,
      ...(entry.actual ? { actual: entry.actual } : {}),
      forecast: entry.forecast,
      previous: entry.previous,
      category: entry.meta.category,
      explanationFa: entry.meta.explanationFa,
      explanationEn: entry.meta.explanationEn,
      ...(signal ? { cryptoSignal: signal } : {}),
      source: entry.source,
    });
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs);
  return { events, ok: tvRes.ok || ffOk };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const match = block.match(re);
  return match ? decodeXmlEntities(match[1]) : '';
}

async function refreshMacroDashboard(forceFresh = false): Promise<MacroDashboardResponse> {
  if (!forceFresh && inflightPromise) return inflightPromise;

  const task = (async () => {
    const [fredRes, calRes] = await Promise.all([
      buildFredIndicators(),
      fetchEconomicCalendar(forceFresh),
    ]);

    const nextCalendarEvents =
      calRes.events.length > 0
        ? calRes.events
        : cachedDashboard?.data.calendarEvents ?? [];

    const dashboard: MacroDashboardResponse = {
      updatedAt: new Date().toISOString(),
      indicators:
        fredRes.indicators.length > 0
          ? fredRes.indicators
          : cachedDashboard?.data.indicators ?? [],
      calendarEvents: nextCalendarEvents,
      headlines: [],
      sources: {
        fredOk: fredRes.ok || Boolean(cachedDashboard?.data.indicators.length),
        calendarOk: calRes.ok || nextCalendarEvents.length > 0,
        headlinesOk: false,
      },
    };

    const entry: CacheEntry = { fetchedAtMs: Date.now(), data: dashboard };
    cachedDashboard = entry;
    if (dashboard.calendarEvents.length > 0 || dashboard.indicators.length > 0) {
      persistMacroCacheToDisk(entry);
    }
    return dashboard;
  })();

  inflightPromise = task;
  try {
    return await task;
  } finally {
    if (inflightPromise === task) {
      inflightPromise = null;
    }
  }
}

function hasHotReleaseWindow(events: EconomicCalendarEvent[], nowMs: number): boolean {
  return events.some((ev) => {
    if (ev.actual) return false;
    const diffMs = nowMs - ev.timestampMs;
    return diffMs >= -5 * 60_000 && diffMs <= 20 * 60_000;
  });
}

export async function getMacroNewsDashboard(forceFresh = false): Promise<MacroDashboardResponse> {
  const now = Date.now();
  if (forceFresh) {
    if (
      cachedDashboard &&
      cachedDashboard.data.calendarEvents.length > 0 &&
      now - cachedDashboard.fetchedAtMs < CALENDAR_FORCE_MIN_INTERVAL_MS
    ) {
      return cachedDashboard.data;
    }
    return refreshMacroDashboard(true);
  }

  if (cachedDashboard) {
    const isHot = hasHotReleaseWindow(cachedDashboard.data.calendarEvents, now);
    const effectiveTtl =
      cachedDashboard.data.calendarEvents.length === 0
        ? 30_000
        : isHot
          ? HOT_RELEASE_TTL_MS
          : CACHE_TTL_MS;

    if (now - cachedDashboard.fetchedAtMs < effectiveTtl) {
      return cachedDashboard.data;
    }
    void refreshMacroDashboard(false).catch(() => {});
    return cachedDashboard.data;
  }

  return refreshMacroDashboard(false);
}
