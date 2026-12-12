import type { ReactNode } from 'react';

export type TicketTone = 'violet' | 'emerald' | 'rose' | 'amber' | 'sky';

const TONE_STYLES: Record<
  TicketTone,
  {
    bar: string;
    stubText: string;
    selectedBorder: string;
    ledFilled: string;
    ledEmpty: string;
    heroPrimary: string;
  }
> = {
  violet: {
    bar: 'bg-violet-500 dark:bg-[#C4B5FD]',
    stubText: 'text-violet-700 dark:text-[#A9A3BE]',
    selectedBorder: 'border-violet-400/70 dark:border-[#8B5CF6]/70',
    ledFilled:
      'bg-gradient-to-b from-violet-400 to-violet-600 dark:from-[#D4C5FF] dark:to-[#8B5CF6]',
    ledEmpty: 'border-slate-300/90 dark:border-[#4A4463]',
    heroPrimary: 'text-violet-600 dark:text-[#C4B5FD]',
  },
  emerald: {
    bar: 'bg-emerald-500 dark:bg-[#6EE7B7]',
    stubText: 'text-emerald-700 dark:text-[#6EE7B7]',
    selectedBorder: 'border-emerald-500/65 dark:border-emerald-400/60',
    ledFilled:
      'bg-gradient-to-b from-emerald-400 to-emerald-600 dark:from-[#A7F3D0] dark:to-[#10B981]',
    ledEmpty: 'border-slate-300/90 dark:border-[#394A46]',
    heroPrimary: 'text-emerald-600 dark:text-[#6EE7B7]',
  },
  rose: {
    bar: 'bg-rose-500 dark:bg-[#FDA4AF]',
    stubText: 'text-rose-700 dark:text-[#FDA4AF]',
    selectedBorder: 'border-rose-500/60 dark:border-rose-400/60',
    ledFilled:
      'bg-gradient-to-b from-rose-400 to-rose-600 dark:from-[#FECDD3] dark:to-[#F43F5E]',
    ledEmpty: 'border-slate-300/90 dark:border-[#4F3B46]',
    heroPrimary: 'text-rose-600 dark:text-[#FDA4AF]',
  },
  amber: {
    bar: 'bg-amber-500 dark:bg-[#FCD34D]',
    stubText: 'text-amber-700 dark:text-[#FCD34D]',
    selectedBorder: 'border-amber-500/60 dark:border-amber-400/60',
    ledFilled:
      'bg-gradient-to-b from-amber-400 to-amber-500 dark:from-[#FDE68A] dark:to-[#F59E0B]',
    ledEmpty: 'border-slate-300/90 dark:border-[#4F4737]',
    heroPrimary: 'text-amber-600 dark:text-[#FCD34D]',
  },
  sky: {
    bar: 'bg-sky-500 dark:bg-[#7DD3FC]',
    stubText: 'text-sky-700 dark:text-[#7DD3FC]',
    selectedBorder: 'border-sky-500/60 dark:border-sky-400/60',
    ledFilled:
      'bg-gradient-to-b from-sky-400 to-sky-600 dark:from-[#BAE6FD] dark:to-[#0EA5E9]',
    ledEmpty: 'border-slate-300/90 dark:border-[#374857]',
    heroPrimary: 'text-sky-600 dark:text-[#7DD3FC]',
  },
};

export function getTicketToneClasses(tone: TicketTone) {
  return TONE_STYLES[tone];
}

interface SegmentedLedBarProps {
  percent: number;
  segments?: number;
  tone?: TicketTone;
}

export function SegmentedLedBar({
  percent,
  segments = 20,
  tone = 'violet',
}: SegmentedLedBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const filledCount = Math.round((clamped / 100) * segments);
  const style = TONE_STYLES[tone];

  return (
    <div
      className="flex items-center gap-[3px] sm:gap-1 w-full"
      dir="ltr"
      aria-hidden="true"
    >
      {Array.from({ length: segments }).map((_, i) => {
        const filled = i < filledCount;
        return (
          <span
            key={i}
            className={`h-2.5 flex-1 rounded-[3px] transition-opacity duration-200 ${
              filled
                ? style.ledFilled
                : `border ${style.ledEmpty} bg-transparent`
            }`}
          />
        );
      })}
    </div>
  );
}

interface TicketCardProps {
  tone?: TicketTone;
  stubLabel: string;
  stubSubLabel?: string;
  stubExtra?: ReactNode;
  selected?: boolean;
  muted?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Minimalist perforated ticket card inspired by obsidian boarding-pass geometry:
 * distinct stub panel + vertical dashed perforation with top/bottom circular notches + clean main body.
 */
export function TicketCard({
  tone = 'violet',
  stubLabel,
  stubSubLabel,
  stubExtra,
  selected = false,
  muted = false,
  onClick,
  children,
  className = '',
}: TicketCardProps) {
  const style = TONE_STYLES[tone];
  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-violet-400/55 dark:hover:border-[#564D78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60'
    : '';
  const borderClass = selected
    ? style.selectedBorder
    : 'border-slate-200/95 dark:border-[#322E46]';

  const content = (
    <>
      {/* Ticket Stub Side */}
      <div className="relative w-[84px] sm:w-[100px] shrink-0 bg-[#F2F1FA] dark:bg-[#232032] px-2.5 py-4 flex flex-col items-center justify-center gap-2.5 text-center border-e border-dashed border-slate-300/90 dark:border-[#433D5E]">
        {/* Top Semi-Circular Perforation Cutout */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[9px] -end-[9px] w-[17px] h-[17px] rounded-full bg-[#F8FAFC] dark:bg-[#000000] border border-slate-200/95 dark:border-[#322E46] z-10"
        />
        {/* Bottom Semi-Circular Perforation Cutout */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[9px] -end-[9px] w-[17px] h-[17px] rounded-full bg-[#F8FAFC] dark:bg-[#000000] border border-slate-200/95 dark:border-[#322E46] z-10"
        />

        <span className={`block h-[4px] w-8 rounded-[2px] ${style.bar}`} />
        <span className={`text-[11px] font-semibold tracking-wide leading-tight ${style.stubText}`}>
          {stubLabel}
        </span>
        {stubSubLabel && (
          <span className="font-mono-num text-[10px] text-slate-500 dark:text-[#847E9C] tabular-nums">
            {stubSubLabel}
          </span>
        )}
        {stubExtra}
      </div>

      {/* Main Ticket Body */}
      <div className="flex-1 min-w-0 bg-white dark:bg-[#121118] px-4 py-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-3">
        {children}
      </div>
    </>
  );

  const wrapperClass = `relative flex items-stretch overflow-hidden rounded-2xl border transition-colors duration-200 ${borderClass} ${
    muted ? 'opacity-75' : ''
  } ${interactiveClasses} ${className}`;

  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        className={wrapperClass}
      >
        {content}
      </div>
    );
  }

  return <article className={wrapperClass}>{content}</article>;
}
