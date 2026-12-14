import {
  ChecklistItemConfig,
  ConfirmationState,
  CryptoOrderType,
  CryptoSide,
  CryptoStatus,
  CryptoTradeRow,
} from '../types/cryptoTrade';
import {
  computeCryptoPartialStats,
  computeCryptoPositionSize,
  computeCryptoRealizedPnl,
  computeCryptoRR,
  getEffectiveCryptoStatus,
} from './cryptoCalcShared';
import { AppLang, CRYPTO_LABELS } from './cryptoI18n';
import {
  DEFAULT_CHECKLIST_ITEMS,
  ENGLISH_MONTHS,
  PERSIAN_MONTHS,
  getChecklistItemLabel,
  getRowConfirmation,
  isBuiltinConfirmKey,
} from './cryptoOptions';

export {
  computeCryptoPartialStats,
  computeCryptoPositionSize,
  computeCryptoRealizedPnl,
  computeCryptoRR,
};

function confirmToText(val: ConfirmationState, lang: AppLang): string {
  if (val === 'uptrend') return lang === 'fa' ? 'صعودی' : 'Uptrend';
  if (val === 'range') return lang === 'fa' ? 'رنج' : 'Range';
  if (val === 'downtrend') return lang === 'fa' ? 'نزولی' : 'Downtrend';
  if (val === 'pass') return '✓';
  if (val === 'fail') return '✕';
  return '';
}

function parseConfirm(val: unknown): ConfirmationState {
  const s = String(val ?? '').trim().toLowerCase();
  if (
    s === 'uptrend' ||
    s === 'up' ||
    s === 'bullish' ||
    s === 'صعودی' ||
    s.includes('uptrend') ||
    s.includes('صعودی')
  ) {
    return 'uptrend';
  }
  if (s === 'range' || s === 'sideways' || s === 'رنج' || s.includes('range') || s.includes('رنج')) {
    return 'range';
  }
  if (
    s === 'downtrend' ||
    s === 'down' ||
    s === 'bearish' ||
    s === 'نزولی' ||
    s.includes('downtrend') ||
    s.includes('نزولی')
  ) {
    return 'downtrend';
  }
  if (['✓', '✔', 'pass', 'yes', 'true', '1', 'ok', 'y'].includes(s)) {
    return 'pass';
  }
  if (['✕', '✖', 'x', 'fail', 'no', 'false', '0', 'n'].includes(s)) {
    return 'fail';
  }
  return '';
}

function parseOptNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[٫,٬]/g, (ch) => (ch === '٫' ? '.' : ''))
    .replace(/[$,x%\s]/gi, '')
    .trim();
  if (!cleaned || cleaned === '—' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

const PERSIAN_MONTH_ALIASES: string[][] = [
  ['ژانویه'],
  ['فوریه'],
  ['مارس'],
  ['آوریل', 'اوریل'],
  ['مه', 'می'],
  ['ژوئن'],
  ['ژوئیه', 'جولای'],
  ['اوت', 'آگوست', 'اگوست'],
  ['سپتامبر'],
  ['اکتبر'],
  ['نوامبر'],
  ['دسامبر'],
];

function parseMonth(val: unknown): number | null {
  const num = parseOptNum(val);
  if (num !== null && num >= 1 && num <= 12) return Math.round(num);
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return null;
  const idx = ENGLISH_MONTHS.findIndex(
    (m) => m.toLowerCase() === s || m.slice(0, 3).toLowerCase() === s
  );
  if (idx >= 0) return idx + 1;
  const faIdx = PERSIAN_MONTH_ALIASES.findIndex((aliases) =>
    aliases.includes(s)
  );
  return faIdx >= 0 ? faIdx + 1 : null;
}

function parseSide(val: unknown): CryptoSide | '' {
  const s = String(val ?? '').trim().toLowerCase();
  if (s.includes('long') || s.includes('buy') || s === 'لانگ') return 'Long';
  if (s.includes('short') || s.includes('sell') || s === 'شورت') return 'Short';
  return '';
}

function parseOrderType(val: unknown): CryptoOrderType | '' {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'limit' || s === 'لیمیت') return 'Limit';
  if (s === 'market' || s === 'مارکت') return 'Market';
  if (s === 'stop buy' || s === 'استاپ بای') return 'Stop Buy';
  if (s === 'stop sell' || s === 'استاپ سل') return 'Stop Sell';
  return '';
}

