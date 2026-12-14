import {
  AlertTriangle,
  BookmarkCheck,
  Calculator,
  Check,
  ClipboardCheck,
  Copy,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppLanguage, WatchlistAsset } from '../../shared/types';
import {
  computePositionPlan,
  parseLocaleNumber,
} from '../tradeExcel/utils/positionCalculatorMath';
import { formatUsd } from '../tradeExcel/utils/tradeCalculations';

export interface ChecklistOption {
  id: string;
  labelEn: string;
  labelFa: string;
}

export interface ChecklistQuestion {
  id: string;
  titleEn: string;
  titleFa: string;
  options: ChecklistOption[];
}

export interface TradeChecklistTemplate {
  id: string;
  name: string;
  builtIn?: boolean;
  items: ChecklistQuestion[];
  createdAt: string;
}

interface SavedChecklistEntry {
  id: string;
  checklistId: string;
  checklistName: string;
  symbol: string;
  direction: 'long' | 'short';
  answeredCount: number;
  totalCount: number;
  answerMap: Record<string, string>;
  answers: Array<{
    questionEn: string;
    questionFa: string;
    answerEn: string;
    answerFa: string;
  }>;
  createdAt: string;
}

interface TradeChecklistViewProps {
  lang: AppLanguage;
  userScopeKey?: string;
  authHeaders?: (extra?: Record<string, string>) => Record<string, string>;
  watchlist?: WatchlistAsset[];
  defaultSymbol?: string;
  onToast?: (text: string, type?: 'info' | 'success' | 'error') => void;
}

type ToolMode = 'money' | 'checklist';

const STORAGE_CUSTOM_LISTS_KEY = 'alarmview_trade_checklists_v1';
const STORAGE_ACTIVE_LIST_KEY = 'alarmview_trade_checklist_active_v1';
const STORAGE_ANSWERS_KEY = 'alarmview_trade_checklist_answers_v1';
const STORAGE_HISTORY_KEY = 'alarmview_trade_checklist_history_v1';
const STORAGE_MM_CALC_KEY = 'alarmview_money_management_calc_v2';

const TREND_OPTIONS: ChecklistOption[] = [
  { id: 'uptrend', labelEn: 'Uptrend', labelFa: 'صعودی (Uptrend)' },
  { id: 'range', labelEn: 'Range', labelFa: 'رنج (Range)' },
  { id: 'downtrend', labelEn: 'Downtrend', labelFa: 'نزولی (Downtrend)' },
];

const YES_NO_OPTIONS: ChecklistOption[] = [
  { id: 'yes', labelEn: 'Yes', labelFa: 'بله (Yes)' },
  { id: 'no', labelEn: 'No', labelFa: 'خیر (No)' },
];

const DEFAULT_CHECKLIST: TradeChecklistTemplate = {
  id: 'default-trade-checklist',
  name: 'Default',
  builtIn: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  items: [
    {
      id: 'btc-state',
      titleEn: 'BTC state',
      titleFa: 'وضعیت BTC',
      options: TREND_OPTIONS,
    },
    {
      id: 'btcd-state',
      titleEn: 'BTC.D state',
      titleFa: 'وضعیت BTC.D',
      options: TREND_OPTIONS,
    },
    {
      id: 'usdtd-state',
      titleEn: 'USDT.D state',
      titleFa: 'وضعیت USDT.D',
      options: TREND_OPTIONS,
    },
    {
      id: 'htf-trend',
      titleEn: 'Higher timeframe trend',
      titleFa: 'روند تایم‌فریم بالاتر',
      options: TREND_OPTIONS,
    },
    {
      id: 'sr-test',
      titleEn: 'S/R test',
      titleFa: 'تعداد برخورد S/R',
      options: [
        { id: '1', labelEn: '1', labelFa: '1' },
        { id: '2', labelEn: '2', labelFa: '2' },
        { id: '3+', labelEn: '3+', labelFa: '3+' },
      ],
    },
    {
      id: 'candle-shape',
      titleEn: 'Candle shape',
      titleFa: 'شکل کندل',
      options: [
        { id: 'suitable', labelEn: 'Suitable', labelFa: 'مناسب (Suitable)' },
        { id: 'normal', labelEn: 'Normal', labelFa: 'معمولی (Normal)' },
        { id: 'bad', labelEn: 'Bad', labelFa: 'ضعیف (Bad)' },
      ],
    },
    {
      id: 'btc-pair',
      titleEn: 'BTC pair',
      titleFa: 'جفت‌ارز BTC',
      options: TREND_OPTIONS,
    },
    {
      id: 'rsi-breakout',
      titleEn: 'RSI breakout',
      titleFa: 'شکست RSI',
      options: YES_NO_OPTIONS,
    },
    {
      id: 'sma-7',
      titleEn: 'SMA 7',
      titleFa: 'فاصله تا SMA 7',
      options: [
        { id: 'close', labelEn: 'Close', labelFa: 'نزدیک (Close)' },
        { id: 'far', labelEn: 'Far', labelFa: 'دور (Far)' },
      ],
    },
    {
      id: 'volume',
      titleEn: 'Volume',
      titleFa: 'حجم معاملات (Volume)',
      options: [
        { id: 'increasing', labelEn: 'Increasing', labelFa: 'افزایشی' },
        { id: 'range', labelEn: 'Range', labelFa: 'ثابت (Range)' },
        { id: 'decreasing', labelEn: 'Decreasing', labelFa: 'کاهشی' },
      ],
    },
    {
      id: 'news',
      titleEn: 'News',
      titleFa: 'اخبار مهم (News)',
      options: YES_NO_OPTIONS,
    },
    {
      id: 'sl-tp-size',
      titleEn: 'SL / TP size',
      titleFa: 'اندازه SL / TP',
      options: [
        { id: 'big', labelEn: 'Big', labelFa: 'بزرگ (Big)' },
        {
          id: 'appropriate',
          labelEn: 'Appropriate',
          labelFa: 'مناسب (Appropriate)',
        },
        { id: 'small', labelEn: 'Small', labelFa: 'کوچک (Small)' },
      ],
    },
  ],
};

