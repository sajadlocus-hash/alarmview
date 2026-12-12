import {
  AlertTriangle,
  BellPlus,
  Check,
  Edit3,
  GitBranch,
  ImagePlus,
  Megaphone,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AlarmCondition,
  AlarmFrequency,
  AlarmTriggerMode,
  AppLanguage,
  ChartInterval,
  MarketTicker,
  ScenarioBias,
  ScenarioConditionCheck,
  ScenarioDirection,
  ScenarioSessionTag,
  ScenarioStatus,
  TelegramStatus,
  TradeScenario,
  WatchlistAsset,
} from '../../shared/types';
import { formatPrice } from '../lib/format';
import CoinBadge from './CoinBadge';

interface TradeScenariosViewProps {
  lang: AppLanguage;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  tickers: MarketTicker[];
  watchlist: WatchlistAsset[];
  telegramStatus: TelegramStatus | null;
  onCreateAlarm: (input: {
    symbol: string;
    targetPrice: number;
    condition: AlarmCondition;
    triggerMode?: AlarmTriggerMode;
    confirmTimeframe?: ChartInterval;
    frequency: AlarmFrequency;
    note: string;
    currentPrice?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

interface ScenarioDraft {
  symbol: string;
  title: string;
  timeframe: ChartInterval;
  sessionTag: ScenarioSessionTag;
  bias: ScenarioBias;
  status: ScenarioStatus;
  contextNote: string;
  direction: ScenarioDirection;
  ifCondition: string;
  entryPrice: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  checklist: ScenarioConditionCheck[];
  invalidationPrice: string;
  elseCondition: string;
  altDirection: ScenarioDirection | 'wait';
  altEntryPrice: string;
  altStopLoss: string;
  altTakeProfit: string;
  planCPrice: string;
  planCDirection: ScenarioDirection | 'wait';
  planCCondition: string;
  planBTitle: string;
  planCTitle: string;
  planAImage: string;
  planBImage: string;
  planCImage: string;
  executedPlan: 'none' | 'plan_a' | 'plan_b' | 'plan_c';
  reviewNote: string;
}

function emptyDraft(defaultSym = 'BTCUSDT', lang: AppLanguage = 'fa'): ScenarioDraft {
  const base = defaultSym.replace(/USDT$/, '') || 'BTC';
  return {
    symbol: defaultSym,
    title: `${base} ${lang === 'en' ? 'Setup' : 'ستاپ'}`,
    timeframe: '1h',
    sessionTag: 'any',
    bias: 'bullish',
    status: 'planned',
    contextNote: '',
    direction: 'long',
    ifCondition: '',
    entryPrice: '',
    stopLoss: '',
    takeProfit1: '',
    takeProfit2: '',
    checklist: [],
    invalidationPrice: '',
    elseCondition: '',
    altDirection: 'wait',
    altEntryPrice: '',
    altStopLoss: '',
    altTakeProfit: '',
    planCPrice: '',
    planCDirection: 'wait',
    planCCondition: '',
    planBTitle: '',
    planCTitle: '',
    planAImage: '',
    planBImage: '',
    planCImage: '',
    executedPlan: 'none',
    reviewNote: '',
  };
}

function scenarioToDraft(sc: TradeScenario): ScenarioDraft {
  return {
    symbol: sc.symbol,
    title: sc.title,
    timeframe: sc.timeframe,
    sessionTag: sc.sessionTag,
    bias: sc.bias,
    status: sc.status,
    contextNote: sc.contextNote,
    direction: sc.direction,
    ifCondition: sc.ifCondition,
    entryPrice: sc.entryPrice !== null ? String(sc.entryPrice) : '',
    stopLoss: sc.stopLoss !== null ? String(sc.stopLoss) : '',
    takeProfit1: sc.takeProfit1 !== null ? String(sc.takeProfit1) : '',
    takeProfit2: sc.takeProfit2 !== null ? String(sc.takeProfit2) : '',
    checklist: sc.checklist ?? [],
    invalidationPrice: sc.invalidationPrice !== null ? String(sc.invalidationPrice) : '',
    elseCondition: sc.elseCondition,
    altDirection: sc.altDirection,
    altEntryPrice: sc.altEntryPrice !== null ? String(sc.altEntryPrice) : '',
    altStopLoss: sc.altStopLoss !== null ? String(sc.altStopLoss) : '',
    altTakeProfit: sc.altTakeProfit !== null ? String(sc.altTakeProfit) : '',
    planCPrice:
      sc.planCPrice !== undefined && sc.planCPrice !== null ? String(sc.planCPrice) : '',
    planCDirection: sc.planCDirection ?? 'wait',
    planCCondition: sc.planCCondition ?? '',
    planBTitle: sc.planBTitle ?? '',
    planCTitle: sc.planCTitle ?? '',
    planAImage: sc.planAImage ?? '',
    planBImage: sc.planBImage ?? '',
    planCImage: sc.planCImage ?? '',
    executedPlan: sc.executedPlan,
    reviewNote: sc.reviewNote,
  };
}

function parseOptionalNum(val: string): number | null {
  const clean = val.trim().replace(/,/g, '');
  if (!clean) return null;
  const num = Number(clean);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function computeRiskReward(
  entry: number | null,
  sl: number | null,
  tp: number | null,
): { rr: number; riskPct: number; rewardPct: number } | null {
  if (!entry || !sl || !tp || entry <= 0) return null;
  const risk = Math.abs(entry - sl);
  const reward = Math.abs(tp - entry);
  if (risk <= 0 || reward <= 0) return null;
  return {
    rr: reward / risk,
    riskPct: (risk / entry) * 100,
    rewardPct: (reward / entry) * 100,
  };
}

function formatPctDist(fromPrice: number | undefined, target: number | null): string | null {
  if (!fromPrice || fromPrice <= 0 || !target || target <= 0) return null;
  const diff = ((target - fromPrice) / fromPrice) * 100;
  return `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`;
}

let scenariosViewCache: {
  scenarios: TradeScenario[];
  tickers: MarketTicker[];
  channelId: string;
} | null = null;

export default function TradeScenariosView({
  lang,
  authHeaders,
  tickers,
  watchlist,
  telegramStatus,
  onCreateAlarm,
}: TradeScenariosViewProps) {
  const [scenarios, setScenarios] = useState<TradeScenario[]>(
    () => scenariosViewCache?.scenarios ?? [],
  );
  const [scenarioTickers, setScenarioTickers] = useState<MarketTicker[]>(
    () => scenariosViewCache?.tickers ?? [],
  );
  const [channelId, setChannelId] = useState<string>(
    () => scenariosViewCache?.channelId ?? '',
  );
  const [channelInput, setChannelInput] = useState<string>(
    () => scenariosViewCache?.channelId ?? '',
  );
  const [channelPanelOpen, setChannelPanelOpen] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [loading, setLoading] = useState(() => scenariosViewCache === null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ScenarioDraft>(() =>
    emptyDraft(watchlist[0]?.symbol || 'BTCUSDT', lang),
  );
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sendingTarget, setSendingTarget] = useState<{
    id: string;
    target: 'dm' | 'channel';
  } | null>(null);
  const [alarmBusyKey, setAlarmBusyKey] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const compressImageFileToDataUrl = useCallback(async (file: File): Promise<string> => {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Invalid image file'));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image format'));
      el.src = rawDataUrl;
    });

    const maxDim = 1400;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', 0.85);
    if (webp.startsWith('data:image/webp') && webp.length < 1_600_000) {
      return webp;
    }
    return canvas.toDataURL('image/jpeg', 0.84);
  }, []);

