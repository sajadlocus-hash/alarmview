import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import {
  Check,
  Clock,
  Eraser,
  FileSpreadsheet,
  Magnet,
  Minus,
  Ruler,
  Send,
  ShieldAlert,
  Slash,
  SlidersHorizontal,
  Square,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';
import {
  DEFAULT_ACTIVE_INDICATORS,
  DEFAULT_INDICATOR_SETTINGS,
  snapPriceToNearestCandle,
  type IndicatorId,
  type IndicatorSettings,
  type OhlcvCandle,
} from '../utils/indicators';
import {
  clearManagedIndicators,
  createEmptyIndicatorHandles,
  syncChartIndicators,
  type ActiveIndicatorSnapshot,
  type ManagedIndicatorHandles,
} from '../utils/chartIndicatorsSync';
import { IndicatorsMenu } from './IndicatorsMenu';
import {
  ChartDrawingsOverlay,
  type ChartDrawingPoint,
  type SavedChartDrawing,
} from './ChartDrawingsOverlay';
import { BarReplayBar } from './BarReplayBar';

export interface ChartPositionRecord {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  status: 'pending' | 'active' | 'tp_hit' | 'sl_hit' | 'cancelled';
  source: 'chart' | 'telegram';
  createdAt: string;
  confirmedAt?: string;
  closedAt?: string;
  closedPrice?: number;
  loggedToLedger?: boolean;
}

interface InteractivePositionChartProps {
  symbol: string;
  interval: string;
  darkMode: boolean;
  lang: Lang;
  user: User | null;
  telegramChatId: string;
  chartHeight: number;
  onSelectSymbol: (nextSymbol: string) => void;
  onLogPositionToExcel?: (pos: ChartPositionRecord, livePrice: number | null) => void;
  onLivePriceUpdate?: (price: number | null) => void;
  onSignIn?: () => Promise<void>;
  onSaveTelegramChatId?: (chatId: string) => Promise<void>;
}

interface BoxCoords {
  id: string;
  yEntry: number | null;
  ySl: number | null;
  yTp: number | null;
  xLeft: number;
  xRight: number;
}

interface OhlcSnapshot {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

function normalizeSymbolShort(raw: string): string {
  let clean = raw.trim().toUpperCase();
  if (clean.includes(':')) {
    const [, right] = clean.split(':');
    clean = right || clean;
  }
  clean = clean.replace(/[/\-_\s]/g, '');
  if (!clean) return '';
  if (
    !clean.endsWith('USDT') &&
    !clean.endsWith('USDC') &&
    !clean.endsWith('FDUSD') &&
    !clean.endsWith('USD') &&
    !clean.endsWith('BTC') &&
    !clean.endsWith('ETH') &&
    !clean.includes('.')
  ) {
    clean = `${clean}USDT`;
  }
  return clean;
}

function roundPriceForAsset(price: number): number {
  if (!Number.isFinite(price)) return 0;
  if (price >= 1000) return Number(price.toFixed(2));
  if (price >= 10) return Number(price.toFixed(3));
  if (price >= 0.1) return Number(price.toFixed(4));
  return Number(price.toFixed(6));
}

function formatPriceLabel(price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (price >= 1000) return price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (price >= 1) return price.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return price.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function formatVolumeLabel(vol: number | undefined): string {
  if (vol === undefined || !Number.isFinite(vol)) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  if (vol >= 1) return vol.toFixed(2);
  return vol.toFixed(4);
}

function formatIntervalLabel(tf: string): string {
  if (/^\d+$/.test(tf)) {
    const mins = Number(tf);
    if (mins >= 60 && mins % 60 === 0) return `${mins / 60}H`;
    return `${mins}m`;
  }
  if (tf === 'D') return '1D';
  if (tf === 'W') return '1W';
  if (tf === 'M') return '1M';
  return tf;
}

function computeRR(dir: 'LONG' | 'SHORT', entry: number, sl: number, tp: number): number {
  const risk = dir === 'LONG' ? entry - sl : sl - entry;
  const reward = dir === 'LONG' ? tp - entry : entry - tp;
  if (risk <= 0 || reward <= 0) return 0;
  return Number((reward / risk).toFixed(2));
}

function barIntervalSeconds(tf: string): number {
  const m = tf.match(/^(\d+)$/);
  if (m) return Number(m[1]) * 60;
  if (tf === 'D') return 86400;
  if (tf === 'W') return 7 * 86400;
  if (tf === 'M') return 30 * 86400;
  return 3600;
}

type InteractiveChartTool =
  | 'LONG'
  | 'SHORT'
  | 'line'
  | 'hline'
  | 'rect'
  | 'fib'
  | 'ruler'
  | null;

const PRO_INDICATORS_STORAGE_KEY = 'tv_pro_indicators_v1';
const PRO_INDICATOR_SETTINGS_KEY = 'tv_pro_indicator_settings_v1';
const PRO_DRAWINGS_STORAGE_KEY = 'tv_pro_drawings_v1';

function computeCurrentRR(dir: 'LONG' | 'SHORT', entry: number, sl: number, currentPrice: number): number {
  const risk = dir === 'LONG' ? entry - sl : sl - entry;
  if (!Number.isFinite(risk) || risk <= 0 || !Number.isFinite(currentPrice)) return 0;
  const move = dir === 'LONG' ? currentPrice - entry : entry - currentPrice;
  return Number((move / risk).toFixed(2));
}

export const InteractivePositionChart: React.FC<InteractivePositionChartProps> = ({
  symbol,
  interval,
  darkMode,
  lang,
  user,
  telegramChatId,
  chartHeight,
  onSelectSymbol,
  onLogPositionToExcel,
  onLivePriceUpdate,
  onSignIn,
  onSaveTelegramChatId,
}) => {
  const t = TEXT[lang].tradingviewView;
  const cleanSymbol = useMemo(() => normalizeSymbolShort(symbol), [symbol]);
  const [quickChatInput, setQuickChatInput] = useState<string>(telegramChatId || '');
  const [quickChatSaving, setQuickChatSaving] = useState<boolean>(false);

  const chartHostRef = useRef<HTMLDivElement | null>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorHandlesRef = useRef<ManagedIndicatorHandles>(createEmptyIndicatorHandles());
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const armedToolRef = useRef<InteractiveChartTool>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastClickWasDragRef = useRef<boolean>(false);
  const coordToTimeOrFutureRef = useRef<((x: number) => number | null) | null>(null);
  const intervalRef = useRef<string>(interval);
  intervalRef.current = interval;
  const cleanSymbolRef = useRef<string>(cleanSymbol);
  cleanSymbolRef.current = cleanSymbol;

  const [armedTool, setArmedTool] = useState<InteractiveChartTool>(null);
  const [magnetEnabled, setMagnetEnabled] = useState<boolean>(false);
  const magnetEnabledRef = useRef<boolean>(false);
  magnetEnabledRef.current = magnetEnabled;
  const [pendingFirstPoint, setPendingFirstPoint] = useState<ChartDrawingPoint | null>(null);
  const pendingFirstPointRef = useRef<ChartDrawingPoint | null>(null);
  pendingFirstPointRef.current = pendingFirstPoint;
  const [hoverPoint, setHoverPoint] = useState<ChartDrawingPoint | null>(null);

  const [activeIndicators, setActiveIndicators] = useState<Record<IndicatorId, boolean>>(() => {
    try {
      const raw = localStorage.getItem(PRO_INDICATORS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_ACTIVE_INDICATORS, ...(JSON.parse(raw) as Partial<Record<IndicatorId, boolean>>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_ACTIVE_INDICATORS;
  });
  const [indicatorSettings, setIndicatorSettings] = useState<IndicatorSettings>(() => {
    try {
      const raw = localStorage.getItem(PRO_INDICATOR_SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_INDICATOR_SETTINGS, ...(JSON.parse(raw) as Partial<IndicatorSettings>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_INDICATOR_SETTINGS;
  });
  const [indicatorSnap, setIndicatorSnap] = useState<ActiveIndicatorSnapshot>({});

  useEffect(() => {
    try {
      localStorage.setItem(PRO_INDICATORS_STORAGE_KEY, JSON.stringify(activeIndicators));
    } catch {
      // ignore
    }
  }, [activeIndicators]);

  useEffect(() => {
    try {
      localStorage.setItem(PRO_INDICATOR_SETTINGS_KEY, JSON.stringify(indicatorSettings));
    } catch {
      // ignore
    }
  }, [indicatorSettings]);

  const [drawingsMap, setDrawingsMap] = useState<Record<string, SavedChartDrawing[]>>(() => {
    try {
      const raw = localStorage.getItem(PRO_DRAWINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, SavedChartDrawing[]>;
      }
    } catch {
      // ignore
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(PRO_DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsMap));
    } catch {
      // ignore
    }
  }, [drawingsMap]);

  const [candlesLoading, setCandlesLoading] = useState<boolean>(false);
  const [candlesError, setCandlesError] = useState<boolean>(false);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [hoveredOhlc, setHoveredOhlc] = useState<OhlcvCandle | null>(null);
  const [latestOhlc, setLatestOhlc] = useState<OhlcvCandle | null>(null);
  const [candlesVersion, setCandlesVersion] = useState<number>(0);

  // Bar Replay state
  const [replayArmed, setReplayArmed] = useState<boolean>(false);
  const replayArmedRef = useRef<boolean>(false);
  replayArmedRef.current = replayArmed;
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const replayIndexRef = useRef<number | null>(null);
  replayIndexRef.current = replayIndex;
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5>(1);

  const [positions, setPositions] = useState<ChartPositionRecord[]>([]);
  const [selectedPosId, setSelectedPosId] = useState<string | null>(null);
  const [boxCoords, setBoxCoords] = useState<BoxCoords[]>([]);
  const [drawingTick, setDrawingTick] = useState<number>(0);
  const [busyPosAction, setBusyPosAction] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editDrafts, setEditDrafts] = useState<
    Record<string, { entry: string; sl: string; tp: string }>
  >({});
  const lastServerSnapRef = useRef<
    Record<string, { entryPrice: number; stopLoss: number; takeProfit: number }>
  >({});

  const candlesRef = useRef<OhlcvCandle[]>([]);
  const [logicalSpans, setLogicalSpans] = useState<
    Record<string, { start: number; end: number }>
  >(() => {
    try {
      const raw = localStorage.getItem('tv_sim_pos_spans_v1');
      return raw ? (JSON.parse(raw) as Record<string, { start: number; end: number }>) : {};
    } catch {
      return {};
    }
  });
  const logicalSpansRef = useRef(logicalSpans);
  logicalSpansRef.current = logicalSpans;

  useEffect(() => {
    try {
      localStorage.setItem('tv_sim_pos_spans_v1', JSON.stringify(logicalSpans));
    } catch {
      // ignore
    }
  }, [logicalSpans]);

  const [dragState, setDragState] = useState<{
    posId: string;
    field: 'entryPrice' | 'stopLoss' | 'takeProfit' | 'spanLeft' | 'spanRight';
    price?: number;
    logical?: number;
  } | null>(null);
  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;

  useEffect(() => {
    armedToolRef.current = armedTool;
  }, [armedTool]);

  const symbolPositions = useMemo(
    () =>
      positions.filter(
        (p) => p.symbol.toUpperCase() === cleanSymbol && p.status !== 'cancelled'
      ),
    [positions, cleanSymbol]
  );

  // Sync numeric draft values for visible position cards without overwriting while user edits
  useEffect(() => {
    setEditDrafts((prev) => {
      const next: Record<string, { entry: string; sl: string; tp: string }> = {};
      for (const p of positions) {
        if (prev[p.id]) {
          next[p.id] = prev[p.id];
        } else {
          next[p.id] = {
            entry: String(p.entryPrice),
            sl: String(p.stopLoss),
            tp: String(p.takeProfit),
          };
        }
      }
      return next;
    });
  }, [positions]);

  const loadPositions = useCallback(async () => {
    if (!user) {
      setPositions([]);
      return;
    }
    try {
      const token = await user.getIdToken();
      const chatParam = telegramChatId.trim()
        ? `?chatId=${encodeURIComponent(telegramChatId.trim())}`
        : '';
      const res = await fetch(`/api/positions${chatParam}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { positions?: ChartPositionRecord[] };
        const incoming = Array.isArray(data.positions) ? data.positions : [];
        setPositions(incoming);
        // Only sync editDrafts when server values genuinely changed (or draft doesn't exist), preserving unsaved typing
        if (!dragStateRef.current) {
          setEditDrafts((prev) => {
            const updated = { ...prev };
            for (const p of incoming) {
              const prevSrv = lastServerSnapRef.current[p.id];
              const curDraft = prev[p.id];
              const serverChanged =
                !prevSrv ||
                prevSrv.entryPrice !== p.entryPrice ||
                prevSrv.stopLoss !== p.stopLoss ||
                prevSrv.takeProfit !== p.takeProfit;
              const userWasEditing =
                prevSrv &&
                curDraft &&
                (curDraft.entry !== String(prevSrv.entryPrice) ||
                  curDraft.sl !== String(prevSrv.stopLoss) ||
                  curDraft.tp !== String(prevSrv.takeProfit));
              if (!curDraft || (serverChanged && !userWasEditing)) {
                updated[p.id] = {
                  entry: String(p.entryPrice),
                  sl: String(p.stopLoss),
                  tp: String(p.takeProfit),
                };
              }
              lastServerSnapRef.current[p.id] = {
                entryPrice: p.entryPrice,
                stopLoss: p.stopLoss,
                takeProfit: p.takeProfit,
              };
            }
            return updated;
          });
        }
      }
    } catch {
      // ignore transient error
    }
  }, [user, telegramChatId]);

  useEffect(() => {
    void loadPositions();
    const id = window.setInterval(() => void loadPositions(), 4000);
    return () => window.clearInterval(id);
  }, [loadPositions]);

  const createPositionOnServer = useCallback(
    async (
      direction: 'LONG' | 'SHORT',
      entryPrice: number,
      stopLoss: number,
      takeProfit: number
    ) => {
      setStatusBanner(null);
      if (!user) {
        setStatusBanner({ type: 'err', text: t.needAuthHint });
        return;
      }
      setBusyPosAction(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/positions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            symbol: cleanSymbol,
            direction,
            entryPrice: roundPriceForAsset(entryPrice),
            stopLoss: roundPriceForAsset(stopLoss),
            takeProfit: roundPriceForAsset(takeProfit),
            chatId: telegramChatId.trim(),
            askTelegramConfirm: Boolean(telegramChatId.trim()),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          position?: ChartPositionRecord;
        };
        if (!res.ok || !data.position) {
          setStatusBanner({ type: 'err', text: data.error || 'Failed to save position' });
        } else {
          setPositions((prev) => [data.position!, ...prev]);
          setSelectedPosId(data.position.id);
          setStatusBanner({
            type: 'ok',
            text: telegramChatId.trim()
              ? t.posCreatedToast(data.position.id)
              : `#${data.position.id} (${data.position.direction} ${data.position.symbol})`,
          });
        }
      } catch {
        setStatusBanner({ type: 'err', text: 'Network error saving position.' });
      } finally {
        setBusyPosAction(false);
      }
    },
    [user, cleanSymbol, telegramChatId, t]
  );

  const patchPositionOnServer = useCallback(
    async (
      posId: string,
      patch: {
        entryPrice?: number;
        stopLoss?: number;
        takeProfit?: number;
        status?: 'active' | 'cancelled';
        loggedToLedger?: boolean;
      }
    ) => {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/positions/${encodeURIComponent(posId)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          position?: ChartPositionRecord;
        };
        if (res.ok && data.position) {
          setPositions((prev) =>
            prev.map((p) => (p.id === posId ? data.position! : p))
          );
          setEditDrafts((prev) => ({
            ...prev,
            [posId]: {
              entry: String(data.position!.entryPrice),
              sl: String(data.position!.stopLoss),
              tp: String(data.position!.takeProfit),
            },
          }));
          setStatusBanner({ type: 'ok', text: t.posUpdatedToast(posId) });
        } else if (data.error) {
          setStatusBanner({ type: 'err', text: data.error });
        }
      } catch {
        setStatusBanner({ type: 'err', text: 'Network error updating position.' });
      }
    },
    [user, t]
  );

  const deletePositionOnServer = useCallback(
    async (posId: string) => {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/positions/${encodeURIComponent(posId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          setPositions((prev) => prev.filter((p) => p.id !== posId));
          if (selectedPosId === posId) setSelectedPosId(null);
        }
      } catch {
        // ignore
      }
    },
    [user, selectedPosId]
  );

  const dropPositionAtPrice = useCallback(
    (direction: 'LONG' | 'SHORT', entry: number, startLogical?: number) => {
      const slDist = entry * 0.012;
      const tpDist = entry * 0.03;
      const sl = direction === 'LONG' ? entry - slDist : entry + slDist;
      const tp = direction === 'LONG' ? entry + tpDist : entry - tpDist;
      pendingLogicalDropRef.current =
        typeof startLogical === 'number' && Number.isFinite(startLogical)
          ? startLogical
          : Math.max(0, candlesRef.current.length - 12);
      setArmedTool(null);
      void createPositionOnServer(direction, entry, sl, tp);
    },
    [createPositionOnServer]
  );

  const pendingLogicalDropRef = useRef<number | null>(null);
  const dropRef = useRef(dropPositionAtPrice);
  dropRef.current = dropPositionAtPrice;

  // Assign default timeline span for newly added positions so they sit cleanly on the chart
  useEffect(() => {
    const totalBars = candlesRef.current.length;
    if (totalBars === 0 || symbolPositions.length === 0) return;
    setLogicalSpans((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const pos of symbolPositions) {
        if (!next[pos.id]) {
          let startIdx = Math.max(0, totalBars - 18);
          if (pendingLogicalDropRef.current !== null && pos.source === 'chart') {
            startIdx = pendingLogicalDropRef.current;
            pendingLogicalDropRef.current = null;
          } else {
            const createdSec = Math.floor(Date.parse(pos.createdAt) / 1000);
            if (Number.isFinite(createdSec)) {
              const found = candlesRef.current.findIndex((c) => c.time >= createdSec);
              if (found >= 0) startIdx = found;
            }
          }
          next[pos.id] = { start: startIdx, end: startIdx + 22 };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [symbolPositions]);

  const syncOverlayCoords = useCallback(() => {
    const series = seriesRef.current;
    const chart = chartApiRef.current;
    const host = chartHostRef.current;
    setDrawingTick((v) => v + 1);
    if (!series || !chart || !host) {
      setBoxCoords([]);
      return;
    }
    const plotWidth = Math.max(200, host.clientWidth - 78);
    const vr = chart.timeScale().getVisibleLogicalRange();
    const logicalToX = (logical: number): number | null => {
      const direct = chart.timeScale().logicalToCoordinate(
        logical as Parameters<ReturnType<typeof chart.timeScale>['logicalToCoordinate']>[0]
      );
      if (direct !== null && Number.isFinite(direct)) return direct;
      if (vr && vr.to > vr.from) {
        return ((logical - vr.from) / (vr.to - vr.from)) * plotWidth;
      }
      return null;
    };

    const next: BoxCoords[] = [];
    const totalBars = candlesRef.current.length;

    for (const pos of symbolPositions) {
      const activeDrag = dragStateRef.current?.posId === pos.id ? dragStateRef.current : null;
      const entry =
        activeDrag?.field === 'entryPrice' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.entryPrice;
      const sl =
        activeDrag?.field === 'stopLoss' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.stopLoss;
      const tp =
        activeDrag?.field === 'takeProfit' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.takeProfit;

      const baseSpan = logicalSpansRef.current[pos.id] || {
        start: Math.max(0, totalBars - 18),
        end: Math.max(0, totalBars - 18) + 22,
      };
      const startLog =
        activeDrag?.field === 'spanLeft' && activeDrag.logical !== undefined
          ? activeDrag.logical
          : baseSpan.start;
      const endLog =
        activeDrag?.field === 'spanRight' && activeDrag.logical !== undefined
          ? activeDrag.logical
          : baseSpan.end;

      const rawLeft = logicalToX(startLog);
      const rawRight = logicalToX(endLog);
      if (rawLeft === null || rawRight === null) continue;

      const lo = Math.min(rawLeft, rawRight);
      const hi = Math.max(rawLeft, rawRight);
      if (hi < 0 || lo > plotWidth) continue;

      const xLeft = Math.max(0, lo);
      let xRight = Math.min(plotWidth, hi);
      if (xRight - xLeft < 110) {
        xRight = Math.min(plotWidth, xLeft + 110);
      }

      next.push({
        id: pos.id,
        yEntry: series.priceToCoordinate(entry),
        ySl: series.priceToCoordinate(sl),
        yTp: series.priceToCoordinate(tp),
        xLeft,
        xRight,
      });
    }
    setBoxCoords(next);
  }, [symbolPositions]);

  const syncCoordsRef = useRef(syncOverlayCoords);
  syncCoordsRef.current = syncOverlayCoords;

  const displayedCandles = useMemo(() => {
    const all = candlesRef.current;
    if (replayIndex === null) return all;
    return all.slice(0, Math.max(2, Math.min(all.length, replayIndex + 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candlesVersion, replayIndex]);

  // Create Lightweight Chart instance
  useEffect(() => {
    const host = chartHostRef.current;
    if (!host) return;

    const bg = darkMode ? '#000000' : '#ffffff';
    const textCol = darkMode ? '#a1a1a1' : '#475569';

    const chart = createChart(host, {
      width: host.clientWidth || 800,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
      },
      grid: {
        vertLines: { visible: false, color: 'transparent' },
        horzLines: { visible: false, color: 'transparent' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: darkMode ? '#262626' : '#cbd5e1',
      },
      timeScale: {
        borderColor: darkMode ? '#262626' : '#cbd5e1',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 16,
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });
    series.priceScale().applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: 0.22,
      },
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    chartApiRef.current = chart;
    seriesRef.current = series;
    volumeSeriesRef.current = volumeSeries;
    indicatorHandlesRef.current = createEmptyIndicatorHandles();
    priceLinesRef.current = [];

    const coordToTimeOrFuture = (x: number): number | null => {
      const direct = chart.timeScale().coordinateToTime(x);
      if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
      const logical = chart.timeScale().coordinateToLogical(x);
      const bars =
        replayIndexRef.current !== null
          ? candlesRef.current.slice(0, replayIndexRef.current + 1)
          : candlesRef.current;
      if (logical === null || !Number.isFinite(logical) || bars.length === 0) return null;
      const lastTime = Number(bars[bars.length - 1].time);
      const stepSec = barIntervalSeconds(intervalRef.current);
      return Math.round(lastTime + (logical - (bars.length - 1)) * stepSec);
    };
    coordToTimeOrFutureRef.current = coordToTimeOrFuture;

    chart.subscribeCrosshairMove((param) => {
      if (!param.point) {
        setHoveredOhlc(null);
        setHoverPoint(null);
        return;
      }
      const cBar = param.seriesData.get(series) as CandlestickData<Time> | undefined;
      const vBar = param.seriesData.get(volumeSeries) as HistogramData<Time> | undefined;
      if (cBar && Number.isFinite(cBar.open)) {
        setHoveredOhlc({
          time: Number(cBar.time),
          open: cBar.open,
          high: cBar.high,
          low: cBar.low,
          close: cBar.close,
          volume: vBar?.value,
        });
      } else {
        setHoveredOhlc(null);
      }

      const tool = armedToolRef.current;
      if (
        (tool === 'line' || tool === 'rect' || tool === 'fib' || tool === 'ruler') &&
        pendingFirstPointRef.current
      ) {
        const rawP = series.coordinateToPrice(param.point.y);
        const tVal = coordToTimeOrFuture(param.point.x);
        if (rawP !== null && Number.isFinite(Number(rawP)) && tVal !== null) {
          const activeBars =
            replayIndexRef.current !== null
              ? candlesRef.current.slice(0, replayIndexRef.current + 1)
              : candlesRef.current;
          const snappedP = magnetEnabledRef.current
            ? snapPriceToNearestCandle(activeBars, tVal, Number(rawP))
            : Number(rawP);
          setHoverPoint({ time: tVal, price: roundPriceForAsset(snappedP) });
        }
      } else {
        setHoverPoint(null);
      }
    });

    chart.subscribeClick((param) => {
      if (lastClickWasDragRef.current) return;
      if (!param.point || !seriesRef.current) return;

      const activeBars =
        replayIndexRef.current !== null
          ? candlesRef.current.slice(0, replayIndexRef.current + 1)
          : candlesRef.current;
      const clickedLogical = chart.timeScale().coordinateToLogical(param.point.x);

      // Bar Replay selection click
      if (replayArmedRef.current && candlesRef.current.length > 5) {
        const rawIdx =
          clickedLogical !== null && Number.isFinite(clickedLogical)
            ? Math.round(Number(clickedLogical))
            : Math.floor(candlesRef.current.length * 0.65);
        const clampedIdx = Math.max(
          5,
          Math.min(candlesRef.current.length - 2, rawIdx)
        );
        setReplayIndex(clampedIdx);
        setReplayArmed(false);
        setReplayPlaying(false);
        return;
      }

      const tool = armedToolRef.current;
      if (!tool) return;

      const rawPrice = seriesRef.current.coordinateToPrice(param.point.y);
      if (rawPrice === null || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) <= 0) return;

      const resolvedTime = coordToTimeOrFuture(param.point.x);
      const fallbackTime =
        activeBars.length > 0
          ? activeBars[activeBars.length - 1].time
          : Math.floor(Date.now() / 1000);
      const clickedTime = resolvedTime !== null ? resolvedTime : fallbackTime;

      const finalPrice = roundPriceForAsset(
        magnetEnabledRef.current
          ? snapPriceToNearestCandle(activeBars, clickedTime, Number(rawPrice))
          : Number(rawPrice)
      );

      if (tool === 'LONG' || tool === 'SHORT') {
        dropRef.current(
          tool,
          finalPrice,
          clickedLogical !== null ? Number(clickedLogical) : undefined
        );
        return;
      }

      const curSym = cleanSymbolRef.current;
      if (tool === 'hline') {
        const newDraw: SavedChartDrawing = {
          id: `dr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          kind: 'hline',
          price: finalPrice,
        };
        setDrawingsMap((prev) => ({
          ...prev,
          [curSym]: [...(prev[curSym] || []), newDraw],
        }));
        setArmedTool(null);
        return;
      }

      if (tool === 'line' || tool === 'rect' || tool === 'fib' || tool === 'ruler') {
        const first = pendingFirstPointRef.current;
        if (!first) {
          setPendingFirstPoint({ time: clickedTime, price: finalPrice });
        } else {
          const newDraw: SavedChartDrawing = {
            id: `dr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
            kind: tool,
            p1: first,
            p2: { time: clickedTime, price: finalPrice },
          };
          setDrawingsMap((prev) => ({
            ...prev,
            [curSym]: [...(prev[curSym] || []), newDraw],
          }));
          setPendingFirstPoint(null);
          setHoverPoint(null);
          setArmedTool(null);
        }
      }
    });

    const handleRangeChange = () => {
      window.requestAnimationFrame(() => syncCoordsRef.current());
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) {
          chart.applyOptions({ width: w, height: chartHeight });
          window.requestAnimationFrame(() => syncCoordsRef.current());
        }
      }
    });
    resizeObserver.observe(host);

    return () => {
      resizeObserver.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeChange);
      clearManagedIndicators(chart, indicatorHandlesRef.current);
      priceLinesRef.current = [];
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      chartApiRef.current = null;
      chart.remove();
    };
  }, [darkMode, chartHeight]);

  // Fetch initial candles & refresh live candles every 5 seconds
  useEffect(() => {
    let cancelled = false;
    const series = seriesRef.current;
    if (!series || !cleanSymbol) return;

    setReplayIndex(null);
    setReplayPlaying(false);
    setReplayArmed(false);

    const loadInitial = async () => {
      setCandlesLoading(true);
      setCandlesError(false);
      try {
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(cleanSymbol)}&interval=${encodeURIComponent(interval)}`
        );
        if (!res.ok) {
          if (!cancelled) {
            setCandlesError(true);
            setLivePrice(null);
            onLivePriceUpdate?.(null);
          }
          return;
        }
        const data = (await res.json()) as {
          candles?: OhlcvCandle[];
        };
        if (cancelled || !Array.isArray(data.candles) || data.candles.length === 0) {
          if (!cancelled) setCandlesError(true);
          return;
        }
        candlesRef.current = data.candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: Number.isFinite(c.volume) ? Number(c.volume) : 0,
        }));
        const formatted: CandlestickData<Time>[] = candlesRef.current.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));
        const formattedVol: HistogramData<Time>[] = candlesRef.current.map((c) => ({
          time: c.time as Time,
          value: c.volume ?? 0,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
        }));
        const lastRaw = candlesRef.current[candlesRef.current.length - 1];
        const lastClose = lastRaw.close;
        const precision = lastClose >= 1000 ? 2 : lastClose >= 1 ? 4 : 6;
        series.applyOptions({
          priceFormat: {
            type: 'price',
            precision,
            minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)),
          },
        });
        series.setData(formatted);
        volumeSeriesRef.current?.setData(formattedVol);
        chartApiRef.current?.timeScale().fitContent();
        setHoveredOhlc(null);
        setLatestOhlc(lastRaw);
        setLivePrice(lastClose);
        onLivePriceUpdate?.(lastClose);
        setCandlesVersion((v) => v + 1);
        window.requestAnimationFrame(() => syncCoordsRef.current());
      } catch {
        if (!cancelled) setCandlesError(true);
      } finally {
        if (!cancelled) setCandlesLoading(false);
      }
    };

    const refreshTail = async () => {
      if (replayIndexRef.current !== null) return;
      try {
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(cleanSymbol)}&interval=${encodeURIComponent(interval)}`
        );
        if (!res.ok || cancelled || !seriesRef.current) return;
        const data = (await res.json()) as {
          candles?: OhlcvCandle[];
        };
        if (!Array.isArray(data.candles) || data.candles.length === 0) return;
        if (candlesRef.current.length === 0 || replayIndexRef.current !== null) return;
        const lastKnownTime = candlesRef.current[candlesRef.current.length - 1].time;
        const tail = data.candles.slice(-2).filter((c) => c.time >= lastKnownTime);
        if (tail.length === 0) return;
        for (const c of tail) {
          const bar: OhlcvCandle = {
            time: c.time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: Number.isFinite(c.volume) ? Number(c.volume) : 0,
          };
          try {
            seriesRef.current.update({
              time: bar.time as Time,
              open: bar.open,
              high: bar.high,
              low: bar.low,
              close: bar.close,
            });
            volumeSeriesRef.current?.update({
              time: bar.time as Time,
              value: bar.volume ?? 0,
              color: bar.close >= bar.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
            });
          } catch {
            // ignore out-of-order update during transition
          }
          if (bar.time === candlesRef.current[candlesRef.current.length - 1].time) {
            candlesRef.current[candlesRef.current.length - 1] = bar;
          } else if (bar.time > candlesRef.current[candlesRef.current.length - 1].time) {
            candlesRef.current.push(bar);
          }
        }
        const latestCandle = candlesRef.current[candlesRef.current.length - 1];
        const latest = latestCandle.close;
        setLatestOhlc(latestCandle);
        setLivePrice(latest);
        onLivePriceUpdate?.(latest);
        setCandlesVersion((v) => v + 1);
        window.requestAnimationFrame(() => syncCoordsRef.current());
      } catch {
        // ignore transient refresh errors
      }
    };

    void loadInitial();
    const timerId = window.setInterval(() => void refreshTail(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [cleanSymbol, interval, darkMode, chartHeight, onLivePriceUpdate]);

  // Apply Replay candle slice to Candlestick + Volume series when replayIndex toggles/advances
  const prevReplayingRef = useRef<boolean>(false);
  useEffect(() => {
    const series = seriesRef.current;
    const volSeries = volumeSeriesRef.current;
    if (!series || candlesRef.current.length === 0) return;

    const isReplaying = replayIndex !== null;
    if (isReplaying || prevReplayingRef.current) {
      const slice = displayedCandles;
      series.setData(
        slice.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      volSeries?.setData(
        slice.map((c) => ({
          time: c.time as Time,
          value: c.volume ?? 0,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
        }))
      );
      const last = slice[slice.length - 1];
      if (last) {
        setLatestOhlc(last);
        setLivePrice(last.close);
      }
      window.requestAnimationFrame(() => syncCoordsRef.current());
    }
    prevReplayingRef.current = isReplaying;
  }, [replayIndex, displayedCandles]);

  // Auto-advance Bar Replay playback
  useEffect(() => {
    if (replayIndex === null || !replayPlaying) return;
    const total = candlesRef.current.length;
    if (replayIndex >= total - 1) {
      setReplayPlaying(false);
      return;
    }
    const delayMs = replaySpeed === 5 ? 180 : replaySpeed === 2 ? 420 : 850;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev === null) return null;
        if (prev >= candlesRef.current.length - 1) {
          setReplayPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, delayMs);
    return () => window.clearInterval(id);
  }, [replayIndex, replayPlaying, replaySpeed]);

  // Sync multi-pane Technical Indicators (EMA/SMA/BB/VWAP/RSI/MACD)
  useEffect(() => {
    const chart = chartApiRef.current;
    if (!chart || displayedCandles.length === 0) return;
    const lastClose = displayedCandles[displayedCandles.length - 1].close;
    const precision = lastClose >= 1000 ? 2 : lastClose >= 1 ? 4 : 6;
    const snap = syncChartIndicators(
      chart,
      displayedCandles,
      activeIndicators,
      indicatorHandlesRef.current,
      precision,
      indicatorSettings
    );
    setIndicatorSnap(snap);
    window.requestAnimationFrame(() => syncCoordsRef.current());
  }, [displayedCandles, activeIndicators, indicatorSettings, darkMode, chartHeight]);

  // Draw PriceLines on chart for saved Long/Short positions
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const pl of priceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // already removed
      }
    }
    priceLinesRef.current = [];

    for (const pos of symbolPositions) {
      const activeDrag = dragState?.posId === pos.id ? dragState : null;
      const entry =
        activeDrag?.field === 'entryPrice' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.entryPrice;
      const sl =
        activeDrag?.field === 'stopLoss' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.stopLoss;
      const tp =
        activeDrag?.field === 'takeProfit' && activeDrag.price !== undefined
          ? activeDrag.price
          : pos.takeProfit;
      const isPending = pos.status === 'pending';

      priceLinesRef.current.push(
        series.createPriceLine({
          price: entry,
          color: '#0ea5e9',
          lineWidth: 1,
          lineVisible: false,
          lineStyle: isPending ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: pos.direction,
        })
      );
      priceLinesRef.current.push(
        series.createPriceLine({
          price: sl,
          color: '#f43f5e',
          lineWidth: 1,
          lineVisible: false,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'SL',
        })
      );
      priceLinesRef.current.push(
        series.createPriceLine({
          price: tp,
          color: '#10b981',
          lineWidth: 1,
          lineVisible: false,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'TP',
        })
      );
    }

    window.requestAnimationFrame(() => syncCoordsRef.current());
  }, [symbolPositions, dragState, darkMode, chartHeight]);

  // Pointer drag handlers for Entry/SL/TP vertical dragging + left/right box width resizing
  useEffect(() => {
    if (!dragState) return;

    const clampDragPrice = (
      pos: ChartPositionRecord,
      field: 'entryPrice' | 'stopLoss' | 'takeProfit',
      rawPrice: number
    ): number => {
      const minGap = pos.entryPrice * 0.0005;
      if (pos.direction === 'LONG') {
        if (field === 'stopLoss') return Math.min(rawPrice, pos.entryPrice - minGap);
        if (field === 'takeProfit') return Math.max(rawPrice, pos.entryPrice + minGap);
        return Math.min(Math.max(rawPrice, pos.stopLoss + minGap), pos.takeProfit - minGap);
      } else {
        if (field === 'stopLoss') return Math.max(rawPrice, pos.entryPrice + minGap);
        if (field === 'takeProfit') return Math.min(rawPrice, pos.entryPrice - minGap);
        return Math.max(Math.min(rawPrice, pos.stopLoss - minGap), pos.takeProfit + minGap);
      }
    };

    const handleMove = (e: PointerEvent) => {
      const host = chartHostRef.current;
      const series = seriesRef.current;
      const chart = chartApiRef.current;
      const cur = dragStateRef.current;
      if (!host || !series || !chart || !cur) return;
      const pos = symbolPositions.find((p) => p.id === cur.posId);
      if (!pos) return;
      const rect = host.getBoundingClientRect();

      if (cur.field === 'spanLeft' || cur.field === 'spanRight') {
        const x = Math.max(0, Math.min(rect.width - 78, e.clientX - rect.left));
        const logical = chart.timeScale().coordinateToLogical(x);
        if (logical === null || !Number.isFinite(logical)) return;
        const baseSpan = logicalSpansRef.current[pos.id] || {
          start: Math.max(0, candlesRef.current.length - 18),
          end: Math.max(0, candlesRef.current.length - 18) + 22,
        };
        const nextL =
          cur.field === 'spanLeft'
            ? Math.min(Number(logical), baseSpan.end - 4)
            : Math.max(Number(logical), baseSpan.start + 4);
        setDragState({ ...cur, logical: nextL });
        return;
      }

      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const p = series.coordinateToPrice(y);
      if (p === null || !Number.isFinite(p) || p <= 0) return;
      const clamped = roundPriceForAsset(clampDragPrice(pos, cur.field, Number(p)));
      setDragState({ ...cur, price: clamped });
      setEditDrafts((prev) => {
        const curDraft = prev[pos.id] || {
          entry: String(pos.entryPrice),
          sl: String(pos.stopLoss),
          tp: String(pos.takeProfit),
        };
        return {
          ...prev,
          [pos.id]:
            cur.field === 'entryPrice'
              ? { ...curDraft, entry: String(clamped) }
              : cur.field === 'stopLoss'
              ? { ...curDraft, sl: String(clamped) }
              : { ...curDraft, tp: String(clamped) },
        };
      });
    };

    const handleUp = () => {
      const cur = dragStateRef.current;
      setDragState(null);
      if (!cur) return;
      if (cur.field === 'spanLeft' || cur.field === 'spanRight') {
        if (cur.logical === undefined) return;
        setLogicalSpans((prev) => {
          const existing = prev[cur.posId] || {
            start: Math.max(0, candlesRef.current.length - 18),
            end: Math.max(0, candlesRef.current.length - 18) + 22,
          };
          return {
            ...prev,
            [cur.posId]:
              cur.field === 'spanLeft'
                ? { ...existing, start: cur.logical! }
                : { ...existing, end: cur.logical! },
          };
        });
        return;
      }
      if (cur.price === undefined) return;
      const patch =
        cur.field === 'entryPrice'
          ? { entryPrice: cur.price }
          : cur.field === 'stopLoss'
          ? { stopLoss: cur.price }
          : { takeProfit: cur.price };
      setPositions((prev) =>
        prev.map((p) => (p.id === cur.posId ? { ...p, ...patch } : p))
      );
      void patchPositionOnServer(cur.posId, patch);
    };

    chartApiRef.current?.applyOptions({ handleScroll: false, handleScale: false });
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      chartApiRef.current?.applyOptions({ handleScroll: true, handleScale: true });
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragState !== null, symbolPositions, patchPositionOnServer]);

  // Escape cancels active tool or replay selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setArmedTool(null);
        setPendingFirstPoint(null);
        setHoverPoint(null);
        setReplayArmed(false);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPosId) {
        e.preventDefault();
        void deletePositionOnServer(selectedPosId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPosId, deletePositionOnServer]);

  const handleSaveManualDraft = (pos: ChartPositionRecord) => {
    const draft = editDrafts[pos.id];
    if (!draft) return;
    const entryPrice = Number(draft.entry.replace(/,/g, ''));
    const stopLoss = Number(draft.sl.replace(/,/g, ''));
    const takeProfit = Number(draft.tp.replace(/,/g, ''));
    void patchPositionOnServer(pos.id, { entryPrice, stopLoss, takeProfit });
  };

  const currentDrawings = useMemo(
    () => drawingsMap[cleanSymbol] || [],
    [drawingsMap, cleanSymbol]
  );

  const timeToX = useCallback(
    (unixTime: number): number | null => {
      const chart = chartApiRef.current;
      if (!chart) return null;
      const direct = chart.timeScale().timeToCoordinate(unixTime as Time);
      if (direct !== null && Number.isFinite(direct)) return direct;
      const bars = displayedCandles;
      if (bars.length === 0) return null;
      const lastTime = bars[bars.length - 1].time;
      const stepSec = barIntervalSeconds(intervalRef.current);
      const logical = bars.length - 1 + (unixTime - lastTime) / stepSec;
      const approx = chart
        .timeScale()
        .logicalToCoordinate(
          logical as unknown as Parameters<ReturnType<typeof chart.timeScale>['logicalToCoordinate']>[0]
        );
      return approx !== null && Number.isFinite(approx) ? approx : null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayedCandles, drawingTick]
  );

  const toggleDrawingTool = (tool: InteractiveChartTool) => {
    setReplayArmed(false);
    setPendingFirstPoint(null);
    setHoverPoint(null);
    setArmedTool((prev) => (prev === tool ? null : tool));
  };

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      setDrawingsMap((prev) => ({
        ...prev,
        [cleanSymbol]: (prev[cleanSymbol] || []).filter((d) => d.id !== id),
      }));
    },
    [cleanSymbol]
  );

  const handleClearDrawings = () => {
    setDrawingsMap((prev) => ({ ...prev, [cleanSymbol]: [] }));
    setPendingFirstPoint(null);
    setHoverPoint(null);
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Pro Charting Toolbar: Long/Short + Unlimited Indicators + Drawing Tools + Magnet + Bar Replay */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Position Box Tools */}
          <button
            type="button"
            disabled={busyPosAction || candlesError}
            onClick={() => toggleDrawingTool('LONG')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold rounded border transition-colors disabled:opacity-40 ${
              armedTool === 'LONG'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{t.toolLong}</span>
          </button>

          <button
            type="button"
            disabled={busyPosAction || candlesError}
            onClick={() => toggleDrawingTool('SHORT')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold rounded border transition-colors disabled:opacity-40 ${
              armedTool === 'SHORT'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-950/70'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" />
            <span>{t.toolShort}</span>
          </button>

          {/* Drawing Tools */}
          <div className="flex items-center gap-1 border-s border-slate-200 dark:border-slate-800 ps-1.5">
            {(
              [
                { id: 'line', title: lang === 'fa' ? 'خط روند' : 'Trendline', Icon: Slash },
                { id: 'hline', title: lang === 'fa' ? 'خط افقی' : 'Horizontal Line', Icon: Minus },
                { id: 'rect', title: lang === 'fa' ? 'ناحیه / باکس' : 'Zone Box', Icon: Square },
                { id: 'fib', title: lang === 'fa' ? 'فیبوناچی اصلاحی' : 'Fib Retracement', Icon: SlidersHorizontal },
                { id: 'ruler', title: lang === 'fa' ? 'خط‌کش قیمت و کندل' : 'Measure Ruler', Icon: Ruler },
              ] as const
            ).map(({ id, title, Icon }) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => toggleDrawingTool(id)}
                className={`p-1.5 rounded border transition-colors ${
                  armedTool === id
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}

            <button
              type="button"
              title={lang === 'fa' ? 'آهنربای کندل (OHLC Snap)' : 'Candle OHLC Magnet'}
              onClick={() => setMagnetEnabled((v) => !v)}
              className={`p-1.5 rounded border transition-colors ${
                magnetEnabled
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>

            {currentDrawings.length > 0 && (
              <button
                type="button"
                title={lang === 'fa' ? 'پاک کردن رسم‌های چارت' : 'Clear Drawings'}
                onClick={handleClearDrawings}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-500 hover:text-rose-500 hover:border-rose-400 transition-colors"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Unlimited Indicators & Bar Replay */}
          <div className="flex flex-wrap items-center gap-1.5 border-s border-slate-200 dark:border-slate-800 ps-1.5">
            <IndicatorsMenu
              lang={lang}
              active={activeIndicators}
              onChange={setActiveIndicators}
              settings={indicatorSettings}
              onChangeSettings={setIndicatorSettings}
            />
            <button
              type="button"
              onClick={() =>
                setActiveIndicators((prev) => ({ ...prev, sma3: !prev.sma3 }))
              }
              title={
                lang === 'fa'
                  ? 'فعال/غیرفعال کردن 3SMA (قابل ویرایش در منوی اندیکاتورها)'
                  : 'Toggle 3SMA (edit periods inside Indicators menu)'
              }
              className={`px-2 py-1.5 text-[11px] font-mono-num font-semibold rounded border transition-colors whitespace-nowrap ${
                activeIndicators.sma3
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-teal-500'
              }`}
            >
              3SMA ({indicatorSettings.sma3Periods.join('/')})
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveIndicators((prev) => ({ ...prev, rsi: !prev.rsi }))
              }
              title={
                lang === 'fa'
                  ? 'فعال/غیرفعال کردن RSI (قابل ویرایش در منوی اندیکاتورها)'
                  : 'Toggle RSI (edit settings inside Indicators menu)'
              }
              className={`px-2 py-1.5 text-[11px] font-mono-num font-semibold rounded border transition-colors whitespace-nowrap ${
                activeIndicators.rsi
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-purple-500'
              }`}
            >
              RSI ({indicatorSettings.rsiPeriod})
            </button>
            <BarReplayBar
              lang={lang}
              replayArmed={replayArmed}
              replayIndex={replayIndex}
              totalBars={candlesRef.current.length}
              isPlaying={replayPlaying}
              speed={replaySpeed}
              onArmToggle={() => {
                setArmedTool(null);
                setPendingFirstPoint(null);
                setReplayPlaying(false);
                setReplayArmed((v) => !v);
              }}
              onPlayPause={() => setReplayPlaying((v) => !v)}
              onStepForward={() => {
                setReplayPlaying(false);
                setReplayIndex((prev) =>
                  prev !== null
                    ? Math.min(candlesRef.current.length - 1, prev + 1)
                    : prev
                );
              }}
              onCycleSpeed={() =>
                setReplaySpeed((s) => (s === 1 ? 2 : s === 2 ? 5 : 1))
              }
              onExitReplay={() => {
                setReplayPlaying(false);
                setReplayArmed(false);
                setReplayIndex(null);
              }}
            />
          </div>

          {armedTool && (
            <button
              type="button"
              onClick={() => {
                setArmedTool(null);
                setPendingFirstPoint(null);
                setHoverPoint(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.cancelTool}</span>
            </button>
          )}

          {livePrice !== null && !armedTool && !replayArmed && replayIndex === null && (
            <div className="flex items-center gap-1.5 border-s border-slate-200 dark:border-slate-800 ps-1.5">
              <button
                type="button"
                disabled={busyPosAction}
                onClick={() => dropPositionAtPrice('LONG', livePrice)}
                className="px-2 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded hover:border-emerald-500 transition-colors"
              >
                {t.quickMarketLong}
              </button>
              <button
                type="button"
                disabled={busyPosAction}
                onClick={() => dropPositionAtPrice('SHORT', livePrice)}
                className="px-2 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded hover:border-rose-500 transition-colors"
              >
                {t.quickMarketShort}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {replayArmed ? (
            <span className="font-medium text-amber-600 dark:text-amber-300">
              {lang === 'fa'
                ? 'روی یکی از کندل‌های چارت کلیک کنید تا بازپخش از آن نقطه شروع شود.'
                : 'Click any historical candle on the chart to start Bar Replay.'}
            </span>
          ) : armedTool === 'LONG' || armedTool === 'SHORT' ? (
            <span className="font-medium text-sky-700 dark:text-sky-300">
              {t.toolArmedHint(armedTool)}
            </span>
          ) : armedTool === 'hline' ? (
            <span className="font-medium text-sky-700 dark:text-sky-300">
              {lang === 'fa' ? 'روی قیمت دلخواه کلیک کنید...' : 'Click price level for horizontal line...'}
            </span>
          ) : armedTool ? (
            <span className="font-medium text-sky-700 dark:text-sky-300">
              {pendingFirstPoint
                ? lang === 'fa'
                  ? 'نقطه دوم را روی چارت کلیک کنید...'
                  : 'Click second point on chart...'
                : lang === 'fa'
                ? 'نقطه اول را روی چارت کلیک کنید...'
                : 'Click starting point on chart...'}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">{t.dragHint}</span>
          )}
        </div>
      </div>

      {(!user || !telegramChatId.trim()) && (
        <div className="px-3 py-2 rounded-md border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>{t.needAuthHint}</span>
          {!user && onSignIn ? (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-3 py-1 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded transition-colors whitespace-nowrap"
            >
              {TEXT[lang].telegramModal.signInGoogle}
            </button>
          ) : user && !telegramChatId.trim() && onSaveTelegramChatId ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = quickChatInput.trim();
                if (!/^-?[0-9]{1,32}$/.test(clean)) return;
                setQuickChatSaving(true);
                try {
                  await onSaveTelegramChatId(clean);
                  void loadPositions();
                } finally {
                  setQuickChatSaving(false);
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                dir="ltr"
                value={quickChatInput}
                onChange={(e) => setQuickChatInput(e.target.value)}
                placeholder="Chat ID (e.g. 5378134985)"
                className="px-2.5 py-1 w-40 text-xs font-mono-num bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={quickChatSaving || !quickChatInput.trim()}
                className="px-3 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded disabled:opacity-50"
              >
                {lang === 'fa' ? 'اتصال تلگرام' : 'Connect'}
              </button>
            </form>
          ) : null}
        </div>
      )}

      {statusBanner && (
        <div
          className={`px-3 py-2 rounded-md border text-xs flex items-center justify-between ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="ms-3 opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Lightweight Chart Canvas + Indicators + Drawing Tools + Bounded Position Boxes */}
      <div
        className={`relative bg-white dark:bg-black border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden select-none ${
          armedTool || replayArmed ? 'cursor-crosshair' : ''
        }`}
        style={{ height: `${chartHeight}px` }}
        onPointerDown={(e) => {
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
          lastClickWasDragRef.current = false;
        }}
        onWheel={() => window.requestAnimationFrame(() => syncCoordsRef.current())}
        onPointerMove={(e) => {
          if (pointerDownPosRef.current) {
            const dx = e.clientX - pointerDownPosRef.current.x;
            const dy = e.clientY - pointerDownPosRef.current.y;
            if (Math.hypot(dx, dy) > 5) {
              lastClickWasDragRef.current = true;
            }
          }
          if (!dragStateRef.current && e.buttons > 0) {
            window.requestAnimationFrame(() => syncCoordsRef.current());
          }
        }}
        onPointerUp={() => {
          pointerDownPosRef.current = null;
        }}
      >
        <div ref={chartHostRef} className="w-full h-full" />

        {/* OHLC + Volume + Live Indicators Legend Bar */}
        {(hoveredOhlc || latestOhlc) && (() => {
          const bar = hoveredOhlc || latestOhlc!;
          const isUp = bar.close >= bar.open;
          const pct = bar.open > 0 ? ((bar.close - bar.open) / bar.open) * 100 : 0;
          const valClass = isUp ? 'text-emerald-400' : 'text-rose-400';
          return (
            <div
              dir="ltr"
              className="pointer-events-none absolute top-2 left-3 z-20 flex flex-col gap-0.5 max-w-[82%]"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-1 rounded-sm bg-white/85 dark:bg-black/75 border border-slate-200/70 dark:border-zinc-800/80 text-[11px] font-mono-num">
                <span className="font-bold text-slate-900 dark:text-zinc-100">
                  {cleanSymbol} · {formatIntervalLabel(interval)}
                </span>
                <span className="text-slate-500 dark:text-zinc-400">
                  O <span className={valClass}>{formatPriceLabel(bar.open)}</span>
                </span>
                <span className="text-slate-500 dark:text-zinc-400">
                  H <span className={valClass}>{formatPriceLabel(bar.high)}</span>
                </span>
                <span className="text-slate-500 dark:text-zinc-400">
                  L <span className={valClass}>{formatPriceLabel(bar.low)}</span>
                </span>
                <span className="text-slate-500 dark:text-zinc-400">
                  C <span className={valClass}>{formatPriceLabel(bar.close)}</span>
                </span>
                <span className={`font-semibold ${valClass}`}>
                  ({pct >= 0 ? '+' : ''}
                  {pct.toFixed(2)}%)
                </span>
                <span className="text-slate-500 dark:text-zinc-400">
                  Vol <span className={valClass}>{formatVolumeLabel(bar.volume)}</span>
                </span>
              </div>

              {(activeIndicators.sma3 ||
                activeIndicators.ema20 ||
                activeIndicators.ema50 ||
                activeIndicators.ema200 ||
                activeIndicators.sma50 ||
                activeIndicators.bb ||
                activeIndicators.vwap ||
                activeIndicators.rsi ||
                activeIndicators.macd) && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-0.5 rounded-sm bg-white/80 dark:bg-black/70 border border-slate-200/60 dark:border-zinc-800/70 text-[10px] font-mono-num">
                  {activeIndicators.sma3 && indicatorSnap.sma3 && (
                    <span className="flex items-center gap-1.5">
                      <span className="text-teal-400">
                        SMA({indicatorSettings.sma3Periods[0]}){' '}
                        {indicatorSnap.sma3[0] !== undefined ? formatPriceLabel(indicatorSnap.sma3[0]) : '—'}
                      </span>
                      <span className="text-amber-400">
                        SMA({indicatorSettings.sma3Periods[1]}){' '}
                        {indicatorSnap.sma3[1] !== undefined ? formatPriceLabel(indicatorSnap.sma3[1]) : '—'}
                      </span>
                      <span className="text-rose-400">
                        SMA({indicatorSettings.sma3Periods[2]}){' '}
                        {indicatorSnap.sma3[2] !== undefined ? formatPriceLabel(indicatorSnap.sma3[2]) : '—'}
                      </span>
                    </span>
                  )}
                  {activeIndicators.ema20 && indicatorSnap.ema20 !== undefined && (
                    <span className="text-sky-400">
                      EMA{indicatorSettings.ema20Period} {formatPriceLabel(indicatorSnap.ema20)}
                    </span>
                  )}
                  {activeIndicators.ema50 && indicatorSnap.ema50 !== undefined && (
                    <span className="text-amber-400">
                      EMA{indicatorSettings.ema50Period} {formatPriceLabel(indicatorSnap.ema50)}
                    </span>
                  )}
                  {activeIndicators.ema200 && indicatorSnap.ema200 !== undefined && (
                    <span className="text-purple-400">
                      EMA{indicatorSettings.ema200Period} {formatPriceLabel(indicatorSnap.ema200)}
                    </span>
                  )}
                  {activeIndicators.sma50 && indicatorSnap.sma50 !== undefined && (
                    <span className="text-pink-400">
                      SMA{indicatorSettings.sma50Period} {formatPriceLabel(indicatorSnap.sma50)}
                    </span>
                  )}
                  {activeIndicators.bb && indicatorSnap.bbUpper !== undefined && (
                    <span className="text-cyan-400">
                      BB({indicatorSettings.bbPeriod},{indicatorSettings.bbMult}){' '}
                      {formatPriceLabel(indicatorSnap.bbUpper)} / {formatPriceLabel(indicatorSnap.bbLower!)}
                    </span>
                  )}
                  {activeIndicators.vwap && indicatorSnap.vwap !== undefined && (
                    <span className="text-yellow-400">VWAP {formatPriceLabel(indicatorSnap.vwap)}</span>
                  )}
                  {activeIndicators.rsi && indicatorSnap.rsi !== undefined && (
                    <span className="text-purple-300">
                      RSI({indicatorSettings.rsiPeriod}) {indicatorSnap.rsi.toFixed(2)}
                      {indicatorSnap.rsiMa !== undefined ? ` · MA ${indicatorSnap.rsiMa.toFixed(2)}` : ''}
                    </span>
                  )}
                  {activeIndicators.macd && indicatorSnap.macd !== undefined && (
                    <span className="text-sky-300">
                      MACD({indicatorSettings.macdFast},{indicatorSettings.macdSlow},{indicatorSettings.macdSignal}){' '}
                      {indicatorSnap.macd.toFixed(2)}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Pro SVG Drawing Tools Layer (Trendline, H-Line, Zone Box, Fib Retracement, Ruler) */}
        <ChartDrawingsOverlay
          lang={lang}
          series={seriesRef.current}
          timeToX={timeToX}
          chartWidth={chartHostRef.current?.clientWidth || 800}
          chartHeight={chartHeight}
          rightGutterPx={78}
          barIntervalSec={barIntervalSeconds(interval)}
          drawings={currentDrawings}
          activeTool={armedTool || 'pointer'}
          pendingPoint={pendingFirstPoint}
          hoverPoint={hoverPoint}
          formatPrice={formatPriceLabel}
          onDeleteDrawing={handleDeleteDrawing}
        />

        {/* Bounded TradingView-Style Long/Short Position Boxes */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ right: '72px' }}>
          {symbolPositions.map((pos) => {
            const coords = boxCoords.find((c) => c.id === pos.id);
            if (!coords || coords.yEntry === null || coords.ySl === null || coords.yTp === null) {
              return null;
            }
            const activeDrag = dragState?.posId === pos.id ? dragState : null;
            const entryVal =
              activeDrag?.field === 'entryPrice' && activeDrag.price !== undefined
                ? activeDrag.price
                : pos.entryPrice;
            const slVal =
              activeDrag?.field === 'stopLoss' && activeDrag.price !== undefined
                ? activeDrag.price
                : pos.stopLoss;
            const tpVal =
              activeDrag?.field === 'takeProfit' && activeDrag.price !== undefined
                ? activeDrag.price
                : pos.takeProfit;
            const rr = computeRR(pos.direction, entryVal, slVal, tpVal);
            const liveOrClosed = pos.closedPrice ?? livePrice;
            const currentR =
              liveOrClosed !== null ? computeCurrentRR(pos.direction, entryVal, slVal, liveOrClosed) : null;
            const tpPct = (Math.abs(tpVal - entryVal) / entryVal) * 100;
            const slPct = (Math.abs(entryVal - slVal) / entryVal) * 100;

            const boxLeft = coords.xLeft;
            const boxWidth = Math.max(110, coords.xRight - coords.xLeft);
            const tpTop = Math.min(coords.yEntry, coords.yTp);
            const tpHeight = Math.max(1, Math.abs(coords.yTp - coords.yEntry));
            const slTop = Math.min(coords.yEntry, coords.ySl);
            const slHeight = Math.max(1, Math.abs(coords.ySl - coords.yEntry));
            const totalTop = Math.min(tpTop, slTop);
            const totalBottom = Math.max(tpTop + tpHeight, slTop + slHeight);
            const totalHeight = Math.max(20, totalBottom - totalTop);
            const isSelected = selectedPosId === pos.id;
            const targetAbove = coords.yTp <= coords.yEntry;

            return (
              <div
                key={pos.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPosId(pos.id);
                }}
                className="group/box"
              >
                {/* Profit Zone (Entry <-> Target) */}
                <div
                  className="absolute bg-emerald-500/18 border-x border-emerald-500/40"
                  style={{
                    left: `${boxLeft}px`,
                    width: `${boxWidth}px`,
                    top: `${tpTop}px`,
                    height: `${tpHeight}px`,
                  }}
                />

                {/* Stop Zone (Entry <-> Stop) */}
                <div
                  className="absolute bg-rose-500/18 border-x border-rose-500/40"
                  style={{
                    left: `${boxLeft}px`,
                    width: `${boxWidth}px`,
                    top: `${slTop}px`,
                    height: `${slHeight}px`,
                  }}
                />

                {/* Left Edge Width Resize Handle */}
                <div
                  title={lang === 'fa' ? 'تغییر عرض چپ' : 'Resize Left'}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPosId(pos.id);
                    const base = logicalSpansRef.current[pos.id]?.start ?? 0;
                    setDragState({ posId: pos.id, field: 'spanLeft', logical: base });
                  }}
                  style={{
                    left: `${boxLeft - 5}px`,
                    top: `${totalTop}px`,
                    width: '10px',
                    height: `${totalHeight}px`,
                  }}
                  className="pointer-events-auto absolute cursor-ew-resize flex items-center justify-center z-20"
                >
                  <div
                    className={`w-2 h-2 rounded-full bg-sky-400 border border-white transition-opacity ${
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover/box:opacity-100'
                    }`}
                  />
                </div>

                {/* Right Edge Width Resize Handle */}
                <div
                  title={lang === 'fa' ? 'تغییر عرض راست' : 'Resize Right'}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPosId(pos.id);
                    const base = logicalSpansRef.current[pos.id]?.end ?? 20;
                    setDragState({ posId: pos.id, field: 'spanRight', logical: base });
                  }}
                  style={{
                    left: `${boxLeft + boxWidth - 5}px`,
                    top: `${totalTop}px`,
                    width: '10px',
                    height: `${totalHeight}px`,
                  }}
                  className="pointer-events-auto absolute cursor-ew-resize flex items-center justify-center z-20"
                >
                  <div
                    className={`w-2 h-2 rounded-full bg-sky-400 border border-white transition-opacity ${
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover/box:opacity-100'
                    }`}
                  />
                </div>

                {/* Draggable Target Line + Floating Target Badge */}
                <div
                  title="Drag Target (TP)"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPosId(pos.id);
                    setDragState({ posId: pos.id, field: 'takeProfit', price: tpVal });
                  }}
                  style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.yTp}px` }}
                  className="pointer-events-auto absolute h-3 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-20"
                >
                  <div className="w-full border-t-[1.5px] border-emerald-500" />
                  <span
                    dir="ltr"
                    style={{ transform: targetAbove ? 'translateY(-14px)' : 'translateY(14px)' }}
                    className="absolute px-2 py-0.5 text-[10px] font-mono-num font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-sm shadow whitespace-nowrap"
                  >
                    Target: ${formatPriceLabel(tpVal)} (+{tpPct.toFixed(2)}%)
                  </span>
                </div>

                {/* Draggable Stop Line + Floating Stop Badge */}
                <div
                  title="Drag Stop (SL)"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPosId(pos.id);
                    setDragState({ posId: pos.id, field: 'stopLoss', price: slVal });
                  }}
                  style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.ySl}px` }}
                  className="pointer-events-auto absolute h-3 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-20"
                >
                  <div className="w-full border-t-[1.5px] border-rose-500" />
                  <span
                    dir="ltr"
                    style={{ transform: targetAbove ? 'translateY(14px)' : 'translateY(-14px)' }}
                    className="absolute px-2 py-0.5 text-[10px] font-mono-num font-bold bg-rose-600 hover:bg-rose-500 text-white rounded-sm shadow whitespace-nowrap"
                  >
                    Stop: ${formatPriceLabel(slVal)} (-{slPct.toFixed(2)}%)
                  </span>
                </div>

                {/* Entry Divider Line + Center Risk/Reward Badge & Direct Delete Button */}
                <div
                  title="Drag Entry Price"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPosId(pos.id);
                    setDragState({ posId: pos.id, field: 'entryPrice', price: entryVal });
                  }}
                  style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.yEntry}px` }}
                  className="pointer-events-auto absolute h-4 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-30"
                >
                  <div className="w-full border-t-[1.5px] border-sky-400" />
                  <div className="absolute flex items-center gap-1">
                    <span
                      dir="ltr"
                      className={`px-2 py-0.5 text-[10px] font-mono-num font-bold text-white rounded-sm shadow whitespace-nowrap border ${
                        isSelected ? 'border-white' : 'border-white/25'
                      } ${
                        rr >= 1 ? 'bg-emerald-700/95' : 'bg-rose-700/95'
                      }`}
                    >
                      {pos.direction} · ${formatPriceLabel(entryVal)} · R:R {rr}
                      {currentR !== null ? ` (${currentR >= 0 ? '+' : ''}${currentR}R)` : ''}
                    </span>
                    <button
                      type="button"
                      title={lang === 'fa' ? 'حذف ابزار از چارت' : 'Delete from chart'}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        void deletePositionOnServer(pos.id);
                      }}
                      className="p-1 rounded-sm bg-rose-600 hover:bg-rose-500 text-white shadow cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {candlesLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/20 pointer-events-none">
            <div className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-slate-700 dark:text-slate-200">
              {t.chartLoading}
            </div>
          </div>
        )}

        {candlesError && !candlesLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30 p-4 text-center">
            <div className="max-w-md px-4 py-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200">
              {t.chartError}
            </div>
          </div>
        )}
      </div>

      {/* Saved Chart Positions List (Synced 2-Way with Telegram Bot) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              {t.savedPositionsTitle}
            </h3>
          </div>
          {!user && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400">
              {t.needAuthHint}
            </span>
          )}
        </div>

        {positions.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {t.noPositionsHint}
          </div>
        ) : (
          <div className="space-y-2">
            {positions.map((pos) => {
              const draft = editDrafts[pos.id] || {
                entry: String(pos.entryPrice),
                sl: String(pos.stopLoss),
                tp: String(pos.takeProfit),
              };
              const rr = computeRR(pos.direction, pos.entryPrice, pos.stopLoss, pos.takeProfit);
              const isOtherSymbol = pos.symbol.toUpperCase() !== cleanSymbol;
              const posLive = !isOtherSymbol ? (pos.closedPrice ?? livePrice) : pos.closedPrice ?? null;
              const liveR =
                posLive !== null
                  ? computeCurrentRR(pos.direction, pos.entryPrice, pos.stopLoss, posLive)
                  : null;

              const statusBadge =
                pos.status === 'pending' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded">
                    <Clock className="w-3 h-3" />
                    {t.statusPending}
                  </span>
                ) : pos.status === 'tp_hit' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded">
                    <Check className="w-3 h-3" />
                    {t.statusTpHit}
                  </span>
                ) : pos.status === 'sl_hit' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded">
                    <ShieldAlert className="w-3 h-3" />
                    {t.statusSlHit}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded">
                    <Send className="w-3 h-3" />
                    {t.statusActive}
                  </span>
                );

              return (
                <div
                  key={pos.id}
                  className={`p-2.5 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    selectedPosId === pos.id
                      ? 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      dir="ltr"
                      onClick={() => {
                        setSelectedPosId(pos.id);
                        if (isOtherSymbol) onSelectSymbol(`BINANCE:${pos.symbol}`);
                      }}
                      className="font-mono-num font-bold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      #{pos.id} · {pos.symbol}
                    </button>
                    <span
                      dir="ltr"
                      className={`px-1.5 py-0.5 text-[11px] font-mono-num font-bold rounded ${
                        pos.direction === 'LONG'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {pos.direction}
                    </span>
                    {statusBadge}
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pos.source === 'telegram' ? t.sourceTelegram : t.sourceChart} · {t.rrLabel}{' '}
                      <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                        {liveR !== null ? (
                          <span className={liveR >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {liveR >= 0 ? '+' : ''}
                            {liveR}R
                          </span>
                        ) : null}
                        {liveR !== null ? ' / ' : ''}1:{rr}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{t.entryLabel}:</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={draft.entry}
                        onChange={(e) =>
                          setEditDrafts((prev) => ({
                            ...prev,
                            [pos.id]: { ...draft, entry: e.target.value },
                          }))
                        }
                        className="w-24 px-2 py-1 text-xs font-mono-num bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                      <span>{t.slLabel}:</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={draft.sl}
                        onChange={(e) =>
                          setEditDrafts((prev) => ({
                            ...prev,
                            [pos.id]: { ...draft, sl: e.target.value },
                          }))
                        }
                        className="w-24 px-2 py-1 text-xs font-mono-num bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                      <span>{t.tpLabel}:</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={draft.tp}
                        onChange={(e) =>
                          setEditDrafts((prev) => ({
                            ...prev,
                            [pos.id]: { ...draft, tp: e.target.value },
                          }))
                        }
                        className="w-24 px-2 py-1 text-xs font-mono-num bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded text-slate-900 dark:text-white"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSaveManualDraft(pos)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded transition-colors"
                    >
                      {t.savePosBtn}
                    </button>

                    {onLogPositionToExcel && (
                      <button
                        type="button"
                        onClick={() => {
                          onLogPositionToExcel(pos, livePrice);
                          void patchPositionOnServer(pos.id, { loggedToLedger: true });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded transition-colors"
                      >
                        <FileSpreadsheet className="w-3 h-3" />
                        <span>{t.logExcelBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void deletePositionOnServer(pos.id)}
                      title={t.deletePosBtn}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded border border-slate-200 dark:border-slate-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
