import React from 'react';
import { FastForward, Pause, Play, Radio, RotateCcw, SkipForward, X } from 'lucide-react';
import type { Lang } from '../i18n/translations';

interface BarReplayBarProps {
  lang: Lang;
  replayArmed: boolean;
  replayIndex: number | null;
  totalBars: number;
  isPlaying: boolean;
  speed: 1 | 2 | 5;
  onArmToggle: () => void;
  onPlayPause: () => void;
  onStepForward: () => void;
  onCycleSpeed: () => void;
  onExitReplay: () => void;
}

export const BarReplayBar: React.FC<BarReplayBarProps> = ({
  lang,
  replayArmed,
  replayIndex,
  totalBars,
  isPlaying,
  speed,
  onArmToggle,
  onPlayPause,
  onStepForward,
  onCycleSpeed,
  onExitReplay,
}) => {
  const isReplaying = replayIndex !== null;

  if (!isReplaying) {
    return (
      <button
        type="button"
        disabled={totalBars < 5}
        onClick={onArmToggle}
        title={
          lang === 'fa'
            ? 'بازپخش کندل‌ها (بک‌تست رایگان)'
            : 'Bar Replay (Free Backtesting)'
        }
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap disabled:opacity-40 ${
          replayArmed
            ? 'bg-amber-600 text-white border-amber-600'
            : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-500'
        }`}
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>
          {replayArmed
            ? lang === 'fa'
              ? 'انتخاب کندل شروع...'
              : 'Pick Start Bar...'
            : lang === 'fa'
            ? 'بازپخش (Replay)'
            : 'Bar Replay'}
        </span>
      </button>
    );
  }

  return (
    <div
      dir="ltr"
      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-400/70 dark:border-amber-600/70 bg-amber-50 dark:bg-amber-950/40 text-xs"
    >
      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 px-1">
        REPLAY
      </span>
      <button
        type="button"
        onClick={onPlayPause}
        title={isPlaying ? 'Pause' : 'Play'}
        className="p-1 rounded bg-amber-600 hover:bg-amber-500 text-white"
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={onStepForward}
        disabled={replayIndex >= totalBars - 1}
        title="Next Bar (+1)"
        className="p-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500 disabled:opacity-40"
      >
        <SkipForward className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onCycleSpeed}
        title="Replay Speed"
        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono-num text-[11px] font-bold text-slate-700 dark:text-slate-200"
      >
        <FastForward className="w-3 h-3" />
        {speed}x
      </button>
      <span className="font-mono-num text-[11px] text-amber-800 dark:text-amber-200 px-1.5">
        {replayIndex + 1}/{totalBars}
      </span>
      <button
        type="button"
        onClick={onArmToggle}
        title={lang === 'fa' ? 'تغییر نقطه شروع بازپخش' : 'Jump to another candle'}
        className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500"
      >
        {lang === 'fa' ? 'نقطه جدید' : 'Jump'}
      </button>
      <button
        type="button"
        onClick={onExitReplay}
        title={lang === 'fa' ? 'بازگشت به بازار زنده' : 'Exit Replay to Live'}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
      >
        <Radio className="w-3 h-3" />
        <span>{lang === 'fa' ? 'زنده' : 'Live'}</span>
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
