import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createLcwApiProfile,
  deleteLcwApiProfile,
  fetchBudgetEstimate,
  fetchControlCenterSnapshot,
  resetLcwControlConfig,
  resetLcwUsageStats,
  runLcwSyncAction,
  testAllLcwApiProfiles,
  testLcwApiProfile,
  testRawLcwApiKey,
  updateLcwApiProfile,
  updateLcwControlConfig,
} from '../lib/api.ts';
import type { AppLanguage } from '../../../shared/types.ts';
import type {
  ApiProfileStatus,
  ApiSelectionMode,
  CreditBudgetEstimate,
  LcwApiProfileSummary,
  LcwControlCenterSnapshot,
} from '../shared/types.ts';

interface ApiControlCenterProps {
  adminActor: string | null;
  lang?: AppLanguage;
  onMarketSynced?: () => void;
}

type ControlTab = 'dashboard' | 'profiles' | 'scheduler' | 'analytics' | 'logs';

const INTERVAL_PRESETS = [5, 10, 15, 20, 30, 45, 60] as const;

const STATUS_LABELS: Record<ApiProfileStatus, { fa: string; en: string }> = {
  ACTIVE: { fa: 'فعال', en: 'ACTIVE' },
  READY: { fa: 'آماده', en: 'READY' },
  'LOW CREDITS': { fa: 'اعتبار کم', en: 'LOW CREDITS' },
  EXHAUSTED: { fa: 'اتمام اعتبار', en: 'EXHAUSTED' },
  'RATE LIMITED': { fa: 'محدودیت نرخ', en: 'RATE LIMITED' },
  INVALID: { fa: 'نامعتبر', en: 'INVALID' },
  OFFLINE: { fa: 'آفلاین', en: 'OFFLINE' },
  DISABLED: { fa: 'غیرفعال', en: 'DISABLED' },
};

const MODE_LABELS: Record<ApiSelectionMode, { fa: string; en: string }> = {
  automatic: { fa: 'خودکار', en: 'Automatic' },
  priority: { fa: 'اولویت', en: 'Priority' },
  manual: { fa: 'دستی', en: 'Manual' },
};

const SEVERITY_LABELS: Record<'all' | 'info' | 'success' | 'warning' | 'error', { fa: string; en: string }> = {
  all: { fa: 'همه', en: 'All' },
  info: { fa: 'اطلاع', en: 'Info' },
  success: { fa: 'موفق', en: 'Success' },
  warning: { fa: 'هشدار', en: 'Warning' },
  error: { fa: 'خطا', en: 'Error' },
};

const STATUS_STYLES: Record<
  ApiProfileStatus,
  { text: string; dot: string; bg: string }
> = {
  ACTIVE: {
    text: 'text-emerald-300',
    dot: 'bg-emerald-400',
    bg: 'bg-emerald-500/12 border-emerald-500/30',
  },
  READY: {
    text: 'text-cyan-300',
    dot: 'bg-cyan-400',
    bg: 'bg-cyan-500/10 border-cyan-500/25',
  },
  'LOW CREDITS': {
    text: 'text-amber-300',
    dot: 'bg-amber-400',
    bg: 'bg-amber-500/12 border-amber-500/30',
  },
  EXHAUSTED: {
    text: 'text-rose-300',
    dot: 'bg-rose-400',
    bg: 'bg-rose-500/12 border-rose-500/30',
  },
  'RATE LIMITED': {
    text: 'text-orange-300',
    dot: 'bg-orange-400',
    bg: 'bg-orange-500/12 border-orange-500/30',
  },
  INVALID: {
    text: 'text-red-300',
    dot: 'bg-red-500',
    bg: 'bg-red-500/12 border-red-500/30',
  },
  OFFLINE: {
    text: 'text-slate-300',
    dot: 'bg-slate-400',
    bg: 'bg-slate-500/15 border-slate-500/30',
  },
  DISABLED: {
    text: 'text-slate-500',
    dot: 'bg-slate-600',
    bg: 'bg-white/[0.03] border-white/[0.08]',
  },
};

