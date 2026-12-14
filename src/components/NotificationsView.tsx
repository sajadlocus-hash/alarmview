import {
  AlertCircle,
  ArrowRightLeft,
  Bell,
  BellRing,
  Bot,
  Calendar,
  CandlestickChart,
  CheckCircle2,
  Clock,
  Expand,
  FileSpreadsheet,
  FlaskConical,
  LineChart,
  Newspaper,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SESSION_DEFINITIONS } from '../../shared/sessions';
import type {
  AppLanguage,
  ChartInterval,
  NotificationEventType,
  NotificationLog,
} from '../../shared/types';
import {
  formatClockOnlyLocale,
  formatDateOnlyLocale,
  formatPrice,
  formatTimeframeDisplay,
} from '../lib/format';
import CoinBadge from './CoinBadge';

interface NotificationsViewProps {
  logs: NotificationLog[];
  lang: AppLanguage;
  authHeaders: () => Record<string, string>;
  onRefresh: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onSelectSymbolAndChart: (symbol: string, tf?: ChartInterval) => void;
}

type NotificationFilter = 'all' | 'alerts' | 'candle_close' | 'activity';

function resolveEventType(log: NotificationLog): NotificationEventType {
  if (log.eventType) return log.eventType;
  if (/^(MACRO|NEWS)$/i.test(log.symbol)) return 'news';
  if (/^SESSION$/i.test(log.symbol)) return 'session';
  const hay = `${log.telegramText ?? ''} ${log.message ?? ''}`.toLowerCase();
  if (hay.includes('candle close') || hay.includes('بسته شدن کندل')) {
    return 'candle_close';
  }
  if (hay.includes('alarm set') || hay.includes('آلارم ثبت') || hay.includes('ثبت شد')) {
    return 'set';
  }
  if (hay.includes('moved') || hay.includes('جابه‌جا') || hay.includes('منتقل')) {
    return 'moved';
  }
  if (hay.includes('test') || hay.includes('تست اتصال')) {
    return 'test';
  }
  return 'triggered';
}

function isTradableSymbol(
  log: NotificationLog,
  eventType: NotificationEventType,
): boolean {
  if (eventType === 'news' || eventType === 'session') return false;
  if (!log.symbol) return false;
  return !/^(SYSTEM|EXCEL|TELEGRAM|TEST|MACRO|SESSION|NEWS)$/i.test(log.symbol);
}

function resolveNotificationTitle(
  log: NotificationLog,
  eventType: NotificationEventType,
  isCoin: boolean,
  lang: AppLanguage,
): string {
  if (isCoin) {
    return `${log.baseAsset}/USDT`;
  }
  if (eventType === 'news' || /^(MACRO|NEWS)$/i.test(log.symbol)) {
    return lang === 'en' ? 'Macro & Economic News' : 'اخبار و اقتصاد کلان';
  }
  if (eventType === 'session' || /^SESSION$/i.test(log.symbol)) {
    const assetKey = (log.baseAsset || '').toLowerCase();
    const matched = SESSION_DEFINITIONS.find((s) => s.id === assetKey);
    if (matched) {
      return lang === 'en' ? matched.nameEn : matched.nameFa;
    }
    return lang === 'en' ? 'Trading Sessions' : 'سشن‌های معاملاتی';
  }
  if (/^EXCEL$/i.test(log.symbol)) {
    return lang === 'en' ? 'Trade Journal' : 'دفتر معاملات اکسل';
  }
  if (/^SYSTEM$/i.test(log.symbol)) {
    return lang === 'en' ? 'System' : 'سیستم';
  }
  if (/^TEST$/i.test(log.symbol)) {
    return lang === 'en' ? 'Telegram Bot Test' : 'تست ربات تلگرام';
  }
  return log.baseAsset || log.symbol;
}

interface NotificationChartPreviewProps {
  logId: string;
  symbol: string;
  lang: AppLanguage;
  authHeaders: () => Record<string, string>;
  onOpenZoom: (src: string, caption: string) => void;
}

