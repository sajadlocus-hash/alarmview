import {
  Bell,
  BellOff,
  BellRing,
  Clock,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playAlarmSound } from '../lib/alarmSounds';
import {
  getTicketToneClasses,
  SegmentedLedBar,
  TicketCard,
  type TicketTone,
} from './TicketCard';
import {
  computeWindowStatus,
  formatCountdownSeconds,
  formatHms,
  getTimePartsInZone,
  getZoneOffsetMinutes,
  SESSION_DEFINITIONS,
} from '../../shared/sessions';
import type {
  AppLanguage,
  SessionTimezoneMode,
  TelegramStatus,
  TradingSessionId,
  TradingSessionsState,
} from '../../shared/types';

import { normalizeUserScopeKey } from '../lib/scopedStorage';

interface TradingSessionsViewProps {
  lang: AppLanguage;
  userScopeKey?: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  telegramStatus: TelegramStatus | null;
}

const sessionsStateCache = new Map<string, TradingSessionsState>();

function createFallbackSessionsState(): TradingSessionsState {
  return {
    timezoneMode: 'tehran',
    includeWeekends: true,
    sessionNotes: { sydney: '', tokyo: '', london: '', new_york: '' },
    sessionChecklists: { sydney: [], tokyo: [], london: [], new_york: [] },
    alertOnOpen: { sydney: false, tokyo: false, london: false, new_york: false },
    preOpenMinutes: { sydney: [], tokyo: [], london: [], new_york: [] },
    updatedAt: new Date().toISOString(),
  };
}

function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\d]/g, '');
}

