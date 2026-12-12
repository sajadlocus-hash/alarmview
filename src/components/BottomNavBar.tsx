import {
  Activity,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GitBranch,
  Home,
  Newspaper,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { AppLanguage } from '../../shared/types';

export type BottomNavTabId =
  | 'home'
  | 'workspace'
  | 'watchlist'
  | 'alarms'
  | 'portfolio'
  | 'sessions'
  | 'scenarios'
  | 'news'
  | 'tradeExcel'
  | 'checklist'
  | 'flow'
  | 'liveCoinWatch'
  | 'adminSettings'
  | 'help';

interface BottomNavItem {
  id: BottomNavTabId;
  label: string;
}

interface BottomNavBarProps {
  items: BottomNavItem[];
  activeTab?: BottomNavTabId;
  lang: AppLanguage;
  activeAlarmsCount?: number;
  onSelectTab: (tab: BottomNavTabId) => void;
}

const TAB_ICON_MAP: Record<BottomNavTabId, typeof CandlestickChart> = {
  home: Home,
  workspace: CandlestickChart,
  watchlist: Bookmark,
  alarms: Bell,
  portfolio: Wallet,
  sessions: Clock,
  scenarios: GitBranch,
  news: Newspaper,
  flow: Activity,
  liveCoinWatch: BarChart3,
  tradeExcel: FileSpreadsheet,
  checklist: ClipboardCheck,
  adminSettings: ShieldCheck,
  help: BookOpen,
};

const SHORT_LABELS: Record<BottomNavTabId, { fa: string; en: string }> = {
  home: { fa: 'هوم', en: 'Home' },
  workspace: { fa: 'چارت', en: 'Chart' },
  alarms: { fa: 'آلارم‌ها', en: 'Alerts' },
  watchlist: { fa: 'واچ‌لیست', en: 'Watchlist' },
  portfolio: { fa: 'سبد ارز', en: 'Portfolio' },
  sessions: { fa: 'سشن‌ها', en: 'Sessions' },
  scenarios: { fa: 'سناریو', en: 'Scenarios' },
  news: { fa: 'اخبار', en: 'News' },
  flow: { fa: 'Flow', en: 'Flow' },
  liveCoinWatch: { fa: 'بازار', en: 'Market' },
  tradeExcel: { fa: 'اکسل', en: 'Excel' },
  checklist: { fa: 'چک لیست', en: 'Checklist' },
  adminSettings: { fa: 'ادمین', en: 'Admin' },
  help: { fa: 'راهنما', en: 'Help' },
};

function BottomNavBar({
  items,
  activeTab,
  lang,
  activeAlarmsCount = 0,
  onSelectTab,
}: BottomNavBarProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const btnRefs = useRef<Partial<Record<BottomNavTabId, HTMLButtonElement | null>>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }

    const isRtl = lang === 'fa';
    if (!isRtl) {
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft < maxScroll - 4);
    } else {
      // Modern Chromium/Safari/Firefox RTL: scrollLeft is 0 at rightmost edge and negative toward left
      const absScroll = Math.abs(el.scrollLeft);
      setCanScrollRight(absScroll > 4);
      setCanScrollLeft(absScroll < maxScroll - 4);
    }
  }, [lang]);

  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateScrollArrows();
    });
  }, [updateScrollArrows]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    updateScrollArrows();
    const el = scrollRef.current;
    if (!el) return;

    const ro = new ResizeObserver(() => updateScrollArrows());
    ro.observe(el);
    window.addEventListener('resize', updateScrollArrows);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollArrows);
    };
  }, [items.length, lang, updateScrollArrows]);

  // Smoothly scroll the active tab into view when changed programmatically
  useEffect(() => {
    if (!activeTab) return;
    const btn = btnRefs.current[activeTab];
    if (btn) {
      btn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      const timer = window.setTimeout(updateScrollArrows, 280);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [activeTab, updateScrollArrows]);

  const scrollByDirection = (dir: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const delta = dir === 'right' ? 210 : -210;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <nav
      aria-label={lang === 'en' ? 'Primary navigation' : 'منوی اصلی'}
      className="fixed bottom-0 inset-x-0 z-40 transform-gpu bg-white/[0.98] dark:bg-[#0B0C10]/[0.98] border-t border-slate-200/85 dark:border-white/[0.08] pb-[max(env(safe-area-inset-bottom,0px),var(--av-safe-bottom,0px))] shadow-[0_-6px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-10px_28px_rgba(0,0,0,0.6)]"
    >
      <div className="relative max-w-6xl mx-auto flex items-center">
        {/* Left Edge Fade + Floating Circular Scroll Button */}
        {canScrollLeft && (
          <div className="pointer-events-none absolute left-0 inset-y-0 z-20 flex items-center pl-1.5 pr-5 bg-gradient-to-r from-white via-white/85 to-transparent dark:from-[#0B0C10] dark:via-[#0B0C10]/85 dark:to-transparent">
            <button
              type="button"
              onClick={() => scrollByDirection('left')}
              aria-label={lang === 'en' ? 'Scroll tabs left' : 'اسکرول به چپ'}
              className="pointer-events-auto w-7 h-7 rounded-full bg-slate-100/95 dark:bg-[#1E202B]/95 border border-slate-300/80 dark:border-white/[0.12] text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-[#282B38] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={2.2} />
            </button>
          </div>
        )}

        {/* Scrollable Icon + Label Tab Strip */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="mx-auto flex items-center justify-start sm:justify-center w-max min-w-full px-2 sm:px-4">
            {items.map((item) => {
              const Icon = TAB_ICON_MAP[item.id];
              const isActive = activeTab === item.id;
              const shortLabel =
                SHORT_LABELS[item.id]?.[lang] ?? item.label;

              return (
                <button
                  key={item.id}
                  ref={(node) => {
                    btnRefs.current[item.id] = node;
                  }}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group relative flex flex-col items-center justify-center gap-1 min-w-[70px] sm:min-w-[78px] h-[60px] px-2 transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 rounded-lg ${
                    isActive
                      ? 'text-[#5561FF] dark:text-[#636DFF]'
                      : 'text-slate-500 dark:text-[#989DA8] hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {/* Subtle Top Active Accent Line */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-0 inset-x-4 h-[2px] rounded-b-full transition-all duration-200 ${
                      isActive
                        ? 'bg-[#5561FF] dark:bg-[#636DFF] opacity-100 scale-x-100'
                        : 'bg-transparent opacity-0 scale-x-50'
                    }`}
                  />

                  <span className="relative flex items-center justify-center transition-transform duration-150 group-active:scale-90">
                    <Icon
                      className={`w-[22px] h-[22px] transition-all duration-150 ${
                        isActive
                          ? 'drop-shadow-[0_0_10px_rgba(99,109,255,0.45)]'
                          : ''
                      }`}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    {item.id === 'alarms' && activeAlarmsCount > 0 && (
                      <span className="absolute -top-1.5 -end-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#5561FF] text-white text-[9px] font-mono font-bold leading-none flex items-center justify-center shadow-sm">
                        {activeAlarmsCount > 99 ? '99+' : activeAlarmsCount}
                      </span>
                    )}
                  </span>

                  <span
                    className={`text-[11px] leading-none tracking-tight whitespace-nowrap transition-colors duration-150 ${
                      isActive ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Edge Fade + Floating Circular Scroll Button */}
        {canScrollRight && (
          <div className="pointer-events-none absolute right-0 inset-y-0 z-20 flex items-center pr-1.5 pl-5 bg-gradient-to-l from-white via-white/85 to-transparent dark:from-[#0B0C10] dark:via-[#0B0C10]/85 dark:to-transparent">
            <button
              type="button"
              onClick={() => scrollByDirection('right')}
              aria-label={lang === 'en' ? 'Scroll tabs right' : 'اسکرول به راست'}
              className="pointer-events-auto w-7 h-7 rounded-full bg-slate-100/95 dark:bg-[#1E202B]/95 border border-slate-300/80 dark:border-white/[0.12] text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-[#282B38] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

export default memo(BottomNavBar);
