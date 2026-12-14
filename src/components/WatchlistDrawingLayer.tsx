import {
  Check,
  Eye,
  EyeOff,
  GripVertical,
  Magnet,
  MousePointer2,
  Plus,
  Star,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type {
  AppLanguage,
  AppTheme,
  CandleBar,
  ChartDrawingPoint,
  ChartDrawingTool,
  ChartInterval,
  DrawingLineStyle,
  WatchlistChartDrawing,
} from '../../shared/types';
import {
  DRAWING_COLORS,
  FIB_LEVELS,
  buildParallelChannel,
  clipLineToBox,
  snapToCandleOhlc,
  timeToLogicalIndex,
  type ScreenPoint,
} from '../lib/chartDrawingMath';
import { formatPrice } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import { buildScopedStorageKey } from '../lib/scopedStorage';

type PinnableToolId = Exclude<ChartDrawingTool, 'cursor'> | 'magnet';

const PINNABLE_TOOLS_KEY = 'alarmview_watchlist_pinned_tools_v1';
const FAV_BAR_OPEN_KEY = 'alarmview_watchlist_fav_bar_open';
const FAV_BAR_POS_KEY = 'alarmview_watchlist_fav_bar_pos_v1';

const DEFAULT_PINNED_TOOLS: PinnableToolId[] = [
  'magnet',
  'fib',
  'range',
  'trendline',
  'ray',
  'vline',
  'hline',
  'channel',
];

const ALL_PINNABLE_ORDER: PinnableToolId[] = [
  'magnet',
  'trendline',
  'ray',
  'extended',
  'hline',
  'hray',
  'vline',
  'channel',
  'fib',
  'range',
];

interface WatchlistDrawingLayerProps {
  symbol: string;
  interval: ChartInterval;
  bars: CandleBar[];
  plotWidth: number;
  pane0Height: number;
  lang: AppLanguage;
  theme: AppTheme;
  userScopeKey?: string;
  activeTool: ChartDrawingTool;
  onChangeTool: (tool: ChartDrawingTool) => void;
  drawings: WatchlistChartDrawing[];
  onChangeDrawings: (next: WatchlistChartDrawing[], recordUndo?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  toScreen: (pt: ChartDrawingPoint) => ScreenPoint | null;
  toData: (x: number, y: number) => ChartDrawingPoint | null;
  renderTick: number;
  children: ReactNode;
}

type DragState =
  | {
      kind: 'vertex';
      drawingId: string;
      vertexIndex: number;
      startMouse: ScreenPoint;
      origPoints: ChartDrawingPoint[];
      hasMoved: boolean;
    }
  | {
      kind: 'move';
      drawingId: string;
      startMouse: ScreenPoint;
      origScreenPoints: ScreenPoint[];
      hasMoved: boolean;
    };

function ToolGlyph({ tool }: { tool: ChartDrawingTool }) {
  switch (tool) {
    case 'cursor':
      return <MousePointer2 className="w-3.5 h-3.5" />;
    case 'trendline':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="4" cy="13.5" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="14" cy="4.5" r="1.6" fill="currentColor" stroke="none" />
          <line x1="4" y1="13.5" x2="14" y2="4.5" />
        </svg>
      );
    case 'ray':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="4" cy="13.5" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="10.5" cy="7.5" r="1.4" fill="currentColor" stroke="none" />
          <line x1="4" y1="13.5" x2="15.5" y2="3" />
        </svg>
      );
    case 'extended':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="2" y1="15" x2="16" y2="3" />
          <circle cx="6.5" cy="11.1" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="11.5" cy="6.8" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'hline':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="2" y1="9" x2="16" y2="9" />
          <circle cx="9" cy="9" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'hray':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="4.5" cy="9" r="1.7" fill="currentColor" stroke="none" />
          <line x1="4.5" y1="9" x2="16" y2="9" />
        </svg>
      );
    case 'vline':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="9" y1="2" x2="9" y2="16" />
          <circle cx="9" cy="9" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'channel':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="2.5" y1="11.5" x2="14.5" y2="3.5" />
          <line x1="3.5" y1="15" x2="15.5" y2="7" />
          <line x1="3" y1="13.2" x2="15" y2="5.2" strokeDasharray="2 2" opacity="0.7" />
        </svg>
      );
    case 'fib':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <line x1="2.5" y1="4" x2="15.5" y2="4" />
          <line x1="2.5" y1="7.5" x2="15.5" y2="7.5" strokeDasharray="2 2" />
          <line x1="2.5" y1="11" x2="15.5" y2="11" strokeDasharray="2 2" />
          <line x1="2.5" y1="14.5" x2="15.5" y2="14.5" />
          <circle cx="4.5" cy="14.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="13.5" cy="4" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'range':
      return (
        <svg viewBox="0 0 18 18" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3.5" width="12" height="11" rx="1.5" fill="currentColor" fillOpacity="0.14" />
          <line x1="9" y1="12.5" x2="9" y2="5.5" />
          <polyline points="6.5,8 9,5.5 11.5,8" />
        </svg>
      );
  }
}

