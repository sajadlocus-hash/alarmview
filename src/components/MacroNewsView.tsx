import {
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Save,
  Send,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppLanguage,
  EconomicCalendarEvent,
  MacroDashboardResponse,
  MacroEventAlarmOverride,
  MacroImpactLevel,
  MacroNewsAlarmsState,
  SessionTimezoneMode,
  TelegramStatus,
} from '../../shared/types';
import {
  formatCountdownMs,
  resolveDisplayTimeZoneName,
} from '../../shared/sessions';
import {
  getTicketToneClasses,
  SegmentedLedBar,
  TicketCard,
  type TicketTone,
} from './TicketCard';

import { normalizeUserScopeKey } from '../lib/scopedStorage';

interface MacroNewsViewProps {
  lang: AppLanguage;
  userScopeKey?: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  telegramStatus: TelegramStatus | null;
}

const DATE_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();
const TIME_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();
const DAY_KEY_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();
const QUICK_PRE_MINUTES = [5, 10, 15, 30, 60] as const;

const DEFAULT_MACRO_ALARMS_STATE: MacroNewsAlarmsState = {
  timezoneMode: 'tehran',
  alertOnStart: true,
  defaultPreMinutes: [10],
  globalNote: '',
  eventOverrides: {},
  updatedAt: '',
};

function getBrowserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function resolveTimeZone(tzMode: SessionTimezoneMode): string {
  return resolveDisplayTimeZoneName(tzMode, getBrowserTz());
}

function getDayKey(timestampMs: number, tzMode: SessionTimezoneMode): string {
  const tz = resolveTimeZone(tzMode);
  let fmt = DAY_KEY_FMT_CACHE.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    DAY_KEY_FMT_CACHE.set(tz, fmt);
  }
  return fmt.format(new Date(timestampMs));
}

function formatEventDateTime(
  timestampMs: number,
  tzMode: SessionTimezoneMode,
  lang: AppLanguage,
): { dateLabel: string; timeLabel: string } {
  const timeZone = resolveTimeZone(tzMode);
  const locale = lang === 'en' ? 'en-US' : 'fa-IR';
  const dateKey = `${locale}|${timeZone}`;
  let dateFmt = DATE_FMT_CACHE.get(dateKey);
  if (!dateFmt) {
    dateFmt = new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    DATE_FMT_CACHE.set(dateKey, dateFmt);
  }
  let timeFmt = TIME_FMT_CACHE.get(timeZone);
  if (!timeFmt) {
    timeFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    TIME_FMT_CACHE.set(timeZone, timeFmt);
  }
  const d = new Date(timestampMs);
  return {
    dateLabel: dateFmt.format(d),
    timeLabel: timeFmt.format(d),
  };
}