function formatAlertClockBeforeOpen(openDisplayMin: number, leadMinutes: number): string {
  const alertMin = (((openDisplayMin - leadMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(alertMin / 60);
  const mm = alertMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export default function TradingSessionsView({
  lang,
  userScopeKey,
  authHeaders,
  telegramStatus,
}: TradingSessionsViewProps) {
  const scopeKey = normalizeUserScopeKey(userScopeKey);
  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [state, setState] = useState<TradingSessionsState>(
    () => sessionsStateCache.get(scopeKey) ?? createFallbackSessionsState(),
  );
  const [selectedSessionId, setSelectedSessionId] = useState<TradingSessionId>('london');
  const [alarmModalOpen, setAlarmModalOpen] = useState(false);
  const [testingAlarmSession, setTestingAlarmSession] = useState<TradingSessionId | null>(null);
  const [customLeadInputs, setCustomLeadInputs] = useState<Record<TradingSessionId, string>>({
    sydney: '',
    tokyo: '',
    london: '',
    new_york: '',
  });
  const [alarmFeedback, setAlarmFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stateRef = useRef<TradingSessionsState>(state);
  stateRef.current = state;

  // Monotonic sequence & FIFO promise queue prevent stale GET/PATCH responses from reverting toggles
  const mutationSeqRef = useRef(0);
  const patchQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!alarmModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAlarmModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [alarmModalOpen]);

  const loadSessionsState = useCallback(
    async (signal?: AbortSignal) => {
      const seqAtStart = mutationSeqRef.current;
      try {
        const res = await fetch('/api/sessions', {
          headers: authHeadersRef.current(),
          signal,
        });
        if (!res.ok || signal?.aborted) return;
        const data = (await res.json()) as TradingSessionsState;
        // Never overwrite local optimistic mutations that occurred while GET was in-flight
        if (mutationSeqRef.current !== seqAtStart) return;
        sessionsStateCache.set(scopeKey, data);
        stateRef.current = data;
        setState(data);
      } catch {
        // Ignore abort/transient errors while retaining cache
      }
    },
    [scopeKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSessionsState(controller.signal);
    return () => controller.abort();
  }, [loadSessionsState]);

  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const timezoneMode: SessionTimezoneMode = state.timezoneMode ?? 'tehran';
  const includeWeekends = state.includeWeekends ?? true;

  const displayTimeZone = useMemo(() => {
    if (timezoneMode === 'tehran') return 'Asia/Tehran';
    if (timezoneMode === 'utc') return 'UTC';
    return browserTz;
  }, [browserTz, timezoneMode]);

  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);

  const displayParts = useMemo(
    () => getTimePartsInZone(nowDate, displayTimeZone),
    [displayTimeZone, nowDate],
  );
  const displayOffsetMin = useMemo(
    () => getZoneOffsetMinutes(nowDate, displayTimeZone),
    [displayTimeZone, nowDate],
  );
  const tehranParts = useMemo(() => getTimePartsInZone(nowDate, 'Asia/Tehran'), [nowDate]);
  const utcParts = useMemo(() => getTimePartsInZone(nowDate, 'UTC'), [nowDate]);
  const nyParts = useMemo(() => getTimePartsInZone(nowDate, 'America/New_York'), [nowDate]);

  const computedSessions = useMemo(() => {
    return SESSION_DEFINITIONS.map((cfg) => ({
      cfg,
      status: computeWindowStatus(
        nowDate,
        cfg.timeZone,
        cfg.openHour,
        cfg.openMinute,
        cfg.closeHour,
        cfg.closeMinute,
        displayOffsetMin,
        !includeWeekends,
      ),
    }));
  }, [displayOffsetMin, includeWeekends, nowDate]);

  const nyseCashStatus = useMemo(
    () =>
      computeWindowStatus(
        nowDate,
        'America/New_York',
        9,
        30,
        16,
        0,
        displayOffsetMin,
        true,
      ),
    [displayOffsetMin, nowDate],
  );

  /**
   * Serialized optimistic mutation helper:
   * 1. Updates stateRef, sessionsStateCache, and React state immediately with zero flicker.
   * 2. Queues PATCH requests strictly in order so rapid clicks never race or snap back.
   * 3. Only applies the server response if no newer local mutation has occurred since.
   */
  const commitSessionsMutation = useCallback(
    (
      updater: (cur: TradingSessionsState) => {
        next: TradingSessionsState;
        patch: Partial<TradingSessionsState>;
      },
    ) => {
      const seq = ++mutationSeqRef.current;
      const { next, patch } = updater(stateRef.current);
      stateRef.current = next;
      sessionsStateCache.set(scopeKey, next);
      setState(next);

      const run = async () => {
        try {
          const res = await fetch('/api/sessions', {
            method: 'PATCH',
            headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(patch),
          });
          if (!res.ok) {
            if (seq === mutationSeqRef.current) {
              setAlarmFeedback({
                type: 'err',
                text:
                  lang === 'en'
                    ? 'Could not save alarm changes. Please try again.'
                    : 'ذخیره تغییرات آلارم انجام نشد. لطفاً دوباره تلاش کنید.',
              });
            }
            return;
          }
          const updated = (await res.json()) as TradingSessionsState;
          if (seq === mutationSeqRef.current) {
            sessionsStateCache.set(scopeKey, updated);
            stateRef.current = updated;
            setState(updated);
          }
        } catch {
          if (seq === mutationSeqRef.current) {
            setAlarmFeedback({
              type: 'err',
              text:
                lang === 'en'
                  ? 'Network error saving alarm settings.'
                  : 'خطای ارتباط با سرور هنگام ذخیره آلارم.',
            });
          }
        }
      };

      patchQueueRef.current = patchQueueRef.current.then(run, run);
      return patchQueueRef.current;
    },
    [lang, scopeKey],
  );

  const handleTimezoneModeChange = (mode: SessionTimezoneMode) => {
    void commitSessionsMutation((cur) => ({
      next: { ...cur, timezoneMode: mode },
      patch: { timezoneMode: mode },
    }));
  };

  const handleToggleIncludeWeekends = () => {
    setAlarmFeedback(null);
    void commitSessionsMutation((cur) => {
      const nextVal = !(cur.includeWeekends ?? true);
      return {
        next: { ...cur, includeWeekends: nextVal },
        patch: { includeWeekends: nextVal },
      };
    });
  };

  const handleToggleAlertOnOpen = (sessionId: TradingSessionId) => {
    setAlarmFeedback(null);
    void commitSessionsMutation((cur) => {
      const currentVal = Boolean(cur.alertOnOpen?.[sessionId]);
      const nextAlertOnOpen = {
        ...cur.alertOnOpen,
        [sessionId]: !currentVal,
      };
      return {
        next: { ...cur, alertOnOpen: nextAlertOnOpen },
        patch: { alertOnOpen: nextAlertOnOpen },
      };
    });
  };

  const handleRemovePreOpenMinute = (sessionId: TradingSessionId, minutes: number) => {
    setAlarmFeedback(null);
    void commitSessionsMutation((cur) => {
      const list = cur.preOpenMinutes?.[sessionId] ?? [];
      const nextList = list.filter((m) => m !== minutes);
      const nextPreOpen = {
        ...cur.preOpenMinutes,
        [sessionId]: nextList,
      };
      return {
        next: { ...cur, preOpenMinutes: nextPreOpen },
        patch: { preOpenMinutes: nextPreOpen },
      };
    });
  };

  const handleAddCustomLeadMinute = (sessionId: TradingSessionId) => {
    const cleaned = normalizeDigits(customLeadInputs[sessionId] ?? '');
    const mins = Number(cleaned);
    if (!cleaned || !Number.isFinite(mins) || mins < 1 || mins > 180) {
      setAlarmFeedback({
        type: 'err',
        text:
          lang === 'en'
            ? 'Enter a number between 1 and 180 minutes before session open.'
            : 'لطفاً عددی بین ۱ تا ۱۸۰ دقیقه قبل از باز شدن سشن وارد کنید.',
      });
      return;
    }

    setCustomLeadInputs((prev) => ({ ...prev, [sessionId]: '' }));
    setAlarmFeedback(null);
    void commitSessionsMutation((cur) => {
      const list = cur.preOpenMinutes?.[sessionId] ?? [];
      const nextList = Array.from(new Set([...list, mins]))
        .sort((a, b) => a - b)
        .slice(0, 6);
      const nextPreOpen = {
        ...cur.preOpenMinutes,
        [sessionId]: nextList,
      };
      return {
        next: { ...cur, preOpenMinutes: nextPreOpen },
        patch: { preOpenMinutes: nextPreOpen },
      };
    });
  };

  const handleClearSessionAlarms = (sessionId: TradingSessionId) => {
    setAlarmFeedback(null);
    void commitSessionsMutation((cur) => {
      const nextAlertOnOpen = { ...cur.alertOnOpen, [sessionId]: false };
      const nextPreOpen = {
        ...cur.preOpenMinutes,
        [sessionId]: [],
      };
      return {
        next: { ...cur, alertOnOpen: nextAlertOnOpen, preOpenMinutes: nextPreOpen },
        patch: {
          alertOnOpen: nextAlertOnOpen,
          preOpenMinutes: nextPreOpen,
        },
      };
    });
  };

  const handleTestSessionAlarm = async (sessionId: TradingSessionId) => {
    if (testingAlarmSession) return;
    setTestingAlarmSession(sessionId);
    setAlarmFeedback(null);
    try {
      const leads = stateRef.current.preOpenMinutes?.[sessionId] ?? [];
      const hasOpen = Boolean(stateRef.current.alertOnOpen?.[sessionId]);
      const mode = leads.length > 0 ? 'pre_open' : hasOpen ? 'open' : 'pre_open';
      const minutes = leads[0] ?? 15;
      const res = await fetch('/api/sessions/test-alarm', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ sessionId, mode, minutes }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAlarmFeedback({
          type: 'err',
          text:
            data.error ||
            (lang === 'en' ? 'Failed to send test session alarm.' : 'ارسال تست آلارم سشن ناموفق بود.'),
        });
      } else {
        playAlarmSound();
        setAlarmFeedback({
          type: 'ok',
          text:
            lang === 'en'
              ? 'Test session alarm sent to Telegram & Notifications.'
              : 'تست آلارم سشن به تلگرام و بخش اعلان‌ها ارسال شد.',
        });
      }
    } catch {
      setAlarmFeedback({
        type: 'err',
        text: lang === 'en' ? 'Network error sending test alarm.' : 'خطای ارتباط با سرور.',
      });
    } finally {
      setTestingAlarmSession(null);
    }
  };

  const selectedEntry =
    computedSessions.find((s) => s.cfg.id === selectedSessionId) ?? computedSessions[2];

  const getSessionTone = (isActive: boolean, isWeekend: boolean): TicketTone => {
    if (isActive) return 'emerald';
    if (isWeekend) return 'amber';
    return 'violet';
  };

  const selectedOpenEnabled = Boolean(state.alertOnOpen?.[selectedSessionId]);
  const selectedPreList = state.preOpenMinutes?.[selectedSessionId] ?? [];
  const selectedHasAnyAlarm = selectedOpenEnabled || selectedPreList.length > 0;
  const isTestingSelected = testingAlarmSession === selectedSessionId;

  const currentInputRaw = customLeadInputs[selectedSessionId] ?? '';
  const currentInputNormalized = normalizeDigits(currentInputRaw);
  const currentInputMins = currentInputNormalized ? Number(currentInputNormalized) : NaN;
  const isPreviewValid =
    Number.isFinite(currentInputMins) && currentInputMins >= 1 && currentInputMins <= 180;
  const previewAlertTime = isPreviewValid
    ? formatAlertClockBeforeOpen(selectedEntry.status.displayStartMin, currentInputMins)
    : null;

  return (
    <div className="animate-view-enter max-w-[1160px] mx-auto w-full px-3 sm:px-6 py-5 space-y-6">
      {/* Minimal Header + 4 Individual World Clock Boxes */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-[#F4F4F5]">
            {lang === 'en' ? 'Trading Sessions' : 'سشن‌های معاملاتی بازار'}
          </h1>

          {/* Clean Segmented Timezone Switcher */}
          <div className="inline-flex items-center gap-0.5 p-1 rounded-full bg-slate-100 dark:bg-[#171522] border border-slate-200/90 dark:border-[#2E2A42]">
            {(
              [
                { id: 'tehran', fa: 'تهران', en: 'Tehran' },
                { id: 'local', fa: 'سیستم', en: 'Local' },
                { id: 'utc', fa: 'UTC', en: 'UTC' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleTimezoneModeChange(opt.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  timezoneMode === opt.id
                    ? 'bg-violet-600 dark:bg-[#2B2640] text-white dark:text-[#DDD6FE]'
                    : 'text-slate-600 dark:text-[#8E8A9E] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {lang === 'en' ? opt.en : opt.fa}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Individual World Clock Boxes */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {[
            {
              key: 'selected',
              title: lang === 'en' ? 'Selected Zone' : 'ساعت انتخابی',
              subtitle: displayTimeZone,
              subtitleLtr: true,
              time: formatHms(displayParts.hour, displayParts.minute, displayParts.second),
            },
            {
              key: 'tehran',
              title: lang === 'en' ? 'Tehran' : 'تهران',
              subtitle: 'UTC+3:30',
              subtitleLtr: true,
              time: formatHms(tehranParts.hour, tehranParts.minute, tehranParts.second),
            },
            {
              key: 'ny',
              title: lang === 'en' ? 'New York' : 'نیویورک',
              subtitle: nyseCashStatus.isActive
                ? lang === 'en'
                  ? 'NYSE Open'
                  : 'وال‌استریت باز'
                : lang === 'en'
                  ? 'NYSE Closed'
                  : 'وال‌استریت بسته',
              subtitleLtr: false,
              time: formatHms(nyParts.hour, nyParts.minute, nyParts.second),
            },
            {
              key: 'utc',
              title: lang === 'en' ? 'Universal' : 'جهانی',
              subtitle: 'UTC / GMT',
              subtitleLtr: true,
              time: formatHms(utcParts.hour, utcParts.minute, utcParts.second),
            },
          ].map((clock) => (
            <div
              key={clock.key}
              className="rounded-2xl bg-white dark:bg-[#121118] border border-slate-200/95 dark:border-[#322E46] p-2.5 sm:p-3 flex flex-col gap-2"
            >
              <div className="rounded-xl bg-slate-50/90 dark:bg-[#1A1826] border border-slate-200/75 dark:border-[#2B2640] px-2.5 py-2 flex flex-col items-center gap-0.5 text-center">
                <span className="text-xs font-medium text-slate-600 dark:text-[#8E8A9E] truncate max-w-full">
                  {clock.title}
                </span>
                <span
                  dir={clock.subtitleLtr ? 'ltr' : undefined}
                  className="text-[10px] font-medium text-slate-500 dark:text-[#8E8A9E] truncate max-w-full"
                >
                  {clock.subtitle}
                </span>
              </div>

              <div className="rounded-xl bg-slate-100/80 dark:bg-[#171522] border border-slate-200/80 dark:border-[#2A263D] px-3 py-2.5 text-center">
                <span
                  dir="ltr"
                  className="inline-block font-mono-num text-lg sm:text-xl leading-none font-bold tracking-tight text-slate-950 dark:text-white tabular-nums"
                >
                  {clock.time}
                </span>
              </div>
            </div>
          ))}
        </div>
      </header>

      {/* Weekend Notice Banner when global FX/Equity markets are in Sat-Sun closure */}
      {computedSessions.some((s) => s.status.isCalendarWeekend) && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            includeWeekends
              ? 'bg-emerald-500/[0.07] border-emerald-500/25'
              : 'bg-amber-500/[0.08] border-amber-500/25'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div
              className={`font-semibold ${
                includeWeekends
                  ? 'text-emerald-800 dark:text-emerald-200'
                  : 'text-amber-800 dark:text-amber-200'
              }`}
            >
              {includeWeekends
                ? lang === 'en'
                  ? 'Weekend Market Closure · 24/7 Session Alarms Active'
                  : 'بازار جهانی در تعطیلات آخر هفته · آلارم‌ها در حالت ۲۴/۷ فعال هستند'
                : lang === 'en'
                  ? 'Weekend Closure (Sat–Sun) · Alarms Paused Until Monday'
                  : 'تعطیلی آخر هفته (شنبه و یکشنبه) · آلارم‌ها تا دوشنبه متوقف هستند'}
            </div>
            <div
              className={`text-[11px] ${
                includeWeekends
                  ? 'text-emerald-700/90 dark:text-emerald-300/85'
                  : 'text-amber-700/90 dark:text-amber-300/85'
              }`}
            >
              {includeWeekends
                ? lang === 'en'
                  ? 'Scheduled alarms continue firing on schedule through Saturday, Sunday & closed markets.'
                  : 'آلارم‌های سشن در روزهای تعطیل و بسته بودن بازار نیز سر ساعت ارسال می‌شوند و قطع نمی‌گردند.'
                : lang === 'en'
                  ? 'Turn on 24/7 Weekend Alarms if you want session alerts on Saturday & Sunday too.'
                  : 'برای دریافت آلارم در روزهای تعطیل و آخر هفته، گزینه «آلارم ۲۴/۷ در بازار تعطیل» را روشن کنید.'}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={includeWeekends}
            onClick={handleToggleIncludeWeekends}
            className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              includeWeekends
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-[#6EE7B7]'
                : 'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
            }`}
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>
              {includeWeekends
                ? lang === 'en'
                  ? '24/7 Weekend Alarms: ON'
                  : 'آلارم در بازار تعطیل: فعال'
                : lang === 'en'
                  ? '24/7 Weekend Alarms: OFF'
                  : 'آلارم در بازار تعطیل: خاموش'}
            </span>
          </button>
        </div>
      )}

      {/* 4 Perforated Ticket Session Cards (2x2 Spacious Layout) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {computedSessions.map(({ cfg, status }) => {
          const isSelected = selectedSessionId === cfg.id;
          const tone = getSessionTone(status.isActive, status.isWeekend);
          const toneCls = getTicketToneClasses(tone);
          const openEnabled = Boolean(state.alertOnOpen?.[cfg.id]);
          const preLeads = state.preOpenMinutes?.[cfg.id] ?? [];
          const hasAlarm = openEnabled || preLeads.length > 0;
          const [openStr = '--:--', closeStr = '--:--'] = status.displayWindowStr
            .split('–')
            .map((s) => s.trim());

          const closedReadinessPct = status.isWeekend
            ? 0
            : Math.max(
                4,
                Math.min(96, Math.round((1 - Math.min(status.secondsRemaining, 57600) / 57600) * 100)),
              );
          const ledPct = status.isActive ? status.progressPct : closedReadinessPct;

          const stubStatusLabel = status.isActive
            ? status.isCalendarWeekend
              ? lang === 'en'
                ? 'OPEN · 24/7'
                : 'باز · ۲۴/۷'
              : lang === 'en'
                ? 'OPEN'
                : 'باز'
            : status.isWeekend
              ? lang === 'en'
                ? 'WEEKEND'
                : 'تعطیل'
              : status.isCalendarWeekend
                ? lang === 'en'
                  ? '24/7 ARMED'
                  : 'تعطیل · ۲۴/۷'
                : lang === 'en'
                  ? 'CLOSED'
                  : 'بسته';

          return (
            <TicketCard
              key={cfg.id}
              tone={tone}
              selected={alarmModalOpen && isSelected}
              stubLabel={stubStatusLabel}
              stubSubLabel={status.localClockStr.slice(0, 5)}
              stubExtra={
                <button
                  type="button"
                  aria-pressed={hasAlarm}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedSessionId(cfg.id);
                    setAlarmFeedback(null);
                    setAlarmModalOpen(true);
                  }}
                  aria-label={
                    hasAlarm
                      ? lang === 'en'
                        ? 'Manage active session alarm'
                        : 'مدیریت آلارم فعال سشن'
                      : lang === 'en'
                        ? 'Set session alarm'
                        : 'تنظیم آلارم سشن'
                  }
                  title={
                    hasAlarm
                      ? lang === 'en'
                        ? 'Manage active session alarm'
                        : 'مدیریت آلارم فعال سشن'
                      : lang === 'en'
                        ? 'Set session alarm'
                        : 'تنظیم آلارم سشن'
                  }
                  className={`relative mt-0.5 w-8 h-8 inline-flex items-center justify-center rounded-full border transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                    hasAlarm
                      ? tone === 'emerald'
                        ? 'border-emerald-400/70 bg-emerald-500 text-white shadow-[0_0_14px_rgba(16,185,129,0.5)]'
                        : tone === 'amber'
                          ? 'border-amber-400/70 bg-amber-500 text-white shadow-[0_0_14px_rgba(245,158,11,0.5)]'
                          : 'border-indigo-400/70 bg-indigo-500 text-white shadow-[0_0_14px_rgba(99,102,241,0.5)]'
                      : 'border-slate-200/90 dark:border-white/[0.12] bg-slate-100/95 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5]'
                  }`}
                >
                  <Bell className="w-4 h-4 stroke-[1.9]" />
                </button>
              }
            >
              {/* Top Kicker Row */}
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-slate-900 dark:text-[#F4F4F5] truncate">
                  {lang === 'en' ? cfg.nameEn : cfg.nameFa}
                </div>
                {hasAlarm && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" aria-hidden="true" />
                    {lang === 'en'
                      ? [
                          openEnabled ? 'Open' : '',
                          ...preLeads.map((m) => `-${m}m`),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : [
                          openEnabled ? 'شروع' : '',
                          ...preLeads.map((m) => `${m}د قبل`),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </span>
                )}
              </div>

              {/* Oversized Monospace Hero Window Ratio */}
              <div className="space-y-0.5" dir="ltr">
                <div className="font-mono-num text-2xl sm:text-[30px] leading-none font-semibold tracking-tight tabular-nums flex items-baseline gap-1">
                  <span className={toneCls.heroPrimary}>{openStr}</span>
                  <span className="text-slate-300 dark:text-[#4A4463] font-light">/</span>
                  <span className="text-slate-950 dark:text-white">{closeStr}</span>
                </div>
                <div className="flex items-center gap-10 text-[10px] tracking-wider text-slate-400 dark:text-[#7E7894] pt-1">
                  <span>{lang === 'en' ? 'OPEN' : 'شروع'}</span>
                  <span>{lang === 'en' ? 'CLOSE' : 'پایان'}</span>
                </div>
              </div>

              {/* Segmented LED Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-[#9892AD]">
                    {status.isActive
                      ? lang === 'en'
                        ? 'Closes in'
                        : 'تا بسته شدن'
                      : status.isWeekend
                        ? lang === 'en'
                          ? 'Reopens Monday'
                          : 'بازگشایی دوشنبه'
                        : lang === 'en'
                          ? 'Opens in'
                          : 'تا باز شدن'}
                  </span>
                  <span
                    dir="ltr"
                    className="font-mono-num font-semibold text-slate-900 dark:text-[#F4F4F5] tabular-nums"
                  >
                    {formatCountdownSeconds(status.secondsRemaining, lang)}
                    {status.isActive && (
                      <span className="text-slate-400 dark:text-[#7E7894] font-normal">
                        {' '}
                        / {Math.round(status.progressPct)}%
                      </span>
                    )}
                  </span>
                </div>
                <SegmentedLedBar percent={ledPct} segments={20} tone={tone} />
              </div>
            </TicketCard>
          );
        })}
      </section>

      {/* Clean Focused Session Alarm Modal (Opens on Bell Click) */}
      {alarmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'en' ? 'Session Alarm Settings' : 'تنظیمات آلارم سشن'}
          onClick={() => setAlarmModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <section
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#121118] border border-slate-200/95 dark:border-[#322E46] shadow-2xl overflow-hidden"
          >
            {/* Minimal Modal Header (Session Title + Window + Close Button) */}
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 dark:border-[#272338] flex items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5] truncate">
                  {lang === 'en' ? selectedEntry.cfg.nameEn : selectedEntry.cfg.nameFa}
                </h2>
                <span
                  className="text-xs font-mono-num text-slate-400 dark:text-[#7E7894] shrink-0"
                  dir="ltr"
                >
                  · {selectedEntry.status.displayWindowStr}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setAlarmModalOpen(false)}
                aria-label={lang === 'en' ? 'Close' : 'بستن'}
                className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.1] bg-slate-100/90 dark:bg-[#1A1826] text-slate-600 dark:text-[#A9A3BE] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 pb-6 sm:pb-5 space-y-5 overflow-y-auto flex-1">
              {/* Quick Session Switcher (Fixed Indicator Dot -> Zero Width Shift on Toggle) */}
              <div className="flex flex-wrap items-center gap-2">
                {computedSessions.map(({ cfg }) => {
                  const active = cfg.id === selectedSessionId;
                  const sHasAlarm =
                    Boolean(state.alertOnOpen?.[cfg.id]) ||
                    (state.preOpenMinutes?.[cfg.id]?.length ?? 0) > 0;
                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(cfg.id);
                        setAlarmFeedback(null);
                      }}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-violet-500/70 bg-violet-500/12 text-violet-700 dark:text-[#DDD6FE]'
                          : 'border-slate-200 dark:border-[#2E2A42] text-slate-600 dark:text-[#8E8A9E] hover:border-slate-300 dark:hover:border-[#463F63]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                          sHasAlarm
                            ? 'bg-emerald-500 dark:bg-[#6EE7B7]'
                            : 'bg-slate-300/70 dark:bg-[#3A3550]'
                        }`}
                      />
                      <span>{lang === 'en' ? cfg.nameEn : cfg.nameFa}</span>
                    </button>
                  );
                })}
              </div>

              {!telegramStatus?.configured && (
                <p className="text-xs text-amber-700 dark:text-[#FCD34D]">
                  {lang === 'en'
                    ? 'Connect your Telegram bot in Bot settings to receive live push notifications.'
                    : 'برای دریافت پیام روی تلگرام، ربات را در بخش تنظیمات متصل کنید.'}
                </p>
              )}

              {/* Row 1: Alert Right On Open (Fixed-Width Switch Button -> Zero Jump) */}
              <div className="flex items-center justify-between gap-3 py-3.5 border-y border-slate-200/80 dark:border-[#272338]">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
                    {lang === 'en' ? 'Alert right when session opens' : 'آلارم در لحظه دقیق باز شدن سشن'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#8E8A9E] mt-0.5">
                    {lang === 'en'
                      ? 'Sends an instant notification at open time.'
                      : 'ارسال پیام فوری دقیقاً هنگام شروع سشن انتخابی.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedOpenEnabled}
                  onClick={() => handleToggleAlertOnOpen(selectedSessionId)}
                  className={`shrink-0 min-w-[104px] justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedOpenEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-slate-300 dark:border-[#3A3550] text-slate-600 dark:text-[#9892AD] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {selectedOpenEnabled ? (
                    <>
                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'en' ? 'Active' : 'فعال'}</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'en' ? 'Off' : 'غیرفعال'}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Row 1b: Keep Alarms Active on Closed Market / Weekends (24/7 Mode) */}
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200/80 dark:border-[#272338]">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
                    {lang === 'en'
                      ? 'Keep alarms active when market is closed (Weekends)'
                      : 'فعال بودن آلارم در بازار تعطیل (شنبه و یکشنبه)'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#8E8A9E] mt-0.5">
                    {lang === 'en'
                      ? 'Continue sending session alerts 7 days a week without pausing on weekends.'
                      : 'حتی در روزهای تعطیل و بسته بودن بازار نیز آلارم‌ها قطع نشوند و سر ساعت ارسال شوند.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeWeekends}
                  onClick={handleToggleIncludeWeekends}
                  className={`shrink-0 min-w-[104px] justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    includeWeekends
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-slate-300 dark:border-[#3A3550] text-slate-600 dark:text-[#9892AD] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {includeWeekends ? (
                    <>
                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'en' ? '24/7 On' : 'فعال ۲۴/۷'}</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'en' ? 'Mon–Fri' : 'فقط کاری'}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Row 2: Manual Pre-Open Reminder Input (Any Custom Minutes 1–180) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="custom-session-lead-input"
                    className="text-xs font-medium text-slate-700 dark:text-[#C8C3D8]"
                  >
                    {lang === 'en'
                      ? 'Custom reminder before session opens (minutes)'
                      : 'یادآور دستی پیش از شروع سشن (به دقیقه)'}
                  </label>
                  <span
                    dir={lang === 'en' ? 'ltr' : 'rtl'}
                    className="text-[11px] font-mono-num text-slate-400 dark:text-[#7E7894]"
                  >
                    {lang === 'en' ? '1–180 min' : '۱ تا ۱۸۰ دقیقه'}
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddCustomLeadMinute(selectedSessionId);
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-[#7E7894] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                    <input
                      id="custom-session-lead-input"
                      type="text"
                      inputMode="numeric"
                      value={currentInputRaw}
                      onChange={(e) => {
                        setCustomLeadInputs((prev) => ({
                          ...prev,
                          [selectedSessionId]: e.target.value,
                        }));
                        if (alarmFeedback?.type === 'err') setAlarmFeedback(null);
                      }}
                      placeholder={
                        lang === 'en'
                          ? 'e.g. 10, 20, 45 minutes before...'
                          : 'مثلاً ۱۰، ۲۰ یا ۴۵ دقیقه قبل از شروع...'
                      }
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#1B1926] border border-slate-200 dark:border-[#322E46] ps-9 pe-3.5 py-2.5 text-xs font-mono-num text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#6D6882] focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!currentInputNormalized}
                    className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-violet-500/55 bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'en' ? 'Add' : 'ثبت آلارم'}</span>
                  </button>
                </form>

                {/* Live Calculated Fire-Time Preview */}
                <div className="min-h-[18px] text-[11px] text-slate-500 dark:text-[#8E8A9E]">
                  {previewAlertTime ? (
                    <span className="text-violet-600 dark:text-[#C4B5FD] font-medium">
                      {lang === 'en'
                        ? `Alert fires at ${previewAlertTime} (${currentInputMins}m before open)`
                        : `زمان ارسال آلارم: ساعت ${previewAlertTime} (${currentInputMins} دقیقه قبل از باز شدن)`}
                    </span>
                  ) : (
                    <span>
                      {lang === 'en'
                        ? 'Enter how many minutes before open you want to be alerted.'
                        : 'دقیقه دلخواه را وارد کنید تا دقیقاً همان تایم قبل از باز شدن سشن آلارم ارسال شود.'}
                    </span>
                  )}
                </div>

                {/* Active Manual Reminders List (Stable min-height -> Zero Jump) */}
                <div className="min-h-[42px] flex flex-wrap items-center gap-2 rounded-xl bg-slate-50/80 dark:bg-[#171522] border border-slate-200/75 dark:border-[#272338] px-3 py-2">
                  {selectedPreList.length === 0 ? (
                    <span className="text-[11px] text-slate-400 dark:text-[#6D6882]">
                      {lang === 'en'
                        ? 'No pre-open reminders set for this session.'
                        : 'هنوز یادآور دستی برای این سشن ثبت نشده است.'}
                    </span>
                  ) : (
                    selectedPreList.map((mins) => {
                      const fireClock = formatAlertClockBeforeOpen(
                        selectedEntry.status.displayStartMin,
                        mins,
                      );
                      return (
                        <span
                          key={mins}
                          className="inline-flex items-center gap-1.5 ps-3 pe-2 py-1 rounded-full text-xs font-medium border bg-violet-500/12 border-violet-500/45 text-violet-700 dark:text-[#DDD6FE]"
                        >
                          <span className="font-mono-num">
                            {lang === 'en' ? `${mins}m before` : `${mins} دقیقه قبل`}
                          </span>
                          <span className="text-slate-400 dark:text-[#8E8A9E]" aria-hidden="true">
                            ·
                          </span>
                          <span dir="ltr" className="font-mono-num text-[11px] opacity-90">
                            {fireClock}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemovePreOpenMinute(selectedSessionId, mins)}
                            aria-label={lang === 'en' ? `Remove ${mins}m reminder` : `حذف یادآور ${mins} دقیقه قبل`}
                            className="w-4 h-4 inline-flex items-center justify-center rounded-full hover:bg-rose-500/20 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {alarmFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium border ${
                    alarmFeedback.type === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {alarmFeedback.text}
                </div>
              )}

              {/* Stable Anchored Footer Actions (Never Jumps When Toggling Off) */}
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-[#272338]">
                <button
                  type="button"
                  disabled={!selectedHasAnyAlarm}
                  onClick={() => handleClearSessionAlarms(selectedSessionId)}
                  className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-transparent text-rose-500 hover:bg-rose-500/10 hover:border-rose-500/30 disabled:text-slate-400 dark:disabled:text-[#554F6B] disabled:hover:bg-transparent disabled:hover:border-transparent disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {lang === 'en' ? 'Turn off all' : 'خاموش کردن همه'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleTestSessionAlarm(selectedSessionId)}
                  disabled={isTestingSelected}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-slate-300 dark:border-[#3A3550] text-slate-700 dark:text-[#E5E2F2] hover:border-violet-400/70 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isTestingSelected
                    ? lang === 'en'
                      ? 'Sending...'
                      : 'در حال ارسال...'
                    : lang === 'en'
                      ? 'Send Test Alert'
                      : 'تست ارسال آلارم'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