const NotificationChartPreview = memo(function NotificationChartPreview({
  logId,
  symbol,
  lang,
  authHeaders,
  onOpenZoom,
}: NotificationChartPreviewProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');
  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    const controller = new AbortController();
    setStatus('loading');

    void (async () => {
      try {
        const res = await fetch(
          `/api/notifications/${encodeURIComponent(logId)}/image`,
          {
            headers: authHeadersRef.current(),
            signal: controller.signal,
          },
        );
        if (!res.ok) {
          if (active) setStatus('missing');
          return;
        }
        const blob = await res.blob();
        if (!active || blob.size === 0) {
          if (active) setStatus('missing');
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        if (active) {
          setObjectUrl(createdUrl);
          setStatus('ready');
        } else {
          URL.revokeObjectURL(createdUrl);
        }
      } catch {
        if (active) setStatus('missing');
      }
    })();

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [logId]);

  if (status === 'missing') {
    return null;
  }

  if (status === 'loading') {
    return (
      <div className="mt-2.5 h-36 sm:h-44 w-full rounded-xl bg-slate-100/80 dark:bg-[#0D0E14] border border-slate-200/80 dark:border-white/[0.06] animate-pulse" />
    );
  }

  if (!objectUrl) return null;

  return (
    <button
      type="button"
      onClick={() => onOpenZoom(objectUrl, symbol)}
      className="group relative mt-2.5 block w-full overflow-hidden rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-950/90 text-start cursor-pointer"
      title={lang === 'en' ? 'Click to enlarge chart' : 'کلیک برای بزرگ‌نمایی چارت'}
    >
      <img
        src={objectUrl}
        alt={`${symbol} chart snapshot`}
        className="w-full max-h-[260px] object-cover object-center transition-transform duration-200 group-hover:scale-[1.01]"
        loading="lazy"
      />
      <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg bg-black/70 backdrop-blur-sm px-2 py-1 text-[11px] font-medium text-white/90 border border-white/10">
        <Expand className="w-3 h-3" />
        <span>{lang === 'en' ? 'Expand' : 'بزرگ‌نمایی'}</span>
      </span>
    </button>
  );
});

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTelegramTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<\/?[a-zA-Z0-9]+(?:\s+[^>]*)?>/g, ''));
}

function renderInlineTelegramHtml(raw: string) {
  const tokens: Array<{ kind: 'text' | 'bold' | 'code' | 'italic'; value: string }> = [];
  const tagRe = /<(b|strong|code|i|em)>([\s\S]*?)<\/\1>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const plain = stripTelegramTags(raw.slice(lastIndex, match.index));
      if (plain) tokens.push({ kind: 'text', value: plain });
    }
    const tag = match[1].toLowerCase();
    const inner = stripTelegramTags(match[2]);
    if (inner) {
      if (tag === 'b' || tag === 'strong') {
        tokens.push({ kind: 'bold', value: inner });
      } else if (tag === 'code') {
        tokens.push({ kind: 'code', value: inner });
      } else {
        tokens.push({ kind: 'italic', value: inner });
      }
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const tail = stripTelegramTags(raw.slice(lastIndex));
    if (tail) tokens.push({ kind: 'text', value: tail });
  }

  if (tokens.length === 0) {
    return stripTelegramTags(raw);
  }

  return tokens.map((tok, i) => {
    if (tok.kind === 'bold') {
      return (
        <strong key={i} className="font-semibold text-slate-950 dark:text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.kind === 'code') {
      return (
        <code
          key={i}
          dir="ltr"
          className="inline-block px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-white/[0.08] font-mono-num text-[11px] font-medium text-indigo-700 dark:text-indigo-300"
        >
          {tok.value}
        </code>
      );
    }
    if (tok.kind === 'italic') {
      return (
        <em key={i} className="italic">
          {tok.value}
        </em>
      );
    }
    return <Fragment key={i}>{tok.value}</Fragment>;
  });
}

