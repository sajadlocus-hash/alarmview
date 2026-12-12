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
  Award,
  Check,
  Clock,
  Magnet,
  Minus,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  Ruler,
  Search,
  ShieldAlert,
  Slash,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Lang, TEXT } from '../i18n/translations';
import type {
  DemoAccountSummary,
  DemoDrawingTool,
  DemoOrderRecord,
  DemoOrderType,
  DemoPositionRecord,
} from '../types/trading';
import { DemoProfitCardModal } from './DemoProfitCardModal';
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

interface DemoExchangeViewProps {
  darkMode: boolean;
  lang: Lang;
  user: User | null;
  telegramChatId: string;
  onSignIn: () => Promise<void>;
  onSaveTelegramChatId: (chatId: string) => Promise<void>;
}

type DrawingPoint = ChartDrawingPoint;
type SavedDrawing = SavedChartDrawing;

interface DraftPositionBox {
  id: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  startTime: number;
  endTime: number;
}

interface OhlcSnapshot {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

interface PositionPixelCoords {
  id: string;
  yEntry: number | null;
  ySl: number | null;
  yTp: number | null;
  yExit: number | null;
  xLeft: number;
  xRight: number;
}

const DEMO_PAIRS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'TONUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'ADAUSDT',
  'LINKUSDT',
];

const DEMO_TIMEFRAMES: Array<{ id: string; label: string }> = [
  { id: '1', label: '1m' },
  { id: '3', label: '3m' },
  { id: '5', label: '5m' },
  { id: '15', label: '15m' },
  { id: '30', label: '30m' },
  { id: '60', label: '1H' },
  { id: '120', label: '2H' },
  { id: '240', label: '4H' },
  { id: '360', label: '6H' },
  { id: '720', label: '12H' },
  { id: 'D', label: '1D' },
  { id: 'W', label: '1W' },
  { id: 'M', label: '1M' },
];

const DRAWINGS_STORAGE_KEY = 'crypto_demo_exchange_drawings_v1';
const DRAFT_BOXES_STORAGE_KEY = 'crypto_demo_draft_boxes_v1';
const LOCAL_DEMO_STORAGE_KEY = 'crypto_demo_local_state_v1';

interface LocalDemoState {
  account: DemoAccountSummary;
  positions: DemoPositionRecord[];
  orders: DemoOrderRecord[];
}

function defaultLocalDemoState(): LocalDemoState {
  return {
    account: {
      initialBalance: 10000,
      balance: 10000,
      realizedPnl: 0,
      winCount: 0,
      lossCount: 0,
      updatedAt: new Date().toISOString(),
    },
    positions: [],
    orders: [],
  };
}

function loadLocalDemoState(): LocalDemoState {
  try {
    const raw = localStorage.getItem(LOCAL_DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDemoState>;
      if (parsed && parsed.account && Array.isArray(parsed.positions) && Array.isArray(parsed.orders)) {
        return {
          account: parsed.account,
          positions: parsed.positions,
          orders: parsed.orders,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaultLocalDemoState();
}

function makeShortId(): string {
  return Math.random().toString(16).slice(2, 8).toUpperCase().padEnd(6, '0');
}

function parseLocaleNumber(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') return raw;
  if (!raw) return NaN;
  const normalized = String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٬|,/g, '')
    .replace(/٫/g, '.')
    .trim();
  if (!normalized) return NaN;
  return Number(normalized);
}

function normalizePair(raw: string): string {
  let clean = raw.trim().toUpperCase();
  if (clean.includes(':')) {
    const [, right] = clean.split(':');
    clean = right || clean;
  }
  clean = clean.replace(/[/\-_\s]/g, '');
  if (!clean) return 'BTCUSDT';
  if (
    !clean.endsWith('USDT') &&
    !clean.endsWith('USDC') &&
    !clean.endsWith('FDUSD') &&
    !clean.endsWith('USD') &&
    !clean.endsWith('BTC') &&
    !clean.endsWith('ETH')
  ) {
    clean = `${clean}USDT`;
  }
  return clean;
}

function barIntervalSeconds(tf: string): number {
  const m = tf.match(/^(\d+)$/);
  if (m) return Number(m[1]) * 60;
  if (tf === 'D') return 86400;
  if (tf === 'W') return 7 * 86400;
  if (tf === 'M') return 30 * 86400;
  return 3600;
}

function getPricePrecision(price: number): { precision: number; minMove: number } {
  if (!Number.isFinite(price) || price <= 0) return { precision: 2, minMove: 0.01 };
  if (price >= 1000) return { precision: 2, minMove: 0.01 };
  if (price >= 10) return { precision: 3, minMove: 0.001 };
  if (price >= 0.1) return { precision: 4, minMove: 0.0001 };
  if (price >= 0.001) return { precision: 6, minMove: 0.000001 };
  return { precision: 8, minMove: 0.00000001 };
}

function roundForAsset(price: number): number {
  if (!Number.isFinite(price)) return 0;
  const { precision } = getPricePrecision(price);
  return Number(price.toFixed(precision));
}

function fmtPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '—';
  if (price >= 1000) return price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (price >= 1) return price.toLocaleString('en-US', { maximumFractionDigits: 4 });
  if (price >= 0.001) return price.toLocaleString('en-US', { maximumFractionDigits: 6 });
  return price.toLocaleString('en-US', { maximumFractionDigits: 8 });
}

function fmtVolume(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol)) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  if (vol >= 1) return vol.toFixed(2);
  return vol.toFixed(4);
}

function computePlannedRR(dir: 'LONG' | 'SHORT', entry: number, sl?: number, tp?: number): number {
  if (!sl || !tp) return 0;
  const risk = dir === 'LONG' ? entry - sl : sl - entry;
  const reward = dir === 'LONG' ? tp - entry : entry - tp;
  if (risk <= 0 || reward <= 0) return 0;
  return Number((reward / risk).toFixed(2));
}

function computeCurrentRR(dir: 'LONG' | 'SHORT', entry: number, sl: number | undefined, current: number): number {
  if (!sl || !Number.isFinite(current)) return 0;
  const risk = dir === 'LONG' ? entry - sl : sl - entry;
  if (risk <= 0) return 0;
  const move = dir === 'LONG' ? current - entry : entry - current;
  return Number((move / risk).toFixed(2));
}

function computeLiqPriceLocal(dir: 'LONG' | 'SHORT', entry: number, leverage: number): number {
  const factor = 0.9 / Math.max(1, leverage);
  return dir === 'LONG'
    ? Number((entry * Math.max(0.01, 1 - factor)).toFixed(6))
    : Number((entry * (1 + factor)).toFixed(6));
}

