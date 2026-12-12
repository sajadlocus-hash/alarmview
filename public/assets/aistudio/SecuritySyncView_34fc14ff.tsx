import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Languages,
  Link2,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';
import type { CloudUserProfile } from '../services/firestoreSync';

interface TelegramStatusResponse {
  configured: boolean;
  appUrlConfigured: boolean;
  appUrl: string | null;
  webhookSecretConfigured: boolean;
  botUsername: string | null;
  webhookUrl: string | null;
}

interface SecuritySyncViewProps {
  user: User | null;
  profile: CloudUserProfile | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveTelegramPrefs: (patch: {
    telegramChatId: string;
    telegramNotificationsEnabled: boolean;
    notifyOnChecklistIncomplete: boolean;
  }) => Promise<void>;
  lang: Lang;
}

export const SecuritySyncView: React.FC<SecuritySyncViewProps> = ({
  user,
  profile,
  onSignIn,
  onSignOut,
  onSaveTelegramPrefs,
  lang,
}) => {
  const t = TEXT[lang];
  const tm = t.telegramModal;

  const [status, setStatus] = useState<TelegramStatusResponse | null>(null);
  const [chatId, setChatId] = useState('');
  const [enableAlerts, setEnableAlerts] = useState(false);
  const [warnIncomplete, setWarnIncomplete] = useState(true);
  const [botLang, setBotLang] = useState<'en' | 'fa'>(lang);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setChatId(profile?.telegramChatId || '');
    setEnableAlerts(Boolean(profile?.telegramNotificationsEnabled));
    setWarnIncomplete(profile?.notifyOnChecklistIncomplete !== false);
  }, [profile]);

  useEffect(() => {
    const loadStatus = async () => {
      try {
        const headers: Record<string, string> = {};
        if (user) {
          const token = await user.getIdToken();
          headers.Authorization = `Bearer ${token}`;
          const langQ = profile?.telegramChatId
            ? `?chatId=${encodeURIComponent(profile.telegramChatId)}`
            : '';
          const langRes = await fetch(`/api/telegram/language${langQ}`, { headers }).catch(() => null);
          if (langRes?.ok) {
            const langData = (await langRes.json()) as { lang?: 'en' | 'fa' };
            if (langData.lang === 'en' || langData.lang === 'fa') {
              setBotLang(langData.lang);
            }
          }
        }
        const res = await fetch('/api/telegram/status', { headers });
        if (res.ok) {
          const data = (await res.json()) as TelegramStatusResponse;
          setStatus(data);
        }
      } catch {
        // ignore transient network check error
      }
    };
    void loadStatus();
  }, [user, profile?.telegramChatId]);

  const hasMiniAppInitData = Boolean(
    typeof window !== 'undefined' &&
      (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData
  );

  const handleRegisterWebhook = async () => {
    if (!user) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/setup-webhook', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as { ok?: boolean; webhookUrl?: string; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Webhook setup failed' });
      } else {
        setFeedback({ type: 'ok', text: tm.webhookRegistered });
        setStatus((prev) => (prev ? { ...prev, webhookUrl: data.webhookUrl || prev.webhookUrl } : prev));
      }
    } catch {
      setFeedback({ type: 'err', text: 'Failed to reach server.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDetectMiniApp = async () => {
    if (!user) return;
    const initData = (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp
      ?.initData;
    if (!initData) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/verify-miniapp', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ initData }),
      });
      const data = (await res.json()) as { verified?: boolean; userId?: string; error?: string };
      if (res.ok && data.userId) {
        setChatId(data.userId);
        setEnableAlerts(true);
      } else {
        setFeedback({ type: 'err', text: data.error || 'Could not verify Mini App session.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Verification failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchBotLanguage = async (nextBotLang: 'en' | 'fa') => {
    if (!user) return;
    const cleanId = chatId.trim();
    if (!cleanId) {
      setFeedback({ type: 'err', text: tm.botLangNeedChat });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/language', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ chatId: cleanId, lang: nextBotLang }),
      });
      const data = (await res.json()) as { ok?: boolean; lang?: 'en' | 'fa'; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Failed to update bot language.' });
        return;
      }
      setBotLang(nextBotLang);
      setFeedback({
        type: 'ok',
        text: nextBotLang === 'en' ? tm.botLangSavedEn : tm.botLangSavedFa,
      });
    } catch {
      setFeedback({ type: 'err', text: 'Failed to reach server.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (sendPing: boolean) => {
    if (!user) return;
    setBusy(true);
    setFeedback(null);
    try {
      const cleanId = chatId.trim();
      await onSaveTelegramPrefs({
        telegramChatId: cleanId,
        telegramNotificationsEnabled: enableAlerts,
        notifyOnChecklistIncomplete: warnIncomplete,
      });

      if (cleanId) {
        const token = await user.getIdToken();
        await fetch('/api/telegram/link-chat', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ chatId: cleanId, lang: botLang }),
        }).catch(() => undefined);
      }

      if (sendPing && cleanId) {
        const token = await user.getIdToken();
        const res = await fetch('/api/telegram/notify', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ mode: 'ping', chatId: cleanId, lang: botLang }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          setFeedback({ type: 'err', text: data.error || 'Failed to send test ping.' });
          setBusy(false);
          return;
        }
        setFeedback({ type: 'ok', text: tm.pingSent });
      } else {
        setFeedback({ type: 'ok', text: tm.saveSettings });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Section Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{tm.securityHeader}</h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{tm.securitySub}</p>
        </div>
        <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          {tm.persistenceNote}
        </div>
      </div>

      {/* Main 2-Column Security & Telegram Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Column 1: Persistent Cloud Auth & Security */}
        <div className="space-y-5">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                {user ? (
                  <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <CloudOff className="w-4 h-4 text-slate-400" />
                )}
                <span>{tm.cloudSection}</span>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{tm.signOut}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{tm.signInGoogle}</span>
                </button>
              )}
            </div>

            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{tm.cloudDesc}</p>

            {user ? (
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-md space-y-1">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                  {tm.signedInAs}: <span dir="ltr" className="font-mono-num">{user.email}</span>
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {t.sheets.autosaveCloud}
                </div>
              </div>
            ) : (
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-md text-amber-800 dark:text-amber-300">
                {tm.localModeNote}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{tm.safeguardsTitle}</h3>
            <ul className="space-y-2 text-slate-600 dark:text-slate-400">
              {tm.safeguards.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{tm.commandsTitle}</h3>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              {tm.cmdList.map((cmd, idx) => (
                <li key={idx} className="font-mono-num">
                  {cmd}
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Column 2: Telegram Bot Webhook & Trade Alerts */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
            <Send className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>{tm.botSection}</span>
          </div>

          {status && (
            <div
              className={`flex items-start gap-2 p-3 rounded-md border text-[11px] ${
                status.configured
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
              }`}
            >
              {status.configured ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 flex-1 min-w-0">
                <div className="font-semibold">
                  {status.configured ? tm.tokenConfigured : tm.tokenMissing}
                </div>
                {status.botUsername && (
                  <div dir="ltr" className="font-mono-num">
                    {tm.botHandle} @{status.botUsername}
                  </div>
                )}
                {status.appUrl && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>{tm.miniAppUrl}</span>
                    <code dir="ltr" className="font-mono-num text-[10px] break-all">
                      {status.appUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(status.appUrl || '')}
                      className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {user && status?.configured && status.appUrlConfigured && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRegisterWebhook()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-md hover:bg-sky-100 dark:hover:bg-sky-950 disabled:opacity-50"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{tm.registerWebhook}</span>
              </button>
              {status.webhookUrl && (
                <span dir="ltr" className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400">
                  Webhook active
                </span>
              )}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300">
                {tm.chatIdLabel}
              </label>
              {hasMiniAppInitData && user && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDetectMiniApp()}
                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  {tm.autoDetectMiniApp}
                </button>
              )}
            </div>
            <input
              type="text"
              dir="ltr"
              disabled={!user}
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              placeholder={tm.chatIdPlaceholder}
              className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md disabled:opacity-50"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              disabled={!user}
              checked={enableAlerts}
              onChange={(e) => setEnableAlerts(e.target.checked)}
              className="rounded border-slate-300 text-sky-600"
            />
            <span>{tm.enableAlerts}</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              disabled={!user}
              checked={warnIncomplete}
              onChange={(e) => setWarnIncomplete(e.target.checked)}
              className="rounded border-slate-300 text-sky-600"
            />
            <span>{tm.warnIncomplete}</span>
          </label>

          {/* Telegram Bot & Commands Menu Language Switcher */}
          <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
              <Languages className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{tm.botLangTitle}</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{tm.botLangDesc}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!user || busy}
                onClick={() => void handleSwitchBotLanguage('en')}
                className={`px-3 py-2 rounded-md border text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                  botLang === 'en'
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tm.botLangEn}
              </button>
              <button
                type="button"
                disabled={!user || busy}
                onClick={() => void handleSwitchBotLanguage('fa')}
                className={`px-3 py-2 rounded-md border text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                  botLang === 'fa'
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tm.botLangFa}
              </button>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">{tm.botLangNote}</div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-md border text-[11px] ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {user && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave(false)}
                className="px-3.5 py-2 font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {tm.saveSettings}
              </button>
              <button
                type="button"
                disabled={busy || !chatId.trim() || !status?.configured}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{tm.saveAndTest}</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
