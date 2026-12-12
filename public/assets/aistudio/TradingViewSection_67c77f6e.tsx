import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { CandlestickChart, Layers, Maximize2, Minimize2, RotateCcw, Search } from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';
import { clampPeriod } from '../utils/indicators';
import {
  type ChartPositionRecord,
  InteractivePositionChart,
} from './InteractivePositionChart';

type ChartMode = 'interactive' | 'tradingview';

interface WidgetStudiesState {
  sma3Enabled: boolean;
  sma3Periods: [number, number, number];
  rsiEnabled: boolean;
  rsiPeriod: number;
  macdEnabled: boolean;
}

const DEFAULT_WIDGET_STUDIES: WidgetStudiesState = {
  sma3Enabled: true,
  sma3Periods: [9, 21, 50],
  rsiEnabled: true,
  rsiPeriod: 14,
  macdEnabled: false,
};

const TV_WIDGET_STUDIES_KEY = 'tv_embed_widget_studies_v1';

interface TradingViewSectionProps {
  darkMode: boolean;
  lang: Lang;
  user: User | null;
  telegramChatId: string;
  requestedSymbol?: { symbol: string; nonce: number } | null;
  onLogPositionToExcel?: (pos: ChartPositionRecord, livePrice: number | null) => void;
  onSignIn?: () => Promise<void>;
  onSaveTelegramChatId?: (chatId: string) => Promise<void>;
}

const PRESET_SYMBOLS = [
  { label: 'BTCUSDT', value: 'BINANCE:BTCUSDT' },
  { label: 'ETHUSDT', value: 'BINANCE:ETHUSDT' },
  { label: 'SOLUSDT', value: 'BINANCE:SOLUSDT' },
  { label: 'BNBUSDT', value: 'BINANCE:BNBUSDT' },
  { label: 'XRPUSDT', value: 'BINANCE:XRPUSDT' },
  { label: 'TONUSDT', value: 'OKX:TONUSDT' },
  { label: 'BTC.D', value: 'CRYPTOCAP:BTC.D' },
  { label: 'USDT.D', value: 'CRYPTOCAP:USDT.D' },
];

const INTERVALS = [
  { label: '1m', value: '1' },
  { label: '3m', value: '3' },
  { label: '5m', value: '5' },
  { label: '15m', value: '15' },
  { label: '30m', value: '30' },
  { label: '1H', value: '60' },
  { label: '2H', value: '120' },
  { label: '4H', value: '240' },
  { label: '6H', value: '360' },
  { label: '12H', value: '720' },
  { label: '1D', value: 'D' },
  { label: '1W', value: 'W' },
  { label: '1M', value: 'M' },
];

function computeChartHeight(fullscreen: boolean, interactiveMode: boolean): number {
  if (typeof window === 'undefined') return 640;
  if (fullscreen) {
    return interactiveMode
      ? Math.max(480, window.innerHeight - 190)
      : Math.max(540, window.innerHeight - 130);
  }
  return interactiveMode
    ? Math.max(540, window.innerHeight - 250)
    : Math.max(680, window.innerHeight - 190);
}

