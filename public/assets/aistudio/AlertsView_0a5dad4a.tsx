import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCircle2,
  LineChart,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';
import type { AlertColor, PriceAlertRecord } from '../types/trading';

interface AlertsViewProps {
  lang: Lang;
  user: User | null;
  telegramChatId: string;
  onSignIn: () => Promise<void>;
  onOpenChartSymbol?: (symbol: string) => void;
}

type BoardViewMode = 'board' | 'long' | 'short' | 'all' | 'hit';
type CombinedSubFilter = 'both' | 'hit' | 'all';

const PRESET_COINS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'TONUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'ADAUSDT',
  'LINKUSDT',
];

const COLOR_SWATCH: Record<AlertColor, { dot: string; labelClass: string }> = {
  red: { dot: 'bg-rose-500', labelClass: 'text-rose-600 dark:text-rose-400' },
  green: { dot: 'bg-emerald-500', labelClass: 'text-emerald-600 dark:text-emerald-400' },
  blue: { dot: 'bg-sky-500', labelClass: 'text-sky-600 dark:text-sky-400' },
  amber: { dot: 'bg-amber-400', labelClass: 'text-amber-600 dark:text-amber-400' },
};

function fmtPrice(v: number): string {
  if (!Number.isFinite(v)) return '0';
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (v >= 1) return v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return v.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function getEffectiveDirection(alert: PriceAlertRecord): 'LONG' | 'SHORT' {
  if (alert.direction === 'LONG' || alert.direction === 'SHORT') return alert.direction;
  return alert.condition === 'above' ? 'LONG' : 'SHORT';
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  lang,
  user,
  telegramChatId,
  onSignIn,
  onOpenChartSymbol,
}) => {
  const t = TEXT[lang].alertsView;

  const [alerts, setAlerts] = useState<PriceAlertRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<BoardViewMode>('board');
  const [combinedFilter, setCombinedFilter] = useState<CombinedSubFilter>('both');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [symbolInput, setSymbolInput] = useState('BTCUSDT');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [targetPrice, setTargetPrice] = useState('');
  const [color, setColor] = useState<AlertColor>('green');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live quotes map for selected symbol & all alert symbols
  const [quotes, setQuotes] = useState<Record<string, { price: number; source: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const loadedOnceRef = useRef(false);

  const normalizedFormSymbol = useMemo(() => {
    const clean = symbolInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return symbol;
    if (clean.endsWith('USDT') || clean.endsWith('USDC')) return clean;
    return `${clean}USDT`;
  }, [symbolInput, symbol]);

  const formLiveQuote = quotes[normalizedFormSymbol] || quotes[symbol] || null;

  const loadAlerts = useCallback(async () => {
    if (!user) {
      setAlerts([]);
      loadedOnceRef.current = false;
      return;
    }
    if (!loadedOnceRef.current) setLoading(true);
    try {
      const token = await user.getIdToken();
      const chatParam = telegramChatId.trim()
        ? `?chatId=${encodeURIComponent(telegramChatId.trim())}`
        : '';
      const res = await fetch(`/api/alerts${chatParam}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { alerts?: PriceAlertRecord[] };
        setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
        loadedOnceRef.current = true;
      }
    } catch {
      // ignore transient poll error
    } finally {
      setLoading(false);
    }
  }, [user, telegramChatId]);

  const loadBatchQuotes = useCallback(async () => {
    const syms = new Set<string>([normalizedFormSymbol]);
    for (const a of alerts) {
      syms.add(a.symbol.toUpperCase());
    }
    const list = Array.from(syms).filter(Boolean).slice(0, 30);
    if (list.length === 0) return;
    try {
      const res = await fetch(`/api/market/prices?symbols=${encodeURIComponent(list.join(','))}`);
      if (res.ok) {
        const data = (await res.json()) as {
          prices?: Record<string, { price: number; source: string }>;
        };
        if (data.prices) {
          setQuotes((prev) => ({ ...prev, ...data.prices }));
        }
      }
    } catch {
      // ignore transient network check
    }
  }, [normalizedFormSymbol, alerts]);

  useEffect(() => {
    void loadAlerts();
    const id = window.setInterval(() => void loadAlerts(), 9000);
    return () => window.clearInterval(id);
  }, [loadAlerts]);

  useEffect(() => {
    void loadBatchQuotes();
    const id = window.setInterval(() => void loadBatchQuotes(), 9000);
    return () => window.clearInterval(id);
  }, [loadBatchQuotes]);

  const handleSelectCoin = (coin: string) => {
    setSymbol(coin);
    setSymbolInput(coin);
    setTargetPrice('');
  };

  const applyPctOffset = (pct: number) => {
    if (!formLiveQuote) return;
    const raw = formLiveQuote.price * (1 + pct / 100);
    const decimals = raw >= 1000 ? 2 : raw >= 1 ? 4 : 6;
    setTargetPrice(String(Number(raw.toFixed(decimals))));
    if (pct > 0 && direction !== 'LONG') setDirection('LONG');
    if (pct < 0 && direction !== 'SHORT') setDirection('SHORT');
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numericTarget = Number(targetPrice);
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
      setFeedback({ type: 'err', text: t.targetPlaceholder });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          symbol: normalizedFormSymbol,
          targetPrice: numericTarget,
          direction,
          color: direction === 'LONG' ? 'green' : color === 'green' ? 'red' : color,
          note: note.trim(),
          chatId: telegramChatId.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Failed to create alert.' });
        return;
      }
      setTargetPrice('');
      setNote('');
      setFeedback({
        type: 'ok',
        text: t.createdToast(normalizedFormSymbol, direction),
      });
      await loadAlerts();
    } catch {
      setFeedback({ type: 'err', text: 'Failed to reach server.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRearmAlert = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rearm: true }),
      });
      if (res.ok) {
        setFeedback({ type: 'ok', text: t.rearmedToast });
        await loadAlerts();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
        setFeedback({ type: 'ok', text: t.deletedToast });
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return alerts;
    return alerts.filter(
      (a) =>
        a.symbol.toLowerCase().includes(q) ||
        (a.note || '').toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [alerts, searchQuery]);

  const activeLongAlerts = useMemo(
    () => filteredAlerts.filter((a) => !a.triggered && getEffectiveDirection(a) === 'LONG'),
    [filteredAlerts]
  );

  const activeShortAlerts = useMemo(
    () => filteredAlerts.filter((a) => !a.triggered && getEffectiveDirection(a) === 'SHORT'),
    [filteredAlerts]
  );

  const hitAlerts = useMemo(
    () =>
      filteredAlerts
        .filter((a) => a.triggered)
        .sort((a, b) => (b.triggeredAt || b.createdAt).localeCompare(a.triggeredAt || a.createdAt)),
    [filteredAlerts]
  );

  const renderAlertRow = (alert: PriceAlertRecord, showSideInRow = false) => {
    const dir = getEffectiveDirection(alert);
    const live = quotes[alert.symbol]?.price ?? null;
    const distPct =
      live && live > 0 ? ((alert.targetPrice - live) / live) * 100 : null;
    const swatch = COLOR_SWATCH[alert.color] || COLOR_SWATCH.red;
    const timestamp = (alert.triggered ? alert.triggeredAt : alert.createdAt) || alert.createdAt;
    const timeStr = timestamp ? new Date(timestamp).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) : '';

    return (
      <div
        key={alert.id}
        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 text-xs">
            <span className={`font-bold font-mono-num ${swatch.labelClass}`}>{alert.symbol}</span>
            {showSideInRow && (
              <>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span
                  className={`font-semibold inline-flex items-center gap-0.5 ${
                    dir === 'LONG'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {dir === 'LONG' ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  <span>{dir}</span>
                </span>
              </>
            )}
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span
              className={
                alert.triggered
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {alert.triggered
                ? t.statusHit
                : alert.condition === 'above'
                ? t.aboveLabel
                : t.belowLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400 font-mono-num tabular-nums">
            <span>
              {t.targetCol}:{' '}
              <strong className="text-slate-900 dark:text-slate-100">${fmtPrice(alert.targetPrice)}</strong>
            </span>
            {alert.triggered && alert.triggeredPrice !== undefined ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  {t.hitAtCol}: ${fmtPrice(alert.triggeredPrice)}
                </span>
              </>
            ) : live !== null ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t.liveCol}: ${fmtPrice(live)}
                </span>
                {distPct !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={distPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      {distPct >= 0 ? `+${distPct.toFixed(2)}%` : `${distPct.toFixed(2)}%`}
                    </span>
                  </>
                )}
              </>
            ) : null}
            {timeStr && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-500 dark:text-slate-500">{timeStr}</span>
              </>
            )}
          </div>

          {alert.note && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {alert.note}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenChartSymbol && (
            <button
              type="button"
              onClick={() => onOpenChartSymbol(alert.symbol)}
              title={t.openChartBtn}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
            >
              <LineChart className="w-3.5 h-3.5" />
            </button>
          )}
          {alert.triggered && (
            <button
              type="button"
              disabled={busyId === alert.id}
              onClick={() => void handleRearmAlert(alert.id)}
              title={t.rearmBtn}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.rearmBtn}</span>
            </button>
          )}
          <button
            type="button"
            disabled={busyId === alert.id}
            onClick={() => void handleDeleteAlert(alert.id)}
            title={t.deleteBtn}
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Header + 4-Metric Summary Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              <h1 className="text-base font-bold text-slate-900 dark:text-white">{t.title}</h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {telegramChatId.trim() ? t.telegramLinkedNote : t.telegramUnlinkedNote}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x rtl:lg:divide-x-reverse divide-slate-200 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className="p-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.statTotal}</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {alerts.length}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('long')}
            className="p-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.statLong}</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {alerts.filter((a) => !a.triggered && getEffectiveDirection(a) === 'LONG').length}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('short')}
            className="p-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.statShort}</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">
              {alerts.filter((a) => !a.triggered && getEffectiveDirection(a) === 'SHORT').length}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('hit')}
            className="p-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.statHit}</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-sky-600 dark:text-sky-400 mt-0.5">
              {alerts.filter((a) => a.triggered).length}
            </div>
          </button>
        </div>
      </section>

      {/* Sign-in Prompt OR Create Coin Alert Form */}
      {!user ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BellRing className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{t.signInTitle}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {t.signInBtn}
          </button>
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t.formTitle}</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_COINS.map((coin) => (
                <button
                  key={coin}
                  type="button"
                  onClick={() => handleSelectCoin(coin)}
                  className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    normalizedFormSymbol === coin
                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {coin.replace('USDT', '')}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={(e) => void handleCreateAlert(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Coin input */}
            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <label htmlFor="alert-symbol-input">{t.symbolLabel}</label>
                <span className="font-mono-num tabular-nums text-slate-800 dark:text-slate-200">
                  {t.livePriceLabel}: {formLiveQuote ? `$${fmtPrice(formLiveQuote.price)}` : t.priceUnavailable}
                </span>
              </div>
              <input
                id="alert-symbol-input"
                type="text"
                dir="ltr"
                value={symbolInput}
                onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
                placeholder={t.customPlaceholder}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            {/* Direction LONG / SHORT */}
            <div className="md:col-span-3 space-y-1.5">
              <span className="block text-[11px] text-slate-600 dark:text-slate-400">{t.sideLabel}</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    setDirection('LONG');
                    setColor('green');
                  }}
                  className={`py-1.5 px-2 text-xs font-semibold rounded transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                    direction === 'LONG'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>{t.longOption}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDirection('SHORT');
                    setColor('red');
                  }}
                  className={`py-1.5 px-2 text-xs font-semibold rounded transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                    direction === 'SHORT'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  <span>{t.shortOption}</span>
                </button>
              </div>
            </div>

            {/* Target Price + % Quick Presets */}
            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <label htmlFor="alert-target-input">{t.targetLabel}</label>
                {formLiveQuote && (
                  <div className="flex items-center gap-1 font-mono-num">
                    {[-2, -1, 1, 2].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyPctOffset(pct)}
                        className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                      >
                        {pct > 0 ? `+${pct}%` : `${pct}%`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id="alert-target-input"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder={formLiveQuote ? fmtPrice(formLiveQuote.price) : t.targetPlaceholder}
                  className="w-full px-3 py-2 font-mono-num tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  disabled={!formLiveQuote}
                  onClick={() => formLiveQuote && setTargetPrice(String(formLiveQuote.price))}
                  className="px-2.5 py-2 text-[11px] font-medium border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  {t.useLiveBtn}
                </button>
              </div>
            </div>

            {/* Note + Submit */}
            <div className="md:col-span-3 flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <label htmlFor="alert-note-input" className="block text-[11px] text-slate-600 dark:text-slate-400">
                  {t.noteLabel}
                </label>
                <input
                  id="alert-note-input"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !targetPrice}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? t.submittingBtn : t.submitBtn}</span>
              </button>
            </div>
          </form>

          {feedback && (
            <div
              className={`p-3 rounded-md border text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </section>
      )}

      {/* Board Filter Bar: Switch between 3-Section Board or Focused Single Section + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {(
            [
              { id: 'board', label: t.viewBoard },
              { id: 'long', label: t.viewLong },
              { id: 'short', label: t.viewShort },
              { id: 'all', label: t.viewAll },
              { id: 'hit', label: t.viewHit },
            ] as Array<{ id: BoardViewMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full ps-8 pe-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Main 3-Section Board (Long Alerts · Short Alerts · All & Hit Alerts) */}
      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg animate-pulse"
            />
          ))}
        </div>
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          {/* Section 1: Long Alerts */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-bold text-sm text-emerald-600 dark:text-emerald-400">
                  <ArrowUpRight className="w-4 h-4" />
                  <span>{t.sectionLongTitle}</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.sectionLongSub}</p>
              </div>
              <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {activeLongAlerts.length}
              </span>
            </div>

            {activeLongAlerts.length === 0 ? (
              <div className="p-6 text-center text-slate-500 dark:text-slate-400">{t.emptyLong}</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto excel-scroll">
                {activeLongAlerts.map((a) => renderAlertRow(a, false))}
              </div>
            )}
          </section>

          {/* Section 2: Short Alerts */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-bold text-sm text-rose-600 dark:text-rose-400">
                  <ArrowDownRight className="w-4 h-4" />
                  <span>{t.sectionShortTitle}</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.sectionShortSub}</p>
              </div>
              <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {activeShortAlerts.length}
              </span>
            </div>

            {activeShortAlerts.length === 0 ? (
              <div className="p-6 text-center text-slate-500 dark:text-slate-400">{t.emptyShort}</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto excel-scroll">
                {activeShortAlerts.map((a) => renderAlertRow(a, false))}
              </div>
            )}
          </section>

          {/* Section 3: All Alerts & Hit Alerts */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-sm text-sky-600 dark:text-sky-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t.sectionCombinedTitle}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.sectionCombinedSub}</p>
                </div>
                <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                  {hitAlerts.length}/{filteredAlerts.length}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                {(
                  [
                    { id: 'both', label: t.combinedBoth },
                    { id: 'hit', label: `${t.combinedHit} (${hitAlerts.length})` },
                    { id: 'all', label: `${t.combinedAll} (${filteredAlerts.length})` },
                  ] as Array<{ id: CombinedSubFilter; label: string }>
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setCombinedFilter(sub.id)}
                    className={`py-1 px-2 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
                      combinedFilter === sub.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[540px] overflow-y-auto excel-scroll">
              {(combinedFilter === 'both' || combinedFilter === 'hit') && (
                <div>
                  {combinedFilter === 'both' && (
                    <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                      <span>{t.hitSubHeader}</span>
                      <span className="font-mono-num">{hitAlerts.length}</span>
                    </div>
                  )}
                  {hitAlerts.length === 0 ? (
                    <div className="p-4 text-center text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      {t.emptyHit}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
                      {hitAlerts.map((a) => renderAlertRow(a, true))}
                    </div>
                  )}
                </div>
              )}

              {(combinedFilter === 'both' || combinedFilter === 'all') && (
                <div>
                  {combinedFilter === 'both' && (
                    <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                      <span>{t.allSubHeader}</span>
                      <span className="font-mono-num">{filteredAlerts.length}</span>
                    </div>
                  )}
                  {filteredAlerts.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 dark:text-slate-400">{t.emptyAll}</div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredAlerts.map((a) => renderAlertRow(a, true))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Focused Single Section Full-Width View */
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              {viewMode === 'long'
                ? t.sectionLongTitle
                : viewMode === 'short'
                ? t.sectionShortTitle
                : viewMode === 'hit'
                ? t.hitSubHeader
                : t.allSubHeader}
            </h2>
            <span className="font-mono-num tabular-nums text-xs font-semibold text-slate-500 dark:text-slate-400">
              {viewMode === 'long'
                ? activeLongAlerts.length
                : viewMode === 'short'
                ? activeShortAlerts.length
                : viewMode === 'hit'
                ? hitAlerts.length
                : filteredAlerts.length}
            </span>
          </div>

          {(() => {
            const list =
              viewMode === 'long'
                ? activeLongAlerts
                : viewMode === 'short'
                ? activeShortAlerts
                : viewMode === 'hit'
                ? hitAlerts
                : filteredAlerts;

            if (list.length === 0) {
              return (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400">
                  {viewMode === 'long'
                    ? t.emptyLong
                    : viewMode === 'short'
                    ? t.emptyShort
                    : viewMode === 'hit'
                    ? t.emptyHit
                    : t.emptyAll}
                </div>
              );
            }

            return (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((a) => renderAlertRow(a, viewMode === 'all' || viewMode === 'hit'))}
              </div>
            );
          })()}
        </section>
      )}
    </div>
  );
};
