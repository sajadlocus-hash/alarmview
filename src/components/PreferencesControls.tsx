import { Bell, Maximize2, Minimize2, Moon, Sun } from 'lucide-react';
import { memo } from 'react';
import type { AppLanguage, AppTheme } from '../../shared/types';
import { getTranslations } from '../lib/i18n';

interface PreferencesControlsProps {
  lang: AppLanguage;
  theme: AppTheme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
  notificationsActive?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

function PreferencesControls({
  lang,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  notificationsActive = false,
  isFullscreen = false,
  onToggleFullscreen,
}: PreferencesControlsProps) {
  const t = getTranslations(lang);
  const fullscreenLabel = isFullscreen
    ? lang === 'fa'
      ? 'خروج از تمام‌صفحه'
      : 'Exit fullscreen'
    : lang === 'fa'
      ? 'تمام‌صفحه'
      : 'Fullscreen';

  return (
    <div dir="ltr" className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      {/* Circular Fullscreen Toggle Button (Telegram Mini App & Mobile/Desktop) */}
      {onToggleFullscreen && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={fullscreenLabel}
          title={fullscreenLabel}
          className={`w-8 h-8 inline-flex items-center justify-center rounded-full border transition-all duration-150 active:scale-[0.96] cursor-pointer ${
            isFullscreen
              ? 'border-indigo-500/60 bg-indigo-500 text-white shadow-[0_0_12px_rgba(99,102,241,0.35)]'
              : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/95 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5]'
          }`}
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4 stroke-[1.9]" />
          ) : (
            <Maximize2 className="w-4 h-4 stroke-[1.9]" />
          )}
        </button>
      )}

      {/* EN | فا Segmented Language Pill */}
      <div
        role="group"
        aria-label={t.prefs.languageLabel}
        className="inline-flex items-center p-0.5 h-8 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/95 dark:bg-[#17171B]"
      >
        <button
          type="button"
          onClick={() => {
            if (lang !== 'en') onToggleLanguage();
          }}
          aria-pressed={lang === 'en'}
          title="English"
          className={`h-7 px-3 rounded-full text-[11px] font-display font-semibold tracking-tight transition-all duration-150 cursor-pointer ${
            lang === 'en'
              ? 'bg-slate-900 text-white dark:bg-[#F4F4F5] dark:text-[#09090B] shadow-sm'
              : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
          }`}
        >
          EN
        </button>

        <button
          type="button"
          onClick={() => {
            if (lang !== 'fa') onToggleLanguage();
          }}
          aria-pressed={lang === 'fa'}
          title="فارسی"
          className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-all duration-150 cursor-pointer ${
            lang === 'fa'
              ? 'bg-slate-900 text-white dark:bg-[#F4F4F5] dark:text-[#09090B] shadow-sm'
              : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
          }`}
        >
          فا
        </button>
      </div>

      {/* Circular Theme Toggle Button */}
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={
          theme === 'dark' ? t.prefs.switchToLight : t.prefs.switchToDark
        }
        title={theme === 'dark' ? t.prefs.switchToLight : t.prefs.switchToDark}
        className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/95 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5] transition-all duration-150 active:scale-[0.96] cursor-pointer"
      >
        {theme === 'dark' ? (
          <Sun className="w-4 h-4 stroke-[1.9]" />
        ) : (
          <Moon className="w-4 h-4 stroke-[1.9]" />
        )}
      </button>

      {/* Circular Notifications Bell Button */}
      <button
        type="button"
        onClick={onOpenNotifications}
        aria-pressed={notificationsActive}
        aria-label={lang === 'fa' ? 'نوتیفیکیشن‌ها' : 'Notifications'}
        title={lang === 'fa' ? 'مشاهده نوتیفیکیشن‌ها' : 'View notifications'}
        className={`relative w-8 h-8 inline-flex items-center justify-center rounded-full border transition-all duration-150 active:scale-[0.96] cursor-pointer ${
          notificationsActive
            ? 'border-indigo-500/60 bg-indigo-500 text-white shadow-[0_0_12px_rgba(99,102,241,0.35)]'
            : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/95 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5]'
        }`}
      >
        <Bell className="w-4 h-4 stroke-[1.9]" />
        {unreadNotificationsCount > 0 && !notificationsActive && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-indigo-500 text-white text-[9px] font-display font-bold tabular-nums leading-none flex items-center justify-center ring-2 ring-white dark:ring-[#000000]">
            {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
          </span>
        )}
      </button>
    </div>
  );
}

export default memo(PreferencesControls);
