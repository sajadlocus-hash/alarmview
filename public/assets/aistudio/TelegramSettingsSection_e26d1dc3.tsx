import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Send,
  Trash2,
} from 'lucide-react';
import { ExcelMode } from '../types/trade';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';

interface TelegramChatItem {
  chatId: string;
  username?: string;
  firstName?: string;
  linkedAt: string;
  section: ExcelMode;
  lang: AppLang;
}

interface TelegramStatusResponse {
  hasToken: boolean;
  tokenSource: 'env' | 'runtime' | 'none';
  maskedToken: string;
  miniAppUrl: string | null;
  miniAppPublicStatus?: 'ok' | 'auth_proxy' | 'not_published' | 'unreachable' | 'missing';
  botInfo: {
    id: number;
    username: string;
    firstName: string;
  } | null;
  isPolling: boolean;
  lastError: string | null;
  authorizedChats: TelegramChatItem[];
  pendingPairingExpiresAt: number | null;
}

interface TelegramSettingsSectionProps {
  excelMode: ExcelMode;
  lang: AppLang;
  adminToken: string;
  onSessionExpired: () => void;
}

export function TelegramSettingsSection({
  excelMode,
  lang,
  adminToken,
  onSessionExpired,
}: TelegramSettingsSectionProps) {
  const t = CRYPTO_LABELS[lang];
  const [status, setStatus] = useState<TelegramStatusResponse | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [miniAppUrlInput, setMiniAppUrlInput] = useState('');
  const [miniAppSavedNotice, setMiniAppSavedNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pairingInfo, setPairingInfo] = useState<{
    code: string;
    deepLink: string | null;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

  const authHeaders = (json = false): Record<string, string> => ({
    Authorization: `Bearer ${adminToken}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/telegram/status', {
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok) {
        setErrorMsg('Failed to load Telegram status');
        return;
      }
      const data = (await res.json()) as TelegramStatusResponse;
      setStatus(data);
      if (data.miniAppUrl) {
        setMiniAppUrlInput((prev) => prev || data.miniAppUrl || '');
      } else if (
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:'
      ) {
        setMiniAppUrlInput((prev) => prev || window.location.origin);
      }
    } catch {
      setErrorMsg('Network error loading Telegram status');
    }
  };

  useEffect(() => {
    void loadStatus();
  }, [adminToken]);

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/telegram/connect', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ token: tokenInput.trim() }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: TelegramStatusResponse;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Failed to connect bot token');
        return;
      }
      setTokenInput('');
      if (data.status) setStatus(data.status);
      else await loadStatus();
    } catch {
      setErrorMsg('Network error connecting to Telegram');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setErrorMsg(null);
    setPairingInfo(null);
    try {
      const res = await fetch('/api/telegram/disconnect', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: TelegramStatusResponse;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to disconnect Telegram bot');
        return;
      }
      if (data.status) setStatus(data.status);
      else await loadStatus();
    } catch {
      setErrorMsg('Network error disconnecting Telegram bot');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCode = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/telegram/pairing-code', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        deepLink?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.code) {
        setErrorMsg(data.error ?? 'Failed to generate pairing code');
        return;
      }
      setPairingInfo({ code: data.code, deepLink: data.deepLink ?? null });
      await loadStatus();
    } catch {
      setErrorMsg('Network error generating pairing code');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkChat = async (chatId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/telegram/chats/${encodeURIComponent(chatId)}`,
        {
          method: 'DELETE',
          headers: authHeaders(false),
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: TelegramStatusResponse;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to unlink Telegram chat');
        return;
      }
      if (data.status) setStatus(data.status);
      else await loadStatus();
    } catch {
      setErrorMsg('Network error unlinking Telegram chat');
    } finally {
      setBusy(false);
    }
  };

  const handlePushReport = async (includeXlsx: boolean) => {
    setBusy(true);
    setErrorMsg(null);
    setSentNotice(false);
    try {
      const res = await fetch('/api/telegram/send-report', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ mode: excelMode, lang, includeXlsx }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Could not send to Telegram');
        return;
      }
      setSentNotice(true);
      window.setTimeout(() => setSentNotice(false), 2400);
    } catch {
      setErrorMsg('Network error sending report to Telegram');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMiniAppUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!miniAppUrlInput.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setMiniAppSavedNotice(false);
    try {
      const res = await fetch('/api/telegram/miniapp-url', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ url: miniAppUrlInput.trim() }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        miniAppUrl?: string;
        status?: TelegramStatusResponse;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Invalid HTTPS Mini App URL');
        return;
      }
      if (data.status) setStatus(data.status);
      if (data.miniAppUrl) setMiniAppUrlInput(data.miniAppUrl);
      setMiniAppSavedNotice(true);
      window.setTimeout(() => setMiniAppSavedNotice(false), 2600);
    } catch {
      setErrorMsg('Failed to update Telegram Mini App URL');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id="telegram-bot-settings"
      className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 space-y-5"
    >
      <div className="flex items-start gap-2.5">
        <Send
          className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0"
          aria-hidden="true"
        />
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.tgTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
            {t.tgDesc}
          </p>
        </div>
      </div>

      {/* Bot Token Connection */}
      {!status?.hasToken ? (
        <form onSubmit={handleConnectToken} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              dir="ltr"
              type="password"
              autoComplete="off"
              placeholder={t.tgTokenPlaceholder}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
            />
            <button
              type="submit"
              disabled={busy || !tokenInput.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.tgConnectBtn}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            {t.tgEnvSecretNote}
          </p>
        </form>
      ) : (
        <div className="bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] p-3.5 rounded-md space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <span>{t.tgConnectedBot}:</span>
                <span dir="ltr" className="font-mono-num text-sky-600 dark:text-sky-400">
                  {status.botInfo?.username
                    ? `@${status.botInfo.username}`
                    : status.botInfo?.firstName ?? status.maskedToken}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {status.tokenSource === 'env'
                  ? t.tgEnvSecretNote
                  : t.tgRuntimeNote}
              </p>
            </div>

            {status.tokenSource === 'runtime' && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 bg-white dark:bg-[#121216] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md cursor-pointer"
              >
                {t.tgDisconnectBtn}
              </button>
            )}
          </div>

          {/* Pairing Code Generator (only when no Main Admin chat is linked yet) */}
          <div className="pt-2.5 border-t border-slate-200 dark:border-[#24242A] flex flex-wrap items-center gap-2.5">
            {status.authorizedChats.length === 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerateCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.tgGenerateCode}</span>
              </button>
            ) : (
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                🔒 {t.tgMainAdminLockedHint}
              </span>
            )}

            {status.botInfo?.username && (
              <a
                href={
                  pairingInfo?.deepLink ??
                  `https://t.me/${encodeURIComponent(status.botInfo.username)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 bg-white dark:bg-[#121216] border border-sky-200 dark:border-sky-900/60 hover:bg-sky-50 dark:hover:bg-sky-950/30 rounded-md transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.tgOpenTelegram}</span>
              </a>
            )}
          </div>

          {pairingInfo && (
            <div className="p-3 bg-white dark:bg-[#121216] border border-violet-300 dark:border-violet-800/70 rounded-md space-y-1.5">
              <p className="text-[11px] text-slate-600 dark:text-zinc-300">
                {t.tgCodeInstruction}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code
                  dir="ltr"
                  className="text-sm font-bold font-mono-num text-violet-700 dark:text-violet-300 select-all"
                >
                  /link {pairingInfo.code}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      `/link ${pairingInfo.code}`
                    );
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-100 dark:bg-[#1D1D24] hover:bg-slate-200 dark:hover:bg-[#262630] rounded-sm cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{t.tgCopyCode}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Linked Telegram Chats */}
      {status?.hasToken && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
            {t.tgLinkedAccounts} ({status.authorizedChats.length})
          </div>

          {status.authorizedChats.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {t.tgNoAccounts}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#24242A] border border-slate-200 dark:border-[#24242A] rounded-md">
              {status.authorizedChats.map((chat) => (
                <div
                  key={chat.chatId}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {chat.firstName || 'Telegram User'}
                    </span>
                    {chat.username && (
                      <span dir="ltr" className="font-mono-num text-sky-600 dark:text-sky-400">
                        @{chat.username}
                      </span>
                    )}
                    <span dir="ltr" className="text-[11px] font-mono-num text-slate-400 dark:text-zinc-500">
                      ({chat.chatId})
                    </span>
                  </div>
                  {chat.linkedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlinkChat(chat.chatId)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-sm cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>{t.tgUnlink}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {status.authorizedChats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePushReport(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-md transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" />
                <span>{t.tgSendSummary}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePushReport(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-slate-50 dark:bg-[#0B0B0D] border border-violet-200 dark:border-violet-800/70 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.tgSendExcel}</span>
              </button>

              {sentNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.tgSentOk}</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Telegram Mini App & Glass Panel URL Config */}
      {status?.hasToken && (
        <form
          onSubmit={handleSaveMiniAppUrl}
          className="p-3.5 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md space-y-2.5"
        >
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.tgMiniAppTitle}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
              {t.tgMiniAppDesc}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              dir="ltr"
              type="url"
              placeholder={t.tgMiniAppPlaceholder}
              value={miniAppUrlInput}
              onChange={(e) => setMiniAppUrlInput(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs font-mono-num bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
            />
            <button
              type="submit"
              disabled={busy || !miniAppUrlInput.trim()}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.tgMiniAppSaveBtn}
            </button>
          </div>
          {status.miniAppPublicStatus === 'ok' ? (
            <div className="px-2.5 py-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-md text-[11px] text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {t.tgMiniAppOkNote}
            </div>
          ) : status.miniAppPublicStatus && status.miniAppPublicStatus !== 'missing' ? (
            <div className="px-2.5 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-md text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
              {t.tgMiniAppAuthProxyNote}
            </div>
          ) : null}
          {miniAppSavedNotice && (
            <div className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.tgMiniAppSaved}</span>
            </div>
          )}
        </form>
      )}

      {errorMsg && (
        <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Quick Usage Guide */}
      <div className="pt-3 border-t border-slate-200 dark:border-[#24242A] space-y-1.5 text-xs">
        <div className="font-semibold text-slate-800 dark:text-zinc-200">
          {t.tgQuickCommandsTitle}
        </div>
        <p className="text-slate-500 dark:text-zinc-400 leading-relaxed">
          {t.tgQuickCommandsDesc}
        </p>
        <div
          dir="ltr"
          className="px-3 py-2 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-sm font-mono-num text-[11px] text-slate-700 dark:text-zinc-300 space-y-1 select-all"
        >
          <div>/panel · /card · /list · /stats · /section · /excel</div>
          <div>/calc 1000 1 10 1 2</div>
          <div>/add BTC/USDT Long 92400 500 10x sl=91600 tp=94800</div>
        </div>
      </div>
    </section>
  );
}