function TelegramMirrorBody({ text }: { text: string }) {
  const isRtlBody = /[\u0600-\u06FF]/.test(text);
  const lines = text
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return (
    <div
      dir={isRtlBody ? 'rtl' : 'ltr'}
      className={`mt-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-[#0B0C10] px-3.5 py-2.5 space-y-1 ${
        isRtlBody ? 'text-right' : 'text-left'
      }`}
    >
      {lines.map((line, index) => {
        if (!line) {
          return <div key={index} className="h-1" />;
        }
        const trimmedLine = line.trim();
        const isBullet = trimmedLine.startsWith('• ');
        if (isBullet) {
          const rest = trimmedLine.slice(2);
          const colonIdx = rest.indexOf(':');
          const cleanBeforeColon = colonIdx > 0 ? stripTelegramTags(rest.slice(0, colonIdx)) : '';
          if (colonIdx > 0 && cleanBeforeColon.length > 0 && cleanBeforeColon.length < 38) {
            const label = rest.slice(0, colonIdx);
            const value = rest.slice(colonIdx + 1).trim();
            return (
              <div
                key={index}
                className="flex flex-wrap items-baseline gap-x-1.5 text-[12px] leading-relaxed"
              >
                <span className="text-slate-400 dark:text-[#636B7C]">•</span>
                <span className="text-slate-600 dark:text-[#A1A7B5] font-medium">
                  {renderInlineTelegramHtml(label)}:
                </span>
                <span className="font-display font-medium tabular-nums text-slate-900 dark:text-[#F4F4F5] break-words">
                  {renderInlineTelegramHtml(value)}
                </span>
              </div>
            );
          }
          return (
            <div
              key={index}
              className="flex items-baseline gap-x-1.5 text-[12px] leading-relaxed text-slate-700 dark:text-zinc-300 break-words"
            >
              <span className="text-slate-400 dark:text-[#636B7C] shrink-0">•</span>
              <div className="min-w-0 flex-1">{renderInlineTelegramHtml(rest)}</div>
            </div>
          );
        }
        return (
          <div
            key={index}
            className={`text-[12.5px] leading-relaxed break-words ${
              index === 0
                ? 'font-display font-semibold text-slate-950 dark:text-white'
                : 'text-slate-700 dark:text-zinc-300'
            }`}
          >
            {renderInlineTelegramHtml(trimmedLine)}
          </div>
        );
      })}
    </div>
  );
}