function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or iframe errors
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function fmtNum(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatSavedDate(iso: string, isFa: boolean): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString(isFa ? 'fa-IR' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface EditorDraftQuestion {
  id: string;
  title: string;
  optionsText: string;
}

interface MoneyCalcState {
  capitalStr: string;
  riskStr: string;
  leverageStr: string;
  slPctStr: string;
  feePctStr: string;
}

const DEFAULT_MONEY_CALC: MoneyCalcState = {
  capitalStr: '1000',
  riskStr: '1',
  leverageStr: '10',
  slPctStr: '1',
  feePctStr: '0',
};

type SemanticOptionTone = 'emerald' | 'amber' | 'rose' | 'violet';

function getChecklistOptionTone(
  optId: string,
  labelEn = '',
  labelFa = '',
): SemanticOptionTone {
  const id = optId.trim().toLowerCase();
  if (
    id === 'uptrend' ||
    id === 'increasing' ||
    id === 'suitable' ||
    id === 'yes' ||
    id === 'appropriate' ||
    id === 'close'
  ) {
    return 'emerald';
  }
  if (
    id === 'range' ||
    id === 'normal' ||
    id === 'far' ||
    id === 'big' ||
    id === 'small'
  ) {
    return 'amber';
  }
  if (
    id === 'downtrend' ||
    id === 'decreasing' ||
    id === 'bad' ||
    id === 'no'
  ) {
    return 'rose';
  }

  const combined = `${labelEn} ${labelFa}`.toLowerCase();
  if (
    /(downtrend|decreasing|\bbad\b|\bno\b|\bfail\b|نزولی|کاهشی|ضعیف|خیر|نامناسب|منفی|رد)/i.test(
      combined,
    )
  ) {
    return 'rose';
  }
  if (
    /(uptrend|increasing|suitable|appropriate|\byes\b|\bpass\b|\bgood\b|صعودی|افزایشی|مناسب|بله|خوب|تایید)/i.test(
      combined,
    )
  ) {
    return 'emerald';
  }
  if (
    /(\brange\b|\bnormal\b|رنج|ثابت|خنثی|معمولی|متوسط)/i.test(combined)
  ) {
    return 'amber';
  }
  return 'violet';
}

const CARD_TONE_CLS: Record<SemanticOptionTone, string> = {
  emerald:
    'border-emerald-400/70 dark:border-emerald-500/45 bg-emerald-50/50 dark:bg-[#0D1311]',
  amber:
    'border-amber-400/70 dark:border-amber-500/45 bg-amber-50/50 dark:bg-[#14110B]',
  rose: 'border-rose-400/70 dark:border-rose-500/45 bg-rose-50/50 dark:bg-[#150D10]',
  violet:
    'bg-white dark:bg-[#0C0E14] border-[#5561FF]/45 dark:border-[#636DFF]/45',
};

const BUTTON_SELECTED_TONE_CLS: Record<SemanticOptionTone, string> = {
  emerald:
    'bg-emerald-500/20 border border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold shadow-[0_0_12px_rgba(16,185,129,0.18)]',
  amber:
    'bg-amber-500/20 border border-amber-500 text-amber-700 dark:text-amber-300 font-semibold shadow-[0_0_12px_rgba(245,158,11,0.18)]',
  rose: 'bg-rose-500/20 border border-rose-500 text-rose-700 dark:text-rose-300 font-semibold shadow-[0_0_12px_rgba(244,63,94,0.18)]',
  violet:
    'bg-[#5561FF] dark:bg-[#5B66FF] text-white border border-[#6C76FF] shadow-[0_0_16px_rgba(91,102,255,0.35)]',
};

const BUTTON_UNSELECTED_HOVER_CLS: Record<SemanticOptionTone, string> = {
  emerald:
    'hover:border-emerald-500/50 hover:text-emerald-600 dark:hover:text-emerald-300',
  amber:
    'hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-300',
  rose: 'hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-300',
  violet: 'hover:border-slate-300 dark:hover:border-white/[0.18] hover:text-slate-950 dark:hover:text-white',
};

const CHECK_BADGE_TONE_CLS: Record<SemanticOptionTone, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  rose: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  violet: 'bg-[#5561FF]/15 text-[#5561FF] dark:text-[#7A83FF]',
};

const SAVED_ANSWER_TONE_CLS: Record<SemanticOptionTone, string> = {
  emerald: 'text-emerald-600 dark:text-emerald-400',
  amber: 'text-amber-600 dark:text-amber-400',
  rose: 'text-rose-600 dark:text-rose-400',
  violet: 'text-slate-900 dark:text-zinc-100',
};

export default function TradeChecklistView({
  lang,
  userScopeKey,
  authHeaders,
  defaultSymbol = 'BTCUSDT',
  onToast,
}: TradeChecklistViewProps) {
  const isFa = lang === 'fa';
  const scope = userScopeKey || 'ws_guest';
  const customListsKey = `${STORAGE_CUSTOM_LISTS_KEY}_${scope}`;
  const activeListKey = `${STORAGE_ACTIVE_LIST_KEY}_${scope}`;
  const answersKey = `${STORAGE_ANSWERS_KEY}_${scope}`;
  const historyKey = `${STORAGE_HISTORY_KEY}_${scope}`;
  const mmCalcKey = `${STORAGE_MM_CALC_KEY}_${scope}`;

  const [toolMode, setToolMode] = useState<ToolMode>('checklist');

  const [customLists, setCustomLists] = useState<TradeChecklistTemplate[]>(() =>
    readStorageJson<TradeChecklistTemplate[]>(customListsKey, []),
  );
  const [activeListId, setActiveListId] = useState<string>(() => {
    const stored = readStorageJson<string>(
      activeListKey,
      DEFAULT_CHECKLIST.id,
    );
    return stored === 'tcp-default' ? DEFAULT_CHECKLIST.id : stored;
  });
  const [answersByList, setAnswersByList] = useState<
    Record<string, Record<string, string>>
  >(() => {
    const raw = readStorageJson<Record<string, Record<string, string>>>(
      answersKey,
      {},
    );
    if (raw['tcp-default'] && !raw[DEFAULT_CHECKLIST.id]) {
      return {
        ...raw,
        [DEFAULT_CHECKLIST.id]: raw['tcp-default'],
      };
    }
    return raw;
  });
  const [savedEntries, setSavedEntries] = useState<SavedChecklistEntry[]>(() =>
    readStorageJson<SavedChecklistEntry[]>(historyKey, []),
  );

  const [symbolInput, setSymbolInput] = useState<string>(() =>
    defaultSymbol.replace(/USDT$/i, ''),
  );
  const [tradeDirection, setTradeDirection] = useState<'long' | 'short'>('long');
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [copiedSavedId, setCopiedSavedId] = useState<string | null>(null);

  // Create / Edit custom checklist modal state
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editorName, setEditorName] = useState<string>('');
  const [editorQuestions, setEditorQuestions] = useState<EditorDraftQuestion[]>(
    [],
  );

  // Money management state (uses Trade Excel PositionCalculatorSheet formula)
  const [calcState, setCalcState] = useState<MoneyCalcState>(() =>
    readStorageJson<MoneyCalcState>(mmCalcKey, DEFAULT_MONEY_CALC),
  );
  const [copiedCalcKey, setCopiedCalcKey] = useState<'margin' | 'size' | null>(
    null,
  );

  const allLists = useMemo(
    () => [DEFAULT_CHECKLIST, ...customLists],
    [customLists],
  );

  const activeList = useMemo(
    () => allLists.find((l) => l.id === activeListId) ?? DEFAULT_CHECKLIST,
    [allLists, activeListId],
  );

  const activeAnswers = useMemo(
    () => answersByList[activeList.id] ?? {},
    [answersByList, activeList.id],
  );

  const serverSnapshot = useMemo(
    () =>
      JSON.stringify({
        customLists,
        activeListId: activeList.id,
        answersByList,
        savedEntries,
        calcState,
      }),
    [activeList.id, answersByList, calcState, customLists, savedEntries],
  );
  const serverHydratedRef = useRef<boolean>(false);
  const initialMountSnapshotRef = useRef<string>(serverSnapshot);
  const latestSnapshotRef = useRef<string>(serverSnapshot);
  latestSnapshotRef.current = serverSnapshot;
  const lastSyncedJsonRef = useRef<string>(serverSnapshot);

  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  useEffect(() => {
    if (!authHeadersRef.current) {
      serverHydratedRef.current = true;
      return;
    }
    let active = true;
    serverHydratedRef.current = false;
    void fetch('/api/trade-checklist', {
      cache: 'no-store',
      headers: authHeadersRef.current(),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          tradeChecklist?: {
            customLists?: TradeChecklistTemplate[];
            activeListId?: string;
            answersByList?: Record<string, Record<string, string>>;
            savedEntries?: SavedChecklistEntry[];
            calcState?: Partial<MoneyCalcState>;
          } | null;
        };
        return data.tradeChecklist ?? null;
      })
      .then((srv) => {
        if (!active) return;
        if (srv && latestSnapshotRef.current === initialMountSnapshotRef.current) {
          const nextCustomLists = Array.isArray(srv.customLists)
            ? srv.customLists
            : [];
          const nextActiveId =
            typeof srv.activeListId === 'string' && srv.activeListId.trim()
              ? srv.activeListId
              : DEFAULT_CHECKLIST.id;
          const nextAnswers =
            srv.answersByList && typeof srv.answersByList === 'object'
              ? srv.answersByList
              : {};
          const nextSaved = Array.isArray(srv.savedEntries)
            ? srv.savedEntries
            : [];
          const nextCalc: MoneyCalcState =
            srv.calcState && typeof srv.calcState === 'object'
              ? {
                  capitalStr:
                    typeof srv.calcState.capitalStr === 'string'
                      ? srv.calcState.capitalStr
                      : DEFAULT_MONEY_CALC.capitalStr,
                  riskStr:
                    typeof srv.calcState.riskStr === 'string'
                      ? srv.calcState.riskStr
                      : DEFAULT_MONEY_CALC.riskStr,
                  leverageStr:
                    typeof srv.calcState.leverageStr === 'string'
                      ? srv.calcState.leverageStr
                      : DEFAULT_MONEY_CALC.leverageStr,
                  slPctStr:
                    typeof srv.calcState.slPctStr === 'string'
                      ? srv.calcState.slPctStr
                      : DEFAULT_MONEY_CALC.slPctStr,
                  feePctStr:
                    typeof srv.calcState.feePctStr === 'string'
                      ? srv.calcState.feePctStr
                      : DEFAULT_MONEY_CALC.feePctStr,
                }
              : DEFAULT_MONEY_CALC;

          const resolvedActiveId =
            nextActiveId === DEFAULT_CHECKLIST.id ||
            nextCustomLists.some((l) => l.id === nextActiveId)
              ? nextActiveId
              : DEFAULT_CHECKLIST.id;

          lastSyncedJsonRef.current = JSON.stringify({
            customLists: nextCustomLists,
            activeListId: resolvedActiveId,
            answersByList: nextAnswers,
            savedEntries: nextSaved,
            calcState: nextCalc,
          });
          setCustomLists(nextCustomLists);
          setActiveListId(resolvedActiveId);
          setAnswersByList(nextAnswers);
          setSavedEntries(nextSaved);
          setCalcState(nextCalc);
        }
        serverHydratedRef.current = true;
      })
      .catch(() => {
        if (active) serverHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [scope]);

  useEffect(() => {
    if (!authHeadersRef.current || !serverHydratedRef.current) return;
    if (serverSnapshot === lastSyncedJsonRef.current) return;
    const timer = window.setTimeout(() => {
      void fetch('/api/trade-checklist', {
        method: 'PUT',
        headers: authHeadersRef.current?.({ 'Content-Type': 'application/json' }) ?? {
          'Content-Type': 'application/json',
        },
        body: serverSnapshot,
      })
        .then((res) => {
          if (res.ok) {
            lastSyncedJsonRef.current = serverSnapshot;
          }
        })
        .catch(() => {
          // Local storage remains up to date
        });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [serverSnapshot]);

  useEffect(() => {
    writeStorageJson(customListsKey, customLists);
  }, [customLists, customListsKey]);

  useEffect(() => {
    writeStorageJson(activeListKey, activeList.id);
  }, [activeList.id, activeListKey]);

  useEffect(() => {
    writeStorageJson(answersKey, answersByList);
  }, [answersByList, answersKey]);

  useEffect(() => {
    writeStorageJson(historyKey, savedEntries);
  }, [historyKey, savedEntries]);

  useEffect(() => {
    writeStorageJson(mmCalcKey, calcState);
  }, [calcState, mmCalcKey]);

  useEffect(() => {
    if (!editorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditorOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen]);

  const totalCount = activeList.items.length;
  const answeredCount = useMemo(
    () =>
      activeList.items.reduce(
        (acc, item) => (activeAnswers[item.id] ? acc + 1 : acc),
        0,
      ),
    [activeList.items, activeAnswers],
  );
  const progressPct =
    totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  const handleSelectOption = (questionId: string, optionId: string) => {
    setAnswersByList((prev) => {
      const current = prev[activeList.id] ?? {};
      const nextListAnswers = { ...current };
      if (nextListAnswers[questionId] === optionId) {
        delete nextListAnswers[questionId];
      } else {
        nextListAnswers[questionId] = optionId;
      }
      return {
        ...prev,
        [activeList.id]: nextListAnswers,
      };
    });
  };

  const handleResetAnswers = () => {
    setAnswersByList((prev) => ({
      ...prev,
      [activeList.id]: {},
    }));
    onToast?.(
      isFa ? 'پاسخ‌های چک‌لیست پاک شدند.' : 'Checklist answers reset.',
      'info',
    );
  };

  const handleOpenNewChecklist = () => {
    setEditingListId(null);
    setEditorName('');
    setEditorQuestions([
      {
        id: makeId('draft'),
        title: isFa ? 'روند بازار' : 'Market trend',
        optionsText: isFa ? 'صعودی, رنج, نزولی' : 'Uptrend, Range, Downtrend',
      },
      {
        id: makeId('draft'),
        title: isFa ? 'تایید کندلی' : 'Candle confirmation',
        optionsText: isFa ? 'بله, خیر' : 'Yes, No',
      },
    ]);
    setEditorOpen(true);
  };

  const handleDuplicateDefaultList = () => {
    const existingCopies = customLists.length;
    const copyName = isFa
      ? `چک‌لیست من ${existingCopies + 1}`
      : `My Checklist ${existingCopies + 1}`;
    const cloned: TradeChecklistTemplate = {
      id: makeId('list'),
      name: copyName,
      builtIn: false,
      createdAt: new Date().toISOString(),
      items: DEFAULT_CHECKLIST.items.map((item) => ({
        ...item,
        id: makeId('q'),
        options: item.options.map((opt) => ({ ...opt })),
      })),
    };
    setCustomLists((prev) => [...prev, cloned]);
    setActiveListId(cloned.id);
    onToast?.(
      isFa
        ? `کپی جدید با نام «${copyName}» ساخته شد و قابل ویرایش است.`
        : `Created editable copy "${copyName}".`,
      'success',
    );
  };

  const handleOpenEditChecklist = (list: TradeChecklistTemplate) => {
    if (list.builtIn) return;
    setEditingListId(list.id);
    setEditorName(list.name);
    setEditorQuestions(
      list.items.map((q) => ({
        id: q.id,
        title: isFa ? q.titleFa : q.titleEn,
        optionsText: q.options
          .map((o) => (isFa ? o.labelFa : o.labelEn))
          .join(', '),
      })),
    );
    setEditorOpen(true);
  };

  const handleDeleteCustomList = (listId: string) => {
    setCustomLists((prev) => prev.filter((l) => l.id !== listId));
    setAnswersByList((prev) => {
      const next = { ...prev };
      delete next[listId];
      return next;
    });
    if (activeListId === listId) {
      setActiveListId(DEFAULT_CHECKLIST.id);
    }
    onToast?.(
      isFa ? 'چک‌لیست سفارشی حذف شد.' : 'Custom checklist deleted.',
      'info',
    );
  };

  const handleSaveEditor = () => {
    const cleanName = editorName.trim();
    if (!cleanName) {
      onToast?.(
        isFa ? 'لطفاً نام چک‌لیست را وارد کنید.' : 'Please enter a checklist name.',
        'error',
      );
      return;
    }

    const parsedItems: ChecklistQuestion[] = editorQuestions
      .map((q) => {
        const cleanTitle = q.title.trim();
        const rawOpts = q.optionsText
          .split(/[،,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const finalOpts =
          rawOpts.length >= 2
            ? rawOpts
            : isFa
              ? ['بله', 'خیر']
              : ['Yes', 'No'];
        return {
          id: q.id || makeId('q'),
          titleEn: cleanTitle,
          titleFa: cleanTitle,
          options: finalOpts.map((label, idx) => ({
            id: `opt-${idx}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '') || idx}`,
            labelEn: label,
            labelFa: label,
          })),
        };
      })
      .filter((q) => q.titleEn.length > 0);

    if (parsedItems.length === 0) {
      onToast?.(
        isFa
          ? 'حداقل یک آیتم برای چک‌لیست اضافه کنید.'
          : 'Add at least one checklist item.',
        'error',
      );
      return;
    }

    if (editingListId) {
      setCustomLists((prev) =>
        prev.map((l) =>
          l.id === editingListId
            ? { ...l, name: cleanName, items: parsedItems }
            : l,
        ),
      );
      setActiveListId(editingListId);
      onToast?.(
        isFa ? 'چک‌لیست بروزرسانی شد.' : 'Checklist updated.',
        'success',
      );
    } else {
      const created: TradeChecklistTemplate = {
        id: makeId('list'),
        name: cleanName,
        builtIn: false,
        items: parsedItems,
        createdAt: new Date().toISOString(),
      };
      setCustomLists((prev) => [...prev, created]);
      setActiveListId(created.id);
      onToast?.(
        isFa ? `چک‌لیست «${cleanName}» ساخته شد.` : `Checklist "${cleanName}" created.`,
        'success',
      );
    }

    setEditorOpen(false);
  };

  const buildSummaryText = (entry?: SavedChecklistEntry): string => {
    if (entry) {
      const dirLabel =
        entry.direction === 'long'
          ? isFa
            ? 'لانگ (LONG)'
            : 'LONG'
          : isFa
            ? 'شورت (SHORT)'
            : 'SHORT';
      const header = isFa
        ? `چک‌لیست ترید · ${entry.symbol} (${dirLabel}) · ${entry.answeredCount}/${entry.totalCount}`
        : `Trade Checklist · ${entry.symbol} (${dirLabel}) · ${entry.answeredCount}/${entry.totalCount}`;
      const lines = entry.answers.map(
        (ans) =>
          `• ${isFa ? ans.questionFa : ans.questionEn}: ${isFa ? ans.answerFa : ans.answerEn}`,
      );
      return [header, ...lines].join('\n');
    }

    const cleanSym = symbolInput.trim().toUpperCase() || 'TRADE';
    const dirLabel =
      tradeDirection === 'long'
        ? isFa
          ? 'لانگ (LONG)'
          : 'LONG'
        : isFa
          ? 'شورت (SHORT)'
          : 'SHORT';
    const header = isFa
      ? `چک‌لیست ترید · ${cleanSym} (${dirLabel}) · ${answeredCount}/${totalCount}`
      : `Trade Checklist · ${cleanSym} (${dirLabel}) · ${answeredCount}/${totalCount}`;

    const lines = activeList.items.map((item) => {
      const pickedId = activeAnswers[item.id];
      const opt = item.options.find((o) => o.id === pickedId);
      const qTitle = isFa ? item.titleFa : item.titleEn;
      const aLabel = opt ? (isFa ? opt.labelFa : opt.labelEn) : '—';
      return `• ${qTitle}: ${aLabel}`;
    });

    return [header, ...lines].join('\n');
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText());
      setCopiedSummary(true);
      onToast?.(
        isFa ? 'خلاصه چک‌لیست کپی شد.' : 'Checklist summary copied.',
        'success',
      );
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      onToast?.(
        isFa ? 'امکان کپی خودکار در این مرورگر نیست.' : 'Clipboard copy unavailable.',
        'error',
      );
    }
  };

  const handleCopySavedEntry = async (entry: SavedChecklistEntry) => {
    try {
      await navigator.clipboard.writeText(buildSummaryText(entry));
      setCopiedSavedId(entry.id);
      onToast?.(
        isFa ? 'چک‌لیست ذخیره‌شده کپی شد.' : 'Saved checklist copied.',
        'success',
      );
      window.setTimeout(() => {
        setCopiedSavedId((cur) => (cur === entry.id ? null : cur));
      }, 1600);
    } catch {
      onToast?.(
        isFa ? 'امکان کپی خودکار در این مرورگر نیست.' : 'Clipboard copy unavailable.',
        'error',
      );
    }
  };

  const handleSaveSnapshot = () => {
    if (answeredCount === 0) {
      onToast?.(
        isFa
          ? 'ابتدا حداقل به یک مورد از چک‌لیست پاسخ دهید.'
          : 'Answer at least one item before saving.',
        'error',
      );
      return;
    }

    const listLabel = activeList.builtIn
      ? isFa
        ? 'چک‌لیست پیش‌فرض'
        : 'Default Checklist'
      : activeList.name;

    const entry: SavedChecklistEntry = {
      id: makeId('snap'),
      checklistId: activeList.id,
      checklistName: listLabel,
      symbol: symbolInput.trim().toUpperCase() || 'PAIR',
      direction: tradeDirection,
      answeredCount,
      totalCount,
      answerMap: { ...activeAnswers },
      createdAt: new Date().toISOString(),
      answers: activeList.items
        .filter((item) => Boolean(activeAnswers[item.id]))
        .map((item) => {
          const opt = item.options.find((o) => o.id === activeAnswers[item.id]);
          return {
            questionEn: item.titleEn,
            questionFa: item.titleFa,
            answerEn: opt?.labelEn ?? '—',
            answerFa: opt?.labelFa ?? '—',
          };
        }),
    };

    setSavedEntries((prev) => [entry, ...prev].slice(0, 50));
    onToast?.(
      isFa ? 'چک‌لیست در لیست‌های ذخیره‌شده ثبت شد.' : 'Saved to Saved Lists.',
      'success',
    );
  };

  const handleLoadSavedEntry = (entry: SavedChecklistEntry) => {
    const targetList =
      allLists.find((l) => l.id === entry.checklistId) ?? DEFAULT_CHECKLIST;
    setActiveListId(targetList.id);
    setSymbolInput(entry.symbol);
    setTradeDirection(entry.direction);
    if (entry.answerMap && Object.keys(entry.answerMap).length > 0) {
      setAnswersByList((prev) => ({
        ...prev,
        [targetList.id]: { ...entry.answerMap },
      }));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    onToast?.(
      isFa
        ? `چک‌لیست ${entry.symbol} بارگذاری شد.`
        : `Loaded ${entry.symbol} checklist.`,
      'info',
    );
  };

  const handleDeleteSnapshot = (id: string) => {
    setSavedEntries((prev) => prev.filter((item) => item.id !== id));
    onToast?.(
      isFa ? 'از لیست‌های ذخیره‌شده حذف شد.' : 'Removed from saved lists.',
      'info',
    );
  };

  // Money management formula — exact shared engine from Trade Excel PositionCalculatorSheet
  const parsedCapital = parseLocaleNumber(calcState.capitalStr) ?? 0;
  const effectiveRiskPct = parseLocaleNumber(calcState.riskStr) ?? 0;
  const parsedLeverage = parseLocaleNumber(calcState.leverageStr) ?? 0;
  const parsedSlPct = parseLocaleNumber(calcState.slPctStr) ?? 0;
  const parsedFeePct = parseLocaleNumber(calcState.feePctStr) ?? 0;

  const plan = useMemo(
    () =>
      computePositionPlan({
        capital: parsedCapital,
        riskPercent: effectiveRiskPct,
        leverage: parsedLeverage,
        slMode: 'percent',
        side: 'Long',
        stopLossPercentDirect: parsedSlPct,
        entryPrice: null,
        stopLossPrice: null,
        takeProfitPrice: null,
        roundTripFeePercent: parsedFeePct,
        maxDailyLosses: 1,
      }),
    [
      parsedCapital,
      effectiveRiskPct,
      parsedLeverage,
      parsedSlPct,
      parsedFeePct,
    ],
  );

  const handleCopyCalc = async (key: 'margin' | 'size', rawValue: string) => {
    try {
      await navigator.clipboard.writeText(rawValue);
      setCopiedCalcKey(key);
      window.setTimeout(() => setCopiedCalcKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="animate-view-enter flex-1 w-full bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-[#F4F4F5] px-3 sm:px-6 py-4 pb-10"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Page Title & Segmented Switcher */}
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              {isFa ? 'چک لیست' : 'Checklist'}
            </h1>
          </div>

          {/* Segmented Bar: Money management | Trade checklist */}
          <div className="p-1 rounded-full bg-slate-200/75 dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.07] grid grid-cols-2 gap-1 max-w-xl">
            <button
              type="button"
              onClick={() => setToolMode('money')}
              className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                toolMode === 'money'
                  ? 'bg-white dark:bg-[#151720] text-slate-950 dark:text-white shadow-sm border border-slate-200/70 dark:border-white/[0.08]'
                  : 'text-slate-500 dark:text-[#7E8494] hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span>{isFa ? 'مدیریت سرمایه' : 'Money management'}</span>
            </button>
            <button
              type="button"
              onClick={() => setToolMode('checklist')}
              className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                toolMode === 'checklist'
                  ? 'bg-white dark:bg-[#151720] text-slate-950 dark:text-white shadow-sm border border-slate-200/70 dark:border-white/[0.08]'
                  : 'text-slate-500 dark:text-[#7E8494] hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span>{isFa ? 'چک‌لیست ترید' : 'Trade checklist'}</span>
            </button>
          </div>
        </div>

        {/* ===================== TRADE CHECKLIST MODE ===================== */}
        {toolMode === 'checklist' && (
          <div className="space-y-4">
            {(!activeList.builtIn || answeredCount > 0) && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!activeList.builtIn && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditChecklist(activeList)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium bg-white dark:bg-[#101218] border border-slate-200/90 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:text-[#5561FF] dark:hover:text-[#636DFF] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{activeList.name}</span>
                  </button>
                )}

                {answeredCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetAnswers}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium bg-white dark:bg-[#101218] border border-slate-200/90 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isFa ? 'پاک کردن' : 'Reset'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Checklist Question Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {activeList.items.map((item) => {
                const selectedOptionId = activeAnswers[item.id];
                const selectedOption = selectedOptionId
                  ? item.options.find((o) => o.id === selectedOptionId)
                  : undefined;
                const isAnswered = Boolean(selectedOptionId);
                const cardSemanticTone: SemanticOptionTone = selectedOption
                  ? getChecklistOptionTone(
                      selectedOption.id,
                      selectedOption.labelEn,
                      selectedOption.labelFa,
                    )
                  : 'violet';

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl p-4 sm:p-5 border transition-colors duration-150 ${
                      isAnswered
                        ? CARD_TONE_CLS[cardSemanticTone]
                        : 'bg-white dark:bg-[#0B0C10] border-slate-200/90 dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3.5">
                      <h2 className="text-[15px] font-semibold text-slate-950 dark:text-[#F4F4F5] leading-snug">
                        {isFa ? item.titleFa : item.titleEn}
                      </h2>
                      {isAnswered && (
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${CHECK_BADGE_TONE_CLS[cardSemanticTone]}`}
                        >
                          <Check className="w-3 h-3" strokeWidth={2.6} />
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.options.map((option) => {
                        const isSelected = selectedOptionId === option.id;
                        const optTone = getChecklistOptionTone(
                          option.id,
                          option.labelEn,
                          option.labelFa,
                        );
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => handleSelectOption(item.id, option.id)}
                            aria-pressed={isSelected}
                            className={`min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap active:scale-[0.97] ${
                              isSelected
                                ? BUTTON_SELECTED_TONE_CLS[optTone]
                                : `bg-slate-100/90 dark:bg-[#14161D] text-slate-700 dark:text-[#9CA3B2] border border-slate-200/90 dark:border-white/[0.08] ${BUTTON_UNSELECTED_HOVER_CLS[optTone]}`
                            }`}
                          >
                            {isFa ? option.labelFa : option.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Progress Counter & Save/Copy Actions */}
            <div className="pt-2 pb-1 flex flex-col items-center gap-3.5">
              <div className="w-full max-w-md space-y-2 text-center">
                <p className="text-sm font-medium text-slate-500 dark:text-[#8E93A2] font-mono-num">
                  {isFa
                    ? `${answeredCount} از ${totalCount} مورد پاسخ داده شد`
                    : `${answeredCount} of ${totalCount} answered`}
                </p>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#161822] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#5561FF] dark:bg-[#636DFF] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSaveSnapshot}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold bg-[#5561FF] hover:bg-[#4955F0] text-white shadow-[0_8px_24px_rgba(85,97,255,0.3)] transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <BookmarkCheck className="w-4 h-4" />
                  <span>{isFa ? 'ذخیره چک‌لیست' : 'Save Checklist'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium bg-white dark:bg-[#12141C] border border-slate-200/90 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 hover:border-[#5561FF]/50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedSummary ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copiedSummary
                      ? isFa
                        ? 'کپی شد'
                        : 'Copied'
                      : isFa
                        ? 'کپی خلاصه'
                        : 'Copy Summary'}
                  </span>
                </button>
              </div>
            </div>

            {/* ===================== SAVED LISTS SECTION (ALWAYS AT BOTTOM OF CHECKLIST) ===================== */}
            <section className="rounded-2xl bg-white dark:bg-[#0B0C10] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                    {isFa ? 'لیست‌های ذخیره‌شده' : 'Saved Lists'}
                  </h2>
                  <span className="text-xs font-mono-num text-slate-400 dark:text-[#7E8494]">
                    ({savedEntries.length})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenNewChecklist}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-xs font-semibold text-[#5561FF] dark:text-[#7A83FF] bg-indigo-50 dark:bg-[#5561FF]/12 border border-indigo-200/80 dark:border-[#5561FF]/25 hover:bg-indigo-100 dark:hover:bg-[#5561FF]/20 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isFa ? 'قالب چک‌لیست جدید' : 'New Template'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateDefaultList}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-xs font-medium text-slate-600 dark:text-[#A1A6B4] bg-slate-100 dark:bg-[#14161D] border border-slate-200 dark:border-white/[0.08] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{isFa ? 'کپی قابل ویرایش' : 'Editable Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Custom Templates Bar (shown whenever user created custom templates) */}
              {customLists.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 pb-2 border-b border-slate-200/75 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-[#7E8494]">
                    {isFa ? 'قالب فعال:' : 'Active template:'}
                  </span>
                  {allLists.map((list) => {
                    const isSelected = list.id === activeList.id;
                    const displayName = list.builtIn
                      ? isFa
                        ? 'پیش‌فرض (۱۲ مورد)'
                        : 'Default (12)'
                      : `${list.name} (${list.items.length})`;
                    return (
                      <div
                        key={list.id}
                        className={`inline-flex items-center rounded-full border transition-colors ${
                          isSelected
                            ? 'bg-[#5561FF] text-white border-[#6C76FF]'
                            : 'bg-slate-50 dark:bg-[#13151D] text-slate-700 dark:text-[#A1A6B4] border-slate-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveListId(list.id)}
                          className="px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          {displayName}
                        </button>
                        {!list.builtIn && (
                          <div className="flex items-center pe-1.5 gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditChecklist(list)}
                              aria-label={isFa ? 'ویرایش قالب' : 'Edit template'}
                              className={`p-1 rounded-full cursor-pointer ${
                                isSelected
                                  ? 'hover:bg-white/20 text-white'
                                  : 'hover:text-slate-950 dark:hover:text-white'
                              }`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomList(list.id)}
                              aria-label={isFa ? 'حذف قالب' : 'Delete template'}
                              className={`p-1 rounded-full cursor-pointer ${
                                isSelected
                                  ? 'hover:bg-white/20 text-white'
                                  : 'hover:text-rose-500'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Saved Checklist Records */}
              {savedEntries.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-[#11131A] border border-dashed border-slate-200 dark:border-white/[0.08] px-4 py-6 text-center space-y-1">
                  <p className="text-xs font-medium text-slate-600 dark:text-[#A1A6B4]">
                    {isFa
                      ? 'هنوز هیچ چک‌لیستی ذخیره نشده است.'
                      : 'No saved checklists yet.'}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-[#6E7484]">
                    {isFa
                      ? 'پس از پاسخ به موارد بالا، روی «ذخیره چک‌لیست» بزنید تا اینجا ذخیره و نگهداری شود.'
                      : 'Answer items above and tap Save Checklist to store it here.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {savedEntries.map((snap) => (
                    <div
                      key={snap.id}
                      className="rounded-xl bg-slate-50/90 dark:bg-[#11131A] border border-slate-200/85 dark:border-white/[0.07] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center flex-wrap gap-1.5 text-xs">
                            <span className="font-mono-num font-bold text-slate-950 dark:text-white">
                              {snap.symbol}
                            </span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={`font-semibold ${
                                snap.direction === 'long'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {snap.direction === 'long' ? 'LONG' : 'SHORT'}
                            </span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono-num text-slate-500 dark:text-[#989DA8]">
                              {snap.answeredCount}/{snap.totalCount}
                            </span>
                          </div>

                          <span className="text-[10px] text-slate-400 dark:text-[#6E7484] whitespace-nowrap">
                            {formatSavedDate(snap.createdAt, isFa)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                          {snap.answers.map((ans, idx) => {
                            const ansTone = getChecklistOptionTone(
                              '',
                              ans.answerEn,
                              ans.answerFa,
                            );
                            return (
                              <div
                                key={idx}
                                className="flex items-baseline justify-between gap-1.5 border-b border-slate-200/60 dark:border-white/[0.04] pb-1"
                              >
                                <span className="text-slate-500 dark:text-[#7E8494] truncate">
                                  {isFa ? ans.questionFa : ans.questionEn}
                                </span>
                                <strong
                                  className={`font-semibold whitespace-nowrap ${SAVED_ANSWER_TONE_CLS[ansTone]}`}
                                >
                                  {isFa ? ans.answerFa : ans.answerEn}
                                </strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedEntry(snap)}
                          className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium text-[#5561FF] dark:text-[#7A83FF] hover:bg-indigo-50 dark:hover:bg-[#5561FF]/15 transition-colors cursor-pointer"
                        >
                          {isFa ? 'بارگذاری' : 'Load'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopySavedEntry(snap)}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                        >
                          {copiedSavedId === snap.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>
                            {copiedSavedId === snap.id
                              ? isFa
                                ? 'کپی شد'
                                : 'Copied'
                              : isFa
                                ? 'کپی'
                                : 'Copy'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snap.id)}
                          aria-label={isFa ? 'حذف' : 'Delete'}
                          className="min-h-[32px] px-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================== MONEY MANAGEMENT MODE (OUR OWN CALCULATOR FORMULA) ===================== */}
        {toolMode === 'money' && (
          <div className="max-w-2xl mx-auto space-y-3.5">
            {/* Compact Inputs Card — exact PositionCalculatorSheet engine */}
            <section className="bg-white dark:bg-[#0B0C10] border border-slate-200/85 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 1. Total Capital */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {isFa ? '۱. کل سرمایه ($)' : '1. Capital ($)'}
                    </label>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                      {isFa ? 'موجودی حساب' : 'Account'}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={calcState.capitalStr}
                      onChange={(e) =>
                        setCalcState((p) => ({ ...p, capitalStr: e.target.value }))
                      }
                      placeholder="1000"
                      className="w-full px-3.5 py-2.5 pr-11 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#13151D] border border-slate-200 dark:border-white/[0.09] text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-[#5561FF] transition-colors"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold tracking-wide text-slate-400 dark:text-zinc-500">
                      USD
                    </span>
                  </div>
                </div>

                {/* 2. Risk Per Trade (%) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {isFa ? '۲. ریسک هر معامله (%)' : '2. Risk Per Trade (%)'}
                    </label>
                    <span
                      dir="ltr"
                      className="text-[11px] font-mono-num font-semibold text-rose-600 dark:text-rose-400"
                    >
                      = ${fmtNum(plan.riskAmountUsd, 2)}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={calcState.riskStr}
                      onChange={(e) =>
                        setCalcState((p) => ({ ...p, riskStr: e.target.value }))
                      }
                      placeholder="1"
                      className={`w-full px-3.5 py-2.5 pr-9 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#13151D] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                        effectiveRiskPct >= 100
                          ? 'border-rose-500 focus:border-rose-500'
                          : 'border-slate-200 dark:border-white/[0.09] focus:border-[#5561FF]'
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-zinc-500">
                      %
                    </span>
                  </div>
                </div>

                {/* 3. Custom Leverage */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {isFa ? '۳. لوریج (Leverage)' : '3. Leverage (x)'}
                    </label>
                    <span className="text-[11px] text-amber-600 dark:text-[#E6C884]">
                      {plan.maxSafeLeverage !== null && plan.effectiveSlPercent > 0
                        ? isFa
                          ? `سقف مجاز: ${plan.maxSafeLeverage}x`
                          : `Max safe: ${plan.maxSafeLeverage}x`
                        : isFa
                          ? 'دلخواه'
                          : 'Custom'}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={calcState.leverageStr}
                      onChange={(e) =>
                        setCalcState((p) => ({ ...p, leverageStr: e.target.value }))
                      }
                      placeholder="10"
                      className={`w-full px-3.5 py-2.5 pr-9 text-sm font-mono-num font-bold rounded-xl bg-slate-50 dark:bg-[#13151D] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                        plan.validationError === 'sl_liquidation'
                          ? 'border-rose-500 focus:border-rose-500'
                          : 'border-slate-200 dark:border-white/[0.09] focus:border-[#5561FF]'
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-600 dark:text-[#E6C884]">
                      x
                    </span>
                  </div>
                </div>

                {/* 4. Stop Loss (%) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {isFa ? '۴. استاپ‌لاس (%)' : '4. Stop Loss (%)'}
                    </label>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                      {parsedLeverage > 0
                        ? isFa
                          ? `سقف مجاز در ${parsedLeverage}x: ${plan.maxSafeSlPercent}%`
                          : `Max @ ${parsedLeverage}x: ${plan.maxSafeSlPercent}%`
                        : isFa
                          ? 'فاصله استاپ'
                          : 'SL %'}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={calcState.slPctStr}
                      onChange={(e) =>
                        setCalcState((p) => ({ ...p, slPctStr: e.target.value }))
                      }
                      placeholder="1"
                      className={`w-full px-3.5 py-2.5 pr-9 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#13151D] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                        plan.validationError === 'sl_liquidation'
                          ? 'border-rose-500 focus:border-rose-500'
                          : 'border-slate-200 dark:border-white/[0.09] focus:border-[#5561FF]'
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-zinc-500">
                      %
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Round-Trip Fee Row */}
              <div className="pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  {isFa
                    ? 'کارمزد رفت‌وبرگشت (%) — اختیاری:'
                    : 'Round-trip fee (%) — optional:'}
                </label>
                <div className="relative w-32">
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={calcState.feePctStr}
                    onChange={(e) =>
                      setCalcState((p) => ({ ...p, feePctStr: e.target.value }))
                    }
                    placeholder="0"
                    className="w-full px-3 py-1.5 pr-7 text-xs font-mono-num font-semibold rounded-lg bg-slate-50 dark:bg-[#13151D] border border-slate-200 dark:border-white/[0.09] text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-[#5561FF] transition-colors"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 dark:text-zinc-500">
                    %
                  </span>
                </div>
              </div>

              {plan.highRiskWarning && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  {isFa
                    ? 'هشدار: ریسک بالای ۵٪ در یک معامله پرخطر است.'
                    : 'Caution: Risking over 5% on a single trade is high risk.'}
                </p>
              )}
            </section>

            {/* Validation Error Banner */}
            {!plan.valid && (
              <div className="bg-rose-50 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800/70 rounded-2xl p-3.5 space-y-2.5 text-rose-900 dark:text-rose-200">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold">
                      {plan.validationError === 'sl_liquidation'
                        ? isFa
                          ? `با لوریج ${parsedLeverage}x نمی‌توانید استاپ ${fmtNum(plan.effectiveSlPercent, 2)}% بگذارید!`
                          : `You cannot set a ${fmtNum(plan.effectiveSlPercent, 2)}% Stop Loss with ${parsedLeverage}x leverage!`
                        : plan.validationError === 'risk_over_100'
                          ? isFa
                            ? 'درصد ریسک نمی‌تواند ۱۰۰٪ یا بیشتر از کل سرمایه باشد!'
                            : 'Risk percentage cannot be 100% or higher of your total capital!'
                          : plan.validationError === 'sl_missing'
                            ? isFa
                              ? 'لطفاً درصد استاپ‌لاس معتبر (بزرگ‌تر از صفر) وارد کنید.'
                              : 'Please enter a valid Stop Loss percentage greater than zero.'
                            : isFa
                              ? 'کل سرمایه، درصد ریسک و لوریج باید بزرگ‌تر از صفر باشند.'
                              : 'Capital, Risk %, and Leverage must all be greater than zero.'}
                    </p>
                    {plan.validationError === 'sl_liquidation' && (
                      <p className="opacity-90 leading-relaxed">
                        {isFa
                          ? `در لوریج ${parsedLeverage}x حد لیکوئید شدن حدود ${fmtNum(plan.estLiquidationDistancePct, 2)}% است و معامله قبل از استاپ لیکوئید می‌شود.`
                          : `At ${parsedLeverage}x leverage, isolated liquidation triggers around ${fmtNum(plan.estLiquidationDistancePct, 2)}%, wiping out your margin before Stop Loss.`}
                      </p>
                    )}
                  </div>
                </div>

                {plan.validationError === 'sl_liquidation' && (
                  <div className="flex flex-wrap gap-2">
                    {plan.maxSafeLeverage !== null &&
                      plan.maxSafeLeverage >= 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCalcState((p) => ({
                              ...p,
                              leverageStr: String(plan.maxSafeLeverage),
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                        >
                          {isFa
                            ? `لوریج مجاز: ${plan.maxSafeLeverage}x`
                            : `Use ${plan.maxSafeLeverage}x Leverage`}
                        </button>
                      )}
                    {plan.maxSafeSlPercent > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCalcState((p) => ({
                            ...p,
                            slPctStr: String(plan.maxSafeSlPercent),
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/85 dark:bg-[#222229] hover:bg-white dark:hover:bg-[#2C2C35] text-rose-700 dark:text-rose-200 border border-rose-300 dark:border-rose-700/60 transition-colors cursor-pointer"
                      >
                        {isFa
                          ? `تنظیم استاپ روی ${plan.maxSafeSlPercent}%`
                          : `Set SL to ${plan.maxSafeSlPercent}%`}
                      </button>
                    )}
                  </div>
                )}

                {plan.validationError === 'risk_over_100' && (
                  <button
                    type="button"
                    onClick={() => setCalcState((p) => ({ ...p, riskStr: '1' }))}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                  >
                    {isFa ? 'تنظیم ریسک روی ۱٪' : 'Reset Risk to 1%'}
                  </button>
                )}
              </div>
            )}

            {/* Margin Exceeds Capital Guard */}
            {plan.valid && plan.marginExceedsCapital && (
              <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700/60 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-bold">
                      {isFa
                        ? `مارجین لازم (${formatUsd(plan.marginUsd)}) از کل سرمایه (${formatUsd(plan.capital)}) بیشتر است!`
                        : `Required margin (${formatUsd(plan.marginUsd)}) exceeds capital (${formatUsd(plan.capital)})!`}
                    </p>
                    <p className="opacity-85 text-[11px]">
                      {isFa
                        ? `حداقل لوریج لازم: ${plan.minRequiredLeverage}x`
                        : `Minimum leverage needed: ${plan.minRequiredLeverage}x`}
                    </p>
                  </div>
                </div>
                {plan.minRequiredLeverage !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      setCalcState((p) => ({
                        ...p,
                        leverageStr: String(plan.minRequiredLeverage),
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer shrink-0"
                  >
                    {isFa
                      ? `تنظیم روی ${plan.minRequiredLeverage}x`
                      : `Set ${plan.minRequiredLeverage}x`}
                  </button>
                )}
              </div>
            )}

            {/* Unified 3-Metric Result Strip (Exact Trade Excel Calculator Output) */}
            <section className="bg-white dark:bg-[#0B0C10] border border-slate-200/85 dark:border-white/[0.08] rounded-2xl shadow-sm overflow-hidden">
              <div className="grid grid-cols-1 sm:grid-cols-3">
                {/* 1. Entry Margin (x) */}
                <div
                  className={`flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3.5 border-b sm:border-b-0 sm:border-e border-slate-100 dark:border-white/[0.06] ${
                    plan.valid && plan.marginExceedsCapital
                      ? 'bg-amber-50/70 dark:bg-amber-950/20'
                      : 'bg-amber-500/[0.03] dark:bg-[#E6C884]/[0.035]'
                  }`}
                >
                  <div className="space-y-0.5 sm:space-y-1">
                    <span className="text-[11px] font-bold text-amber-700 dark:text-[#EBD090]">
                      {isFa ? 'مارجین ورودی (x)' : 'Entry Margin (x)'}
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                      {plan.valid
                        ? isFa
                          ? (
                            <>
                              <span dir="ltr" className="inline-block">
                                {fmtNum(plan.capitalUsagePct, 1)}%
                              </span>{' '}
                              سرمایه · آزاد{' '}
                              <span dir="ltr" className="inline-block">
                                {formatUsd(
                                  Math.max(0, plan.remainingFreeCapitalUsd),
                                )}
                              </span>
                            </>
                          )
                          : `${fmtNum(plan.capitalUsagePct, 1)}% cap · Free ${formatUsd(Math.max(0, plan.remainingFreeCapitalUsd))}`
                        : isFa
                          ? 'مبلغ ورود معامله'
                          : 'Trade collateral'}
                    </p>
                  </div>
                  <div className="flex items-center sm:justify-between gap-2 sm:mt-1">
                    <span
                      dir="ltr"
                      className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-white tracking-tight"
                    >
                      {plan.valid ? formatUsd(plan.marginUsd) : '—'}
                    </span>
                    {plan.valid && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyCalc('margin', plan.marginUsd.toFixed(2))
                        }
                        aria-label={isFa ? 'کپی مارجین' : 'Copy margin'}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedCalcKey === 'margin' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Max Loss at Stop */}
                <div className="flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3.5 border-b sm:border-b-0 sm:border-e border-slate-100 dark:border-white/[0.06]">
                  <div className="space-y-0.5 sm:space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Flame
                        className="w-3.5 h-3.5 text-rose-500/85 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        {isFa ? 'حداکثر ضرر در استاپ' : 'Max Loss at SL'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                      {plan.valid
                        ? isFa
                          ? (
                            <>
                              ROE مارجین:{' '}
                              <span dir="ltr" className="inline-block">
                                {fmtNum(plan.roeLossOnMarginPct, 1)}%
                              </span>
                              {plan.estimatedFeeUsd > 0 && (
                                <>
                                  {' '}
                                  · کارمزد{' '}
                                  <span dir="ltr" className="inline-block">
                                    ${fmtNum(plan.estimatedFeeUsd, 2)}
                                  </span>
                                </>
                              )}
                            </>
                          )
                          : `Margin ROE: ${fmtNum(plan.roeLossOnMarginPct, 1)}%${plan.estimatedFeeUsd > 0 ? ` · Fee $${fmtNum(plan.estimatedFeeUsd, 2)}` : ''}`
                        : isFa
                          ? 'سقف ریسک مجاز'
                          : 'Strict risk cap'}
                    </p>
                  </div>
                  <div className="sm:mt-1">
                    <span
                      dir="ltr"
                      className="text-lg sm:text-xl font-extrabold font-mono-num text-rose-600 dark:text-rose-400 tracking-tight"
                    >
                      {plan.valid ? `-${formatUsd(plan.riskAmountUsd)}` : '—'}
                    </span>
                  </div>
                </div>

                {/* 3. Total Position Size */}
                <div className="flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3.5">
                  <div className="space-y-0.5 sm:space-y-1">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-zinc-200 block">
                      {isFa ? 'حجم کل پوزیشن (با لوریج)' : 'Total Position Size'}
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                      {plan.valid
                        ? isFa
                          ? `مارجین × ${plan.leverage}x لوریج`
                          : `Margin × ${plan.leverage}x lev`
                        : isFa
                          ? 'حجم واقعی در بازار'
                          : 'Market exposure'}
                    </p>
                  </div>
                  <div className="flex items-center sm:justify-between gap-2 sm:mt-1">
                    <span
                      dir="ltr"
                      className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-white tracking-tight"
                    >
                      {plan.valid ? formatUsd(plan.notionalSizeUsd) : '—'}
                    </span>
                    {plan.valid && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyCalc(
                            'size',
                            plan.notionalSizeUsd.toFixed(2),
                          )
                        }
                        aria-label={isFa ? 'کپی حجم کل' : 'Copy total size'}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedCalcKey === 'size' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Near-liquidation subtle notice */}
            {plan.valid && plan.liquidationWarningClose && (
              <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-300/75 dark:border-amber-700/50 rounded-xl px-3.5 py-2 flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200">
                <AlertTriangle
                  className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  {isFa
                    ? `نزدیک به حد لیکوئیدی: ${fmtNum(Math.abs(plan.roeLossOnMarginPct), 1)}% مارجین درگیر است (لیکوئیدی حدود ${fmtNum(plan.estLiquidationDistancePct, 2)}%).`
                    : `Close to liquidation: ${fmtNum(Math.abs(plan.roeLossOnMarginPct), 1)}% of margin at risk (liquidation ~${fmtNum(plan.estLiquidationDistancePct, 2)}%).`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================== CREATE / EDIT CHECKLIST MODAL ===================== */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isFa ? 'ویرایشگر چک‌لیست' : 'Checklist Editor'}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setEditorOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111319] border-t sm:border border-slate-200 dark:border-white/[0.09] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                {editingListId
                  ? isFa
                    ? 'ویرایش چک‌لیست'
                    : 'Edit Checklist'
                  : isFa
                    ? 'ساخت چک‌لیست جدید'
                    : 'New Checklist'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-[#989DA8] hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-[#9CA3B2]">
                  {isFa ? 'نام چک‌لیست' : 'Checklist Name'}
                </span>
                <input
                  type="text"
                  value={editorName}
                  onChange={(e) => setEditorName(e.target.value)}
                  placeholder={isFa ? 'مثلاً استراتژی اسکالپ من' : 'e.g. Scalp Setup'}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-[#181B24] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-950 dark:text-white focus:outline-none focus:border-[#5561FF]"
                />
              </label>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-[#9CA3B2]">
                    {isFa ? 'موارد چک‌لیست و گزینه‌ها' : 'Questions & Options'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorQuestions((prev) => [
                        ...prev,
                        {
                          id: makeId('draft'),
                          title: '',
                          optionsText: isFa ? 'بله, خیر' : 'Yes, No',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5561FF] dark:text-[#6B76FF] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isFa ? 'افزودن مورد' : 'Add item'}</span>
                  </button>
                </div>

                {editorQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl bg-slate-50 dark:bg-[#161922] border border-slate-200/80 dark:border-white/[0.07] p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono-num text-slate-400 w-5 text-center">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={q.title}
                        onChange={(e) =>
                          setEditorQuestions((prev) =>
                            prev.map((item) =>
                              item.id === q.id
                                ? { ...item, title: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={isFa ? 'عنوان سوال (مثلاً شکست RSI)' : 'Question title'}
                        className="flex-1 h-9 px-3 rounded-lg bg-white dark:bg-[#0E1016] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-[#5561FF]"
                      />
                      {editorQuestions.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditorQuestions((prev) =>
                              prev.filter((item) => item.id !== q.id),
                            )
                          }
                          className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={q.optionsText}
                      onChange={(e) =>
                        setEditorQuestions((prev) =>
                          prev.map((item) =>
                            item.id === q.id
                              ? { ...item, optionsText: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder={
                        isFa
                          ? 'گزینه‌ها با ویرگول جدا شوند (مثلاً صعودی, رنج, نزولی)'
                          : 'Comma-separated options (e.g. Uptrend, Range, Downtrend)'
                      }
                      className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#0E1016] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-700 dark:text-zinc-300 focus:outline-none focus:border-[#5561FF]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveEditor}
                className="min-h-[40px] px-5 rounded-xl text-xs font-semibold bg-[#5561FF] hover:bg-[#4955F0] text-white cursor-pointer"
              >
                {isFa ? 'ذخیره چک‌لیست' : 'Save Checklist'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
