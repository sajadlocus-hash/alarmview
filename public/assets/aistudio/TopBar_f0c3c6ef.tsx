import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { SheetTab } from '../types/trade';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';

interface TopBarProps {
  onSelectSheet: (sheet: SheetTab) => void;
  onExportXlsx: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  lang: AppLang;
}

export function TopBar({
  onSelectSheet,
  onExportXlsx,
  isFullscreen,
  onToggleFullscreen,
  lang,
}: TopBarProps) {
  const t = CRYPTO_LABELS[lang];
  const fsLabel = isFullscreen ? t.fullscreenExit : t.fullscreenEnter;

  return (
    <header
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="bg-slate-50 dark:bg-[#0B0B0D] px-3 md:px-6 pt-2 pb-1.5 shrink-0"
    >
      <div className="w-full rounded-full px-2.5 md:px-3.5 py-1.5 flex items-center justify-between gap-3 bg-white/95 dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] shadow-[0_6px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        <a
          href="#top"
          dir="ltr"
          onClick={(e) => {
            e.preventDefault();
            onSelectSheet('crypto');
          }}
          className="inline-flex items-center px-3 py-1 rounded-full text-sm md:text-base font-bold tracking-tight text-slate-900 dark:text-[#F4F4F5] hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <span>{t.brand}</span>
        </a>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={fsLabel}
            aria-label={fsLabel}
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-[#A1A1AA] bg-slate-100/90 dark:bg-[#222227] hover:text-slate-900 dark:hover:text-[#F4F4F5] hover:bg-slate-200/80 dark:hover:bg-[#2B2B31] border border-slate-200/70 dark:border-white/[0.06] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{fsLabel}</span>
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 md:px-4 py-1.5 text-xs font-semibold text-[#EBD090] dark:text-[#E6C884] bg-slate-900 dark:bg-[#2B2B30] hover:bg-slate-800 dark:hover:bg-[#34343B] border border-slate-800 dark:border-[#E6C884]/20 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.exportExcel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