function formatTimeShort(iso: string | number | null, lang: AppLanguage = 'en'): string {
  if (!iso) return '—';
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTimeShort(iso: string | null, lang: AppLanguage = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const locale = lang === 'fa' ? 'fa-IR' : 'en-US';
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
}

export function ApiControlCenter({
  adminActor,
  lang = 'fa',
  onMarketSynced,
}: ApiControlCenterProps) {
  const isFa = lang === 'fa';
  const [activeTab, setActiveTab] = useState<ControlTab>('dashboard');
  const [snapshot, setSnapshot] = useState<LcwControlCenterSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Profile Form State (Add / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<LcwApiProfileSummary | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileKey, setProfileKey] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [profilePriority, setProfilePriority] = useState(1);
  const [profileEnabled, setProfileEnabled] = useState(true);
  const [rawTestResult, setRawTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Scheduler & Limits Draft State
  const [intervalDraft, setIntervalDraft] = useState(30);
  const [customIntervalMode, setCustomIntervalMode] = useState(false);
  const [limitsDraft, setLimitsDraft] = useState({
    maxRequestsPerMinute: 30,
    maxRequestsPerHour: 1200,
    maxRequestsPerDay: 9500,
    dailyCreditReserve: 500,
    maxSimultaneousRequests: 4,
    requestTimeoutMs: 12000,
    retryCount: 2,
    retryDelayMs: 1500,
  });
  const [limitsDirty, setLimitsDirty] = useState(false);
  const [liveBudget, setLiveBudget] = useState<CreditBudgetEstimate | null>(null);
  const [confirmResetTarget, setConfirmResetTarget] = useState<'stats' | 'config' | null>(null);

  // Logs filter
  const [logSeverityFilter, setLogSeverityFilter] = useState<string>('all');
  const [logSearch, setLogSearch] = useState('');

  const syncDraftsFromSnapshot = useCallback(
    (snap: LcwControlCenterSnapshot, force = false) => {
      if (force || !limitsDirty) {
        const cfg = snap.config;
        setIntervalDraft(cfg.refreshIntervalSeconds);
        setCustomIntervalMode(
          !(INTERVAL_PRESETS as readonly number[]).includes(
            cfg.refreshIntervalSeconds,
          ),
        );
        setLimitsDraft({
          maxRequestsPerMinute: cfg.maxRequestsPerMinute,
          maxRequestsPerHour: cfg.maxRequestsPerHour,
          maxRequestsPerDay: cfg.maxRequestsPerDay,
          dailyCreditReserve: cfg.dailyCreditReserve,
          maxSimultaneousRequests: cfg.maxSimultaneousRequests,
          requestTimeoutMs: cfg.requestTimeoutMs,
          retryCount: cfg.retryCount,
          retryDelayMs: cfg.retryDelayMs,
        });
        setLiveBudget(snap.budgetEstimate);
        if (force) setLimitsDirty(false);
      }
    },
    [limitsDirty],
  );

  const loadSnapshot = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const snap = await fetchControlCenterSnapshot();
        setSnapshot(snap);
        syncDraftsFromSnapshot(snap, false);
      } catch (err) {
        if (!silent) {
          setBanner({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : isFa
                  ? 'بارگذاری مرکز کنترل API ناموفق بود.'
                  : 'Failed to load API Control Center.',
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [syncDraftsFromSnapshot],
  );

  // Initial load + live 5s auto-refresh while open and visible
  useEffect(() => {
    void loadSnapshot(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadSnapshot(true);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [loadSnapshot]);

  const budgetCapacityKey = useMemo(
    () =>
      (snapshot?.profiles ?? [])
        .map((p) => `${p.id}:${p.enabled ? 1 : 0}:${p.status}:${p.dailyCreditLimit ?? ''}`)
        .join('|'),
    [snapshot?.profiles],
  );

  // Live budget estimate when interval, reserve, or active profile capacity changes
  useEffect(() => {
    if (!snapshot) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchBudgetEstimate(
        Math.max(1, intervalDraft || 1),
        Math.max(0, limitsDraft.dailyCreditReserve || 0),
      )
        .then((est) => {
          if (!cancelled) setLiveBudget(est);
        })
        .catch(() => {
          // Keep previous estimate if transient failure
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [intervalDraft, limitsDraft.dailyCreditReserve, budgetCapacityKey]);

  const showToast = (type: 'success' | 'error' | 'info', text: string) => {
    setBanner({ type, text });
  };

  // --- Manual Sync & Mode Controls ---
  const handleSyncAction = async (
    action: 'start' | 'pause' | 'resume' | 'force_refresh',
  ) => {
    setBusyAction(`sync:${action}`);
    try {
      const res = await runLcwSyncAction(action);
      setSnapshot(res.snapshot);
      syncDraftsFromSnapshot(res.snapshot, false);
      if (action === 'force_refresh' || action === 'start' || action === 'resume') {
        onMarketSynced?.();
      }
      const labels: Record<typeof action, string> = isFa
        ? {
            start: 'همگام‌سازی آغاز شد.',
            pause: 'همگام‌سازی متوقف شد.',
            resume: 'همگام‌سازی از سر گرفته شد.',
            force_refresh: 'داده‌های بازار LiveCoinWatch بروزرسانی شد.',
          }
        : {
            start: 'Synchronization started.',
            pause: 'Synchronization paused.',
            resume: 'Synchronization resumed.',
            force_refresh: 'Shared LiveCoinWatch market data refreshed.',
          };
      showToast('success', labels[action]);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'فرمان همگام‌سازی ناموفق بود.'
            : 'Sync command failed.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectionModeChange = async (mode: ApiSelectionMode) => {
    setBusyAction('config:mode');
    try {
      const res = await updateLcwControlConfig({ selectionMode: mode });
      setSnapshot(res.snapshot);
      const modeName = isFa ? MODE_LABELS[mode].fa : MODE_LABELS[mode].en;
      showToast(
        'success',
        isFa
          ? `حالت انتخاب به «${modeName}» تغییر یافت.`
          : `Selection mode changed to ${mode.toUpperCase()}.`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'بروزرسانی حالت انتخاب ناموفق بود.'
            : 'Failed to update selection mode.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleActiveProfileChange = async (profileId: number) => {
    setBusyAction(`activate:${profileId}`);
    try {
      const res = await updateLcwControlConfig({ activeProfileId: profileId });
      setSnapshot(res.snapshot);
      showToast(
        'success',
        isFa
          ? 'پروفایل فعال LiveCoinWatch بروزرسانی شد.'
          : 'Active LiveCoinWatch API profile updated.',
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'تغییر پروفایل فعال ناموفق بود.'
            : 'Failed to switch active profile.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestAll = async () => {
    setBusyAction('test:all');
    try {
      const res = await testAllLcwApiProfiles();
      setSnapshot(res.snapshot);
      const okCount = res.results.filter((r) => r.ok).length;
      showToast(
        okCount === res.results.length ? 'success' : 'info',
        isFa
          ? `${res.results.length} پروفایل بررسی شد: ${okCount} سالم.`
          : `Tested ${res.results.length} profile(s): ${okCount} healthy.`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'تست پروفایل‌ها ناموفق بود.'
            : 'Failed to test profiles.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  // --- Profile CRUD Handlers ---
  const openAddProfileForm = () => {
    const nextPriority =
      snapshot && snapshot.profiles.length > 0
        ? Math.max(...snapshot.profiles.map((p) => p.priority)) + 1
        : 1;
    setEditingProfile(null);
    setProfileName('');
    setProfileKey('');
    setShowKeyText(false);
    setProfilePriority(nextPriority);
    setProfileEnabled(true);
    setRawTestResult(null);
    setFormOpen(true);
  };

  const openEditProfileForm = (profile: LcwApiProfileSummary) => {
    setEditingProfile(profile);
    setProfileName(profile.name);
    setProfileKey('');
    setShowKeyText(false);
    setProfilePriority(profile.priority);
    setProfileEnabled(profile.enabled);
    setRawTestResult(null);
    setFormOpen(true);
  };

  const closeProfileForm = () => {
    setFormOpen(false);
    setEditingProfile(null);
    setProfileKey('');
    setRawTestResult(null);
  };

  const handleTestFormKey = async () => {
    const keyToTest = profileKey.trim();
    if (!keyToTest && editingProfile) {
      setBusyAction('form:test');
      try {
        const res = await testLcwApiProfile(editingProfile.id);
        setSnapshot(res.snapshot);
        setRawTestResult({
          ok: res.ok,
          message: res.ok
            ? isFa
              ? `متصل شد (${res.latencyMs}ms) · اعتبار باقیمانده: ${res.profile.remainingCredits?.toLocaleString() ?? 'نامشخص'}`
              : `Connected (${res.latencyMs}ms) · Remaining: ${res.profile.remainingCredits?.toLocaleString() ?? 'N/A'}`
            : (res.error ?? (isFa ? 'تست اتصال ناموفق بود.' : 'Connection test failed.')),
        });
      } catch (err) {
        setRawTestResult({
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : isFa
                ? 'تست اتصال ناموفق بود.'
                : 'Connection test failed.',
        });
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (keyToTest.length < 8) {
      setRawTestResult({
        ok: false,
        message: isFa
          ? 'ابتدا یک کلید معتبر LiveCoinWatch API وارد کنید.'
          : 'Enter a valid LiveCoinWatch API key first.',
      });
      return;
    }

    setBusyAction('form:test');
    try {
      const res = await testRawLcwApiKey(keyToTest);
      setRawTestResult({
        ok: res.ok,
        message: res.ok
          ? isFa
            ? `کلید معتبر (${res.latencyMs}ms) · اعتبار: ${res.dailyCreditsRemaining?.toLocaleString() ?? 'نامشخص'} / ${res.dailyCreditsLimit?.toLocaleString() ?? 'نامشخص'}`
            : `Valid key (${res.latencyMs}ms) · Credits: ${res.dailyCreditsRemaining?.toLocaleString() ?? 'N/A'} / ${res.dailyCreditsLimit?.toLocaleString() ?? 'N/A'}`
          : (res.error ?? (isFa ? `رد شد (HTTP ${res.statusCode})` : `Rejected (HTTP ${res.statusCode})`)),
      });
    } catch (err) {
      setRawTestResult({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'تست اتصال ناموفق بود.'
              : 'Connection test failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProfile = async () => {
    if (!profileName.trim()) {
      showToast(
        'error',
        isFa ? 'نام پروفایل الزامی است.' : 'Profile name is required.',
      );
      return;
    }
    if (!editingProfile && profileKey.trim().length < 8) {
      showToast(
        'error',
        isFa
          ? 'لطفاً یک کلید معتبر LiveCoinWatch API وارد کنید.'
          : 'Please enter a valid LiveCoinWatch API key.',
      );
      return;
    }

    setBusyAction('form:save');
    try {
      if (editingProfile) {
        const res = await updateLcwApiProfile(editingProfile.id, {
          name: profileName.trim(),
          apiKey: profileKey.trim() || undefined,
          priority: profilePriority,
          enabled: profileEnabled,
        });
        setSnapshot(res.snapshot);
        showToast(
          'success',
          isFa
            ? `پروفایل «${res.profile.name}» بروزرسانی شد.`
            : `Profile "${res.profile.name}" updated.`,
        );
      } else {
        const res = await createLcwApiProfile({
          name: profileName.trim(),
          apiKey: profileKey.trim(),
          priority: profilePriority,
          enabled: profileEnabled,
        });
        setSnapshot(res.snapshot);
        showToast(
          res.probeOk ? 'success' : 'info',
          res.probeOk
            ? isFa
              ? `پروفایل «${res.profile.name}» اضافه و تایید شد.`
              : `Profile "${res.profile.name}" added and verified.`
            : isFa
              ? `پروفایل «${res.profile.name}» ذخیره شد (${res.probeError ?? 'وضعیت را بررسی کنید'}).`
              : `Profile "${res.profile.name}" saved (${res.probeError ?? 'check status'}).`,
        );
      }
      closeProfileForm();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'ذخیره پروفایل API ناموفق بود.'
            : 'Failed to save API profile.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleProfileEnabled = async (profile: LcwApiProfileSummary) => {
    setBusyAction(`toggle:${profile.id}`);
    try {
      const res = await updateLcwApiProfile(profile.id, {
        enabled: !profile.enabled,
      });
      setSnapshot(res.snapshot);
      showToast(
        'info',
        isFa
          ? `پروفایل «${profile.name}» ${!profile.enabled ? 'فعال' : 'غیرفعال'} شد.`
          : `Profile "${profile.name}" ${!profile.enabled ? 'enabled' : 'disabled'}.`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'تغییر وضعیت پروفایل ناموفق بود.'
            : 'Failed to toggle profile.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleShiftPriority = async (
    profile: LcwApiProfileSummary,
    delta: number,
  ) => {
    const nextPriority = Math.max(1, profile.priority + delta);
    if (nextPriority === profile.priority) return;
    setBusyAction(`priority:${profile.id}`);
    try {
      const res = await updateLcwApiProfile(profile.id, {
        priority: nextPriority,
      });
      setSnapshot(res.snapshot);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'تغییر اولویت ناموفق بود.'
            : 'Failed to update priority.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestSingleProfile = async (profile: LcwApiProfileSummary) => {
    setBusyAction(`test:${profile.id}`);
    try {
      const res = await testLcwApiProfile(profile.id);
      setSnapshot(res.snapshot);
      showToast(
        res.ok ? 'success' : 'error',
        res.ok
          ? isFa
            ? `«${profile.name}» سالم (${res.latencyMs}ms) · ${res.profile.remainingCredits?.toLocaleString() ?? 'نامشخص'} اعتبار باقیمانده.`
            : `"${profile.name}" healthy (${res.latencyMs}ms) · ${res.profile.remainingCredits?.toLocaleString() ?? 'N/A'} credits left.`
          : isFa
            ? `«${profile.name}» ناموفق: ${res.error ?? 'خطای اتصال'}`
            : `"${profile.name}" failed: ${res.error ?? 'Connection error'}`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'تست پروفایل ناموفق بود.'
            : 'Profile test failed.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteProfile = async (id: number) => {
    setBusyAction(`delete:${id}`);
    try {
      const res = await deleteLcwApiProfile(id);
      setSnapshot(res.snapshot);
      setConfirmDeleteId(null);
      showToast('info', isFa ? 'پروفایل API حذف شد.' : 'API profile deleted.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'حذف پروفایل API ناموفق بود.'
            : 'Failed to delete API profile.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  // --- Scheduler & Limits Save/Cancel/Reset ---
  const handleSaveSchedulerAndLimits = async () => {
    if (liveBudget?.exceedsBudget) {
      showToast(
        'error',
        liveBudget.warning ??
          (isFa
            ? 'بازه بروزرسانی ناامن است و از سقف اعتبار روزانه فراتر می‌رود.'
            : 'Unsafe refresh interval exceeds available daily credits.'),
      );
      return;
    }
    setBusyAction('config:save');
    try {
      const res = await updateLcwControlConfig({
        refreshIntervalSeconds: intervalDraft,
        ...limitsDraft,
      });
      setSnapshot(res.snapshot);
      syncDraftsFromSnapshot(res.snapshot, true);
      showToast(
        'success',
        isFa
          ? `تنظیمات به‌صورت زنده اعمال شد (بازه ${res.config.refreshIntervalSeconds} ثانیه).`
          : `Configuration applied live (${res.config.refreshIntervalSeconds}s refresh interval).`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'ذخیره تنظیمات ناموفق بود.'
            : 'Failed to save configuration.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSchedulerChanges = () => {
    if (snapshot) {
      syncDraftsFromSnapshot(snapshot, true);
    }
  };

  const handleConfirmReset = async () => {
    if (!confirmResetTarget) return;
    const target = confirmResetTarget;
    setBusyAction(`reset:${target}`);
    try {
      const res =
        target === 'stats'
          ? await resetLcwUsageStats()
          : await resetLcwControlConfig();
      setSnapshot(res.snapshot);
      syncDraftsFromSnapshot(res.snapshot, true);
      setConfirmResetTarget(null);
      showToast(
        'success',
        target === 'stats'
          ? isFa
            ? 'آمار مصرف پاک‌سازی شد.'
            : 'Usage statistics cleared.'
          : isFa
            ? 'تنظیمات کنترل به حالت پیش‌فرض بازگردانی شد.'
            : 'Control configuration restored to defaults.',
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : isFa
            ? 'بازنشانی ناموفق بود.'
            : 'Reset action failed.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const filteredLogs = useMemo(() => {
    if (!snapshot) return [];
    const q = logSearch.trim().toLowerCase();
    return snapshot.activityLogs.filter((entry) => {
      if (logSeverityFilter !== 'all' && entry.severity !== logSeverityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.eventType.toLowerCase().includes(q) ||
        (entry.profileName ?? '').toLowerCase().includes(q) ||
        (entry.actor ?? '').toLowerCase().includes(q)
      );
    });
  }, [snapshot, logSeverityFilter, logSearch]);

  if (loading && !snapshot) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
        <RefreshCw className="w-6 h-6 animate-spin text-[#3fd2b6]" />
        <p className="text-xs">
          {isFa
            ? 'در حال بارگذاری مرکز کنترل LiveCoinWatch API...'
            : 'Loading LiveCoinWatch API Control Center...'}
        </p>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200 flex items-center justify-between gap-4">
        <span>
          {banner?.text ??
            (isFa
              ? 'بارگذاری مرکز کنترل API امکان‌پذیر نیست.'
              : 'Unable to load API Control Center.')}
        </span>
        <button
          type="button"
          onClick={() => void loadSnapshot(false)}
          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
        >
          {isFa ? 'تلاش مجدد' : 'Retry'}
        </button>
      </div>
    );
  }

  const { config, profiles, analytics } = snapshot;
  const activeBudget = liveBudget ?? snapshot.budgetEstimate;
  const enabledProfiles = profiles.filter((p) => p.enabled);
  const maxProfileReqs = Math.max(
    1,
    ...analytics.profileComparison.map((p) => p.requestsToday),
  );
  const maxHourlyReqs = Math.max(
    1,
    ...analytics.hourlySeries.map((h) => h.requestsCount),
  );

  return (
    <div className="space-y-4" dir={isFa ? 'rtl' : 'ltr'}>
      {/* Control Center Header Strip */}
      <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/95 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#3fd2b6]/15 border border-[#3fd2b6]/30 flex items-center justify-center text-[#3fd2b6]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white tracking-tight">
                  {isFa ? 'مرکز کنترل API' : 'API CONTROL CENTER'}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                    config.syncRunning
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      config.syncRunning ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {config.syncRunning
                    ? isFa
                      ? 'همگام‌سازی فعال'
                      : 'SYNC ACTIVE'
                    : isFa
                      ? 'متوقف شده'
                      : 'SYNC PAUSED'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isFa
                  ? `فقط API رسمی LiveCoinWatch · ادمین: ${adminActor ?? 'تاییدشده'} · آخرین همگام‌سازی:`
                  : `LiveCoinWatch Official API Only · Admin: ${adminActor ?? 'Verified'} · Last sync:`}{' '}
                <span className="font-mono-tabular text-slate-300">
                  {formatTimeShort(snapshot.lastSyncAt, lang)}
                </span>
              </p>
            </div>
          </div>

          {/* Primary Manual Control Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {config.syncRunning ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSyncAction('pause')}
                className="px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/12 hover:bg-amber-500/20 text-amber-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>{isFa ? 'توقف همگام‌سازی' : 'Pause Sync'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSyncAction('resume')}
                className="px-3 py-1.5 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] text-slate-950 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isFa ? 'شروع / ادامه' : 'Start / Resume'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSyncAction('force_refresh')}
              className="px-3 py-1.5 rounded-lg glass-control text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busyAction === 'sync:force_refresh' ? 'animate-spin text-[#3fd2b6]' : ''}`}
              />
              <span>{isFa ? 'بروزرسانی اجباری' : 'Force Refresh'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleTestAll()}
              className="px-3 py-1.5 rounded-lg glass-control text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              <FlaskConical
                className={`w-3.5 h-3.5 ${busyAction === 'test:all' ? 'animate-pulse text-[#3fd2b6]' : ''}`}
              />
              <span>{isFa ? 'تست همه' : 'Test All'}</span>
            </button>
          </div>
        </div>

        {/* Selection Mode & Active Profile Selector Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#111116] border border-white/[0.07] px-3 py-2">
            <span className="text-xs text-slate-400 whitespace-nowrap">
              {isFa ? 'حالت انتخاب' : 'Selection Mode'}
            </span>
            <div className="flex items-center gap-1">
              {(['automatic', 'priority', 'manual'] as ApiSelectionMode[]).map(
                (mode) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSelectionModeChange(mode)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      config.selectionMode === mode
                        ? 'bg-[#3fd2b6] text-slate-950'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {isFa ? MODE_LABELS[mode].fa : MODE_LABELS[mode].en}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#111116] border border-white/[0.07] px-3 py-2">
            <span className="text-xs text-slate-400 whitespace-nowrap">
              {isFa ? 'پروفایل فعال' : 'Active Profile'}
            </span>
            <select
              aria-label={isFa ? 'پروفایل فعال LiveCoinWatch API' : 'Active LiveCoinWatch API Profile'}
              value={config.activeProfileId ?? ''}
              disabled={busyAction !== null || enabledProfiles.length === 0}
              onChange={(e) => {
                const id = Number(e.target.value);
                if (Number.isInteger(id) && id > 0) {
                  void handleActiveProfileChange(id);
                }
              }}
              className="flex-1 max-w-[240px] bg-[#1a1a22] border border-white/[0.1] rounded-md px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#3fd2b6]"
            >
              {enabledProfiles.length === 0 && (
                <option value="">
                  {isFa ? 'پروفایل فعالی موجود نیست' : 'No enabled profiles'}
                </option>
              )}
              {enabledProfiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#16161b]">
                  #{p.priority} {p.name} ({isFa ? STATUS_LABELS[p.status]?.fa ?? p.status : p.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 ${
            banner.type === 'error'
              ? 'border-rose-500/35 bg-rose-500/12 text-rose-200'
              : banner.type === 'success'
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'
                : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label={isFa ? 'بستن اعلان' : 'Dismiss notification'}
            onClick={() => setBanner(null)}
            className="p-0.5 text-current opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-Section Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 border-b border-white/[0.08]">
        {(
          [
            {
              id: 'dashboard',
              label: isFa ? 'داشبورد وضعیت' : 'Status Dashboard',
              icon: Server,
            },
            {
              id: 'profiles',
              label: isFa
                ? `پروفایل‌های API (${profiles.length})`
                : `API Profiles (${profiles.length})`,
              icon: KeyRound,
            },
            {
              id: 'scheduler',
              label: isFa ? 'زمان‌بندی و محدودیت‌ها' : 'Scheduler & Limits',
              icon: Sliders,
            },
            {
              id: 'analytics',
              label: isFa ? 'آمار و تحلیل مصرف' : 'Usage Analytics',
              icon: BarChart3,
            },
            {
              id: 'logs',
              label: isFa
                ? `گزارش فعالیت (${snapshot.activityLogs.length})`
                : `Activity Log (${snapshot.activityLogs.length})`,
              icon: ScrollText,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 text-xs font-medium flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#3fd2b6] text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: API STATUS DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Live KPI Summary Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isFa ? 'درخواست‌های امروز' : 'Requests Today'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-white mt-1">
                {analytics.totalRequestsToday.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-tabular">
                {analytics.requestsPerHour.toLocaleString()}{' '}
                {isFa ? 'درخواست / ساعت' : 'req / hr'}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isFa ? 'اعتبار باقیمانده' : 'Credits Remaining'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-[#3fd2b6] mt-1">
                {analytics.totalCreditsRemaining.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-tabular">
                {isFa ? 'مصرف‌شده:' : 'Used:'}{' '}
                {analytics.totalCreditsConsumed.toLocaleString()} /{' '}
                {analytics.totalDailyCreditLimit.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isFa ? 'میانگین زمان پاسخ' : 'Avg Response Time'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-white mt-1">
                {analytics.avgResponseTimeMs > 0
                  ? `${analytics.avgResponseTimeMs} ms`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-tabular">
                {isFa
                  ? `بازه: ${analytics.currentRefreshIntervalSeconds}s · برآورد ${analytics.estimatedDailyConsumption.toLocaleString()}/روز`
                  : `Interval: ${analytics.currentRefreshIntervalSeconds}s · Est. ${analytics.estimatedDailyConsumption.toLocaleString()}/day`}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isFa ? 'استریم زنده مشترک' : 'Shared Live Stream'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-white mt-1">
                {isFa
                  ? `${snapshot.connectedStreamClients} کاربر`
                  : `${snapshot.connectedStreamClients} user${snapshot.connectedStreamClients === 1 ? '' : 's'}`}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                {isFa ? 'فعال:' : 'Active:'}{' '}
                {snapshot.activeProfileName ?? (isFa ? 'هیچ‌کدام' : 'None')}
              </div>
            </div>
          </div>

          {/* 12-Column Live API Status Dashboard Table */}
          <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-[#3fd2b6]" />
                <span>
                  {isFa
                    ? 'جدول وضعیت زنده پروفایل‌های API'
                    : 'Live API Profile Status Matrix'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                {isFa ? 'بروزرسانی خودکار هر ۵ ثانیه' : 'Auto-refreshing every 5s'}
              </span>
            </div>

            <div className="overflow-x-auto" dir="ltr">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[11px] text-slate-400 bg-white/[0.02]">
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'نام پروفایل' : 'Profile Name'}
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'کلید مخفی' : 'Masked Key'}
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'وضعیت' : 'Status'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      {isFa ? 'سقف روزانه' : 'Daily Limit'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      {isFa ? 'باقیمانده' : 'Remaining'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      {isFa ? 'مصرف‌شده' : 'Used'}
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'درصد مصرف' : 'Usage %'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      {isFa ? 'درخواست امروز' : 'Req Today'}
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'آخرین موفقیت' : 'Last Success'}
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {isFa ? 'آخرین خطا' : 'Last Error'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-center whitespace-nowrap">
                      {isFa ? 'اولویت' : 'Priority'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-center whitespace-nowrap">
                      {isFa ? 'فعال' : 'Active'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {profiles.length === 0 ? (
                    <tr>
                      <td
                        colSpan={12}
                        className="py-8 text-center text-slate-400"
                      >
                        {isFa
                          ? 'هنوز هیچ پروفایل LiveCoinWatch API تنظیم نشده است. از تب «پروفایل‌های API» یک مورد اضافه کنید.'
                          : 'No LiveCoinWatch API profiles configured yet. Open the API Profiles tab to add one.'}
                      </td>
                    </tr>
                  ) : (
                    profiles.map((p) => {
                      const st = STATUS_STYLES[p.status] ?? STATUS_STYLES.OFFLINE;
                      const pct = p.usagePercent ?? 0;
                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-white/[0.025] transition-colors ${
                            p.isActive ? 'bg-[#3fd2b6]/[0.04]' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-medium text-white whitespace-nowrap">
                            {p.name}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-slate-300 whitespace-nowrap">
                            {p.maskedKey}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-semibold tracking-wide ${st.bg} ${st.text}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                              {isFa ? STATUS_LABELS[p.status]?.fa ?? p.status : p.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                            {p.dailyCreditLimit !== null
                              ? p.dailyCreditLimit.toLocaleString()
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-100 whitespace-nowrap">
                            {p.remainingCredits !== null
                              ? p.remainingCredits.toLocaleString()
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                            {p.usedCredits.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap min-w-[96px]">
                            {p.usagePercent !== null ? (
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      pct >= 90
                                        ? 'bg-rose-400'
                                        : pct >= 75
                                          ? 'bg-amber-400'
                                          : 'bg-[#3fd2b6]'
                                    }`}
                                    style={{ width: `${Math.min(100, pct)}%` }}
                                  />
                                </div>
                                <span className="font-mono-tabular text-[11px] text-slate-300 w-9 text-right">
                                  {pct.toFixed(0)}%
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-200 whitespace-nowrap">
                            {p.requestsToday.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-slate-300 whitespace-nowrap">
                            {formatTimeShort(p.lastSuccessAt, lang)}
                          </td>
                          <td
                            className="py-2.5 px-3 text-rose-300/90 max-w-[180px] truncate"
                            title={p.lastError ?? undefined}
                          >
                            {p.lastError ?? (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-tabular text-slate-200">
                            #{p.priority}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {p.isActive ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold text-[11px]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isFa ? 'فعال' : 'Active'}
                              </span>
                            ) : p.enabled ? (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleActiveProfileChange(p.id)}
                                className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-[#3fd2b6] hover:text-slate-950 text-slate-300 text-[11px] font-medium transition-colors"
                              >
                                {isFa ? 'فعال‌سازی' : 'Activate'}
                              </button>
                            ) : (
                              <span className="text-slate-500 text-[11px]">
                                {isFa ? 'خاموش' : 'Off'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Maintenance Actions (Reset Usage Stats / Reset Config) */}
          <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              {isFa
                ? 'منطقه حساس: پاک‌سازی شمارنده‌ها یا بازگردانی زمان‌بندی و محدودیت‌های درخواست به تنظیمات پیش‌فرض.'
                : 'Danger Zone: Clear counters or restore scheduler & request limits to factory defaults.'}
            </div>
            {confirmResetTarget ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-amber-200">
                  {confirmResetTarget === 'stats'
                    ? isFa
                      ? 'پاک‌سازی کامل آمار مصرف API تایید شود؟'
                      : 'Confirm resetting all API usage statistics?'
                    : isFa
                      ? 'بازنشانی زمان‌بندی و محدودیت نرخ به پیش‌فرض تایید شود؟'
                      : 'Confirm resetting scheduler & rate limits to defaults?'}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmResetTarget(null)}
                  className="px-2.5 py-1 rounded-md glass-control text-slate-200"
                >
                  {isFa ? 'انصراف' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleConfirmReset()}
                  className="px-2.5 py-1 rounded-md bg-rose-500 hover:bg-rose-600 text-white font-semibold"
                >
                  {isFa ? 'تایید' : 'Confirm'}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetTarget('stats')}
                  className="px-3 py-1.5 rounded-lg glass-control text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isFa ? 'بازنشانی آمار مصرف' : 'Reset Usage Stats'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetTarget('config')}
                  className="px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300"
                >
                  {isFa ? 'بازنشانی تنظیمات' : 'Reset Config'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: UNLIMITED API PROFILE MANAGEMENT */}
      {activeTab === 'profiles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-white">
                {isFa
                  ? 'پروفایل‌های مجاز LiveCoinWatch API'
                  : 'Authorized LiveCoinWatch API Profiles'}
              </h4>
              <p className="text-xs text-slate-400">
                {isFa
                  ? 'کلیدهای مجاز نامحدود با Failover اولویت‌دار اضافه کنید. کلیدها با رمزنگاری AES-256-GCM ذخیره می‌شوند.'
                  : 'Add unlimited authorized keys with priority failover. Credentials are encrypted with AES-256-GCM at rest.'}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddProfileForm}
              className="px-3.5 py-2 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] text-slate-950 font-semibold text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isFa ? 'افزودن پروفایل API' : 'Add API Profile'}</span>
            </button>
          </div>

          {/* Add / Edit Profile Form */}
          {formOpen && (
            <div className="rounded-xl border border-[#3fd2b6]/35 bg-[#16161b] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-white">
                  {editingProfile
                    ? isFa
                      ? `ویرایش پروفایل: ${editingProfile.name}`
                      : `Edit Profile: ${editingProfile.name}`
                    : isFa
                      ? 'افزودن پروفایل جدید LiveCoinWatch API'
                      : 'Add New LiveCoinWatch API Profile'}
                </div>
                <button
                  type="button"
                  onClick={closeProfileForm}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">
                    {isFa ? 'نام پروفایل' : 'Profile Name'}
                  </span>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder={
                      isFa ? 'مثلاً کلید اصلی تولید' : 'e.g. Primary Production Key'
                    }
                    maxLength={80}
                    className="w-full glass-control rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">
                    {isFa ? 'اولویت (۱ = بالاترین)' : 'Priority (1 = Highest)'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={profilePriority}
                    onChange={(e) =>
                      setProfilePriority(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full glass-control rounded-lg px-3 py-2 text-xs font-mono-tabular text-white focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-300">
                    {isFa ? 'کلید LiveCoinWatch API' : 'LiveCoinWatch API Key'}{' '}
                    {editingProfile && (
                      <span className="text-slate-400">
                        {isFa
                          ? `(برای حفظ ${editingProfile.maskedKey} خالی بگذارید)`
                          : `(leave blank to keep ${editingProfile.maskedKey})`}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showKeyText ? 'text' : 'password'}
                      value={profileKey}
                      onChange={(e) => setProfileKey(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      dir="ltr"
                      placeholder={
                        editingProfile
                          ? isFa
                            ? 'کلید جایگزین را وارد کنید یا خالی بگذارید...'
                            : 'Enter replacement key or leave blank...'
                          : isFa
                            ? 'کلید x-api-key مجاز LiveCoinWatch را اینجا بچسبانید...'
                            : 'Paste authorized LiveCoinWatch x-api-key...'
                      }
                      className="w-full glass-control rounded-lg ps-3 pe-9 py-2 text-xs font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                    />
                    <button
                      type="button"
                      aria-label={
                        showKeyText
                          ? isFa
                            ? 'مخفی‌سازی کلید API'
                            : 'Hide API key'
                          : isFa
                            ? 'نمایش کلید API'
                            : 'Show API key'
                      }
                      onClick={() => setShowKeyText((v) => !v)}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showKeyText ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleTestFormKey()}
                    className="px-3 py-2 rounded-lg glass-control text-xs font-medium text-slate-200 hover:text-white whitespace-nowrap flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-[#3fd2b6]" />
                    <span>
                      {busyAction === 'form:test'
                        ? isFa
                          ? 'در حال تست...'
                          : 'Testing...'
                        : isFa
                          ? 'تست اتصال'
                          : 'Test Connection'}
                    </span>
                  </button>
                </div>
                {rawTestResult && (
                  <div
                    className={`text-xs mt-1.5 px-3 py-2 rounded-lg border ${
                      rawTestResult.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    }`}
                  >
                    {rawTestResult.message}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profileEnabled}
                    onChange={(e) => setProfileEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#3fd2b6]"
                  />
                  <span>
                    {isFa
                      ? 'فعال‌سازی این پروفایل API برای همگام‌سازی بازار'
                      : 'Enable this API profile for market synchronization'}
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeProfileForm}
                    className="px-3.5 py-2 rounded-lg glass-control text-xs font-medium text-slate-300 hover:text-white"
                  >
                    {isFa ? 'انصراف' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSaveProfile()}
                    className="px-4 py-2 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'form:save'
                        ? isFa
                          ? 'در حال ذخیره...'
                          : 'Saving...'
                        : isFa
                          ? 'ذخیره تغییرات'
                          : 'Save Changes'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Profiles List */}
          <div className="space-y-2.5">
            {profiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] bg-white/[0.02] p-8 text-center text-xs text-slate-400">
                {isFa
                  ? 'هنوز هیچ پروفایل API اضافه نشده است. برای اتصال کلید LiveCoinWatch روی «افزودن پروفایل API» بزنید.'
                  : 'No API profiles added yet. Click “Add API Profile” to connect a LiveCoinWatch key.'}
              </div>
            ) : (
              profiles.map((p) => {
                const st = STATUS_STYLES[p.status] ?? STATUS_STYLES.OFFLINE;
                const isDeleting = confirmDeleteId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      p.isActive
                        ? 'border-[#3fd2b6]/40 bg-[#16161b]'
                        : 'border-white/[0.08] bg-[#16161b]/85'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-[11px] text-slate-400">
                            #{p.priority}
                          </span>
                          <span className="text-sm font-semibold text-white">
                            {p.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-semibold ${st.bg} ${st.text}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                            {isFa ? STATUS_LABELS[p.status]?.fa ?? p.status : p.status}
                          </span>
                          {p.isActive && (
                            <span className="text-[11px] font-semibold text-[#3fd2b6]">
                              ● {isFa ? 'در حال استفاده' : 'In Use'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-mono-tabular">
                          <span>
                            {isFa ? 'کلید:' : 'Key:'} {p.maskedKey}
                          </span>
                          <span>
                            {isFa ? 'اعتبار:' : 'Credits:'}{' '}
                            {p.remainingCredits !== null
                              ? `${p.remainingCredits.toLocaleString()} / ${p.dailyCreditLimit?.toLocaleString() ?? (isFa ? 'نامشخص' : 'N/A')}`
                              : isFa
                                ? 'در انتظار تست'
                                : 'Pending test'}
                          </span>
                          <span>
                            {isFa ? 'درخواست امروز:' : 'Req Today:'}{' '}
                            {p.requestsToday.toLocaleString()}
                          </span>
                          {p.avgResponseTimeMs > 0 && (
                            <span>
                              {isFa ? 'تاخیر:' : 'Latency:'} {p.avgResponseTimeMs}ms
                            </span>
                          )}
                        </div>
                        {p.lastError && (
                          <div className="text-[11px] text-rose-300 truncate max-w-xl">
                            {isFa ? 'آخرین خطا:' : 'Last error:'} {p.lastError}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          title={isFa ? 'افزایش اولویت' : 'Increase priority'}
                          disabled={busyAction !== null || p.priority <= 1}
                          onClick={() => void handleShiftPriority(p, -1)}
                          className="p-1.5 rounded-lg glass-control text-slate-300 hover:text-white disabled:opacity-40"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={isFa ? 'کاهش اولویت' : 'Lower priority'}
                          disabled={busyAction !== null}
                          onClick={() => void handleShiftPriority(p, 1)}
                          className="p-1.5 rounded-lg glass-control text-slate-300 hover:text-white disabled:opacity-40"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleTestSingleProfile(p)}
                          className="px-2.5 py-1.5 rounded-lg glass-control text-xs text-slate-200 hover:text-white flex items-center gap-1"
                        >
                          <FlaskConical className="w-3.5 h-3.5 text-[#3fd2b6]" />
                          <span>
                            {busyAction === `test:${p.id}`
                              ? '...'
                              : isFa
                                ? 'تست'
                                : 'Test'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleToggleProfileEnabled(p)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                            p.enabled
                              ? 'border-white/[0.1] bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          {p.enabled
                            ? isFa
                              ? 'غیرفعال کردن'
                              : 'Disable'
                            : isFa
                              ? 'فعال کردن'
                              : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProfileForm(p)}
                          className="p-1.5 rounded-lg glass-control text-slate-300 hover:text-white"
                          aria-label={isFa ? `ویرایش ${p.name}` : `Edit ${p.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(isDeleting ? null : p.id)
                          }
                          className="p-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                          aria-label={isFa ? `حذف ${p.name}` : `Delete ${p.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isDeleting && (
                      <div className="mt-3 pt-3 border-t border-rose-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-rose-200">
                          {isFa
                            ? `پروفایل «${p.name}» (${p.maskedKey}) برای همیشه حذف شود؟`
                            : `Permanently delete profile “${p.name}” (${p.maskedKey})?`}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-md glass-control text-slate-200"
                          >
                            {isFa ? 'انصراف' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleDeleteProfile(p.id)}
                            className="px-2.5 py-1 rounded-md bg-rose-500 hover:bg-rose-600 text-white font-semibold"
                          >
                            {isFa ? 'حذف پروفایل' : 'Delete Profile'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REFRESH SCHEDULER, BUDGET VALIDATOR & REQUEST LIMITS */}
      {activeTab === 'scheduler' && (
        <div className="space-y-4">
          {/* Refresh Interval Selector */}
          <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="w-4 h-4 text-[#3fd2b6]" />
                <span>
                  {isFa ? 'بازه بروزرسانی متمرکز' : 'Centralized Refresh Interval'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                {isFa
                  ? 'مشترک بین همه کاربران متصل در مینی‌اپ'
                  : 'Shared across all connected Mini App users'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {INTERVAL_PRESETS.map((sec) => {
                const selected = !customIntervalMode && intervalDraft === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setCustomIntervalMode(false);
                      setIntervalDraft(sec);
                      setLimitsDirty(true);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold transition-colors ${
                      selected
                        ? 'bg-[#3fd2b6] text-slate-950'
                        : 'glass-control text-slate-300 hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setCustomIntervalMode(true);
                  setLimitsDirty(true);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  customIntervalMode
                    ? 'bg-[#3fd2b6] text-slate-950'
                    : 'glass-control text-slate-300 hover:text-white'
                }`}
              >
                {isFa ? 'دلخواه' : 'Custom'}
              </button>

              {customIntervalMode && (
                <div className="flex items-center gap-1.5 ms-1">
                  <input
                    type="number"
                    min={5}
                    max={3600}
                    value={intervalDraft}
                    onChange={(e) => {
                      setIntervalDraft(
                        Math.max(1, Math.min(3600, Number(e.target.value) || 5)),
                      );
                      setLimitsDirty(true);
                    }}
                    className="w-24 glass-control rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                  />
                  <span className="text-xs text-slate-400">
                    {isFa ? 'ثانیه' : 'seconds'}
                  </span>
                </div>
              )}
            </div>

            {/* Live Credit Budget Calculation Box */}
            <div
              className={`rounded-xl border p-3.5 space-y-3 ${
                activeBudget.exceedsBudget
                  ? 'border-rose-500/40 bg-rose-500/10'
                  : activeBudget.warning
                    ? 'border-amber-500/35 bg-amber-500/10'
                    : 'border-emerald-500/25 bg-emerald-500/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#3fd2b6]" />
                  <span>
                    {isFa
                      ? `پیش‌بینی لحظه‌ای بودجه اعتبار (${activeBudget.intervalSeconds}ثانیه · ${activeBudget.creditsPerCycle} اعتبار در هر چرخه)`
                      : `Real-Time Credit Budget Preview (${activeBudget.intervalSeconds}s · ${activeBudget.creditsPerCycle} credits/cycle)`}
                  </span>
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    activeBudget.exceedsBudget
                      ? 'text-rose-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {activeBudget.exceedsBudget
                    ? isFa
                      ? 'مسدود (ناامن)'
                      : 'BLOCKED (UNSAFE)'
                    : isFa
                      ? 'در محدوده مجاز'
                      : 'WITHIN BUDGET'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isFa ? 'برآورد درخواست / ساعت' : 'Est. Req / Hour'}
                  </div>
                  <div className="font-mono-tabular font-semibold text-white mt-0.5">
                    {activeBudget.estimatedRequestsPerHour.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isFa ? 'برآورد درخواست / روز' : 'Est. Req / Day'}
                  </div>
                  <div className="font-mono-tabular font-semibold text-white mt-0.5">
                    {activeBudget.estimatedRequestsPerDay.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isFa ? 'برآورد اعتبار روزانه' : 'Est. Daily Credits'}
                  </div>
                  <div className="font-mono-tabular font-semibold text-white mt-0.5">
                    {activeBudget.estimatedDailyCredits.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isFa ? 'اعتبار در دسترس' : 'Available Credits'}
                  </div>
                  <div className="font-mono-tabular font-semibold text-[#3fd2b6] mt-0.5">
                    {activeBudget.availableDailyCredits.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isFa ? 'حاشیه باقیمانده' : 'Remaining Margin'}
                  </div>
                  <div
                    className={`font-mono-tabular font-semibold mt-0.5 ${
                      activeBudget.estimatedRemainingCapacity < 0
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {activeBudget.estimatedRemainingCapacity.toLocaleString()}
                  </div>
                </div>
              </div>

              {activeBudget.warning && (
                <div className="flex items-start gap-2 text-xs text-amber-100">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
                  <span>{activeBudget.warning}</span>
                </div>
              )}
            </div>
          </div>

          {/* Server-Side Request Limit Management */}
          <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-white">
                {isFa
                  ? 'محدودیت درخواست سمت سرور و محافظت از تلاش مجدد'
                  : 'Server-Side Request Limits & Retry Protection'}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {isFa
                  ? 'مستقیماً در بک‌اند برای هر فراخوانی LiveCoinWatch بدون نیاز به ری‌استارت سرور اعمال می‌شود.'
                  : 'Enforced directly on the backend for every LiveCoinWatch API call without server restart.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  {
                    key: 'maxRequestsPerMinute',
                    label: isFa ? 'حداکثر درخواست / دقیقه' : 'Max Requests / Min',
                    min: 1,
                    max: 600,
                  },
                  {
                    key: 'maxRequestsPerHour',
                    label: isFa ? 'حداکثر درخواست / ساعت' : 'Max Requests / Hour',
                    min: 10,
                    max: 30000,
                  },
                  {
                    key: 'maxRequestsPerDay',
                    label: isFa ? 'حداکثر درخواست / روز' : 'Max Requests / Day',
                    min: 50,
                    max: 500000,
                  },
                  {
                    key: 'dailyCreditReserve',
                    label: isFa ? 'ذخیره اعتبار روزانه' : 'Daily Credit Reserve',
                    min: 0,
                    max: 100000,
                  },
                  {
                    key: 'maxSimultaneousRequests',
                    label: isFa ? 'حداکثر درخواست هم‌زمان' : 'Max Simultaneous Req',
                    min: 1,
                    max: 20,
                  },
                  {
                    key: 'requestTimeoutMs',
                    label: isFa ? 'مهلت درخواست (ms)' : 'Request Timeout (ms)',
                    min: 2000,
                    max: 60000,
                  },
                  {
                    key: 'retryCount',
                    label: isFa ? 'تعداد تلاش مجدد' : 'Retry Count',
                    min: 0,
                    max: 5,
                  },
                  {
                    key: 'retryDelayMs',
                    label: isFa ? 'فاصله تلاش مجدد (ms)' : 'Retry Delay (ms)',
                    min: 250,
                    max: 30000,
                  },
                ] as const
              ).map((field) => (
                <label key={field.key} className="block space-y-1.5">
                  <span className="text-xs text-slate-300">{field.label}</span>
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    value={limitsDraft[field.key]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLimitsDraft((prev) => ({
                        ...prev,
                        [field.key]: Number.isFinite(val) ? val : field.min,
                      }));
                      setLimitsDirty(true);
                    }}
                    className="w-full glass-control rounded-lg px-3 py-2 text-xs font-mono-tabular text-white focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <span className="text-[11px] text-slate-400">
                {limitsDirty
                  ? isFa
                    ? 'تغییرات ذخیره‌نشده وجود دارد'
                    : 'Unsaved changes pending'
                  : isFa
                    ? `اعمال شده · آخرین ذخیره ${formatTimeShort(config.updatedAt, lang)}`
                    : `Applied · Last saved ${formatTimeShort(config.updatedAt, lang)}`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!limitsDirty || busyAction !== null}
                  onClick={handleCancelSchedulerChanges}
                  className="px-3.5 py-2 rounded-lg glass-control text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40"
                >
                  {isFa ? 'انصراف' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={
                    busyAction !== null || activeBudget.exceedsBudget
                  }
                  onClick={() => void handleSaveSchedulerAndLimits()}
                  className="px-4 py-2 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'config:save'
                      ? isFa
                        ? 'در حال اعمال...'
                        : 'Applying...'
                      : isFa
                        ? 'ذخیره و اعمال زنده'
                        : 'Save & Apply Live'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: USAGE ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Profile Usage Comparison */}
            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
              <div className="text-sm font-semibold text-white">
                {isFa ? 'مقایسه مصرف پروفایل‌ها' : 'Profile Usage Comparison'}
              </div>
              {analytics.profileComparison.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">
                  {isFa
                    ? 'هنوز آمار مصرفی برای پروفایل‌ها ثبت نشده است.'
                    : 'No profile telemetry collected yet.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {analytics.profileComparison.map((item) => {
                    const widthPct = Math.max(
                      4,
                      Math.round((item.requestsToday / maxProfileReqs) * 100),
                    );
                    return (
                      <div key={item.profileId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200 truncate">
                            {item.name}
                          </span>
                          <span className="font-mono-tabular text-slate-300" dir="ltr">
                            {item.requestsToday.toLocaleString()} {isFa ? 'درخواست' : 'req'} ·{' '}
                            {item.usedCredits.toLocaleString()} {isFa ? 'اعتبار' : 'cr'} ·{' '}
                            {item.avgResponseTimeMs}ms
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#3fd2b6]"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Hourly Request & Latency Trend */}
            <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-white">
                  {isFa
                    ? 'روند مصرف ساعتی (۲۴ ساعت اخیر)'
                    : 'Hourly Usage Trend (Last 24h)'}
                </div>
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  {isFa
                    ? `${analytics.hourlySeries.length} بازه`
                    : `${analytics.hourlySeries.length} bucket(s)`}
                </span>
              </div>
              {analytics.hourlySeries.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">
                  {isFa
                    ? 'آمار مصرف ساعتی پس از اجرای درخواست‌های زنده API نمایش داده می‌شود.'
                    : 'Hourly usage metrics will appear after live API requests execute.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pe-1" dir="ltr">
                  {analytics.hourlySeries.slice(-12).map((h) => {
                    const barPct = Math.max(
                      4,
                      Math.round((h.requestsCount / maxHourlyReqs) * 100),
                    );
                    return (
                      <div
                        key={h.bucketHour}
                        className="grid grid-cols-[95px_1fr_92px] items-center gap-2 text-[11px]"
                      >
                        <span
                          className="font-mono-tabular text-slate-400 truncate"
                          title={`${h.bucketHour}:00 UTC`}
                        >
                          {h.bucketHour.slice(5)}:00
                        </span>
                        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              h.errorCount > 0 ? 'bg-amber-400' : 'bg-[#3fd2b6]'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-right text-slate-300">
                          {h.requestsCount}r · {h.avgLatencyMs}ms
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Failover History */}
          <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
            <div className="text-sm font-semibold text-white">
              {isFa
                ? 'تاریخچه Failover و جابه‌جایی پروفایل'
                : 'Failover & Profile Switch History'}
            </div>
            {analytics.failoverHistory.length === 0 ? (
              <div className="text-xs text-slate-400 py-4">
                {isFa
                  ? 'هنوز هیچ Failover خودکار یا دستی ثبت نشده است.'
                  : 'No automatic or manual API failovers recorded yet.'}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {analytics.failoverHistory.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-amber-300 me-2">
                        {ev.eventType}
                      </span>
                      <span className="text-slate-200">{ev.message}</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                      {formatDateTimeShort(ev.createdAt, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: API ACTIVITY LOG */}
      {activeTab === 'logs' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 overflow-hidden">
          <div className="p-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
            <input
              type="search"
              placeholder={
                isFa
                  ? 'فیلتر لاگ‌ها بر اساس پیام، رویداد، پروفایل یا ادمین...'
                  : 'Filter logs by message, event, profile, or admin...'
              }
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="flex-1 min-w-[200px] glass-control rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
            />
            <div className="flex items-center gap-1">
              {(['all', 'info', 'success', 'warning', 'error'] as const).map(
                (sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setLogSeverityFilter(sev)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                      logSeverityFilter === sev
                        ? 'bg-[#3fd2b6] text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {isFa ? SEVERITY_LABELS[sev].fa : SEVERITY_LABELS[sev].en}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-white/[0.05]">
            {filteredLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {isFa
                  ? 'هیچ گزارش فعالیتی با فیلتر فعلی یافت نشد.'
                  : 'No activity logs match the current filter.'}
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide ${
                          log.severity === 'error'
                            ? 'text-rose-400'
                            : log.severity === 'warning'
                              ? 'text-amber-300'
                              : log.severity === 'success'
                                ? 'text-emerald-400'
                                : 'text-cyan-300'
                        }`}
                      >
                        {isFa
                          ? SEVERITY_LABELS[
                              (log.severity as keyof typeof SEVERITY_LABELS) ?? 'info'
                            ]?.fa ?? log.severity
                          : log.severity}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {log.eventType}
                      </span>
                      {log.profileName && (
                        <span className="text-[11px] text-slate-300">
                          · {log.profileName}
                        </span>
                      )}
                      {log.actor && (
                        <span className="text-[11px] text-slate-500">
                          {isFa ? 'توسط' : 'by'} {log.actor}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-200">{log.message}</div>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                    {formatDateTimeShort(log.createdAt, lang)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