function normalizeMinuteInput(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

function localizeMacroMetric(text: string, lang: AppLanguage): string {
  if (lang === 'en' || !text) return text;
  return text
    .replace(/\bHold\b/g, 'تثبیت')
    .replace(/\bHike\b/g, 'افزایش')
    .replace(/\bCut\b/g, 'کاهش')
    .replace(/\bEffective:/g, 'نرخ مؤثر:')
    .replace(/\bMoM:/g, 'ماهانه:')
    .replace(/\bYoY\b/g, 'سالانه')
    .replace(/\bMoM\b/g, 'ماهانه')
    .replace(/\bUnchanged\b/gi, 'بدون تغییر');
}

function formatCategoryLabel(
  category: EconomicCalendarEvent['category'],
  lang: AppLanguage,
): string {
  switch (category) {
    case 'rate':
      return lang === 'en' ? 'Fed & Rates' : 'نرخ بهره';
    case 'inflation':
      return lang === 'en' ? 'Inflation' : 'تورم';
    case 'employment':
      return lang === 'en' ? 'Jobs & Labor' : 'اشتغال';
    case 'growth':
      return lang === 'en' ? 'Growth & PMI' : 'رشد اقتصادی';
    default:
      return lang === 'en' ? 'Macro' : 'کلان';
  }
}

function formatImpactLabel(impact: MacroImpactLevel, lang: AppLanguage): string {
  if (lang === 'en') return `${impact} Impact`;
  return impact === 'High' ? 'اهمیت بسیار بالا' : 'اهمیت متوسط';
}

function computeIndicatorBarPercent(id: string, valueDisplay: string): number {
  const match = valueDisplay.match(/-?\d+(\.\d+)?/);
  const val = match ? Math.abs(Number(match[0])) : 50;
  if (!Number.isFinite(val)) return 55;
  switch (id) {
    case 'fed_rate':
      return Math.max(12, Math.min(100, (val / 7) * 100));
    case 'cpi':
    case 'ppi':
      return Math.max(12, Math.min(100, (val / 6) * 100));
    case 'unemployment':
      return Math.max(12, Math.min(100, (val / 8) * 100));
    case 'nfp':
      return Math.max(15, Math.min(100, (val / 350) * 100));
    default:
      return Math.max(15, Math.min(100, val * 12));
  }
}

let macroDashboardCache: MacroDashboardResponse | null = null;
const macroAlarmsCache = new Map<string, MacroNewsAlarmsState>();

type MacroAlarmsPatchPayload = Partial<MacroNewsAlarmsState> & {
  clearEventOverrideId?: string;
  patchEventOverride?: {
    eventId: string;
    override: MacroEventAlarmOverride | null;
  };
};

type CalendarFilterMode = 'today_upcoming' | 'all' | 'key_macro';

function MacroNewsView({
  lang,
  userScopeKey,
  authHeaders,
  telegramStatus,
}: MacroNewsViewProps) {
  const isFa = lang === 'fa';
  const scopeKey = normalizeUserScopeKey(userScopeKey);
  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  const [data, setData] = useState<MacroDashboardResponse | null>(
    () => macroDashboardCache,
  );
  const [alarmsState, setAlarmsState] = useState<MacroNewsAlarmsState>(
    () => macroAlarmsCache.get(scopeKey) ?? DEFAULT_MACRO_ALARMS_STATE,
  );
  const [loading, setLoading] = useState(() => macroDashboardCache === null);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [calendarFilter, setCalendarFilter] = useState<CalendarFilterMode>('today_upcoming');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Alarm & Note Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTargetId, setModalTargetId] = useState<string>('__default__');
  const [customMinuteInput, setCustomMinuteInput] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [modalFeedback, setModalFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [testingMode, setTestingMode] = useState<'pre_release' | 'start' | null>(
    null,
  );

  const mutationSeqRef = useRef(0);
  const patchQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadMacroData = useCallback(
    async (forceFresh = false, signal?: AbortSignal) => {
      if (forceFresh) {
        setRefreshing(true);
        setBannerMsg(null);
      }
      try {
        const res = await fetch(`/api/news${forceFresh ? '?fresh=1' : ''}`, {
          headers: authHeadersRef.current(),
          signal,
        });
        if (signal?.aborted) return;
        if (!res.ok) {
          if (forceFresh) {
            setBannerMsg({
              type: 'err',
              text: isFa ? 'خطا در بروزرسانی اخبار از سرور.' : 'Failed to refresh news feed.',
            });
          }
          return;
        }
        const json = (await res.json()) as MacroDashboardResponse;
        macroDashboardCache = json;
        setData(json);
        if (forceFresh) {
          setBannerMsg({
            type: 'ok',
            text: isFa
              ? `بروزرسانی زنده انجام شد · ${json.calendarEvents.length} رویداد اقتصادی آمریکا.`
              : `Live feed refreshed · ${json.calendarEvents.length} US macro events.`,
          });
        }
      } catch {
        if (forceFresh && !signal?.aborted) {
          setBannerMsg({
            type: 'err',
            text: isFa ? 'خطای شبکه در دریافت اخبار.' : 'Network error refreshing news.',
          });
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isFa],
  );

  const loadMacroAlarms = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch('/api/news/alarms', {
          headers: authHeadersRef.current(),
          signal,
        });
        if (!res.ok || signal?.aborted) return;
        const json = (await res.json()) as MacroNewsAlarmsState;
        macroAlarmsCache.set(scopeKey, json);
        setAlarmsState(json);
      } catch {
        // Keep defaults/cache
      }
    },
    [scopeKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMacroData(false, controller.signal);
    void loadMacroAlarms(controller.signal);
    const pollId = window.setInterval(() => {
      if (!document.hidden) {
        void loadMacroData(false);
      }
    }, 45_000);
    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [loadMacroAlarms, loadMacroData]);

  const enqueueAlarmsPatch = useCallback(
    (
      optimisticUpdater: (prev: MacroNewsAlarmsState) => MacroNewsAlarmsState,
      payload: MacroAlarmsPatchPayload,
    ) => {
      const seq = ++mutationSeqRef.current;
      setAlarmsState((prev) => {
        const next = optimisticUpdater(prev);
        macroAlarmsCache.set(scopeKey, next);
        return next;
      });

      const run = async () => {
        try {
          const res = await fetch('/api/news/alarms', {
            method: 'PATCH',
            headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload),
          });
          if (!res.ok) return;
          const saved = (await res.json()) as MacroNewsAlarmsState;
          if (mutationSeqRef.current === seq) {
            macroAlarmsCache.set(scopeKey, saved);
            setAlarmsState(saved);
          }
        } catch {
          // Keep optimistic UI state
        }
      };

      const nextTask = patchQueueRef.current.then(run, run);
      patchQueueRef.current = nextTask.catch(() => {});
    },
    [scopeKey],
  );

  const tzMode = alarmsState.timezoneMode;
  const nowMinute = Math.floor(nowMs / 60_000);
  const todayDayKey = useMemo(
    () => getDayKey(nowMinute * 60_000, tzMode),
    [nowMinute, tzMode],
  );

  const roadmapEvents = useMemo(
    () =>
      [...(data?.calendarEvents ?? [])].sort(
        (a, b) => a.timestampMs - b.timestampMs,
      ),
    [data],
  );

  const todayEvents = useMemo(
    () => roadmapEvents.filter((ev) => getDayKey(ev.timestampMs, tzMode) === todayDayKey),
    [roadmapEvents, todayDayKey, tzMode],
  );

  const todayNextRelease = useMemo(
    () => todayEvents.find((ev) => ev.timestampMs > nowMs) ?? null,
    [nowMs, todayEvents],
  );

  const roadmapStats = useMemo(() => {
    let completed = 0;
    let upcoming = 0;
    let todayOrUpcoming = 0;
    let keyMacroCount = 0;
    let nextId: string | null = null;
    for (const ev of roadmapEvents) {
      const isToday = getDayKey(ev.timestampMs, tzMode) === todayDayKey;
      if (ev.timestampMs <= nowMs) {
        completed += 1;
        if (isToday) todayOrUpcoming += 1;
      } else {
        upcoming += 1;
        todayOrUpcoming += 1;
        if (!nextId) nextId = ev.id;
      }
      if (ev.category === 'inflation' || ev.category === 'rate' || ev.impact === 'High') {
        keyMacroCount += 1;
      }
    }
    const total = roadmapEvents.length;
    const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, upcoming, todayOrUpcoming, keyMacroCount, nextId, progressPct };
  }, [nowMs, roadmapEvents, todayDayKey, tzMode]);

  const visibleRoadmapEvents = useMemo(() => {
    if (calendarFilter === 'all') return roadmapEvents;
    if (calendarFilter === 'key_macro') {
      return roadmapEvents.filter(
        (ev) => ev.category === 'inflation' || ev.category === 'rate' || ev.impact === 'High',
      );
    }
    // today_upcoming: keep all of today's events + all future events
    return roadmapEvents.filter(
      (ev) => ev.timestampMs > nowMs || getDayKey(ev.timestampMs, tzMode) === todayDayKey,
    );
  }, [calendarFilter, nowMs, roadmapEvents, todayDayKey, tzMode]);

  const nextHighUsdEvent = useMemo(() => {
    if (!roadmapEvents.length) return null;
    return (
      roadmapEvents.find(
        (ev) => ev.timestampMs > nowMs && ev.country === 'USD' && ev.impact === 'High',
      ) ??
      roadmapEvents.find((ev) => ev.timestampMs > nowMs) ??
      null
    );
  }, [nowMs, roadmapEvents]);

  const upcomingSwitcherEvents = useMemo(
    () => roadmapEvents.filter((ev) => ev.timestampMs > nowMs).slice(0, 8),
    [nowMs, roadmapEvents],
  );

  const selectedModalEvent = useMemo(
    () =>
      modalTargetId === '__default__'
        ? null
        : roadmapEvents.find((ev) => ev.id === modalTargetId) ?? null,
    [modalTargetId, roadmapEvents],
  );

  const openAlarmModal = useCallback(
    (targetId: string) => {
      setModalTargetId(targetId);
      setCustomMinuteInput('');
      setModalFeedback(null);
      if (targetId === '__default__') {
        setNoteDraft(alarmsState.globalNote ?? '');
      } else {
        setNoteDraft(alarmsState.eventOverrides?.[targetId]?.note ?? '');
      }
      setModalOpen(true);
    },
    [alarmsState.eventOverrides, alarmsState.globalNote],
  );

  const switchModalTarget = useCallback(
    (targetId: string) => {
      setModalTargetId(targetId);
      setCustomMinuteInput('');
      setModalFeedback(null);
      if (targetId === '__default__') {
        setNoteDraft(alarmsState.globalNote ?? '');
      } else {
        setNoteDraft(alarmsState.eventOverrides?.[targetId]?.note ?? '');
      }
    },
    [alarmsState.eventOverrides, alarmsState.globalNote],
  );

  const selectedPreMinutes = useMemo(() => {
    if (modalTargetId === '__default__') {
      return alarmsState.defaultPreMinutes ?? [];
    }
    const ov = alarmsState.eventOverrides?.[modalTargetId];
    return ov?.preMinutes !== undefined
      ? ov.preMinutes
      : alarmsState.defaultPreMinutes ?? [];
  }, [alarmsState.defaultPreMinutes, alarmsState.eventOverrides, modalTargetId]);

  const isSelectedOverridden = useMemo(() => {
    if (modalTargetId === '__default__') return false;
    return alarmsState.eventOverrides?.[modalTargetId]?.preMinutes !== undefined;
  }, [alarmsState.eventOverrides, modalTargetId]);

  const normalizedMinuteInput = normalizeMinuteInput(customMinuteInput);
  const parsedMinuteInput = normalizedMinuteInput
    ? Math.round(Number(normalizedMinuteInput))
    : NaN;
  const isValidMinuteInput =
    Number.isFinite(parsedMinuteInput) &&
    parsedMinuteInput >= 1 &&
    parsedMinuteInput <= 180;

  const previewTargetEvent = selectedModalEvent ?? nextHighUsdEvent;
  const previewFireClock =
    isValidMinuteInput && previewTargetEvent
      ? formatEventDateTime(
          previewTargetEvent.timestampMs - parsedMinuteInput * 60_000,
          tzMode,
          lang,
        )
      : null;

  const handleAddLeadMinute = (minuteOverride?: number) => {
    const mins = minuteOverride ?? parsedMinuteInput;
    if (!Number.isFinite(mins) || mins < 1 || mins > 180) {
      setModalFeedback({
        type: 'err',
        text: isFa
          ? 'عدد دقیقه را بین ۱ تا ۱۸۰ وارد کنید.'
          : 'Enter a number between 1 and 180 minutes.',
      });
      return;
    }

    const nextList = Array.from(new Set([...selectedPreMinutes, mins]))
      .sort((a, b) => a - b)
      .slice(0, 6);

    if (modalTargetId === '__default__') {
      enqueueAlarmsPatch(
        (prev) => ({
          ...prev,
          defaultPreMinutes: nextList,
          updatedAt: new Date().toISOString(),
        }),
        { defaultPreMinutes: nextList },
      );
    } else {
      enqueueAlarmsPatch(
        (prev) => ({
          ...prev,
          eventOverrides: {
            ...prev.eventOverrides,
            [modalTargetId]: {
              ...(prev.eventOverrides?.[modalTargetId] ?? {}),
              preMinutes: nextList,
            },
          },
          updatedAt: new Date().toISOString(),
        }),
        {
          patchEventOverride: {
            eventId: modalTargetId,
            override: { preMinutes: nextList },
          },
        },
      );
    }

    if (minuteOverride === undefined) {
      setCustomMinuteInput('');
    }
    setModalFeedback({
      type: 'ok',
      text: isFa
        ? `یادآور ${mins} دقیقه قبل از خبر فعال شد.`
        : `${mins}m pre-release reminder added.`,
    });
  };

  const handleRemoveLeadMinute = (mins: number) => {
    const nextList = selectedPreMinutes.filter((m) => m !== mins);

    if (modalTargetId === '__default__') {
      enqueueAlarmsPatch(
        (prev) => ({
          ...prev,
          defaultPreMinutes: nextList,
          updatedAt: new Date().toISOString(),
        }),
        { defaultPreMinutes: nextList },
      );
    } else {
      enqueueAlarmsPatch(
        (prev) => ({
          ...prev,
          eventOverrides: {
            ...prev.eventOverrides,
            [modalTargetId]: {
              ...(prev.eventOverrides?.[modalTargetId] ?? {}),
              preMinutes: nextList,
            },
          },
          updatedAt: new Date().toISOString(),
        }),
        {
          patchEventOverride: {
            eventId: modalTargetId,
            override: { preMinutes: nextList },
          },
        },
      );
    }
    setModalFeedback(null);
  };

  const handleResetEventToDefault = () => {
    if (modalTargetId === '__default__') return;
    const existingNote = alarmsState.eventOverrides?.[modalTargetId]?.note;
    if (existingNote) {
      enqueueAlarmsPatch(
        (prev) => {
          const nextOv = { ...prev.eventOverrides };
          nextOv[modalTargetId] = { note: existingNote };
          return {
            ...prev,
            eventOverrides: nextOv,
            updatedAt: new Date().toISOString(),
          };
        },
        {
          clearEventOverrideId: modalTargetId,
          eventOverrides: { [modalTargetId]: { note: existingNote } },
        },
      );
    } else {
      enqueueAlarmsPatch(
        (prev) => {
          const nextOv = { ...prev.eventOverrides };
          delete nextOv[modalTargetId];
          return {
            ...prev,
            eventOverrides: nextOv,
            updatedAt: new Date().toISOString(),
          };
        },
        { clearEventOverrideId: modalTargetId },
      );
    }
    setModalFeedback({
      type: 'ok',
      text: isFa
        ? 'زمان یادآور این خبر به حالت پیش‌فرض برگشت.'
        : 'Reset this event reminder to global default.',
    });
  };

  const handleSaveNote = () => {
    const clean = noteDraft.trim();
    if (modalTargetId === '__default__') {
      enqueueAlarmsPatch(
        (prev) => ({
          ...prev,
          globalNote: clean,
          updatedAt: new Date().toISOString(),
        }),
        { globalNote: clean },
      );
    } else if (!clean && !isSelectedOverridden) {
      enqueueAlarmsPatch(
        (prev) => {
          const nextOv = { ...prev.eventOverrides };
          delete nextOv[modalTargetId];
          return {
            ...prev,
            eventOverrides: nextOv,
            updatedAt: new Date().toISOString(),
          };
        },
        { clearEventOverrideId: modalTargetId },
      );
    } else {
      enqueueAlarmsPatch(
        (prev) => {
          const prevEntry = prev.eventOverrides?.[modalTargetId] ?? {};
          const nextOv = { ...prev.eventOverrides };
          nextOv[modalTargetId] = clean
            ? { ...prevEntry, note: clean }
            : prevEntry.preMinutes !== undefined
              ? { preMinutes: prevEntry.preMinutes }
              : {};
          if (
            !nextOv[modalTargetId].note &&
            nextOv[modalTargetId].preMinutes === undefined
          ) {
            delete nextOv[modalTargetId];
          }
          return {
            ...prev,
            eventOverrides: nextOv,
            updatedAt: new Date().toISOString(),
          };
        },
        {
          patchEventOverride: {
            eventId: modalTargetId,
            override: { note: clean },
          },
        },
      );
    }
    setNoteDraft(clean);
    setModalFeedback({
      type: 'ok',
      text: clean
        ? isFa
          ? 'یادداشت ذخیره شد و همراه آلارم تلگرام ارسال می‌شود.'
          : 'Note saved and attached to Telegram alerts.'
        : isFa
          ? 'یادداشت پاک شد.'
          : 'Note cleared.',
    });
  };

  const handleTestNewsAlarm = async (mode: 'pre_release' | 'start') => {
    if (testingMode) return;
    setTestingMode(mode);
    setModalFeedback(null);
    const sampleMins = selectedPreMinutes[0] ?? 10;
    try {
      const res = await fetch('/api/news/test-alarm', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          eventId: modalTargetId === '__default__' ? nextHighUsdEvent?.id : modalTargetId,
          mode,
          minutes: sampleMins,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setModalFeedback({
          type: 'err',
          text:
            json.error ||
            (isFa ? 'ارسال تست آلارم ناموفق بود.' : 'Test alarm failed.'),
        });
      } else {
        setModalFeedback({
          type: 'ok',
          text:
            mode === 'start'
              ? isFa
                ? 'تست آلارم لحظه شروع خبر به تلگرام ارسال شد.'
                : 'Start-of-news test alert sent to Telegram.'
              : isFa
                ? `تست یادآور ${sampleMins} دقیقه قبل از خبر به تلگرام ارسال شد.`
                : `Pre-release (${sampleMins}m) test alert sent to Telegram.`,
        });
      }
    } catch {
      setModalFeedback({
        type: 'err',
        text: isFa ? 'خطای ارتباط با سرور.' : 'Network error.',
      });
    } finally {
      setTestingMode(null);
    }
  };

  const handleSendScope = async (scope: 'default' | 'today') => {
    if (sendingKey) return;
    setSendingKey(scope);
    setBannerMsg(null);
    try {
      const res = await fetch('/api/news/send-telegram', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ scope }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg({
          type: 'err',
          text:
            json.error ||
            (isFa ? 'ارسال به تلگرام ناموفق بود.' : 'Failed to send to Telegram.'),
        });
      } else {
        setBannerMsg({
          type: 'ok',
          text:
            scope === 'today'
              ? isFa
                ? 'لیست کامل اخبار مهم امروز به تلگرام ارسال شد.'
                : "Today's US economic releases sent to Telegram."
              : isFa
                ? 'خلاصه شاخص‌های آمریکا و تقویم به تلگرام ارسال شد.'
                : 'US Macro digest sent to Telegram.',
        });
      }
    } catch {
      setBannerMsg({
        type: 'err',
        text: isFa ? 'خطای ارتباط با سرور.' : 'Network error.',
      });
    } finally {
      setSendingKey(null);
    }
  };

  const handleSendSingleToTelegram = async (
    key: string,
    payload: { title: string; meta?: string; summary?: string; url?: string },
  ) => {
    if (sendingKey) return;
    setSendingKey(key);
    setBannerMsg(null);
    try {
      const res = await fetch('/api/news/send-telegram', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg({
          type: 'err',
          text: json.error || (isFa ? 'ارسال ناموفق بود.' : 'Send failed.'),
        });
      } else {
        setBannerMsg({
          type: 'ok',
          text: isFa
            ? 'خبر با موفقیت به تلگرام ارسال شد.'
            : 'Sent to Telegram.',
        });
      }
    } catch {
      setBannerMsg({
        type: 'err',
        text: isFa ? 'خطای ارتباط با سرور.' : 'Network error.',
      });
    } finally {
      setSendingKey(null);
    }
  };

  const sendCalendarEvent = (ev: EconomicCalendarEvent) => {
    const dt = formatEventDateTime(ev.timestampMs, tzMode, lang);
    const meta = `[🇺🇸 USD · ${ev.impact}] ${dt.dateLabel} ${dt.timeLabel}${ev.actual ? ` | Actual: ${ev.actual}` : ''} | Est: ${ev.forecast || '—'} | Prev: ${ev.previous || '—'}`;
    const eventNote = alarmsState.eventOverrides?.[ev.id]?.note?.trim() ?? '';
    const globalNote = alarmsState.globalNote?.trim() ?? '';
    const combinedNote = [eventNote, globalNote].filter(Boolean).join('\n');
    const baseSummary = isFa ? ev.explanationFa : ev.explanationEn;
    const summaryWithNote = combinedNote
      ? `${baseSummary}\n\n📝 ${isFa ? 'یادداشت' : 'Note'}: ${combinedNote}`
      : baseSummary;
    void handleSendSingleToTelegram(`ev-${ev.id}`, {
      title: isFa ? ev.titleFa : ev.title,
      meta,
      summary: summaryWithNote,
    });
  };

  const nextEventMeta = nextHighUsdEvent
    ? formatEventDateTime(nextHighUsdEvent.timestampMs, tzMode, lang)
    : null;
  const nextEventRemainingMs = nextHighUsdEvent
    ? Math.max(0, nextHighUsdEvent.timestampMs - nowMs)
    : 0;
  const nextEventProximityPct = nextHighUsdEvent
    ? Math.max(
        8,
        Math.min(
          98,
          Math.round(
            (1 - Math.min(nextEventRemainingMs, 7 * 86400_000) / (7 * 86400_000)) *
              100,
          ),
        ),
      )
    : 0;

  const defaultLeadsText =
    (alarmsState.defaultPreMinutes ?? []).length > 0
      ? isFa
        ? `${alarmsState.defaultPreMinutes.join(' و ')} دقیقه قبل`
        : `${alarmsState.defaultPreMinutes.join(', ')}m before`
      : isFa
        ? 'بدون پیش‌آلارم'
        : 'No pre-alert';

  return (
    <div className="animate-view-enter max-w-[1180px] mx-auto w-full px-3 sm:px-6 py-5 space-y-5">
      {/* Header & Live Refresh Controls */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-[#F4F4F5]">
              {isFa
                ? 'اخبار مهم آمریکا و کریپتو · تقویم زنده'
                : 'US Macro & Crypto Live News Hub'}
            </h1>
            {data && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${refreshing ? 'animate-ping' : 'animate-pulse'}`} />
                {isFa ? 'زنده و متصل' : 'Live Sync'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#8E8A9E]">
            <span>
              {isFa
                ? 'تقویم اقتصادی لحظه‌ای آمریکا (CPI، نرخ بهره، PPI، اشتغال) همراه با شمارش معکوس و شاخص‌های کلان'
                : 'Real-time US economic releases (CPI, FOMC, PPI, Jobs) with live countdowns & macro indicators'}
            </span>
            {data?.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums" dir="ltr">
                  {new Date(data.updatedAt).toLocaleTimeString(
                    isFa ? 'fa-IR' : 'en-GB',
                    { hour12: false },
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                onClick={() =>
                  enqueueAlarmsPatch(
                    (prev) => ({
                      ...prev,
                      timezoneMode: opt.id,
                      updatedAt: new Date().toISOString(),
                    }),
                    { timezoneMode: opt.id },
                  )
                }
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  tzMode === opt.id
                    ? 'bg-violet-600 dark:bg-[#2B2640] text-white dark:text-[#DDD6FE]'
                    : 'text-slate-600 dark:text-[#8E8A9E] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {isFa ? opt.fa : opt.en}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openAlarmModal('__default__')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-violet-500/45 bg-violet-500/12 text-violet-700 dark:text-[#DDD6FE] hover:bg-violet-500/20 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>
              {isFa ? 'تنظیمات آلارم' : 'Alarm Settings'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void loadMacroData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            {refreshing
              ? isFa
                ? 'در حال دریافت...'
                : 'Refreshing...'
              : isFa
                ? 'رفرش و بروزرسانی'
                : 'Refresh Live'}
          </button>

          {telegramStatus?.configured && (
            <button
              type="button"
              onClick={() => void handleSendScope('default')}
              disabled={sendingKey !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-[#3A3550] text-slate-700 dark:text-[#DDD6FE] hover:border-violet-400/70 text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingKey === 'default'
                ? '...'
                : isFa
                  ? 'ارسال خلاصه'
                  : 'Send Digest'}
            </button>
          )}
        </div>
      </header>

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

      {loading && !data ? (
        <div className="py-16 flex justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-slate-300 dark:border-zinc-700 border-t-violet-500 animate-spin" />
        </div>
      ) : (
        <>
          {/* Hero Spotlight Ticket: Next High-Impact Release Countdown Timer */}
          {nextHighUsdEvent && nextEventMeta && (
            <TicketCard
              tone="rose"
              stubLabel={isFa ? 'مهم برای کریپتو' : 'CRYPTO IMPACT'}
              stubSubLabel="🇺🇸 USD"
              stubExtra={
                <button
                  type="button"
                  onClick={() => openAlarmModal(nextHighUsdEvent.id)}
                  title={
                    isFa
                      ? 'تنظیم آلارم قبل از خبر و یادداشت'
                      : 'Set pre-news alarm & note'
                  }
                  className="mt-0.5 w-8 h-8 inline-flex items-center justify-center rounded-full border border-rose-400/70 bg-rose-500 text-white shadow-[0_0_14px_rgba(244,63,94,0.45)] transition-transform active:scale-95 cursor-pointer"
                >
                  <Bell className="w-4 h-4 stroke-[1.9]" />
                </button>
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-rose-600 dark:text-[#FDA4AF]">
                  {isFa
                    ? 'مهم‌ترین رویداد اقتصادی پیش‌رو'
                    : 'NEXT MAJOR RELEASE'}
                </span>
                <span
                  className="font-mono-num text-slate-500 dark:text-[#8E8A9E]"
                  dir="ltr"
                >
                  {nextEventMeta.dateLabel} · {nextEventMeta.timeLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                    {isFa ? nextHighUsdEvent.titleFa : nextHighUsdEvent.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#9892AD] max-w-2xl">
                    {isFa
                      ? nextHighUsdEvent.explanationFa
                      : nextHighUsdEvent.explanationEn}
                  </p>
                </div>

                <div className="flex items-end gap-5 shrink-0" dir="ltr">
                  <div>
                    <div className="font-mono-num text-2xl sm:text-[28px] leading-none font-semibold text-rose-600 dark:text-[#FDA4AF] tabular-nums">
                      {formatCountdownMs(nextEventRemainingMs, lang)}
                    </div>
                    <div className="text-[10px] tracking-wider text-slate-400 dark:text-[#7E7894] mt-1">
                      {isFa ? 'شمارش معکوس' : 'COUNTDOWN'}
                    </div>
                  </div>
                  {(nextHighUsdEvent.forecast || nextHighUsdEvent.previous) && (
                    <div className="text-right">
                      <div className="font-mono-num text-base font-semibold tabular-nums">
                        <span className="text-slate-950 dark:text-white">
                          {nextHighUsdEvent.forecast || '—'}
                        </span>
                        <span className="text-slate-400 dark:text-[#5B5575]"> / </span>
                        <span className="text-slate-500 dark:text-[#8E8A9E]">
                          {nextHighUsdEvent.previous || '—'}
                        </span>
                      </div>
                      <div className="text-[10px] tracking-wider text-slate-400 dark:text-[#7E7894] mt-0.5">
                        {isFa ? 'پیش‌بینی / قبلی' : 'EST / PREV'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <SegmentedLedBar
                  percent={nextEventProximityPct}
                  segments={24}
                  tone="rose"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    {isFa ? 'آلارم شروع خبر فعال (بلا استثا)' : 'Start Alert Always On'}
                  </span>
                  {(() => {
                    const nextOv = alarmsState.eventOverrides?.[nextHighUsdEvent.id];
                    const nextLeads =
                      nextOv?.preMinutes !== undefined
                        ? nextOv.preMinutes
                        : alarmsState.defaultPreMinutes;
                    if (!nextLeads || nextLeads.length === 0) return null;
                    return (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/12 border border-violet-500/30 text-violet-700 dark:text-[#DDD6FE] font-medium font-mono-num">
                        <Clock className="w-3 h-3" />
                        {isFa
                          ? `یادآور: ${nextLeads.join(' و ')} دقیقه قبل`
                          : `Remind: ${nextLeads.join(', ')}m before`}
                      </span>
                    );
                  })()}
                </div>

                {telegramStatus?.configured && (
                  <button
                    type="button"
                    onClick={() => sendCalendarEvent(nextHighUsdEvent)}
                    disabled={sendingKey === `ev-${nextHighUsdEvent.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-slate-300 dark:border-[#3A3550] text-slate-700 dark:text-[#E5E2F2] hover:border-rose-400/70 text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-3 h-3" />
                    {isFa ? 'ارسال به تلگرام' : 'Send to Telegram'}
                  </button>
                )}
              </div>
            </TicketCard>
          )}

          {/* SECTION 1: Today's Important US Economic Releases */}
          {todayEvents.length > 0 && (
            <section className="rounded-2xl bg-gradient-to-br from-rose-500/[0.06] via-white to-amber-500/[0.05] dark:from-[#1B131A] dark:via-[#14131B] dark:to-[#181622] border border-rose-500/30 dark:border-rose-500/35 overflow-hidden shadow-sm">
              <div className="px-4 sm:px-5 py-3.5 border-b border-rose-500/20 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5]">
                        {isFa
                          ? `اخبار مهم امروز اقتصاد آمریکا (${todayEvents.length} مورد)`
                          : `Today's Key US Economic Releases (${todayEvents.length})`}
                      </h2>
                      {todayNextRelease ? (
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-mono-num font-bold text-rose-700 dark:text-rose-300 tabular-nums"
                        >
                          <Clock className="w-3 h-3" />
                          {formatCountdownMs(todayNextRelease.timestampMs - nowMs, lang)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Check className="w-3 h-3" />
                          {isFa ? 'تمام اخبار امروز منتشر شد' : 'All today releases published'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#9892AD] mt-0.5">
                      {isFa
                        ? 'به‌روزترین زمان انتشار (تهران / سیستم / UTC) همراه با آمار اعلام‌شده، پیش‌بینی و قبلی'
                        : 'Live release schedule with Actual, Forecast, Previous & instant crypto bias'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadMacroData(true)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-rose-500/30 bg-white/80 dark:bg-[#1C1A26] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-rose-400 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                    {isFa ? 'رفرش اعداد' : 'Refresh'}
                  </button>

                  {telegramStatus?.configured && (
                    <button
                      type="button"
                      onClick={() => void handleSendScope('today')}
                      disabled={sendingKey !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 shadow-sm"
                    >
                      <Send className="w-3 h-3" />
                      {sendingKey === 'today'
                        ? '...'
                        : isFa
                          ? 'ارسال اخبار امروز به تلگرام'
                          : "Send Today's News"}
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3.5 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                {todayEvents.map((ev) => {
                  const dt = formatEventDateTime(ev.timestampMs, tzMode, lang);
                  const isPassed = ev.timestampMs <= nowMs;
                  const evOverride = alarmsState.eventOverrides?.[ev.id];
                  const hasCustomConfig =
                    evOverride?.preMinutes !== undefined || Boolean(evOverride?.note?.trim());

                  return (
                    <div
                      key={`today-${ev.id}`}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        isPassed
                          ? 'bg-white/80 dark:bg-[#14141B] border-emerald-500/30'
                          : 'bg-white/95 dark:bg-[#14131D] border-rose-500/25 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              dir="ltr"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] font-mono-num font-bold text-slate-800 dark:text-zinc-100"
                            >
                              <Clock className="w-3 h-3 text-rose-500" />
                              {dt.timeLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md font-semibold ${
                                ev.impact === 'High'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {formatImpactLabel(ev.impact, lang)}
                            </span>
                            {ev.cryptoSignal && ev.cryptoSignal !== 'neutral' && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                                  ev.cryptoSignal === 'bullish'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {ev.cryptoSignal === 'bullish' ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : (
                                  <TrendingDown className="w-3 h-3" />
                                )}
                                {ev.cryptoSignal === 'bullish'
                                  ? isFa
                                    ? 'به نفع کریپتو'
                                    : 'Crypto Bullish'
                                  : isFa
                                    ? 'فشار روی کریپتو'
                                    : 'Crypto Bearish'}
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5] leading-snug">
                            {isFa ? ev.titleFa : ev.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openAlarmModal(ev.id)}
                            title={isFa ? 'تنظیم آلارم و یادداشت' : 'Configure alarm & note'}
                            className={`w-7 h-7 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
                              hasCustomConfig
                                ? 'border-violet-400 bg-violet-500 text-white'
                                : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-zinc-300 hover:border-violet-400'
                            }`}
                          >
                            <Bell className="w-3.5 h-3.5" />
                          </button>
                          {telegramStatus?.configured && (
                            <button
                              type="button"
                              onClick={() => sendCalendarEvent(ev)}
                              disabled={sendingKey === `ev-${ev.id}`}
                              title={isFa ? 'ارسال به تلگرام' : 'Send to Telegram'}
                              className="w-7 h-7 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-zinc-300 hover:border-rose-400 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Actual / Forecast / Previous Numbers Strip */}
                      <div className="grid grid-cols-3 gap-2 text-center" dir="ltr">
                        <div
                          className={`rounded-lg px-2 py-1.5 border ${
                            ev.actual
                              ? 'bg-emerald-500/10 border-emerald-500/35'
                              : 'bg-slate-50 dark:bg-[#0E0E13] border-slate-200/70 dark:border-white/[0.06]'
                          }`}
                        >
                          <div className="text-[10px] text-slate-400">
                            {isFa ? 'اعلام‌شده' : 'Actual'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                            {ev.actual || '—'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#0E0E13] border border-slate-200/70 dark:border-white/[0.06] px-2 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {isFa ? 'پیش‌بینی' : 'Forecast'}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                            {ev.forecast || '—'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#0E0E13] border border-slate-200/70 dark:border-white/[0.06] px-2 py-1.5">
                          <div className="text-[10px] text-slate-400">
                            {isFa ? 'قبلی' : 'Previous'}
                          </div>
                          <div className="font-mono-num text-xs font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                            {ev.previous || '—'}
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-[#9892AD] leading-relaxed">
                        {isFa ? ev.explanationFa : ev.explanationEn}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 3: Crypto Macro Roadmap & US Economic Calendar */}
          <section className="rounded-2xl bg-white dark:bg-[#121118] border border-slate-200/95 dark:border-[#322E46] overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 dark:border-[#272338] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-violet-500/12 border border-violet-500/25 text-violet-600 dark:text-[#C4B5FD] flex items-center justify-center shrink-0 mt-0.5">
                  <Route className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5]">
                      {isFa
                        ? 'تقویم و رود مپ رویدادهای اقتصاد آمریکا'
                        : 'US Economic Calendar & Roadmap'}
                    </h2>
                    {roadmapStats.total > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 font-mono-num tabular-nums">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {isFa
                            ? `${roadmapStats.completed} از ${roadmapStats.total} منتشر شده`
                            : `${roadmapStats.completed}/${roadmapStats.total} Released`}
                        </span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openAlarmModal('__default__')}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/12 border border-violet-500/30 text-[11px] font-medium text-violet-700 dark:text-[#DDD6FE] hover:bg-violet-500/20 transition-colors cursor-pointer"
                    >
                      <Bell className="w-3 h-3" />
                      <span>
                        {isFa
                          ? `شروع خبر فعال · پیش‌فرض: ${defaultLeadsText}`
                          : `Start Alert On · Default: ${defaultLeadsText}`}
                      </span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-[#8E8A9E]">
                    {isFa
                      ? 'آلارم لحظه شروع برای تمام اخبار مهم بلا استثا فعال است؛ با زنگوله هر خبر می‌توانید دقیقه پیش‌آلارم و یادداشت ست کنید.'
                      : 'Start-of-release alerts are unconditionally active; click any event bell to customize pre-release minutes & personal notes.'}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-0.5 p-1 rounded-full bg-slate-100 dark:bg-[#1B1926] border border-slate-200/80 dark:border-[#2E2A42] shrink-0">
                <button
                  type="button"
                  onClick={() => setCalendarFilter('today_upcoming')}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    calendarFilter === 'today_upcoming'
                      ? 'bg-violet-600 dark:bg-[#2B2640] text-white dark:text-[#DDD6FE]'
                      : 'text-slate-600 dark:text-[#8E8A9E] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {isFa
                    ? `امروز و پیش‌رو (${roadmapStats.todayOrUpcoming})`
                    : `Today & Upcoming (${roadmapStats.todayOrUpcoming})`}
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarFilter('key_macro')}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    calendarFilter === 'key_macro'
                      ? 'bg-violet-600 dark:bg-[#2B2640] text-white dark:text-[#DDD6FE]'
                      : 'text-slate-600 dark:text-[#8E8A9E] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {isFa
                    ? `تورم و نرخ بهره (${roadmapStats.keyMacroCount})`
                    : `CPI / FOMC / High (${roadmapStats.keyMacroCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarFilter('all')}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    calendarFilter === 'all'
                      ? 'bg-violet-600 dark:bg-[#2B2640] text-white dark:text-[#DDD6FE]'
                      : 'text-slate-600 dark:text-[#8E8A9E] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {isFa
                    ? `همه (${roadmapStats.total})`
                    : `All (${roadmapStats.total})`}
                </button>
              </div>
            </div>

            {roadmapStats.total > 0 && (
              <div className="px-4 sm:px-5 pt-3.5 pb-1">
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1E1B2B] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-violet-500 transition-all duration-500"
                    style={{ width: `${roadmapStats.progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="p-4 sm:p-5">
              {visibleRoadmapEvents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-[#8E8A9E]">
                  {isFa
                    ? 'رویدادی در این فیلتر یافت نشد. می‌توانید تب «همه» را انتخاب کنید یا رفرش بزنید.'
                    : 'No events in this filter. Switch to All or click Refresh Live.'}
                </div>
              ) : (
                <div className="relative space-y-3">
                  {visibleRoadmapEvents.map((ev, index) => {
                    const dt = formatEventDateTime(ev.timestampMs, tzMode, lang);
                    const isPassed = ev.timestampMs <= nowMs;
                    const isNextUp = ev.id === roadmapStats.nextId;
                    const diffMs = Math.max(0, ev.timestampMs - nowMs);
                    const isLast = index === visibleRoadmapEvents.length - 1;
                    const evOverride = alarmsState.eventOverrides?.[ev.id];
                    const effectivePre =
                      evOverride?.preMinutes !== undefined
                        ? evOverride.preMinutes
                        : alarmsState.defaultPreMinutes;
                    const evNote = evOverride?.note?.trim() ?? '';
                    const hasCustomConfig =
                      evOverride?.preMinutes !== undefined || Boolean(evNote);

                    return (
                      <div key={ev.id} className="relative flex gap-3 sm:gap-4">
                        <div className="relative flex flex-col items-center shrink-0 pt-3">
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className={`absolute top-8 bottom-[-18px] w-0.5 ${
                                isPassed
                                  ? 'bg-emerald-500/45'
                                  : 'bg-slate-200 dark:bg-[#2E2A42]'
                              }`}
                            />
                          )}

                          {isPassed ? (
                            <span
                              title={isFa ? 'منتشر شد' : 'Completed'}
                              className="relative z-10 w-7 h-7 rounded-full bg-emerald-500/15 border-2 border-emerald-500 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-sm"
                            >
                              <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                            </span>
                          ) : isNextUp ? (
                            <span
                              title={isFa ? 'رویداد بعدی' : 'Next Up'}
                              className="relative z-10 w-7 h-7 rounded-full bg-rose-500/15 border-2 border-rose-500 text-rose-500 flex items-center justify-center"
                            >
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                            </span>
                          ) : (
                            <span
                              title={isFa ? 'در صف انتظار' : 'Upcoming'}
                              className="relative z-10 w-7 h-7 rounded-full bg-slate-100 dark:bg-[#1B1926] border-2 border-slate-300 dark:border-[#3B3654] text-slate-400 dark:text-[#8E8A9E] flex items-center justify-center"
                            >
                              <Clock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>

                        <div
                          className={`flex-1 min-w-0 rounded-xl border p-3.5 transition-colors ${
                            isPassed
                              ? 'bg-emerald-500/[0.03] dark:bg-emerald-500/[0.03] border-emerald-500/25 opacity-90'
                              : isNextUp
                                ? 'bg-rose-500/[0.04] dark:bg-[#191522] border-rose-500/45 shadow-sm'
                                : 'bg-slate-50/75 dark:bg-[#16141F] border-slate-200/85 dark:border-[#2C283E]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span
                                  dir="ltr"
                                  className="font-mono-num font-semibold text-slate-700 dark:text-[#DDD6FE]"
                                >
                                  {dt.dateLabel} · {dt.timeLabel}
                                </span>

                                <span className="text-slate-300 dark:text-[#4A4463]">·</span>

                                <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/[0.06] text-slate-700 dark:text-[#D5D1E4] font-medium">
                                  🇺🇸 {formatCategoryLabel(ev.category, lang)}
                                </span>

                                <span
                                  className={`px-2 py-0.5 rounded-md font-medium ${
                                    ev.impact === 'High'
                                      ? 'bg-rose-500/12 text-rose-600 dark:text-[#FDA4AF]'
                                      : 'bg-amber-500/12 text-amber-600 dark:text-[#FCD34D]'
                                  }`}
                                >
                                  {formatImpactLabel(ev.impact, lang)}
                                </span>

                                {isPassed ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                                    <Check className="w-3 h-3" />
                                    {isFa ? 'منتشر شد' : 'Released'}
                                  </span>
                                ) : isNextUp ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-[#FDA4AF] font-semibold">
                                    <span>{isFa ? 'رویداد بعدی:' : 'Next Up:'}</span>
                                    <span dir="ltr" className="font-mono-num tabular-nums">
                                      {formatCountdownMs(diffMs, lang)}
                                    </span>
                                  </span>
                                ) : (
                                  <span
                                    dir="ltr"
                                    className="font-mono-num text-violet-600 dark:text-[#C4B5FD] font-medium tabular-nums"
                                  >
                                    {formatCountdownMs(diffMs, lang)}
                                  </span>
                                )}

                                {!isPassed && effectivePre.length > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/12 text-violet-700 dark:text-[#DDD6FE] font-medium font-mono-num">
                                    <Bell className="w-3 h-3" />
                                    {isFa
                                      ? `${effectivePre.join('، ')}د قبل + شروع`
                                      : `${effectivePre.join(',')}m + Start`}
                                  </span>
                                )}
                              </div>

                              <div
                                className={`text-sm font-bold ${
                                  isPassed
                                    ? 'text-slate-700 dark:text-[#D4D4D8]'
                                    : 'text-slate-950 dark:text-[#F4F4F5]'
                                }`}
                              >
                                {isFa ? ev.titleFa : ev.title}
                              </div>

                              <p className="text-xs text-slate-500 dark:text-[#9892AD]">
                                {isFa ? ev.explanationFa : ev.explanationEn}
                              </p>

                              {evNote && (
                                <div className="inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-200 max-w-full">
                                  <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span className="break-words whitespace-pre-wrap">
                                    {evNote}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                              <div className="text-end" dir="ltr">
                                {ev.actual ? (
                                  <div className="font-mono-num text-xs sm:text-sm font-semibold tabular-nums flex items-center gap-1.5 justify-end">
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                                      {ev.actual}
                                    </span>
                                    <span className="text-slate-400 dark:text-[#5B5575]">/</span>
                                    <span className="text-slate-600 dark:text-[#C4B5FD]">
                                      {ev.forecast || '—'}
                                    </span>
                                    <span className="text-slate-400 dark:text-[#5B5575]">/</span>
                                    <span className="text-slate-500 dark:text-[#8E8A9E]">
                                      {ev.previous || '—'}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="font-mono-num text-xs sm:text-sm font-semibold tabular-nums">
                                    <span className="text-slate-950 dark:text-white">
                                      {ev.forecast || '—'}
                                    </span>
                                    <span className="text-slate-300 dark:text-[#4A4463]"> / </span>
                                    <span className="text-slate-500 dark:text-[#8E8A9E]">
                                      {ev.previous || '—'}
                                    </span>
                                  </div>
                                )}
                                <div className="text-[10px] text-slate-400 dark:text-[#7E7894]">
                                  {ev.actual
                                    ? isFa
                                      ? 'اعلام‌شده / پیش‌بینی / قبلی'
                                      : 'Actual / Est / Prev'
                                    : isFa
                                      ? 'پیش‌بینی / قبلی'
                                      : 'Est / Prev'}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => openAlarmModal(ev.id)}
                                title={
                                  isFa
                                    ? 'تنظیم آلارم و یادداشت این خبر'
                                    : 'Configure alarm & note'
                                }
                                className={`w-8 h-8 inline-flex items-center justify-center rounded-full border transition-all duration-150 active:scale-95 cursor-pointer ${
                                  hasCustomConfig
                                    ? 'border-violet-400/70 bg-violet-500 text-white shadow-[0_0_12px_rgba(139,92,246,0.45)]'
                                    : 'border-slate-200 dark:border-[#3A3550] bg-white dark:bg-[#171522] text-slate-600 dark:text-[#D5D1E4] hover:border-violet-400/70 hover:text-violet-600 dark:hover:text-[#DDD6FE]'
                                }`}
                              >
                                <Bell className="w-3.5 h-3.5 stroke-[1.9]" />
                              </button>

                              {telegramStatus?.configured && (
                                <button
                                  type="button"
                                  onClick={() => sendCalendarEvent(ev)}
                                  disabled={sendingKey === `ev-${ev.id}`}
                                  title={
                                    isFa ? 'ارسال به تلگرام' : 'Send to Telegram'
                                  }
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-[#3A3550] text-slate-600 dark:text-[#D5D1E4] hover:border-violet-400/70 hover:text-violet-600 dark:hover:text-[#DDD6FE] cursor-pointer disabled:opacity-50 transition-colors"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* SECTION 4: 6 Official US Macro Indicators (FRED) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5]">
                {isFa
                  ? 'شاخص‌های کلان و رسمی اقتصاد آمریکا (فدرال رزرو)'
                  : 'Official US Macro Indicators (FRED)'}
              </h2>
              <span className="text-xs text-slate-400 dark:text-[#7E7894]">
                {isFa ? 'مقدار فعلی / دوره قبل' : 'Current / Previous'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {(data?.indicators ?? []).map((ind) => {
                const tone: TicketTone =
                  ind.deltaDirection === 'up'
                    ? 'rose'
                    : ind.deltaDirection === 'down'
                      ? 'emerald'
                      : 'violet';
                const toneCls = getTicketToneClasses(tone);
                const ledPct = computeIndicatorBarPercent(
                  ind.id,
                  ind.valueDisplay,
                );

                return (
                  <TicketCard
                    key={ind.id}
                    tone={tone}
                    stubLabel={localizeMacroMetric(ind.deltaDisplay, lang)}
                    stubSubLabel={ind.observationDate.slice(0, 7)}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <h3 className="font-semibold text-slate-950 dark:text-[#F4F4F5] truncate">
                        {isFa ? ind.labelFa : ind.labelEn}
                      </h3>
                      <span className="text-[11px] text-slate-400 dark:text-[#7E7894] truncate">
                        {isFa ? ind.sublabelFa : ind.sublabelEn}
                      </span>
                    </div>

                    <div className="space-y-0.5" dir="ltr">
                      <div className="font-mono-num text-2xl sm:text-[28px] leading-none font-semibold tracking-tight tabular-nums flex items-baseline gap-1.5 flex-wrap">
                        <span className={toneCls.heroPrimary}>
                          {localizeMacroMetric(ind.valueDisplay, lang)}
                        </span>
                        <span className="text-slate-300 dark:text-[#4A4463] font-light">
                          /
                        </span>
                        <span className="text-slate-900 dark:text-white text-xl sm:text-2xl">
                          {localizeMacroMetric(ind.previousDisplay, lang)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] tracking-wider text-slate-400 dark:text-[#7E7894] pt-1">
                        <span>{isFa ? 'فعلی / قبلی' : 'ACTUAL / PREVIOUS'}</span>
                        {ind.secondaryDisplay && (
                          <span className="font-mono-num text-slate-500 dark:text-[#A9A3BE]">
                            {localizeMacroMetric(ind.secondaryDisplay, lang)}
                          </span>
                        )}
                      </div>
                    </div>

                    <SegmentedLedBar percent={ledPct} segments={20} tone={tone} />

                    <p className="text-xs leading-relaxed text-slate-500 dark:text-[#9892AD]">
                      {isFa ? ind.cryptoHintFa : ind.cryptoHintEn}
                    </p>
                  </TicketCard>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Macro News Alarm & Notes Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            isFa ? 'تنظیمات آلارم و یادداشت اخبار' : 'News Alarm & Note Settings'
          }
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <section
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[600px] max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#121118] border border-slate-200/95 dark:border-[#322E46] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 dark:border-[#272338] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5] truncate">
                  {selectedModalEvent
                    ? isFa
                      ? selectedModalEvent.titleFa
                      : selectedModalEvent.title
                    : isFa
                      ? 'تنظیمات پیش‌فرض همه اخبار مهم'
                      : 'Global Defaults for All Key News'}
                </h2>
                {selectedModalEvent && (
                  <div
                    className="text-xs font-mono-num text-slate-400 dark:text-[#7E7894] mt-0.5"
                    dir="ltr"
                  >
                    {
                      formatEventDateTime(
                        selectedModalEvent.timestampMs,
                        tzMode,
                        lang,
                      ).dateLabel
                    }{' '}
                    ·{' '}
                    {
                      formatEventDateTime(
                        selectedModalEvent.timestampMs,
                        tzMode,
                        lang,
                      ).timeLabel
                    }
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={isFa ? 'بستن' : 'Close'}
                className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.1] bg-slate-100/90 dark:bg-[#1A1826] text-slate-600 dark:text-[#A9A3BE] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 pb-6 sm:pb-5 space-y-5 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => switchModalTarget('__default__')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    modalTargetId === '__default__'
                      ? 'border-violet-500/70 bg-violet-500/12 text-violet-700 dark:text-[#DDD6FE]'
                      : 'border-slate-200 dark:border-[#2E2A42] text-slate-600 dark:text-[#8E8A9E] hover:border-slate-300 dark:hover:border-[#463F63]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      (alarmsState.defaultPreMinutes?.length ?? 0) > 0 ||
                      Boolean(alarmsState.globalNote?.trim())
                        ? 'bg-emerald-500'
                        : 'bg-slate-300/70 dark:bg-[#3A3550]'
                    }`}
                  />
                  <span>{isFa ? 'پیش‌فرض همه اخبار' : 'Global Default'}</span>
                </button>

                {upcomingSwitcherEvents.map((ev) => {
                  const active = ev.id === modalTargetId;
                  const ov = alarmsState.eventOverrides?.[ev.id];
                  const hasCustom =
                    ov?.preMinutes !== undefined || Boolean(ov?.note?.trim());
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => switchModalTarget(ev.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap max-w-[200px] ${
                        active
                          ? 'border-violet-500/70 bg-violet-500/12 text-violet-700 dark:text-[#DDD6FE]'
                          : 'border-slate-200 dark:border-[#2E2A42] text-slate-600 dark:text-[#8E8A9E] hover:border-slate-300 dark:hover:border-[#463F63]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          hasCustom
                            ? 'bg-violet-500'
                            : 'bg-emerald-500/60'
                        }`}
                      />
                      <span className="truncate">
                        {isFa ? ev.titleFa : ev.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {!telegramStatus?.configured && (
                <p className="text-xs text-amber-700 dark:text-[#FCD34D]">
                  {isFa
                    ? 'برای دریافت پیام روی تلگرام، ربات را در بخش تنظیمات متصل کنید (نوتیفیکیشن داخلی همیشه ثبت می‌شود).'
                    : 'Connect Telegram in Bot settings to also receive push alerts there.'}
                </p>
              )}

              <div className="flex items-center justify-between gap-3 py-3.5 border-y border-slate-200/80 dark:border-[#272338]">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
                    {isFa
                      ? 'آلارم لحظه شروع خبر (بلا استثا)'
                      : 'Alert right when news starts'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#8E8A9E] mt-0.5">
                    {isFa
                      ? 'برای همه اخبار مهم این تقویم هنگام شروع به‌صورت خودکار آلارم ارسال می‌شود.'
                      : 'Always active without exception whenever any calendar event begins.'}
                  </div>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-[#6EE7B7] whitespace-nowrap">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{isFa ? 'همیشه فعال' : 'Always On'}</span>
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="custom-news-lead-input"
                    className="text-xs font-medium text-slate-700 dark:text-[#C8C3D8]"
                  >
                    {selectedModalEvent
                      ? isFa
                        ? 'یادآور قبل از شروع این خبر (دقیقه)'
                        : 'Pre-release reminder for this event (minutes)'
                      : isFa
                        ? 'یادآور پیش‌فرض قبل از شروع اخبار (دقیقه)'
                        : 'Default pre-release reminder (minutes)'}
                  </label>

                  <div className="flex items-center gap-2">
                    {isSelectedOverridden && (
                      <button
                        type="button"
                        onClick={handleResetEventToDefault}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-[#C4B5FD] hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>
                          {isFa ? 'بازگشت به پیش‌فرض' : 'Use Default'}
                        </span>
                      </button>
                    )}
                    <span
                      dir={isFa ? 'rtl' : 'ltr'}
                      className="text-[11px] font-mono-num text-slate-400 dark:text-[#7E7894]"
                    >
                      {isFa ? '۱ تا ۱۸۰ دقیقه' : '1–180 min'}
                    </span>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddLeadMinute();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-[#7E7894] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                    <input
                      id="custom-news-lead-input"
                      type="text"
                      inputMode="numeric"
                      value={customMinuteInput}
                      onChange={(e) => {
                        setCustomMinuteInput(e.target.value);
                        if (modalFeedback?.type === 'err') setModalFeedback(null);
                      }}
                      placeholder={
                        isFa
                          ? 'مثلاً ۱۰، ۱۵ یا ۳۰ دقیقه قبل از شروع...'
                          : 'e.g. 10, 15, 30 minutes before...'
                      }
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#1B1926] border border-slate-200 dark:border-[#322E46] ps-9 pe-3.5 py-2.5 text-xs font-mono-num text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#6D6882] focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!isValidMinuteInput}
                    className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-violet-500/55 bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isFa ? 'ثبت دقیقه' : 'Add'}</span>
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 dark:text-[#7E7894]">
                    {isFa ? 'انتخاب سریع:' : 'Quick add:'}
                  </span>
                  {QUICK_PRE_MINUTES.map((m) => {
                    const already = selectedPreMinutes.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={already}
                        onClick={() => handleAddLeadMinute(m)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                          already
                            ? 'border-violet-500/45 bg-violet-500/15 text-violet-700 dark:text-[#DDD6FE] cursor-default'
                            : 'border-slate-200 dark:border-[#2E2A42] text-slate-600 dark:text-[#A9A3BE] hover:border-violet-400/70'
                        }`}
                      >
                        {isFa ? `${m} دقیقه` : `${m}m`}
                      </button>
                    );
                  })}
                </div>

                <div className="min-h-[18px] text-[11px] text-slate-500 dark:text-[#8E8A9E]">
                  {previewFireClock && previewTargetEvent ? (
                    <span className="text-violet-600 dark:text-[#C4B5FD] font-medium">
                      {isFa
                        ? `زمان ارسال یادآور (${previewTargetEvent.titleFa}): ساعت ${previewFireClock.timeLabel} (${parsedMinuteInput} دقیقه قبل از شروع)`
                        : `Alert fires at ${previewFireClock.timeLabel} (${parsedMinuteInput}m before ${previewTargetEvent.title})`}
                    </span>
                  ) : (
                    <span>
                      {isFa
                        ? 'هر دقیقه‌ای تنظیم کنید دقیقاً همان تایم قبل از خبر پیام «چند دقیقه بعد شروع میشه» ارسال می‌شود.'
                        : 'Set any custom lead minutes before news release starts.'}
                    </span>
                  )}
                </div>

                <div className="min-h-[42px] flex flex-wrap items-center gap-2 rounded-xl bg-slate-50/80 dark:bg-[#171522] border border-slate-200/75 dark:border-[#272338] px-3 py-2">
                  {selectedPreMinutes.length === 0 ? (
                    <span className="text-[11px] text-slate-400 dark:text-[#6D6882]">
                      {isFa
                        ? 'یادآور قبل از خبر برای این بخش خاموش است (آلارم لحظه شروع همچنان فعال می‌ماند).'
                        : 'No pre-release reminders (start-of-news alert remains active).'}
                    </span>
                  ) : (
                    selectedPreMinutes.map((mins) => {
                      const fireDt = previewTargetEvent
                        ? formatEventDateTime(
                            previewTargetEvent.timestampMs - mins * 60_000,
                            tzMode,
                            lang,
                          )
                        : null;
                      return (
                        <span
                          key={mins}
                          className="inline-flex items-center gap-1.5 ps-3 pe-2 py-1 rounded-full text-xs font-medium border bg-violet-500/12 border-violet-500/45 text-violet-700 dark:text-[#DDD6FE]"
                        >
                          <span className="font-mono-num">
                            {isFa ? `${mins} دقیقه قبل` : `${mins}m before`}
                          </span>
                          {fireDt && (
                            <>
                              <span
                                className="text-slate-400 dark:text-[#8E8A9E]"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span
                                dir="ltr"
                                className="font-mono-num text-[11px] opacity-90"
                              >
                                {fireDt.timeLabel}
                              </span>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveLeadMinute(mins)}
                            aria-label={
                              isFa
                                ? `حذف یادآور ${mins} دقیقه قبل`
                                : `Remove ${mins}m reminder`
                            }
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

              <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-[#272338]">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="macro-news-note-input"
                    className="text-xs font-medium text-slate-700 dark:text-[#C8C3D8]"
                  >
                    {selectedModalEvent
                      ? isFa
                        ? 'یادداشت اختصاصی برای این خبر'
                        : 'Personal Note for This Event'
                      : isFa
                        ? 'یادداشت کلی برای همه اخبار مهم'
                        : 'Global Note for All Macro Alerts'}
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-[#7E7894]">
                    {isFa
                      ? 'ارسال خودکار داخل متن آلارم'
                      : 'Included inside Telegram alert'}
                  </span>
                </div>

                <textarea
                  id="macro-news-note-input"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  maxLength={selectedModalEvent ? 800 : 1500}
                  placeholder={
                    selectedModalEvent
                      ? isFa
                        ? 'مثلاً: قبل از CPI حجم پوزیشن را نصف کن و منتظر کلوز کندل ۱۵ دقیقه بمان...'
                        : 'e.g. Halve size before CPI release and wait for 15m candle close...'
                      : isFa
                        ? 'یادداشت یا قانون شخصی شما برای زمان انتشار اخبار مهم آمریکا...'
                        : 'Your general trading rule during US macro releases...'
                  }
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#1B1926] border border-slate-200 dark:border-[#322E46] px-3.5 py-2.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#6D6882] focus:outline-none focus:border-violet-500 resize-y"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-[#6EE7B7] hover:bg-emerald-500/25 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isFa ? 'ذخیره یادداشت' : 'Save Note'}</span>
                  </button>
                </div>
              </div>

              {modalFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium border ${
                    modalFeedback.type === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {modalFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-[#272338]">
                <button
                  type="button"
                  onClick={() => void handleTestNewsAlarm('pre_release')}
                  disabled={testingMode !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-[#3A3550] text-slate-700 dark:text-[#E5E2F2] hover:border-violet-400/70 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Clock className="w-3.5 h-3.5" />
                  {testingMode === 'pre_release'
                    ? isFa
                      ? 'در حال ارسال...'
                      : 'Sending...'
                    : isFa
                      ? 'تست یادآور قبل از خبر'
                      : 'Test Pre-Alert'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleTestNewsAlarm('start')}
                  disabled={testingMode !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-[#6EE7B7] hover:bg-emerald-500/20 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingMode === 'start'
                    ? isFa
                      ? 'در حال ارسال...'
                      : 'Sending...'
                    : isFa
                      ? 'تست آلارم شروع خبر'
                      : 'Test Start Alert'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default memo(MacroNewsView);
