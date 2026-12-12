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

function rowsToSheetMatrix(
  rows: CryptoTradeRow[],
  checklistItems: ChecklistItemConfig[],
  lang: AppLang
): (string | number)[][] {
  const headers = buildHeaders(checklistItems, lang);
  const t = CRYPTO_LABELS[lang];
  const monthList = lang === 'fa' ? PERSIAN_MONTHS : ENGLISH_MONTHS;
  const data: (string | number)[][] = [headers];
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
      row.entryPrice ?? '',
      row.margin ?? '',
      row.leverage ?? '',
      size !== null ? Number(size.toFixed(2)) : '',
      orderTypeText,
      row.timeframe || '',
      row.fee ?? '',
      row.mindset || '',
      ...checklistItems.map((item) =>
        confirmToText(getRowConfirmation(row, item.id), lang)
      ),
      row.stopLoss ?? '',
      row.takeProfit ?? '',
      rr !== null ? Number(rr.toFixed(2)) : '',
      row.exitPrice ?? '',
      partialStats.closedPct > 0 ? Number(partialStats.closedPct.toFixed(1)) : '',
      Number(partialStats.remainingPct.toFixed(1)),
      partialStats.remainingSize !== null
        ? Number(partialStats.remainingSize.toFixed(2))
        : '',
      statusText,
      pnl !== null ? Number(pnl.toFixed(2)) : '',
      row.notes ?? '',
    ]);
  });
  return data;
}

export async function exportCryptoTradesToXlsx(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.xlsx',
  sheetTitle = 'Trade Excel',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en'
): Promise<void> {
  const XLSX = await import('xlsx');
  const safeSheetName =
    sheetTitle.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Trade Excel';
  const headers = buildHeaders(checklistItems, lang);
  const matrix = rowsToSheetMatrix(rows, checklistItems, lang);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  ws['!cols'] = headers.map((h) => ({
    wch: Math.max(10, Math.min(28, h.length + 4)),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  XLSX.writeFile(wb, filename);
}

export function exportCryptoTradesToCsv(
  rows: CryptoTradeRow[],
  filename = 'trade-excel.csv',
  checklistItems: ChecklistItemConfig[] = DEFAULT_CHECKLIST_ITEMS,
  lang: AppLang = 'en'
): void {
  const matrix = rowsToSheetMatrix(rows, checklistItems, lang);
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

  const blob = new Blob([`\uFEFF${csvBody}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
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