function parseStatus(val: unknown): CryptoStatus | '' {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'open' || s === 'باز') return 'Open';
  if (s === 'win' || s === 'سود' || s === 'برد') return 'Win';
  if (s === 'loss' || s === 'ضرر' || s === 'باخت') return 'Loss';
  if (s === 'be' || s === 'breakeven' || s === 'سر به سر') return 'BE';
  return '';
}

const PRE_CONFIRM_HEADERS_EN = [
  '#',
  'Day',
  'Month',
  'Year',
  'Hour',
  'Min',
  'Exchange',
  'Coin',
  'Touches',
  'Strategy',
  'Side',
  'Entry',
  'Margin ($)',
  'Lev (x)',
  'Size ($)',
  'Order Type',
  'Timeframe',
  'Fee ($)',
  'Mindset',
] as const;

const PRE_CONFIRM_HEADERS_FA = [
  '#',
  'روز',
  'ماه',
  'سال',
  'ساعت',
  'دقیقه',
  'صرافی',
  'ارز',
  'تاچ',
  'استراتژی',
  'جهت',
  'ورود',
  'مارجین ($)',
  'لوریج',
  'حجم ($)',
  'نوع سفارش',
  'تایم‌فریم',
  'کارمزد ($)',
  'حال روحی',
] as const;

const POST_CONFIRM_HEADERS_EN = [
  'Stop Loss',
  'Take Profit',
  'R:R',
  'Exit Price',
  'Partial (%)',
  'Remain (%)',
  'Remain Size ($)',
  'Status',
  'Net PnL ($)',
  'Notes',
] as const;

const POST_CONFIRM_HEADERS_FA = [
  'حد ضرر',
  'حد سود',
  'R:R',
  'خروج',
  'سیو سود (%)',
  'مانده (%)',
  'حجم مانده ($)',
  'وضعیت',
  'سود خالص ($)',
  'یادداشت',
] as const;

function buildHeaders(
  checklistItems: ChecklistItemConfig[],
  lang: AppLang
): string[] {
  const pre = lang === 'fa' ? PRE_CONFIRM_HEADERS_FA : PRE_CONFIRM_HEADERS_EN;
  const post = lang === 'fa' ? POST_CONFIRM_HEADERS_FA : POST_CONFIRM_HEADERS_EN;
  return [
    ...pre,
    ...checklistItems.map((item) => getChecklistItemLabel(item, lang)),
    ...post,
  ];
}

export interface SheetExportOptions {
  hideAmounts?: boolean;
}

export interface TradeExcelStatsSummary {
  totalTrades: number;
  openCount: number;
  winCount: number;
  lossCount: number;
  beCount: number;
  closedCount: number;
  winRate: number;
  netPnl: number;
  roiPct: number | null;
  recentSymbols: string[];
}

export interface TradeExcelWorkbookArtifact {
  blob: Blob;
  file: File;
  filename: string;
  base64: string;
}

export interface TradeExcelCsvArtifact {
  blob: Blob;
  file: File;
  filename: string;
  text: string;
}

