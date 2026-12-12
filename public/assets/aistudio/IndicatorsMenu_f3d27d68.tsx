import React, { useEffect, useRef, useState } from 'react';
import { Activity, Check, ChevronDown, RotateCcw, Settings2 } from 'lucide-react';
import type { Lang } from '../i18n/translations';
import {
  clampPeriod,
  DEFAULT_ACTIVE_INDICATORS,
  DEFAULT_INDICATOR_SETTINGS,
  INDICATOR_CATALOG,
  type IndicatorId,
  type IndicatorSettings,
} from '../utils/indicators';

interface IndicatorsMenuProps {
  lang: Lang;
  active: Record<IndicatorId, boolean>;
  onChange: (next: Record<IndicatorId, boolean>) => void;
  settings: IndicatorSettings;
  onChangeSettings: (next: IndicatorSettings) => void;
}

export const IndicatorsMenu: React.FC<IndicatorsMenuProps> = ({
  lang,
  active,
  onChange,
  settings,
  onChangeSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<IndicatorId | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const activeCount = Object.values(active).filter(Boolean).length;
  const overlays = INDICATOR_CATALOG.filter((i) => i.category === 'overlay');
  const oscillators = INDICATOR_CATALOG.filter((i) => i.category === 'oscillator');

  const toggleItem = (id: IndicatorId) => {
    onChange({ ...active, [id]: !active[id] });
  };

  const resetAll = () => {
    onChange({
      ...DEFAULT_ACTIVE_INDICATORS,
      ema20: false,
    });
    onChangeSettings(DEFAULT_INDICATOR_SETTINGS);
    setEditingId(null);
  };

  const formatLabel = (id: IndicatorId, fallback: string): string => {
    if (id === 'sma3') {
      return `3SMA (${settings.sma3Periods.join(', ')})`;
    }
    if (id === 'ema20') return `EMA (${settings.ema20Period})`;
    if (id === 'ema50') return `EMA (${settings.ema50Period})`;
    if (id === 'ema200') return `EMA (${settings.ema200Period})`;
    if (id === 'sma50') return `SMA (${settings.sma50Period})`;
    if (id === 'bb') return `Bollinger Bands (${settings.bbPeriod}, ${settings.bbMult})`;
    if (id === 'rsi') {
      return `RSI (${settings.rsiPeriod}${settings.rsiMaPeriod > 1 ? `, MA ${settings.rsiMaPeriod}` : ''})`;
    }
    if (id === 'macd') {
      return `MACD (${settings.macdFast}, ${settings.macdSlow}, ${settings.macdSignal})`;
    }
    return fallback;
  };

  const updateNum = (
    key: keyof IndicatorSettings,
    raw: string,
    min = 1,
    max = 500,
    allowFloat = false
  ) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const val = allowFloat
      ? Math.min(max, Math.max(min, parsed))
      : clampPeriod(parsed, min, max, Number(settings[key]));
    onChangeSettings({ ...settings, [key]: val });
  };

  const updateSma3At = (idx: 0 | 1 | 2, raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const next: [number, number, number] = [...settings.sma3Periods] as [number, number, number];
    next[idx] = clampPeriod(parsed, 1, 500, next[idx]);
    onChangeSettings({ ...settings, sma3Periods: next });
  };

  const renderInlineEditor = (id: IndicatorId) => {
    if (editingId !== id) return null;

    if (id === 'sma3') {
      const colors = ['#14b8a6', '#f59e0b', '#f43f5e'];
      return (
        <div
          dir="ltr"
          className="mx-1 mb-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 space-y-2 text-[11px]"
        >
          <div className="grid grid-cols-3 gap-1.5">
            {([0, 1, 2] as const).map((idx) => (
              <label key={idx} className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                  <span
                    className="w-2 h-2 rounded-sm"
                    style={{ backgroundColor: colors[idx] }}
                  />
                  SMA {idx + 1}
                </span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={settings.sma3Periods[idx]}
                  onChange={(e) => updateSma3At(idx, e.target.value)}
                  className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                [9, 21, 50],
                [20, 50, 200],
                [7, 25, 99],
              ] as Array<[number, number, number]>
            ).map((preset) => (
              <button
                key={preset.join('/')}
                type="button"
                onClick={() => onChangeSettings({ ...settings, sma3Periods: preset })}
                className="px-1.5 py-0.5 text-[10px] font-mono-num rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-500"
              >
                {preset.join(' / ')}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (id === 'rsi') {
      return (
        <div
          dir="ltr"
          className="mx-1 mb-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 grid grid-cols-2 gap-1.5 text-[11px]"
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Length</span>
            <input
              type="number"
              min={2}
              max={200}
              value={settings.rsiPeriod}
              onChange={(e) => updateNum('rsiPeriod', e.target.value, 2, 200)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">RSI MA (0=Off)</span>
            <input
              type="number"
              min={0}
              max={200}
              value={settings.rsiMaPeriod}
              onChange={(e) => updateNum('rsiMaPeriod', e.target.value, 0, 200)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-rose-500">Overbought</span>
            <input
              type="number"
              min={55}
              max={95}
              value={settings.rsiOverbought}
              onChange={(e) => updateNum('rsiOverbought', e.target.value, 55, 95)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-emerald-500">Oversold</span>
            <input
              type="number"
              min={5}
              max={45}
              value={settings.rsiOversold}
              onChange={(e) => updateNum('rsiOversold', e.target.value, 5, 45)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
        </div>
      );
    }

    if (id === 'ema20' || id === 'ema50' || id === 'ema200' || id === 'sma50') {
      const key: keyof IndicatorSettings =
        id === 'ema20'
          ? 'ema20Period'
          : id === 'ema50'
          ? 'ema50Period'
          : id === 'ema200'
          ? 'ema200Period'
          : 'sma50Period';
      return (
        <div
          dir="ltr"
          className="mx-1 mb-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 text-[11px]"
        >
          <span className="text-slate-500 dark:text-slate-400">Period</span>
          <input
            type="number"
            min={1}
            max={500}
            value={settings[key] as number}
            onChange={(e) => updateNum(key, e.target.value, 1, 500)}
            className="w-24 px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
          />
        </div>
      );
    }

    if (id === 'bb') {
      return (
        <div
          dir="ltr"
          className="mx-1 mb-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 grid grid-cols-2 gap-1.5 text-[11px]"
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Length</span>
            <input
              type="number"
              min={2}
              max={300}
              value={settings.bbPeriod}
              onChange={(e) => updateNum('bbPeriod', e.target.value, 2, 300)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">StdDev</span>
            <input
              type="number"
              min={0.5}
              max={6}
              step={0.1}
              value={settings.bbMult}
              onChange={(e) => updateNum('bbMult', e.target.value, 0.5, 6, true)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
        </div>
      );
    }

    if (id === 'macd') {
      return (
        <div
          dir="ltr"
          className="mx-1 mb-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 grid grid-cols-3 gap-1.5 text-[11px]"
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Fast</span>
            <input
              type="number"
              min={2}
              max={200}
              value={settings.macdFast}
              onChange={(e) => updateNum('macdFast', e.target.value, 2, 200)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Slow</span>
            <input
              type="number"
              min={3}
              max={300}
              value={settings.macdSlow}
              onChange={(e) => updateNum('macdSlow', e.target.value, 3, 300)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Signal</span>
            <input
              type="number"
              min={2}
              max={100}
              value={settings.macdSignal}
              onChange={(e) => updateNum('macdSignal', e.target.value, 2, 100)}
              className="w-full px-1.5 py-1 font-mono-num text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
            />
          </label>
        </div>
      );
    }

    return null;
  };

  const renderRow = (ind: (typeof INDICATOR_CATALOG)[number]) => {
    const checked = Boolean(active[ind.id]);
    const editable = ind.id !== 'vwap';
    const isEditing = editingId === ind.id;

    return (
      <div key={ind.id}>
        <div
          className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors ${
            checked
              ? 'bg-sky-50 dark:bg-sky-950/40 text-slate-900 dark:text-white font-semibold'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleItem(ind.id)}
            className="flex-1 flex items-center gap-2 text-start min-w-0"
          >
            <span
              className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                checked
                  ? 'bg-sky-600 border-sky-600 text-white'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              {checked && <Check className="w-3 h-3" />}
            </span>
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: ind.color }}
            />
            <span dir="ltr" className="text-[11px] truncate">
              {formatLabel(ind.id, ind.label)}
            </span>
          </button>

          {editable && (
            <button
              type="button"
              title={lang === 'fa' ? 'تنظیمات و ویرایش دوره' : 'Edit settings'}
              onClick={(e) => {
                e.stopPropagation();
                setEditingId((prev) => (prev === ind.id ? null : ind.id));
              }}
              className={`p-1 rounded ms-1 shrink-0 transition-colors ${
                isEditing
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-sky-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {renderInlineEditor(ind.id)}
      </div>
    );
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap ${
          open || activeCount > 0
            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800'
            : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
        }`}
      >
        <Activity className="w-3.5 h-3.5" />
        <span>{lang === 'fa' ? 'اندیکاتورها' : 'Indicators'}</span>
        {activeCount > 0 && (
          <span className="px-1.5 py-0.2 text-[10px] font-mono-num font-bold bg-sky-600 text-white rounded-sm">
            {activeCount}
          </span>
        )}
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>

      {open && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="absolute start-0 mt-1.5 w-80 max-h-[440px] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 p-2.5 space-y-2.5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
            <span className="text-[11px] font-bold text-slate-900 dark:text-white">
              {lang === 'fa' ? 'اندیکاتورها و تنظیمات (قابل ویرایش)' : 'Indicators & Settings'}
            </span>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-rose-500"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === 'fa' ? 'ریست' : 'Reset'}</span>
            </button>
          </div>

          <div className="space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
              {lang === 'fa' ? 'روی کندل‌ها (Overlays)' : 'Price Overlays'}
            </div>
            {overlays.map(renderRow)}
          </div>

          <div className="space-y-0.5 pt-1 border-t border-slate-200 dark:border-slate-800">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
              {lang === 'fa' ? 'اسیلاتورهای پایین چارت (Panes)' : 'Sub-Pane Oscillators'}
            </div>
            {oscillators.map(renderRow)}
          </div>
        </div>
      )}
    </div>
  );
};