function NotificationsView({
  logs,
  lang,
  authHeaders,
  onRefresh,
  onClearAll,
  onSelectSymbolAndChart,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [visibleCount, setVisibleCount] = useState(40);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [zoomImage, setZoomImage] = useState<{ src: string; caption: string } | null>(
    null,
  );
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!zoomImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomImage]);

  const counts = useMemo(() => {
    let alerts = 0;
    let candleClose = 0;
    let activity = 0;
    for (const log of logs) {
      const ev = resolveEventType(log);
      if (ev === 'candle_close') {
        candleClose += 1;
        alerts += 1;
      } else if (
        ev === 'triggered' ||
        ev === 'test' ||
        ev === 'session' ||
        ev === 'news' ||
        ev === 'scenario' ||
        ev === 'portfolio_stop' ||
        ev === 'portfolio_target'
      ) {
        alerts += 1;
      } else if (ev === 'set' || ev === 'moved') {
        activity += 1;
      }
    }
    return {
      all: logs.length,
      alerts,
      candle_close: candleClose,
      activity,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((log) => {
      const ev = resolveEventType(log);
      if (filter === 'candle_close') return ev === 'candle_close';
      if (filter === 'alerts') {
        return (
          ev === 'triggered' ||
          ev === 'candle_close' ||
          ev === 'test' ||
          ev === 'session' ||
          ev === 'news' ||
          ev === 'scenario' ||
          ev === 'portfolio_stop' ||
          ev === 'portfolio_target'
        );
      }
      return ev === 'set' || ev === 'moved';
    });
  }, [filter, logs]);

  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleCount),
    [filteredLogs, visibleCount],
  );

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => setRefreshing(false), 320);
    }
  }, [onRefresh, refreshing]);

  const handleClearAllClick = useCallback(async () => {
    if (clearing || logs.length === 0) return;
    setClearing(true);
    try {
      await onClearAll();
    } finally {
      setClearing(false);
    }
  }, [clearing, logs.length, onClearAll]);

  const handleOpenZoom = useCallback((src: string, caption: string) => {
    setZoomImage({ src, caption });
  }, []);

  const getEventBadge = (ev: NotificationEventType) => {
    switch (ev) {
      case 'candle_close':
        return {
          label: lang === 'en' ? 'Candle Close' : 'بسته شدن کندل',
          icon: CandlestickChart,
          classes:
            'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25',
        };
      case 'set':
        return {
          label: lang === 'en' ? 'Alarm Set' : 'ثبت آلارم',
          icon: Bell,
          classes:
            'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/25',
        };
      case 'moved':
        return {
          label: lang === 'en' ? 'Alarm Moved' : 'جابجایی آلارم',
          icon: ArrowRightLeft,
          classes:
            'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25',
        };
      case 'test':
        return {
          label: lang === 'en' ? 'Bot Test' : 'تست ربات',
          icon: FlaskConical,
          classes:
            'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/25',
        };
      case 'scenario':
        return {
          label: lang === 'en' ? 'Trade Scenario' : 'سناریوی ترید',
          icon: ArrowRightLeft,
          classes:
            'bg-teal-500/12 text-teal-600 dark:text-teal-300 border-teal-500/25',
        };
      case 'session':
        return {
          label: lang === 'en' ? 'Session Alert' : 'آلارم سشن',
          icon: Clock,
          classes:
            'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25',
        };
      case 'news':
        return {
          label: lang === 'en' ? 'Macro & News' : 'اخبار و اقتصاد',
          icon: Newspaper,
          classes:
            'bg-cyan-500/12 text-cyan-600 dark:text-cyan-300 border-cyan-500/25',
        };
      case 'portfolio_target':
        return {
          label: lang === 'en' ? 'Spot Sell Target' : 'تارگت فروش اسپات',
          icon: CheckCircle2,
          classes:
            'bg-emerald-500/14 text-emerald-600 dark:text-emerald-300 border-emerald-500/35',
        };
      case 'portfolio_stop':
        return {
          label: lang === 'en' ? 'Portfolio Stop Loss' : 'استاپ لاس سبد',
          icon: AlertCircle,
          classes:
            'bg-rose-500/14 text-rose-600 dark:text-rose-300 border-rose-500/35',
        };
      default:
        return {
          label: lang === 'en' ? 'Alert Triggered' : 'آلارم فعال شد',
          icon: BellRing,
          classes:
            'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25',
        };
    }
  };

  return (
    <div className="animate-view-enter max-w-[920px] mx-auto w-full px-3 sm:px-6 py-4 space-y-3.5">
      {/* Header Toolbar Card */}
      <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-indigo-500/12 border border-indigo-500/25 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5] truncate">
                {lang === 'en' ? 'Notifications' : 'نوتیفیکیشن‌ها'}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-[#8E8E93] truncate">
                {lang === 'en'
                  ? 'Live mirror of every Telegram alarm alert & chart snapshot'
                  : 'بازتاب زنده تمام هشدارها و پیام‌های ارسالی تلگرام در همین بخش'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              title={lang === 'en' ? 'Refresh notifications' : 'بروزرسانی نوتیفیکیشن‌ها'}
              aria-label={lang === 'en' ? 'Refresh notifications' : 'بروزرسانی نوتیفیکیشن‌ها'}
              className="w-8 h-8 inline-flex items-center justify-center rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#171923] hover:bg-slate-200/80 dark:hover:bg-[#232635] text-slate-700 dark:text-[#F4F4F5] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            {logs.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllClick}
                disabled={clearing}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#171923] hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:border-rose-300 dark:hover:border-rose-500/35 text-xs font-medium text-slate-700 dark:text-[#F4F4F5] hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Clear' : 'پاک‌کردن'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Capsule */}
        <div
          dir={lang === 'en' ? 'ltr' : 'rtl'}
          className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100/95 dark:bg-[#171923] border border-slate-200/90 dark:border-white/[0.08] gap-0.5 max-w-full"
        >
          {(
            [
              {
                id: 'all',
                label: lang === 'en' ? 'All' : 'همه',
                count: counts.all,
              },
              {
                id: 'alerts',
                label: lang === 'en' ? 'Alerts' : 'هشدارها',
                count: counts.alerts,
              },
              {
                id: 'candle_close',
                label: lang === 'en' ? 'Candle Close' : 'بسته شدن کندل',
                count: counts.candle_close,
              },
              {
                id: 'activity',
                label: lang === 'en' ? 'Set / Moved' : 'ثبت و تغییر',
                count: counts.activity,
              },
            ] as const
          ).map((tab, idx) => {
            const active = filter === tab.id;
            return (
              <div key={tab.id} className="inline-flex items-center">
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    className="h-4 w-px bg-slate-200 dark:bg-white/[0.08] mx-0.5"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setVisibleCount(40);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-[#3A4154] dark:text-[#F4F4F5] shadow-sm'
                      : 'text-slate-600 dark:text-[#8E93A2] hover:text-slate-950 dark:hover:text-zinc-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-display tabular-nums text-[11px] opacity-75">
                    {tab.count}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-10 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-[#1B1D25] border border-slate-200/80 dark:border-white/[0.07] mx-auto flex items-center justify-center text-slate-400 dark:text-[#8E8E93]">
            <Bell className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
            {lang === 'en'
              ? 'No notifications yet'
              : 'هنوز نوتیفیکیشنی ثبت نشده است'}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#8E8E93] max-w-md mx-auto">
            {lang === 'en'
              ? 'Every alarm trigger, candle close confirmation, alarm set/moved update, and Telegram message will appear here automatically.'
              : 'هر زمان آلارمی ثبت، جابجا یا فعال شود و یا کندلی بسته شود، متن کامل پیام تلگرام به همراه تصویر چارت آن فوراً اینجا نمایش داده می‌شود.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleLogs.map((log) => {
            const eventType = resolveEventType(log);
            const badge = getEventBadge(eventType);
            const EventIcon = badge.icon;
            const isCoin = isTradableSymbol(log, eventType);
            const displayTitle = resolveNotificationTitle(
              log,
              eventType,
              isCoin,
              lang,
            );
            const isNews = eventType === 'news' || /^(MACRO|NEWS)$/i.test(log.symbol);
            const isSession = eventType === 'session' || /^SESSION$/i.test(log.symbol);
            const isTelegramSent = log.deliveryStatus === 'sent';
            const mirrorText = log.telegramText || log.message;
            const targetChartTf = log.confirmTimeframe ?? log.timeframes?.[0];

            return (
              <article
                key={log.id}
                className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-3.5 sm:p-4 transition-colors"
              >
                {/* Top Row */}
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isCoin ? (
                      <CoinBadge baseAsset={log.baseAsset} size="sm" />
                    ) : isNews ? (
                      <div className="w-8 h-8 rounded-full bg-cyan-500/12 border border-cyan-500/25 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
                        <Newspaper className="w-4 h-4" />
                      </div>
                    ) : isSession ? (
                      <div className="w-8 h-8 rounded-full bg-amber-500/12 border border-amber-500/25 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                    ) : /^EXCEL$/i.test(log.symbol) ? (
                      <div className="w-8 h-8 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-sky-500/12 border border-sky-500/25 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-sm font-semibold text-slate-950 dark:text-[#F4F4F5]">
                          {displayTitle}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${badge.classes}`}
                        >
                          <EventIcon className="w-3 h-3" />
                          <span>{badge.label}</span>
                        </span>

                        {log.confirmTimeframe ? (
                          <span
                            dir="ltr"
                            className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-[11px] font-display font-medium text-slate-600 dark:text-zinc-300"
                          >
                            {formatTimeframeDisplay(log.confirmTimeframe)}
                          </span>
                        ) : log.timeframes && log.timeframes.length > 0 ? (
                          <span
                            dir="ltr"
                            className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-[11px] font-display font-medium text-slate-600 dark:text-zinc-300"
                          >
                            {log.timeframes
                              .map((tf) => formatTimeframeDisplay(tf))
                              .join(' · ')}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-[#8E8E93]">
                        <span className="inline-flex items-center gap-1 font-display tabular-nums">
                          <Calendar className="w-3 h-3 opacity-75" />
                          <span>{formatDateOnlyLocale(log.createdAt, lang)}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 font-display tabular-nums"
                        >
                          <Clock className="w-3 h-3 opacity-75" />
                          <span>{formatClockOnlyLocale(log.createdAt, lang)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Actions + Telegram Delivery Status */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium ${
                        isTelegramSent
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {isTelegramSent ? (
                        <>
                          <Send className="w-3 h-3" />
                          <span>
                            {lang === 'en' ? 'Telegram Sent' : 'ارسال به تلگرام'}
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3 h-3" />
                          <span>
                            {lang === 'en' ? 'In-App Only' : 'ثبت در اپ'}
                          </span>
                        </>
                      )}
                    </span>

                    {isCoin && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectSymbolAndChart(log.symbol, targetChartTf)
                        }
                        title={lang === 'en' ? 'Open Chart' : 'باز کردن چارت'}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#171923] hover:bg-slate-200/80 dark:hover:bg-[#232635] text-[11px] font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                      >
                        <LineChart className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                        <span className="hidden sm:inline">
                          {lang === 'en' ? 'Chart' : 'چارت'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Price Quick Strip (when applicable) */}
                {(log.targetPrice !== null || log.triggeredPrice !== null) && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {log.targetPrice !== null && (
                      <div className="rounded-xl bg-slate-50/90 dark:bg-[#0D0E14] border border-slate-200/80 dark:border-white/[0.06] px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                          {lang === 'en' ? 'Target' : 'قیمت هدف'}
                        </span>
                        <span
                          dir="ltr"
                          className="font-display tabular-nums text-xs font-semibold text-slate-900 dark:text-[#F4F4F5]"
                        >
                          ${formatPrice(log.targetPrice)}
                        </span>
                      </div>
                    )}
                    {log.triggeredPrice !== null && (
                      <div className="rounded-xl bg-slate-50/90 dark:bg-[#0D0E14] border border-slate-200/80 dark:border-white/[0.06] px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                          {lang === 'en' ? 'Price' : 'قیمت لحظه‌ای'}
                        </span>
                        <span
                          dir="ltr"
                          className="font-display tabular-nums text-xs font-semibold text-indigo-600 dark:text-indigo-300"
                        >
                          ${formatPrice(log.triggeredPrice)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Mirrored Telegram Message Content */}
                <TelegramMirrorBody text={mirrorText} />

                {/* Mirrored Telegram Chart Snapshot */}
                {log.hasChartImage && (
                  <NotificationChartPreview
                    logId={log.id}
                    symbol={log.baseAsset}
                    lang={lang}
                    authHeaders={authHeaders}
                    onOpenZoom={handleOpenZoom}
                  />
                )}

                {/* Subtle status detail if Telegram failed/skipped */}
                {!isTelegramSent && log.detail && (
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-300/90">
                    <CheckCircle2 className="w-3 h-3 shrink-0 opacity-75" />
                    <span className="truncate">{log.detail}</span>
                  </div>
                )}
              </article>
            );
          })}

          {filteredLogs.length > visibleCount && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 40)}
                className="px-4 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#17171B] hover:bg-slate-100 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-[#F4F4F5] transition-colors cursor-pointer"
              >
                {lang === 'en'
                  ? `Show more (${filteredLogs.length - visibleCount} remaining)`
                  : `نمایش بیشتر (${filteredLogs.length - visibleCount} مورد باقی‌مانده)`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Chart Snapshot Lightbox */}
      {zoomImage &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setZoomImage(null)}
            className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-5xl w-full rounded-2xl overflow-hidden border border-white/15 bg-[#0B0C10] shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
                <span className="font-display text-xs sm:text-sm font-semibold text-white">
                  {zoomImage.caption}{' '}
                  {lang === 'en' ? '· Telegram Snapshot' : '· تصویر چارت تلگرام'}
                </span>
                <button
                  type="button"
                  onClick={() => setZoomImage(null)}
                  aria-label={lang === 'en' ? 'Close' : 'بستن'}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={zoomImage.src}
                alt={zoomImage.caption}
                className="w-full max-h-[82dvh] object-contain bg-[#09090D]"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default memo(NotificationsView);