export function downloadBlobSafe(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

export function computeTradeExcelStats(
  rows: CryptoTradeRow[],
  initialBalance = 0
): TradeExcelStatsSummary {
  let openCount = 0;
  let winCount = 0;
  let lossCount = 0;
  let beCount = 0;
  let netPnl = 0;
  const symbolSet = new Set<string>();

  for (const row of rows) {
    const eff = getEffectiveCryptoStatus(row);
    if (eff === 'Win') winCount += 1;
    else if (eff === 'Loss') lossCount += 1;
    else if (eff === 'BE') beCount += 1;
    else openCount += 1;

    netPnl += computeCryptoRealizedPnl(row) ?? 0;
    const coin = row.coin?.trim().toUpperCase();
    if (coin) symbolSet.add(coin);
  }

  const closedCount = winCount + lossCount + beCount;
  const decidedCount = winCount + lossCount;
  const winRate = decidedCount > 0 ? (winCount / decidedCount) * 100 : 0;
  const roiPct = initialBalance > 0 ? (netPnl / initialBalance) * 100 : null;

  return {
    totalTrades: rows.length,
    openCount,
    winCount,
    lossCount,
    beCount,
    closedCount,
    winRate,
    netPnl,
    roiPct,
    recentSymbols: Array.from(symbolSet).slice(-8).reverse(),
  };
}

function rowsToSheetMatrix(
  rows: CryptoTradeRow[],
  checklistItems: ChecklistItemConfig[],
  lang: AppLang,
  options: SheetExportOptions = {}
): (string | number)[][] {
  const hideAmounts = Boolean(options.hideAmounts);
  const headers = buildHeaders(checklistItems, lang);
  const t = CRYPTO_LABELS[lang];
  const monthList = lang === 'fa' ? PERSIAN_MONTHS : ENGLISH_MONTHS;
  const data: (string | number)[][] = [headers];
  const maskIf = (val: string | number | null | undefined): string | number => {
    if (hideAmounts) return val !== null && val !== undefined && val !== '' ? '***' : '';
    return val ?? '';
  };

  rows.forEach((row, idx) => {
    const partialStats = computeCryptoPartialStats(row);
    const size = partialStats.originalSize ?? computeCryptoPositionSize(row);
    const rr = computeCryptoRR(row);
    const pnl = computeCryptoRealizedPnl(row);
    const monthName =
      row.month && row.month >= 1 && row.month <= 12
        ? monthList[row.month - 1]
        : '';

    const sideText =
      lang === 'fa'
        ? row.side === 'Long'
          ? t.sideLong
          : row.side === 'Short'
            ? t.sideShort
            : ''
        : row.side || '';

    const orderTypeText = row.orderType
      ? t.orderTypes[row.orderType] ?? row.orderType
      : '';

    const statusText =
      lang === 'fa'
        ? row.status === 'Win'
          ? t.statusWin
          : row.status === 'Loss'
            ? t.statusLoss
            : row.status === 'BE'
              ? t.statusBEShort
              : row.status === 'Open'
                ? t.statusOpen
                : ''
        : row.status || '';

    data.push([
      idx + 1,
      row.day ?? '',
      monthName,
      row.year ?? '',
      row.hour !== null ? String(row.hour).padStart(2, '0') : '',
      row.minute !== null ? String(row.minute).padStart(2, '0') : '',
      row.exchange || '',
      row.coin || '',
      row.touches ?? '',
      row.strategy || '',
      sideText,
      maskIf(row.entryPrice),
      maskIf(row.margin),
      row.leverage ?? '',
      maskIf(size !== null ? Number(size.toFixed(2)) : ''),
      orderTypeText,
      row.timeframe || '',
      maskIf(row.fee),
      row.mindset || '',
      ...checklistItems.map((item) =>
        confirmToText(getRowConfirmation(row, item.id), lang)
      ),
      maskIf(row.stopLoss),
      maskIf(row.takeProfit),
      rr !== null ? Number(rr.toFixed(2)) : '',
      maskIf(row.exitPrice),
      partialStats.closedPct > 0 ? Number(partialStats.closedPct.toFixed(1)) : '',
      Number(partialStats.remainingPct.toFixed(1)),
      maskIf(
        partialStats.remainingSize !== null
          ? Number(partialStats.remainingSize.toFixed(2))
          : ''
      ),
      statusText,
      maskIf(pnl !== null ? Number(pnl.toFixed(2)) : ''),
      row.notes ?? '',
    ]);
  });
  return data;
}

export async function buildCryptoTradesXlsxArtifact(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.xlsx',
  sheetTitle = 'Trade Excel',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en',
  options: SheetExportOptions = {}
): Promise<TradeExcelWorkbookArtifact> {
  const XLSX = await import('xlsx');
  const safeSheetName =
    sheetTitle.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Trade Excel';
  const headers = buildHeaders(checklistItems, lang);
  const matrix = rowsToSheetMatrix(rows, checklistItems, lang, options);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  ws['!cols'] = headers.map((h) => ({
    wch: Math.max(10, Math.min(28, h.length + 4)),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const bytes = new Uint8Array(outArray);
  const mime =
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([bytes], { type: mime });
  const file = new File([blob], filename, { type: mime });
  const base64 = uint8ArrayToBase64(bytes);
  return { blob, file, filename, base64 };
}

export function buildCryptoTradesCsvArtifact(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.csv',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en',
  options: SheetExportOptions = {}
): TradeExcelCsvArtifact {
  const matrix = rowsToSheetMatrix(rows, checklistItems, lang, options);
  const csvBody = matrix
    .map((line) =>
      line
        .map((cell) => {
          const s = String(cell ?? '');
          if (/[",\n\r]/.test(s)) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(',')
    )
    .join('\r\n');

  const text = `\uFEFF${csvBody}`;
  const blob = new Blob([text], {
    type: 'text/csv;charset=utf-8;',
  });
  const file = new File([blob], filename, { type: 'text/csv;charset=utf-8;' });
  return { blob, file, filename, text };
}

export function buildTradeExcelShareText(params: {
  rows: CryptoTradeRow[];
  modeLabel: string;
  initialBalance: number;
  lang: AppLang;
  hideAmounts?: boolean;
}): string {
  const { rows, modeLabel, initialBalance, lang, hideAmounts = false } = params;
  const isFa = lang === 'fa';
  const stats = computeTradeExcelStats(rows, initialBalance);
  const signedPnl = `${stats.netPnl >= 0 ? '+' : '-'}$${Math.abs(stats.netPnl).toFixed(2)}`;
  const roiStr =
    stats.roiPct !== null
      ? `${stats.roiPct >= 0 ? '+' : ''}${stats.roiPct.toFixed(1)}%`
      : '';

  const lines: string[] = [];
  if (isFa) {
    lines.push(`📊 گزارش اکسل ترید — ${modeLabel}`);
    lines.push(
      `• تعداد کل: ${stats.totalTrades}  |  باز: ${stats.openCount}  |  سود: ${stats.winCount}  |  ضرر: ${stats.lossCount}${stats.beCount > 0 ? `  |  سر به سر: ${stats.beCount}` : ''}`
    );
    lines.push(`• وین‌ریت: ${stats.winRate.toFixed(1)}%`);
    if (!hideAmounts) {
      lines.push(
        `• سود / ضرر خالص: ${signedPnl}${roiStr ? ` (${roiStr})` : ''}`
      );
    }
  } else {
    lines.push(`📊 Trade Excel Report — ${modeLabel}`);
    lines.push(
      `• Trades: ${stats.totalTrades}  |  Open: ${stats.openCount}  |  Win: ${stats.winCount}  |  Loss: ${stats.lossCount}${stats.beCount > 0 ? `  |  BE: ${stats.beCount}` : ''}`
    );
    lines.push(`• Win Rate: ${stats.winRate.toFixed(1)}%`);
    if (!hideAmounts) {
      lines.push(`• Net PnL: ${signedPnl}${roiStr ? ` (${roiStr})` : ''}`);
    }
  }

  const recent = rows.slice(-10).reverse();
  if (recent.length > 0) {
    lines.push('');
    lines.push(isFa ? 'آخرین پوزیشن‌ها:' : 'Recent Positions:');
    for (const r of recent) {
      const rr = computeCryptoRR(r);
      const pnl = computeCryptoRealizedPnl(r);
      const sideBadge = r.side === 'Long' ? '🟢 Long' : r.side === 'Short' ? '🔴 Short' : '';
      const coin = r.coin || 'CRYPTO';
      const lev = r.leverage ? ` ${r.leverage}x` : '';
      const rrText = rr !== null ? ` · R:R 1:${rr.toFixed(2)}` : '';
      const status =
        r.status === 'Win'
          ? isFa
            ? 'سود'
            : 'Win'
          : r.status === 'Loss'
            ? isFa
              ? 'ضرر'
              : 'Loss'
            : r.status === 'BE'
              ? isFa
                ? 'BE'
                : 'BE'
              : isFa
                ? 'باز'
                : 'Open';
      const pnlText =
        !hideAmounts && pnl !== null
          ? ` (${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)})`
          : '';
      lines.push(`• ${coin} ${sideBadge}${lev} · ${status}${rrText}${pnlText}`);
    }
  }

  return lines.join('\n');
}

export async function exportCryptoTradesToXlsx(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.xlsx',
  sheetTitle = 'Trade Excel',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en',
  options: SheetExportOptions = {}
): Promise<void> {
  const artifact = await buildCryptoTradesXlsxArtifact(
    rows,
    filename,
    sheetTitle,
    checklistItems,
    lang,
    options
  );
  downloadBlobSafe(artifact.blob, artifact.filename);
}

export function exportCryptoTradesToCsv(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.csv',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en',
  options: SheetExportOptions = {}
): void {
  const artifact = buildCryptoTradesCsvArtifact(
    rows,
    filename,
    checklistItems,
    lang,
    options
  );
  downloadBlobSafe(artifact.blob, artifact.filename);
}

export async function importCryptoTradesFromFile(
  file: File,
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS
): Promise<CryptoTradeRow[]> {
  const [XLSX, buffer] = await Promise.all([
    import('xlsx'),
    file.arrayBuffer(),
  ]);
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: '',
  });

  const getField = (obj: Record<string, unknown>, aliases: string[]): unknown => {
    const keys = Object.keys(obj);
    for (const alias of aliases) {
      const target = alias.toLowerCase();
      const found = keys.find((k) => k.trim().toLowerCase() === target);
      if (found !== undefined) return obj[found];
    }
    return '';
  };

  const imported: CryptoTradeRow[] = [];

  rawObjects.forEach((rec, idx) => {
    const coin = String(
      getField(rec, ['coin', 'symbol', 'pair', 'ارز'])
    )
      .trim()
      .toUpperCase();
    const entryPrice = parseOptNum(
      getField(rec, ['entry', 'entry price', 'ورود', 'قیمت ورود'])
    );
    const margin = parseOptNum(getField(rec, ['margin ($)', 'margin', 'مارجین ($)', 'مارجین']));

    if (!coin && entryPrice === null && margin === null) {
      return;
    }

    const partialPct = parseOptNum(
      getField(rec, ['partial (%)', 'partial', 'سیو سود (%)'])
    );
    const rawPnl = parseOptNum(
      getField(rec, ['net pnl ($)', 'pnl', 'net pnl', 'سود خالص ($)', 'سود/ضرر خالص ($)'])
    );
    const exitPrice = parseOptNum(
      getField(rec, ['exit price', 'exit', 'خروج', 'قیمت خروج'])
    );

    const total2 = parseConfirm(getField(rec, ['total2']));
    const btcD = parseConfirm(getField(rec, ['btc.d', 'btcd']));
    const usdtD = parseConfirm(getField(rec, ['usdt.d', 'usdtd']));
    const marketTrend = parseConfirm(getField(rec, ['trend', 'market trend', 'روند', 'روند بازار']));
    const sma = parseConfirm(getField(rec, ['sma']));
    const session = parseConfirm(getField(rec, ['session', 'سشن']));
    const btcPair = parseConfirm(getField(rec, ['btc pair', 'btcpair', 'جفت btc']));
    const rsi = parseConfirm(getField(rec, ['rsi']));
    const volume = parseConfirm(getField(rec, ['volume', 'حجم']));
    const candleShape = parseConfirm(getField(rec, ['candle', 'candle shape', 'کندل']));

    const confirmations: Record<string, ConfirmationState> = {
      total2,
      btcD,
      usdtD,
      marketTrend,
      sma,
      session,
      btcPair,
      rsi,
      volume,
      candleShape,
    };

    for (const item of checklistItems) {
      if (isBuiltinConfirmKey(item.id)) continue;
      const val = parseConfirm(
        getField(rec, [item.labelFa, item.labelEn, `وضعیت ${item.labelFa}`])
      );
      if (val) confirmations[item.id] = val;
    }

    const row: CryptoTradeRow = {
      id: `cr-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      day: parseOptNum(getField(rec, ['day', 'روز'])),
      month: parseMonth(getField(rec, ['month', 'ماه'])),
      year: parseOptNum(getField(rec, ['year', 'سال'])),
      hour: parseOptNum(getField(rec, ['hour', 'ساعت'])),
      minute: parseOptNum(getField(rec, ['min', 'minute', 'دقیقه'])),
      exchange: String(getField(rec, ['exchange', 'صرافی'])).trim(),
      coin,
      touches: parseOptNum(getField(rec, ['touches', 'تعداد تاچ', 'تاچ'])),
      strategy: String(getField(rec, ['strategy', 'استراتژی'])).trim(),
      side: parseSide(getField(rec, ['side', 'جهت'])),
      entryPrice,
      margin,
      leverage: parseOptNum(getField(rec, ['lev (x)', 'leverage', 'لوریج'])),
      orderType: parseOrderType(
        getField(rec, ['order type', 'ordertype', 'نوع سفارش'])
      ),
      timeframe: String(getField(rec, ['timeframe', 'تایم‌فریم'])).trim(),
      fee: parseOptNum(getField(rec, ['fee ($)', 'fee', 'کارمزد ($)', 'کارمزد'])),
      mindset: String(getField(rec, ['mindset', 'حال روحی'])).trim(),
      total2,
      btcD,
      usdtD,
      marketTrend,
      sma,
      session,
      btcPair,
      rsi,
      volume,
      candleShape,
      confirmations,
      stopLoss: parseOptNum(getField(rec, ['stop loss', 'sl', 'حد ضرر'])),
      takeProfit: parseOptNum(getField(rec, ['take profit', 'tp', 'حد سود'])),
      exitPrice,
      status: parseStatus(getField(rec, ['status', 'وضعیت'])),
      partialCloses:
        partialPct !== null && partialPct > 0 && partialPct <= 100
          ? [
              {
                id: `pc-imp-${Date.now()}-${idx}`,
                percent: partialPct,
                price: exitPrice,
              },
            ]
          : [],
      manualPnl: exitPrice === null && rawPnl !== null ? rawPnl : null,
      images: [],
      notes: String(getField(rec, ['notes', 'توضیحات', 'یادداشت'])).trim(),
    };

    imported.push(row);
  });

  return imported;
}