function WatchlistDrawingLayer({
  symbol,
  interval,
  bars,
  plotWidth,
  pane0Height,
  lang,
  theme,
  userScopeKey,
  activeTool,
  onChangeTool,
  drawings,
  onChangeDrawings,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  toScreen,
  toData,
  renderTick,
  children,
}: WatchlistDrawingLayerProps) {
  const t = getTranslations(lang);
  const wa = t.watchlistAnalysis;
  const pinnedToolsStorageKey = buildScopedStorageKey(
    PINNABLE_TOOLS_KEY,
    userScopeKey,
  );
  const favBarOpenStorageKey = buildScopedStorageKey(
    FAV_BAR_OPEN_KEY,
    userScopeKey,
  );
  const favBarPosStorageKey = buildScopedStorageKey(
    FAV_BAR_POS_KEY,
    userScopeKey,
  );

  const [drawingsVisible, setDrawingsVisible] = useState<boolean>(true);
  const [magnetEnabled, setMagnetEnabled] = useState<boolean>(false);
  const [defaultColor, setDefaultColor] = useState<string>('#2962FF');
  const [defaultStyle, setDefaultStyle] = useState<DrawingLineStyle>('solid');
  const [colorMenuOpen, setColorMenuOpen] = useState<boolean>(false);

  const [pinnedTools, setPinnedTools] = useState<PinnableToolId[]>(() => {
    try {
      const raw = window.localStorage.getItem(pinnedToolsStorageKey);
      if (!raw) return DEFAULT_PINNED_TOOLS;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return DEFAULT_PINNED_TOOLS;
      const valid = parsed.filter((id): id is PinnableToolId =>
        ALL_PINNABLE_ORDER.includes(id as PinnableToolId),
      );
      return valid;
    } catch {
      return DEFAULT_PINNED_TOOLS;
    }
  });
  const [showFavBar, setShowFavBar] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(favBarOpenStorageKey);
      return raw === null ? true : raw === '1';
    } catch {
      return true;
    }
  });
  const [favBarPos, setFavBarPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = window.localStorage.getItem(favBarPosStorageKey);
      if (!raw) return { x: 18, y: -1 };
      const p = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof p.x === 'number' && typeof p.y === 'number') {
        return { x: p.x, y: p.y };
      }
      return { x: 18, y: -1 };
    } catch {
      return { x: 18, y: -1 };
    }
  });
  const [pinMenuOpen, setPinMenuOpen] = useState<boolean>(false);
  const [favBarDragging, setFavBarDragging] = useState<boolean>(false);
  const favBarDragOffsetRef = useRef<{ dx: number; dy: number }>({
    dx: 0,
    dy: 0,
  });
  const favBarRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const pinMenuRef = useRef<HTMLDivElement | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [draftPoints, setDraftPoints] = useState<ChartDrawingPoint[]>([]);
  const [cursorData, setCursorData] = useState<ChartDrawingPoint | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const togglePinTool = useCallback(
    (id: PinnableToolId) => {
      setPinnedTools((prev) => {
        const exists = prev.includes(id);
        const next = exists
          ? prev.filter((item) => item !== id)
          : [...prev, id];
        try {
          window.localStorage.setItem(
            pinnedToolsStorageKey,
            JSON.stringify(next),
          );
        } catch {
          // Ignore storage error
        }
        return next;
      });
    },
    [pinnedToolsStorageKey],
  );

  const toggleFavBarVisible = useCallback(() => {
    setShowFavBar((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(favBarOpenStorageKey, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, [favBarOpenStorageKey]);

  useEffect(() => {
    if (!favBarDragging) return;
    const onMove = (e: PointerEvent) => {
      const wrap = canvasWrapperRef.current;
      const bar = favBarRef.current;
      if (!wrap || !bar) return;
      const rect = wrap.getBoundingClientRect();
      const maxX = Math.max(8, rect.width - bar.offsetWidth - 16);
      const maxY = Math.max(8, rect.height - bar.offsetHeight - 36);
      const nx = Math.max(
        8,
        Math.min(maxX, e.clientX - rect.left - favBarDragOffsetRef.current.dx),
      );
      const ny = Math.max(
        8,
        Math.min(maxY, e.clientY - rect.top - favBarDragOffsetRef.current.dy),
      );
      setFavBarPos({ x: nx, y: ny });
    };
    const onUp = () => {
      setFavBarDragging(false);
      setFavBarPos((curr) => {
        try {
          window.localStorage.setItem(
            favBarPosStorageKey,
            JSON.stringify(curr),
          );
        } catch {
          // Ignore storage error
        }
        return curr;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [favBarDragging]);

  // Clear in-progress draft when switching symbol or cancelling tool
  useEffect(() => {
    setDraftPoints([]);
    setSelectedId(null);
    setHoveredId(null);
    setDragState(null);
  }, [symbol]);

  useEffect(() => {
    if (activeTool === 'cursor') {
      setDraftPoints([]);
      setCursorData(null);
    } else {
      setSelectedId(null);
    }
  }, [activeTool]);

  useEffect(() => {
    if (!colorMenuOpen && !pinMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (
        colorMenuOpen &&
        colorMenuRef.current &&
        !colorMenuRef.current.contains(e.target as Node)
      ) {
        setColorMenuOpen(false);
      }
      if (
        pinMenuOpen &&
        pinMenuRef.current &&
        !pinMenuRef.current.contains(e.target as Node)
      ) {
        setPinMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [colorMenuOpen, pinMenuOpen]);

  // Keyboard shortcuts: Escape, Delete/Backspace, Ctrl/Cmd+Z, Ctrl/Cmd+Y / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (pinMenuOpen) {
          setPinMenuOpen(false);
          return;
        }
        if (draftPoints.length > 0) {
          setDraftPoints([]);
        } else if (activeTool !== 'cursor') {
          onChangeTool('cursor');
        } else if (selectedId) {
          setSelectedId(null);
        }
        return;
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId &&
        drawings.some((d) => d.id === selectedId)
      ) {
        e.preventDefault();
        const next = drawings.filter((d) => d.id !== selectedId);
        onChangeDrawings(next, true);
        setSelectedId(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (canUndo) {
          e.preventDefault();
          onUndo();
        }
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' ||
          (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (canRedo) {
          e.preventDefault();
          onRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTool,
    canRedo,
    canUndo,
    draftPoints.length,
    drawings,
    onChangeDrawings,
    onChangeTool,
    onRedo,
    onUndo,
    pinMenuOpen,
    selectedId,
  ]);

  const resolvePointerData = useCallback(
    (clientX: number, clientY: number): ChartDrawingPoint | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const raw = toData(x, y);
      if (!raw) return null;
      return magnetEnabled
        ? snapToCandleOhlc(bars, raw.time, raw.price, interval)
        : raw;
    },
    [bars, interval, magnetEnabled, toData],
  );

  const commitNewDrawing = useCallback(
    (
      type: Exclude<ChartDrawingTool, 'cursor'>,
      pts: ChartDrawingPoint[],
    ) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `drw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const item: WatchlistChartDrawing = {
        id,
        type,
        points: pts,
        color: defaultColor,
        lineStyle: defaultStyle,
        lineWidth: 2,
        createdAt: new Date().toISOString(),
      };
      onChangeDrawings([...drawings, item], true);
      setDrawingsVisible(true);
      setDraftPoints([]);
      setCursorData(null);
      setSelectedId(id);
      onChangeTool('cursor');
    },
    [defaultColor, defaultStyle, drawings, onChangeDrawings, onChangeTool],
  );

  // Drawing canvas pointer handlers
  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;

    // Right click / cursor background click clears selection
    if (activeTool === 'cursor') {
      if (e.target === svgRef.current) {
        setSelectedId(null);
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    const pt = resolvePointerData(e.clientX, e.clientY);
    if (!pt) return;

    if (
      activeTool === 'hline' ||
      activeTool === 'hray' ||
      activeTool === 'vline'
    ) {
      commitNewDrawing(activeTool, [pt]);
      return;
    }

    if (activeTool === 'channel') {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
      } else if (draftPoints.length === 1) {
        setDraftPoints([draftPoints[0], pt]);
      } else {
        commitNewDrawing('channel', [draftPoints[0], draftPoints[1], pt]);
      }
      return;
    }

    // 2-point tools: trendline, ray, extended, fib, range
    if (draftPoints.length === 0) {
      setDraftPoints([pt]);
    } else {
      commitNewDrawing(activeTool, [draftPoints[0], pt]);
    }
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragState) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

      if (dragState.kind === 'vertex') {
        if (
          !dragState.hasMoved &&
          Math.hypot(x - dragState.startMouse.x, y - dragState.startMouse.y) <
            1.5
        ) {
          return;
        }
        const raw = toData(x, y);
        if (!raw) return;
        const pt = magnetEnabled
          ? snapToCandleOhlc(bars, raw.time, raw.price, interval)
          : raw;
        const next = drawings.map((d) => {
          if (d.id !== dragState.drawingId) return d;
          const nextPts = [...dragState.origPoints];
          nextPts[dragState.vertexIndex] = pt;
          return { ...d, points: nextPts };
        });
        const shouldRecord = !dragState.hasMoved;
        if (shouldRecord) {
          setDragState((prev) => (prev ? { ...prev, hasMoved: true } : null));
        }
        onChangeDrawings(next, shouldRecord);
        return;
      }

      if (dragState.kind === 'move') {
        const dx = x - dragState.startMouse.x;
        const dy = y - dragState.startMouse.y;
        if (!dragState.hasMoved && Math.hypot(dx, dy) < 1.5) {
          return;
        }
        const movedPts: ChartDrawingPoint[] = [];
        for (const origSp of dragState.origScreenPoints) {
          const converted = toData(origSp.x + dx, origSp.y + dy);
          if (!converted) return;
          movedPts.push(converted);
        }
        const next = drawings.map((d) =>
          d.id === dragState.drawingId ? { ...d, points: movedPts } : d,
        );
        const shouldRecord = !dragState.hasMoved;
        if (shouldRecord) {
          setDragState((prev) => (prev ? { ...prev, hasMoved: true } : null));
        }
        onChangeDrawings(next, shouldRecord);
        return;
      }
    }

    if (activeTool !== 'cursor') {
      const pt = resolvePointerData(e.clientX, e.clientY);
      if (pt) setCursorData(pt);
    }
  };

  const handleCanvasPointerUp = () => {
    if (dragState) {
      setDragState(null);
    }
  };

  const startVertexDrag = (
    e: ReactPointerEvent<SVGCircleElement>,
    drawing: WatchlistChartDrawing,
    vertexIndex: number,
  ) => {
    if (activeTool !== 'cursor') return;
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    setSelectedId(drawing.id);
    setDragState({
      kind: 'vertex',
      drawingId: drawing.id,
      vertexIndex,
      startMouse: { x: e.clientX - rect.left, y: e.clientY - rect.top },
      origPoints: drawing.points,
      hasMoved: false,
    });
    svg.setPointerCapture?.(e.pointerId);
  };

  const startBodyDrag = (
    e: ReactPointerEvent<SVGElement>,
    drawing: WatchlistChartDrawing,
    screenPts: ScreenPoint[],
  ) => {
    if (activeTool !== 'cursor') return;
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    setSelectedId(drawing.id);
    setDragState({
      kind: 'move',
      drawingId: drawing.id,
      startMouse: { x: e.clientX - rect.left, y: e.clientY - rect.top },
      origScreenPoints: screenPts,
      hasMoved: false,
    });
    svg.setPointerCapture?.(e.pointerId);
  };

  const selectedDrawing = useMemo(
    () => drawings.find((d) => d.id === selectedId) ?? null,
    [drawings, selectedId],
  );

  const updateSelectedProp = (patch: Partial<WatchlistChartDrawing>) => {
    if (!selectedDrawing) return;
    onChangeDrawings(
      drawings.map((d) =>
        d.id === selectedDrawing.id ? { ...d, ...patch } : d,
      ),
      true,
    );
  };

  const deleteSelected = () => {
    if (!selectedDrawing) return;
    onChangeDrawings(
      drawings.filter((d) => d.id !== selectedDrawing.id),
      true,
    );
    setSelectedId(null);
  };

  const toolItems: Array<{ id: ChartDrawingTool; label: string }> = [
    { id: 'cursor', label: wa.drawCursor },
    { id: 'trendline', label: wa.drawTrendline },
    { id: 'ray', label: wa.drawRay },
    { id: 'extended', label: wa.drawExtended },
    { id: 'hline', label: wa.drawHLine },
    { id: 'hray', label: wa.drawHRay },
    { id: 'vline', label: wa.drawVLine },
    { id: 'channel', label: wa.drawChannel },
    { id: 'fib', label: wa.drawFib },
    { id: 'range', label: wa.drawRange },
  ];

  // Build preview ghost drawing when actively placing points
  const previewDrawing = useMemo<WatchlistChartDrawing | null>(() => {
    if (activeTool === 'cursor' || !cursorData) {
      return null;
    }
    if (
      activeTool === 'hline' ||
      activeTool === 'hray' ||
      activeTool === 'vline'
    ) {
      return {
        id: '__preview__',
        type: activeTool,
        points: [cursorData],
        color: defaultColor,
        lineStyle: defaultStyle,
        lineWidth: 2,
        createdAt: '',
      };
    }
    if (draftPoints.length === 0) return null;
    if (activeTool === 'channel') {
      if (draftPoints.length === 1) {
        return {
          id: '__preview__',
          type: 'trendline',
          points: [draftPoints[0], cursorData],
          color: defaultColor,
          lineStyle: defaultStyle,
          lineWidth: 2,
          createdAt: '',
        };
      }
      return {
        id: '__preview__',
        type: 'channel',
        points: [draftPoints[0], draftPoints[1], cursorData],
        color: defaultColor,
        lineStyle: defaultStyle,
        lineWidth: 2,
        createdAt: '',
      };
    }
    return {
      id: '__preview__',
      type: activeTool,
      points: [draftPoints[0], cursorData],
      color: defaultColor,
      lineStyle: defaultStyle,
      lineWidth: 2,
      createdAt: '',
    };
  }, [activeTool, cursorData, defaultColor, defaultStyle, draftPoints]);

  const activeHintText = useMemo(() => {
    if (activeTool === 'cursor') return null;
    if (
      activeTool === 'hline' ||
      activeTool === 'hray' ||
      activeTool === 'vline'
    ) {
      return wa.drawHint1Pt;
    }
    if (activeTool === 'channel') return wa.drawHint3Pts;
    return wa.drawHint2Pts;
  }, [activeTool, wa]);

  // Render a single drawing (live or preview)
  const renderDrawingSvg = (
    drawing: WatchlistChartDrawing,
    isPreview: boolean,
  ) => {
    const screenPts: ScreenPoint[] = [];
    for (const pt of drawing.points) {
      const sp = toScreen(pt);
      if (!sp) return null;
      screenPts.push(sp);
    }

    const isSelected = !isPreview && selectedId === drawing.id;
    const isHovered = !isPreview && hoveredId === drawing.id;
    const strokeDash = drawing.lineStyle === 'dashed' ? '6 4' : undefined;
    const interactiveCursor = activeTool === 'cursor' ? 'move' : 'crosshair';
    const pointerEvt = isPreview ? 'none' : 'visibleStroke';
    const handleBg = theme === 'light' ? '#FFFFFF' : '#08090D';

    const renderHandles = () => {
      if (isPreview || (!isSelected && !isHovered)) return null;
      return screenPts.map((sp, idx) => (
        <circle
          key={`${drawing.id}-h-${idx}`}
          cx={sp.x}
          cy={sp.y}
          r={isSelected ? 5 : 4}
          fill={handleBg}
          stroke={drawing.color}
          strokeWidth={2}
          style={{ cursor: 'grab', pointerEvents: 'all' }}
          onPointerDown={(ev) => startVertexDrag(ev, drawing, idx)}
        />
      ));
    };

    if (drawing.type === 'hline' && screenPts.length >= 1) {
      const y = screenPts[0].y;
      if (y < -40 || y > pane0Height + 40) return null;
      const priceStr = `$${formatPrice(drawing.points[0].price)}`;
      const tagW = Math.max(58, priceStr.length * 6.8 + 12);
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.78 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <line
            x1={0}
            y1={y}
            x2={plotWidth}
            y2={y}
            stroke="transparent"
            strokeWidth={12}
            style={{ cursor: interactiveCursor, pointerEvents: pointerEvt }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={0}
            y1={y}
            x2={plotWidth}
            y2={y}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.8 : drawing.lineWidth}
            strokeDasharray={strokeDash}
            pointerEvents="none"
          />
          <g transform={`translate(${Math.max(4, plotWidth - tagW - 6)}, ${Math.max(4, Math.min(pane0Height - 20, y - 9))})`} pointerEvents="none">
            <rect
              width={tagW}
              height={18}
              rx={3}
              fill={drawing.color}
            />
            <text
              x={tagW / 2}
              y={12.5}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontFamily="'JetBrains Mono', monospace"
              fontWeight="700"
            >
              {priceStr}
            </text>
          </g>
          {renderHandles()}
        </g>
      );
    }

    if (drawing.type === 'hray' && screenPts.length >= 1) {
      const p0 = screenPts[0];
      const priceStr = `$${formatPrice(drawing.points[0].price)}`;
      const tagW = Math.max(58, priceStr.length * 6.8 + 12);
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.78 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <line
            x1={p0.x}
            y1={p0.y}
            x2={plotWidth}
            y2={p0.y}
            stroke="transparent"
            strokeWidth={12}
            style={{ cursor: interactiveCursor, pointerEvents: pointerEvt }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={p0.x}
            y1={p0.y}
            x2={plotWidth}
            y2={p0.y}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.8 : drawing.lineWidth}
            strokeDasharray={strokeDash}
            pointerEvents="none"
          />
          <g transform={`translate(${Math.max(4, plotWidth - tagW - 6)}, ${Math.max(4, Math.min(pane0Height - 20, p0.y - 9))})`} pointerEvents="none">
            <rect width={tagW} height={18} rx={3} fill={drawing.color} />
            <text
              x={tagW / 2}
              y={12.5}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontFamily="'JetBrains Mono', monospace"
              fontWeight="700"
            >
              {priceStr}
            </text>
          </g>
          {renderHandles()}
        </g>
      );
    }

    if (drawing.type === 'vline' && screenPts.length >= 1) {
      const x = screenPts[0].x;
      if (x < -40 || x > plotWidth + 40) return null;
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.78 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <line
            x1={x}
            y1={0}
            x2={x}
            y2={pane0Height}
            stroke="transparent"
            strokeWidth={12}
            style={{ cursor: interactiveCursor, pointerEvents: pointerEvt }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={x}
            y1={0}
            x2={x}
            y2={pane0Height}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.8 : drawing.lineWidth}
            strokeDasharray={strokeDash ?? '4 4'}
            pointerEvents="none"
          />
          {renderHandles()}
        </g>
      );
    }

    if (
      (drawing.type === 'trendline' ||
        drawing.type === 'ray' ||
        drawing.type === 'extended') &&
      screenPts.length >= 2
    ) {
      const mode =
        drawing.type === 'trendline'
          ? 'segment'
          : drawing.type === 'ray'
            ? 'ray'
            : 'extended';
      const seg = clipLineToBox(
        screenPts[0],
        screenPts[1],
        plotWidth,
        pane0Height,
        mode,
      );
      if (!seg) return null;
      const [sA, sB] = seg;
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.8 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <line
            x1={sA.x}
            y1={sA.y}
            x2={sB.x}
            y2={sB.y}
            stroke="transparent"
            strokeWidth={14}
            style={{ cursor: interactiveCursor, pointerEvents: pointerEvt }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={sA.x}
            y1={sA.y}
            x2={sB.x}
            y2={sB.y}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.8 : drawing.lineWidth}
            strokeDasharray={strokeDash}
            strokeLinecap="round"
            pointerEvents="none"
          />
          {renderHandles()}
        </g>
      );
    }

    if (drawing.type === 'channel' && screenPts.length >= 3) {
      const ch = buildParallelChannel(screenPts[0], screenPts[1], screenPts[2]);
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.8 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <polygon
            points={ch.polygon}
            fill={drawing.color}
            fillOpacity={isSelected ? 0.16 : 0.1}
            style={{ cursor: interactiveCursor, pointerEvents: isPreview ? 'none' : 'all' }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={ch.base[0].x}
            y1={ch.base[0].y}
            x2={ch.base[1].x}
            y2={ch.base[1].y}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.6 : drawing.lineWidth}
            strokeDasharray={strokeDash}
            pointerEvents="none"
          />
          <line
            x1={ch.parallel[0].x}
            y1={ch.parallel[0].y}
            x2={ch.parallel[1].x}
            y2={ch.parallel[1].y}
            stroke={drawing.color}
            strokeWidth={isSelected ? drawing.lineWidth + 0.6 : drawing.lineWidth}
            strokeDasharray={strokeDash}
            pointerEvents="none"
          />
          <line
            x1={ch.mid[0].x}
            y1={ch.mid[0].y}
            x2={ch.mid[1].x}
            y2={ch.mid[1].y}
            stroke={drawing.color}
            strokeWidth={1}
            strokeDasharray="4 4"
            opacity={0.7}
            pointerEvents="none"
          />
          {renderHandles()}
        </g>
      );
    }

    if (drawing.type === 'fib' && screenPts.length >= 2) {
      const [s1, s2] = screenPts;
      const p1 = drawing.points[0].price;
      const p2 = drawing.points[1].price;
      const xMin = Math.min(s1.x, s2.x);
      const xMax = Math.max(s1.x, s2.x, xMin + 96);
      const fibRows = FIB_LEVELS.map((lvl) => {
        const priceAt = p2 + (p1 - p2) * lvl.ratio;
        const yAt = s2.y + (s1.y - s2.y) * lvl.ratio;
        return { ...lvl, priceAt, yAt };
      });
      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.85 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          {fibRows.slice(0, -1).map((row, idx) => {
            const nextRow = fibRows[idx + 1];
            const topY = Math.min(row.yAt, nextRow.yAt);
            const bandH = Math.abs(nextRow.yAt - row.yAt);
            return (
              <rect
                key={`${drawing.id}-band-${row.label}`}
                x={xMin}
                y={topY}
                width={xMax - xMin}
                height={bandH}
                fill={nextRow.color}
                fillOpacity={0.07}
                style={{ cursor: interactiveCursor, pointerEvents: isPreview ? 'none' : 'all' }}
                onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
              />
            );
          })}
          <line
            x1={s1.x}
            y1={s1.y}
            x2={s2.x}
            y2={s2.y}
            stroke={drawing.color}
            strokeWidth={1.2}
            strokeDasharray="3 3"
            opacity={0.75}
            pointerEvents="none"
          />
          {fibRows.map((row) => (
            <g key={`${drawing.id}-lvl-${row.label}`} pointerEvents="none">
              <line
                x1={xMin}
                y1={row.yAt}
                x2={xMax}
                y2={row.yAt}
                stroke={row.color}
                strokeWidth={row.ratio === 0 || row.ratio === 1 || row.ratio === 0.618 ? 1.5 : 1.1}
                strokeDasharray={row.ratio === 0 || row.ratio === 1 ? undefined : '4 3'}
              />
              <text
                x={xMin + 4}
                y={row.yAt - 3}
                fill={row.color}
                fontSize="10"
                fontFamily="'JetBrains Mono', monospace"
                fontWeight="600"
              >
                {`${row.label} ($${formatPrice(row.priceAt)})`}
              </text>
            </g>
          ))}
          {renderHandles()}
        </g>
      );
    }

    if (drawing.type === 'range' && screenPts.length >= 2) {
      const [s1, s2] = screenPts;
      const p1 = drawing.points[0].price;
      const p2 = drawing.points[1].price;
      const diff = p2 - p1;
      const pct = p1 > 0 ? (diff / p1) * 100 : 0;
      const isUp = diff >= 0;
      const boxColor = isUp ? '#089981' : '#F23645';
      const xLeft = Math.min(s1.x, s2.x);
      const yTop = Math.min(s1.y, s2.y);
      const wBox = Math.max(4, Math.abs(s2.x - s1.x));
      const hBox = Math.max(4, Math.abs(s2.y - s1.y));
      const idx1 = timeToLogicalIndex(bars, drawing.points[0].time, interval);
      const idx2 = timeToLogicalIndex(bars, drawing.points[1].time, interval);
      const barCount =
        idx1 !== null && idx2 !== null ? Math.round(Math.abs(idx2 - idx1)) : 0;
      const badgeLabel = `${diff >= 0 ? '+' : ''}${formatPrice(Math.abs(diff))} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${barCount} bars`;
      const badgeW = Math.max(140, badgeLabel.length * 6.4 + 16);
      const badgeX = Math.max(
        6,
        Math.min(plotWidth - badgeW - 6, xLeft + wBox / 2 - badgeW / 2),
      );
      const badgeY = isUp
        ? Math.max(6, yTop - 26)
        : Math.min(pane0Height - 26, yTop + hBox + 6);

      return (
        <g
          key={drawing.id}
          opacity={isPreview ? 0.85 : 1}
          onMouseEnter={() => !isPreview && setHoveredId(drawing.id)}
          onMouseLeave={() => !isPreview && setHoveredId(null)}
        >
          <rect
            x={xLeft}
            y={yTop}
            width={wBox}
            height={hBox}
            fill={boxColor}
            fillOpacity={0.14}
            stroke={boxColor}
            strokeWidth={isSelected ? 1.8 : 1.2}
            strokeDasharray={strokeDash}
            style={{ cursor: interactiveCursor, pointerEvents: isPreview ? 'none' : 'all' }}
            onPointerDown={(ev) => startBodyDrag(ev, drawing, screenPts)}
          />
          <line
            x1={(s1.x + s2.x) / 2}
            y1={s1.y}
            x2={(s1.x + s2.x) / 2}
            y2={s2.y}
            stroke={boxColor}
            strokeWidth={1.4}
            pointerEvents="none"
          />
          <g transform={`translate(${badgeX}, ${badgeY})`} pointerEvents="none">
            <rect width={badgeW} height={20} rx={4} fill={boxColor} />
            <text
              x={badgeW / 2}
              y={13.5}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontFamily="'JetBrains Mono', monospace"
              fontWeight="700"
            >
              {badgeLabel}
            </text>
          </g>
          {renderHandles()}
        </g>
      );
    }

    return null;
  };

  const toolLabelMap = useMemo(() => {
    const m = new Map<PinnableToolId, string>();
    m.set('magnet', wa.drawMagnet);
    for (const item of toolItems) {
      if (item.id !== 'cursor') m.set(item.id, item.label);
    }
    return m;
  }, [toolItems, wa.drawMagnet]);

  const resolvedFavTop =
    favBarPos.y < 0
      ? Math.max(58, pane0Height - 54)
      : Math.max(12, Math.min(Math.max(12, pane0Height - 50), favBarPos.y));
  const resolvedFavLeft = Math.max(
    8,
    Math.min(Math.max(8, plotWidth - 220), favBarPos.x),
  );

  // Trigger coordinate recalculation cleanly on tick updates
  void renderTick;

  return (
    <div
      dir="ltr"
      className="relative flex-1 flex min-h-[420px] lg:min-h-[540px] w-full bg-white dark:bg-[#000000] select-none overflow-hidden"
    >
      {/* TradingView-style Left Drawing Toolbar (Watchlist Only) */}
      <div className="w-10 shrink-0 bg-white dark:bg-[#08090D] border-r border-slate-200 dark:border-[#1B1F2A] py-1.5 flex flex-col items-center gap-1 select-none z-30 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {toolItems.map((item) => {
          const isActive = activeTool === item.id;
          const pinnable = item.id !== 'cursor';
          const isPinned =
            pinnable && pinnedTools.includes(item.id as PinnableToolId);
          return (
            <div key={item.id} className="relative group/tool">
              <button
                type="button"
                onClick={() => onChangeTool(item.id)}
                onContextMenu={(e) => {
                  if (!pinnable) return;
                  e.preventDefault();
                  togglePinTool(item.id as PinnableToolId);
                }}
                title={
                  pinnable
                    ? `${item.label}`
                    : item.label
                }
                aria-pressed={isActive}
                className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2962FF] text-white shadow-xs'
                    : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141824]'
                }`}
              >
                <ToolGlyph tool={item.id} />
              </button>
              {pinnable && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePinTool(item.id as PinnableToolId);
                  }}
                  title={wa.pinToolsTitle}
                  className={`absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] shadow-xs transition-opacity cursor-pointer ${
                    isPinned
                      ? 'opacity-100 text-amber-500'
                      : 'opacity-0 group-hover/tool:opacity-100 text-slate-400 hover:text-amber-500'
                  }`}
                >
                  <Star
                    className={`w-2 h-2 ${isPinned ? 'fill-amber-400 text-amber-400' : ''}`}
                  />
                </button>
              )}
            </div>
          );
        })}

        <div className="w-5 h-px bg-slate-200 dark:bg-[#1B1F2A] my-0.5 shrink-0" />

        {/* Magnet Snap Toggle (Also Pinnable) */}
        <div className="relative group/tool">
          <button
            type="button"
            onClick={() => setMagnetEnabled((prev) => !prev)}
            onContextMenu={(e) => {
              e.preventDefault();
              togglePinTool('magnet');
            }}
            title={wa.drawMagnet}
            aria-pressed={magnetEnabled}
            className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
              magnetEnabled
                ? 'bg-amber-500/20 text-amber-600 dark:text-[#FBBF24] border border-amber-500/40'
                : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141824]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePinTool('magnet');
            }}
            title={wa.pinToolsTitle}
            className={`absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] shadow-xs transition-opacity cursor-pointer ${
              pinnedTools.includes('magnet')
                ? 'opacity-100 text-amber-500'
                : 'opacity-0 group-hover/tool:opacity-100 text-slate-400 hover:text-amber-500'
            }`}
          >
            <Star
              className={`w-2 h-2 ${pinnedTools.includes('magnet') ? 'fill-amber-400 text-amber-400' : ''}`}
            />
          </button>
        </div>

        {/* Active Color Swatch + Picker */}
        <div className="relative" ref={colorMenuRef}>
          <button
            type="button"
            onClick={() => setColorMenuOpen((prev) => !prev)}
            title={wa.drawLineStyle}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#141824] cursor-pointer"
          >
            <span
              className="w-3.5 h-3.5 rounded-full border border-white/40 shadow-xs"
              style={{ backgroundColor: defaultColor }}
            />
          </button>

          {colorMenuOpen && (
            <div className="fixed sm:absolute left-11 sm:left-full top-auto sm:top-0 ml-1.5 z-50 p-2 rounded-xl bg-white dark:bg-[#0B0E14] border border-slate-200 dark:border-[#232836] shadow-2xl flex flex-col gap-2 w-[132px]">
              <div className="grid grid-cols-6 gap-1">
                {DRAWING_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setDefaultColor(hex);
                      if (selectedDrawing) {
                        updateSelectedProp({ color: hex });
                      }
                      setColorMenuOpen(false);
                    }}
                    className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                      defaultColor === hex ? 'scale-125 ring-2 ring-white/60' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-200 dark:border-[#1B1F2A]">
                {(['solid', 'dashed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setDefaultStyle(st);
                      if (selectedDrawing) {
                        updateSelectedProp({ lineStyle: st });
                      }
                      setColorMenuOpen(false);
                    }}
                    className={`py-1 rounded text-[10px] font-mono-num cursor-pointer ${
                      defaultStyle === st
                        ? 'bg-[#2962FF] text-white font-semibold'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#141824]'
                    }`}
                  >
                    {st === 'solid' ? '───' : '- - -'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Toggle Drawings Visibility */}
        <button
          type="button"
          onClick={() => setDrawingsVisible((prev) => !prev)}
          title={wa.drawToggleVisibility}
          aria-pressed={!drawingsVisible}
          className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
            !drawingsVisible
              ? 'bg-slate-200 dark:bg-[#1C2232] text-slate-900 dark:text-white'
              : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141824]'
          }`}
        >
          {drawingsVisible ? (
            <Eye className="w-3.5 h-3.5" />
          ) : (
            <EyeOff className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Undo */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title={wa.drawUndo}
          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-[#94A3B8] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141824] disabled:opacity-30 cursor-pointer disabled:cursor-default"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        {/* Delete Selected or Clear All */}
        {selectedDrawing ? (
          <button
            type="button"
            onClick={deleteSelected}
            title={wa.drawDeleteSelected}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/15 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ) : (
          drawings.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeDrawings([], true);
                setSelectedId(null);
              }}
              title={wa.drawClearAll}
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )
        )}

        <div className="mt-auto pt-1 flex flex-col items-center gap-1 border-t border-slate-200 dark:border-[#1B1F2A] w-full">
          {/* Toggle Floating Favorite Drawing Tools Bar */}
          <button
            type="button"
            onClick={toggleFavBarVisible}
            aria-pressed={showFavBar}
            title={wa.toggleFavBarTooltip}
            className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
              showFavBar
                ? 'text-amber-500 bg-amber-500/12'
                : 'text-slate-400 dark:text-[#64748B] hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-[#141824]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${showFavBar ? 'fill-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Inner Chart Canvas Wrapper */}
      <div
        ref={canvasWrapperRef}
        className={`relative flex-1 min-w-0 min-h-[420px] lg:min-h-[540px] bg-white dark:bg-[#000000] overflow-hidden ${
          activeTool !== 'cursor' ? 'cursor-crosshair' : ''
        }`}
      >
        {children}

        {/* Draggable Floating Favorite Tools Toolbar (TradingView Image 2 Style) */}
        {showFavBar && (
          <div
            ref={favBarRef}
            dir="ltr"
            style={{
              left: `${resolvedFavLeft}px`,
              top: `${resolvedFavTop}px`,
            }}
            className="absolute z-[26] inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-white/95 dark:bg-[#161922]/95 border border-slate-200 dark:border-[#2A2E39] shadow-2xl backdrop-blur-xs"
          >
            {/* 6-Dot Drag Grip */}
            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 || !favBarRef.current || !canvasWrapperRef.current) {
                  return;
                }
                e.preventDefault();
                const barRect = favBarRef.current.getBoundingClientRect();
                favBarDragOffsetRef.current = {
                  dx: e.clientX - barRect.left,
                  dy: e.clientY - barRect.top,
                };
                setFavBarDragging(true);
              }}
              title={wa.pinToolsTitle}
              className="w-5 h-7 inline-flex items-center justify-center text-slate-400 dark:text-[#64748B] hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>

            {pinnedTools.map((pid) => {
              if (pid === 'magnet') {
                return (
                  <button
                    key="fav-magnet"
                    type="button"
                    onClick={() => setMagnetEnabled((prev) => !prev)}
                    title={wa.drawMagnet}
                    aria-pressed={magnetEnabled}
                    className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                      magnetEnabled
                        ? 'bg-amber-500/20 text-amber-600 dark:text-[#FBBF24]'
                        : 'text-slate-600 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#232836]'
                    }`}
                  >
                    <Magnet className="w-3.5 h-3.5" />
                  </button>
                );
              }
              const isAct = activeTool === pid;
              return (
                <button
                  key={`fav-${pid}`}
                  type="button"
                  onClick={() => onChangeTool(isAct ? 'cursor' : pid)}
                  title={toolLabelMap.get(pid) ?? pid}
                  aria-pressed={isAct}
                  className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                    isAct
                      ? 'bg-[#2962FF] text-white'
                      : 'text-slate-600 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#232836]'
                  }`}
                >
                  <ToolGlyph tool={pid} />
                </button>
              );
            })}

            <div className="w-px h-4 bg-slate-200 dark:bg-[#2A2E39] mx-0.5 shrink-0" />

            {/* Customize / Pin-Unpin Tools Popover Trigger */}
            <div className="relative" ref={pinMenuRef}>
              <button
                type="button"
                onClick={() => setPinMenuOpen((prev) => !prev)}
                title={wa.favBarPinMenuTooltip}
                className={`w-6 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                  pinMenuOpen
                    ? 'bg-[#2962FF] text-white'
                    : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#232836]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {pinMenuOpen && (
                <div
                  dir={lang === 'fa' ? 'rtl' : 'ltr'}
                  className={`absolute ${
                    resolvedFavTop > pane0Height * 0.5
                      ? 'bottom-full mb-2'
                      : 'top-full mt-2'
                  } right-0 z-50 w-56 p-1.5 rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] shadow-2xl flex flex-col gap-0.5`}
                >
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 dark:text-[#787B86] border-b border-slate-100 dark:border-[#232836] mb-0.5">
                    {wa.pinToolsTitle}
                  </div>
                  {ALL_PINNABLE_ORDER.map((pid) => {
                    const checked = pinnedTools.includes(pid);
                    return (
                      <button
                        key={`pin-opt-${pid}`}
                        type="button"
                        onClick={() => togglePinTool(pid)}
                        className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#1E222D] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0 truncate">
                          <span className="shrink-0 text-slate-500 dark:text-[#94A3B8]">
                            {pid === 'magnet' ? (
                              <Magnet className="w-3.5 h-3.5" />
                            ) : (
                              <ToolGlyph tool={pid} />
                            )}
                          </span>
                          <span className="truncate">
                            {toolLabelMap.get(pid) ?? pid}
                          </span>
                        </span>
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#2962FF] text-white'
                              : 'border border-slate-300 dark:border-[#363A45]'
                          }`}
                        >
                          {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Pane-0 SVG Drawing Surface */}
        {plotWidth > 10 && pane0Height > 10 && (
          <svg
            ref={svgRef}
            width={plotWidth}
            height={pane0Height}
            viewBox={`0 0 ${plotWidth} ${pane0Height}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onPointerLeave={() => {
              if (!dragState) setCursorData(null);
            }}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              zIndex: 18,
              overflow: 'hidden',
              cursor:
                activeTool !== 'cursor'
                  ? 'crosshair'
                  : dragState
                    ? 'grabbing'
                    : 'default',
              pointerEvents:
                activeTool !== 'cursor' || dragState ? 'all' : 'none',
            }}
          >
            {drawingsVisible &&
              drawings.map((drawing) => renderDrawingSvg(drawing, false))}
            {previewDrawing && renderDrawingSvg(previewDrawing, true)}
          </svg>
        )}

        {/* Active Drawing Prompt Pill */}
        {activeHintText && (
          <div className="pointer-events-none absolute top-3 right-20 z-[25] hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#2962FF]/90 text-white text-[11px] font-medium shadow-md">
            <span>{activeHintText}</span>
          </div>
        )}

        {/* Floating Inspector Toolbar for Selected Drawing */}
        {selectedDrawing && activeTool === 'cursor' && (
          <div
            dir="ltr"
            className="absolute top-3 right-20 z-30 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/95 dark:bg-[#0B0E14]/95 border border-slate-200 dark:border-[#232836] shadow-xl backdrop-blur-xs"
          >
            <div className="flex items-center gap-1">
              {DRAWING_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateSelectedProp({ color: hex })}
                  className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                    selectedDrawing.color === hex
                      ? 'scale-125 ring-2 ring-slate-900/40 dark:ring-white/80'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            <span className="w-px h-3.5 bg-slate-200 dark:bg-[#232836]" />

            <button
              type="button"
              onClick={() =>
                updateSelectedProp({
                  lineStyle:
                    selectedDrawing.lineStyle === 'solid' ? 'dashed' : 'solid',
                })
              }
              className="px-1.5 py-0.5 rounded text-[10px] font-mono-num text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141824] cursor-pointer"
              title={wa.drawLineStyle}
            >
              {selectedDrawing.lineStyle === 'solid' ? '───' : '- - -'}
            </button>

            <button
              type="button"
              onClick={() =>
                updateSelectedProp({
                  lineWidth:
                    selectedDrawing.lineWidth >= 3
                      ? 1
                      : selectedDrawing.lineWidth + 1,
                })
              }
              className="px-1.5 py-0.5 rounded text-[10px] font-mono-num text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141824] cursor-pointer"
            >
              {selectedDrawing.lineWidth}px
            </button>

            <span className="w-px h-3.5 bg-slate-200 dark:bg-[#232836]" />

            <button
              type="button"
              onClick={deleteSelected}
              title={wa.drawDeleteSelected}
              className="p-1 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(WatchlistDrawingLayer);
