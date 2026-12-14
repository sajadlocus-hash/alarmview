import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  ImagePlus,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  CRYPTO_COINS,
  CRYPTO_EXCHANGES,
  CRYPTO_MINDSETS,
  CRYPTO_STRATEGIES,
  CRYPTO_TIMEFRAMES,
  DEFAULT_CHECKLIST_ITEMS,
  ENGLISH_MONTHS,
  PERSIAN_MONTHS,
  getChecklistCardTitle,
} from '../utils/cryptoOptions';
import {
  ChecklistItemConfig,
  ConfirmationState,
  CryptoOrderType,
  CryptoPartialClose,
  CryptoSide,
  CryptoStatus,
  CryptoTradeImage,
  CryptoTradeRow,
} from '../types/cryptoTrade';
import {
  computeCryptoPartialStats,
  computeCryptoPositionSize,
  computeCryptoRealizedPnl,
  computeCryptoRR,
} from '../utils/cryptoCalcShared';
import { compressImageFile } from '../utils/cryptoImageStorage';
import { formatSignedUsd, formatUsd } from '../utils/tradeCalculations';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';

interface NewCryptoPositionModalProps {
  isOpen: boolean;
  positionNumber: number;
  editingRow?: CryptoTradeRow | null;
  checklistItems: ChecklistItemConfig[];
  onUpdateChecklistItems: (items: ChecklistItemConfig[]) => void;
  lang: AppLang;
  onClose: () => void;
  onSave: (row: CryptoTradeRow, addAnother: boolean) => void;
}

type TrendState = 'uptrend' | 'range' | 'downtrend';

interface PartialCloseDraft {
  id: string;
  percent: string;
  price: string;
  fee: string;
  note: string;
}

interface FormState {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  exchange: string;
  coin: string;
  touches: string;
  strategy: string;
  side: CryptoSide | '';
  entryPrice: string;
  margin: string;
  leverage: string;
  orderType: CryptoOrderType | '';
  timeframe: string;
  fee: string;
  mindset: string;
  confirmations: Record<string, ConfirmationState>;
  stopLoss: string;
  takeProfit: string;
  exitPrice: string;
  status: CryptoStatus | '';
  partialCloses: PartialCloseDraft[];
  images: CryptoTradeImage[];
  notes: string;
}

const EMPTY_FORM: FormState = {
  day: '',
  month: '',
  year: '',
  hour: '',
  minute: '',
  exchange: '',
  coin: '',
  touches: '',
  strategy: '',
  side: '',
  entryPrice: '',
  margin: '',
  leverage: '',
  orderType: '',
  timeframe: '',
  fee: '',
  mindset: '',
  confirmations: {},
  stopLoss: '',
  takeProfit: '',
  exitPrice: '',
  status: '',
  partialCloses: [],
  images: [],
  notes: '',
};

function rowToForm(row: CryptoTradeRow): FormState {
  const mergedConfirmations: Record<string, ConfirmationState> = {
    total2: row.total2,
    btcD: row.btcD,
    usdtD: row.usdtD,
    marketTrend: row.marketTrend,
    sma: row.sma,
    session: row.session,
    btcPair: row.btcPair,
    rsi: row.rsi,
    volume: row.volume,
    candleShape: row.candleShape,
    ...(row.confirmations ?? {}),
  };
  return {
    day: row.day !== null ? String(row.day) : '',
    month: row.month !== null ? String(row.month) : '',
    year: row.year !== null ? String(row.year) : '',
    hour: row.hour !== null ? String(row.hour) : '',
    minute: row.minute !== null ? String(row.minute) : '',
    exchange: row.exchange,
    coin: row.coin,
    touches: row.touches !== null ? String(row.touches) : '',
    strategy: row.strategy ?? '',
    side: row.side,
    entryPrice: row.entryPrice !== null ? String(row.entryPrice) : '',
    margin: row.margin !== null ? String(row.margin) : '',
    leverage: row.leverage !== null ? String(row.leverage) : '',
    orderType: row.orderType,
    timeframe: row.timeframe,
    fee: row.fee !== null ? String(row.fee) : '',
    mindset: row.mindset,
    confirmations: mergedConfirmations,
    stopLoss: row.stopLoss !== null ? String(row.stopLoss) : '',
    takeProfit: row.takeProfit !== null ? String(row.takeProfit) : '',
    exitPrice: row.exitPrice !== null ? String(row.exitPrice) : '',
    status: row.status,
    partialCloses: (row.partialCloses ?? []).map((p) => ({
      id: p.id,
      percent: String(p.percent),
      price: p.price !== null ? String(p.price) : '',
      fee: p.fee !== null && p.fee !== undefined ? String(p.fee) : '',
      note: p.note ?? '',
    })),
    images: row.images ? [...row.images] : [],
    notes: row.notes ?? '',
  };
}