export const DemoExchangeView: React.FC<DemoExchangeViewProps> = ({
  darkMode,
  lang,
  user,
  telegramChatId,
  onSignIn,
  onSaveTelegramChatId,
}) => {
  const t = TEXT[lang];
  const dt = t.demoView;

  // Symbol & Timeframe state
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [symbolInput, setSymbolInput] = useState('BTCUSDT');
  const [interval, setIntervalState] = useState('60');
  const [candles, setCandles] = useState<CandlestickData<Time>[]>([]);
  const [volumes, setVolumes] = useState<HistogramData<Time>[]>([]);
  const [hoveredOhlc, setHoveredOhlc] = useState<OhlcSnapshot | null>(null);
  const [latestOhlc, setLatestOhlc] = useState<OhlcSnapshot | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, number>>({});

  // Demo Exchange Backend / Local Guest State
  const [account, setAccount] = useState<DemoAccountSummary>(() =>
    user ? defaultLocalDemoState().account : loadLocalDemoState().account
  );
  const [positions, setPositions] = useState<DemoPositionRecord[]>(() =>
    user ? [] : loadLocalDemoState().positions
  );
  const [orders, setOrders] = useState<DemoOrderRecord[]>(() =>
    user ? [] : loadLocalDemoState().orders
  );

  // UI Controls
  const [bottomTab, setBottomTab] = useState<'positions' | 'orders' | 'history'>('positions');
  const [resetPopoverOpen, setResetPopoverOpen] = useState(false);
  const [resetAmountInput, setResetAmountInput] = useState('10000');
  const [resetting, setResetting] = useState(false);
  const [chatInput, setChatInput] = useState(telegramChatId || '');
  const [savingChat, setSavingChat] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cardPosition, setCardPosition] = useState<DemoPositionRecord | null>(null);

  // Order Ticket State
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [orderType, setOrderType] = useState<DemoOrderType>('MARKET');
  const [triggerPriceInput, setTriggerPriceInput] = useState('');
  const [marginInput, setMarginInput] = useState('100');
  const [leverageInput, setLeverageInput] = useState('10');
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Inline edits for open positions
  const [posEdits, setPosEdits] = useState<Record<string, { sl: string; tp: string; exit: string }>>({});
  const [busyPosId, setBusyPosId] = useState<string | null>(null);

  // Drawing tools, Indicators, Magnet & Bar Replay state
  const [activeTool, setActiveTool] = useState<DemoDrawingTool>('pointer');
  const [magnetEnabled, setMagnetEnabled] = useState<boolean>(false);
  const magnetEnabledRef = useRef<boolean>(false);
  magnetEnabledRef.current = magnetEnabled;
  const [pendingFirstPoint, setPendingFirstPoint] = useState<DrawingPoint | null>(null);
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);

  const [activeIndicators, setActiveIndicators] = useState<Record<IndicatorId, boolean>>(() => {
    try {
      const raw = localStorage.getItem('demo_pro_indicators_v1');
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
      const raw = localStorage.getItem('demo_pro_indicator_settings_v1');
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
      localStorage.setItem('demo_pro_indicators_v1', JSON.stringify(activeIndicators));
    } catch {
      // ignore
    }
  }, [activeIndicators]);
  useEffect(() => {
    try {
      localStorage.setItem('demo_pro_indicator_settings_v1', JSON.stringify(indicatorSettings));
    } catch {
      // ignore
    }
  }, [indicatorSettings]);

  const [replayArmed, setReplayArmed] = useState<boolean>(false);
  const replayArmedRef = useRef<boolean>(false);
  replayArmedRef.current = replayArmed;
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const replayIndexRef = useRef<number | null>(null);
  replayIndexRef.current = replayIndex;
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5>(1);

  const [drawingsMap, setDrawingsMap] = useState<Record<string, SavedDrawing[]>>(() => {
    try {
      const raw = localStorage.getItem(DRAWINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [draftBoxesMap, setDraftBoxesMap] = useState<Record<string, DraftPositionBox[]>>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_BOXES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [overlayTick, setOverlayTick] = useState(0);

  // Chart Refs
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorHandlesRef = useRef<ManagedIndicatorHandles>(createEmptyIndicatorHandles());
  const orderPriceLinesRef = useRef<IPriceLine[]>([]);
  const lastCandleRef = useRef<CandlestickData<Time> | null>(null);
  const lastVolumeRef = useRef<number>(0);
  const lastCandleKeyRef = useRef<string>('');
  const fittedKeyRef = useRef<string>('');
  const candlesRef = useRef<CandlestickData<Time>[]>([]);
  candlesRef.current = candles;
  const volumesRef = useRef<HistogramData<Time>[]>([]);
  volumesRef.current = volumes;
  const intervalRef = useRef<string>(interval);
  intervalRef.current = interval;

  const activeToolRef = useRef<DemoDrawingTool>(activeTool);
  activeToolRef.current = activeTool;
  const pendingPointRef = useRef<DrawingPoint | null>(pendingFirstPoint);
  pendingPointRef.current = pendingFirstPoint;
  const symbolRef = useRef<string>(symbol);
  symbolRef.current = symbol;
  const orderTypeRef = useRef<DemoOrderType>(orderType);
  orderTypeRef.current = orderType;

  const dragRef = useRef<{
    target: 'draft' | string;
    draftId?: string;
    field: 'entry' | 'sl' | 'tp' | 'exit' | 'spanLeft' | 'spanRight';
    startY: number;
    moved: boolean;
    hadInitial: boolean;
    lastValidPrice?: number;
  } | null>(null);
  const coordToTimeOrFutureRef = useRef<((x: number) => number | null) | null>(null);
  const justDraggedAtRef = useRef<number>(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastClickWasDragRef = useRef<boolean>(false);
  const currentDraftBoxes = useMemo(
    () => draftBoxesMap[symbol] || [],
    [draftBoxesMap, symbol]
  );
  const selectedDraft = useMemo(
    () =>
      currentDraftBoxes.find((b) => b.id === selectedDraftId) ||
      currentDraftBoxes[currentDraftBoxes.length - 1] ||
      null,
    [currentDraftBoxes, selectedDraftId]
  );
  const selectedDraftRef = useRef<DraftPositionBox | null>(selectedDraft);
  selectedDraftRef.current = selectedDraft;
  const positionsRef = useRef<DemoPositionRecord[]>(positions);
  positionsRef.current = positions;

  const showToast = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg((p) => (p === msg ? null : p)), 5000);
    } else {
      setNotice(msg);
      setTimeout(() => setNotice((p) => (p === msg ? null : p)), 4000);
    }
  };

  useEffect(() => {
    setChatInput(telegramChatId || '');
  }, [telegramChatId]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsMap));
    } catch {
      // ignore
    }
  }, [drawingsMap]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_BOXES_STORAGE_KEY, JSON.stringify(draftBoxesMap));
    } catch {
      // ignore
    }
  }, [draftBoxesMap]);

  const deleteDraftBox = useCallback(
    (boxId: string, symOverride?: string) => {
      const targetSym = symOverride || symbolRef.current;
      setDraftBoxesMap((prev) => ({
        ...prev,
        [targetSym]: (prev[targetSym] || []).filter((b) => b.id !== boxId),
      }));
      setSelectedDraftId((prev) => (prev === boxId ? null : prev));
    },
    []
  );

  const deleteDrawingItem = useCallback((drawingId: string, symOverride?: string) => {
    const targetSym = symOverride || symbolRef.current;
    setDrawingsMap((prev) => ({
      ...prev,
      [targetSym]: (prev[targetSym] || []).filter((d) => d.id !== drawingId),
    }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setSelectedDraftId(null);
        setActiveTool('pointer');
        setPendingFirstPoint(null);
        setHoverPoint(null);
        setReplayArmed(false);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDraftId) {
        e.preventDefault();
        deleteDraftBox(selectedDraftId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDraftId, deleteDraftBox]);

  const livePrice = quotes[symbol] ?? null;

  // Persist guest local demo state when not signed in
  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(
        LOCAL_DEMO_STORAGE_KEY,
        JSON.stringify({ account, positions, orders })
      );
    } catch {
      // ignore
    }
  }, [user, account, positions, orders]);

  // Client-side execution engine for guest mode (auto-triggers pending orders + SL/TP/Exit/Liq)
  useEffect(() => {
    if (user) return;
    if (orders.every((o) => o.status !== 'pending') && positions.every((p) => p.status !== 'open')) {
      return;
    }
    let nextAcc = { ...account };
    let ordersChanged = false;
    let positionsChanged = false;
    const newlyOpened: DemoPositionRecord[] = [];
    const toastQueue: Array<{ msg: string; isErr?: boolean }> = [];

    const nextOrders = orders.map((ord) => {
      if (ord.status !== 'pending') return ord;
      const p = quotes[ord.symbol];
      if (!p) return ord;
      const triggered =
        ord.orderType === 'LIMIT'
          ? ord.direction === 'LONG'
            ? p <= ord.triggerPrice
            : p >= ord.triggerPrice
          : ord.orderType === 'STOP_BUY'
          ? p >= ord.triggerPrice
          : p <= ord.triggerPrice;
      if (!triggered) return ord;
      ordersChanged = true;
      const entryFee = Number((ord.notional * 0.0004).toFixed(2));
      const slInvalid =
        ord.stopLoss !== undefined &&
        ((ord.direction === 'LONG' && ord.stopLoss >= p) || (ord.direction === 'SHORT' && ord.stopLoss <= p));
      if (slInvalid) {
        nextAcc = {
          ...nextAcc,
          balance: Number((nextAcc.balance + ord.margin + entryFee).toFixed(2)),
          updatedAt: new Date().toISOString(),
        };
        toastQueue.push({
          msg:
            lang === 'fa'
              ? `سفارش #${ord.id} (${ord.symbol}) به دلیل عبور قیمت از SL لغو و مارجین برگشت داده شد.`
              : `Order #${ord.id} (${ord.symbol}) cancelled & refunded: market gapped past Stop Loss.`,
          isErr: true,
        });
        return { ...ord, status: 'cancelled' as const };
      }

      const newId = makeShortId();
      const exitCond: 'above' | 'below' | undefined =
        ord.exitTargetPrice !== undefined ? (ord.exitTargetPrice >= p ? 'above' : 'below') : undefined;
      newlyOpened.push({
        id: newId,
        symbol: ord.symbol,
        direction: ord.direction,
        orderType: ord.orderType,
        entryPrice: p,
        margin: ord.margin,
        leverage: ord.leverage,
        notional: ord.notional,
        qty: Number((ord.notional / p).toFixed(6)),
        stopLoss: ord.stopLoss,
        takeProfit: ord.takeProfit,
        exitTargetPrice: ord.exitTargetPrice,
        exitTargetCondition: exitCond,
        liquidationPrice: computeLiqPriceLocal(ord.direction, p, ord.leverage),
        feePaid: entryFee,
        status: 'open',
        source: 'web',
        openedAt: new Date().toISOString(),
      });
      toastQueue.push({ msg: dt.guestOrderFilledToast(ord.orderType, ord.symbol, newId) });
      return { ...ord, status: 'filled' as const, filledAt: new Date().toISOString() };
    });

    const nextPositions = [...newlyOpened, ...positions].map((pos) => {
      if (pos.status !== 'open') return pos;
      const p = quotes[pos.symbol];
      if (!p) return pos;
      const liqHit =
        pos.direction === 'LONG' ? p <= pos.liquidationPrice : p >= pos.liquidationPrice;
      const slHit =
        pos.stopLoss !== undefined &&
        (pos.direction === 'LONG' ? p <= pos.stopLoss : p >= pos.stopLoss);
      const tpHit =
        pos.takeProfit !== undefined &&
        (pos.direction === 'LONG' ? p >= pos.takeProfit : p <= pos.takeProfit);
      const exitCond: 'above' | 'below' | null =
        pos.exitTargetPrice !== undefined
          ? pos.exitTargetCondition ?? (pos.exitTargetPrice >= pos.entryPrice ? 'above' : 'below')
          : null;
      const exitHit =
        pos.exitTargetPrice !== undefined &&
        (exitCond === 'above' ? p >= pos.exitTargetPrice : p <= pos.exitTargetPrice);

      let reason: DemoPositionRecord['closeReason'] | null = null;
      let fillPrice = p;
      if (liqHit) {
        reason = 'liquidated';
        fillPrice = pos.liquidationPrice;
      } else if (tpHit) {
        reason = 'tp_hit';
        fillPrice = pos.takeProfit!;
      } else if (exitHit) {
        reason = 'exit_target';
        fillPrice = pos.exitTargetPrice!;
      } else if (slHit) {
        reason = 'sl_hit';
        fillPrice = pos.stopLoss!;
      }
      if (!reason) return pos;

      positionsChanged = true;
      const rawPnl =
        pos.direction === 'LONG'
          ? (fillPrice - pos.entryPrice) * pos.qty
          : (pos.entryPrice - fillPrice) * pos.qty;
      const exitFee = Number((pos.qty * fillPrice * 0.0004).toFixed(2));
      const netPnl =
        reason === 'liquidated'
          ? -pos.margin
          : Number(Math.max(-pos.margin, rawPnl - exitFee).toFixed(2));
      const roePercent = pos.margin > 0 ? Number(((netPnl / pos.margin) * 100).toFixed(2)) : 0;
      const realizedR = pos.stopLoss
        ? computeCurrentRR(pos.direction, pos.entryPrice, pos.stopLoss, fillPrice)
        : 0;
      const returned = Math.max(0, pos.margin + netPnl);
      nextAcc = {
        ...nextAcc,
        balance: Number((nextAcc.balance + returned).toFixed(2)),
        realizedPnl: Number((nextAcc.realizedPnl + netPnl).toFixed(2)),
        winCount: netPnl >= 0 ? nextAcc.winCount + 1 : nextAcc.winCount,
        lossCount: netPnl < 0 ? nextAcc.lossCount + 1 : nextAcc.lossCount,
        updatedAt: new Date().toISOString(),
      };
      toastQueue.push({
        msg: dt.guestPosClosedToast(pos.symbol, pos.id, dt.closeReasons[reason], netPnl),
        isErr: netPnl < 0,
      });
      return {
        ...pos,
        status: 'closed' as const,
        closeReason: reason,
        exitPrice: fillPrice,
        realizedPnl: netPnl,
        realizedR,
        roePercent,
        feePaid: Number((pos.feePaid + exitFee).toFixed(2)),
        closedAt: new Date().toISOString(),
      };
    });

    if (ordersChanged) setOrders(nextOrders);
    if (positionsChanged || newlyOpened.length > 0 || ordersChanged) {
      if (positionsChanged || newlyOpened.length > 0) setPositions(nextPositions);
      setAccount(nextAcc);
    }
    if (toastQueue.length > 0) {
      const first = toastQueue[0];
      showToast(first.msg, first.isErr);
    }
  }, [user, quotes, orders, positions, account, lang, dt]);

  // Fetch Demo Exchange state from server (or hydrate guest storage when signed out)
  const fetchDemoState = useCallback(async () => {
    if (!user) {
      const local = loadLocalDemoState();
      setAccount(local.account);
      setPositions(local.positions);
      setOrders(local.orders);
      return;
    }
    try {
      const token = await user.getIdToken();
      const qs = telegramChatId ? `?chatId=${encodeURIComponent(telegramChatId)}` : '';
      const res = await fetch(`/api/demo/state${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        account?: DemoAccountSummary;
        positions?: DemoPositionRecord[];
        orders?: DemoOrderRecord[];
      };
      if (data.account) setAccount(data.account);
      if (Array.isArray(data.positions) && !dragRef.current) {
        setPositions(data.positions);
        setPosEdits((prev) => {
          const next = { ...prev };
          for (const p of data.positions!) {
            if (!next[p.id]) {
              next[p.id] = {
                sl: p.stopLoss ? String(p.stopLoss) : '',
                tp: p.takeProfit ? String(p.takeProfit) : '',
                exit: p.exitTargetPrice ? String(p.exitTargetPrice) : '',
              };
            }
          }
          return next;
        });
      }
      if (Array.isArray(data.orders)) setOrders(data.orders);
    } catch {
      // keep silent during background polling
    }
  }, [user, telegramChatId]);

  useEffect(() => {
    void fetchDemoState();
    if (!user) return;
    const timer = window.setInterval(() => {
      void fetchDemoState();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [fetchDemoState, user]);

  // Fetch Candlestick Klines on initial symbol/interval load, and append tail candles every 30s without resetting zoom/pan
  const fetchKlines = useCallback(async () => {
    setChartLoading(true);
    setChartError(null);
    fittedKeyRef.current = '';
    setReplayIndex(null);
    setReplayPlaying(false);
    setReplayArmed(false);
    try {
      const res = await fetch(
        `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`
      );
      const data = (await res.json()) as {
        candles?: Array<{
          time: number;
          open: number;
          high: number;
          low: number;
          close: number;
          volume?: number;
        }>;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.candles)) {
        setChartError(data.error || 'Candlestick data unavailable for this pair.');
        setCandles([]);
        setVolumes([]);
        setLatestOhlc(null);
        return;
      }
      const validRows = data.candles.filter(
        (c) =>
          Number.isFinite(c.time) &&
          Number.isFinite(c.open) &&
          Number.isFinite(c.high) &&
          Number.isFinite(c.low) &&
          Number.isFinite(c.close)
      );
      const mapped: CandlestickData<Time>[] = validRows.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));
      const mappedVol: HistogramData<Time>[] = validRows.map((c) => ({
        time: c.time as Time,
        value: Number.isFinite(c.volume) ? Number(c.volume) : 0,
        color: c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
      }));
      setCandles(mapped);
      setVolumes(mappedVol);
      setHoveredOhlc(null);
      if (mapped.length > 0) {
        const last = mapped[mapped.length - 1];
        const lastVol = mappedVol[mappedVol.length - 1]?.value ?? 0;
        lastCandleRef.current = last;
        lastVolumeRef.current = lastVol;
        lastCandleKeyRef.current = `${symbol}_${interval}`;
        setLatestOhlc({
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          volume: lastVol,
        });
        setQuotes((prev) => ({ ...prev, [symbol]: last.close }));
      } else {
        lastCandleRef.current = null;
        lastVolumeRef.current = 0;
        lastCandleKeyRef.current = '';
        setLatestOhlc(null);
      }
    } catch {
      setChartError('Network error loading candles.');
    } finally {
      setChartLoading(false);
    }
  }, [symbol, interval]);

  const refreshTailKlines = useCallback(async () => {
    if (
      replayIndexRef.current !== null ||
      !seriesRef.current ||
      lastCandleKeyRef.current !== `${symbol}_${interval}` ||
      !lastCandleRef.current
    ) {
      return;
    }
    try {
      const res = await fetch(
        `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        candles?: Array<{
          time: number;
          open: number;
          high: number;
          low: number;
          close: number;
          volume?: number;
        }>;
      };
      if (!Array.isArray(data.candles) || data.candles.length === 0) return;
      if (lastCandleKeyRef.current !== `${symbol}_${interval}` || !seriesRef.current) return;

      const lastKnownTime = Number(lastCandleRef.current.time);
      const valid = data.candles.filter(
        (c) =>
          Number.isFinite(c.time) &&
          Number.isFinite(c.open) &&
          Number.isFinite(c.high) &&
          Number.isFinite(c.low) &&
          Number.isFinite(c.close) &&
          c.time >= lastKnownTime
      );
      if (valid.length === 0) return;

      for (const c of valid) {
        const bar: CandlestickData<Time> = {
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        };
        const volVal = Number.isFinite(c.volume) ? Number(c.volume) : 0;
        const volBar: HistogramData<Time> = {
          time: c.time as Time,
          value: volVal,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
        };
        try {
          seriesRef.current.update(bar);
          volumeSeriesRef.current?.update(volBar);
        } catch {
          // ignore transient bar collision
        }
        lastCandleRef.current = bar;
        lastVolumeRef.current = volVal;
        const curList = candlesRef.current;
        if (curList.length > 0 && Number(curList[curList.length - 1].time) === c.time) {
          candlesRef.current[curList.length - 1] = bar;
        } else {
          candlesRef.current = [...curList, bar];
        }
      }
      const newest = valid[valid.length - 1];
      const newestVol = Number.isFinite(newest.volume) ? Number(newest.volume) : lastVolumeRef.current;
      setLatestOhlc({
        open: newest.open,
        high: newest.high,
        low: newest.low,
        close: newest.close,
        volume: newestVol,
      });
      setQuotes((prev) => ({ ...prev, [symbol]: newest.close }));
      setOverlayTick((v) => v + 1);
    } catch {
      // ignore transient refresh failure
    }
  }, [symbol, interval]);

  useEffect(() => {
    void fetchKlines();
    const klineRefresh = window.setInterval(() => {
      void refreshTailKlines();
    }, 30000);
    return () => window.clearInterval(klineRefresh);
  }, [fetchKlines, refreshTailKlines]);

  // Poll Live Prices for active pair + all open position/order pairs every 4s
  const trackedSymbols = useMemo(() => {
    const s = new Set<string>([symbol]);
    for (const p of positions) {
      if (p.status === 'open') s.add(p.symbol);
    }
    for (const o of orders) {
      if (o.status === 'pending') s.add(o.symbol);
    }
    return Array.from(s);
  }, [symbol, positions, orders]);

  useEffect(() => {
    let active = true;
    const pollPrices = async () => {
      await Promise.all(
        trackedSymbols.map(async (sym) => {
          try {
            const r = await fetch(`/api/market/price?symbol=${encodeURIComponent(sym)}`);
            if (!r.ok) return;
            const d = (await r.json()) as { price?: number };
            if (!active || !d.price) return;
            setQuotes((prev) => ({ ...prev, [sym]: d.price! }));
            if (
              replayIndexRef.current === null &&
              sym === symbol &&
              seriesRef.current &&
              lastCandleRef.current &&
              lastCandleKeyRef.current === `${symbol}_${interval}`
            ) {
              const updated: CandlestickData<Time> = {
                ...lastCandleRef.current,
                high: Math.max(lastCandleRef.current.high, d.price),
                low: Math.min(lastCandleRef.current.low, d.price),
                close: d.price,
              };
              lastCandleRef.current = updated;
              try {
                seriesRef.current.update(updated);
                volumeSeriesRef.current?.update({
                  time: updated.time,
                  value: lastVolumeRef.current,
                  color:
                    updated.close >= updated.open
                      ? 'rgba(16, 185, 129, 0.45)'
                      : 'rgba(244, 63, 94, 0.45)',
                });
                setLatestOhlc({
                  open: updated.open,
                  high: updated.high,
                  low: updated.low,
                  close: updated.close,
                  volume: lastVolumeRef.current,
                });
              } catch {
                // ignore out-of-order tick during symbol/interval transition
              }
            }
          } catch {
            // ignore transient price poll error
          }
        })
      );
    };
    void pollPrices();
    const timer = window.setInterval(() => void pollPrices(), 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [trackedSymbols, symbol, interval]);

  // Initialize lightweight-charts instance
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 520,
      layout: {
        background: { type: ColorType.Solid, color: darkMode ? '#000000' : '#ffffff' },
        textColor: darkMode ? '#a1a1a1' : '#334155',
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
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });
    candleSeries.priceScale().applyOptions({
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
        top: 0.80,
        bottom: 0,
      },
    });

    chartRef.current = chart;
    seriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    indicatorHandlesRef.current = createEmptyIndicatorHandles();

    const bump = () => setOverlayTick((v) => v + 1);
    chart.timeScale().subscribeVisibleTimeRangeChange(bump);
    chart.timeScale().subscribeVisibleLogicalRangeChange(bump);

    const getOhlcvBars = (): OhlcvCandle[] => {
      const bars = candlesRef.current;
      const vols = volumesRef.current;
      const limit =
        replayIndexRef.current !== null
          ? Math.max(2, Math.min(bars.length, replayIndexRef.current + 1))
          : bars.length;
      const out: OhlcvCandle[] = [];
      for (let i = 0; i < limit; i++) {
        const b = bars[i];
        out.push({
          time: Number(b.time),
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: vols[i]?.value,
        });
      }
      return out;
    };

    const coordToTimeOrFuture = (x: number): number | null => {
      const direct = chart.timeScale().coordinateToTime(x);
      if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
      const logical = chart.timeScale().coordinateToLogical(x);
      const bars = candlesRef.current;
      const effLen =
        replayIndexRef.current !== null
          ? Math.max(2, Math.min(bars.length, replayIndexRef.current + 1))
          : bars.length;
      if (logical === null || !Number.isFinite(logical) || effLen === 0) return null;
      const lastTime = Number(bars[effLen - 1].time);
      const stepSec = barIntervalSeconds(intervalRef.current);
      return Math.round(lastTime + (logical - (effLen - 1)) * stepSec);
    };
    coordToTimeOrFutureRef.current = coordToTimeOrFuture;

    chart.subscribeCrosshairMove((param) => {
      if (param.point) {
        const cBar = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
        const vBar = param.seriesData.get(volumeSeries) as HistogramData<Time> | undefined;
        if (cBar && Number.isFinite(cBar.open)) {
          setHoveredOhlc({
            open: cBar.open,
            high: cBar.high,
            low: cBar.low,
            close: cBar.close,
            volume: vBar?.value,
          });
        } else {
          setHoveredOhlc(null);
        }
      } else {
        setHoveredOhlc(null);
      }

      const tool = activeToolRef.current;
      if (
        !param.point ||
        (tool !== 'line' && tool !== 'ruler' && tool !== 'rect' && tool !== 'fib')
      ) {
        setHoverPoint(null);
        return;
      }
      const p = candleSeries.coordinateToPrice(param.point.y);
      const tVal = coordToTimeOrFuture(param.point.x);
      if (p !== null && Number.isFinite(Number(p)) && tVal !== null) {
        const snapped = magnetEnabledRef.current
          ? snapPriceToNearestCandle(getOhlcvBars(), tVal, Number(p))
          : Number(p);
        setHoverPoint({ time: tVal, price: roundForAsset(snapped) });
      }
    });

    chart.subscribeClick((param) => {
      if (
        !param.point ||
        dragRef.current ||
        lastClickWasDragRef.current ||
        Date.now() - justDraggedAtRef.current < 200
      ) {
        return;
      }

      if (replayArmedRef.current && candlesRef.current.length > 5) {
        const clickedLog = chart.timeScale().coordinateToLogical(param.point.x);
        const rawIdx =
          clickedLog !== null && Number.isFinite(clickedLog)
            ? Math.round(Number(clickedLog))
            : Math.floor(candlesRef.current.length * 0.65);
        const clampedIdx = Math.max(5, Math.min(candlesRef.current.length - 2, rawIdx));
        setReplayIndex(clampedIdx);
        setReplayArmed(false);
        setReplayPlaying(false);
        return;
      }

      const tool = activeToolRef.current;
      if (tool === 'pointer') {
        setSelectedDraftId(null);
        return;
      }

      const rawPrice = candleSeries.coordinateToPrice(param.point.y);
      if (rawPrice === null || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) <= 0) return;
      const resolvedTime = coordToTimeOrFuture(param.point.x);
      const fallbackTime =
        candlesRef.current.length > 0
          ? Number(candlesRef.current[candlesRef.current.length - 1].time)
          : Math.floor(Date.now() / 1000);
      const clickedTime = resolvedTime !== null ? resolvedTime : fallbackTime;

      const clickedPrice = roundForAsset(
        magnetEnabledRef.current
          ? snapPriceToNearestCandle(getOhlcvBars(), clickedTime, Number(rawPrice))
          : Number(rawPrice)
      );

      if (tool === 'long' || tool === 'short') {
        const dir = tool === 'long' ? 'LONG' : 'SHORT';
        const sl = roundForAsset(dir === 'LONG' ? clickedPrice * 0.985 : clickedPrice * 1.015);
        const tp = roundForAsset(dir === 'LONG' ? clickedPrice * 1.03 : clickedPrice * 0.97);
        const stepSec = barIntervalSeconds(intervalRef.current);
        const newId = `box-${Date.now()}-${makeShortId()}`;
        const curSym = symbolRef.current;
        const newBox: DraftPositionBox = {
          id: newId,
          direction: dir,
          entryPrice: clickedPrice,
          stopLoss: sl,
          takeProfit: tp,
          startTime: clickedTime,
          endTime: clickedTime + stepSec * 22,
        };
        setDraftBoxesMap((prev) => ({
          ...prev,
          [curSym]: [...(prev[curSym] || []), newBox],
        }));
        setSelectedDraftId(newId);
        setDirection(dir);
        setSlInput(String(sl));
        setTpInput(String(tp));
        if (orderTypeRef.current !== 'MARKET') {
          setTriggerPriceInput(String(clickedPrice));
        }
        setActiveTool('pointer');
        return;
      }

      if (tool === 'hline') {
        const curSym = symbolRef.current;
        const newDraw: SavedDrawing = {
          id: `dr-${Date.now()}`,
          kind: 'hline',
          price: clickedPrice,
        };
        setDrawingsMap((prev) => ({
          ...prev,
          [curSym]: [...(prev[curSym] || []), newDraw],
        }));
        setActiveTool('pointer');
        return;
      }

      if (tool === 'line' || tool === 'ruler' || tool === 'rect' || tool === 'fib') {
        const first = pendingPointRef.current;
        if (!first) {
          setPendingFirstPoint({ time: clickedTime, price: clickedPrice });
        } else {
          const curSym = symbolRef.current;
          const newDraw: SavedDrawing = {
            id: `dr-${Date.now()}`,
            kind: tool,
            p1: first,
            p2: { time: clickedTime, price: clickedPrice },
          };
          setDrawingsMap((prev) => ({
            ...prev,
            [curSym]: [...(prev[curSym] || []), newDraw],
          }));
          setPendingFirstPoint(null);
          setHoverPoint(null);
          setActiveTool('pointer');
        }
      }
    });

    const ro = new ResizeObserver(() => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
        bump();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleTimeRangeChange(bump);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(bump);
      clearManagedIndicators(chart, indicatorHandlesRef.current);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      orderPriceLinesRef.current = [];
    };
  }, [darkMode]);

  const displayedCandleSlice = useMemo(() => {
    if (replayIndex === null) return candles;
    return candles.slice(0, Math.max(2, Math.min(candles.length, replayIndex + 1)));
  }, [candles, replayIndex]);

  const displayedVolumeSlice = useMemo(() => {
    if (replayIndex === null) return volumes;
    return volumes.slice(0, Math.max(2, Math.min(volumes.length, replayIndex + 1)));
  }, [volumes, replayIndex]);

  // Apply candles + multi-pane indicators into series
  useEffect(() => {
    if (!seriesRef.current || !chartRef.current) return;
    try {
      let precision = 2;
      if (displayedCandleSlice.length > 0) {
        const lastClose = displayedCandleSlice[displayedCandleSlice.length - 1].close;
        const pf = getPricePrecision(lastClose);
        precision = pf.precision;
        seriesRef.current.applyOptions({
          priceFormat: {
            type: 'price',
            precision: pf.precision,
            minMove: pf.minMove,
          },
        });
      }
      seriesRef.current.setData(displayedCandleSlice);
      volumeSeriesRef.current?.setData(displayedVolumeSlice);

      const ohlcvBars: OhlcvCandle[] = displayedCandleSlice.map((c, idx) => ({
        time: Number(c.time),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: displayedVolumeSlice[idx]?.value,
      }));
      const snap = syncChartIndicators(
        chartRef.current,
        ohlcvBars,
        activeIndicators,
        indicatorHandlesRef.current,
        precision,
        indicatorSettings
      );
      setIndicatorSnap(snap);

      if (replayIndex !== null && displayedCandleSlice.length > 0) {
        const last = displayedCandleSlice[displayedCandleSlice.length - 1];
        setLatestOhlc({
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          volume: displayedVolumeSlice[displayedVolumeSlice.length - 1]?.value,
        });
      }

      const curKey = `${symbol}_${interval}`;
      if (displayedCandleSlice.length > 0 && fittedKeyRef.current !== curKey) {
        fittedKeyRef.current = curKey;
        chartRef.current.timeScale().fitContent();
      }
      setOverlayTick((v) => v + 1);
    } catch {
      // ignore transient chart update error
    }
  }, [displayedCandleSlice, displayedVolumeSlice, activeIndicators, indicatorSettings, symbol, interval, replayIndex]);

  // Auto-advance Bar Replay playback
  useEffect(() => {
    if (replayIndex === null || !replayPlaying) return;
    if (replayIndex >= candles.length - 1) {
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
  }, [replayIndex, replayPlaying, replaySpeed, candles.length]);

  // Draw pending order dashed price lines + right-axis price tags for open positions
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    for (const pl of orderPriceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // already removed
      }
    }
    orderPriceLinesRef.current = [];

    const symOrders = orders.filter((o) => o.symbol === symbol && o.status === 'pending');
    for (const o of symOrders) {
      const col =
        o.orderType === 'STOP_BUY'
          ? '#10b981'
          : o.orderType === 'STOP_SELL'
          ? '#f43f5e'
          : '#f59e0b';
      const line = series.createPriceLine({
        price: o.triggerPrice,
        color: col,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${o.orderType} (${o.direction})`,
      });
      orderPriceLinesRef.current.push(line);
    }

    const symOpenPositions = positions.filter((p) => p.symbol === symbol && p.status === 'open');
    for (const p of symOpenPositions) {
      orderPriceLinesRef.current.push(
        series.createPriceLine({
          price: p.entryPrice,
          color: '#0ea5e9',
          lineWidth: 1,
          lineVisible: false,
          axisLabelVisible: true,
          title: p.direction,
        })
      );
      if (p.takeProfit !== undefined) {
        orderPriceLinesRef.current.push(
          series.createPriceLine({
            price: p.takeProfit,
            color: '#10b981',
            lineWidth: 1,
            lineVisible: false,
            axisLabelVisible: true,
            title: 'TP',
          })
        );
      }
      if (p.stopLoss !== undefined) {
        orderPriceLinesRef.current.push(
          series.createPriceLine({
            price: p.stopLoss,
            color: '#f43f5e',
            lineWidth: 1,
            lineVisible: false,
            axisLabelVisible: true,
            title: 'SL',
          })
        );
      }
    }
  }, [orders, positions, symbol, candles]);

  // Persist SL/TP update helper (works in both authenticated & guest local modes)
  const patchPositionLevels = useCallback(
    async (
      posId: string,
      patch: { stopLoss?: number | null; takeProfit?: number | null; exitTargetPrice?: number | null },
      notifyTelegram = false
    ) => {
      if (!user) {
        const target = positionsRef.current.find((p) => p.id === posId);
        if (!target) return;
        const nextSl =
          patch.stopLoss === null ? undefined : patch.stopLoss !== undefined ? patch.stopLoss : target.stopLoss;
        const nextTp =
          patch.takeProfit === null ? undefined : patch.takeProfit !== undefined ? patch.takeProfit : target.takeProfit;
        const nextExit =
          patch.exitTargetPrice === null
            ? undefined
            : patch.exitTargetPrice !== undefined
            ? patch.exitTargetPrice
            : target.exitTargetPrice;

        if (nextSl !== undefined && (!Number.isFinite(nextSl) || nextSl <= 0 || (target.direction === 'LONG' ? nextSl >= target.entryPrice : nextSl <= target.entryPrice))) {
          showToast(lang === 'fa' ? 'حد ضرر در جهت اشتباه قیمت ورود است.' : 'Invalid Stop Loss side.', true);
          void fetchDemoState();
          return;
        }
        if (nextTp !== undefined && (!Number.isFinite(nextTp) || nextTp <= 0 || (target.direction === 'LONG' ? nextTp <= target.entryPrice : nextTp >= target.entryPrice))) {
          showToast(lang === 'fa' ? 'حد سود در جهت اشتباه قیمت ورود است.' : 'Invalid Take Profit side.', true);
          void fetchDemoState();
          return;
        }
        const refExitBase = quotes[target.symbol] ?? target.entryPrice;
        const updatedPos: DemoPositionRecord = {
          ...target,
          stopLoss: nextSl,
          takeProfit: nextTp,
          exitTargetPrice: nextExit,
          exitTargetCondition:
            nextExit !== undefined ? (nextExit >= refExitBase ? 'above' : 'below') : undefined,
        };
        setPositions((prev) => prev.map((p) => (p.id === posId ? updatedPos : p)));
        setPosEdits((prev) => ({
          ...prev,
          [posId]: {
            sl: nextSl ? String(nextSl) : '',
            tp: nextTp ? String(nextTp) : '',
            exit: nextExit ? String(nextExit) : '',
          },
        }));
        showToast(lang === 'fa' ? `سطوح SL/TP پوزیشن #${posId} ذخیره شد.` : `Updated levels for #${posId}.`);
        return;
      }

      setBusyPosId(posId);
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/demo/positions/${encodeURIComponent(posId)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...patch, notifyTelegram }),
        });
        const data = (await res.json()) as { position?: DemoPositionRecord; error?: string };
        if (!res.ok || !data.position) {
          showToast(data.error || 'Failed to update SL/TP.', true);
          void fetchDemoState();
          return;
        }
        setPositions((prev) => prev.map((p) => (p.id === posId ? data.position! : p)));
        setPosEdits((prev) => ({
          ...prev,
          [posId]: {
            sl: data.position!.stopLoss ? String(data.position!.stopLoss) : '',
            tp: data.position!.takeProfit ? String(data.position!.takeProfit) : '',
            exit: data.position!.exitTargetPrice ? String(data.position!.exitTargetPrice) : '',
          },
        }));
        showToast(
          lang === 'fa'
            ? `سطوح SL/TP پوزیشن #${posId} به‌روزرسانی شد.`
            : `Updated levels for #${posId}.`
        );
      } catch {
        showToast('Network error updating SL/TP.', true);
      } finally {
        setBusyPosId(null);
      }
    },
    [user, fetchDemoState, lang]
  );

  // Global pointer drag handling for chart SL / TP / Entry handles
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const el = chartContainerRef.current;
      const series = seriesRef.current;
      if (!drag || !el || !series) return;

      if (Math.abs(e.clientY - drag.startY) > 4) {
        drag.moved = true;
      }

      const rect = el.getBoundingClientRect();

      if (drag.target === 'draft' && drag.draftId && (drag.field === 'spanLeft' || drag.field === 'spanRight')) {
        const x = Math.max(4, Math.min(rect.width - 88, e.clientX - rect.left));
        const resolvedTime = coordToTimeOrFutureRef.current?.(x);
        if (resolvedTime === null || resolvedTime === undefined) return;
        const stepSec = barIntervalSeconds(intervalRef.current);
        const curSym = symbolRef.current;
        setDraftBoxesMap((prev) => ({
          ...prev,
          [curSym]: (prev[curSym] || []).map((b) => {
            if (b.id !== drag.draftId) return b;
            if (drag.field === 'spanLeft') {
              return { ...b, startTime: Math.min(resolvedTime, b.endTime - stepSec * 3) };
            }
            return { ...b, endTime: Math.max(resolvedTime, b.startTime + stepSec * 3) };
          }),
        }));
        setOverlayTick((v) => v + 1);
        return;
      }

      const y = Math.max(8, Math.min(rect.height - 24, e.clientY - rect.top));
      const rawPrice = series.coordinateToPrice(y);
      if (rawPrice === null || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) <= 0) return;
      const snapped = roundForAsset(Number(rawPrice));

      if (drag.target === 'draft' && drag.draftId) {
        const curSym = symbolRef.current;
        setDraftBoxesMap((prev) => ({
          ...prev,
          [curSym]: (prev[curSym] || []).map((b) => {
            if (b.id !== drag.draftId) return b;
            if (drag.field === 'entry') {
              const clamped =
                b.direction === 'LONG'
                  ? Math.min(b.takeProfit * 0.999, Math.max(b.stopLoss * 1.001, snapped))
                  : Math.max(b.takeProfit * 1.001, Math.min(b.stopLoss * 0.999, snapped));
              return { ...b, entryPrice: roundForAsset(clamped) };
            }
            if (drag.field === 'sl') {
              if (b.direction === 'LONG' && snapped >= b.entryPrice) return b;
              if (b.direction === 'SHORT' && snapped <= b.entryPrice) return b;
              setSlInput(String(snapped));
              return { ...b, stopLoss: snapped };
            }
            if (drag.field === 'tp') {
              if (b.direction === 'LONG' && snapped <= b.entryPrice) return b;
              if (b.direction === 'SHORT' && snapped >= b.entryPrice) return b;
              setTpInput(String(snapped));
              return { ...b, takeProfit: snapped };
            }
            return b;
          }),
        }));
      } else {
        const currentPos = positionsRef.current.find((p) => p.id === drag.target);
        if (!currentPos) return;

        if (drag.field === 'sl') {
          const valid =
            currentPos.direction === 'LONG'
              ? snapped < currentPos.entryPrice
              : snapped > currentPos.entryPrice;
          if (!valid) return;
          drag.lastValidPrice = snapped;
          const nextPositions = positionsRef.current.map((p) =>
            p.id === drag.target ? { ...p, stopLoss: snapped } : p
          );
          positionsRef.current = nextPositions;
          setPositions(nextPositions);
          setPosEdits((prev) => {
            const cur = prev[currentPos.id] || {
              sl: '',
              tp: currentPos.takeProfit ? String(currentPos.takeProfit) : '',
              exit: '',
            };
            return { ...prev, [currentPos.id]: { ...cur, sl: String(snapped) } };
          });
        } else if (drag.field === 'tp') {
          const valid =
            currentPos.direction === 'LONG'
              ? snapped > currentPos.entryPrice
              : snapped < currentPos.entryPrice;
          if (!valid) return;
          drag.lastValidPrice = snapped;
          const nextPositions = positionsRef.current.map((p) =>
            p.id === drag.target ? { ...p, takeProfit: snapped } : p
          );
          positionsRef.current = nextPositions;
          setPositions(nextPositions);
          setPosEdits((prev) => {
            const cur = prev[currentPos.id] || {
              sl: currentPos.stopLoss ? String(currentPos.stopLoss) : '',
              tp: '',
              exit: '',
            };
            return { ...prev, [currentPos.id]: { ...cur, tp: String(snapped) } };
          });
        }
      }
      setOverlayTick((v) => v + 1);
    };

    const onPointerUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      justDraggedAtRef.current = Date.now();
      chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });

      if (drag.target !== 'draft') {
        const updated = positionsRef.current.find((p) => p.id === drag.target);
        if (!updated) return;

        // If user clicked TP/SL handle on the LONG/SHORT badge without dragging when unset, place a default level
        if (!drag.moved && !drag.hadInitial && (drag.field === 'tp' || drag.field === 'sl')) {
          const defaultPrice =
            drag.field === 'tp'
              ? roundForAsset(
                  updated.direction === 'LONG'
                    ? updated.entryPrice * 1.02
                    : Math.max(0.0001, updated.entryPrice * 0.98)
                )
              : roundForAsset(
                  updated.direction === 'LONG'
                    ? Math.max(0.0001, updated.entryPrice * 0.99)
                    : updated.entryPrice * 1.01
                );

          const nextPos: DemoPositionRecord =
            drag.field === 'tp'
              ? { ...updated, takeProfit: defaultPrice }
              : { ...updated, stopLoss: defaultPrice };

          const nextPositions = positionsRef.current.map((p) =>
            p.id === updated.id ? nextPos : p
          );
          positionsRef.current = nextPositions;
          setPositions(nextPositions);
          setPosEdits((prev) => {
            const cur = prev[updated.id] || {
              sl: updated.stopLoss ? String(updated.stopLoss) : '',
              tp: updated.takeProfit ? String(updated.takeProfit) : '',
              exit: '',
            };
            return {
              ...prev,
              [updated.id]:
                drag.field === 'tp'
                  ? { ...cur, tp: String(defaultPrice) }
                  : { ...cur, sl: String(defaultPrice) },
            };
          });
          setOverlayTick((v) => v + 1);
          void patchPositionLevels(
            updated.id,
            {
              stopLoss: nextPos.stopLoss ?? null,
              takeProfit: nextPos.takeProfit ?? null,
            },
            true
          );
          return;
        }

        if (drag.lastValidPrice !== undefined) {
          void patchPositionLevels(
            updated.id,
            {
              stopLoss: updated.stopLoss ?? null,
              takeProfit: updated.takeProfit ?? null,
            },
            true
          );
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [patchPositionLevels]);

  const startHandleDrag = (
    target: 'draft' | string,
    field: 'entry' | 'sl' | 'tp' | 'exit' | 'spanLeft' | 'spanRight',
    e: React.PointerEvent,
    hadInitial = true,
    draftId?: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (draftId) setSelectedDraftId(draftId);
    dragRef.current = {
      target,
      draftId,
      field,
      startY: e.clientY,
      moved: false,
      hadInitial,
    };
    chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
  };

  // Derived pixel positions for chart overlays
  const chartDims = useMemo(() => {
    const w = chartContainerRef.current?.clientWidth || 720;
    return { w, h: 520 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayTick, candles, symbol]);

  const openPositions = useMemo(() => positions.filter((p) => p.status === 'open'), [positions]);
  const closedPositions = useMemo(() => positions.filter((p) => p.status === 'closed'), [positions]);
  const pendingOrders = useMemo(() => orders.filter((o) => o.status === 'pending'), [orders]);

  const timeToX = useCallback((unixTime: number): number | null => {
    const chart = chartRef.current;
    if (!chart) return null;
    const direct = chart.timeScale().timeToCoordinate(unixTime as Time);
    if (direct !== null && Number.isFinite(direct)) return direct;
    const bars = candlesRef.current;
    if (bars.length === 0) return null;
    const lastTime = Number(bars[bars.length - 1].time);
    const stepSec = barIntervalSeconds(intervalRef.current);
    const logical = (bars.length - 1) + (unixTime - lastTime) / stepSec;
    const approx = chart
      .timeScale()
      .logicalToCoordinate(
        logical as unknown as Parameters<ReturnType<typeof chart.timeScale>['logicalToCoordinate']>[0]
      );
    return approx !== null && Number.isFinite(approx) ? approx : null;
  }, []);

  const openCoordsList: PositionPixelCoords[] = useMemo(() => {
    const series = seriesRef.current;
    if (!series) return [];
    const plotRight = Math.max(240, chartDims.w - 84);
    const sameSym = openPositions.filter((p) => p.symbol === symbol);
    return sameSym.map((p) => ({
      id: p.id,
      yEntry: series.priceToCoordinate(p.entryPrice),
      ySl: p.stopLoss ? series.priceToCoordinate(p.stopLoss) : null,
      yTp: p.takeProfit ? series.priceToCoordinate(p.takeProfit) : null,
      yExit: p.exitTargetPrice ? series.priceToCoordinate(p.exitTargetPrice) : null,
      xLeft: 0,
      xRight: plotRight,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPositions, symbol, overlayTick, candles, chartDims.w]);

  const draftCoordsList: PositionPixelCoords[] = useMemo(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || currentDraftBoxes.length === 0) return [];
    const plotWidth = Math.max(200, chartDims.w - 84);
    const out: PositionPixelCoords[] = [];

    for (const box of currentDraftBoxes) {
      const yEntry = series.priceToCoordinate(box.entryPrice);
      const ySl = series.priceToCoordinate(box.stopLoss);
      const yTp = series.priceToCoordinate(box.takeProfit);
      const rawLeft = timeToX(box.startTime);
      const rawRight = timeToX(box.endTime);

      if (rawLeft === null && rawRight === null) {
        const bars = candlesRef.current;
        const visRange = chart.timeScale().getVisibleLogicalRange();
        if (bars.length === 0 || !visRange) continue;
        const lastTime = Number(bars[bars.length - 1].time);
        const stepSec = barIntervalSeconds(intervalRef.current);
        const startLogical = (bars.length - 1) + (box.startTime - lastTime) / stepSec;
        const endLogical = (bars.length - 1) + (box.endTime - lastTime) / stepSec;
        if (endLogical < visRange.from || startLogical > visRange.to) continue;
      }

      const xLeft = rawLeft !== null ? rawLeft : 0;
      const xRightRaw = rawRight !== null ? rawRight : xLeft + 180;
      const xRight = Math.max(xLeft + 115, xRightRaw);
      if (xRight < 0 || xLeft > plotWidth) continue;

      out.push({
        id: box.id,
        yEntry,
        ySl,
        yTp,
        yExit: null,
        xLeft,
        xRight,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDraftBoxes, overlayTick, candles, chartDims.w, timeToX]);

  const currentDrawings = useMemo(() => drawingsMap[symbol] || [], [drawingsMap, symbol]);

  // Account KPI Summary
  const accountMetrics = useMemo(() => {
    const marginUsed =
      openPositions.reduce((s, p) => s + p.margin, 0) +
      pendingOrders.reduce((s, o) => s + o.margin, 0);
    const unrealizedPnl = openPositions.reduce((s, p) => {
      const lp = quotes[p.symbol] ?? p.entryPrice;
      const pnl =
        p.direction === 'LONG' ? (lp - p.entryPrice) * p.qty : (p.entryPrice - lp) * p.qty;
      return s + pnl;
    }, 0);
    const totalEquity = account.balance + marginUsed + unrealizedPnl;
    return { marginUsed, unrealizedPnl, totalEquity };
  }, [account.balance, openPositions, pendingOrders, quotes]);

  // Order ticket calculated preview
  const ticketPreview = useMemo(() => {
    const effDir: 'LONG' | 'SHORT' =
      orderType === 'STOP_BUY' ? 'LONG' : orderType === 'STOP_SELL' ? 'SHORT' : direction;
    const margin = parseLocaleNumber(marginInput);
    const levNum = parseLocaleNumber(leverageInput);
    const leverage = Math.max(1, Math.min(125, Math.round(Number.isFinite(levNum) ? levNum : 10)));
    const trigNum = parseLocaleNumber(triggerPriceInput);
    const entryRef =
      orderType === 'MARKET'
        ? livePrice || 0
        : (Number.isFinite(trigNum) && trigNum > 0 ? trigNum : livePrice || 0);
    const notional = Number.isFinite(margin) && margin > 0 ? margin * leverage : 0;
    const estFee = notional * 0.0004;
    const liqFactor = 0.9 / leverage;
    const liqPrice =
      entryRef > 0
        ? effDir === 'LONG'
          ? entryRef * Math.max(0.01, 1 - liqFactor)
          : entryRef * (1 + liqFactor)
        : 0;
    const slParsed = parseLocaleNumber(slInput);
    const tpParsed = parseLocaleNumber(tpInput);
    const sl = Number.isFinite(slParsed) && slParsed > 0 ? slParsed : undefined;
    const tp = Number.isFinite(tpParsed) && tpParsed > 0 ? tpParsed : undefined;
    const plannedRR = entryRef > 0 ? computePlannedRR(effDir, entryRef, sl, tp) : 0;
    return { effDir, margin, leverage, entryRef, notional, estFee, liqPrice, plannedRR };
  }, [orderType, direction, marginInput, leverageInput, triggerPriceInput, livePrice, slInput, tpInput]);

  // Actions
  const handleSelectDirection = (nextDir: 'LONG' | 'SHORT') => {
    setDirection(nextDir);
    if (orderType === 'STOP_SELL' && nextDir === 'LONG') {
      setOrderType('STOP_BUY');
    } else if (orderType === 'STOP_BUY' && nextDir === 'SHORT') {
      setOrderType('STOP_SELL');
    }

    const entry = ticketPreview.entryRef || livePrice || candlesRef.current.at(-1)?.close || 0;
    const curSl = parseLocaleNumber(slInput);
    const curTp = parseLocaleNumber(tpInput);

    if (entry > 0) {
      if (Number.isFinite(curSl) && curSl > 0) {
        const wrongSlSide = (nextDir === 'LONG' && curSl >= entry) || (nextDir === 'SHORT' && curSl <= entry);
        if (wrongSlSide) {
          const distRatio = Math.min(0.45, Math.abs(curSl - entry) / entry);
          const nextSl = roundForAsset(nextDir === 'LONG' ? entry * (1 - distRatio) : entry * (1 + distRatio));
          setSlInput(String(nextSl));
        }
      }
      if (Number.isFinite(curTp) && curTp > 0) {
        const wrongTpSide = (nextDir === 'LONG' && curTp <= entry) || (nextDir === 'SHORT' && curTp >= entry);
        if (wrongTpSide) {
          const distRatio = Math.min(2, Math.abs(curTp - entry) / entry);
          const nextTp = roundForAsset(
            nextDir === 'LONG' ? entry * (1 + distRatio) : Math.max(0.0001, entry * (1 - distRatio))
          );
          setTpInput(String(nextTp));
        }
      }
    }

    if (selectedDraft) {
      const boxEntry = selectedDraft.entryPrice;
      const slDist = Math.abs(boxEntry - selectedDraft.stopLoss) || boxEntry * 0.015;
      const tpDist = Math.abs(selectedDraft.takeProfit - boxEntry) || boxEntry * 0.03;
      const flippedSl = roundForAsset(nextDir === 'LONG' ? Math.max(0.0001, boxEntry - slDist) : boxEntry + slDist);
      const flippedTp = roundForAsset(nextDir === 'LONG' ? boxEntry + tpDist : Math.max(0.0001, boxEntry - tpDist));
      setDraftBoxesMap((prev) => ({
        ...prev,
        [symbol]: (prev[symbol] || []).map((b) =>
          b.id === selectedDraft.id
            ? { ...b, direction: nextDir, stopLoss: flippedSl, takeProfit: flippedTp }
            : b
        ),
      }));
      setSlInput(String(flippedSl));
      setTpInput(String(flippedTp));
    }
  };

  const handleSelectOrderType = (nextType: DemoOrderType) => {
    setOrderType(nextType);
    if (nextType === 'STOP_BUY') handleSelectDirection('LONG');
    if (nextType === 'STOP_SELL') handleSelectDirection('SHORT');
    if (nextType !== 'MARKET' && !triggerPriceInput && livePrice) {
      setTriggerPriceInput(String(livePrice));
    }
  };

  const handleActivateTool = (id: DemoDrawingTool) => {
    setReplayArmed(false);
    setPendingFirstPoint(null);
    setHoverPoint(null);
    if (id === 'long' || id === 'short') {
      if (activeTool === id) {
        setActiveTool('pointer');
        return;
      }
      const nextDir: 'LONG' | 'SHORT' = id === 'long' ? 'LONG' : 'SHORT';
      setDirection(nextDir);
      if (orderType === 'STOP_SELL' && nextDir === 'LONG') setOrderType('STOP_BUY');
      if (orderType === 'STOP_BUY' && nextDir === 'SHORT') setOrderType('STOP_SELL');
      setActiveTool(id);
      return;
    }
    setActiveTool((prev) => (prev === id && id !== 'pointer' ? 'pointer' : id));
  };

  const applyQuickRR = (ratio: number) => {
    const entry = ticketPreview.entryRef;
    const sl = parseLocaleNumber(slInput);
    if (!Number.isFinite(entry) || entry <= 0) return;
    const slValid =
      Number.isFinite(sl) &&
      sl > 0 &&
      (ticketPreview.effDir === 'LONG' ? sl < entry : sl > entry);
    const effSl = slValid
      ? sl
      : roundForAsset(ticketPreview.effDir === 'LONG' ? entry * 0.985 : entry * 1.015);
    setSlInput(String(effSl));
    const dist = Math.abs(entry - effSl);
    const tp = roundForAsset(
      ticketPreview.effDir === 'LONG' ? entry + dist * ratio : Math.max(0.0001, entry - dist * ratio)
    );
    setTpInput(String(tp));
  };

  const resolveMarketPriceForOrder = async (sym: string): Promise<number | null> => {
    if (quotes[sym] && Number.isFinite(quotes[sym]) && quotes[sym] > 0) return quotes[sym];
    try {
      const res = await fetch(`/api/market/price?symbol=${encodeURIComponent(sym)}`);
      if (res.ok) {
        const d = (await res.json()) as { price?: number };
        if (d.price && Number.isFinite(d.price) && d.price > 0) {
          setQuotes((prev) => ({ ...prev, [sym]: d.price! }));
          return d.price;
        }
      }
    } catch {
      // ignore
    }
    const lastClose = candlesRef.current.at(-1)?.close;
    return lastClose && Number.isFinite(lastClose) && lastClose > 0 ? lastClose : null;
  };

  const handlePlaceOrder = async (
    e?: React.FormEvent,
    overrideBox?: DraftPositionBox,
    overrideMode?: 'market' | 'pending'
  ) => {
    e?.preventDefault();

    const bodyMargin = parseLocaleNumber(marginInput);
    const levParsed = parseLocaleNumber(leverageInput);
    const bodyLev = Math.max(1, Math.min(125, Math.round(Number.isFinite(levParsed) ? levParsed : 10)));

    if (!Number.isFinite(bodyMargin) || bodyMargin <= 0) {
      showToast(
        lang === 'fa' ? 'لطفاً مقدار مارجین معتبر بزرگ‌تر از صفر وارد کنید.' : 'Please enter a valid positive margin.',
        true
      );
      return;
    }

    setSubmittingOrder(true);
    try {
      const curLive = await resolveMarketPriceForOrder(symbol);
      if (!curLive) {
        showToast(
          lang === 'fa' ? `قیمت لحظه‌ای برای ${symbol} دریافت نشد.` : `Live price unavailable for ${symbol}.`,
          true
        );
        return;
      }

      const bodyDir = overrideBox ? overrideBox.direction : ticketPreview.effDir;
      let bodyType: DemoOrderType = overrideBox ? 'MARKET' : orderType;
      let bodyTrig: number | undefined =
        bodyType === 'MARKET' ? undefined : parseLocaleNumber(triggerPriceInput);

      let bodySl: number | undefined;
      let bodyTp: number | undefined;

      if (overrideBox) {
        if (overrideMode === 'pending') {
          const boxEntry = overrideBox.entryPrice;
          if (bodyDir === 'LONG') {
            bodyType = boxEntry < curLive ? 'LIMIT' : 'STOP_BUY';
          } else {
            bodyType = boxEntry > curLive ? 'LIMIT' : 'STOP_SELL';
          }
          bodyTrig = boxEntry;
          bodySl = overrideBox.stopLoss;
          bodyTp = overrideBox.takeProfit;
        } else {
          // Market execution from chart box: preserve SL/TP if valid for curLive, otherwise scale percentages relative to curLive
          bodyType = 'MARKET';
          const slWrong =
            bodyDir === 'LONG' ? overrideBox.stopLoss >= curLive : overrideBox.stopLoss <= curLive;
          const tpWrong =
            bodyDir === 'LONG' ? overrideBox.takeProfit <= curLive : overrideBox.takeProfit >= curLive;
          const slRatio = Math.min(
            0.45,
            Math.max(0.002, Math.abs(overrideBox.entryPrice - overrideBox.stopLoss) / Math.max(0.0001, overrideBox.entryPrice))
          );
          const tpRatio = Math.min(
            2,
            Math.max(0.004, Math.abs(overrideBox.takeProfit - overrideBox.entryPrice) / Math.max(0.0001, overrideBox.entryPrice))
          );
          bodySl = slWrong
            ? roundForAsset(bodyDir === 'LONG' ? curLive * (1 - slRatio) : curLive * (1 + slRatio))
            : overrideBox.stopLoss;
          bodyTp = tpWrong
            ? roundForAsset(bodyDir === 'LONG' ? curLive * (1 + tpRatio) : Math.max(0.0001, curLive * (1 - tpRatio)))
            : overrideBox.takeProfit;
        }
      } else {
        const slNum = parseLocaleNumber(slInput);
        const tpNum = parseLocaleNumber(tpInput);
        bodySl = Number.isFinite(slNum) && slNum > 0 ? slNum : undefined;
        bodyTp = Number.isFinite(tpNum) && tpNum > 0 ? tpNum : undefined;
        if (bodyType !== 'MARKET' && (!bodyTrig || !Number.isFinite(bodyTrig) || bodyTrig <= 0)) {
          bodyTrig = curLive;
          setTriggerPriceInput(String(curLive));
        }
      }

      const bodyExit = undefined;

      const shouldFillNow =
        bodyType === 'MARKET' ||
        (bodyType === 'LIMIT' &&
          ((bodyDir === 'LONG' && curLive <= bodyTrig!) ||
            (bodyDir === 'SHORT' && curLive >= bodyTrig!))) ||
        (bodyType === 'STOP_BUY' && curLive >= bodyTrig!) ||
        (bodyType === 'STOP_SELL' && curLive <= bodyTrig!);

      const refPrice = shouldFillNow ? curLive : bodyTrig!;
      if (bodySl !== undefined) {
        if ((bodyDir === 'LONG' && bodySl >= refPrice) || (bodyDir === 'SHORT' && bodySl <= refPrice)) {
          showToast(
            lang === 'fa'
              ? `حد ضرر (${bodySl}) برای پوزیشن ${bodyDir} باید ${bodyDir === 'LONG' ? 'کمتر' : 'بیشتر'} از قیمت ورود (${fmtPrice(refPrice)}) باشد.`
              : `Stop Loss must be ${bodyDir === 'LONG' ? 'below' : 'above'} entry price ($${fmtPrice(refPrice)}).`,
            true
          );
          return;
        }
      }
      if (bodyTp !== undefined) {
        if ((bodyDir === 'LONG' && bodyTp <= refPrice) || (bodyDir === 'SHORT' && bodyTp >= refPrice)) {
          showToast(
            lang === 'fa'
              ? `حد سود (${bodyTp}) برای پوزیشن ${bodyDir} باید ${bodyDir === 'LONG' ? 'بیشتر' : 'کمتر'} از قیمت ورود (${fmtPrice(refPrice)}) باشد.`
              : `Take Profit must be ${bodyDir === 'LONG' ? 'above' : 'below'} entry price ($${fmtPrice(refPrice)}).`,
            true
          );
          return;
        }
      }

      // Guest / Local Demo Execution Path (no Google Sign-In required)
      if (!user) {
        const notional = Number((bodyMargin * bodyLev).toFixed(2));
        const fee = Number((notional * 0.0004).toFixed(2));
        const totalCost = bodyMargin + fee;
        if (account.balance + 0.01 < totalCost) {
          showToast(
            lang === 'fa'
              ? `موجودی دمو کافی نیست (موجود: $${account.balance.toFixed(2)}، موردنیاز: $${totalCost.toFixed(2)}).`
              : `Insufficient demo balance ($${account.balance.toFixed(2)}).`,
            true
          );
          return;
        }

        const nextAcc: DemoAccountSummary = {
          ...account,
          balance: Number(Math.max(0, account.balance - totalCost).toFixed(2)),
          updatedAt: new Date().toISOString(),
        };
        setAccount(nextAcc);

        if (shouldFillNow) {
          const newPos: DemoPositionRecord = {
            id: makeShortId(),
            symbol,
            direction: bodyDir,
            orderType: bodyType,
            entryPrice: curLive,
            margin: Number(bodyMargin.toFixed(2)),
            leverage: bodyLev,
            notional,
            qty: Number((notional / curLive).toFixed(6)),
            stopLoss: bodySl,
            takeProfit: bodyTp,
            exitTargetPrice: bodyExit,
            exitTargetCondition:
              bodyExit !== undefined ? (bodyExit >= curLive ? 'above' : 'below') : undefined,
            liquidationPrice: computeLiqPriceLocal(bodyDir, curLive, bodyLev),
            feePaid: fee,
            status: 'open',
            source: 'web',
            openedAt: new Date().toISOString(),
          };
          setPositions((prev) => [newPos, ...prev]);
          setPosEdits((prev) => ({
            ...prev,
            [newPos.id]: {
              sl: newPos.stopLoss ? String(newPos.stopLoss) : '',
              tp: newPos.takeProfit ? String(newPos.takeProfit) : '',
              exit: newPos.exitTargetPrice ? String(newPos.exitTargetPrice) : '',
            },
          }));
          if (overrideBox) deleteDraftBox(overrideBox.id);
          setActiveTool('pointer');
          setBottomTab('positions');
          showToast(
            lang === 'fa'
              ? `پوزیشن ${bodyDir} #${newPos.id} روی ${symbol} با موفقیت باز شد!`
              : `Demo ${bodyDir} position #${newPos.id} opened!`
          );
        } else {
          const newOrd: DemoOrderRecord = {
            id: makeShortId(),
            symbol,
            direction: bodyDir,
            orderType: bodyType,
            triggerPrice: bodyTrig!,
            margin: Number(bodyMargin.toFixed(2)),
            leverage: bodyLev,
            notional,
            qty: Number((notional / bodyTrig!).toFixed(6)),
            stopLoss: bodySl,
            takeProfit: bodyTp,
            exitTargetPrice: bodyExit,
            status: 'pending',
            source: 'web',
            createdAt: new Date().toISOString(),
          };
          setOrders((prev) => [newOrd, ...prev]);
          if (overrideBox) deleteDraftBox(overrideBox.id);
          setActiveTool('pointer');
          setBottomTab('orders');
          showToast(
            lang === 'fa'
              ? `سفارش ${bodyType} #${newOrd.id} روی قیمت $${fmtPrice(bodyTrig!)} ثبت شد.`
              : `${bodyType} order #${newOrd.id} placed.`
          );
        }
        return;
      }

      // Signed-In Backend Path (+ Telegram Sync)
      const token = await user.getIdToken();
      const res = await fetch('/api/demo/order', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          symbol,
          direction: bodyDir,
          orderType: bodyType,
          triggerPrice: bodyTrig,
          margin: bodyMargin,
          leverage: bodyLev,
          stopLoss: bodySl,
          takeProfit: bodyTp,
          exitTargetPrice: bodyExit,
          chatId: telegramChatId || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        filled?: boolean;
        position?: DemoPositionRecord;
        order?: DemoOrderRecord;
        account?: DemoAccountSummary;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Failed to place demo order.', true);
        return;
      }
      if (overrideBox) deleteDraftBox(overrideBox.id);
      setActiveTool('pointer');
      if (data.account) setAccount(data.account);
      if (data.position) {
        setPositions((prev) => [data.position!, ...prev]);
        setPosEdits((prev) => ({
          ...prev,
          [data.position!.id]: {
            sl: data.position!.stopLoss ? String(data.position!.stopLoss) : '',
            tp: data.position!.takeProfit ? String(data.position!.takeProfit) : '',
            exit: data.position!.exitTargetPrice ? String(data.position!.exitTargetPrice) : '',
          },
        }));
        setBottomTab('positions');
        showToast(
          lang === 'fa'
            ? `پوزیشن #${data.position.id} باز شد و عکس چارت به تلگرام ارسال گردید!`
            : `Demo position #${data.position.id} opened!`
        );
      } else if (data.order) {
        setOrders((prev) => [data.order!, ...prev]);
        setBottomTab('orders');
        showToast(
          lang === 'fa'
            ? `سفارش ${data.order.orderType} #${data.order.id} ثبت شد.`
            : `${data.order.orderType} order #${data.order.id} placed.`
        );
      }
    } catch {
      showToast('Network error submitting demo order.', true);
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleClosePosition = async (posId: string) => {
    if (!user) {
      const target = positions.find((p) => p.id === posId);
      if (!target || target.status !== 'open') return;
      const exitPrice = (await resolveMarketPriceForOrder(target.symbol)) ?? target.entryPrice;
      const rawPnl =
        target.direction === 'LONG'
          ? (exitPrice - target.entryPrice) * target.qty
          : (target.entryPrice - exitPrice) * target.qty;
      const exitFee = Number((target.qty * exitPrice * 0.0004).toFixed(2));
      const netPnl = Number(Math.max(-target.margin, rawPnl - exitFee).toFixed(2));
      const roePercent = target.margin > 0 ? Number(((netPnl / target.margin) * 100).toFixed(2)) : 0;
      const realizedR = target.stopLoss
        ? computeCurrentRR(target.direction, target.entryPrice, target.stopLoss, exitPrice)
        : 0;
      const closedPos: DemoPositionRecord = {
        ...target,
        status: 'closed',
        closeReason: 'manual',
        exitPrice,
        realizedPnl: netPnl,
        realizedR,
        roePercent,
        feePaid: Number((target.feePaid + exitFee).toFixed(2)),
        closedAt: new Date().toISOString(),
      };
      setPositions((prev) => prev.map((p) => (p.id === posId ? closedPos : p)));
      setAccount((prev) => ({
        ...prev,
        balance: Number((prev.balance + Math.max(0, target.margin + netPnl)).toFixed(2)),
        realizedPnl: Number((prev.realizedPnl + netPnl).toFixed(2)),
        winCount: netPnl >= 0 ? prev.winCount + 1 : prev.winCount,
        lossCount: netPnl < 0 ? prev.lossCount + 1 : prev.lossCount,
        updatedAt: new Date().toISOString(),
      }));
      showToast(
        lang === 'fa'
          ? `پوزیشن #${posId} با سود/زیان $${netPnl.toFixed(2)} بسته شد.`
          : `Position #${posId} closed.`
      );
      return;
    }

    setBusyPosId(posId);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/demo/positions/${encodeURIComponent(posId)}/close`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        position?: DemoPositionRecord;
        account?: DemoAccountSummary;
        error?: string;
      };
      if (!res.ok || !data.position) {
        showToast(data.error || 'Failed to close position.', true);
        return;
      }
      if (data.account) setAccount(data.account);
      setPositions((prev) => prev.map((p) => (p.id === posId ? data.position! : p)));
      showToast(
        lang === 'fa'
          ? `پوزیشن #${posId} با سود/زیان $${(data.position.realizedPnl ?? 0).toFixed(2)} بسته شد.`
          : `Position #${posId} closed.`
      );
    } catch {
      showToast('Network error closing position.', true);
    } finally {
      setBusyPosId(null);
    }
  };

  const handleCancelOrder = async (ordId: string) => {
    if (!user) {
      const ord = orders.find((o) => o.id === ordId && o.status === 'pending');
      if (!ord) return;
      const fee = Number((ord.notional * 0.0004).toFixed(2));
      setOrders((prev) => prev.map((o) => (o.id === ordId ? { ...o, status: 'cancelled' } : o)));
      setAccount((prev) => ({
        ...prev,
        balance: Number((prev.balance + ord.margin + fee).toFixed(2)),
        updatedAt: new Date().toISOString(),
      }));
      showToast(lang === 'fa' ? `سفارش #${ordId} لغو و مارجین آزاد شد.` : `Order #${ordId} cancelled.`);
      return;
    }

    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/demo/orders/${encodeURIComponent(ordId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { account?: DemoAccountSummary; error?: string };
      if (!res.ok) {
        showToast(data.error || 'Failed to cancel order.', true);
        return;
      }
      if (data.account) setAccount(data.account);
      setOrders((prev) => prev.map((o) => (o.id === ordId ? { ...o, status: 'cancelled' } : o)));
      showToast(lang === 'fa' ? `سفارش #${ordId} لغو و مارجین آزاد شد.` : `Order #${ordId} cancelled.`);
    } catch {
      showToast('Network error cancelling order.', true);
    }
  };

  const handleResetDemoBalance = async (amountVal?: number) => {
    const amt = amountVal ?? parseLocaleNumber(resetAmountInput);
    if (!Number.isFinite(amt) || amt < 10 || amt > 10000000) {
      showToast(lang === 'fa' ? 'مبلغ باید بین ۱۰ تا ۱۰,۰۰۰,۰۰۰ دلار باشد.' : 'Balance must be $10 - $10,000,000.', true);
      return;
    }

    if (!user) {
      const nextAcc: DemoAccountSummary = {
        initialBalance: Number(amt.toFixed(2)),
        balance: Number(amt.toFixed(2)),
        realizedPnl: 0,
        winCount: 0,
        lossCount: 0,
        updatedAt: new Date().toISOString(),
      };
      setAccount(nextAcc);
      setOrders((prev) => prev.map((o) => (o.status === 'pending' ? { ...o, status: 'cancelled' } : o)));
      setPositions((prev) =>
        prev.map((p) =>
          p.status === 'open'
            ? { ...p, status: 'closed', closeReason: 'manual', exitPrice: p.entryPrice, realizedPnl: 0, closedAt: new Date().toISOString() }
            : p
        )
      );
      setResetPopoverOpen(false);
      showToast(
        lang === 'fa'
          ? `موجودی غیرواقعی دمو به $${nextAcc.balance.toLocaleString('en-US')} تنظیم شد.`
          : `Demo balance reset to $${nextAcc.balance.toLocaleString('en-US')}.`
      );
      return;
    }

    setResetting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/demo/reset', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ initialBalance: amt, chatId: telegramChatId || undefined }),
      });
      const data = (await res.json()) as { account?: DemoAccountSummary; error?: string };
      if (!res.ok || !data.account) {
        showToast(data.error || 'Failed to reset balance.', true);
        return;
      }
      setAccount(data.account);
      setResetPopoverOpen(false);
      await fetchDemoState();
      showToast(
        lang === 'fa'
          ? `موجودی غیرواقعی دمو به $${data.account.balance.toLocaleString('en-US')} تنظیم شد.`
          : `Demo balance reset to $${data.account.balance.toLocaleString('en-US')}.`
      );
    } catch {
      showToast('Network error resetting demo balance.', true);
    } finally {
      setResetting(false);
    }
  };

  const handleSendTelegramCard = async (posId: string) => {
    if (!user) throw new Error('Sign in required');
    const token = await user.getIdToken();
    const res = await fetch('/api/demo/send-card', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ positionId: posId, chatId: telegramChatId || undefined }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to send profit card.');
  };

  return (
    <div className="space-y-3">
      {/* Auth / Telegram Banner if unlinked */}
      {(!user || !telegramChatId) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {!user ? (
            <>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {lang === 'fa'
                  ? 'حالت دمو محلی فعال است (همین الان می‌توانید لانگ/شورت باز کنید). برای ذخیره ابری و ارسال خودکار گزارش به تلگرام، با گوگل وارد شوید:'
                  : 'Local Demo mode is active (you can trade Long/Short right now). Sign in with Google to sync cloud & Telegram:'}
              </div>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md whitespace-nowrap shrink-0"
              >
                {t.telegramModal.signInGoogle}
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {lang === 'fa'
                  ? 'برای ارسال خودکار عکس چارت پوزیشن‌های دمو، ورود/خروج، SL/TP و کارت سود به تلگرام، Chat ID خود را متصل کنید (دستور /id در ربات):'
                  : 'Link your Telegram Chat ID to receive auto Demo chart screenshots & PnL cards:'}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Chat ID (e.g. 123456789)"
                  className="px-3 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md w-44"
                />
                <button
                  type="button"
                  disabled={savingChat || !/^-?[0-9]{1,32}$/.test(chatInput.trim())}
                  onClick={async () => {
                    setSavingChat(true);
                    try {
                      await onSaveTelegramChatId(chatInput.trim());
                      showToast(
                        lang === 'fa' ? 'تلگرام متصل شد!' : 'Telegram Chat ID saved!'
                      );
                    } finally {
                      setSavingChat(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
                >
                  {lang === 'fa' ? 'اتصال تلگرام' : 'Link Telegram'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Top Exchange Wallet & Title Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-sky-500 shrink-0" />
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                {dt.title}
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{dt.subtitle}</p>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setResetPopoverOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{dt.resetBtn}</span>
            </button>

            {resetPopoverOpen && (
              <div className="absolute end-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-3.5 z-40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {dt.resetTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetPopoverOpen(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1000, 10000, 50000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={resetting}
                      onClick={() => void handleResetDemoBalance(amt)}
                      className="px-2 py-1.5 text-[11px] font-mono-num font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-sky-600 hover:text-white rounded"
                    >
                      ${amt.toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    dir="ltr"
                    min={10}
                    value={resetAmountInput}
                    onChange={(e) => setResetAmountInput(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleResetDemoBalance()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded whitespace-nowrap"
                  >
                    {dt.resetConfirm}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5 Account KPI Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-md divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200 dark:divide-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{dt.availableBalance}</div>
            <div dir="ltr" className="font-mono-num text-sm font-bold text-slate-900 dark:text-white mt-0.5 text-start">
              ${account.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{dt.equityLabel}</div>
            <div dir="ltr" className="font-mono-num text-sm font-bold text-sky-600 dark:text-sky-400 mt-0.5 text-start">
              ${accountMetrics.totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{dt.marginUsedLabel}</div>
            <div dir="ltr" className="font-mono-num text-sm font-bold text-slate-900 dark:text-white mt-0.5 text-start">
              ${accountMetrics.marginUsed.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{dt.unrealizedLabel}</div>
            <div
              dir="ltr"
              className={`font-mono-num text-sm font-bold mt-0.5 text-start ${
                accountMetrics.unrealizedPnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {accountMetrics.unrealizedPnl >= 0 ? '+' : '-'}$
              {Math.abs(accountMetrics.unrealizedPnl).toFixed(2)}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {dt.realizedLabel} ({account.winCount}W / {account.lossCount}L)
            </div>
            <div
              dir="ltr"
              className={`font-mono-num text-sm font-bold mt-0.5 text-start ${
                account.realizedPnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {account.realizedPnl >= 0 ? '+' : '-'}${Math.abs(account.realizedPnl).toFixed(2)}
            </div>
          </div>
        </div>
      </section>

      {/* Alerts / Toasts */}
      {notice && (
        <div className="px-4 py-2 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-md flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="hover:underline">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2 text-xs font-medium bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-md flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="hover:underline">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Market Selector & Timeframes Bar (1m to Monthly) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const norm = normalizePair(symbolInput);
              setSymbol(norm);
              setSymbolInput(norm);
              setSelectedDraftId(null);
              setTriggerPriceInput('');
              setSlInput('');
              setTpInput('');
            }}
            className="flex items-center gap-1"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="ltr"
                value={symbolInput}
                onChange={(e) => setSymbolInput(e.target.value)}
                placeholder="BTCUSDT"
                className="ps-8 pe-2.5 py-1.5 text-xs font-mono-num font-bold w-32 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded-md whitespace-nowrap shrink-0"
            >
              {lang === 'fa' ? 'چارت' : 'Load'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1">
            {DEMO_PAIRS.map((pair) => (
              <button
                key={pair}
                type="button"
                onClick={() => {
                  setSymbol(pair);
                  setSymbolInput(pair);
                  setSelectedDraftId(null);
                  setTriggerPriceInput('');
                  setSlInput('');
                  setTpInput('');
                }}
                className={`px-2 py-1 text-[11px] font-mono-num font-semibold rounded border transition-colors ${
                  symbol === pair
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
                }`}
              >
                {pair.replace('USDT', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div dir="ltr" className="font-mono-num text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
            {symbol}: ${fmtPrice(livePrice)}
          </div>

          <div dir="ltr" className="flex flex-wrap items-center gap-0.5 bg-slate-100 dark:bg-slate-950 p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
            {DEMO_TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setIntervalState(tf.id)}
                className={`px-2 py-1 text-[11px] font-mono-num font-semibold rounded transition-colors ${
                  interval === tf.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <IndicatorsMenu
            lang={lang}
            active={activeIndicators}
            onChange={setActiveIndicators}
            settings={indicatorSettings}
            onChangeSettings={setIndicatorSettings}
          />

          <BarReplayBar
            lang={lang}
            replayArmed={replayArmed}
            replayIndex={replayIndex}
            totalBars={candles.length}
            isPlaying={replayPlaying}
            speed={replaySpeed}
            onArmToggle={() => {
              setActiveTool('pointer');
              setPendingFirstPoint(null);
              setReplayPlaying(false);
              setReplayArmed((v) => !v);
            }}
            onPlayPause={() => setReplayPlaying((v) => !v)}
            onStepForward={() => {
              setReplayPlaying(false);
              setReplayIndex((prev) =>
                prev !== null ? Math.min(candles.length - 1, prev + 1) : prev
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

          <button
            type="button"
            onClick={() => void fetchKlines()}
            title="Refresh candles"
            className="p-1.5 text-slate-500 hover:text-sky-500 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${chartLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* Main Exchange Workspace: Left Drawing Toolbar + Live Chart + Right Order Ticket */}
      <section className="grid grid-cols-1 lg:grid-cols-[48px_1fr_340px] gap-3 items-stretch">
        {/* Left Vertical Drawing Toolbar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1.5 flex lg:flex-col items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'pointer', label: dt.tools.pointer, Icon: MousePointer2 },
              { id: 'long', label: dt.tools.long, Icon: TrendingUp, color: 'text-emerald-500' },
              { id: 'short', label: dt.tools.short, Icon: TrendingDown, color: 'text-rose-500' },
              { id: 'line', label: dt.tools.line, Icon: Slash },
              { id: 'hline', label: dt.tools.hline, Icon: Minus },
              { id: 'rect', label: lang === 'fa' ? 'ناحیه / باکس' : 'Zone Box', Icon: Square },
              { id: 'fib', label: lang === 'fa' ? 'فیبوناچی اصلاحی' : 'Fib Retracement', Icon: SlidersHorizontal },
              { id: 'ruler', label: dt.tools.ruler, Icon: Ruler },
            ] as Array<{
              id: DemoDrawingTool;
              label: string;
              Icon: React.ComponentType<{ className?: string }>;
              color?: string;
            }>
          ).map(({ id, label, Icon, color }) => (
            <button
              key={id}
              type="button"
              title={label}
              onClick={() => handleActivateTool(id)}
              className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                activeTool === id
                  ? 'bg-sky-600 text-white'
                  : `text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 ${color || ''}`
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          ))}

          <button
            type="button"
            title={lang === 'fa' ? 'آهنربای کندل (OHLC Snap)' : 'Candle OHLC Magnet'}
            onClick={() => setMagnetEnabled((v) => !v)}
            className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 transition-colors ${
              magnetEnabled
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Magnet className="w-4 h-4" />
          </button>

          <div className="lg:w-6 lg:h-px w-px h-6 bg-slate-200 dark:bg-slate-800 my-0.5" />

          <button
            type="button"
            title={dt.tools.clear}
            onClick={() => {
              setDrawingsMap((prev) => ({ ...prev, [symbol]: [] }));
              setDraftBoxesMap((prev) => ({ ...prev, [symbol]: [] }));
              setPendingFirstPoint(null);
              setSelectedDraftId(null);
            }}
            className="w-9 h-9 rounded-md flex items-center justify-center shrink-0 text-slate-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Center Chart Canvas + Interactive Overlays */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
          {/* Tool status hint bar */}
          <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              {replayArmed
                ? lang === 'fa'
                  ? 'روی یکی از کندل‌های چارت کلیک کنید تا بازپخش از آن نقطه شروع شود.'
                  : 'Click any historical candle on chart to start Bar Replay.'
                : activeTool === 'long' || activeTool === 'short'
                ? lang === 'fa'
                  ? `ابزار ${activeTool === 'long' ? 'لانگ' : 'شورت'} فعال است — روی کندل یا قیمت دلخواه در چارت کلیک کنید تا باکس پوزیشن رسم شود.`
                  : `${activeTool.toUpperCase()} tool active — click on chart to place position box.`
                : activeTool === 'line' || activeTool === 'ruler' || activeTool === 'rect' || activeTool === 'fib'
                ? pendingFirstPoint
                  ? lang === 'fa'
                    ? 'نقطه دوم را روی چارت کلیک کنید...'
                    : 'Click second point on chart...'
                  : lang === 'fa'
                  ? 'نقطه اول را روی چارت کلیک کنید...'
                  : 'Click starting point on chart...'
                : activeTool === 'hline'
                ? lang === 'fa'
                  ? 'روی قیمت دلخواه کلیک کنید تا خط افقی رسم شود.'
                  : 'Click price level for horizontal line.'
                : dt.dragHint}
            </span>

            {selectedDraft && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num text-sky-500 font-semibold">
                  {selectedDraft.direction} @ ${fmtPrice(selectedDraft.entryPrice)} (RR 1:{computePlannedRR(selectedDraft.direction, selectedDraft.entryPrice, selectedDraft.stopLoss, selectedDraft.takeProfit)})
                </span>
                <button
                  type="button"
                  disabled={submittingOrder}
                  onClick={() => void handlePlaceOrder(undefined, selectedDraft, 'market')}
                  className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap disabled:opacity-50"
                >
                  {lang === 'fa' ? 'اجرای مارکت' : dt.executeBoxBtn}
                </button>
                {livePrice && Math.abs(selectedDraft.entryPrice - livePrice) / livePrice > 0.001 && (
                  <button
                    type="button"
                    disabled={submittingOrder}
                    onClick={() => void handlePlaceOrder(undefined, selectedDraft, 'pending')}
                    className="px-2.5 py-0.5 text-[11px] font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded whitespace-nowrap disabled:opacity-50"
                  >
                    {lang === 'fa' ? 'ثبت لیمیت/استاپ' : 'Place Limit/Stop'}
                  </button>
                )}
                <button
                  type="button"
                  title={lang === 'fa' ? 'حذف ابزار از چارت' : 'Delete tool'}
                  onClick={() => deleteDraftBox(selectedDraft.id)}
                  className="p-1 text-slate-400 hover:text-rose-500 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={chartContainerRef}
            onPointerDown={(e) => {
              pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
              lastClickWasDragRef.current = false;
            }}
            onPointerMove={(e) => {
              if (pointerDownPosRef.current) {
                const dx = e.clientX - pointerDownPosRef.current.x;
                const dy = e.clientY - pointerDownPosRef.current.y;
                if (Math.hypot(dx, dy) > 5) {
                  lastClickWasDragRef.current = true;
                }
              }
              if (e.buttons > 0 && !dragRef.current) {
                window.requestAnimationFrame(() => setOverlayTick((v) => v + 1));
              }
            }}
            onPointerUp={() => {
              pointerDownPosRef.current = null;
            }}
            onWheel={() => {
              window.requestAnimationFrame(() => setOverlayTick((v) => v + 1));
            }}
            className="relative w-full h-[520px] select-none bg-white dark:bg-black"
            style={{ cursor: activeTool === 'pointer' && !replayArmed ? 'default' : 'crosshair' }}
          >
            {chartError && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 text-rose-400 text-xs p-4 text-center">
                {chartError}
              </div>
            )}

            {/* OHLC + Volume + Live Indicators Legend Bar */}
            {(hoveredOhlc || latestOhlc) && (() => {
              const bar = hoveredOhlc || latestOhlc!;
              const isUp = bar.close >= bar.open;
              const pct = bar.open > 0 ? ((bar.close - bar.open) / bar.open) * 100 : 0;
              const tfLabel = DEMO_TIMEFRAMES.find((f) => f.id === interval)?.label || interval;
              const valClass = isUp ? 'text-emerald-400' : 'text-rose-400';
              return (
                <div
                  dir="ltr"
                  className="pointer-events-none absolute top-2 left-3 z-20 flex flex-col gap-0.5 max-w-[82%]"
                >
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-1 rounded-sm bg-white/85 dark:bg-black/75 border border-slate-200/70 dark:border-zinc-800/80 text-[11px] font-mono-num">
                    <span className="font-bold text-slate-900 dark:text-zinc-100">
                      {symbol} · {tfLabel}
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      O <span className={valClass}>{fmtPrice(bar.open)}</span>
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      H <span className={valClass}>{fmtPrice(bar.high)}</span>
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      L <span className={valClass}>{fmtPrice(bar.low)}</span>
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      C <span className={valClass}>{fmtPrice(bar.close)}</span>
                    </span>
                    <span className={`font-semibold ${valClass}`}>
                      ({pct >= 0 ? '+' : ''}
                      {pct.toFixed(2)}%)
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      Vol <span className={valClass}>{fmtVolume(bar.volume)}</span>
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
                            {indicatorSnap.sma3[0] !== undefined ? fmtPrice(indicatorSnap.sma3[0]) : '—'}
                          </span>
                          <span className="text-amber-400">
                            SMA({indicatorSettings.sma3Periods[1]}){' '}
                            {indicatorSnap.sma3[1] !== undefined ? fmtPrice(indicatorSnap.sma3[1]) : '—'}
                          </span>
                          <span className="text-rose-400">
                            SMA({indicatorSettings.sma3Periods[2]}){' '}
                            {indicatorSnap.sma3[2] !== undefined ? fmtPrice(indicatorSnap.sma3[2]) : '—'}
                          </span>
                        </span>
                      )}
                      {activeIndicators.ema20 && indicatorSnap.ema20 !== undefined && (
                        <span className="text-sky-400">
                          EMA{indicatorSettings.ema20Period} {fmtPrice(indicatorSnap.ema20)}
                        </span>
                      )}
                      {activeIndicators.ema50 && indicatorSnap.ema50 !== undefined && (
                        <span className="text-amber-400">
                          EMA{indicatorSettings.ema50Period} {fmtPrice(indicatorSnap.ema50)}
                        </span>
                      )}
                      {activeIndicators.ema200 && indicatorSnap.ema200 !== undefined && (
                        <span className="text-purple-400">
                          EMA{indicatorSettings.ema200Period} {fmtPrice(indicatorSnap.ema200)}
                        </span>
                      )}
                      {activeIndicators.sma50 && indicatorSnap.sma50 !== undefined && (
                        <span className="text-pink-400">
                          SMA{indicatorSettings.sma50Period} {fmtPrice(indicatorSnap.sma50)}
                        </span>
                      )}
                      {activeIndicators.bb && indicatorSnap.bbUpper !== undefined && (
                        <span className="text-cyan-400">
                          BB({indicatorSettings.bbPeriod},{indicatorSettings.bbMult}){' '}
                          {fmtPrice(indicatorSnap.bbUpper)} / {fmtPrice(indicatorSnap.bbLower!)}
                        </span>
                      )}
                      {activeIndicators.vwap && indicatorSnap.vwap !== undefined && (
                        <span className="text-yellow-400">VWAP {fmtPrice(indicatorSnap.vwap)}</span>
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

            {/* SVG Overlay: Trendlines, H-Lines, Zone Boxes, Fibonacci, Rulers & Open Position Lines */}
            <ChartDrawingsOverlay
              lang={lang}
              series={seriesRef.current}
              timeToX={timeToX}
              chartWidth={chartDims.w}
              chartHeight={chartDims.h}
              rightGutterPx={84}
              barIntervalSec={barIntervalSeconds(interval)}
              drawings={currentDrawings}
              activeTool={activeTool}
              pendingPoint={pendingFirstPoint}
              hoverPoint={hoverPoint}
              formatPrice={fmtPrice}
              onDeleteDrawing={deleteDrawingItem}
              extraSvg={openCoordsList.map((coords) => {
                const pos = openPositions.find((p) => p.id === coords.id);
                if (!pos || coords.yEntry === null) return null;
                return (
                  <g key={pos.id}>
                    {coords.yTp !== null && (
                      <>
                        <rect
                          x={0}
                          y={Math.min(coords.yEntry, coords.yTp)}
                          width={coords.xRight}
                          height={Math.max(1, Math.abs(coords.yTp - coords.yEntry))}
                          fill="#10b981"
                          fillOpacity={0.08}
                        />
                        <line
                          x1={0}
                          y1={coords.yTp}
                          x2={coords.xRight}
                          y2={coords.yTp}
                          stroke="#10b981"
                          strokeWidth={1.8}
                          strokeDasharray="6,4"
                        />
                      </>
                    )}
                    {coords.ySl !== null && (
                      <>
                        <rect
                          x={0}
                          y={Math.min(coords.yEntry, coords.ySl)}
                          width={coords.xRight}
                          height={Math.max(1, Math.abs(coords.ySl - coords.yEntry))}
                          fill="#f43f5e"
                          fillOpacity={0.08}
                        />
                        <line
                          x1={0}
                          y1={coords.ySl}
                          x2={coords.xRight}
                          y2={coords.ySl}
                          stroke="#f43f5e"
                          strokeWidth={1.8}
                          strokeDasharray="6,4"
                        />
                      </>
                    )}
                    <line
                      x1={0}
                      y1={coords.yEntry}
                      x2={coords.xRight}
                      y2={coords.yEntry}
                      stroke="#0ea5e9"
                      strokeWidth={1.8}
                    />
                  </g>
                );
              })}
            />

            {/* Interactive Entry Bar (with attached draggable TP & SL handles) + Full-Line Draggable TP / SL Lines */}
            {openCoordsList.map((coords, idx) => {
              const pos = openPositions.find((p) => p.id === coords.id);
              if (!pos) return null;
              const labelOffset = 12 + (idx % 3) * 165;
              const lp = livePrice ?? pos.entryPrice;
              const rawPnl =
                pos.direction === 'LONG' ? (lp - pos.entryPrice) * pos.qty : (pos.entryPrice - lp) * pos.qty;
              const curR = computeCurrentRR(pos.direction, pos.entryPrice, pos.stopLoss, lp);
              const tpPct =
                pos.takeProfit !== undefined
                  ? (Math.abs(pos.takeProfit - pos.entryPrice) / pos.entryPrice) * 100
                  : null;
              const slPct =
                pos.stopLoss !== undefined
                  ? (Math.abs(pos.entryPrice - pos.stopLoss) / pos.entryPrice) * 100
                  : null;

              return (
                <React.Fragment key={`handles-${pos.id}`}>
                  {coords.yEntry !== null && coords.yEntry >= 4 && coords.yEntry <= chartDims.h - 28 && (
                    <div
                      style={{ top: `${coords.yEntry}px`, left: `${labelOffset}px` }}
                      className="pointer-events-none absolute z-30 -translate-y-1/2 flex items-center gap-1"
                    >
                      <span
                        dir="ltr"
                        className="px-2 py-0.5 rounded-sm bg-sky-600 text-white text-[10px] font-mono-num font-bold shadow whitespace-nowrap"
                      >
                        {pos.direction} {pos.leverage}x · {rawPnl >= 0 ? '+' : '-'}${Math.abs(rawPnl).toFixed(2)}
                        {pos.stopLoss ? ` (${curR >= 0 ? '+' : ''}${curR}R)` : ''}
                      </span>
                      <button
                        type="button"
                        title={
                          lang === 'fa'
                            ? 'برای تنظیم یا جابه‌جایی حد سود (TP) به بالا/پایین بکشید'
                            : 'Drag or click to set/move Take Profit (TP)'
                        }
                        onPointerDown={(e) => startHandleDrag(pos.id, 'tp', e, Boolean(pos.takeProfit))}
                        className="pointer-events-auto cursor-ns-resize px-1.5 py-0.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold shadow whitespace-nowrap select-none"
                      >
                        ↕ TP
                      </button>
                      <button
                        type="button"
                        title={
                          lang === 'fa'
                            ? 'برای تنظیم یا جابه‌جایی حد ضرر (SL) به پایین/بالا بکشید'
                            : 'Drag or click to set/move Stop Loss (SL)'
                        }
                        onPointerDown={(e) => startHandleDrag(pos.id, 'sl', e, Boolean(pos.stopLoss))}
                        className="pointer-events-auto cursor-ns-resize px-1.5 py-0.5 rounded-sm bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold shadow whitespace-nowrap select-none"
                      >
                        ↕ SL
                      </button>
                    </div>
                  )}

                  {coords.yTp !== null && coords.yTp >= 4 && coords.yTp <= chartDims.h - 28 && (
                    <div
                      role="slider"
                      aria-label={`TP ${pos.symbol}`}
                      aria-valuenow={pos.takeProfit}
                      onPointerDown={(e) => startHandleDrag(pos.id, 'tp', e, true)}
                      style={{ top: `${coords.yTp - 9}px`, left: '0px', width: `${coords.xRight}px`, height: '18px' }}
                      className="absolute z-20 cursor-ns-resize flex items-center group"
                    >
                      <span
                        dir="ltr"
                        style={{ marginLeft: `${labelOffset}px` }}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-emerald-600/95 group-hover:bg-emerald-500 text-white text-[10px] font-mono-num font-bold shadow whitespace-nowrap"
                      >
                        <span>
                          TP ${fmtPrice(pos.takeProfit)}
                          {tpPct !== null ? ` (+${tpPct.toFixed(2)}%)` : ''}
                        </span>
                        <button
                          type="button"
                          title={lang === 'fa' ? 'حذف TP' : 'Remove TP'}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void patchPositionLevels(pos.id, { takeProfit: null }, true);
                          }}
                          className="opacity-80 hover:opacity-100 cursor-pointer leading-none"
                        >
                          ×
                        </button>
                      </span>
                    </div>
                  )}

                  {coords.ySl !== null && coords.ySl >= 4 && coords.ySl <= chartDims.h - 28 && (
                    <div
                      role="slider"
                      aria-label={`SL ${pos.symbol}`}
                      aria-valuenow={pos.stopLoss}
                      onPointerDown={(e) => startHandleDrag(pos.id, 'sl', e, true)}
                      style={{ top: `${coords.ySl - 9}px`, left: '0px', width: `${coords.xRight}px`, height: '18px' }}
                      className="absolute z-20 cursor-ns-resize flex items-center group"
                    >
                      <span
                        dir="ltr"
                        style={{ marginLeft: `${labelOffset}px` }}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-rose-600/95 group-hover:bg-rose-500 text-white text-[10px] font-mono-num font-bold shadow whitespace-nowrap"
                      >
                        <span>
                          SL ${fmtPrice(pos.stopLoss)}
                          {slPct !== null ? ` (-${slPct.toFixed(2)}%)` : ''}
                        </span>
                        <button
                          type="button"
                          title={lang === 'fa' ? 'حذف SL' : 'Remove SL'}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void patchPositionLevels(pos.id, { stopLoss: null }, true);
                          }}
                          className="opacity-80 hover:opacity-100 cursor-pointer leading-none"
                        >
                          ×
                        </button>
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* Compact Bounded TradingView-Style Long/Short Planning Tool Boxes */}
            <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ right: '84px' }}>
              {currentDraftBoxes.map((box) => {
                const coords = draftCoordsList.find((c) => c.id === box.id);
                if (!coords || coords.yEntry === null || coords.yTp === null || coords.ySl === null) {
                  return null;
                }
                const boxLeft = coords.xLeft;
                const boxWidth = Math.max(115, coords.xRight - coords.xLeft);
                const tpTop = Math.min(coords.yEntry, coords.yTp);
                const tpHeight = Math.max(1, Math.abs(coords.yTp - coords.yEntry));
                const slTop = Math.min(coords.yEntry, coords.ySl);
                const slHeight = Math.max(1, Math.abs(coords.ySl - coords.yEntry));
                const totalTop = Math.min(tpTop, slTop);
                const totalBottom = Math.max(tpTop + tpHeight, slTop + slHeight);
                const totalHeight = Math.max(20, totalBottom - totalTop);
                const isSelected = selectedDraft?.id === box.id;
                const targetAbove = coords.yTp <= coords.yEntry;
                const tpPct = (Math.abs(box.takeProfit - box.entryPrice) / Math.max(0.0001, box.entryPrice)) * 100;
                const slPct = (Math.abs(box.entryPrice - box.stopLoss) / Math.max(0.0001, box.entryPrice)) * 100;
                const rr = computePlannedRR(box.direction, box.entryPrice, box.stopLoss, box.takeProfit);

                return (
                  <div
                    key={box.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDraftId(box.id);
                      setDirection(box.direction);
                      setSlInput(String(box.stopLoss));
                      setTpInput(String(box.takeProfit));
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
                      onPointerDown={(e) => startHandleDrag('draft', 'spanLeft', e, true, box.id)}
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
                      onPointerDown={(e) => startHandleDrag('draft', 'spanRight', e, true, box.id)}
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
                      onPointerDown={(e) => startHandleDrag('draft', 'tp', e, true, box.id)}
                      style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.yTp}px` }}
                      className="pointer-events-auto absolute h-3 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-20"
                    >
                      <div className="w-full border-t-[1.5px] border-emerald-500" />
                      <span
                        dir="ltr"
                        style={{ transform: targetAbove ? 'translateY(-14px)' : 'translateY(14px)' }}
                        className="absolute px-2 py-0.5 text-[10px] font-mono-num font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-sm shadow whitespace-nowrap"
                      >
                        Target: ${fmtPrice(box.takeProfit)} (+{tpPct.toFixed(2)}%)
                      </span>
                    </div>

                    {/* Draggable Stop Line + Floating Stop Badge */}
                    <div
                      title="Drag Stop (SL)"
                      onPointerDown={(e) => startHandleDrag('draft', 'sl', e, true, box.id)}
                      style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.ySl}px` }}
                      className="pointer-events-auto absolute h-3 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-20"
                    >
                      <div className="w-full border-t-[1.5px] border-rose-500" />
                      <span
                        dir="ltr"
                        style={{ transform: targetAbove ? 'translateY(14px)' : 'translateY(-14px)' }}
                        className="absolute px-2 py-0.5 text-[10px] font-mono-num font-bold bg-rose-600 hover:bg-rose-500 text-white rounded-sm shadow whitespace-nowrap"
                      >
                        Stop: ${fmtPrice(box.stopLoss)} (-{slPct.toFixed(2)}%)
                      </span>
                    </div>

                    {/* Entry Divider Line + Center Risk/Reward Badge + Quick Execute & Direct Delete Button */}
                    <div
                      title="Drag Entry Price"
                      onPointerDown={(e) => startHandleDrag('draft', 'entry', e, true, box.id)}
                      style={{ left: `${boxLeft}px`, width: `${boxWidth}px`, top: `${coords.yEntry}px` }}
                      className="pointer-events-auto absolute h-4 -translate-y-1/2 flex items-center justify-center cursor-ns-resize z-30"
                    >
                      <div className="w-full border-t-[1.5px] border-sky-400" />
                      <div className="absolute flex items-center gap-1">
                        <span
                          dir="ltr"
                          className={`px-2 py-0.5 text-[10px] font-mono-num font-bold text-white rounded-sm shadow whitespace-nowrap border ${
                            isSelected ? 'border-white' : 'border-white/25'
                          } ${rr >= 1 ? 'bg-emerald-700/95' : 'bg-rose-700/95'}`}
                        >
                          {box.direction} · ${fmtPrice(box.entryPrice)} · R:R {rr}
                        </span>
                        <button
                          type="button"
                          disabled={submittingOrder}
                          title={lang === 'fa' ? 'اجرای سریع پوزیشن دمو' : 'Execute Demo Order'}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePlaceOrder(undefined, box, 'market');
                          }}
                          className="p-1 rounded-sm bg-sky-600 hover:bg-sky-500 text-white shadow cursor-pointer disabled:opacity-50"
                        >
                          <Zap className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title={lang === 'fa' ? 'حذف ابزار از چارت' : 'Delete from chart'}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteDraftBox(box.id);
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
          </div>
        </div>

        {/* Right Exchange Order Execution Ticket */}
        <form
          onSubmit={(e) => void handlePlaceOrder(e)}
          noValidate
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white">{dt.orderTicketTitle}</h2>
            <span className="font-mono-num text-[11px] font-semibold text-sky-500">{symbol}</span>
          </div>

          {/* Long / Short Switch */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectDirection('LONG')}
              className={`py-2 text-xs font-bold rounded-md border transition-colors ${
                ticketPreview.effDir === 'LONG'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/50'
              }`}
            >
              {dt.sideLong}
            </button>
            <button
              type="button"
              onClick={() => handleSelectDirection('SHORT')}
              className={`py-2 text-xs font-bold rounded-md border transition-colors ${
                ticketPreview.effDir === 'SHORT'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-rose-500/50'
              }`}
            >
              {dt.sideShort}
            </button>
          </div>

          {/* Order Types: Market / Limit / Stop Buy / Stop Sell */}
          <div className="grid grid-cols-2 gap-1">
            {(['MARKET', 'LIMIT', 'STOP_BUY', 'STOP_SELL'] as DemoOrderType[]).map((ot) => (
              <button
                key={ot}
                type="button"
                onClick={() => handleSelectOrderType(ot)}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded border transition-colors ${
                  orderType === ot
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-500'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                }`}
              >
                {dt.orderTypes[ot]}
              </button>
            ))}
          </div>

          {/* Trigger Price (for Limit, Stop Buy, Stop Sell) */}
          {orderType !== 'MARKET' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-slate-500 dark:text-slate-400">
                  {dt.triggerPriceLabel}
                </label>
                {livePrice && (
                  <button
                    type="button"
                    onClick={() => setTriggerPriceInput(String(livePrice))}
                    className="text-[11px] text-sky-500 hover:underline font-semibold"
                  >
                    {dt.useLiveBtn}
                  </button>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={triggerPriceInput}
                onChange={(e) => setTriggerPriceInput(e.target.value)}
                placeholder={livePrice ? String(livePrice) : '0.00'}
                className="w-full px-3 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          )}

          {/* Margin + Leverage */}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {dt.marginLabel}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={marginInput}
                onChange={(e) => setMarginInput(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {dt.leverageLabel}
              </label>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={leverageInput}
                onChange={(e) => setLeverageInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          {/* Quick Margin % & Leverage Buttons */}
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-1">
              {[10, 25, 50, 95].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() =>
                    setMarginInput(String(Math.max(1, Math.floor((account.balance * pct) / 100))))
                  }
                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-600 hover:text-white font-mono-num"
                >
                  {pct === 95 ? dt.maxPctLabel : `${pct}%`}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {[5, 10, 20, 50].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLeverageInput(String(lv))}
                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-600 hover:text-white font-mono-num"
                >
                  {lv}x
                </button>
              ))}
            </div>
          </div>

          {/* Stop Loss & Take Profit */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-rose-500 mb-1">{dt.slLabel}</label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={slInput}
                onChange={(e) => setSlInput(e.target.value)}
                placeholder={dt.optionalPlaceholder}
                className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-emerald-500 mb-1">{dt.tpLabel}</label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={tpInput}
                onChange={(e) => setTpInput(e.target.value)}
                placeholder={dt.optionalPlaceholder}
                className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          {/* Quick R:R buttons */}
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="text-slate-500 dark:text-slate-400">R:R</span>
            <div className="flex items-center gap-1">
              {[1.5, 2, 3].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applyQuickRR(r)}
                  className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white font-mono-num"
                >
                  1:{r}
                </button>
              ))}
            </div>
          </div>

          {/* Order Summary Breakdown */}
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-2.5 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">{dt.notionalLabel}</span>
              <span dir="ltr" className="font-mono-num font-bold text-slate-900 dark:text-white">
                ${ticketPreview.notional.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{dt.liqLabel}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-amber-500">
                ${fmtPrice(ticketPreview.liqPrice)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{dt.rrLabel}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-sky-500">
                {ticketPreview.plannedRR > 0 ? `1:${ticketPreview.plannedRR}` : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{dt.feeLabel}</span>
              <span dir="ltr" className="font-mono-num text-slate-600 dark:text-slate-300">
                ${ticketPreview.estFee.toFixed(2)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingOrder}
            className={`mt-auto w-full py-2.5 text-xs font-bold text-white rounded-md transition-colors disabled:opacity-50 ${
              ticketPreview.effDir === 'LONG'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {submittingOrder
              ? '...'
              : orderType === 'MARKET'
              ? dt.submitMarket(ticketPreview.effDir)
              : dt.submitPending(dt.orderTypes[orderType])}
          </button>
        </form>
      </section>

      {/* Bottom Exchange Desk: Open Positions / Pending Orders / Closed Trade History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBottomTab('positions')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              bottomTab === 'positions'
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {dt.tabPositions} ({openPositions.length})
          </button>
          <button
            type="button"
            onClick={() => setBottomTab('orders')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              bottomTab === 'orders'
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {dt.tabOrders} ({pendingOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setBottomTab('history')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              bottomTab === 'history'
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {dt.tabHistory} ({closedPositions.length})
          </button>
        </div>

        <div className="p-4 overflow-x-auto">
          {bottomTab === 'positions' && (
            openPositions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fa'
                  ? 'هنوز پوزیشن بازی در صرافی دمو ندارید. از فرم سمت راست معامله باز کنید یا ابزار لانگ/شورت را روی چارت بیندازید.'
                  : 'No open demo positions yet.'}
              </div>
            ) : (
              <table className="w-full text-xs text-start border-collapse min-w-[980px]">
                <thead>
                  <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 px-2 text-start">{dt.colPair}</th>
                    <th className="py-2 px-2 text-start">{dt.colSide}</th>
                    <th className="py-2 px-2 text-start">{dt.colEntryMark}</th>
                    <th className="py-2 px-2 text-start">{dt.colMarginLiq}</th>
                    <th className="py-2 px-2 text-start">{dt.colLevels}</th>
                    <th className="py-2 px-2 text-start">{dt.colUnrealized}</th>
                    <th className="py-2 px-2 text-end">{dt.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {openPositions.map((pos) => {
                    const mark = quotes[pos.symbol] ?? pos.entryPrice;
                    const pnl =
                      pos.direction === 'LONG'
                        ? (mark - pos.entryPrice) * pos.qty
                        : (pos.entryPrice - mark) * pos.qty;
                    const roe = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;
                    const curR = computeCurrentRR(pos.direction, pos.entryPrice, pos.stopLoss, mark);
                    const edit = posEdits[pos.id] || {
                      sl: pos.stopLoss ? String(pos.stopLoss) : '',
                      tp: pos.takeProfit ? String(pos.takeProfit) : '',
                      exit: pos.exitTargetPrice ? String(pos.exitTargetPrice) : '',
                    };
                    return (
                      <tr key={pos.id} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                        <td className="py-2.5 px-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSymbol(pos.symbol);
                              setSymbolInput(pos.symbol);
                              setSelectedDraftId(null);
                              setTriggerPriceInput('');
                              setSlInput('');
                              setTpInput('');
                            }}
                            className="font-mono-num font-bold text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            {pos.symbol}
                          </button>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            #{pos.id} · {pos.orderType}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                              pos.direction === 'LONG'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {pos.direction} {pos.leverage}x
                          </span>
                        </td>
                        <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                          <div>{dt.entryPrefix}: ${fmtPrice(pos.entryPrice)}</div>
                          <div className="text-slate-500">{dt.markPrefix}: ${fmtPrice(mark)}</div>
                        </td>
                        <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                          <div>${pos.margin.toFixed(2)}</div>
                          <div className="text-amber-500 text-[10px]">{dt.liqPrefix}: ${fmtPrice(pos.liquidationPrice)}</div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              dir="ltr"
                              placeholder="SL"
                              value={edit.sl}
                              onChange={(e) =>
                                setPosEdits((prev) => ({
                                  ...prev,
                                  [pos.id]: { ...edit, sl: e.target.value },
                                }))
                              }
                              className="w-20 px-1.5 py-1 text-[11px] font-mono-num bg-slate-50 dark:bg-slate-950 border border-rose-500/40 rounded"
                            />
                            <input
                              type="number"
                              step="any"
                              dir="ltr"
                              placeholder="TP"
                              value={edit.tp}
                              onChange={(e) =>
                                setPosEdits((prev) => ({
                                  ...prev,
                                  [pos.id]: { ...edit, tp: e.target.value },
                                }))
                              }
                              className="w-20 px-1.5 py-1 text-[11px] font-mono-num bg-slate-50 dark:bg-slate-950 border border-emerald-500/40 rounded"
                            />
                            <button
                              type="button"
                              disabled={busyPosId === pos.id}
                              onClick={() => {
                                const slP = parseLocaleNumber(edit.sl);
                                const tpP = parseLocaleNumber(edit.tp);
                                void patchPositionLevels(
                                  pos.id,
                                  {
                                    stopLoss: Number.isFinite(slP) && slP > 0 ? slP : null,
                                    takeProfit: Number.isFinite(tpP) && tpP > 0 ? tpP : null,
                                  },
                                  true
                                );
                              }}
                              className="px-2 py-1 text-[10px] font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded whitespace-nowrap"
                            >
                              {dt.saveLevelsBtn}
                            </button>
                          </div>
                        </td>
                        <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                          <div
                            className={`font-bold ${
                              pnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)} ({roe >= 0 ? '+' : ''}
                            {roe.toFixed(1)}%)
                          </div>
                          {pos.stopLoss && (
                            <div className="text-[10px] text-slate-500">
                              {dt.liveRPrefix}: {curR >= 0 ? '+' : ''}
                              {curR}R
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCardPosition(pos)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded whitespace-nowrap"
                            >
                              <Award className="w-3 h-3 text-amber-500" />
                              <span>{dt.profitCardBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyPosId === pos.id}
                              onClick={() => void handleClosePosition(pos.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded whitespace-nowrap"
                            >
                              {dt.closeMarketBtn}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          )}

          {bottomTab === 'orders' && (
            pendingOrders.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fa' ? 'سفارش لیمیت یا استاپ منتظری ندارید.' : 'No open pending orders.'}
              </div>
            ) : (
              <table className="w-full text-xs text-start border-collapse min-w-[780px]">
                <thead>
                  <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 px-2 text-start">{dt.colPairId}</th>
                    <th className="py-2 px-2 text-start">{dt.colType}</th>
                    <th className="py-2 px-2 text-start">{dt.colTrigger}</th>
                    <th className="py-2 px-2 text-start">{dt.colMarginLev}</th>
                    <th className="py-2 px-2 text-start">SL / TP</th>
                    <th className="py-2 px-2 text-end">{dt.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pendingOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-2 font-mono-num">
                        <span className="font-bold text-sky-500">{o.symbol}</span> · #{o.id}
                      </td>
                      <td className="py-2.5 px-2 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-500" />
                          {o.orderType} ({o.direction})
                        </span>
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                        ${fmtPrice(o.triggerPrice)}
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                        ${o.margin.toFixed(2)} ({o.leverage}x)
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 font-mono-num text-slate-500">
                        SL: {o.stopLoss ? `$${fmtPrice(o.stopLoss)}` : '—'} | TP:{' '}
                        {o.takeProfit ? `$${fmtPrice(o.takeProfit)}` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-end">
                        <button
                          type="button"
                          onClick={() => void handleCancelOrder(o.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded"
                        >
                          {dt.cancelOrderBtn}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bottomTab === 'history' && (
            closedPositions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fa' ? 'هنوز معامله بسته‌شده‌ای ثبت نشده است.' : 'No closed demo trades yet.'}
              </div>
            ) : (
              <table className="w-full text-xs text-start border-collapse min-w-[840px]">
                <thead>
                  <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 px-2 text-start">{dt.colPair}</th>
                    <th className="py-2 px-2 text-start">{dt.colSide}</th>
                    <th className="py-2 px-2 text-start">{dt.colEntryExit}</th>
                    <th className="py-2 px-2 text-start">{dt.colReason}</th>
                    <th className="py-2 px-2 text-start">{dt.colRealized}</th>
                    <th className="py-2 px-2 text-end">{dt.colCard}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {closedPositions.map((p) => {
                    const pnl = p.realizedPnl ?? 0;
                    const roe = p.roePercent ?? 0;
                    const reasonKey = p.closeReason || 'manual';
                    const reasonText = dt.closeReasons[reasonKey] || reasonKey;
                    return (
                      <tr key={p.id}>
                        <td className="py-2.5 px-2 font-mono-num font-bold">
                          {p.symbol} <span className="text-slate-400 font-normal">#{p.id}</span>
                        </td>
                        <td className="py-2.5 px-2 font-semibold">
                          {p.direction} {p.leverage}x
                        </td>
                        <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                          ${fmtPrice(p.entryPrice)} → ${fmtPrice(p.exitPrice)}
                        </td>
                        <td className="py-2.5 px-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                            {p.closeReason === 'liquidated' && <ShieldAlert className="w-3 h-3 text-rose-500" />}
                            {reasonText}
                          </span>
                        </td>
                        <td dir="ltr" className="py-2.5 px-2 font-mono-num">
                          <span
                            className={`font-bold ${
                              pnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)} ({roe >= 0 ? '+' : ''}
                            {roe.toFixed(1)}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-end">
                          <button
                            type="button"
                            onClick={() => setCardPosition(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-sky-600 hover:text-white rounded whitespace-nowrap"
                          >
                            <Award className="w-3 h-3 text-amber-500" />
                            <span>{dt.profitCardBtn}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          )}
        </div>
      </section>

      <DemoProfitCardModal
        isOpen={Boolean(cardPosition)}
        position={cardPosition}
        livePrice={cardPosition ? quotes[cardPosition.symbol] ?? null : null}
        lang={lang}
        hasTelegram={Boolean(user && telegramChatId)}
        onClose={() => setCardPosition(null)}
        onSendTelegramCard={handleSendTelegramCard}
      />
    </div>
  );
};
