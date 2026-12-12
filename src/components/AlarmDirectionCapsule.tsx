import { ArrowDown, ArrowUp } from 'lucide-react';
import type { AppLanguage } from '../../shared/types';

export type AlarmDirectionFilter = 'all' | 'above' | 'below';

interface AlarmDirectionCapsuleProps {
  value: AlarmDirectionFilter | null;
  onChange: (next: AlarmDirectionFilter) => void;
  lang?: AppLanguage;
  aboveCount?: number;
  belowCount?: number;
  size?: 'sm' | 'md';
}

export default function AlarmDirectionCapsule({
  value,
  onChange,
  lang = 'en',
  aboveCount,
  belowCount,
  size = 'md',
}: AlarmDirectionCapsuleProps) {
  const isFa = lang === 'fa';
  const btnPad = size === 'sm' ? 'h-6 px-2.5 text-[11px]' : 'h-7 px-3 text-xs';
  const arrowPad = size === 'sm' ? 'h-6 px-2' : 'h-7 px-2.5';

  return (
    <div
      dir="ltr"
      role="group"
      aria-label={isFa ? 'فیلتر جهت آلارم' : 'Filter alarms by direction'}
      className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/95 dark:bg-[#171923] border border-slate-200/90 dark:border-white/[0.08] shrink-0"
    >
      <button
        type="button"
        onClick={() => onChange('all')}
        className={`${btnPad} inline-flex items-center justify-center rounded-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          value === 'all'
            ? 'bg-slate-800 dark:bg-[#3A4154] text-white shadow-sm'
            : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white'
        }`}
      >
        {isFa ? 'همه' : 'All'}
      </button>

      <span
        aria-hidden="true"
        className="w-px h-3.5 bg-slate-200/90 dark:bg-white/[0.1] mx-0.5"
      />

      <button
        type="button"
        onClick={() => onChange(value === 'above' ? 'all' : 'above')}
        aria-label={isFa ? 'فقط آلارم‌های بالا' : 'Above target alerts'}
        title={isFa ? 'بالا' : 'Above'}
        className={`${arrowPad} inline-flex items-center justify-center gap-1 rounded-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          value === 'above'
            ? 'bg-emerald-600/90 dark:bg-emerald-500/20 text-white dark:text-emerald-300 ring-1 ring-emerald-500/40'
            : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
        }`}
      >
        <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
        {typeof aboveCount === 'number' && (
          <span className="font-mono-num text-[10px] opacity-85">{aboveCount}</span>
        )}
      </button>

      <span
        aria-hidden="true"
        className="w-px h-3.5 bg-slate-200/90 dark:bg-white/[0.1] mx-0.5"
      />

      <button
        type="button"
        onClick={() => onChange(value === 'below' ? 'all' : 'below')}
        aria-label={isFa ? 'فقط آلارم‌های پایین' : 'Below target alerts'}
        title={isFa ? 'پایین' : 'Below'}
        className={`${arrowPad} inline-flex items-center justify-center gap-1 rounded-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          value === 'below'
            ? 'bg-rose-600/90 dark:bg-rose-500/20 text-white dark:text-rose-300 ring-1 ring-rose-500/40'
            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
        }`}
      >
        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
        {typeof belowCount === 'number' && (
          <span className="font-mono-num text-[10px] opacity-85">{belowCount}</span>
        )}
      </button>
    </div>
  );
}