  const handlePlanImageFile = useCallback(
    async (planKey: 'planAImage' | 'planBImage' | 'planCImage', file: File | null | undefined) => {
      if (!file || !file.type.startsWith('image/')) return;
      try {
        const compressed = await compressImageFileToDataUrl(file);
        setDraft((prev) => ({ ...prev, [planKey]: compressed }));
      } catch {
        setModalError(
          lang === 'en' ? 'Failed to process selected image.' : 'پردازش عکس انتخاب‌شده ناموفق بود.',
        );
      }
    },
    [compressImageFileToDataUrl, lang],
  );

  const handlePlanPaste = useCallback(
    (
      planKey: 'planAImage' | 'planBImage' | 'planCImage',
      e: React.ClipboardEvent<HTMLTextAreaElement>,
    ) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handlePlanImageFile(planKey, file);
            break;
          }
        }
      }
    },
    [handlePlanImageFile],
  );

  const fetchScenarios = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch('/api/scenarios', { headers: authHeaders(), signal });
        if (!res.ok || signal?.aborted) return;
        const data = (await res.json()) as {
          scenarios: TradeScenario[];
          tickers: MarketTicker[];
          channelId?: string;
        };
        const nextScenarios = data.scenarios ?? [];
        const nextTickers = data.tickers ?? [];
        const nextChannelId = typeof data.channelId === 'string' ? data.channelId : '';
        scenariosViewCache = {
          scenarios: nextScenarios,
          tickers: nextTickers,
          channelId: nextChannelId,
        };
        setScenarios(nextScenarios);
        setScenarioTickers(nextTickers);
        setChannelId(nextChannelId);
        setChannelInput(nextChannelId);
      } catch {
        // Keep cache on transient error
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authHeaders],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchScenarios(controller.signal);
    return () => controller.abort();
  }, [fetchScenarios]);

  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const tk of scenarioTickers) map.set(tk.symbol, tk);
    for (const tk of tickers) map.set(tk.symbol, tk);
    return map;
  }, [scenarioTickers, tickers]);

  // Ensure live price is fetched for active draft symbol if not in tickerMap
  useEffect(() => {
    if (!editorOpen || !draft.symbol || tickerMap.has(draft.symbol)) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/portfolios/quote-prices', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ symbols: [draft.symbol] }),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { tickers?: MarketTicker[] };
        if (!cancelled && data.tickers?.length) {
          setScenarioTickers((prev) => {
            const next = new Map(prev.map((t) => [t.symbol, t]));
            for (const tk of data.tickers!) next.set(tk.symbol, tk);
            return Array.from(next.values());
          });
        }
      } catch {
        // Optional live quote
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authHeaders, draft.symbol, editorOpen, tickerMap]);

  const openNewModal = () => {
    setEditingId(null);
    setDraft(emptyDraft(watchlist[0]?.symbol || 'BTCUSDT', lang));
    setModalError(null);
    setEditorOpen(true);
  };

  const openEditModal = (sc: TradeScenario) => {
    setEditingId(sc.id);
    setDraft(scenarioToDraft(sc));
    setModalError(null);
    setEditorOpen(true);
  };

  const handleSaveChannel = async (explicitValue?: string) => {
    if (savingChannel) return;
    setSavingChannel(true);
    setBannerMsg(null);
    const val = explicitValue !== undefined ? explicitValue : channelInput;
    try {
      const res = await fetch('/api/scenarios/channel', {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ channelId: val }),
      });
      const data = (await res.json()) as { channelId?: string; error?: string };
      if (!res.ok) {
        setBannerMsg({
          type: 'err',
          text:
            data.error ||
            (lang === 'en' ? 'Failed to save channel.' : 'ذخیره کانال ناموفق بود.'),
        });
        return;
      }
      const next = data.channelId ?? '';
      setChannelId(next);
      setChannelInput(next);
      if (scenariosViewCache) {
        scenariosViewCache = { ...scenariosViewCache, channelId: next };
      }
      setChannelPanelOpen(false);
      setBannerMsg({
        type: 'ok',
        text: next
          ? lang === 'en'
            ? `Telegram channel ${next} saved.`
            : `کانال تلگرام ${next} ذخیره شد.`
          : lang === 'en'
            ? 'Telegram channel cleared.'
            : 'کانال تلگرام پاک شد.',
      });
    } catch {
      setBannerMsg({
        type: 'err',
        text: lang === 'en' ? 'Network error saving channel.' : 'خطای ارتباط با سرور.',
      });
    } finally {
      setSavingChannel(false);
    }
  };

  const handleSaveModal = async () => {
    if (saving) return;
    setSaving(true);
    setModalError(null);

    const payload = {
      symbol: draft.symbol,
      baseAsset: draft.symbol.replace(/USDT$/, ''),
      title:
        draft.title.trim() ||
        `${draft.symbol.replace(/USDT$/, '')} ${lang === 'en' ? 'Setup' : 'ستاپ'}`,
      timeframe: draft.timeframe,
      sessionTag: draft.sessionTag,
      bias: draft.bias,
      status: draft.status,
      contextNote: draft.contextNote,
      direction: draft.direction,
      ifCondition: draft.ifCondition,
      entryPrice: parseOptionalNum(draft.entryPrice),
      stopLoss: parseOptionalNum(draft.stopLoss),
      takeProfit1: parseOptionalNum(draft.takeProfit1),
      takeProfit2: parseOptionalNum(draft.takeProfit2),
      checklist: draft.checklist,
      invalidationPrice: parseOptionalNum(draft.invalidationPrice),
      elseCondition: draft.elseCondition,
      altDirection: draft.altDirection,
      altEntryPrice: parseOptionalNum(draft.altEntryPrice),
      altStopLoss: parseOptionalNum(draft.altStopLoss),
      altTakeProfit: parseOptionalNum(draft.altTakeProfit),
      planCPrice: parseOptionalNum(draft.planCPrice),
      planCDirection: draft.planCDirection,
      planCCondition: draft.planCCondition,
      planBTitle: draft.planBTitle.trim(),
      planCTitle: draft.planCTitle.trim(),
      planAImage: draft.planAImage,
      planBImage: draft.planBImage,
      planCImage: draft.planCImage,
      executedPlan: draft.executedPlan,
      reviewNote: draft.reviewNote,
    };

    try {
      const url = editingId ? `/api/scenarios/${encodeURIComponent(editingId)}` : '/api/scenarios';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { scenarios?: TradeScenario[]; error?: string };
      if (!res.ok) {
        setModalError(
          data.error ||
            (lang === 'en' ? 'Failed to save scenario.' : 'خطا در ذخیره سناریو.'),
        );
        return;
      }
      if (data.scenarios) setScenarios(data.scenarios);
      setEditorOpen(false);
      void fetchScenarios();
    } catch {
      setModalError(lang === 'en' ? 'Network error.' : 'خطای ارتباط با سرور.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/scenarios/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = (await res.json()) as { scenarios?: TradeScenario[] };
      if (res.ok && data.scenarios) {
        setScenarios(data.scenarios);
        setConfirmDeleteId(null);
      }
    } catch {
      // Ignore
    }
  };

  const handleToggleCardCheck = async (sc: TradeScenario, checkId: string) => {
    const nextList = sc.checklist.map((c) =>
      c.id === checkId ? { ...c, met: !c.met } : c,
    );
    setScenarios((prev) =>
      prev.map((s) => (s.id === sc.id ? { ...s, checklist: nextList } : s)),
    );
    try {
      await fetch(`/api/scenarios/${encodeURIComponent(sc.id)}`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ checklist: nextList }),
      });
    } catch {
      // Ignore
    }
  };

  const handleQuickAlarm = async (
    sc: TradeScenario,
    kind: 'entry' | 'invalidation',
    targetPrice: number,
  ) => {
    const key = `${sc.id}-${kind}`;
    setAlarmBusyKey(key);
    setBannerMsg(null);
    const livePrice = tickerMap.get(sc.symbol)?.price ?? targetPrice;
    const condition: AlarmCondition = targetPrice >= livePrice ? 'above' : 'below';
    const note =
      kind === 'entry'
        ? `${sc.title} · Entry`
        : `${sc.title} · ${lang === 'en' ? 'Invalidation' : 'سطح ابطال'}`;
    try {
      const res = await onCreateAlarm({
        symbol: sc.symbol,
        targetPrice,
        condition,
        triggerMode: 'instant',
        frequency: 'once',
        note,
        currentPrice: livePrice,
      });
      if (res.ok) {
        setBannerMsg({
          type: 'ok',
          text:
            lang === 'en'
              ? `Alarm set for ${sc.baseAsset} @ $${formatPrice(targetPrice)}`
              : `آلارم ${sc.baseAsset} روی $${formatPrice(targetPrice)} ثبت شد.`,
        });
      } else {
        setBannerMsg({
          type: 'err',
          text: res.error || (lang === 'en' ? 'Failed to set alarm.' : 'ثبت آلارم ناموفق بود.'),
        });
      }
    } finally {
      setAlarmBusyKey(null);
    }
  };

  const handleSendTelegram = async (sc: TradeScenario, target: 'dm' | 'channel') => {
    if (target === 'channel' && !channelId.trim()) {
      setChannelPanelOpen(true);
      setBannerMsg({
        type: 'err',
        text:
          lang === 'en'
            ? 'Set your Telegram channel ID or @username first and make the bot an Admin.'
            : 'ابتدا آیدی یا یوزرنیم کانال را تنظیم کنید و ربات را در کانال ادمین کنید.',
      });
      return;
    }

    setSendingTarget({ id: sc.id, target });
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/scenarios/${encodeURIComponent(sc.id)}/send-telegram`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ target }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg({
          type: 'err',
          text:
            data.error ||
            (lang === 'en' ? 'Telegram delivery failed.' : 'ارسال به تلگرام ناموفق بود.'),
        });
      } else {
        setBannerMsg({
          type: 'ok',
          text:
            target === 'channel'
              ? lang === 'en'
                ? `Scenario "${sc.title}" sent to channel ${channelId}.`
                : `سناریوی «${sc.title}» با موفقیت به کانال ${channelId} ارسال شد.`
              : lang === 'en'
                ? `Scenario "${sc.title}" sent to your Telegram DM.`
                : `سناریوی «${sc.title}» با موفقیت به پی‌وی تلگرام شما ارسال شد.`,
        });
      }
    } catch {
      setBannerMsg({
        type: 'err',
        text: lang === 'en' ? 'Network error sending Telegram.' : 'خطای ارتباط با سرور.',
      });
    } finally {
      setSendingTarget(null);
    }
  };

  const sessionTagLabel = (tag: ScenarioSessionTag) => {
    const map: Record<ScenarioSessionTag, { fa: string; en: string }> = {
      any: { fa: 'همه سشن‌ها', en: 'Any Session' },
      asia: { fa: 'سشن آسیا', en: 'Asia' },
      london: { fa: 'سشن لندن', en: 'London' },
      new_york: { fa: 'سشن نیویورک', en: 'New York' },
      overlap: { fa: 'هم‌پوشانی لندن-NY', en: 'LDN-NY Overlap' },
    };
    return lang === 'en' ? map[tag].en : map[tag].fa;
  };

  return (
    <div className="animate-view-enter max-w-[1280px] mx-auto w-full px-3 sm:px-6 py-4 space-y-4">
      {/* Header + Channel Settings */}
      <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/12 border border-indigo-500/25 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <GitBranch className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-[#F4F4F5]">
                {lang === 'en'
                  ? 'Trade Scenario Planner'
                  : 'سناریونویسی معاملاتی'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChannelPanelOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                channelId
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-slate-200 dark:border-white/[0.1] bg-slate-100/80 dark:bg-white/[0.05] text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.09]'
              }`}
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>
                {channelId
                  ? lang === 'en'
                    ? `Channel (${channelId})`
                    : `کانال (${channelId})`
                  : lang === 'en'
                    ? 'Set Channel'
                    : 'تنظیم کانال'}
              </span>
            </button>

            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {lang === 'en' ? 'New Scenario' : 'سناریوی جدید'}
            </button>
          </div>
        </div>

        {channelPanelOpen && (
          <div className="rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {lang === 'en'
                    ? 'Telegram Channel for Scenarios'
                    : 'تنظیم کانال تلگرام برای ارسال سناریوها'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChannelPanelOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label={lang === 'en' ? 'Close' : 'بستن'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-[#989DA8] leading-relaxed">
              {lang === 'en'
                ? 'First add the bot as an Admin (with permission to post messages) in your Telegram channel, then enter your @channel_username or numeric ID (-100...) below.'
                : 'ابتدا ربات را در کانال تلگرام خود ادمین (Admin) با دسترسی ارسال پیام کنید، سپس یوزرنیم کانال (مثلاً ‎@my_channel) یا آیدی عددی (مثلاً ‎-1001234567890) را وارد و ذخیره کنید.'}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveChannel();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                dir="ltr"
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                placeholder="@my_channel or -1001234567890"
                className="flex-1 min-w-[210px] rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={savingChannel}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingChannel
                  ? '...'
                  : lang === 'en'
                    ? 'Save Channel'
                    : 'ذخیره کانال'}
              </button>
              {channelId && (
                <button
                  type="button"
                  disabled={savingChannel}
                  onClick={() => void handleSaveChannel('')}
                  className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {lang === 'en' ? 'Remove' : 'حذف کانال'}
                </button>
              )}
            </form>
          </div>
        )}
      </section>

      {bannerMsg && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-medium border ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {bannerMsg.text}
        </div>
      )}

      {/* Scenario Cards */}
      {loading ? (
        <div className="py-14 flex justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-slate-300 dark:border-zinc-700 border-t-indigo-500 animate-spin" />
        </div>
      ) : scenarios.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {scenarios.map((sc) => {
            const livePrice = tickerMap.get(sc.symbol)?.price;
            const rrInfo = computeRiskReward(sc.entryPrice, sc.stopLoss, sc.takeProfit1);
            const entryDist = formatPctDist(livePrice, sc.entryPrice);
            const invDist = formatPctDist(livePrice, sc.invalidationPrice);
            const doneChecks = sc.checklist.filter((c) => c.met).length;

            return (
              <article
                key={sc.id}
                className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-3.5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Scenario Title Section */}
                  <div className="rounded-xl bg-indigo-500/[0.04] dark:bg-indigo-500/[0.06] border border-indigo-500/20 px-3.5 py-2.5 space-y-0.5">
                    <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                      {lang === 'en' ? 'Scenario Title' : 'عنوان سناریو'}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5] break-words">
                      {sc.title}
                    </h3>
                  </div>

                  {/* Context Note */}
                  {sc.contextNote && (
                    <p className="text-xs text-slate-600 dark:text-[#989DA8] leading-relaxed bg-slate-50/80 dark:bg-[#0D0E12] rounded-xl px-3 py-2 border border-slate-200/70 dark:border-white/[0.05]">
                      {sc.contextNote}
                    </p>
                  )}

                  {/* Plan A Box */}
                  <div className="rounded-xl bg-emerald-500/[0.04] dark:bg-emerald-500/[0.05] border border-emerald-500/20 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {lang === 'en' ? 'PLAN A · IF Triggered' : 'پلن A · اگر شرط ورود تایید شد'}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] font-mono-num" dir="ltr">
                        <span className="text-slate-500 dark:text-[#8E8E93]">
                          {sessionTagLabel(sc.sessionTag)}
                        </span>
                        {rrInfo && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                            R:R 1:{rrInfo.rr.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>

                    {sc.ifCondition && (
                      <p className="text-xs text-slate-800 dark:text-zinc-200 leading-relaxed">
                        {sc.ifCondition}
                      </p>
                    )}

                    {sc.planAImage && (
                      <button
                        type="button"
                        onClick={() => setPreviewImage(sc.planAImage!)}
                        className="group relative block w-full overflow-hidden rounded-xl border border-emerald-500/20 bg-black/20 cursor-pointer"
                      >
                        <img
                          src={sc.planAImage}
                          alt="Plan A"
                          className="w-full max-h-44 object-cover"
                        />
                        <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[10px] text-white opacity-90 group-hover:opacity-100">
                          <ZoomIn className="w-3 h-3" />
                          {lang === 'en' ? 'Zoom' : 'بزرگ‌نمایی'}
                        </span>
                      </button>
                    )}

                    {(sc.entryPrice || sc.stopLoss || sc.takeProfit1 || sc.takeProfit2) && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1" dir="ltr">
                        <div className="rounded-lg bg-white/80 dark:bg-[#0D0E12] border border-slate-200/70 dark:border-white/[0.06] px-2.5 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {lang === 'en' ? 'Entry' : 'نقطه ورود'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                            {sc.entryPrice ? `$${formatPrice(sc.entryPrice)}` : '—'}
                          </div>
                          {entryDist && (
                            <div className="text-[10px] font-mono-num text-indigo-500">{entryDist}</div>
                          )}
                        </div>
                        <div className="rounded-lg bg-white/80 dark:bg-[#0D0E12] border border-slate-200/70 dark:border-white/[0.06] px-2.5 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {lang === 'en' ? 'Stop Loss' : 'حد ضرر'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {sc.stopLoss ? `$${formatPrice(sc.stopLoss)}` : '—'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/80 dark:bg-[#0D0E12] border border-slate-200/70 dark:border-white/[0.06] px-2.5 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {lang === 'en' ? 'TP 1' : 'تارگت ۱'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {sc.takeProfit1 ? `$${formatPrice(sc.takeProfit1)}` : '—'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/80 dark:bg-[#0D0E12] border border-slate-200/70 dark:border-white/[0.06] px-2.5 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {lang === 'en' ? 'TP 2' : 'تارگت ۲'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {sc.takeProfit2 ? `$${formatPrice(sc.takeProfit2)}` : '—'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Plan B */}
                  {(sc.planBTitle || sc.invalidationPrice || sc.elseCondition || sc.planBImage) && (
                    <div className="rounded-xl bg-amber-500/[0.04] dark:bg-amber-500/[0.05] border border-amber-500/20 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {lang === 'en' ? 'Plan B' : 'پلن B'}
                          {sc.planBTitle ? ` · ${sc.planBTitle}` : ''}
                        </span>
                        {sc.invalidationPrice && (
                          <span className="font-mono-num text-[11px] font-bold text-rose-600 dark:text-rose-400" dir="ltr">
                            ${formatPrice(sc.invalidationPrice)} {invDist ? `(${invDist})` : ''}
                          </span>
                        )}
                      </div>
                      {sc.elseCondition && (
                        <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                          {sc.elseCondition}
                        </p>
                      )}
                      {sc.planBImage && (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(sc.planBImage!)}
                          className="group relative block w-full overflow-hidden rounded-xl border border-amber-500/20 bg-black/20 cursor-pointer"
                        >
                          <img
                            src={sc.planBImage}
                            alt="Plan B"
                            className="w-full max-h-44 object-cover"
                          />
                          <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[10px] text-white opacity-90 group-hover:opacity-100">
                            <ZoomIn className="w-3 h-3" />
                            {lang === 'en' ? 'Zoom' : 'بزرگ‌نمایی'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Plan C */}
                  {(sc.planCTitle || sc.planCPrice || sc.planCCondition || sc.planCImage) && (
                    <div className="rounded-xl bg-sky-500/[0.04] dark:bg-sky-500/[0.05] border border-sky-500/20 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {lang === 'en' ? 'Plan C' : 'پلن C'}
                          {sc.planCTitle ? ` · ${sc.planCTitle}` : ''}
                        </span>
                        {sc.planCPrice && (
                          <span className="font-mono-num text-[11px] font-bold text-sky-600 dark:text-sky-300" dir="ltr">
                            ${formatPrice(sc.planCPrice)}
                          </span>
                        )}
                      </div>
                      {sc.planCCondition && (
                        <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                          {sc.planCCondition}
                        </p>
                      )}
                      {sc.planCImage && (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(sc.planCImage!)}
                          className="group relative block w-full overflow-hidden rounded-xl border border-sky-500/20 bg-black/20 cursor-pointer"
                        >
                          <img
                            src={sc.planCImage}
                            alt="Plan C"
                            className="w-full max-h-44 object-cover"
                          />
                          <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[10px] text-white opacity-90 group-hover:opacity-100">
                            <ZoomIn className="w-3 h-3" />
                            {lang === 'en' ? 'Zoom' : 'بزرگ‌نمایی'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Inline Condition Checklist */}
                  {sc.checklist.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8E8E93]">
                        <span>{lang === 'en' ? 'Confirmation Conditions' : 'شروط تایید قبل از ورود'}</span>
                        <span className="font-mono-num font-semibold">
                          {doneChecks}/{sc.checklist.length}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sc.checklist.map((chk) => (
                          <button
                            key={chk.id}
                            type="button"
                            onClick={() => void handleToggleCardCheck(sc, chk.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                              chk.met
                                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-50 dark:bg-[#0D0E12] border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                chk.met ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-400/60'
                              }`}
                            >
                              {chk.met && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                            </span>
                            {chk.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sc.entryPrice && (
                      <button
                        type="button"
                        disabled={alarmBusyKey === `${sc.id}-entry`}
                        onClick={() => void handleQuickAlarm(sc, 'entry', sc.entryPrice!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      >
                        <BellPlus className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Alert Entry' : 'آلارم ورود'}
                      </button>
                    )}

                    {sc.invalidationPrice && (
                      <button
                        type="button"
                        disabled={alarmBusyKey === `${sc.id}-invalidation`}
                        onClick={() =>
                          void handleQuickAlarm(sc, 'invalidation', sc.invalidationPrice!)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Alert Invalid' : 'آلارم ابطال'}
                      </button>
                    )}

                    {telegramStatus?.configured && (
                      <>
                        <button
                          type="button"
                          disabled={sendingTarget !== null}
                          onClick={() => void handleSendTelegram(sc, 'dm')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingTarget?.id === sc.id && sendingTarget.target === 'dm'
                            ? '...'
                            : lang === 'en'
                              ? 'Telegram'
                              : 'تلگرام'}
                        </button>

                        <button
                          type="button"
                          disabled={sendingTarget !== null}
                          onClick={() => void handleSendTelegram(sc, 'channel')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          <Megaphone className="w-3.5 h-3.5" />
                          {sendingTarget?.id === sc.id && sendingTarget.target === 'channel'
                            ? '...'
                            : lang === 'en'
                              ? 'Channel'
                              : 'ارسال به کانال'}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(sc)}
                      title={lang === 'en' ? 'Edit' : 'ویرایش'}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === sc.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDelete(sc.id)}
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {lang === 'en' ? 'Confirm' : 'حذف نهایی'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(sc.id)}
                        title={lang === 'en' ? 'Delete' : 'حذف'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Scenario Create / Edit Modal */}
      {editorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col">
              <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <CoinBadge baseAsset={draft.symbol.replace(/USDT$/, '')} size="sm" />
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5]">
                      {editingId
                        ? lang === 'en'
                          ? 'Edit Trade Scenario'
                          : 'ویرایش سناریوی معاملاتی'
                        : lang === 'en'
                          ? 'New If–Then Trade Scenario'
                          : 'ساخت سناریوی معاملاتی جدید'}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 sm:p-4 space-y-2.5 overflow-y-auto">
                {modalError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-300">
                    {modalError}
                  </div>
                )}

                {/* Row 1: Plan A (Label + Title + Image Upload on Right, Main Text on Left) */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
                  <div className="sm:col-span-4 rounded-2xl bg-emerald-500/[0.04] border border-emerald-500/25 p-2.5 space-y-2 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          {lang === 'en' ? 'Plan A' : 'پلن A'}
                        </span>
                      </div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                        {lang === 'en' ? 'Scenario Title' : 'عنوان سناریو'}
                      </label>
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                        placeholder={
                          lang === 'en'
                            ? 'e.g. BTC Sweep -> Long'
                            : 'مثلاً: ستاپ بیت‌کوین برای امروز'
                        }
                        className="w-full rounded-xl bg-white dark:bg-[#0D0E12] border border-slate-200 dark:border-white/[0.08] px-3 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </div>

                    <div className="pt-1">
                      {draft.planAImage ? (
                        <div className="relative rounded-xl overflow-hidden border border-emerald-500/30 bg-black/20">
                          <img
                            src={draft.planAImage}
                            alt="Plan A"
                            onClick={() => setPreviewImage(draft.planAImage)}
                            className="w-full h-20 object-cover cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, planAImage: '' }))}
                            className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            title={lang === 'en' ? 'Remove image' : 'حذف عکس'}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/[0.05] hover:bg-emerald-500/[0.1] text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{lang === 'en' ? 'Upload Image' : 'آپلود عکس پلن A'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handlePlanImageFile('planAImage', file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-8 flex">
                    <textarea
                      rows={4}
                      value={draft.ifCondition}
                      onChange={(e) => setDraft((d) => ({ ...d, ifCondition: e.target.value }))}
                      onPaste={(e) => handlePlanPaste('planAImage', e)}
                      placeholder={
                        lang === 'en'
                          ? 'Plan A condition or scenario (you can also paste a chart image here)...'
                          : 'شرط ورود یا شرح سناریوی پلن A را بنویسید (امکان Paste عکس هم فعال است)...'
                      }
                      className="w-full h-full min-h-[112px] rounded-2xl bg-emerald-500/[0.04] border border-emerald-500/25 p-3 text-xs leading-relaxed text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                {/* Row 2: Plan B (Label + Title + Image Upload on Right, Plan B Text on Left) */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
                  <div className="sm:col-span-4 rounded-2xl bg-amber-500/[0.04] border border-amber-500/20 p-2.5 space-y-2 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                        {lang === 'en' ? 'Plan B' : 'پلن B'}
                      </div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                        {lang === 'en' ? 'Scenario Title' : 'عنوان سناریو'}
                      </label>
                      <input
                        type="text"
                        value={draft.planBTitle}
                        onChange={(e) => setDraft((d) => ({ ...d, planBTitle: e.target.value }))}
                        placeholder={
                          lang === 'en'
                            ? 'Plan B title...'
                            : 'مثلاً: سناریوی جایگزین...'
                        }
                        className="w-full rounded-xl bg-white dark:bg-[#0D0E12] border border-slate-200 dark:border-white/[0.08] px-3 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                    <div className="pt-1">
                      {draft.planBImage ? (
                        <div className="relative rounded-xl overflow-hidden border border-amber-500/30 bg-black/20">
                          <img
                            src={draft.planBImage}
                            alt="Plan B"
                            onClick={() => setPreviewImage(draft.planBImage)}
                            className="w-full h-20 object-cover cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, planBImage: '' }))}
                            className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            title={lang === 'en' ? 'Remove image' : 'حذف عکس'}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2.5 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/[0.05] hover:bg-amber-500/[0.1] text-amber-700 dark:text-amber-300 text-[11px] font-semibold cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{lang === 'en' ? 'Upload Image' : 'آپلود عکس پلن B'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handlePlanImageFile('planBImage', file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-8 flex">
                    <textarea
                      rows={4}
                      value={draft.elseCondition}
                      onChange={(e) => setDraft((d) => ({ ...d, elseCondition: e.target.value }))}
                      onPaste={(e) => handlePlanPaste('planBImage', e)}
                      placeholder={
                        lang === 'en'
                          ? 'Plan B condition or alternative setup...'
                          : 'اگر پلن A نقض شد یا شرط جایگزین رخ داد، شرح پلن B را بنویسید...'
                      }
                      className="w-full h-full min-h-[112px] rounded-2xl bg-amber-500/[0.04] border border-amber-500/20 p-2.5 text-xs leading-relaxed text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                {/* Row 3: Plan C (Label + Title + Image Upload on Right, Plan C Text on Left) */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
                  <div className="sm:col-span-4 rounded-2xl bg-sky-500/[0.04] border border-sky-500/20 p-2.5 space-y-2 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-sky-700 dark:text-sky-300">
                        {lang === 'en' ? 'Plan C' : 'پلن C'}
                      </div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                        {lang === 'en' ? 'Scenario Title' : 'عنوان سناریو'}
                      </label>
                      <input
                        type="text"
                        value={draft.planCTitle}
                        onChange={(e) => setDraft((d) => ({ ...d, planCTitle: e.target.value }))}
                        placeholder={
                          lang === 'en'
                            ? 'Plan C title...'
                            : 'مثلاً: سناریوی سوم...'
                        }
                        className="w-full rounded-xl bg-white dark:bg-[#0D0E12] border border-slate-200 dark:border-white/[0.08] px-3 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                    <div className="pt-1">
                      {draft.planCImage ? (
                        <div className="relative rounded-xl overflow-hidden border border-sky-500/30 bg-black/20">
                          <img
                            src={draft.planCImage}
                            alt="Plan C"
                            onClick={() => setPreviewImage(draft.planCImage)}
                            className="w-full h-20 object-cover cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, planCImage: '' }))}
                            className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            title={lang === 'en' ? 'Remove image' : 'حذف عکس'}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2.5 rounded-xl border border-dashed border-sky-500/40 bg-sky-500/[0.05] hover:bg-sky-500/[0.1] text-sky-700 dark:text-sky-300 text-[11px] font-semibold cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{lang === 'en' ? 'Upload Image' : 'آپلود عکس پلن C'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handlePlanImageFile('planCImage', file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-8 flex">
                    <textarea
                      rows={3}
                      value={draft.planCCondition}
                      onChange={(e) => setDraft((d) => ({ ...d, planCCondition: e.target.value }))}
                      onPaste={(e) => handlePlanPaste('planCImage', e)}
                      placeholder={
                        lang === 'en'
                          ? 'Plan C condition or backup scenario...'
                          : 'شرط و توضیح سناریوی پلن C را بنویسید...'
                      }
                      className="w-full h-full min-h-[88px] rounded-2xl bg-sky-500/[0.04] border border-sky-500/20 p-2.5 text-xs leading-relaxed text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                {/* Post-Trade Review Note */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {lang === 'en' ? 'Post-Trade Review Note' : 'یادداشت بازبینی بعد از معامله'}
                  </label>
                  <input
                    type="text"
                    value={draft.reviewNote}
                    onChange={(e) => setDraft((d) => ({ ...d, reviewNote: e.target.value }))}
                    placeholder={
                      lang === 'en' ? 'Lesson learned from execution...' : 'نکته و درس این معامله...'
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#0D0E12] border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-[#0D0E12]">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer"
                >
                  {lang === 'en' ? 'Cancel' : 'انصراف'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveModal()}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving
                    ? lang === 'en'
                      ? 'Saving...'
                      : 'در حال ذخیره...'
                    : editingId
                      ? lang === 'en'
                        ? 'Save Changes'
                        : 'ذخیره تغییرات'
                      : lang === 'en'
                        ? 'Create Scenario'
                        : 'ثبت سناریو'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Fullscreen Image Lightbox */}
      {previewImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute top-4 end-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewImage}
              alt="Scenario Preview"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[88dvh] rounded-2xl border border-white/15 shadow-2xl object-contain"
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