function toOptNum(val: string): number | null {
  const cleaned = val
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,٬]/g, (ch) => (ch === '٫' ? '.' : ''))
    .replace(/[$,x%\s]/gi, '')
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function arePartialClosesEqual(
  a: CryptoPartialClose[],
  b: CryptoPartialClose[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.percent !== y.percent ||
      x.price !== y.price ||
      x.fee !== y.fee ||
      x.note !== y.note
    ) {
      return false;
    }
  }
  return true;
}

const ModalDatalists = React.memo(function ModalDatalists({
  mindsetPresets,
}: {
  mindsetPresets: readonly string[];
}) {
  const uniqueMindsets = useMemo(
    () => Array.from(new Set([...mindsetPresets, ...CRYPTO_MINDSETS])),
    [mindsetPresets],
  );
  return (
    <>
      <datalist id="modal-exchanges">
        {CRYPTO_EXCHANGES.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <datalist id="modal-coins">
        {CRYPTO_COINS.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <datalist id="modal-strategies">
        {CRYPTO_STRATEGIES.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="modal-mindsets">
        {uniqueMindsets.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </>
  );
});

export function NewCryptoPositionModal({
  isOpen,
  positionNumber,
  editingRow,
  checklistItems,
  onUpdateChecklistItems,
  lang,
  onClose,
  onSave,
}: NewCryptoPositionModalProps) {
  const t = CRYPTO_LABELS[lang];
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [newChecklistName, setNewChecklistName] = useState('');
  const [isDraggingImg, setIsDraggingImg] = useState(false);
  const [isProcessingImg, setIsProcessingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setForm(editingRow ? rowToForm(editingRow) : EMPTY_FORM);
      setNewChecklistName('');
      setImgError(null);
      setFormError(null);
    }
  }, [isOpen, editingRow]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const parsedPartials: CryptoPartialClose[] = useMemo(() => {
    const out: CryptoPartialClose[] = [];
    for (const draft of form.partialCloses) {
      const pct = toOptNum(draft.percent);
      if (pct === null || pct <= 0) continue;
      out.push({
        id: draft.id,
        percent: pct,
        price: toOptNum(draft.price),
        fee: toOptNum(draft.fee),
        note: draft.note.trim() || undefined,
      });
    }
    return out;
  }, [form.partialCloses]);

  const previewRow: CryptoTradeRow = useMemo(
    () => ({
      id: editingRow?.id ?? 'preview',
      day: toOptNum(form.day),
      month: toOptNum(form.month),
      year: toOptNum(form.year),
      hour: toOptNum(form.hour),
      minute: toOptNum(form.minute),
      exchange: form.exchange.trim(),
      coin: form.coin.trim().toUpperCase(),
      touches: toOptNum(form.touches),
      strategy: form.strategy.trim(),
      side: form.side,
      entryPrice: toOptNum(form.entryPrice),
      margin: toOptNum(form.margin),
      leverage: toOptNum(form.leverage),
      orderType: form.orderType,
      timeframe: form.timeframe.trim(),
      fee: toOptNum(form.fee),
      mindset: form.mindset.trim(),
      total2: form.confirmations.total2 ?? '',
      btcD: form.confirmations.btcD ?? '',
      usdtD: form.confirmations.usdtD ?? '',
      marketTrend: form.confirmations.marketTrend ?? '',
      sma: form.confirmations.sma ?? '',
      session: form.confirmations.session ?? '',
      btcPair: form.confirmations.btcPair ?? '',
      rsi: form.confirmations.rsi ?? '',
      volume: form.confirmations.volume ?? '',
      candleShape: form.confirmations.candleShape ?? '',
      confirmations: { ...form.confirmations },
      stopLoss: toOptNum(form.stopLoss),
      takeProfit: toOptNum(form.takeProfit),
      exitPrice: toOptNum(form.exitPrice),
      status: form.status,
      partialCloses: parsedPartials,
      manualPnl: (() => {
        if (!editingRow || editingRow.manualPnl === null) return null;
        const inputsUnchanged =
          editingRow.side === form.side &&
          editingRow.entryPrice === toOptNum(form.entryPrice) &&
          editingRow.exitPrice === toOptNum(form.exitPrice) &&
          editingRow.margin === toOptNum(form.margin) &&
          editingRow.leverage === toOptNum(form.leverage) &&
          editingRow.fee === toOptNum(form.fee) &&
          arePartialClosesEqual(editingRow.partialCloses ?? [], parsedPartials);
        return inputsUnchanged ? editingRow.manualPnl : null;
      })(),
      images: form.images,
      notes: form.notes.trim(),
    }),
    [form, editingRow, parsedPartials]
  );

  const previewSize = useMemo(
    () => computeCryptoPositionSize(previewRow),
    [previewRow]
  );
  const previewPartialStats = useMemo(
    () => computeCryptoPartialStats(previewRow),
    [previewRow]
  );
  const previewRR = useMemo(() => computeCryptoRR(previewRow), [previewRow]);
  const previewPnl = useMemo(
    () => (previewRow.side ? computeCryptoRealizedPnl(previewRow) : null),
    [previewRow]
  );

  const confirmCounts = useMemo(() => {
    let uptrend = 0;
    let range = 0;
    let downtrend = 0;
    for (const item of checklistItems) {
      const val = form.confirmations[item.id] ?? '';
      if (val === 'uptrend') uptrend += 1;
      else if (val === 'range') range += 1;
      else if (val === 'downtrend') downtrend += 1;
    }
    return { uptrend, range, downtrend };
  }, [checklistItems, form.confirmations]);

  const isDefaultChecklist = useMemo(() => {
    if (checklistItems.length !== DEFAULT_CHECKLIST_ITEMS.length) return false;
    return checklistItems.every(
      (item, idx) => item.id === DEFAULT_CHECKLIST_ITEMS[idx].id
    );
  }, [checklistItems]);

  if (!isOpen) return null;

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setFormError(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleConfirm = (itemId: string, target: TrendState) => {
    setForm((prev) => {
      const current = prev.confirmations[itemId] ?? '';
      return {
        ...prev,
        confirmations: {
          ...prev.confirmations,
          [itemId]: current === target ? '' : target,
        },
      };
    });
  };

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistName.trim();
    if (!trimmed) return;
    const duplicate = checklistItems.some(
      (item) =>
        item.labelFa.trim().toLowerCase() === trimmed.toLowerCase() ||
        item.labelEn.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setNewChecklistName('');
      return;
    }
    const newItem: ChecklistItemConfig = {
      id: `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      labelFa: trimmed,
      labelEn: trimmed,
    };
    onUpdateChecklistItems([...checklistItems, newItem]);
    setNewChecklistName('');
  };

  const handleRemoveChecklistItem = (itemId: string) => {
    onUpdateChecklistItems(checklistItems.filter((item) => item.id !== itemId));
  };

  const handleResetChecklistDefaults = () => {
    onUpdateChecklistItems(DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item })));
  };

  const handleFillNow = () => {
    const now = new Date();
    setForm((prev) => ({
      ...prev,
      day: String(now.getDate()),
      month: String(now.getMonth() + 1),
      year: String(now.getFullYear()),
      hour: String(now.getHours()).padStart(2, '0'),
      minute: String(now.getMinutes()).padStart(2, '0'),
    }));
  };

  const handleSubmit = (addAnother: boolean) => {
    if (!previewRow.coin) {
      setFormError(
        lang === 'fa'
          ? 'لطفاً نام ارز (Coin) را وارد کنید.'
          : 'Please enter a coin / trading pair.'
      );
      return;
    }
    if (!previewRow.side) {
      setFormError(
        lang === 'fa'
          ? 'لطفاً جهت معامله (Long یا Short) را انتخاب کنید.'
          : 'Please select a trade side (Long or Short).'
      );
      return;
    }
    const nonNegativeChecks: { val: number | null; fa: string; en: string }[] = [
      { val: previewRow.entryPrice, fa: 'قیمت ورود', en: 'Entry Price' },
      { val: previewRow.margin, fa: 'مارجین', en: 'Margin' },
      { val: previewRow.leverage, fa: 'لوریج', en: 'Leverage' },
      { val: previewRow.fee, fa: 'کارمزد', en: 'Fee' },
      { val: previewRow.stopLoss, fa: 'حد ضرر', en: 'Stop Loss' },
      { val: previewRow.takeProfit, fa: 'حد سود', en: 'Take Profit' },
      { val: previewRow.exitPrice, fa: 'قیمت خروج', en: 'Exit Price' },
      { val: previewRow.touches, fa: 'تعداد تاچ', en: 'Touches' },
    ];
    const neg = nonNegativeChecks.find((c) => c.val !== null && c.val < 0);
    if (neg) {
      setFormError(
        lang === 'fa'
          ? `مقدار «${neg.fa}» نمی‌تواند منفی باشد.`
          : `${neg.en} cannot be negative.`
      );
      return;
    }
    if (previewRow.entryPrice !== null && previewRow.entryPrice <= 0) {
      setFormError(
        lang === 'fa'
          ? 'قیمت ورود باید بزرگ‌تر از صفر باشد.'
          : 'Entry Price must be greater than zero.'
      );
      return;
    }
    if (previewRow.leverage !== null && previewRow.leverage <= 0) {
      setFormError(
        lang === 'fa'
          ? 'لوریج باید بزرگ‌تر از صفر باشد.'
          : 'Leverage must be greater than zero.'
      );
      return;
    }
    if (previewRow.day !== null && (previewRow.day < 1 || previewRow.day > 31)) {
      setFormError(
        lang === 'fa'
          ? 'روز باید بین ۱ تا ۳۱ باشد.'
          : 'Day must be between 1 and 31.'
      );
      return;
    }
    if (previewRow.hour !== null && (previewRow.hour < 0 || previewRow.hour > 23)) {
      setFormError(
        lang === 'fa'
          ? 'ساعت باید بین ۰ تا ۲۳ باشد.'
          : 'Hour must be between 0 and 23.'
      );
      return;
    }
    if (previewRow.minute !== null && (previewRow.minute < 0 || previewRow.minute > 59)) {
      setFormError(
        lang === 'fa'
          ? 'دقیقه باید بین ۰ تا ۵۹ باشد.'
          : 'Minute must be between 0 and 59.'
      );
      return;
    }

    let rawPartialSum = 0;
    for (const draft of form.partialCloses) {
      const pct = toOptNum(draft.percent);
      const price = toOptNum(draft.price);
      const pFee = toOptNum(draft.fee);
      if (pct !== null) {
        if (pct < 0 || pct > 100) {
          setFormError(
            lang === 'fa'
              ? 'درصد سیو سود هر مرحله باید بین ۰ تا ۱۰۰ باشد.'
              : 'Each partial close percentage must be between 0 and 100.'
          );
          return;
        }
        rawPartialSum += pct;
      }
      if (price !== null && price < 0) {
        setFormError(
          lang === 'fa'
            ? 'قیمت سیو سود نمی‌تواند منفی باشد.'
            : 'Partial close price cannot be negative.'
        );
        return;
      }
      if (pFee !== null && pFee < 0) {
        setFormError(
          lang === 'fa'
            ? 'کارمزد سیو سود نمی‌تواند منفی باشد.'
            : 'Partial fee cannot be negative.'
        );
        return;
      }
    }
    if (rawPartialSum > 100.0001) {
      setFormError(
        lang === 'fa'
          ? `مجموع درصدهای سیو سود (${rawPartialSum.toFixed(1)}%) نمی‌تواند بیشتر از ۱۰۰٪ باشد.`
          : `Total partial close (${rawPartialSum.toFixed(1)}%) cannot exceed 100%.`
      );
      return;
    }

    setFormError(null);
    const rowToSave: CryptoTradeRow = {
      ...previewRow,
      id:
        editingRow?.id ??
        `cr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    onSave(rowToSave, addAnother);
    if (addAnother) {
      setForm(EMPTY_FORM);
    }
  };

  const addPartialDraft = (presetPct?: number) => {
    setFormError(null);
    setForm((prev) => {
      const currentSum = prev.partialCloses.reduce((s, d) => {
        const n = toOptNum(d.percent);
        return s + (n && n > 0 ? n : 0);
      }, 0);
      const left = Math.max(0, 100 - currentSum);
      const nextPct =
        presetPct !== undefined
          ? Math.min(presetPct, left)
          : left >= 10
            ? 10
            : left;
      if (nextPct <= 0) return prev;
      return {
        ...prev,
        partialCloses: [
          ...prev.partialCloses,
          {
            id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            percent: String(Number(nextPct.toFixed(2))),
            price: '',
            fee: '',
            note: `TP${prev.partialCloses.length + 1}`,
          },
        ],
      };
    });
  };

  const updatePartialDraft = (
    id: string,
    key: keyof Omit<PartialCloseDraft, 'id'>,
    value: string
  ) => {
    setFormError(null);
    setForm((prev) => ({
      ...prev,
      partialCloses: prev.partialCloses.map((d) =>
        d.id === id ? { ...d, [key]: value } : d
      ),
    }));
  };

  const removePartialDraft = (id: string) => {
    setFormError(null);
    setForm((prev) => ({
      ...prev,
      partialCloses: prev.partialCloses.filter((d) => d.id !== id),
    }));
  };

  const handleImageFiles = async (files: FileList | File[]) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) return;

    setIsProcessingImg(true);
    setImgError(null);
    try {
      const processed = await Promise.all(
        valid.map((file) => compressImageFile(file))
      );
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, ...processed],
      }));
    } catch {
      setImgError(t.uploadError);
    } finally {
      setIsProcessingImg(false);
    }
  };

  const handleModalPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void handleImageFiles(files);
    }
  };

  const removeImage = (imgId: string) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((img) => img.id !== imgId),
    }));
  };

  const inputCls =
    'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0D] border border-slate-300 dark:border-[#2B2B33] rounded-sm text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-2 focus:outline-violet-500';

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-position-title"
      onPaste={handleModalPaste}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 overflow-y-auto p-3 md:pt-8 md:pb-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#2A2A32] shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#24242A] flex items-center justify-between gap-4 bg-slate-50 dark:bg-[#0E0E11]">
          <div className="flex items-center gap-3">
            <h2
              id="modal-position-title"
              className="text-sm font-bold text-slate-900 dark:text-[#F4F4F5]"
            >
              {editingRow
                ? `${t.modalEditTitle} #${positionNumber}`
                : `${t.modalNewTitle} #${positionNumber}`}
            </h2>
            <span className="text-xs text-slate-500 dark:text-zinc-400 hidden sm:inline">
              {t.modalSubtitle}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.dismiss}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-sm cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(false);
          }}
          className="p-5 space-y-5 max-h-[82vh] overflow-y-auto sheet-scroll"
        >
          {/* Section 1: Date & Time */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {t.sec1}
              </h3>
              <button
                type="button"
                onClick={handleFillNow}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                <Clock className="w-3 h-3" aria-hidden="true" />
                <span>{t.stampNow}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldDay}
                </label>
                <input
                  autoFocus
                  dir="ltr"
                  type="number"
                  min={1}
                  max={31}
                  placeholder="1-31"
                  value={form.day}
                  onChange={(e) => update('day', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldMonth}
                </label>
                <select
                  dir={lang === 'fa' ? 'rtl' : 'ltr'}
                  value={form.month}
                  onChange={(e) => update('month', e.target.value)}
                  className={inputCls}
                >
                  <option value="">{t.selectOpt}</option>
                  {(lang === 'fa' ? PERSIAN_MONTHS : ENGLISH_MONTHS).map(
                    (name, idx) => (
                      <option key={name} value={String(idx + 1)}>
                        {name}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldYear}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  placeholder="2026"
                  value={form.year}
                  onChange={(e) => update('year', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldHour}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  max={23}
                  placeholder="00-23"
                  value={form.hour}
                  onChange={(e) => update('hour', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldMinute}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  max={59}
                  placeholder="00-59"
                  value={form.minute}
                  onChange={(e) => update('minute', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
            </div>
          </section>

          <hr className="border-slate-200 dark:border-[#24242A]" />

          {/* Section 2: Execution, Sizing & Fees */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {t.sec2}
              </h3>
              <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono-num">
                {t.sizeLabel}{' '}
                <span dir="ltr" className="inline-block font-semibold text-slate-900 dark:text-zinc-100">
                  {previewSize !== null ? formatUsd(previewSize) : '—'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldExchange}
                </label>
                <input
                  type="text"
                  list="modal-exchanges"
                  placeholder={t.phExchange}
                  value={form.exchange}
                  onChange={(e) => update('exchange', e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldCoin}
                </label>
                <input
                  dir="ltr"
                  type="text"
                  list="modal-coins"
                  placeholder={t.phCoin}
                  value={form.coin}
                  onChange={(e) => update('coin', e.target.value)}
                  className={`${inputCls} uppercase font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldTouches}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  placeholder={t.phTouches}
                  value={form.touches}
                  onChange={(e) => update('touches', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldStrategy}
                </label>
                <input
                  type="text"
                  list="modal-strategies"
                  placeholder={t.phStrategy}
                  value={form.strategy}
                  onChange={(e) => update('strategy', e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldSide}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => update('side', 'Long')}
                    className={`py-1.5 px-2 text-xs font-medium border rounded-sm inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      form.side === 'Long'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-[#2B2B33] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1E1E24]'
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.sideLong}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => update('side', 'Short')}
                    className={`py-1.5 px-2 text-xs font-medium border rounded-sm inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      form.side === 'Short'
                        ? 'border-rose-600 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400'
                        : 'border-slate-300 dark:border-[#2B2B33] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1E1E24]'
                    }`}
                  >
                    <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.sideShort}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldOrderType}
                </label>
                <select
                  value={form.orderType}
                  onChange={(e) =>
                    update('orderType', e.target.value as CryptoOrderType | '')
                  }
                  className={inputCls}
                >
                  <option value="">{t.selectOpt}</option>
                  <option value="Limit">{t.orderTypes.Limit}</option>
                  <option value="Market">{t.orderTypes.Market}</option>
                  <option value="Stop Buy">{t.orderTypes['Stop Buy']}</option>
                  <option value="Stop Sell">{t.orderTypes['Stop Sell']}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldTimeframe}
                </label>
                <select
                  dir="ltr"
                  value={form.timeframe}
                  onChange={(e) => update('timeframe', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                >
                  <option value="">{t.selectOpt}</option>
                  {CRYPTO_TIMEFRAMES.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldEntry}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phEntry}
                  value={form.entryPrice}
                  onChange={(e) => update('entryPrice', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldMargin}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phMargin}
                  value={form.margin}
                  onChange={(e) => update('margin', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldLeverage}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phLeverage}
                  value={form.leverage}
                  onChange={(e) => update('leverage', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldFee}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phFee}
                  value={form.fee}
                  onChange={(e) => update('fee', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldMindset}
                </label>
                <input
                  type="text"
                  list="modal-mindsets"
                  placeholder={t.phMindset}
                  value={form.mindset}
                  onChange={(e) => update('mindset', e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            {/* One-tap quick Mindset preset buttons */}
            <div className="pt-1 space-y-1.5">
              <span className="block text-[11px] text-slate-500 dark:text-zinc-400">
                {t.mindsetQuickLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {t.mindsetPresets.map((preset) => {
                  const isSelected =
                    form.mindset.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        update('mindset', isSelected ? '' : preset)
                      }
                      className={`px-2.5 py-1 text-xs font-medium border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-violet-600 border-violet-500 text-white'
                          : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#2B2B33] text-slate-700 dark:text-zinc-300 hover:border-violet-500/60 hover:text-violet-600 dark:hover:text-violet-300'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <hr className="border-slate-200 dark:border-[#24242A]" />

          {/* Section 3: Entry Confirmations Checklist (3-state trend cards + customizable items) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                {t.sec3}
              </h3>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num">
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>{t.confirmUptrendShort}:</span>
                  <span>{confirmCounts.uptrend}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                  <span>{t.confirmRangeShort}:</span>
                  <span>{confirmCounts.range}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                  <span>{t.confirmDowntrendShort}:</span>
                  <span>{confirmCounts.downtrend}</span>
                </span>

                {!isDefaultChecklist && (
                  <button
                    type="button"
                    onClick={handleResetChecklistDefaults}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300 bg-slate-100 dark:bg-[#181920] border border-slate-200 dark:border-white/[0.08] hover:border-violet-500/50 rounded-full transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>{t.confirmResetDefaults}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Add new custom checklist item */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newChecklistName}
                onChange={(e) => setNewChecklistName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAddChecklistItem();
                  }
                }}
                placeholder={t.confirmAddPlaceholder}
                className={`${inputCls} rounded-xl`}
              />
              <button
                type="button"
                onClick={handleAddChecklistItem}
                disabled={!newChecklistName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-45 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.confirmAddBtn}</span>
              </button>
            </div>

            {checklistItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-slate-50/70 dark:bg-[#0B0B0F] px-4 py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                {t.confirmEmptyChecklist}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {checklistItems.map((item) => {
                  const title = getChecklistCardTitle(item, lang);
                  const val = form.confirmations[item.id] ?? '';
                  const cardTone =
                    val === 'uptrend'
                      ? 'border-emerald-400/70 dark:border-emerald-500/45 bg-emerald-50/50 dark:bg-[#0D1311]'
                      : val === 'range'
                        ? 'border-amber-400/70 dark:border-amber-500/45 bg-amber-50/50 dark:bg-[#14110B]'
                        : val === 'downtrend'
                          ? 'border-rose-400/70 dark:border-rose-500/45 bg-rose-50/50 dark:bg-[#150D10]'
                          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0E12]';

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-3.5 sm:p-4 transition-colors space-y-3 ${cardTone}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                            {title}
                          </span>
                          {(val === 'pass' || val === 'fail') && (
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${
                                val === 'pass'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {val === 'pass' ? t.confirmPass : t.confirmFail}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveChecklistItem(item.id)}
                          aria-label={`${t.confirmDeleteItem}: ${title}`}
                          title={t.confirmDeleteItem}
                          className="w-7 h-7 inline-flex items-center justify-center rounded-full text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => toggleConfirm(item.id, 'uptrend')}
                          aria-pressed={val === 'uptrend'}
                          className={`px-3.5 py-2 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                            val === 'uptrend'
                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold shadow-[0_0_12px_rgba(16,185,129,0.18)]'
                              : 'bg-slate-50 dark:bg-[#17181E] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-600 dark:hover:text-emerald-300'
                          }`}
                        >
                          {t.confirmUptrend}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleConfirm(item.id, 'range')}
                          aria-pressed={val === 'range'}
                          className={`px-3.5 py-2 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                            val === 'range'
                              ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 font-semibold shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                              : 'bg-slate-50 dark:bg-[#17181E] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-300'
                          }`}
                        >
                          {t.confirmRange}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleConfirm(item.id, 'downtrend')}
                          aria-pressed={val === 'downtrend'}
                          className={`px-3.5 py-2 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                            val === 'downtrend'
                              ? 'bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-300 font-semibold shadow-[0_0_12px_rgba(244,63,94,0.18)]'
                              : 'bg-slate-50 dark:bg-[#17181E] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-300'
                          }`}
                        >
                          {t.confirmDowntrend}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <hr className="border-slate-200 dark:border-[#24242A]" />

          {/* Section 4: Targets & Outcome */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {t.sec4}
              </h3>
              <div className="flex items-center gap-4 text-xs font-mono-num text-slate-500 dark:text-zinc-400">
                <span>
                  {lang === 'fa' ? 'نسبت R:R:' : 'R:R:'}{' '}
                  <strong dir="ltr" className="inline-block text-slate-900 dark:text-zinc-100">
                    {previewRR !== null ? `1:${previewRR.toFixed(2)}` : '—'}
                  </strong>
                </span>
                <span>
                  {t.netPnlShort}{' '}
                  <strong
                    dir="ltr"
                    className={`inline-block ${
                      previewPnl === null
                        ? 'text-slate-500 dark:text-zinc-500'
                        : previewPnl > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : previewPnl < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-zinc-200'
                    }`}
                  >
                    {formatSignedUsd(previewPnl)}
                  </strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldSL}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phSL}
                  value={form.stopLoss}
                  onChange={(e) => update('stopLoss', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldTP}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phTP}
                  value={form.takeProfit}
                  onChange={(e) => update('takeProfit', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldExit}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="any"
                  placeholder={t.phExit}
                  value={form.exitPrice}
                  onChange={(e) => update('exitPrice', e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  {t.fieldStatus}
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    update('status', e.target.value as CryptoStatus | '')
                  }
                  className={inputCls}
                >
                  <option value="">{t.selectOpt}</option>
                  <option value="Open">{t.statusOpen}</option>
                  <option value="Win">{t.statusWin}</option>
                  <option value="Loss">{t.statusLoss}</option>
                  <option value="BE">{t.statusBEShort}</option>
                </select>
              </div>
            </div>

            {/* Partial Profit Taking (Scale Out) Panel */}
            <div className="mt-3 rounded-sm border border-slate-200 dark:border-[#24242A] bg-slate-50/70 dark:bg-[#0E0E12] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                    {t.partialSectionTitle}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {t.partialQuickPresets}
                  </span>
                  {[10, 25, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={previewPartialStats.remainingPct <= 0}
                      onClick={() => addPartialDraft(pct)}
                      className="px-2 py-0.5 text-[11px] font-mono-num font-medium rounded-sm border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      +{pct}%
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={previewPartialStats.remainingPct <= 0}
                    onClick={() => addPartialDraft()}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-sm border border-violet-300 dark:border-violet-800/70 bg-violet-50 dark:bg-violet-950/35 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>{t.partialAddBtn}</span>
                  </button>
                </div>
              </div>

              {/* Live Original Size vs Closed vs Remaining Open Summary */}
              <div className="space-y-1.5">
                <div className="h-2 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-[#1E1E26] flex">
                  {previewPartialStats.closedPct > 0 && (
                    <div
                      style={{ width: `${previewPartialStats.closedPct}%` }}
                      className="h-full bg-emerald-500 transition-all duration-200"
                    />
                  )}
                  {previewPartialStats.remainingPct > 0 && (
                    <div
                      style={{ width: `${previewPartialStats.remainingPct}%` }}
                      className="h-full bg-amber-400/75 dark:bg-amber-400/55 transition-all duration-200"
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="rounded-sm border border-slate-200/80 dark:border-white/[0.06] bg-white dark:bg-[#131318] px-2.5 py-1.5">
                    <div className="text-slate-500 dark:text-zinc-400">
                      {t.partialOrigSizeLabel}
                    </div>
                    <div dir="ltr" className="font-mono-num font-semibold text-slate-900 dark:text-zinc-100 text-start">
                      {previewPartialStats.originalSize !== null
                        ? formatUsd(previewPartialStats.originalSize)
                        : '—'}
                    </div>
                  </div>

                  <div className="rounded-sm border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 px-2.5 py-1.5">
                    <div className="text-emerald-700 dark:text-emerald-400">
                      {t.partialClosedLabel}
                    </div>
                    <div dir="ltr" className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-300 text-start">
                      {previewPartialStats.closedPct.toFixed(0)}%
                      {previewPartialStats.closedSize !== null
                        ? ` (${formatUsd(previewPartialStats.closedSize)})`
                        : ''}
                    </div>
                  </div>

                  <div className="rounded-sm border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 px-2.5 py-1.5">
                    <div className="text-amber-700 dark:text-amber-400">
                      {t.partialRemainLabel}
                    </div>
                    <div dir="ltr" className="font-mono-num font-semibold text-amber-800 dark:text-amber-300 text-start">
                      {previewPartialStats.remainingPct.toFixed(0)}%
                      {previewPartialStats.remainingSize !== null
                        ? ` (${formatUsd(previewPartialStats.remainingSize)})`
                        : ''}
                    </div>
                  </div>

                  <div className="rounded-sm border border-slate-200/80 dark:border-white/[0.06] bg-white dark:bg-[#131318] px-2.5 py-1.5">
                    <div className="text-slate-500 dark:text-zinc-400">
                      {previewPartialStats.partialPnl !== null
                        ? t.partialPnlLabel
                        : t.partialRemainMarginLabel}
                    </div>
                    <div
                      dir="ltr"
                      className={`font-mono-num font-semibold text-start ${
                        previewPartialStats.partialPnl !== null
                          ? previewPartialStats.partialPnl >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-800 dark:text-zinc-200'
                      }`}
                    >
                      {previewPartialStats.partialPnl !== null
                        ? formatSignedUsd(previewPartialStats.partialPnl)
                        : previewPartialStats.remainingMargin !== null
                          ? formatUsd(previewPartialStats.remainingMargin)
                          : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {form.partialCloses.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                  {t.partialEmptyHint}
                </p>
              ) : (
                <div className="space-y-2">
                  {form.partialCloses.map((slice, idx) => (
                    <div
                      key={slice.id}
                      className="grid grid-cols-12 gap-2 items-end bg-white dark:bg-[#131318] border border-slate-200 dark:border-[#24242A] rounded-sm p-2"
                    >
                      <div className="col-span-4 sm:col-span-3">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">
                          #{idx + 1} · {t.partialPercentLabel}
                        </label>
                        <input
                          dir="ltr"
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          placeholder="10"
                          value={slice.percent}
                          onChange={(e) =>
                            updatePartialDraft(slice.id, 'percent', e.target.value)
                          }
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>

                      <div className="col-span-8 sm:col-span-4">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">
                          {t.partialPriceLabel}
                        </label>
                        <input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="any"
                          placeholder={t.phExit}
                          value={slice.price}
                          onChange={(e) =>
                            updatePartialDraft(slice.id, 'price', e.target.value)
                          }
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">
                          {t.partialFeeLabel}
                        </label>
                        <input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="any"
                          placeholder="0"
                          value={slice.fee}
                          onChange={(e) =>
                            updatePartialDraft(slice.id, 'fee', e.target.value)
                          }
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">
                          {t.partialNoteLabel}
                        </label>
                        <input
                          type="text"
                          placeholder="TP1"
                          value={slice.note}
                          onChange={(e) =>
                            updatePartialDraft(slice.id, 'note', e.target.value)
                          }
                          className={inputCls}
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removePartialDraft(slice.id)}
                          aria-label={t.del}
                          title={t.del}
                          className="h-[30px] w-[30px] inline-flex items-center justify-center rounded-sm border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <hr className="border-slate-200 dark:border-[#24242A]" />

          {/* Section 5: Per-Position Chart Screenshots & Notes */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {t.sec5}
              </h3>
              {form.images.length > 0 && (
                <span className="text-xs font-mono-num text-violet-600 dark:text-violet-400">
                  {form.images.length}{' '}
                  {form.images.length === 1 ? t.photoSingular : t.photoPlural}
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="modal-position-notes"
                className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1"
              >
                {t.fieldNotes}
              </label>
              <textarea
                id="modal-position-notes"
                rows={3}
                placeholder={t.phNotes}
                value={form.notes}
                onChange={(e) => update('notes', e.target.value)}
                className={`${inputCls} resize-y min-h-[72px]`}
              />
            </div>

            <input
              ref={imgFileRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                if (e.target.files) void handleImageFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />

            <div
              onClick={() => imgFileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingImg(true);
              }}
              onDragLeave={() => setIsDraggingImg(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingImg(false);
                if (e.dataTransfer.files) void handleImageFiles(e.dataTransfer.files);
              }}
              className={`border border-dashed rounded-sm px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 cursor-pointer transition-colors ${
                isDraggingImg
                  ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/20'
                  : 'border-slate-300 dark:border-[#2E2E36] bg-slate-50/70 dark:bg-[#0B0B0D] hover:border-violet-500/70'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-sm bg-violet-600/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                    {isProcessingImg ? t.uploadProcessing : t.uploadDropTitle}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {t.uploadDropSub}
                  </p>
                </div>
              </div>

              <span className="px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 rounded-sm whitespace-nowrap shrink-0">
                {t.uploadBrowse}
              </span>
            </div>

            {imgError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{imgError}</p>
            )}

            {form.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 pt-1">
                {form.images.map((img) => (
                  <div
                    key={img.id}
                    className="relative group border border-slate-200 dark:border-[#2B2B33] bg-black overflow-hidden rounded-sm"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-24 object-cover"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeImage(img.id);
                      }}
                      aria-label={t.viewerRemove}
                      title={t.viewerRemove}
                      className="absolute top-1 end-1 p-1 bg-black/80 hover:bg-rose-600 text-white rounded-sm transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {formError && (
            <div
              role="alert"
              className="px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 rounded-md"
            >
              {formError}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#24242A] flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-zinc-300 bg-slate-100 dark:bg-[#1E1E24] hover:bg-slate-200 dark:hover:bg-[#27272F] rounded-md transition-colors cursor-pointer"
            >
              {t.cancel}
            </button>

            {!editingRow && (
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                className="px-4 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border border-violet-300 dark:border-violet-700/70 hover:bg-violet-100 dark:hover:bg-violet-900/60 rounded-md transition-colors cursor-pointer"
              >
                {t.saveAndAdd}
              </button>
            )}

            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md transition-colors cursor-pointer"
            >
              {editingRow ? t.saveChanges : t.savePosition}
            </button>
          </div>
        </form>
        <ModalDatalists mindsetPresets={t.mindsetPresets} />
      </div>
    </div>
  );
}