export const TradingViewSection: React.FC<TradingViewSectionProps> = ({
  darkMode,
  lang,
  user,
  telegramChatId,
  requestedSymbol,
  onLogPositionToExcel,
  onSignIn,
  onSaveTelegramChatId,
}) => {
  const t = TEXT[lang].tradingviewView;
  const [chartMode, setChartMode] = useState<ChartMode>('interactive');
  const [symbol, setSymbol] = useState<string>('BINANCE:BTCUSDT');
  const [customInput, setCustomInput] = useState<string>('BINANCE:BTCUSDT');
  const [interval, setInterval] = useState<string>('60');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [chartHeight, setChartHeight] = useState<number>(() => computeChartHeight(false, true));

  const [widgetStudies, setWidgetStudies] = useState<WidgetStudiesState>(() => {
    try {
      const raw = localStorage.getItem(TV_WIDGET_STUDIES_KEY);
      if (raw) {
        return { ...DEFAULT_WIDGET_STUDIES, ...(JSON.parse(raw) as Partial<WidgetStudiesState>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_WIDGET_STUDIES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(TV_WIDGET_STUDIES_KEY, JSON.stringify(widgetStudies));
    } catch {
      // ignore
    }
  }, [widgetStudies]);

  const [debouncedStudies, setDebouncedStudies] = useState<WidgetStudiesState>(widgetStudies);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedStudies(widgetStudies), 250);
    return () => window.clearTimeout(timer);
  }, [widgetStudies]);

  const builtStudiesArray = useMemo(() => {
    const list: Array<{ id: string; inputs?: Record<string, number> } | string> = [];
    if (debouncedStudies.sma3Enabled) {
      for (const len of debouncedStudies.sma3Periods) {
        list.push({
          id: 'MASimple@tv-basicstudies',
          inputs: { length: clampPeriod(len, 1, 500, 20) },
        });
      }
    }
    if (debouncedStudies.rsiEnabled) {
      list.push({
        id: 'RSI@tv-basicstudies',
        inputs: { length: clampPeriod(debouncedStudies.rsiPeriod, 2, 200, 14) },
      });
    }
    if (debouncedStudies.macdEnabled) {
      list.push('STD;MACD');
    }
    return list;
  }, [debouncedStudies]);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!requestedSymbol?.symbol) return;
    const raw = requestedSymbol.symbol.trim().toUpperCase();
    if (!raw) return;
    const normalized = raw.includes(':') ? raw : `BINANCE:${raw}`;
    setSymbol(normalized);
    setCustomInput(normalized);
  }, [requestedSymbol]);

  // Measure available height reliably so charts fill viewport cleanly
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const interactive = chartMode === 'interactive';
    const updateSize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setChartHeight(computeChartHeight(isFullscreen, interactive));
      }, 150);
    };
    setChartHeight(computeChartHeight(isFullscreen, interactive));
    window.addEventListener('resize', updateSize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateSize);
    };
  }, [isFullscreen, chartMode]);

  // Mount TradingView Advanced Chart Widget only when tradingview mode is selected
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (chartMode !== 'tradingview') {
      container.innerHTML = '';
      return;
    }

    let disposed = false;
    container.innerHTML = '';
    container.style.height = `${chartHeight}px`;

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = `${chartHeight}px`;
    widgetDiv.style.width = '100%';
    container.appendChild(widgetDiv);

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      if (disposed || !containerRef.current) return;
      widgetDiv.innerHTML = '';
    };
    script.text = JSON.stringify({
      autosize: false,
      width: '100%',
      height: chartHeight,
      symbol,
      interval,
      timezone: 'Etc/UTC',
      theme: darkMode ? 'dark' : 'light',
      backgroundColor: darkMode ? '#000000' : '#ffffff',
      gridColor: darkMode ? 'rgba(0, 0, 0, 0)' : 'rgba(15, 23, 42, 0.06)',
      overrides: darkMode
        ? {
            'paneProperties.background': '#000000',
            'paneProperties.backgroundType': 'solid',
            'paneProperties.vertGridProperties.color': 'rgba(0, 0, 0, 0)',
            'paneProperties.horzGridProperties.color': 'rgba(0, 0, 0, 0)',
          }
        : undefined,
      style: '1',
      locale: lang === 'fa' ? 'fa_IR' : 'en',
      allow_symbol_change: true,
      save_image: true,
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      withdateranges: true,
      details: false,
      calendar: false,
      studies: builtStudiesArray,
      support_host: 'https://www.tradingview.com',
    });

    container.appendChild(script);

    return () => {
      disposed = true;
      container.innerHTML = '';
    };
  }, [chartMode, symbol, interval, darkMode, lang, chartHeight, builtStudiesArray]);

  const handleApplySymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInput.trim().toUpperCase();
    if (!trimmed) return;
    const normalized = trimmed.includes(':') ? trimmed : `BINANCE:${trimmed}`;
    setSymbol(normalized);
    setCustomInput(normalized);
  };

  const handleSelectSymbol = (nextSymbol: string) => {
    setSymbol(nextSymbol);
    setCustomInput(nextSymbol);
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex flex-col p-2 gap-2 overflow-y-auto'
          : 'flex flex-col gap-2'
      }
    >
      {/* Row 1: Mode Switcher, Symbol Presets, Search, Timeframes & Fullscreen */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-0.5">
            <button
              type="button"
              onClick={() => setChartMode('interactive')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                chartMode === 'interactive'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t.modeInteractive}</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('tradingview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                chartMode === 'tradingview'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5" />
              <span>{t.modeTradingView}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {PRESET_SYMBOLS.map((item) => (
              <button
                key={item.value}
                type="button"
                dir="ltr"
                onClick={() => handleSelectSymbol(item.value)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded border transition-colors ${
                  symbol === item.value
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleApplySymbol} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder={t.symbolPlaceholder}
                className="ps-7 pe-2.5 py-1 w-36 sm:w-44 text-xs font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded transition-colors whitespace-nowrap"
            >
              {t.loadBtn}
            </button>
          </form>

          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-0.5">
            {INTERVALS.map((tf) => (
              <button
                key={tf.value}
                type="button"
                dir="ltr"
                onClick={() => setInterval(tf.value)}
                className={`px-2 py-0.5 text-[11px] font-mono-num rounded transition-colors ${
                  interval === tf.value
                    ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Mode Content */}
      {chartMode === 'interactive' ? (
        <InteractivePositionChart
          symbol={symbol}
          interval={interval}
          darkMode={darkMode}
          lang={lang}
          user={user}
          telegramChatId={telegramChatId}
          chartHeight={chartHeight}
          onSelectSymbol={handleSelectSymbol}
          onLogPositionToExcel={onLogPositionToExcel}
          onSignIn={onSignIn}
          onSaveTelegramChatId={onSaveTelegramChatId}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {/* TradingView Widget Preloaded & Editable 3SMA + RSI Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setWidgetStudies((prev) => ({ ...prev, sma3Enabled: !prev.sma3Enabled }))
                }
                className={`px-2.5 py-1 font-semibold rounded border transition-colors ${
                  widgetStudies.sma3Enabled
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                3SMA
              </button>

              {widgetStudies.sma3Enabled && (
                <div dir="ltr" className="flex items-center gap-1">
                  {([0, 1, 2] as const).map((idx) => (
                    <input
                      key={idx}
                      type="number"
                      min={1}
                      max={500}
                      value={widgetStudies.sma3Periods[idx]}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setWidgetStudies((prev) => {
                          const next: [number, number, number] = [...prev.sma3Periods] as [
                            number,
                            number,
                            number,
                          ];
                          next[idx] = clampPeriod(n, 1, 500, next[idx]);
                          return { ...prev, sma3Periods: next };
                        });
                      }}
                      className="w-14 px-1.5 py-1 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                      title={`SMA ${idx + 1}`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setWidgetStudies((prev) => ({ ...prev, sma3Periods: [9, 21, 50] }))
                    }
                    className="px-1.5 py-1 text-[10px] font-mono-num rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-500"
                  >
                    9/21/50
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setWidgetStudies((prev) => ({ ...prev, sma3Periods: [20, 50, 200] }))
                    }
                    className="px-1.5 py-1 text-[10px] font-mono-num rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-500"
                  >
                    20/50/200
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 border-s border-slate-200 dark:border-slate-800 ps-2">
                <button
                  type="button"
                  onClick={() =>
                    setWidgetStudies((prev) => ({ ...prev, rsiEnabled: !prev.rsiEnabled }))
                  }
                  className={`px-2.5 py-1 font-semibold rounded border transition-colors ${
                    widgetStudies.rsiEnabled
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  RSI
                </button>
                {widgetStudies.rsiEnabled && (
                  <input
                    type="number"
                    dir="ltr"
                    min={2}
                    max={200}
                    value={widgetStudies.rsiPeriod}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!Number.isFinite(n)) return;
                      setWidgetStudies((prev) => ({
                        ...prev,
                        rsiPeriod: clampPeriod(n, 2, 200, prev.rsiPeriod),
                      }));
                    }}
                    className="w-14 px-1.5 py-1 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    title="RSI Length"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setWidgetStudies((prev) => ({ ...prev, macdEnabled: !prev.macdEnabled }))
                }
                className={`px-2.5 py-1 font-semibold rounded border transition-colors ${
                  widgetStudies.macdEnabled
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                MACD
              </button>

              <button
                type="button"
                onClick={() => setWidgetStudies(DEFAULT_WIDGET_STUDIES)}
                title={lang === 'fa' ? 'بازگشت به پیش‌فرض' : 'Reset'}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-rose-500"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.modeWidgetNotice}
            </span>
          </div>

          <div className="bg-white dark:bg-black border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div ref={containerRef} className="tradingview-widget-container w-full" />
          </div>
        </div>
      )}
    </div>
  );
};
