import {
  Eye,
  EyeOff,
  KeyRound,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AdminCustomApiKey,
  AdminDynamicConfig,
  AppLanguage,
  TelegramUser,
} from '../../shared/types';

interface AdminSettingsViewProps {
  telegramInitData: string;
  adminUser: TelegramUser;
  lang: AppLanguage;
  onToast: (text: string, type?: 'info' | 'success' | 'error') => void;
}

type AdminSection = 'keys' | 'messages';

const EMPTY_CONFIG: AdminDynamicConfig = {
  updatedAt: '',
  apiKeys: {
    geminiApiKey: '',
    liveCoinWatchApiKey: '',
    exchangeApiKey: '',
    exchangeApiSecret: '',
    webhookUrl: '',
    alertChannelId: '',
    publicAppUrl: '',
    customKeys: [],
  },
  botSettings: {
    welcomeMessage: '',
    miniAppButtonLabel: '',
    helpFooterMessage: '',
    broadcastAlertsToChannel: false,
    allowNewUsersAutoApprove: false,
    maintenanceMode: false,
    maintenanceMessage: '',
  },
  commands: [],
};

export default function AdminSettingsView({
  telegramInitData,
  adminUser,
  lang,
  onToast,
}: AdminSettingsViewProps) {
  const isFa = lang === 'fa';
  const [section, setSection] = useState<AdminSection>('keys');
  const [config, setConfig] = useState<AdminDynamicConfig>(EMPTY_CONFIG);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [botTokenConfigured, setBotTokenConfigured] = useState<boolean>(true);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});

  const toggleReveal = (fieldKey: string) => {
    setRevealedSecrets((prev) => ({ ...prev, [fieldKey]: !prev[fieldKey] }));
  };

  const isDirty = useMemo(() => {
    if (!initialSnapshot) return false;
    return JSON.stringify(config) !== initialSnapshot;
  }, [config, initialSnapshot]);

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/config', {
        cache: 'no-store',
        headers: {
          'X-Telegram-Init-Data': telegramInitData,
          'X-Requested-With': 'XMLHttpRequest',
          'X-App-Language': lang,
        },
      });
      const data = (await res.json()) as {
        config?: AdminDynamicConfig;
        botTokenConfigured?: boolean;
        error?: string;
      };
      if (!res.ok || !data.config) {
        const msg =
          data.error ||
          (isFa
            ? 'دسترسی به تنظیمات ادمین تایید نشد (403).'
            : 'Unauthorized to access Admin Settings (403).');
        setLoadError(msg);
        onToast(msg, 'error');
        return;
      }
      setConfig(data.config);
      setInitialSnapshot(JSON.stringify(data.config));
      setBotTokenConfigured(Boolean(data.botTokenConfigured));
    } catch {
      const msg = isFa
        ? 'خطا در برقراری ارتباط با سرور برای دریافت تنظیمات ادمین.'
        : 'Network error while loading admin configuration.';
      setLoadError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [isFa, onToast, telegramInitData]);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  const handleSaveChanges = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Init-Data': telegramInitData,
          'X-Requested-With': 'XMLHttpRequest',
          'X-App-Language': lang,
        },
        body: JSON.stringify({ ...config, commands: [] }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        config?: AdminDynamicConfig;
        lcwWarning?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.config) {
        onToast(
          data.error ||
            (isFa
              ? 'ذخیره تنظیمات با خطا مواجه شد.'
              : 'Failed to save admin settings.'),
          'error',
        );
        return;
      }

      setConfig(data.config);
      setInitialSnapshot(JSON.stringify(data.config));

      if (data.lcwWarning) {
        onToast(
          isFa
            ? `تنظیمات ذخیره شد اما تست LiveCoinWatch هشدار داد: ${data.lcwWarning}`
            : `Saved, but LiveCoinWatch probe reported: ${data.lcwWarning}`,
          'info',
        );
      } else {
        onToast(
          isFa
            ? 'تغییرات با موفقیت ذخیره و بدون نیاز به ریستارت اعمال شد.'
            : 'Changes saved to admin-config.json and applied live.',
          'success',
        );
      }
    } catch {
      onToast(
        isFa
          ? 'خطای شبکه هنگام ذخیره تنظیمات.'
          : 'Network error while saving settings.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const updateApiKey = (
    field: Exclude<keyof AdminDynamicConfig['apiKeys'], 'customKeys'>,
    value: string,
  ) => {
    setConfig((prev) => ({
      ...prev,
      apiKeys: { ...prev.apiKeys, [field]: value },
    }));
  };

  const updateBotSetting = <K extends keyof AdminDynamicConfig['botSettings']>(
    field: K,
    value: AdminDynamicConfig['botSettings'][K],
  ) => {
    setConfig((prev) => ({
      ...prev,
      botSettings: { ...prev.botSettings, [field]: value },
    }));
  };

  const handleAddCustomKey = () => {
    const newEntry: AdminCustomApiKey = {
      id: `key_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: '',
      keyName: '',
      value: '',
    };
    setConfig((prev) => ({
      ...prev,
      apiKeys: {
        ...prev.apiKeys,
        customKeys: [...prev.apiKeys.customKeys, newEntry],
      },
    }));
  };

  const handleUpdateCustomKey = (
    id: string,
    patch: Partial<AdminCustomApiKey>,
  ) => {
    setConfig((prev) => ({
      ...prev,
      apiKeys: {
        ...prev.apiKeys,
        customKeys: prev.apiKeys.customKeys.map((k) =>
          k.id === id ? { ...k, ...patch } : k,
        ),
      },
    }));
  };

  const handleDeleteCustomKey = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      apiKeys: {
        ...prev.apiKeys,
        customKeys: prev.apiKeys.customKeys.filter((k) => k.id !== id),
      },
    }));
  };

  const renderSecretField = (params: {
    id: string;
    label: string;
    hint: string;
    value: string;
    placeholder: string;
    onChange: (val: string) => void;
  }) => {
    const shown = Boolean(revealedSecrets[params.id]);
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={params.id}
            className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
          >
            {params.label}
          </label>
          {params.value.trim().length > 0 && (
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              {isFa ? 'تنظیم شده' : 'Configured'}
            </span>
          )}
        </div>
        <div className="relative flex items-center">
          <input
            id={params.id}
            type={shown ? 'text' : 'password'}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            value={params.value}
            onChange={(e) => params.onChange(e.target.value)}
            placeholder={params.placeholder}
            className="w-full h-10 rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 ps-3 pe-10 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={() => toggleReveal(params.id)}
            aria-label={
              shown
                ? isFa
                  ? 'مخفی کردن کلید'
                  : 'Hide secret'
                : isFa
                  ? 'نمایش کلید'
                  : 'Show secret'
            }
            className="absolute end-1.5 w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-zinc-500 leading-relaxed">
          {params.hint}
        </p>
      </div>
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-36 space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/12 border border-indigo-500/25 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                  {isFa ? 'پنل اختصاصی تنظیمات ادمین' : 'Private Admin Settings'}
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300">
                  {adminUser.username ? `@${adminUser.username}` : adminUser.chatId}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                {isFa
                  ? 'مدیریت زنده کلیدهای API، لینک مینی‌اپ و پیام خوش‌آمدگویی /start در admin-config.json بدون نیاز به ویرایش .env یا ریستارت سرور.'
                  : 'Manage API keys, Mini App URL, and the /start greeting directly in admin-config.json with zero server restarts.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchConfig()}
            disabled={loading}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-zinc-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isFa ? 'بروزرسانی' : 'Reload'}
          </button>
        </div>

        {/* Status Meta Row */}
        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${botTokenConfigured ? 'bg-emerald-500' : 'bg-rose-500'}`}
            />
            {isFa
              ? botTokenConfigured
                ? 'توکن ربات (.env) متصل است'
                : 'توکن ربات (.env) تنظیم نشده'
              : botTokenConfigured
                ? 'BOT_TOKEN (.env) active'
                : 'BOT_TOKEN (.env) missing'}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <Terminal className="w-3 h-3 text-indigo-500" />
            admin-config.json
          </span>
          {config.updatedAt && config.updatedAt !== new Date(0).toISOString() && (
            <span>
              {isFa ? 'آخرین ذخیره: ' : 'Last saved: '}
              <span dir="ltr" className="font-mono">
                {new Date(config.updatedAt).toLocaleString(isFa ? 'fa-IR' : 'en-US')}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Section Switcher (2 clean tabs) */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0D0F14] border border-slate-200/80 dark:border-white/[0.08]">
        {(
          [
            {
              id: 'keys' as AdminSection,
              icon: KeyRound,
              label: isFa ? 'کلیدهای API و لینک مینی‌اپ' : 'API Keys & Mini App URL',
            },
            {
              id: 'messages' as AdminSection,
              icon: MessageSquareText,
              label: isFa ? 'پیام خوش‌آمدگویی و قوانین' : 'Start Greeting & Rules',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`h-9 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#191C24] text-slate-950 dark:text-white shadow-sm border border-slate-200/80 dark:border-white/10'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-10 flex items-center justify-center">
          <div className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-zinc-700 border-t-indigo-500 animate-spin" />
        </div>
      ) : loadError ? (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-5 text-xs text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      ) : (
        <>
          {section === 'keys' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isFa ? 'کلیدهای API و سرویس‌های خارجی' : 'External API Keys'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    {isFa
                      ? 'فقط BOT_TOKEN در .env باقی می‌ماند. تمام کلیدهای زیر به محض ذخیره بدون ریستارت سرور فعال می‌شوند.'
                      : 'BOT_TOKEN remains in .env for startup. All keys below are stored in admin-config.json and applied live.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {renderSecretField({
                    id: 'adm-lcw-key',
                    label: 'LiveCoinWatch API Key',
                    hint: isFa
                      ? 'بلافاصله به LiveCoinWatch Control Center اعمال و تست می‌شود.'
                      : 'Immediately synced to the LiveCoinWatch Control Center.',
                    value: config.apiKeys.liveCoinWatchApiKey,
                    placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
                    onChange: (v) => updateApiKey('liveCoinWatchApiKey', v),
                  })}

                  {renderSecretField({
                    id: 'adm-gemini-key',
                    label: 'Gemini API Key',
                    hint: isFa
                      ? 'کلید هوش مصنوعی Gemini برای قابلیت‌های تحلیلی سرور.'
                      : 'Dynamic Gemini API key read server-side without restart.',
                    value: config.apiKeys.geminiApiKey,
                    placeholder: 'AIza...',
                    onChange: (v) => updateApiKey('geminiApiKey', v),
                  })}

                  {renderSecretField({
                    id: 'adm-exchange-key',
                    label: isFa ? 'کلید API صرافی (Exchange API Key)' : 'Exchange API Key',
                    hint: isFa
                      ? 'کلید اختیاری صرافی (Binance / OKX / Bybit / MEXC).'
                      : 'Optional exchange API key for server-side requests.',
                    value: config.apiKeys.exchangeApiKey,
                    placeholder: 'Exchange API key...',
                    onChange: (v) => updateApiKey('exchangeApiKey', v),
                  })}

                  {renderSecretField({
                    id: 'adm-exchange-secret',
                    label: isFa ? 'سکرت صرافی (Exchange API Secret)' : 'Exchange API Secret',
                    hint: isFa
                      ? 'سکرت اختیاری صرافی (فقط در سرور نگهداری می‌شود).'
                      : 'Optional exchange API secret (server-side only).',
                    value: config.apiKeys.exchangeApiSecret,
                    placeholder: 'Exchange API secret...',
                    onChange: (v) => updateApiKey('exchangeApiSecret', v),
                  })}
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isFa ? 'آدرس مینی‌اپ، کانال تلگرام و وب‌هوک' : 'Mini App URL, Alert Channel & Webhook'}
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-public-url"
                      className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
                    >
                      {isFa ? 'آدرس عمومی مینی‌اپ (Public App URL)' : 'Public Mini App URL'}
                    </label>
                    <input
                      id="adm-public-url"
                      type="url"
                      dir="ltr"
                      value={config.apiKeys.publicAppUrl}
                      onChange={(e) => updateApiKey('publicAppUrl', e.target.value)}
                      placeholder="https://your-domain.com"
                      className="w-full h-10 rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 px-3 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                      {isFa
                        ? 'لینک دکمه ورود به مینی‌اپ در پاسخ /start و دکمه منوی تلگرام.'
                        : 'Used for the /start Mini App launch button and Telegram menu button.'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-channel-id"
                      className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
                    >
                      {isFa ? 'آیدی کانال / گروه هشدارها (Channel ID)' : 'Alert Channel / Group ID'}
                    </label>
                    <input
                      id="adm-channel-id"
                      type="text"
                      dir="ltr"
                      value={config.apiKeys.alertChannelId}
                      onChange={(e) => updateApiKey('alertChannelId', e.target.value)}
                      placeholder="-1001234567890 or @channel_name"
                      className="w-full h-10 rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 px-3 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                      {isFa
                        ? 'برای ارسال هم‌زمان آلارم‌ها به کانال یا گروه تلگرام.'
                        : 'Target Telegram channel/group for optional alert mirroring.'}
                    </p>
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <label
                      htmlFor="adm-webhook-url"
                      className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
                    >
                      {isFa ? 'آدرس وب‌هوک خارجی (Webhook URL)' : 'External Webhook URL'}
                    </label>
                    <input
                      id="adm-webhook-url"
                      type="url"
                      dir="ltr"
                      value={config.apiKeys.webhookUrl}
                      onChange={(e) => updateApiKey('webhookUrl', e.target.value)}
                      placeholder="https://hooks.example.com/alerts"
                      className="w-full h-10 rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 px-3 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Custom Dynamic Key-Value API Keys */}
              <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                      {isFa ? 'کلیدهای دلخواه اضافی (Custom API Keys)' : 'Custom API Keys'}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {isFa
                        ? 'هر کلید API دیگری که نیاز دارید اینجا اضافه کنید.'
                        : 'Add any extra third-party API keys or tokens.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCustomKey}
                    className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isFa ? 'افزودن کلید' : 'Add Key'}
                  </button>
                </div>

                {config.apiKeys.customKeys.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-zinc-500 py-3 text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
                    {isFa
                      ? 'هنوز کلید دلخواهی اضافه نشده است.'
                      : 'No custom API keys added yet.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {config.apiKeys.customKeys.map((item) => {
                      const secretFieldId = `custom_${item.id}`;
                      const shown = Boolean(revealedSecrets[secretFieldId]);
                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D0F14] border border-slate-200/80 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) =>
                              handleUpdateCustomKey(item.id, { label: e.target.value })
                            }
                            placeholder={isFa ? 'عنوان (مثلاً CoinGecko)' : 'Label (e.g. CoinGecko)'}
                            className="sm:col-span-3 h-9 rounded-lg bg-white dark:bg-[#08090C] border border-slate-200 dark:border-white/10 px-2.5 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={item.keyName}
                            onChange={(e) =>
                              handleUpdateCustomKey(item.id, {
                                keyName: e.target.value.replace(/[^A-Za-z0-9_.-]/g, ''),
                              })
                            }
                            placeholder="COINGECKO_API_KEY"
                            className="sm:col-span-3 h-9 rounded-lg bg-white dark:bg-[#08090C] border border-slate-200 dark:border-white/10 px-2.5 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                          />
                          <div className="sm:col-span-5 relative flex items-center">
                            <input
                              type={shown ? 'text' : 'password'}
                              dir="ltr"
                              autoComplete="off"
                              spellCheck={false}
                              value={item.value}
                              onChange={(e) =>
                                handleUpdateCustomKey(item.id, { value: e.target.value })
                              }
                              placeholder={isFa ? 'مقدار محرمانه...' : 'Secret value...'}
                              className="w-full h-9 rounded-lg bg-white dark:bg-[#08090C] border border-slate-200 dark:border-white/10 ps-2.5 pe-9 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={() => toggleReveal(secretFieldId)}
                              className="absolute end-1 w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                            >
                              {shown ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomKey(item.id)}
                              aria-label={isFa ? 'حذف کلید' : 'Delete key'}
                              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'messages' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isFa ? 'پاسخ ربات پس از /start' : 'Bot /start Greeting'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    {isFa
                      ? 'ربات هیچ دستور اضافه‌ای ندارد و با زدن /start فقط سلام می‌کند و دکمه ورود به مینی‌اپ را می‌فرستد.'
                      : 'The bot has no extra commands — pressing /start only sends a clean greeting and the Mini App launch button.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <label
                      htmlFor="adm-welcome-msg"
                      className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
                    >
                      {isFa ? 'متن سلام و خوش‌آمدگویی (/start)' : 'Greeting Message (/start)'}
                    </label>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                      {'{first_name}'} · {'{username}'} · {'{chat_id}'}
                    </span>
                  </div>
                  <textarea
                    id="adm-welcome-msg"
                    rows={3}
                    value={config.botSettings.welcomeMessage}
                    onChange={(e) =>
                      updateBotSetting('welcomeMessage', e.target.value)
                    }
                    placeholder={
                      isFa
                        ? 'سلام {first_name} عزیز! 👋 برای ورود به مینی‌اپ روی دکمه زیر بزنید:'
                        : 'Hello {first_name}! 👋 Tap below to open the Mini App:'
                    }
                    className="w-full rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 p-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500 resize-y"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="adm-btn-label"
                    className="text-xs font-semibold text-slate-800 dark:text-zinc-200"
                  >
                    {isFa ? 'متن دکمه ورود به مینی‌اپ' : 'Mini App Button Label'}
                  </label>
                  <input
                    id="adm-btn-label"
                    type="text"
                    value={config.botSettings.miniAppButtonLabel || ''}
                    onChange={(e) =>
                      updateBotSetting('miniAppButtonLabel', e.target.value)
                    }
                    placeholder={isFa ? '🚀 ورود به مینی‌اپ' : '🚀 Open Mini App'}
                    className="w-full h-10 rounded-lg bg-slate-50 dark:bg-[#0D0F14] border border-slate-200 dark:border-white/10 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#0A0B0F] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isFa ? 'قوانین زنده ربات' : 'Live Bot Controls'}
                </h2>

                <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#0D0F14] border border-slate-200/80 dark:border-white/[0.06] cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {isFa
                        ? 'ارسال هم‌زمان هشدارها به کانال (Alert Channel Mirror)'
                        : 'Broadcast Alerts to Configured Channel'}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {isFa
                        ? 'آلارم‌های ارسال‌شده به‌صورت خودکار به Channel ID ثبت‌شده نیز کپی می‌شوند.'
                        : 'Automatically mirrors outgoing alerts to your configured Alert Channel ID.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.botSettings.broadcastAlertsToChannel}
                    onChange={(e) =>
                      updateBotSetting('broadcastAlertsToChannel', e.target.checked)
                    }
                    className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#0D0F14] border border-slate-200/80 dark:border-white/[0.06] cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {isFa
                        ? 'تایید خودکار کاربران جدید ربات'
                        : 'Auto-Approve New Bot Users'}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {isFa
                        ? 'کاربران جدیدی که /start می‌زنند بدون انتظار برای تایید دستی عضو می‌شوند.'
                        : 'New users who press /start become active members immediately.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.botSettings.allowNewUsersAutoApprove}
                    onChange={(e) =>
                      updateBotSetting('allowNewUsersAutoApprove', e.target.checked)
                    }
                    className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                  />
                </label>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D0F14] border border-slate-200/80 dark:border-white/[0.06] space-y-2.5">
                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        {isFa ? 'حالت تعمیرات (Maintenance Mode)' : 'Maintenance Mode'}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {isFa
                          ? 'برای کاربران عادی پیام تعمیرات می‌فرستد؛ دسترسی ادمین همچنان باز می‌ماند.'
                          : 'Non-admin users receive the maintenance notice while admin access stays active.'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={config.botSettings.maintenanceMode}
                      onChange={(e) =>
                        updateBotSetting('maintenanceMode', e.target.checked)
                      }
                      className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer shrink-0"
                    />
                  </label>

                  {config.botSettings.maintenanceMode && (
                    <input
                      type="text"
                      value={config.botSettings.maintenanceMessage}
                      onChange={(e) =>
                        updateBotSetting('maintenanceMessage', e.target.value)
                      }
                      placeholder={
                        isFa
                          ? 'متن پیام حالت تعمیرات...'
                          : 'Maintenance message shown to users...'
                      }
                      className="w-full h-9 rounded-lg bg-white dark:bg-[#0A0B0F] border border-amber-500/30 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Sticky Save Action Bar (Positioned Above Bottom Nav Bar) */}
      <div className="fixed bottom-[61px] inset-x-0 z-30 bg-white/95 dark:bg-[#08090D]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-white/[0.08] px-3 sm:px-6 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-zinc-400 truncate">
            {isDirty
              ? isFa
                ? 'تغییرات ذخیره‌نشده دارید — برای اعمال زنده ذخیره کنید.'
                : 'You have unsaved changes.'
              : isFa
                ? 'همه تنظیمات با admin-config.json هماهنگ است.'
                : 'Synced with admin-config.json'}
          </div>
          <button
            type="button"
            onClick={() => void handleSaveChanges()}
            disabled={saving || loading}
            className={`h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
              isDirty
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                : 'bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90'
            } disabled:opacity-50`}
          >
            <Save className="w-4 h-4" />
            {saving
              ? isFa
                ? 'در حال ذخیره...'
                : 'Saving...'
              : isFa
                ? 'ذخیره تغییرات'
                : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
