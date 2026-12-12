import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bot, Check, Languages, Moon, Palette, Sun } from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';

interface AppearanceViewProps {
  lang: Lang;
  darkMode: boolean;
  onSelectLanguage: (nextLang: Lang) => void;
  onSelectDarkMode: (nextDark: boolean) => void;
  user?: User | null;
  telegramChatId?: string;
}

export const AppearanceView: React.FC<AppearanceViewProps> = ({
  lang,
  darkMode,
  onSelectLanguage,
  onSelectDarkMode,
  user,
  telegramChatId,
}) => {
  const t = TEXT[lang];
  const av = t.appearanceView;
  const tm = t.telegramModal;

  const [botLang, setBotLang] = useState<'en' | 'fa'>(lang);
  const [botBusy, setBotBusy] = useState(false);
  const [botStatusMsg, setBotStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const loadBotLang = async () => {
      try {
        const token = await user.getIdToken();
        const q = telegramChatId ? `?chatId=${encodeURIComponent(telegramChatId)}` : '';
        const res = await fetch(`/api/telegram/language${q}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { lang?: 'en' | 'fa' };
          if (data.lang === 'en' || data.lang === 'fa') setBotLang(data.lang);
        }
      } catch {
        // ignore transient errors
      }
    };
    void loadBotLang();
  }, [user, telegramChatId]);

  const handleBotLangSwitch = async (nextBotLang: 'en' | 'fa') => {
    if (!user || !telegramChatId?.trim()) {
      setBotStatusMsg(tm.botLangNeedChat);
      return;
    }
    setBotBusy(true);
    setBotStatusMsg(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/language', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ chatId: telegramChatId.trim(), lang: nextBotLang }),
      });
      if (res.ok) {
        setBotLang(nextBotLang);
        setBotStatusMsg(nextBotLang === 'en' ? tm.botLangSavedEn : tm.botLangSavedFa);
      }
    } catch {
      // ignore transient errors
    } finally {
      setBotBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Section Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{av.header}</h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{av.sub}</p>
      </div>

      {/* 2-Column Language & Display Theme Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Language Card */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
              <Languages className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{av.langTitle}</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400">{av.langDesc}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelectLanguage('en')}
              className={`p-4 rounded-md border text-start transition-colors flex flex-col justify-between gap-2 ${
                lang === 'en'
                  ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm">{av.enTitle}</span>
                {lang === 'en' && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{av.enSub}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectLanguage('fa')}
              className={`p-4 rounded-md border text-start transition-colors flex flex-col justify-between gap-2 ${
                lang === 'fa'
                  ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm">{av.faTitle}</span>
                {lang === 'fa' && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{av.faSub}</span>
            </button>
          </div>
        </section>

        {/* Display Theme Card */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
              {darkMode ? (
                <Moon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
              <span>{av.themeTitle}</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400">{av.themeDesc}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelectDarkMode(true)}
              className={`p-4 rounded-md border text-start transition-colors flex flex-col justify-between gap-2 ${
                darkMode
                  ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                  <Moon className="w-4 h-4 text-sky-500" />
                  <span>{av.darkTitle}</span>
                </span>
                {darkMode && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{av.darkSub}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectDarkMode(false)}
              className={`p-4 rounded-md border text-start transition-colors flex flex-col justify-between gap-2 ${
                !darkMode
                  ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                  <Sun className="w-4 h-4 text-amber-500" />
                  <span>{av.lightTitle}</span>
                </span>
                {!darkMode && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{av.lightSub}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Telegram Bot & Commands Menu Language Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
              <Bot className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{tm.botLangTitle}</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400">{tm.botLangDesc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!user || !telegramChatId || botBusy}
              onClick={() => void handleBotLangSwitch('en')}
              className={`px-3.5 py-2 rounded-md border text-xs font-semibold transition-colors disabled:opacity-50 ${
                botLang === 'en'
                  ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tm.botLangEn}
            </button>
            <button
              type="button"
              disabled={!user || !telegramChatId || botBusy}
              onClick={() => void handleBotLangSwitch('fa')}
              className={`px-3.5 py-2 rounded-md border text-xs font-semibold transition-colors disabled:opacity-50 ${
                botLang === 'fa'
                  ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tm.botLangFa}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>{tm.botLangNote}</span>
          {!telegramChatId && <span className="text-amber-600 dark:text-amber-400">{tm.botLangNeedChat}</span>}
        </div>

        {botStatusMsg && (
          <div className="p-2.5 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px]">
            {botStatusMsg}
          </div>
        )}
      </section>
    </div>
  );
};

