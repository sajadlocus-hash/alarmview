import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Calculator,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  LineChart,
  OctagonAlert,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  AppLanguage,
  ChartInterval,
  CryptoPortfolio,
  MarketTicker,
  PortfolioAssetPeriodChanges,
  PortfolioBuyLot,
  PortfolioHistoryPoint,
  PortfolioHolding,
  PortfolioStrategy,
  WatchlistAsset,
} from '../../shared/types';
import {
  ALARM_SOUND_OPTIONS,
  getSavedDefaultAlarmSound,
  getSavedStopAlarmSound,
  getSavedTargetAlarmSound,
  normalizeAlarmSoundId,
  playAlarmSound,
  setSavedDefaultAlarmSound,
  setSavedStopAlarmSound,
  setSavedTargetAlarmSound,
  type AlarmSoundId,
} from '../lib/alarmSounds';
import { formatPrice } from '../lib/format';
import CoinBadge from './CoinBadge';

interface PortfolioViewProps {
  lang: AppLanguage;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  marketTickers: MarketTicker[];
  watchlistAssets: WatchlistAsset[];
  onSelectSymbolAndChart: (symbol: string, tf?: ChartInterval) => void;
}

interface PresetAllocation {
  symbol: string;
  baseAsset: string;
  nameFa: string;
  nameEn: string;
  weightPct: number;
}

const PORTFOLIO_PRESETS: Record<
  Exclude<PortfolioStrategy, 'custom'>,
  {
    nameFa: string;
    nameEn: string;
    descFa: string;
    descEn: string;
    allocations: PresetAllocation[];
  }
> = {
  conservative: {
    nameFa: 'سبد محافظه‌کار (ارزهای پایه)',
    nameEn: 'Conservative Core',
    descFa: 'تمرکز بر بیت‌کوین و اتریوم با کمترین نوسان سبد',
    descEn: 'Weighted toward BTC & ETH for lower volatility and core stability',
    allocations: [
      {
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        nameFa: 'بیت‌کوین',
        nameEn: 'Bitcoin',
        weightPct: 45,
      },
      {
        symbol: 'ETHUSDT',
        baseAsset: 'ETH',
        nameFa: 'اتریوم',
        nameEn: 'Ethereum',
        weightPct: 30,
      },
      {
        symbol: 'SOLUSDT',
        baseAsset: 'SOL',
        nameFa: 'سولانا',
        nameEn: 'Solana',
        weightPct: 15,
      },
      {
        symbol: 'BNBUSDT',
        baseAsset: 'BNB',
        nameFa: 'بایننس‌کوین',
        nameEn: 'BNB',
        weightPct: 10,
      },
    ],
  },
  balanced: {
    nameFa: 'سبد متعادل (رشد و ثبات)',
    nameEn: 'Balanced Growth',
    descFa: 'ترکیب متعادل ارزهای بزرگ و پروژه‌های لایه اول پیشرو',
    descEn: 'Balanced mix of large-caps and high-liquidity Layer-1 leaders',
    allocations: [
      {
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        nameFa: 'بیت‌کوین',
        nameEn: 'Bitcoin',
        weightPct: 30,
      },
      {
        symbol: 'ETHUSDT',
        baseAsset: 'ETH',
        nameFa: 'اتریوم',
        nameEn: 'Ethereum',
        weightPct: 25,
      },
      {
        symbol: 'SOLUSDT',
        baseAsset: 'SOL',
        nameFa: 'سولانا',
        nameEn: 'Solana',
        weightPct: 15,
      },
      {
        symbol: 'SUIUSDT',
        baseAsset: 'SUI',
        nameFa: 'سویی',
        nameEn: 'Sui',
        weightPct: 15,
      },
      {
        symbol: 'LINKUSDT',
        baseAsset: 'LINK',
        nameFa: 'چین‌لینک',
        nameEn: 'Chainlink',
        weightPct: 15,
      },
    ],
  },
  growth: {
    nameFa: 'سبد رشد بالا (آلت‌کوین‌ها)',
    nameEn: 'High-Growth Altcoins',
    descFa: 'تمرکز بر اکوسیستم‌های پرشتاب لایه ۱ و لایه ۲',
    descEn: 'Higher-beta exposure across active L1 & L2 ecosystems',
    allocations: [
      {
        symbol: 'SOLUSDT',
        baseAsset: 'SOL',
        nameFa: 'سولانا',
        nameEn: 'Solana',
        weightPct: 25,
      },
      {
        symbol: 'SUIUSDT',
        baseAsset: 'SUI',
        nameFa: 'سویی',
        nameEn: 'Sui',
        weightPct: 25,
      },
      {
        symbol: 'NEARUSDT',
        baseAsset: 'NEAR',
        nameFa: 'نیر پروتکل',
        nameEn: 'NEAR Protocol',
        weightPct: 20,
      },
      {
        symbol: 'ARBUSDT',
        baseAsset: 'ARB',
        nameFa: 'آربیتروم',
        nameEn: 'Arbitrum',
        weightPct: 15,
      },
      {
        symbol: 'AVAXUSDT',
        baseAsset: 'AVAX',
        nameFa: 'آوالانچ',
        nameEn: 'Avalanche',
        weightPct: 15,
      },
    ],
  },
};

const QUICK_COIN_CHIPS: WatchlistAsset[] = [
  { symbol: 'BTCUSDT', baseAsset: 'BTC', nameFa: 'بیت‌کوین', nameEn: 'Bitcoin' },
  { symbol: 'ETHUSDT', baseAsset: 'ETH', nameFa: 'اتریوم', nameEn: 'Ethereum' },
  { symbol: 'SOLUSDT', baseAsset: 'SOL', nameFa: 'سولانا', nameEn: 'Solana' },
  { symbol: 'SUIUSDT', baseAsset: 'SUI', nameFa: 'سویی', nameEn: 'Sui' },
  { symbol: 'TONUSDT', baseAsset: 'TON', nameFa: 'تون‌کوین', nameEn: 'Toncoin' },
  { symbol: 'BNBUSDT', baseAsset: 'BNB', nameFa: 'بایننس‌کوین', nameEn: 'BNB' },
  { symbol: 'XRPUSDT', baseAsset: 'XRP', nameFa: 'ریپل', nameEn: 'XRP' },
  { symbol: 'LINKUSDT', baseAsset: 'LINK', nameFa: 'چین‌لینک', nameEn: 'Chainlink' },
];

// Sleek Monochrome / Neutral Slate Palette matching the site aesthetic
const ALLOCATION_COLORS = [
  '#71717A', // Zinc 500
  '#A1A1AA', // Zinc 400
  '#52525B', // Zinc 600
  '#D4D4D8', // Zinc 300
  '#3F3F46', // Zinc 700
  '#94A3B8', // Slate 400
  '#64748B', // Slate 500
  '#475569', // Slate 600
  '#27272A', // Zinc 800
];

function formatUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0.00';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1000) {
    return `${sign}$${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) {
    return `${sign}$${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${sign}$${abs.toFixed(4)}`;
}

function formatQty(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  if (qty >= 1000) {
    return qty.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (qty >= 1) {
    return qty.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return qty.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

function formatHoldingDuration(
  isoDate: string | undefined,
  isFa: boolean,
): string {
  if (!isoDate) return isFa ? 'تازه ثبت‌شده' : 'Just added';
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return isFa ? 'تازه ثبت‌شده' : 'Just added';
  const diffMs = Math.max(0, Date.now() - parsed);
  const totalMins = Math.floor(diffMs / 60000);
  if (totalMins < 1) {
    return isFa ? 'کمتر از ۱ دقیقه' : '< 1m';
  }
  if (totalMins < 60) {
    return isFa ? `${totalMins} دقیقه` : `${totalMins}m`;
  }
  const totalHours = Math.floor(totalMins / 60);
  if (totalHours < 24) {
    return isFa ? `${totalHours} ساعت` : `${totalHours}h`;
  }
  const totalDays = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (totalDays < 60) {
    if (remHours > 0 && totalDays < 14) {
      return isFa
        ? `${totalDays} روز و ${remHours} ساعت`
        : `${totalDays}d ${remHours}h`;
    }
    return isFa ? `${totalDays} روز` : `${totalDays}d`;
  }
  const months = Math.floor(totalDays / 30);
  const remDays = totalDays % 30;
  if (remDays > 0) {
    return isFa
      ? `${months} ماه و ${remDays} روز`
      : `${months}mo ${remDays}d`;
  }
  return isFa ? `${months} ماه` : `${months}mo`;
}

function toDateInputValue(isoDate: string | undefined): string {
  if (!isoDate) return new Date().toISOString().slice(0, 10);
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return new Date().toISOString().slice(0, 10);
  return new Date(parsed).toISOString().slice(0, 10);
}

type SortKey = 'value' | 'pnl' | 'weight' | 'name';
type BatchSizingMode = 'usd' | 'qty' | 'pct';
type TpSlMode = 'price' | 'pct';

interface AddQueueItem {
  asset: WatchlistAsset;
  livePrice: number | null;
  entryPriceInput: string;
  usdAmountInput: string;
  qtyInput: string;
  weightPctInput: string;
  tpMode: TpSlMode;
  tpInput: string;
  slMode: TpSlMode | 'none';
  slInput: string;
  noteInput: string;
}

function PortfolioView({
  lang,
  authHeaders,
  marketTickers,
  watchlistAssets,
  onSelectSymbolAndChart,
}: PortfolioViewProps) {
  const isFa = lang === 'fa';

  const [portfolios, setPortfolios] = useState<CryptoPortfolio[]>([]);
  const [activePortfolioId, setActivePortfolioId] = useState<string>('');
  const [portfolioTickers, setPortfolioTickers] = useState<MarketTicker[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('value');

  // Create / Rename Portfolio Modal
  const [portfolioModal, setPortfolioModal] = useState<
    null | { mode: 'create' } | { mode: 'rename'; portfolio: CryptoPortfolio }
  >(null);
  const [portfolioNameInput, setPortfolioNameInput] = useState('');
  const [portfolioSaving, setPortfolioSaving] = useState(false);
  const [portfolioModalError, setPortfolioModalError] = useState<string | null>(
    null,
  );

  // Add Coin Modal (Multi-coin batch queue)
  const [addCoinOpen, setAddCoinOpen] = useState(false);
  const [coinSearchQuery, setCoinSearchQuery] = useState('');
  const [coinSearchResults, setCoinSearchResults] = useState<WatchlistAsset[]>(
    [],
  );
  const [searchingCoins, setSearchingCoins] = useState(false);
  const [addQueue, setAddQueue] = useState<AddQueueItem[]>([]);
  const [batchSizingMode, setBatchSizingMode] =
    useState<BatchSizingMode>('usd');
  const [batchTotalBudget, setBatchTotalBudget] = useState('1000');
  const [batchQuickTpPct, setBatchQuickTpPct] = useState('');
  const [batchQuickSlPct, setBatchQuickSlPct] = useState('');
  const [mergeExisting, setMergeExisting] = useState(true);
  const [submittingHolding, setSubmittingHolding] = useState(false);
  const [holdingError, setHoldingError] = useState<string | null>(null);

  // Edit Holding Modal
  const [editingHolding, setEditingHolding] = useState<PortfolioHolding | null>(
    null,
  );
  const [editQty, setEditQty] = useState('');
  const [editBuyPrice, setEditBuyPrice] = useState('');
  const [editTargetPrice, setEditTargetPrice] = useState('');
  const [editStopLoss, setEditStopLoss] = useState('');
  const [editAddedDate, setEditAddedDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editReactivate, setEditReactivate] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Spot Alarm Modal (Live Target / Stop Distance + Multi-Tone Alarm Sounds)
  const [spotAlarmHoldingId, setSpotAlarmHoldingId] = useState<string | null>(
    null,
  );
  const [spotTpInput, setSpotTpInput] = useState('');
  const [spotSlInput, setSpotSlInput] = useState('');
  const [spotSelectedSound, setSpotSelectedSound] = useState<AlarmSoundId>(
    () => getSavedDefaultAlarmSound(),
  );
  const spotTargetSound = useMemo(() => getSavedTargetAlarmSound(), []);
  const spotStopSound = useMemo(() => getSavedStopAlarmSound(), []);
  const [spotAlarmFilter, setSpotAlarmFilter] = useState<'all' | 'armed' | 'hit'>(
    'all',
  );
  const [clearingSpotAlarmId, setClearingSpotAlarmId] = useState<string | null>(
    null,
  );
  const [resettingSpotTargetId, setResettingSpotTargetId] = useState<
    string | null
  >(null);
  const [savingSpotAlarm, setSavingSpotAlarm] = useState(false);
  const [spotAlarmSavedMsg, setSpotAlarmSavedMsg] = useState<string | null>(
    null,
  );

  // Buy Lots & Weighted Average (DCA) Modal ("رو چه قیمتی چقدر خریدی و میانگین")
  const [dcaHoldingId, setDcaHoldingId] = useState<string | null>(null);
  const [dcaInputMode, setDcaInputMode] = useState<'usd' | 'qty'>('usd');
  const [dcaAmountInput, setDcaAmountInput] = useState('');
  const [dcaPriceInput, setDcaPriceInput] = useState('');
  const [dcaDateInput, setDcaDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [dcaNoteInput, setDcaNoteInput] = useState('');
  const [savingDcaLot, setSavingDcaLot] = useState(false);
  const [dcaError, setDcaError] = useState<string | null>(null);

  // Smart Basket Builder Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderStrategy, setBuilderStrategy] =
    useState<PortfolioStrategy>('balanced');
  const [builderName, setBuilderName] = useState('');
  const [builderBudget, setBuilderBudget] = useState('2000');
  const [builderAllocations, setBuilderAllocations] = useState<
    PresetAllocation[]
  >(() => PORTFOLIO_PRESETS.balanced.allocations.map((a) => ({ ...a })));
  const [builderSearch, setBuilderSearch] = useState('');
  const [builderSearchResults, setBuilderSearchResults] = useState<
    WatchlistAsset[]
  >([]);
  const [builderQuotes, setBuilderQuotes] = useState<Record<string, number>>(
    {},
  );
  const [quotingBuilder, setQuotingBuilder] = useState(false);
  const [buildingPortfolio, setBuildingPortfolio] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);

  // Allocation Donut hover/focus state
  const [hoveredSliceSymbol, setHoveredSliceSymbol] = useState<string | null>(
    null,
  );

  // Combined Overview Panel Tab ('allocation' vs 'chart') so the page stays un-crowded
  const [overviewTab, setOverviewTab] = useState<'allocation' | 'chart'>(
    'allocation',
  );

  // Portfolio Performance History & Period Comparison state
  const [historyPoints, setHistoryPoints] = useState<PortfolioHistoryPoint[]>([]);
  const [assetPeriodChanges, setAssetPeriodChanges] = useState<
    Record<string, PortfolioAssetPeriodChanges>
  >({});
  const [portfolioPeriodChanges, setPortfolioPeriodChanges] = useState<{
    change1dUsd: number;
    change1dPct: number;
    change7dUsd: number;
    change7dPct: number;
    change30dUsd: number;
    change30dPct: number;
  }>({
    change1dUsd: 0,
    change1dPct: 0,
    change7dUsd: 0,
    change7dPct: 0,
    change30dUsd: 0,
    change30dPct: 0,
  });
  const [pnlChartMode, setPnlChartMode] = useState<'line' | 'stacked_bar'>('stacked_bar');
  const [pnlChartRange, setPnlChartRange] = useState<'7d' | '14d' | '30d'>('14d');
  const [hoveredHistoryDate, setHoveredHistoryDate] = useState<string | null>(null);
  const [allocationPeriod, setAllocationPeriod] = useState<'1d' | '7d' | '30d'>('1d');

  // Share PnL Modal state
  const [shareTarget, setShareTarget] = useState<
    null | { kind: 'portfolio' } | { kind: 'coin'; holdingId: string }
  >(null);
  const [shareHideAmounts, setShareHideAmounts] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [downloadingSharePng, setDownloadingSharePng] = useState(false);
  const [shareEditingSl, setShareEditingSl] = useState(false);
  const [shareSlInput, setShareSlInput] = useState('');
  const [savingShareSl, setSavingShareSl] = useState(false);

  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  const fetchPortfolios = useCallback(async (forceFresh = false) => {
    try {
      const res = await fetch(
        forceFresh ? '/api/portfolios?fresh=1' : '/api/portfolios',
        {
          cache: 'no-store',
          headers: authHeadersRef.current(),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        activePortfolioId?: string;
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) {
        setPortfolios(data.portfolios);
      }
      if (typeof data.activePortfolioId === 'string') {
        setActivePortfolioId(data.activePortfolioId);
      }
      if (Array.isArray(data.tickers)) {
        setPortfolioTickers(data.tickers);
      }
    } catch {
      // Silent retry
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPortfolios(false);
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void fetchPortfolios(false);
      }
    }, 8000);
    return () => window.clearInterval(id);
  }, [fetchPortfolios]);

  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await fetchPortfolios(true);
    } finally {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => setRefreshing(false), 320);
    }
  };

  // Merge marketTickers + portfolioTickers so live updates stay instant
  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const tk of portfolioTickers) {
      map.set(tk.symbol, tk);
    }
    for (const tk of marketTickers) {
      map.set(tk.symbol, tk);
    }
    return map;
  }, [marketTickers, portfolioTickers]);

  const activePortfolio = useMemo(
    () =>
      portfolios.find((p) => p.id === activePortfolioId) ??
      portfolios[0] ??
      null,
    [activePortfolioId, portfolios],
  );

  const activePortfolioHoldingsKey = useMemo(() => {
    if (!activePortfolio) return '';
    return `${activePortfolio.id}:${activePortfolio.holdings
      .map((h) => `${h.symbol}:${h.quantity}:${h.avgBuyPrice}:${h.status ?? 'active'}`)
      .join('|')}`;
  }, [activePortfolio]);

  useEffect(() => {
    if (!activePortfolio || activePortfolio.holdings.length === 0) {
      setHistoryPoints([]);
      setAssetPeriodChanges({});
      return;
    }
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const res = await fetch(
          `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/history`,
          {
            cache: 'no-store',
            signal: controller.signal,
            headers: authHeadersRef.current(),
          },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          history?: PortfolioHistoryPoint[];
          assetPeriodChanges?: Record<string, PortfolioAssetPeriodChanges>;
          portfolioPeriodChanges?: {
            change1dUsd: number;
            change1dPct: number;
            change7dUsd: number;
            change7dPct: number;
            change30dUsd: number;
            change30dPct: number;
          };
        };
        if (!active) return;
        if (Array.isArray(data.history)) {
          setHistoryPoints(data.history);
        }
        if (data.assetPeriodChanges && typeof data.assetPeriodChanges === 'object') {
          setAssetPeriodChanges(data.assetPeriodChanges);
        }
        if (data.portfolioPeriodChanges) {
          setPortfolioPeriodChanges(data.portfolioPeriodChanges);
        }
      } catch {
        // Silent
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activePortfolio, activePortfolioHoldingsKey]);

  // Enrich holdings with live market valuation, buy lots, holding duration, and distances to Target & Stop
  const enrichedHoldings = useMemo(() => {
    if (!activePortfolio) return [];
    const preliminary = activePortfolio.holdings.map((h) => {
      const tk = tickerMap.get(h.symbol);
      const marketPrice =
        tk && Number.isFinite(tk.price) && tk.price > 0
          ? tk.price
          : h.avgBuyPrice;
      const isStoppedOut =
        h.status === 'stopped_out' &&
        typeof h.stoppedOutPrice === 'number' &&
        Number.isFinite(h.stoppedOutPrice) &&
        h.stoppedOutPrice > 0;
      const livePrice = isStoppedOut ? h.stoppedOutPrice! : marketPrice;
      const change24h = isStoppedOut ? 0 : (tk?.change24h ?? 0);
      const currentValue = h.quantity * livePrice;
      const costBasis = h.quantity * h.avgBuyPrice;
      const pnlUsd = currentValue - costBasis;
      const pnlPct = costBasis > 0 ? (pnlUsd / costBasis) * 100 : 0;

      const buyLots: PortfolioBuyLot[] =
        Array.isArray(h.buyLots) && h.buyLots.length > 0
          ? h.buyLots
          : [
              {
                id: `${h.id}-initial`,
                quantity: h.quantity,
                buyPrice: h.avgBuyPrice,
                usdAmount: h.quantity * h.avgBuyPrice,
                purchasedAt: h.addedAt,
                note: h.note ?? '',
              },
            ];

      const earliestDate =
        buyLots
          .map((l) => l.purchasedAt)
          .filter(Boolean)
          .sort()[0] ?? h.addedAt;

      // Live distance to Target (TP) & Stop Loss (SL) on Spot
      const targetPrice =
        typeof h.targetPrice === 'number' && h.targetPrice > 0
          ? h.targetPrice
          : null;
      const stopLossPrice =
        typeof h.stopLossPrice === 'number' && h.stopLossPrice > 0
          ? h.stopLossPrice
          : null;

      const toTargetUsd =
        targetPrice && livePrice > 0 ? targetPrice - livePrice : null;
      const toTargetPct =
        targetPrice && livePrice > 0
          ? ((targetPrice - livePrice) / livePrice) * 100
          : null;
      const targetReachedAt = h.targetReachedAt ?? null;
      const isTargetReached =
        Boolean(targetReachedAt) ||
        (targetPrice !== null && livePrice > 0 && livePrice >= targetPrice);
      const estTpProfitUsd =
        targetPrice !== null ? (targetPrice - h.avgBuyPrice) * h.quantity : null;

      const toStopUsd =
        stopLossPrice && livePrice > 0 ? stopLossPrice - livePrice : null;
      const toStopPct =
        stopLossPrice && livePrice > 0
          ? ((stopLossPrice - livePrice) / livePrice) * 100
          : null;
      const estSlPnlUsd =
        stopLossPrice !== null
          ? (stopLossPrice - h.avgBuyPrice) * h.quantity
          : null;

      return {
        holding: h,
        buyLots,
        earliestDate,
        holdingDurationLabel: formatHoldingDuration(earliestDate, isFa),
        isStoppedOut,
        marketPrice,
        livePrice,
        hasLiveTicker: Boolean(tk && tk.price > 0),
        change24h,
        currentValue,
        costBasis,
        pnlUsd,
        pnlPct,
        targetPrice,
        stopLossPrice,
        targetReachedAt,
        toTargetUsd,
        toTargetPct,
        isTargetReached,
        estTpProfitUsd,
        toStopUsd,
        toStopPct,
        estSlPnlUsd,
        weightPct: 0,
      };
    });

    const totalVal = preliminary.reduce((acc, row) => acc + row.currentValue, 0);
    return preliminary.map((row) => ({
      ...row,
      weightPct: totalVal > 0 ? (row.currentValue / totalVal) * 100 : 0,
    }));
  }, [activePortfolio, isFa, tickerMap]);

  const spotAlarmHoldings = useMemo(
    () =>
      enrichedHoldings.filter(
        (r) => r.targetPrice !== null || r.stopLossPrice !== null,
      ),
    [enrichedHoldings],
  );

  const filteredSpotAlarms = useMemo(() => {
    if (spotAlarmFilter === 'armed') {
      return spotAlarmHoldings.filter(
        (r) => !r.isTargetReached && !r.isStoppedOut,
      );
    }
    if (spotAlarmFilter === 'hit') {
      return spotAlarmHoldings.filter(
        (r) => r.isTargetReached || r.isStoppedOut,
      );
    }
    return spotAlarmHoldings;
  }, [spotAlarmFilter, spotAlarmHoldings]);

  // Live audio alert watcher for Spot Target / Stop Loss while viewing portfolio
  const triggeredSpotAudioRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const row of enrichedHoldings) {
      const h = row.holding;
      if (row.isStoppedOut && h.stopLossPrice) {
        const stopKey = `stop:${h.id}:${h.stoppedOutAt ?? h.stopLossPrice}`;
        if (!triggeredSpotAudioRef.current.has(stopKey)) {
          triggeredSpotAudioRef.current.add(stopKey);
        }
      }
      if (h.targetReachedAt && h.targetPrice) {
        const tpPersistedKey = `tp:${h.id}:${h.targetPrice}`;
        if (!triggeredSpotAudioRef.current.has(tpPersistedKey)) {
          triggeredSpotAudioRef.current.add(tpPersistedKey);
        }
      }
      if (!row.hasLiveTicker || row.livePrice <= 0) continue;
      if (!h.targetReachedAt && h.targetPrice && row.livePrice >= h.targetPrice) {
        const tpKey = `tp:${h.id}:${h.targetPrice}`;
        if (!triggeredSpotAudioRef.current.has(tpKey)) {
          triggeredSpotAudioRef.current.add(tpKey);
          const sound = h.spotAlarmSound
            ? normalizeAlarmSoundId(h.spotAlarmSound, spotTargetSound)
            : spotTargetSound;
          playAlarmSound(sound);
        }
      }
      if (
        !row.isStoppedOut &&
        h.stopLossPrice &&
        row.livePrice <= h.stopLossPrice
      ) {
        const slKey = `sl:${h.id}:${h.stopLossPrice}`;
        if (!triggeredSpotAudioRef.current.has(slKey)) {
          triggeredSpotAudioRef.current.add(slKey);
          const sound = h.spotAlarmSound
            ? normalizeAlarmSoundId(h.spotAlarmSound, spotStopSound)
            : spotStopSound;
          playAlarmSound(sound);
        }
      }
    }
  }, [enrichedHoldings, spotStopSound, spotTargetSound]);

  const summary = useMemo(() => {
    let totalValue = 0;
    let totalCost = 0;
    let weighted24hUsd = 0;
    let stoppedOutCount = 0;
    for (const item of enrichedHoldings) {
      totalValue += item.currentValue;
      totalCost += item.costBasis;
      if (item.isStoppedOut) {
        stoppedOutCount += 1;
      } else {
        const prev24hValue =
          item.change24h > -99
            ? item.currentValue / (1 + item.change24h / 100)
            : item.currentValue;
        weighted24hUsd += item.currentValue - prev24hValue;
      }
    }
    const netPnlUsd = totalValue - totalCost;
    const netPnlPct = totalCost > 0 ? (netPnlUsd / totalCost) * 100 : 0;
    const prevTotal = totalValue - weighted24hUsd;
    const change24hPct = prevTotal > 0 ? (weighted24hUsd / prevTotal) * 100 : 0;
    return {
      totalValue,
      totalCost,
      netPnlUsd,
      netPnlPct,
      change24hUsd: weighted24hUsd,
      change24hPct,
      stoppedOutCount,
    };
  }, [enrichedHoldings]);

  const allocationSegments = useMemo(() => {
    const sorted = [...enrichedHoldings].sort(
      (a, b) => b.currentValue - a.currentValue,
    );
    const maxSlices = 8;
    const top = sorted.slice(0, maxSlices).map((item, idx) => {
      const pChg = assetPeriodChanges[item.holding.symbol];
      const change1dPct = item.isStoppedOut
        ? 0
        : (pChg?.change1dPct ?? item.change24h);
      const change7dPct = pChg?.change7dPct ?? change1dPct;
      const change30dPct = pChg?.change30dPct ?? item.pnlPct;
      const costWeightPct =
        summary.totalCost > 0 ? (item.costBasis / summary.totalCost) * 100 : item.weightPct;
      return {
        symbol: item.holding.symbol,
        baseAsset: item.holding.baseAsset,
        quantity: item.holding.quantity,
        costBasis: item.costBasis,
        costWeightPct,
        weightPct: item.weightPct,
        currentValue: item.currentValue,
        pnlUsd: item.pnlUsd,
        pnlPct: item.pnlPct,
        change1dPct,
        change7dPct,
        change30dPct,
        color: ALLOCATION_COLORS[idx % (ALLOCATION_COLORS.length - 1)],
      };
    });
    if (sorted.length > maxSlices) {
      const restItems = sorted.slice(maxSlices);
      const restWeight = restItems.reduce((acc, item) => acc + item.weightPct, 0);
      const restVal = restItems.reduce((acc, item) => acc + item.currentValue, 0);
      const restCost = restItems.reduce((acc, item) => acc + item.costBasis, 0);
      const restCostWeight =
        summary.totalCost > 0 ? (restCost / summary.totalCost) * 100 : restWeight;
      top.push({
        symbol: 'OTHER',
        baseAsset: isFa ? 'سایر' : 'Other',
        quantity: 0,
        costBasis: restCost,
        costWeightPct: restCostWeight,
        weightPct: restWeight,
        currentValue: restVal,
        pnlUsd: restVal - restCost,
        pnlPct: restCost > 0 ? ((restVal - restCost) / restCost) * 100 : 0,
        change1dPct: 0,
        change7dPct: 0,
        change30dPct: 0,
        color: ALLOCATION_COLORS[ALLOCATION_COLORS.length - 1],
      });
    }
    return top;
  }, [assetPeriodChanges, enrichedHoldings, isFa, summary.totalCost]);

  const colorBySymbol = useMemo(() => {
    const map = new Map<string, string>();
    allocationSegments.forEach((seg) => {
      map.set(seg.symbol, seg.color);
    });
    return map;
  }, [allocationSegments]);

  // Synchronize today's live point into the history series so charts always reflect instant live prices
  const liveHistorySeries = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const liveAssets = enrichedHoldings.map((row) => ({
      symbol: row.holding.symbol,
      baseAsset: row.holding.baseAsset,
      costBasis: row.costBasis,
      valueUsd: row.currentValue,
      costSharePct:
        summary.totalCost > 0 ? (row.costBasis / summary.totalCost) * 100 : row.weightPct,
      valueSharePct: row.weightPct,
      pnlUsd: row.pnlUsd,
      pnlPct: row.pnlPct,
    }));

    const liveTodayPoint: PortfolioHistoryPoint = {
      date: todayIso,
      timestampSec: Math.floor(Date.parse(`${todayIso}T00:00:00Z`) / 1000),
      totalCost: summary.totalCost,
      totalValue: summary.totalValue,
      netPnlUsd: summary.netPnlUsd,
      netPnlPct: summary.netPnlPct,
      dailyChangeUsd: summary.change24hUsd,
      dailyChangePct: summary.change24hPct,
      isRecordedSnapshot: true,
      assets: liveAssets,
    };

    if (historyPoints.length === 0) {
      return [liveTodayPoint];
    }

    const cloned = [...historyPoints];
    const lastIdx = cloned.length - 1;
    if (cloned[lastIdx].date === todayIso) {
      cloned[lastIdx] = liveTodayPoint;
    } else {
      cloned.push(liveTodayPoint);
    }
    return cloned;
  }, [enrichedHoldings, historyPoints, summary]);

  const visibleHistorySeries = useMemo(() => {
    const count = pnlChartRange === '7d' ? 7 : pnlChartRange === '14d' ? 14 : 30;
    return liveHistorySeries.slice(-count);
  }, [liveHistorySeries, pnlChartRange]);

  const activeHistoryPoint = useMemo(() => {
    if (visibleHistorySeries.length === 0) return null;
    if (hoveredHistoryDate) {
      const found = visibleHistorySeries.find((pt) => pt.date === hoveredHistoryDate);
      if (found) return found;
    }
    return visibleHistorySeries[visibleHistorySeries.length - 1];
  }, [hoveredHistoryDate, visibleHistorySeries]);

  const formatShortDateLabel = useCallback(
    (dateIso: string) => {
      try {
        const dt = new Date(`${dateIso}T12:00:00Z`);
        return dt.toLocaleDateString(isFa ? 'fa-IR' : 'en-US', {
          month: 'short',
          day: 'numeric',
        });
      } catch {
        return dateIso.slice(5);
      }
    },
    [isFa],
  );

  const donutGeometry = useMemo(() => {
    const radius = 70;
    const circumference = 2 * Math.PI * radius;
    const count = allocationSegments.length;
    const gap = count > 1 ? 3.5 : 0;
    let offsetAcc = 0;
    return allocationSegments.map((seg) => {
      const rawLen = Math.max(0, (seg.weightPct / 100) * circumference);
      const visibleLen =
        count > 1 ? Math.max(1.5, rawLen - gap) : rawLen;
      const strokeDasharray = `${visibleLen} ${circumference}`;
      const strokeDashoffset = -offsetAcc;
      offsetAcc += rawLen;
      return {
        ...seg,
        radius,
        circumference,
        strokeDasharray,
        strokeDashoffset,
      };
    });
  }, [allocationSegments]);

  const focusedSlice = useMemo(
    () =>
      allocationSegments.find((seg) => seg.symbol === hoveredSliceSymbol) ?? null,
    [allocationSegments, hoveredSliceSymbol],
  );

  const visibleHoldings = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const filtered = q
      ? enrichedHoldings.filter(
          (row) =>
            row.holding.baseAsset.toUpperCase().includes(q) ||
            row.holding.symbol.toUpperCase().includes(q) ||
            row.holding.nameEn.toUpperCase().includes(q) ||
            row.holding.nameFa.includes(searchQuery.trim()),
        )
      : enrichedHoldings;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'pnl':
          return b.pnlPct - a.pnlPct;
        case 'weight':
          return b.weightPct - a.weightPct;
        case 'name':
          return a.holding.baseAsset.localeCompare(b.holding.baseAsset);
        default:
          return b.currentValue - a.currentValue;
      }
    });
  }, [enrichedHoldings, searchQuery, sortBy]);

  // Live USDT search for Add Coin modal
  useEffect(() => {
    if (!addCoinOpen) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setSearchingCoins(true);
        try {
          const res = await fetch(
            `/api/market/search?q=${encodeURIComponent(coinSearchQuery)}&limit=18`,
            { headers: authHeadersRef.current() },
          );
          if (!res.ok) return;
          const data = (await res.json()) as { results?: WatchlistAsset[] };
          if (active && Array.isArray(data.results)) {
            setCoinSearchResults(data.results);
          }
        } catch {
          // Silent
        } finally {
          if (active) setSearchingCoins(false);
        }
      })();
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [addCoinOpen, coinSearchQuery]);

  // Live USDT search inside Builder modal
  useEffect(() => {
    if (!builderOpen) return;
    const q = builderSearch.trim();
    if (!q) {
      setBuilderSearchResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(
            `/api/market/search?q=${encodeURIComponent(q)}&limit=10`,
            { headers: authHeadersRef.current() },
          );
          if (!res.ok) return;
          const data = (await res.json()) as { results?: WatchlistAsset[] };
          if (active && Array.isArray(data.results)) {
            setBuilderSearchResults(data.results);
          }
        } catch {
          // Silent
        }
      })();
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [builderOpen, builderSearch]);

  // Fetch live prices cleanly whenever Builder symbol composition changes
  const builderSymbolsKey = useMemo(
    () =>
      Array.from(new Set(builderAllocations.map((a) => a.symbol)))
        .sort()
        .join(','),
    [builderAllocations],
  );

  useEffect(() => {
    if (!builderOpen || !builderSymbolsKey) return;
    const symbols = builderSymbolsKey.split(',').filter(Boolean);
    if (symbols.length === 0) return;
    const controller = new AbortController();
    let active = true;
    setQuotingBuilder(true);
    void (async () => {
      try {
        const res = await fetch('/api/portfolios/quote-prices', {
          method: 'POST',
          signal: controller.signal,
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ symbols }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { tickers?: MarketTicker[] };
        if (!active || !Array.isArray(data.tickers)) return;
        const nextMap: Record<string, number> = {};
        for (const tk of data.tickers) {
          if (tk.price > 0) nextMap[tk.symbol] = tk.price;
        }
        setBuilderQuotes((prev) => ({ ...prev, ...nextMap }));
      } catch {
        // Silent
      } finally {
        if (active) setQuotingBuilder(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [builderOpen, builderSymbolsKey]);

  // Fetch live prices for all queued coins in Add Coin modal cleanly without races
  const addQueueSymbolsKey = useMemo(
    () =>
      Array.from(new Set(addQueue.map((item) => item.asset.symbol)))
        .sort()
        .join(','),
    [addQueue],
  );

  useEffect(() => {
    if (!addCoinOpen || !addQueueSymbolsKey) return;
    const symbols = addQueueSymbolsKey.split(',').filter(Boolean);
    if (symbols.length === 0) return;
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/portfolios/quote-prices', {
          method: 'POST',
          signal: controller.signal,
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ symbols }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { tickers?: MarketTicker[] };
        if (!active || !Array.isArray(data.tickers)) return;
        const priceBySym = new Map<string, number>();
        for (const tk of data.tickers) {
          if (tk.price > 0) priceBySym.set(tk.symbol, tk.price);
        }
        if (priceBySym.size === 0) return;
        setAddQueue((prev) =>
          prev.map((item) => {
            const p = priceBySym.get(item.asset.symbol);
            if (!p || p <= 0) return item;
            return {
              ...item,
              livePrice: p,
              entryPriceInput: item.entryPriceInput || String(p),
            };
          }),
        );
      } catch {
        // Silent
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [addCoinOpen, addQueueSymbolsKey]);

  const makeQueueItem = useCallback(
    (asset: WatchlistAsset, defaultWeightPct: string): AddQueueItem => {
      const localTk = tickerMap.get(asset.symbol);
      const localPrice =
        localTk && Number.isFinite(localTk.price) && localTk.price > 0
          ? localTk.price
          : null;
      return {
        asset,
        livePrice: localPrice,
        entryPriceInput: localPrice ? String(localPrice) : '',
        usdAmountInput: '500',
        qtyInput: '',
        weightPctInput: defaultWeightPct,
        tpMode: 'price',
        tpInput: '',
        slMode: 'price',
        slInput: '',
        noteInput: '',
      };
    },
    [tickerMap],
  );

  const handleToggleCoinInQueue = (asset: WatchlistAsset) => {
    setHoldingError(null);
    setAddQueue((prev) => {
      const exists = prev.some((it) => it.asset.symbol === asset.symbol);
      if (exists) {
        return prev.filter((it) => it.asset.symbol !== asset.symbol);
      }
      const nextCount = prev.length + 1;
      const eq = (100 / Math.max(1, nextCount)).toFixed(1);
      return [...prev, makeQueueItem(asset, eq)];
    });
  };

  const handleUpdateQueueItem = (
    symbol: string,
    patch: Partial<AddQueueItem>,
  ) => {
    setAddQueue((prev) =>
      prev.map((it) => (it.asset.symbol === symbol ? { ...it, ...patch } : it)),
    );
  };

  const handleEqualizeQueueWeights = () => {
    if (addQueue.length === 0) return;
    const count = addQueue.length;
    const base = Math.floor((100 / count) * 10) / 10;
    const remainder = Number((100 - base * count).toFixed(1));
    setAddQueue((prev) =>
      prev.map((it, idx) => ({
        ...it,
        weightPctInput: String(
          idx === 0 ? Number((base + remainder).toFixed(1)) : base,
        ),
      })),
    );
  };

  const handleApplyBatchTp = () => {
    const pct = Number(batchQuickTpPct);
    if (!Number.isFinite(pct) || pct <= 0) return;
    setAddQueue((prev) =>
      prev.map((it) => ({
        ...it,
        tpMode: 'pct',
        tpInput: String(pct),
      })),
    );
  };

  const handleApplyBatchSl = () => {
    const pct = Number(batchQuickSlPct);
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return;
    setAddQueue((prev) =>
      prev.map((it) => ({
        ...it,
        slMode: 'pct',
        slInput: String(pct),
      })),
    );
  };

  const handleDisableAllSl = () => {
    setAddQueue((prev) =>
      prev.map((it) => ({
        ...it,
        slMode: 'none',
        slInput: '',
      })),
    );
  };

  const openAddCoinModal = () => {
    const fallbackCoin = watchlistAssets[0] ?? QUICK_COIN_CHIPS[0];
    setAddCoinOpen(true);
    setCoinSearchQuery('');
    setBatchSizingMode('usd');
    setBatchTotalBudget('1000');
    setBatchQuickTpPct('');
    setBatchQuickSlPct('');
    setMergeExisting(true);
    setHoldingError(null);
    setAddQueue([makeQueueItem(fallbackCoin, '100')]);
  };

  const openBuilderModal = (presetKey: Exclude<PortfolioStrategy, 'custom'> = 'balanced') => {
    const preset = PORTFOLIO_PRESETS[presetKey];
    setBuilderStrategy(presetKey);
    setBuilderName(isFa ? preset.nameFa : preset.nameEn);
    setBuilderBudget('2000');
    setBuilderAllocations(preset.allocations.map((a) => ({ ...a })));
    setBuilderSearch('');
    setBuilderSearchResults([]);
    setBuilderError(null);
    setBuilderOpen(true);
  };

  const handleSwitchStrategyPreset = (strategy: PortfolioStrategy) => {
    setBuilderStrategy(strategy);
    setBuilderError(null);
    if (strategy !== 'custom') {
      const preset = PORTFOLIO_PRESETS[strategy];
      setBuilderName(isFa ? preset.nameFa : preset.nameEn);
      setBuilderAllocations(preset.allocations.map((a) => ({ ...a })));
    } else if (!builderName.trim()) {
      setBuilderName(isFa ? 'سبد اختصاصی من' : 'Custom Basket');
    }
  };

  const handleSwitchPortfolio = async (portfolioId: string) => {
    setActivePortfolioId(portfolioId);
    try {
      const res = await fetch('/api/portfolios/active', {
        method: 'PATCH',
        headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ portfolioId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        activePortfolioId?: string;
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (typeof data.activePortfolioId === 'string') {
        setActivePortfolioId(data.activePortfolioId);
      }
    } catch {
      // Silent
    }
  };

  const handleSavePortfolioMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!portfolioModal) return;
    const cleanName = portfolioNameInput.trim();
    if (!cleanName) {
      setPortfolioModalError(
        isFa ? 'لطفاً نام سبد را وارد کنید.' : 'Please enter a portfolio name.',
      );
      return;
    }
    setPortfolioSaving(true);
    setPortfolioModalError(null);
    try {
      if (portfolioModal.mode === 'create') {
        const res = await fetch('/api/portfolios', {
          method: 'POST',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ name: cleanName, strategy: 'custom', holdings: [] }),
        });
        const data = (await res.json()) as {
          portfolios?: CryptoPortfolio[];
          activePortfolioId?: string;
          tickers?: MarketTicker[];
          error?: string;
        };
        if (!res.ok) {
          setPortfolioModalError(data.error || (isFa ? 'خطا' : 'Error'));
          return;
        }
        if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
        if (typeof data.activePortfolioId === 'string') {
          setActivePortfolioId(data.activePortfolioId);
        }
        if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
        setPortfolioModal(null);
      } else {
        const res = await fetch(
          `/api/portfolios/${encodeURIComponent(portfolioModal.portfolio.id)}`,
          {
            method: 'PATCH',
            headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ name: cleanName }),
          },
        );
        const data = (await res.json()) as {
          portfolios?: CryptoPortfolio[];
          activePortfolioId?: string;
          tickers?: MarketTicker[];
          error?: string;
        };
        if (!res.ok) {
          setPortfolioModalError(data.error || (isFa ? 'خطا' : 'Error'));
          return;
        }
        if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
        if (typeof data.activePortfolioId === 'string') {
          setActivePortfolioId(data.activePortfolioId);
        }
        setPortfolioModal(null);
      }
    } catch {
      setPortfolioModalError(
        isFa ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
      );
    } finally {
      setPortfolioSaving(false);
    }
  };

  const handleDeletePortfolio = async (id: string) => {
    try {
      const res = await fetch(`/api/portfolios/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeadersRef.current(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        activePortfolioId?: string;
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (typeof data.activePortfolioId === 'string') {
        setActivePortfolioId(data.activePortfolioId);
      }
    } catch {
      // Silent
    }
  };

  const resolveQueueItemMetrics = useCallback(
    (item: AddQueueItem, mode: BatchSizingMode, totalBudget: number) => {
      const entryNum = Number(item.entryPriceInput);
      const entryPrice =
        Number.isFinite(entryNum) && entryNum > 0
          ? entryNum
          : item.livePrice ?? 0;

      let usd = 0;
      let qty = 0;
      const weightPct = Number(item.weightPctInput) || 0;

      if (mode === 'pct') {
        usd = totalBudget > 0 && weightPct > 0 ? totalBudget * (weightPct / 100) : 0;
        qty = entryPrice > 0 && usd > 0 ? usd / entryPrice : 0;
      } else if (mode === 'usd') {
        usd = Number(item.usdAmountInput) || 0;
        qty = entryPrice > 0 && usd > 0 ? usd / entryPrice : 0;
      } else {
        qty = Number(item.qtyInput) || 0;
        usd = entryPrice > 0 && qty > 0 ? qty * entryPrice : 0;
      }

      let resolvedTp: number | null = null;
      const rawTpVal = Number(item.tpInput);
      if (item.tpInput.trim() && Number.isFinite(rawTpVal) && rawTpVal > 0) {
        if (item.tpMode === 'pct') {
          resolvedTp = entryPrice > 0 ? entryPrice * (1 + rawTpVal / 100) : null;
        } else {
          resolvedTp = rawTpVal;
        }
      }

      let resolvedSl: number | null = null;
      const disableStopLoss = item.slMode === 'none';
      const rawSlVal = Number(item.slInput);
      if (
        !disableStopLoss &&
        item.slInput.trim() &&
        Number.isFinite(rawSlVal) &&
        rawSlVal > 0
      ) {
        if (item.slMode === 'pct') {
          if (rawSlVal < 100 && entryPrice > 0) {
            resolvedSl = entryPrice * (1 - rawSlVal / 100);
          }
        } else {
          resolvedSl = rawSlVal;
        }
      }

      return {
        entryPrice,
        usd,
        qty,
        weightPct,
        resolvedTp,
        resolvedSl,
        disableStopLoss,
      };
    },
    [],
  );

  const batchTotalWeightPct = useMemo(
    () =>
      addQueue.reduce((acc, it) => acc + (Number(it.weightPctInput) || 0), 0),
    [addQueue],
  );

  const handleAddHoldingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (addQueue.length === 0) {
      setHoldingError(
        isFa
          ? 'حداقل یک ارز برای افزودن انتخاب کنید.'
          : 'Please select at least one coin.',
      );
      return;
    }

    const totalBudgetNum = Number(batchTotalBudget);
    if (
      batchSizingMode === 'pct' &&
      (!Number.isFinite(totalBudgetNum) || totalBudgetNum <= 0)
    ) {
      setHoldingError(
        isFa
          ? 'در حالت درصدی، مبلغ کل بودجه (تتر) باید بیشتر از صفر باشد.'
          : 'Enter a valid total USDT budget for percentage sizing.',
      );
      return;
    }

    const itemsPayload: Array<{
      symbol: string;
      avgBuyPrice?: number | null;
      usdAmount?: number | null;
      quantity?: number | null;
      weightPct?: number | null;
      targetPrice?: number | null;
      stopLossPrice?: number | null;
      disableStopLoss?: boolean;
      note?: string;
      mergeExisting?: boolean;
    }> = [];

    for (const item of addQueue) {
      const m = resolveQueueItemMetrics(item, batchSizingMode, totalBudgetNum);

      if (batchSizingMode === 'usd') {
        const usdNum = Number(item.usdAmountInput);
        if (!Number.isFinite(usdNum) || usdNum <= 0) {
          setHoldingError(
            isFa
              ? `مبلغ دلاری برای ${item.asset.baseAsset} را درست وارد کنید.`
              : `Enter a valid USD amount for ${item.asset.baseAsset}.`,
          );
          return;
        }
      } else if (batchSizingMode === 'qty') {
        const qtyNum = Number(item.qtyInput);
        if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
          setHoldingError(
            isFa
              ? `تعداد کوین برای ${item.asset.baseAsset} را درست وارد کنید.`
              : `Enter a valid quantity for ${item.asset.baseAsset}.`,
          );
          return;
        }
      } else {
        const pctNum = Number(item.weightPctInput);
        if (!Number.isFinite(pctNum) || pctNum <= 0) {
          setHoldingError(
            isFa
              ? `درصد سرمایه‌گذاری برای ${item.asset.baseAsset} باید بیشتر از صفر باشد.`
              : `Enter a positive percentage for ${item.asset.baseAsset}.`,
          );
          return;
        }
      }

      if (
        item.slMode === 'pct' &&
        item.slInput.trim() &&
        Number(item.slInput) >= 100
      ) {
        setHoldingError(
          isFa
            ? `درصد استاپ لاس برای ${item.asset.baseAsset} باید کمتر از ۱۰۰٪ باشد.`
            : `Stop loss % for ${item.asset.baseAsset} must be < 100%.`,
        );
        return;
      }

      itemsPayload.push({
        symbol: item.asset.symbol,
        avgBuyPrice: m.entryPrice > 0 ? m.entryPrice : null,
        usdAmount:
          batchSizingMode === 'usd' ? Number(item.usdAmountInput) : null,
        quantity: batchSizingMode === 'qty' ? Number(item.qtyInput) : null,
        weightPct:
          batchSizingMode === 'pct' ? Number(item.weightPctInput) : null,
        targetPrice: m.resolvedTp,
        stopLossPrice: m.resolvedSl,
        disableStopLoss: m.disableStopLoss,
        note: item.noteInput.trim(),
        mergeExisting,
      });
    }

    setSubmittingHolding(true);
    setHoldingError(null);
    try {
      let targetPortfolioId = activePortfolio?.id ?? '';
      if (!targetPortfolioId) {
        const createRes = await fetch('/api/portfolios', {
          method: 'POST',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: isFa ? 'سبد اصلی من' : 'Main Portfolio',
            strategy: 'custom',
            holdings: [],
          }),
        });
        const createData = (await createRes.json()) as {
          created?: CryptoPortfolio;
          portfolios?: CryptoPortfolio[];
          activePortfolioId?: string;
        };
        if (!createRes.ok || !createData.created) {
          setHoldingError(
            isFa ? 'ساخت سبد انجام نشد.' : 'Could not initialize portfolio.',
          );
          return;
        }
        targetPortfolioId = createData.created.id;
        if (Array.isArray(createData.portfolios)) {
          setPortfolios(createData.portfolios);
        }
        setActivePortfolioId(targetPortfolioId);
      }

      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(targetPortfolioId)}/holdings/batch`,
        {
          method: 'POST',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            sizingMode: batchSizingMode,
            totalBudgetUsd: batchSizingMode === 'pct' ? totalBudgetNum : undefined,
            mergeExisting,
            items: itemsPayload,
          }),
        },
      );
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
        error?: string;
      };
      if (!res.ok) {
        setHoldingError(
          data.error ||
            (isFa ? 'خطا در افزودن ارزها به سبد.' : 'Failed to add coins.'),
        );
        return;
      }
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      setAddCoinOpen(false);
    } catch {
      setHoldingError(
        isFa ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
      );
    } finally {
      setSubmittingHolding(false);
    }
  };

  const openEditHolding = (
    h: PortfolioHolding,
    preselectReactivate = false,
    initialError: string | null = null,
  ) => {
    setEditingHolding(h);
    setEditQty(String(h.quantity));
    setEditBuyPrice(String(h.avgBuyPrice));
    setEditTargetPrice(h.targetPrice ? String(h.targetPrice) : '');
    setEditStopLoss(h.stopLossPrice ? String(h.stopLossPrice) : '');
    setEditAddedDate(toDateInputValue(h.addedAt));
    setEditNote(h.note ?? '');
    setEditReactivate(preselectReactivate);
    setEditError(initialError);
  };

  const openSpotAlarmModal = (h: PortfolioHolding) => {
    setSpotAlarmHoldingId(h.id);
    setSpotTpInput(h.targetPrice ? String(h.targetPrice) : '');
    setSpotSlInput(h.stopLossPrice ? String(h.stopLossPrice) : '');
    const initialSound = h.spotAlarmSound
      ? normalizeAlarmSoundId(h.spotAlarmSound, getSavedDefaultAlarmSound())
      : getSavedDefaultAlarmSound();
    setSpotSelectedSound(initialSound);
    setSpotAlarmSavedMsg(null);
  };

  const spotAlarmRow = useMemo(
    () =>
      spotAlarmHoldingId
        ? enrichedHoldings.find((r) => r.holding.id === spotAlarmHoldingId) ??
          null
        : null,
    [enrichedHoldings, spotAlarmHoldingId],
  );

  const handleSaveSpotAlarm = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePortfolio || !spotAlarmRow || savingSpotAlarm) return;
    const h = spotAlarmRow.holding;
    const tpNum = spotTpInput.trim() ? Number(spotTpInput) : null;
    const slNum = spotSlInput.trim() ? Number(spotSlInput) : null;
    const resolvedTp =
      tpNum !== null && Number.isFinite(tpNum) && tpNum > 0 ? tpNum : null;
    const resolvedSl =
      slNum !== null && Number.isFinite(slNum) && slNum > 0 ? slNum : null;

    setSavingSpotAlarm(true);
    setSpotAlarmSavedMsg(null);
    try {
      setSavedDefaultAlarmSound(spotSelectedSound);
      setSavedTargetAlarmSound(spotTargetSound);
      setSavedStopAlarmSound(spotStopSound);

      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(h.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            targetPrice: resolvedTp,
            stopLossPrice: resolvedSl,
            spotAlarmSound: spotSelectedSound,
            resetTarget: Boolean(resolvedTp && h.targetReachedAt),
          }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          portfolios?: CryptoPortfolio[];
          tickers?: MarketTicker[];
        };
        if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
        if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      }

      playAlarmSound(spotSelectedSound);
      setSpotAlarmSavedMsg(
        isFa
          ? 'آلارم سبد اسپات ذخیره شد و به صورت جداگانه در همین بخش و تلگرام پایش می‌شود.'
          : 'Spot portfolio alarm saved and monitored separately from Futures/Chart alarms.',
      );
    } catch {
      // Silent
    } finally {
      setSavingSpotAlarm(false);
    }
  };

  const handleResetSpotTarget = async (h: PortfolioHolding) => {
    if (!activePortfolio || resettingSpotTargetId) return;
    setResettingSpotTargetId(h.id);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(h.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ resetTarget: true }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
    } catch {
      // Silent
    } finally {
      setResettingSpotTargetId(null);
    }
  };

  const handleClearSpotAlarm = async (h: PortfolioHolding) => {
    if (!activePortfolio || clearingSpotAlarmId) return;
    setClearingSpotAlarmId(h.id);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(h.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            targetPrice: null,
            stopLossPrice: null,
          }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
    } catch {
      // Silent
    } finally {
      setClearingSpotAlarmId(null);
    }
  };

  const openDcaModal = (h: PortfolioHolding) => {
    const tk = tickerMap.get(h.symbol);
    const liveP = tk && tk.price > 0 ? tk.price : h.avgBuyPrice;
    setDcaHoldingId(h.id);
    setDcaInputMode('usd');
    setDcaAmountInput('');
    setDcaPriceInput(liveP > 0 ? String(liveP) : '');
    setDcaDateInput(new Date().toISOString().slice(0, 10));
    setDcaNoteInput('');
    setDcaError(null);
  };

  const dcaRow = useMemo(
    () =>
      dcaHoldingId
        ? enrichedHoldings.find((r) => r.holding.id === dcaHoldingId) ?? null
        : null,
    [dcaHoldingId, enrichedHoldings],
  );

  // Live preview of how the new purchase step changes the weighted average & total holdings
  const dcaLivePreview = useMemo(() => {
    if (!dcaRow) return null;
    const rawAmt = Number(dcaAmountInput);
    const rawPrice = Number(dcaPriceInput);
    if (
      !Number.isFinite(rawAmt) ||
      rawAmt <= 0 ||
      !Number.isFinite(rawPrice) ||
      rawPrice <= 0
    ) {
      return null;
    }
    const addedQty = dcaInputMode === 'usd' ? rawAmt / rawPrice : rawAmt;
    const addedUsd = dcaInputMode === 'usd' ? rawAmt : rawAmt * rawPrice;
    const prevQty = dcaRow.holding.quantity;
    const prevCost = prevQty * dcaRow.holding.avgBuyPrice;
    const nextQty = prevQty + addedQty;
    const nextCost = prevCost + addedUsd;
    const nextAvgPrice = nextQty > 0 ? nextCost / nextQty : rawPrice;
    const avgDiffPct =
      dcaRow.holding.avgBuyPrice > 0
        ? ((nextAvgPrice - dcaRow.holding.avgBuyPrice) /
            dcaRow.holding.avgBuyPrice) *
          100
        : 0;
    return {
      addedQty,
      addedUsd,
      buyPrice: rawPrice,
      nextQty,
      nextCost,
      nextAvgPrice,
      avgDiffPct,
    };
  }, [dcaAmountInput, dcaInputMode, dcaPriceInput, dcaRow]);

  const handleAddDcaLot = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePortfolio || !dcaRow || savingDcaLot) return;
    if (!dcaLivePreview) {
      setDcaError(
        isFa
          ? 'لطفاً مبلغ/تعداد خرید و قیمت خرید را به درستی وارد کنید.'
          : 'Please enter a valid purchase amount and buy price.',
      );
      return;
    }

    const purchasedIso = dcaDateInput
      ? new Date(`${dcaDateInput}T12:00:00Z`).toISOString()
      : new Date().toISOString();

    const newLot: PortfolioBuyLot = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      quantity: dcaLivePreview.addedQty,
      buyPrice: dcaLivePreview.buyPrice,
      usdAmount: dcaLivePreview.addedUsd,
      purchasedAt: purchasedIso,
      note: dcaNoteInput.trim(),
    };

    const nextLots = [...dcaRow.buyLots, newLot];
    setSavingDcaLot(true);
    setDcaError(null);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(dcaRow.holding.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            buyLots: nextLots,
          }),
        },
      );
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
        error?: string;
      };
      if (!res.ok) {
        setDcaError(
          data.error ||
            (isFa ? 'خطا در ثبت پله خرید.' : 'Failed to save purchase lot.'),
        );
        return;
      }
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      setDcaAmountInput('');
      setDcaNoteInput('');
    } catch {
      setDcaError(
        isFa ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
      );
    } finally {
      setSavingDcaLot(false);
    }
  };

  const handleDeleteDcaLot = async (lotId: string) => {
    if (!activePortfolio || !dcaRow || dcaRow.buyLots.length <= 1 || savingDcaLot) {
      return;
    }
    const nextLots = dcaRow.buyLots.filter((l) => l.id !== lotId);
    if (nextLots.length === 0) return;
    setSavingDcaLot(true);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(dcaRow.holding.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            buyLots: nextLots,
          }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
    } catch {
      // Silent
    } finally {
      setSavingDcaLot(false);
    }
  };

  const handleReactivateHolding = async (
    h: PortfolioHolding,
    currentMarketPrice: number,
  ) => {
    if (!activePortfolio) return;
    if (
      h.stopLossPrice &&
      currentMarketPrice > 0 &&
      currentMarketPrice <= h.stopLossPrice
    ) {
      openEditHolding(
        h,
        true,
        isFa
          ? `قیمت فعلی بازار ($${formatPrice(currentMarketPrice)}) هنوز پایین‌تر یا برابر استاپ لاس قبلی ($${formatPrice(h.stopLossPrice)}) است. برای فعال‌سازی مجدد، استاپ لاس را کاهش دهید یا پاک کنید.`
          : `Live price ($${formatPrice(currentMarketPrice)}) is still at or below your previous SL ($${formatPrice(h.stopLossPrice)}). Lower or clear SL to reactivate.`,
      );
      return;
    }
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(h.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: 'active' }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
    } catch {
      // Silent
    }
  };

  const handleSaveEditHolding = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePortfolio || !editingHolding) return;
    const qtyNum = Number(editQty);
    const buyNum = Number(editBuyPrice);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setEditError(
        isFa ? 'تعداد ارز باید بیشتر از صفر باشد.' : 'Quantity must be > 0.',
      );
      return;
    }
    if (!Number.isFinite(buyNum) || buyNum < 0) {
      setEditError(
        isFa ? 'قیمت خرید معتبر نیست.' : 'Invalid average buy price.',
      );
      return;
    }
    const targetNum = editTargetPrice.trim() ? Number(editTargetPrice) : null;
    const slNum = editStopLoss.trim() ? Number(editStopLoss) : null;
    const resolvedSl =
      slNum !== null && Number.isFinite(slNum) && slNum > 0 ? slNum : null;
    if (editingHolding.status === 'stopped_out' && editReactivate && resolvedSl) {
      const tk = tickerMap.get(editingHolding.symbol);
      const liveMkt = tk && tk.price > 0 ? tk.price : 0;
      if (liveMkt > 0 && liveMkt <= resolvedSl) {
        setEditError(
          isFa
            ? `قیمت فعلی بازار ($${formatPrice(liveMkt)}) هنوز پایین‌تر یا برابر SL واردشده است؛ عدد کمتری بگذارید یا SL را خالی بگذارید.`
            : `Live price ($${formatPrice(liveMkt)}) is still <= SL; enter a lower SL or leave it blank.`,
        );
        return;
      }
    }
    const addedAtIso = editAddedDate
      ? new Date(`${editAddedDate}T12:00:00Z`).toISOString()
      : undefined;
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(editingHolding.id)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            quantity: qtyNum,
            avgBuyPrice: buyNum,
            ...(addedAtIso ? { addedAt: addedAtIso } : {}),
            targetPrice:
              targetNum !== null && Number.isFinite(targetNum) && targetNum > 0
                ? targetNum
                : null,
            stopLossPrice: resolvedSl,
            ...(editingHolding.status === 'stopped_out' && editReactivate
              ? { status: 'active' as const }
              : {}),
            note: editNote.trim(),
          }),
        },
      );
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
        error?: string;
      };
      if (!res.ok) {
        setEditError(
          data.error || (isFa ? 'خطا در ویرایش.' : 'Failed to update holding.'),
        );
        return;
      }
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      setEditingHolding(null);
    } catch {
      setEditError(
        isFa ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteHolding = async (holdingId: string) => {
    if (!activePortfolio) return;
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(holdingId)}`,
        {
          method: 'DELETE',
          headers: authHeadersRef.current(),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
    } catch {
      // Silent
    }
  };

  const totalBuilderWeight = useMemo(
    () =>
      builderAllocations.reduce(
        (acc, a) => acc + (Number.isFinite(a.weightPct) ? a.weightPct : 0),
        0,
      ),
    [builderAllocations],
  );

  const handleBuilderWeightChange = (symbol: string, rawVal: string) => {
    const num = Math.max(0, Math.min(100, Number(rawVal) || 0));
    setBuilderStrategy('custom');
    setBuilderAllocations((prev) =>
      prev.map((a) => (a.symbol === symbol ? { ...a, weightPct: num } : a)),
    );
  };

  const handleEqualizeWeights = () => {
    if (builderAllocations.length === 0) return;
    const count = builderAllocations.length;
    const base = Math.floor((100 / count) * 10) / 10;
    const remainder = Number((100 - base * count).toFixed(1));
    setBuilderStrategy('custom');
    setBuilderAllocations((prev) =>
      prev.map((a, idx) => ({
        ...a,
        weightPct: idx === 0 ? Number((base + remainder).toFixed(1)) : base,
      })),
    );
  };

  const handleAddCoinToBuilder = (asset: WatchlistAsset) => {
    if (builderAllocations.some((a) => a.symbol === asset.symbol)) return;
    const remaining = Math.max(0, Number((100 - totalBuilderWeight).toFixed(1)));
    setBuilderStrategy('custom');
    setBuilderAllocations((prev) => [
      ...prev,
      {
        symbol: asset.symbol,
        baseAsset: asset.baseAsset,
        nameFa: asset.nameFa,
        nameEn: asset.nameEn,
        weightPct: remaining > 0 ? remaining : 10,
      },
    ]);
    setBuilderSearch('');
    setBuilderSearchResults([]);
  };

  const handleRemoveCoinFromBuilder = (symbol: string) => {
    setBuilderStrategy('custom');
    setBuilderAllocations((prev) => prev.filter((a) => a.symbol !== symbol));
  };

  const handleBuildPortfolioSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const budget = Number(builderBudget);
    if (!Number.isFinite(budget) || budget <= 0) {
      setBuilderError(
        isFa
          ? 'کل مبلغ سرمایه‌گذاری به دلار را وارد کنید.'
          : 'Enter a valid total USDT budget.',
      );
      return;
    }
    const nonZero = builderAllocations.filter((a) => a.weightPct > 0);
    if (nonZero.length === 0) {
      setBuilderError(
        isFa
          ? 'حداقل یک ارز با درصد بیشتر از صفر انتخاب کنید.'
          : 'Select at least one coin with weight > 0%.',
      );
      return;
    }
    const weightSum = nonZero.reduce((acc, a) => acc + a.weightPct, 0);
    const holdingsPayload = nonZero.map((a) => {
      const normalizedShare = weightSum > 0 ? a.weightPct / weightSum : 0;
      const allocatedUsd = budget * normalizedShare;
      const livePrice = builderQuotes[a.symbol] ?? tickerMap.get(a.symbol)?.price ?? 0;
      return {
        symbol: a.symbol,
        allocatedUsd,
        avgBuyPrice: livePrice > 0 ? livePrice : undefined,
        note: `${Math.round(normalizedShare * 100)}%`,
      };
    });

    setBuildingPortfolio(true);
    setBuilderError(null);
    try {
      const res = await fetch('/api/portfolios', {
        method: 'POST',
        headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name:
            builderName.trim() ||
            (isFa ? 'سبد چیده‌شده من' : 'Smart Crypto Basket'),
          strategy: builderStrategy,
          holdings: holdingsPayload,
        }),
      });
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        activePortfolioId?: string;
        tickers?: MarketTicker[];
        error?: string;
      };
      if (!res.ok) {
        setBuilderError(
          data.error ||
            (isFa ? 'خطا در ساخت سبد.' : 'Failed to build portfolio.'),
        );
        return;
      }
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (typeof data.activePortfolioId === 'string') {
        setActivePortfolioId(data.activePortfolioId);
      }
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      setBuilderOpen(false);
    } catch {
      setBuilderError(
        isFa ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
      );
    } finally {
      setBuildingPortfolio(false);
    }
  };



  // Computed Share PnL snapshot (live updates while modal is open)
  const shareSnapshot = useMemo(() => {
    if (!shareTarget || !activePortfolio) return null;

    if (shareTarget.kind === 'coin') {
      const row = enrichedHoldings.find(
        (item) => item.holding.id === shareTarget.holdingId,
      );
      if (!row) return null;
      const entryPrice = row.holding.avgBuyPrice;
      const currentPrice = row.livePrice;
      const stopLossPrice = row.holding.stopLossPrice ?? null;
      const targetPrice = row.holding.targetPrice ?? null;
      const priceDiffUsd = currentPrice - entryPrice;
      const priceDiffPct =
        entryPrice > 0 ? (priceDiffUsd / entryPrice) * 100 : 0;
      const slFromEntryPct =
        stopLossPrice && entryPrice > 0
          ? ((stopLossPrice - entryPrice) / entryPrice) * 100
          : null;
      const slFromCurrentPct =
        stopLossPrice && currentPrice > 0
          ? ((stopLossPrice - currentPrice) / currentPrice) * 100
          : null;
      const isProfit = row.pnlUsd >= 0;
      const isBelowEntry = priceDiffUsd < 0;
      const isAboveEntry = priceDiffUsd > 0;
      return {
        kind: 'coin' as const,
        holdingId: row.holding.id,
        holding: row.holding,
        isStoppedOut: row.isStoppedOut,
        marketPrice: row.marketPrice,
        stoppedOutAt: row.holding.stoppedOutAt ?? null,
        title: `${row.holding.baseAsset}/USDT`,
        subtitle: isFa ? row.holding.nameFa : row.holding.nameEn,
        portfolioName: activePortfolio.name,
        baseAsset: row.holding.baseAsset,
        quantity: row.holding.quantity,
        entryPrice,
        currentPrice,
        stopLossPrice,
        targetPrice,
        slFromEntryPct,
        slFromCurrentPct,
        priceDiffUsd,
        priceDiffPct,
        costBasis: row.costBasis,
        currentValue: row.currentValue,
        pnlUsd: row.pnlUsd,
        pnlPct: row.pnlPct,
        weightPct: row.weightPct,
        isProfit,
        isBelowEntry,
        isAboveEntry,
        topPerformer: null as null | { baseAsset: string; pnlPct: number },
        worstPerformer: null as null | { baseAsset: string; pnlPct: number },
      };
    }

    const sortedByPnl = [...enrichedHoldings].sort(
      (a, b) => b.pnlPct - a.pnlPct,
    );
    const best = sortedByPnl[0]
      ? { baseAsset: sortedByPnl[0].holding.baseAsset, pnlPct: sortedByPnl[0].pnlPct }
      : null;
    const worst =
      sortedByPnl.length > 1
        ? {
            baseAsset: sortedByPnl[sortedByPnl.length - 1].holding.baseAsset,
            pnlPct: sortedByPnl[sortedByPnl.length - 1].pnlPct,
          }
        : null;

    const isProfit = summary.netPnlUsd >= 0;
    return {
      kind: 'portfolio' as const,
      holdingId: '',
      holding: null as PortfolioHolding | null,
      isStoppedOut: false,
      marketPrice: 0,
      stoppedOutAt: null as string | null,
      title: activePortfolio.name,
      subtitle: `${activePortfolio.holdings.length} ${isFa ? 'ارز در سبد' : 'assets held'}`,
      portfolioName: activePortfolio.name,
      baseAsset: '',
      quantity: 0,
      entryPrice: summary.totalCost,
      currentPrice: summary.totalValue,
      stopLossPrice: null as number | null,
      targetPrice: null as number | null,
      slFromEntryPct: null as number | null,
      slFromCurrentPct: null as number | null,
      priceDiffUsd: summary.netPnlUsd,
      priceDiffPct: summary.netPnlPct,
      costBasis: summary.totalCost,
      currentValue: summary.totalValue,
      pnlUsd: summary.netPnlUsd,
      pnlPct: summary.netPnlPct,
      weightPct: 100,
      isProfit,
      isBelowEntry: summary.netPnlUsd < 0,
      isAboveEntry: summary.netPnlUsd > 0,
      topPerformer: best,
      worstPerformer: worst,
    };
  }, [activePortfolio, enrichedHoldings, isFa, shareTarget, summary]);

  const handleSaveQuickShareStopLoss = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !activePortfolio ||
      !shareSnapshot ||
      shareSnapshot.kind !== 'coin' ||
      savingShareSl
    ) {
      return;
    }
    const slNum = shareSlInput.trim() ? Number(shareSlInput) : null;
    if (slNum !== null && (!Number.isFinite(slNum) || slNum <= 0)) {
      return;
    }
    setSavingShareSl(true);
    try {
      const res = await fetch(
        `/api/portfolios/${encodeURIComponent(activePortfolio.id)}/holdings/${encodeURIComponent(shareSnapshot.holdingId)}`,
        {
          method: 'PATCH',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ stopLossPrice: slNum }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        portfolios?: CryptoPortfolio[];
        tickers?: MarketTicker[];
      };
      if (Array.isArray(data.portfolios)) setPortfolios(data.portfolios);
      if (Array.isArray(data.tickers)) setPortfolioTickers(data.tickers);
      setShareEditingSl(false);
    } catch {
      // Silent
    } finally {
      setSavingShareSl(false);
    }
  };

  const handleCopyShareText = async () => {
    if (!shareSnapshot) return;
    const signPct = shareSnapshot.pnlPct >= 0 ? '+' : '';
    const signUsd = shareSnapshot.pnlUsd >= 0 ? '+' : '';
    const statusLabel = shareSnapshot.isStoppedOut
      ? isFa
        ? 'استاپ خورده (متوقف)'
        : 'STOPPED OUT'
      : shareSnapshot.isProfit
        ? isFa
          ? 'در سود'
          : 'IN PROFIT'
        : isFa
          ? 'در ضرر'
          : 'IN LOSS';

    const lines: string[] = [];
    if (shareSnapshot.kind === 'coin') {
      lines.push(`📊 ${shareSnapshot.title} · ${statusLabel}`);
      lines.push(
        `${isFa ? 'سبد' : 'Portfolio'}: ${shareSnapshot.portfolioName}`,
      );
      lines.push(
        `${isFa ? 'سود/زیان' : 'PnL'}: ${signPct}${shareSnapshot.pnlPct.toFixed(2)}%${
          shareHideAmounts
            ? ''
            : ` (${signUsd}${formatUsd(shareSnapshot.pnlUsd)})`
        }`,
      );
      lines.push(
        `${isFa ? 'قیمت ورود' : 'Entry Price'}: $${formatPrice(shareSnapshot.entryPrice)}`,
      );
      lines.push(
        `${
          shareSnapshot.isStoppedOut
            ? isFa
              ? 'قیمت خروج (استاپ)'
              : 'Exit Price (Stopped)'
            : isFa
              ? 'قیمت فعلی'
              : 'Current Price'
        }: $${formatPrice(shareSnapshot.currentPrice)}`,
      );
      if (shareSnapshot.stopLossPrice) {
        const slPctStr =
          shareSnapshot.slFromEntryPct !== null
            ? ` (${shareSnapshot.slFromEntryPct >= 0 ? '+' : ''}${shareSnapshot.slFromEntryPct.toFixed(2)}%)`
            : '';
        lines.push(
          `${isFa ? 'حد ضرر' : 'Stop Loss'}: $${formatPrice(shareSnapshot.stopLossPrice)}${slPctStr}${
            shareSnapshot.isStoppedOut
              ? isFa
                ? ' [فعال شد]'
                : ' [TRIGGERED]'
              : ''
          }`,
        );
      }
      if (shareSnapshot.targetPrice) {
        lines.push(
          `${isFa ? 'تارگت' : 'Target Price'}: $${formatPrice(shareSnapshot.targetPrice)}`,
        );
      }
      const diffSign = shareSnapshot.priceDiffPct >= 0 ? '+' : '';
      const dirText = shareSnapshot.isBelowEntry
        ? isFa
          ? 'پایین‌تر از نقطه ورود'
          : 'below entry'
        : isFa
          ? 'بالاتر از نقطه ورود'
          : 'above entry';
      lines.push(
        `${isFa ? 'فاصله از ورود' : 'From Entry'}: ${diffSign}${shareSnapshot.priceDiffPct.toFixed(2)}% (${diffSign}$${formatPrice(
          Math.abs(shareSnapshot.priceDiffUsd),
        )}) · ${dirText}`,
      );
      if (!shareHideAmounts) {
        lines.push(
          `${isFa ? 'ارزش پوزیشن' : 'Position'}: ${formatUsd(shareSnapshot.costBasis)} → ${formatUsd(
            shareSnapshot.currentValue,
          )} (${formatQty(shareSnapshot.quantity)} ${shareSnapshot.baseAsset})`,
        );
      }
    } else {
      lines.push(`💼 ${shareSnapshot.title} · ${statusLabel}`);
      lines.push(
        `${isFa ? 'سود/زیان کل' : 'Total PnL'}: ${signPct}${shareSnapshot.pnlPct.toFixed(2)}%${
          shareHideAmounts
            ? ''
            : ` (${signUsd}${formatUsd(shareSnapshot.pnlUsd)})`
        }`,
      );
      if (!shareHideAmounts) {
        lines.push(
          `${isFa ? 'سرمایه' : 'Capital'}: ${formatUsd(shareSnapshot.costBasis)} → ${formatUsd(
            shareSnapshot.currentValue,
          )}`,
        );
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadSharePng = () => {
    if (!shareSnapshot || downloadingSharePng) return;
    setDownloadingSharePng(true);
    try {
      const width = 920;
      const height = 560;
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(2, 2);

      const isProfit = shareSnapshot.isProfit && !shareSnapshot.isStoppedOut;
      const accent = isProfit ? '#26A69A' : '#F23645';
      const accentSoft = isProfit
        ? 'rgba(38, 166, 154, 0.16)'
        : 'rgba(242, 54, 69, 0.16)';

      // Background card
      ctx.fillStyle = '#0B0C11';
      ctx.fillRect(0, 0, width, height);

      // Subtle top glow
      const glow = ctx.createRadialGradient(720, 90, 20, 720, 90, 380);
      glow.addColorStop(
        0,
        isProfit ? 'rgba(38, 166, 154, 0.22)' : 'rgba(242, 54, 69, 0.22)',
      );
      glow.addColorStop(1, 'rgba(11, 12, 17, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Border frame
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(18, 18, width - 36, height - 36);

      // Top Header
      ctx.fillStyle = '#8E8E93';
      ctx.font = '600 15px Inter, system-ui, sans-serif';
      ctx.fillText(
        isFa
          ? `${shareSnapshot.portfolioName} · کارت سود و زیان`
          : `${shareSnapshot.portfolioName.toUpperCase()} · PNL CARD`,
        48,
        64,
      );

      ctx.fillStyle = '#F4F4F5';
      ctx.font = '700 34px Inter, system-ui, sans-serif';
      ctx.fillText(shareSnapshot.title, 48, 114);

      // Status Pill on top right
      const badgeLabel = shareSnapshot.isStoppedOut
        ? isFa
          ? 'استاپ خورده'
          : 'STOPPED OUT'
        : shareSnapshot.isProfit
          ? isFa
            ? 'در سود'
            : 'IN PROFIT'
          : isFa
            ? 'در ضرر'
            : 'IN LOSS';
      ctx.font = '700 14px Inter, system-ui, sans-serif';
      const badgeWidth = ctx.measureText(badgeLabel).width + 32;
      ctx.fillStyle = accentSoft;
      ctx.beginPath();
      ctx.roundRect(width - 48 - badgeWidth, 48, badgeWidth, 34, 10);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillText(badgeLabel, width - 48 - badgeWidth + 16, 70);

      // Big PnL %
      const pctSign = shareSnapshot.pnlPct >= 0 ? '+' : '';
      const pctText = `${pctSign}${shareSnapshot.pnlPct.toFixed(2)}%`;
      ctx.fillStyle = accent;
      ctx.font = '800 76px Inter, system-ui, sans-serif';
      ctx.fillText(pctText, 48, 224);

      if (!shareHideAmounts) {
        const usdSign = shareSnapshot.pnlUsd >= 0 ? '+' : '';
        ctx.font = '700 28px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#E4E4E7';
        ctx.fillText(
          `${usdSign}${formatUsd(shareSnapshot.pnlUsd)}`,
          48,
          268,
        );
      }

      // Divider
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(48, 305);
      ctx.lineTo(width - 48, 305);
      ctx.stroke();

      // Metric Columns
      const col1X = 48;
      const col2X = 275;
      const col3X = 505;
      const col4X = 720;
      const labelY = 345;
      const valueY = 382;

      ctx.fillStyle = '#8E8E93';
      ctx.font = '500 14px Inter, system-ui, sans-serif';

      if (shareSnapshot.kind === 'coin') {
        ctx.fillText(isFa ? 'قیمت ورود' : 'ENTRY PRICE', col1X, labelY);
        ctx.fillText(
          shareSnapshot.isStoppedOut
            ? isFa
              ? 'قیمت خروج (استاپ)'
              : 'EXIT PRICE (SL)'
            : isFa
              ? 'قیمت فعلی'
              : 'CURRENT PRICE',
          col2X,
          labelY,
        );
        ctx.fillText(isFa ? 'فاصله از ورود' : 'FROM ENTRY', col3X, labelY);
        ctx.fillText(isFa ? 'حد ضرر' : 'STOP LOSS', col4X, labelY);

        ctx.fillStyle = '#F4F4F5';
        ctx.font = '700 24px Inter, system-ui, sans-serif';
        ctx.fillText(`$${formatPrice(shareSnapshot.entryPrice)}`, col1X, valueY);
        ctx.fillText(
          `$${formatPrice(shareSnapshot.currentPrice)}`,
          col2X,
          valueY,
        );

        ctx.fillStyle = accent;
        const diffSign = shareSnapshot.priceDiffPct >= 0 ? '+' : '';
        const arrow = shareSnapshot.isBelowEntry
          ? '↓'
          : shareSnapshot.isAboveEntry
            ? '↑'
            : '';
        ctx.fillText(
          `${arrow} ${diffSign}${shareSnapshot.priceDiffPct.toFixed(2)}%`,
          col3X,
          valueY,
        );

        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 13px Inter, system-ui, sans-serif';
        ctx.fillText(
          shareSnapshot.isBelowEntry
            ? isFa
              ? `$${formatPrice(Math.abs(shareSnapshot.priceDiffUsd))} پایین‌تر از ورود`
              : `$${formatPrice(Math.abs(shareSnapshot.priceDiffUsd))} below entry`
            : shareSnapshot.isAboveEntry
              ? isFa
                ? `$${formatPrice(Math.abs(shareSnapshot.priceDiffUsd))} بالاتر از ورود`
                : `$${formatPrice(Math.abs(shareSnapshot.priceDiffUsd))} above entry`
              : isFa
                ? 'نقطه سربه‌سر'
                : 'At breakeven',
          col3X,
          408,
        );

        ctx.fillStyle = shareSnapshot.isStoppedOut
          ? '#F23645'
          : shareSnapshot.stopLossPrice
            ? '#F59E0B'
            : '#52525B';
        ctx.font = '700 24px Inter, system-ui, sans-serif';
        ctx.fillText(
          shareSnapshot.stopLossPrice
            ? `$${formatPrice(shareSnapshot.stopLossPrice)}`
            : isFa
              ? 'تنظیم نشده'
              : 'Not set',
          col4X,
          valueY,
        );
        if (shareSnapshot.stopLossPrice && shareSnapshot.slFromEntryPct !== null) {
          ctx.fillStyle = shareSnapshot.isStoppedOut ? '#F23645' : '#A1A1AA';
          ctx.font = '500 13px Inter, system-ui, sans-serif';
          ctx.fillText(
            shareSnapshot.isStoppedOut
              ? isFa
                ? 'فعال شد · متوقف'
                : 'Triggered · Stopped'
              : isFa
                ? `${shareSnapshot.slFromEntryPct >= 0 ? '+' : ''}${shareSnapshot.slFromEntryPct.toFixed(2)}% از ورود`
                : `${shareSnapshot.slFromEntryPct >= 0 ? '+' : ''}${shareSnapshot.slFromEntryPct.toFixed(2)}% from entry`,
            col4X,
            408,
          );
        }

        if (!shareHideAmounts) {
          ctx.fillStyle = '#71717A';
          ctx.font = '500 14px Inter, system-ui, sans-serif';
          ctx.fillText(
            isFa
              ? `سرمایه: ${formatUsd(shareSnapshot.costBasis)}  ←  ارزش فعلی: ${formatUsd(
                  shareSnapshot.currentValue,
                )}  ·  مقدار: ${formatQty(shareSnapshot.quantity)} ${shareSnapshot.baseAsset}`
              : `Invested: ${formatUsd(shareSnapshot.costBasis)}  →  Current: ${formatUsd(
                  shareSnapshot.currentValue,
                )}  ·  Qty: ${formatQty(shareSnapshot.quantity)} ${shareSnapshot.baseAsset}`,
            48,
            496,
          );
        }
      } else {
        ctx.fillText(isFa ? 'سرمایه پایه' : 'COST BASIS', col1X, labelY);
        ctx.fillText(isFa ? 'ارزش فعلی' : 'CURRENT VALUE', col2X, labelY);
        ctx.fillText(isFa ? 'سود / زیان' : 'NET CHANGE', col3X, labelY);

        ctx.fillStyle = '#F4F4F5';
        ctx.font = '700 26px Inter, system-ui, sans-serif';
        ctx.fillText(
          shareHideAmounts ? '••••••' : formatUsd(shareSnapshot.costBasis),
          col1X,
          valueY,
        );
        ctx.fillText(
          shareHideAmounts ? '••••••' : formatUsd(shareSnapshot.currentValue),
          col2X,
          valueY,
        );
        ctx.fillStyle = accent;
        ctx.fillText(pctText, col3X, valueY);
      }

      // Timestamp footer
      ctx.fillStyle = '#52525B';
      ctx.font = '500 13px Inter, system-ui, sans-serif';
      const nowLabel = new Date().toLocaleString(isFa ? 'fa-IR' : 'en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      ctx.fillText(nowLabel, width - 220, 476);

      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      const slug =
        shareSnapshot.kind === 'coin'
          ? `${shareSnapshot.baseAsset.toLowerCase()}-pnl.png`
          : 'portfolio-pnl.png';
      link.download = slug;
      link.click();
    } finally {
      window.setTimeout(() => setDownloadingSharePng(false), 250);
    }
  };

  return (
    <div className="animate-view-enter max-w-[1200px] mx-auto w-full px-3 sm:px-6 py-4 space-y-4">
      {/* Top Workspace Control Bar — Neutral Gray Palette */}
      <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-[#1D1E26] border border-zinc-200/90 dark:border-white/[0.1] text-zinc-700 dark:text-[#E4E4E7] flex items-center justify-center shrink-0">
              <Wallet className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-[#F4F4F5] truncate">
                {isFa ? 'سبد ارز دیجیتال' : 'Crypto Portfolio'}
              </h1>
              <p className="text-[11px] text-zinc-500 dark:text-[#8E8E93] truncate">
                {isFa
                  ? 'مدیریت ساده پله‌های خرید، میانگین، مدت نگهداری و آلارم اسپات (تارگت و استاپ)'
                  : 'Simple spot holdings, buy lots & weighted average, holding duration, and target/stop alarms'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activePortfolio && activePortfolio.holdings.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  openSpotAlarmModal(
                    spotAlarmRow?.holding ?? activePortfolio.holdings[0],
                  )
                }
                className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-zinc-100/90 dark:bg-[#1B1C24] hover:bg-zinc-200/80 dark:hover:bg-[#252732] text-zinc-800 dark:text-[#E4E4E7] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isFa ? 'آلارم اسپات و صدا' : 'Spot Alarm & Sound'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openBuilderModal('balanced')}
              className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] border border-zinc-700/80 dark:border-white/[0.1] text-white dark:text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <PieChart className="w-3.5 h-3.5" />
              <span>{isFa ? 'چیدمان سبد' : 'Build Basket'}</span>
            </button>

            <button
              type="button"
              onClick={openAddCoinModal}
              className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-zinc-100/90 dark:bg-[#1B1C24] hover:bg-zinc-200/80 dark:hover:bg-[#252732] text-zinc-800 dark:text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isFa ? 'افزودن ارز' : 'Add Coin'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              aria-label={isFa ? 'بروزرسانی قیمت‌ها' : 'Refresh prices'}
              title={isFa ? 'بروزرسانی قیمت‌ها' : 'Refresh prices'}
              className="w-8.5 h-8.5 inline-flex items-center justify-center rounded-xl border border-zinc-200/90 dark:border-white/[0.08] bg-zinc-100/90 dark:bg-[#1B1C24] hover:bg-zinc-200/80 dark:hover:bg-[#252732] text-zinc-700 dark:text-[#F4F4F5] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Portfolio Selector Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-200/80 dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {portfolios.map((pf) => {
              const isActive = activePortfolio?.id === pf.id;
              return (
                <button
                  key={pf.id}
                  type="button"
                  onClick={() => void handleSwitchPortfolio(pf.id)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5] border border-zinc-700 dark:border-white/[0.12]'
                      : 'bg-zinc-100/90 dark:bg-[#181920] text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <span>{pf.name}</span>
                  <span className="font-display tabular-nums text-[11px] opacity-75">
                    {pf.holdings.length}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setPortfolioNameInput('');
                setPortfolioModalError(null);
                setPortfolioModal({ mode: 'create' });
              }}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.14] text-xs font-medium text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white hover:border-zinc-400 dark:hover:border-white/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{isFa ? 'سبد جدید' : 'New Portfolio'}</span>
            </button>
          </div>

          {activePortfolio && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPortfolioNameInput(activePortfolio.name);
                  setPortfolioModalError(null);
                  setPortfolioModal({ mode: 'rename', portfolio: activePortfolio });
                }}
                title={isFa ? 'تغییر نام سبد' : 'Rename portfolio'}
                className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>{isFa ? 'ویرایش نام' : 'Rename'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeletePortfolio(activePortfolio.id)}
                title={isFa ? 'حذف این سبد' : 'Delete portfolio'}
                className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isFa ? 'حذف سبد' : 'Delete'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Loading Skeleton State */}
      {loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] animate-pulse"
              />
            ))}
          </div>
          <div className="h-56 rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] animate-pulse" />
        </div>
      ) : !activePortfolio || activePortfolio.holdings.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-[#1D1E26] border border-zinc-200/90 dark:border-white/[0.1] text-zinc-700 dark:text-[#E4E4E7] mx-auto flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-[#F4F4F5]">
              {activePortfolio
                ? isFa
                  ? `سبد «${activePortfolio.name}» هنوز ارزی ندارد`
                  : `"${activePortfolio.name}" has no coins yet`
                : isFa
                  ? 'هنوز سبد ارز دیجیتالی نساخته‌اید'
                  : 'Create your first crypto portfolio'}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#8E8E93]">
              {isFa
                ? 'می‌توانید بر اساس سرمایه دلاری خود یک سبد پیشنهادی با درصدبندی استاندارد بچینید یا ارزهای دلخواهتان را به صورت دستی اضافه و ویرایش کنید.'
                : 'Generate a balanced crypto basket based on your USDT capital, or manually add and edit individual holdings with live PnL tracking.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => openBuilderModal('balanced')}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] border border-zinc-700/80 dark:border-white/[0.1] text-white dark:text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer"
            >
              <PieChart className="w-4 h-4" />
              <span>
                {isFa ? 'چیدمان سبد پیشنهادی' : 'Build Suggested Basket'}
              </span>
            </button>
            <button
              type="button"
              onClick={openAddCoinModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-zinc-100/90 dark:bg-[#1B1C24] hover:bg-zinc-200/80 dark:hover:bg-[#252732] text-zinc-800 dark:text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isFa ? 'افزودن دستی ارز' : 'Add Coin Manually'}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 4-Column KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] px-4 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93]">
                {isFa ? 'ارزش کل فعلی' : 'Total Balance'}
              </div>
              <div
                dir="ltr"
                className="font-display tabular-nums text-lg sm:text-xl font-bold text-zinc-950 dark:text-[#F4F4F5]"
              >
                {formatUsd(summary.totalValue)}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-[#8E8E93] font-display tabular-nums flex flex-wrap items-center gap-1.5">
                <span>
                  {activePortfolio.holdings.length}{' '}
                  {isFa ? 'ارز در سبد' : 'assets held'}
                </span>
                {summary.stoppedOutCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold text-[10px]">
                    <OctagonAlert className="w-3 h-3" />
                    {summary.stoppedOutCount}{' '}
                    {isFa ? 'استاپ خورده' : 'stopped'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] px-4 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93]">
                {isFa ? 'مجموع سرمایه و میانگین خرید' : 'Cost Basis'}
              </div>
              <div
                dir="ltr"
                className="font-display tabular-nums text-lg sm:text-xl font-bold text-zinc-950 dark:text-[#F4F4F5]"
              >
                {formatUsd(summary.totalCost)}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-[#8E8E93] flex items-center gap-1.5">
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  {isFa ? 'قدیمی‌ترین خرید:' : 'Held:'}{' '}
                  {formatHoldingDuration(
                    enrichedHoldings
                      .map((r) => r.earliestDate)
                      .filter(Boolean)
                      .sort()[0],
                    isFa,
                  )}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] px-4 py-3.5 flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93]">
                  {isFa ? 'سود / زیان کل' : 'Total Profit / Loss'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShareCopied(false);
                    setShareEditingSl(false);
                    setShareTarget({ kind: 'portfolio' });
                  }}
                  title={isFa ? 'اشتراک‌گذاری PnL سبد' : 'Share Portfolio PnL'}
                  className="inline-flex items-center gap-1 h-6 px-2 rounded-lg text-[10.5px] font-medium text-zinc-700 dark:text-[#D4D4D8] bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Share2 className="w-3 h-3" />
                  <span>{isFa ? 'شیر PnL' : 'Share'}</span>
                </button>
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div
                    dir="ltr"
                    className={`font-display tabular-nums text-lg sm:text-xl font-bold ${
                      summary.netPnlUsd >= 0
                        ? 'text-emerald-600 dark:text-[#26A69A]'
                        : 'text-rose-600 dark:text-[#F23645]'
                    }`}
                  >
                    {summary.netPnlUsd >= 0 ? '+' : ''}
                    {formatUsd(summary.netPnlUsd)}
                  </div>
                  <div
                    dir="ltr"
                    className={`inline-flex items-center gap-1 text-[11px] font-display tabular-nums font-semibold ${
                      summary.netPnlPct >= 0
                        ? 'text-emerald-600 dark:text-[#26A69A]'
                        : 'text-rose-600 dark:text-[#F23645]'
                    }`}
                  >
                    {summary.netPnlPct >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {summary.netPnlPct >= 0 ? '+' : ''}
                      {summary.netPnlPct.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Mini Recorded PnL Trend Sparkline */}
                {visibleHistorySeries.length > 1 && (
                  <svg
                    viewBox="0 0 88 28"
                    className="w-20 h-7 shrink-0 overflow-visible"
                    aria-hidden="true"
                  >
                    {(() => {
                      const pts = visibleHistorySeries.slice(-14);
                      const vals = pts.map((p) => p.netPnlPct);
                      const minV = Math.min(0, ...vals);
                      const maxV = Math.max(0, ...vals);
                      const span = Math.max(0.5, maxV - minV);
                      const zeroY = 25 - ((0 - minV) / span) * 22;
                      const poly = pts
                        .map((p, idx) => {
                          const x = (idx / Math.max(1, pts.length - 1)) * 84 + 2;
                          const y = 25 - ((p.netPnlPct - minV) / span) * 22;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      const strokeColor =
                        summary.netPnlPct >= 0 ? '#26A69A' : '#F23645';
                      return (
                        <>
                          <line
                            x1="2"
                            y1={zeroY}
                            x2="86"
                            y2={zeroY}
                            stroke="currentColor"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                            className="text-zinc-300 dark:text-white/[0.14]"
                          />
                          <polyline
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={poly}
                          />
                        </>
                      );
                    })()}
                  </svg>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] px-4 py-3.5 flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93]">
                  {isFa ? 'تغییر ۲۴ ساعته' : '24h Change'}
                </span>
                <button
                  type="button"
                  onClick={() => setOverviewTab('chart')}
                  className="text-[10.5px] font-medium text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white underline-offset-2 hover:underline cursor-pointer"
                >
                  {isFa ? 'نمودار مقایسه‌ای' : 'Daily Chart'}
                </button>
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div
                    dir="ltr"
                    className={`font-display tabular-nums text-lg sm:text-xl font-bold ${
                      summary.change24hUsd >= 0
                        ? 'text-emerald-600 dark:text-[#26A69A]'
                        : 'text-rose-600 dark:text-[#F23645]'
                    }`}
                  >
                    {summary.change24hUsd >= 0 ? '+' : ''}
                    {formatUsd(summary.change24hUsd)}
                  </div>
                  <div
                    dir="ltr"
                    className={`inline-flex items-center gap-1 text-[11px] font-display tabular-nums font-semibold ${
                      summary.change24hPct >= 0
                        ? 'text-emerald-600 dark:text-[#26A69A]'
                        : 'text-rose-600 dark:text-[#F23645]'
                    }`}
                  >
                    {summary.change24hPct >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {summary.change24hPct >= 0 ? '+' : ''}
                      {summary.change24hPct.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Mini Daily Change Sparkline */}
                {visibleHistorySeries.length > 1 && (
                  <svg
                    viewBox="0 0 88 28"
                    className="w-20 h-7 shrink-0 overflow-visible"
                    aria-hidden="true"
                  >
                    {(() => {
                      const pts = visibleHistorySeries.slice(-14);
                      const vals = pts.map((p) => p.dailyChangePct);
                      const minV = Math.min(0, ...vals);
                      const maxV = Math.max(0, ...vals);
                      const span = Math.max(0.5, maxV - minV);
                      const zeroY = 25 - ((0 - minV) / span) * 22;
                      const poly = pts
                        .map((p, idx) => {
                          const x = (idx / Math.max(1, pts.length - 1)) * 84 + 2;
                          const y = 25 - ((p.dailyChangePct - minV) / span) * 22;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      const strokeColor =
                        summary.change24hPct >= 0 ? '#26A69A' : '#F23645';
                      return (
                        <>
                          <line
                            x1="2"
                            y1={zeroY}
                            x2="86"
                            y2={zeroY}
                            stroke="currentColor"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                            className="text-zinc-300 dark:text-white/[0.14]"
                          />
                          <polyline
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={poly}
                          />
                        </>
                      );
                    })()}
                  </svg>
                )}
              </div>
            </div>
          </div>

          {/* Unified Compact Overview Card: Allocation & Period Changes (1D/7D/30D) + Comparative Daily PnL Chart */}
          {allocationSegments.length > 0 && (
            <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
              {/* Top Bar of Unified Overview Card */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-zinc-200/80 dark:border-white/[0.06]">
                {/* Tab Switcher: Allocation & Changes vs Comparative Daily Chart */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setOverviewTab('allocation')}
                    className={`inline-flex items-center gap-1.5 h-7.5 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      overviewTab === 'allocation'
                        ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                        : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <PieChart className="w-3.5 h-3.5" />
                    <span>
                      {isFa
                        ? 'ترکیب سبد و درصد تغییرات'
                        : 'Allocation & Period Changes'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewTab('chart')}
                    className={`inline-flex items-center gap-1.5 h-7.5 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      overviewTab === 'chart'
                        ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                        : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>
                      {isFa
                        ? 'نمودار مقایسه‌ای روزانه (سهم حجم)'
                        : 'Comparative Daily Chart'}
                    </span>
                  </button>
                </div>

                {/* Contextual Controls on Right */}
                {overviewTab === 'allocation' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Period Comparison Selector: Yesterday (1D) / Last 7 Days (7D) / Last Month (30D) */}
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]">
                      {(
                        [
                          {
                            id: '1d',
                            labelFa: 'نسبت به دیروز',
                            labelEn: 'vs Yesterday',
                          },
                          {
                            id: '7d',
                            labelFa: '۷ روز گذشته',
                            labelEn: 'Last 7 Days',
                          },
                          {
                            id: '30d',
                            labelFa: 'ماه گذشته',
                            labelEn: 'Last Month',
                          },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setAllocationPeriod(p.id)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            allocationPeriod === p.id
                              ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                              : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          {isFa ? p.labelFa : p.labelEn}
                        </button>
                      ))}
                    </div>

                    {/* Overall Portfolio Period Change Summary */}
                    {(() => {
                      const periodUsd =
                        allocationPeriod === '1d'
                          ? portfolioPeriodChanges.change1dUsd || summary.change24hUsd
                          : allocationPeriod === '7d'
                            ? portfolioPeriodChanges.change7dUsd
                            : portfolioPeriodChanges.change30dUsd;
                      const periodPct =
                        allocationPeriod === '1d'
                          ? portfolioPeriodChanges.change1dPct || summary.change24hPct
                          : allocationPeriod === '7d'
                            ? portfolioPeriodChanges.change7dPct
                            : portfolioPeriodChanges.change30dPct;
                      const isUp = periodPct >= 0;
                      return (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-zinc-100/90 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.07] text-[11px]">
                          <span className="text-zinc-500 dark:text-[#8E8E93]">
                            {isFa ? 'تغییر کل سبد:' : 'Basket Δ:'}
                          </span>
                          <span
                            dir="ltr"
                            className={`font-display tabular-nums font-bold ${
                              isUp
                                ? 'text-emerald-600 dark:text-[#26A69A]'
                                : 'text-rose-600 dark:text-[#F23645]'
                            }`}
                          >
                            {isUp ? '+' : ''}
                            {periodPct.toFixed(2)}% ({isUp ? '+' : ''}
                            {formatUsd(periodUsd)})
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Chart Mode Toggle: Stacked Bar vs Line */}
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setPnlChartMode('stacked_bar')}
                        className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          pnlChartMode === 'stacked_bar'
                            ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                            : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>{isFa ? 'میله‌ای (سهم حجم)' : 'Stacked Bar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPnlChartMode('line')}
                        className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          pnlChartMode === 'line'
                            ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                            : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <LineChart className="w-3.5 h-3.5" />
                        <span>{isFa ? 'نمودار خطی' : 'Line Chart'}</span>
                      </button>
                    </div>

                    {/* Date Range Selector */}
                    <div
                      dir="ltr"
                      className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]"
                    >
                      {(
                        [
                          { id: '7d', label: '7D' },
                          { id: '14d', label: '14D' },
                          { id: '30d', label: '30D' },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setPnlChartRange(r.id)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-display font-semibold transition-colors cursor-pointer ${
                            pnlChartRange === r.id
                              ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                              : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {overviewTab === 'allocation' ? (
                /* TAB 1: Allocation Donut + 1D / 7D / 30D Period Comparison List */
                <div className="flex flex-col md:flex-row items-center gap-6">
                  {/* Interactive SVG Donut Chart */}
                  <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                    <svg
                      viewBox="0 0 180 180"
                      className="w-full h-full -rotate-90 overflow-visible"
                      role="img"
                      aria-label={
                        isFa
                          ? 'نمودار دایره‌ای سهم ارزها'
                          : 'Portfolio allocation donut chart'
                      }
                    >
                      <circle
                        cx="90"
                        cy="90"
                        r="70"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="22"
                        className="text-zinc-100 dark:text-[#1B1D24]"
                      />
                      {donutGeometry.map((seg) => {
                        const isActive = hoveredSliceSymbol === seg.symbol;
                        const isDimmed =
                          hoveredSliceSymbol !== null &&
                          hoveredSliceSymbol !== seg.symbol;
                        return (
                          <circle
                            key={seg.symbol}
                            cx="90"
                            cy="90"
                            r={seg.radius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth={isActive ? 26 : 22}
                            strokeDasharray={seg.strokeDasharray}
                            strokeDashoffset={seg.strokeDashoffset}
                            strokeLinecap="butt"
                            opacity={isDimmed ? 0.32 : 1}
                            onMouseEnter={() => setHoveredSliceSymbol(seg.symbol)}
                            onMouseLeave={() => setHoveredSliceSymbol(null)}
                            onClick={() =>
                              setHoveredSliceSymbol((prev) =>
                                prev === seg.symbol ? null : seg.symbol,
                              )
                            }
                            className="transition-all duration-200 cursor-pointer"
                          />
                        );
                      })}
                    </svg>

                    {/* Donut Center Readout */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
                      {focusedSlice ? (
                        <>
                          <span className="font-display text-xs font-bold text-zinc-900 dark:text-[#F4F4F5]">
                            {focusedSlice.baseAsset}
                          </span>
                          <span
                            dir="ltr"
                            className="font-display tabular-nums text-base font-bold text-zinc-950 dark:text-white leading-tight"
                          >
                            {focusedSlice.weightPct.toFixed(1)}%
                          </span>
                          <span
                            dir="ltr"
                            className="font-display tabular-nums text-[11px] font-medium text-zinc-500 dark:text-[#9CA3AF]"
                          >
                            {formatUsd(focusedSlice.currentValue)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[10.5px] font-medium text-zinc-500 dark:text-[#8E8E93]">
                            {isFa ? 'ارزش کل' : 'Total'}
                          </span>
                          <span
                            dir="ltr"
                            className="font-display tabular-nums text-base font-bold text-zinc-950 dark:text-[#F4F4F5] leading-tight"
                          >
                            {formatUsd(summary.totalValue)}
                          </span>
                          <span className="font-display tabular-nums text-[11px] text-zinc-500 dark:text-[#8E8E93]">
                            {activePortfolio.holdings.length}{' '}
                            {isFa ? 'ارز' : 'assets'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Detailed Asset Breakdown Grid with 1D / 7D / 30D Period Change */}
                  <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                    {allocationSegments.map((seg) => {
                      const isFocused = hoveredSliceSymbol === seg.symbol;
                      const periodDeltaPct =
                        allocationPeriod === '1d'
                          ? seg.change1dPct
                          : allocationPeriod === '7d'
                            ? seg.change7dPct
                            : seg.change30dPct;
                      const isDeltaUp = periodDeltaPct >= 0;
                      const periodBadgelabel =
                        allocationPeriod === '1d'
                          ? isFa
                            ? 'دیروز'
                            : '1D'
                          : allocationPeriod === '7d'
                            ? isFa
                              ? '۷ روز'
                              : '7D'
                            : isFa
                              ? '۱ ماه'
                              : '30D';

                      return (
                        <div
                          key={seg.symbol}
                          onMouseEnter={() => setHoveredSliceSymbol(seg.symbol)}
                          onMouseLeave={() => setHoveredSliceSymbol(null)}
                          onClick={() =>
                            setHoveredSliceSymbol((prev) =>
                              prev === seg.symbol ? null : seg.symbol,
                            )
                          }
                          className={`flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl transition-colors cursor-pointer ${
                            isFocused
                              ? 'bg-zinc-100 dark:bg-white/[0.06]'
                              : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: seg.color }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display text-xs font-bold text-zinc-900 dark:text-[#F4F4F5] truncate">
                                  {seg.baseAsset}
                                </span>
                                <span
                                  dir="ltr"
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-display tabular-nums font-semibold ${
                                    isDeltaUp
                                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-[#26A69A]'
                                      : 'bg-rose-500/12 text-rose-600 dark:text-[#F23645]'
                                  }`}
                                >
                                  {isDeltaUp ? '+' : ''}
                                  {periodDeltaPct.toFixed(2)}%
                                  <span className="opacity-70 font-sans text-[9px] ms-0.5">
                                    ({periodBadgelabel})
                                  </span>
                                </span>
                              </div>
                              {seg.quantity > 0 && (
                                <div
                                  dir="ltr"
                                  className="font-display tabular-nums text-[10.5px] text-zinc-500 dark:text-[#8E8E93] truncate mt-0.5"
                                >
                                  {formatQty(seg.quantity)} {seg.baseAsset} ·{' '}
                                  {isFa ? 'سهم خرید:' : 'Cost:'}{' '}
                                  {seg.costWeightPct.toFixed(0)}%
                                </div>
                              )}
                            </div>
                          </div>

                          <div dir="ltr" className="text-end shrink-0">
                            <div className="font-display tabular-nums text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                              {seg.weightPct.toFixed(1)}%
                            </div>
                            <div className="font-display tabular-nums text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                              {formatUsd(seg.currentValue)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* TAB 2: Comparative Daily PnL & Volume Share Chart inside the SAME unified card */
                <div className="space-y-3">
                  {/* Active Date Inspection Banner */}
                  {activeHistoryPoint && (
                    <div className="rounded-xl bg-zinc-50/90 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.06] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          {formatShortDateLabel(activeHistoryPoint.date)}
                          <span
                            dir="ltr"
                            className="ms-1.5 text-[11px] font-display text-zinc-400 dark:text-[#7E828E]"
                          >
                            ({activeHistoryPoint.date})
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-zinc-500 dark:text-[#8E8E93]">
                            {isFa ? 'سود/زیان کل:' : 'Total PnL:'}
                          </span>
                          <span
                            dir="ltr"
                            className={`font-display tabular-nums font-bold ${
                              activeHistoryPoint.netPnlPct >= 0
                                ? 'text-emerald-600 dark:text-[#26A69A]'
                                : 'text-rose-600 dark:text-[#F23645]'
                            }`}
                          >
                            {activeHistoryPoint.netPnlPct >= 0 ? '+' : ''}
                            {activeHistoryPoint.netPnlPct.toFixed(2)}% (
                            {activeHistoryPoint.netPnlUsd >= 0 ? '+' : ''}
                            {formatUsd(activeHistoryPoint.netPnlUsd)})
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-zinc-500 dark:text-[#8E8E93]">
                            {isFa ? 'تغییر روزانه:' : 'Daily Δ:'}
                          </span>
                          <span
                            dir="ltr"
                            className={`font-display tabular-nums font-semibold ${
                              activeHistoryPoint.dailyChangePct >= 0
                                ? 'text-emerald-600 dark:text-[#26A69A]'
                                : 'text-rose-600 dark:text-[#F23645]'
                            }`}
                          >
                            {activeHistoryPoint.dailyChangePct >= 0 ? '+' : ''}
                            {activeHistoryPoint.dailyChangePct.toFixed(2)}% (
                            {activeHistoryPoint.dailyChangeUsd >= 0 ? '+' : ''}
                            {formatUsd(activeHistoryPoint.dailyChangeUsd)})
                          </span>
                        </div>
                      </div>

                      {/* Per-Coin Purchased Volume Share Breakdown for Inspected Date */}
                      <div className="flex flex-wrap items-center gap-2">
                        {activeHistoryPoint.assets.slice(0, 6).map((a, idx) => {
                          const c =
                            colorBySymbol.get(a.symbol) ??
                            ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length];
                          return (
                            <span
                              key={a.symbol}
                              dir="ltr"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#121318] border border-zinc-200/80 dark:border-white/[0.06] text-[10.5px] font-display tabular-nums"
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: c }}
                              />
                              <span className="font-bold text-zinc-800 dark:text-[#F4F4F5]">
                                {a.baseAsset}
                              </span>
                              <span className="text-zinc-500 dark:text-[#9CA3AF]">
                                {a.costSharePct.toFixed(0)}%
                              </span>
                              <span
                                className={
                                  a.pnlPct >= 0
                                    ? 'text-emerald-600 dark:text-[#26A69A]'
                                    : 'text-rose-600 dark:text-[#F23645]'
                                }
                              >
                                ({a.pnlPct >= 0 ? '+' : ''}
                                {a.pnlPct.toFixed(1)}%)
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Main SVG Chart Canvas */}
                  <div className="relative w-full overflow-x-auto">
                    {(() => {
                      const pts = visibleHistorySeries;
                      const svgW = 860;
                      const svgH = 205;
                      const padL = 52;
                      const padR = 18;
                      const padT = 16;
                      const padB = 30;
                      const plotW = svgW - padL - padR;
                      const plotH = svgH - padT - padB;

                      const allPctVals = pts.flatMap((p) => [
                        p.netPnlPct,
                        p.dailyChangePct,
                      ]);
                      const maxAbs = Math.max(
                        5,
                        ...allPctVals.map((v) => Math.abs(v)),
                      );
                      const topVal = maxAbs * 1.12;
                      const botVal = -maxAbs * 1.12;
                      const valSpan = topVal - botVal;
                      const toY = (v: number) =>
                        padT + ((topVal - v) / valSpan) * plotH;
                      const zeroY = toY(0);

                      const count = pts.length;
                      const slotW = plotW / Math.max(1, count);
                      const barW = Math.min(34, Math.max(10, slotW * 0.58));

                      const pnlLinePoints = pts
                        .map((p, idx) => {
                          const cx = padL + idx * slotW + slotW / 2;
                          const cy = toY(p.netPnlPct);
                          return `${cx.toFixed(1)},${cy.toFixed(1)}`;
                        })
                        .join(' ');

                      const dailyLinePoints = pts
                        .map((p, idx) => {
                          const cx = padL + idx * slotW + slotW / 2;
                          const cy = toY(p.dailyChangePct);
                          return `${cx.toFixed(1)},${cy.toFixed(1)}`;
                        })
                        .join(' ');

                      const gridLevels = [topVal * 0.75, 0, botVal * 0.75];

                      return (
                        <svg
                          viewBox={`0 0 ${svgW} ${svgH}`}
                          className="w-full min-w-[520px] h-48 select-none"
                          role="img"
                          aria-label={
                            isFa
                              ? 'نمودار تاریخچه سود و زیان روزانه سبد'
                              : 'Daily portfolio PnL history chart'
                          }
                        >
                          {gridLevels.map((lvl, idx) => {
                            const y = toY(lvl);
                            const isZero = Math.abs(lvl) < 0.001;
                            return (
                              <g key={idx}>
                                <line
                                  x1={padL}
                                  y1={y}
                                  x2={svgW - padR}
                                  y2={y}
                                  stroke="currentColor"
                                  strokeWidth={isZero ? '1.3' : '1'}
                                  strokeDasharray={isZero ? undefined : '4 4'}
                                  className={
                                    isZero
                                      ? 'text-zinc-300 dark:text-white/[0.22]'
                                      : 'text-zinc-200/80 dark:text-white/[0.07]'
                                  }
                                />
                                <text
                                  x={padL - 8}
                                  y={y + 4}
                                  textAnchor="end"
                                  className="fill-zinc-400 dark:fill-[#8E8E93] text-[10px] font-display"
                                >
                                  {lvl > 0
                                    ? `+${lvl.toFixed(1)}%`
                                    : `${lvl.toFixed(1)}%`}
                                </text>
                              </g>
                            );
                          })}

                          {pnlChartMode === 'stacked_bar' ? (
                            pts.map((pt, idx) => {
                              const cx = padL + idx * slotW + slotW / 2;
                              const x0 = cx - barW / 2;
                              const isProfit = pt.netPnlPct >= 0;
                              const barTopY = isProfit ? toY(pt.netPnlPct) : zeroY;
                              const barBottomY = isProfit
                                ? zeroY
                                : toY(pt.netPnlPct);
                              const totalBarH = Math.max(
                                3,
                                Math.abs(barBottomY - barTopY),
                              );
                              const isHovered =
                                activeHistoryPoint?.date === pt.date;

                              const totalShare = pt.assets.reduce(
                                (acc, a) => acc + Math.max(0, a.costSharePct),
                                0,
                              );
                              let cursorY = barTopY;

                              return (
                                <g
                                  key={pt.date}
                                  onMouseEnter={() =>
                                    setHoveredHistoryDate(pt.date)
                                  }
                                  onClick={() => setHoveredHistoryDate(pt.date)}
                                  className="cursor-pointer"
                                >
                                  <rect
                                    x={padL + idx * slotW}
                                    y={padT}
                                    width={slotW}
                                    height={plotH}
                                    fill="currentColor"
                                    className={
                                      isHovered
                                        ? 'text-zinc-200/45 dark:text-white/[0.05]'
                                        : 'text-transparent hover:text-zinc-200/30 dark:hover:text-white/[0.03]'
                                    }
                                  />

                                  {pt.assets.map((assetSeg, sIdx) => {
                                    const shareRatio =
                                      totalShare > 0
                                        ? Math.max(0, assetSeg.costSharePct) /
                                          totalShare
                                        : 1 / Math.max(1, pt.assets.length);
                                    const segH = Math.max(
                                      1,
                                      totalBarH * shareRatio,
                                    );
                                    const segY = cursorY;
                                    cursorY += segH;
                                    const segColor =
                                      colorBySymbol.get(assetSeg.symbol) ??
                                      ALLOCATION_COLORS[
                                        sIdx % ALLOCATION_COLORS.length
                                      ];

                                    return (
                                      <rect
                                        key={assetSeg.symbol}
                                        x={x0}
                                        y={segY}
                                        width={barW}
                                        height={Math.max(0.8, segH - 0.6)}
                                        rx={1.5}
                                        fill={segColor}
                                        opacity={isHovered ? 1 : 0.86}
                                      />
                                    );
                                  })}

                                  <line
                                    x1={x0}
                                    y1={isProfit ? barTopY : barBottomY}
                                    x2={x0 + barW}
                                    y2={isProfit ? barTopY : barBottomY}
                                    stroke={isProfit ? '#10B981' : '#F43F5E'}
                                    strokeWidth="2.5"
                                  />

                                  {isHovered && (
                                    <text
                                      x={cx}
                                      y={
                                        isProfit
                                          ? Math.max(11, barTopY - 5)
                                          : Math.min(
                                              svgH - padB - 2,
                                              barBottomY + 11,
                                            )
                                      }
                                      textAnchor="middle"
                                      className={`text-[10px] font-display font-bold ${
                                        isProfit
                                          ? 'fill-emerald-600 dark:fill-[#26A69A]'
                                          : 'fill-rose-600 dark:fill-[#F23645]'
                                      }`}
                                    >
                                      {pt.netPnlPct >= 0 ? '+' : ''}
                                      {pt.netPnlPct.toFixed(1)}%
                                    </text>
                                  )}
                                </g>
                              );
                            })
                          ) : (
                            <>
                              <polyline
                                fill="none"
                                stroke="#71717A"
                                strokeWidth="1.6"
                                strokeDasharray="4 3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={dailyLinePoints}
                              />
                              <polyline
                                fill="none"
                                stroke={
                                  summary.netPnlPct >= 0 ? '#10B981' : '#F43F5E'
                                }
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={pnlLinePoints}
                              />
                              {pts.map((pt, idx) => {
                                const cx = padL + idx * slotW + slotW / 2;
                                const cy = toY(pt.netPnlPct);
                                const isHovered =
                                  activeHistoryPoint?.date === pt.date;
                                const isProfit = pt.netPnlPct >= 0;
                                return (
                                  <g
                                    key={pt.date}
                                    onMouseEnter={() =>
                                      setHoveredHistoryDate(pt.date)
                                    }
                                    onClick={() =>
                                      setHoveredHistoryDate(pt.date)
                                    }
                                    className="cursor-pointer"
                                  >
                                    <rect
                                      x={padL + idx * slotW}
                                      y={padT}
                                      width={slotW}
                                      height={plotH}
                                      fill="transparent"
                                    />
                                    {isHovered && (
                                      <line
                                        x1={cx}
                                        y1={padT}
                                        x2={cx}
                                        y2={svgH - padB}
                                        stroke="currentColor"
                                        strokeDasharray="2 2"
                                        className="text-zinc-400 dark:text-white/[0.25]"
                                      />
                                    )}
                                    <circle
                                      cx={cx}
                                      cy={cy}
                                      r={isHovered ? 4.8 : 3}
                                      fill={isProfit ? '#10B981' : '#F43F5E'}
                                      stroke="#141418"
                                      strokeWidth="1.5"
                                    />
                                  </g>
                                );
                              })}
                            </>
                          )}

                          {pts.map((pt, idx) => {
                            const step =
                              pts.length > 20 ? 4 : pts.length > 10 ? 2 : 1;
                            if (idx % step !== 0 && idx !== pts.length - 1)
                              return null;
                            const cx = padL + idx * slotW + slotW / 2;
                            const isHovered =
                              activeHistoryPoint?.date === pt.date;
                            return (
                              <text
                                key={pt.date}
                                x={cx}
                                y={svgH - 8}
                                textAnchor="middle"
                                className={`text-[10px] font-display ${
                                  isHovered
                                    ? 'fill-zinc-950 dark:fill-white font-bold'
                                    : 'fill-zinc-400 dark:fill-[#8E8E93]'
                                }`}
                              >
                                {formatShortDateLabel(pt.date)}
                              </text>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dedicated Spot Portfolio Alarms Panel (Separate from Futures / Main Chart) */}
          <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-[#26A69A] flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xs sm:text-sm font-bold text-zinc-950 dark:text-[#F4F4F5] truncate">
                      {isFa
                        ? 'آلارم‌های سبد اسپات (تارگت فروش و حد ضرر)'
                        : 'Spot Portfolio Alarms (Sell Targets & Stops)'}
                    </h2>
                    <span className="font-display tabular-nums text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#1E2028] text-zinc-700 dark:text-[#D4D4D8]">
                      {spotAlarmHoldings.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-[#8E8E93] truncate">
                    {isFa
                      ? 'مخصوص فروش پله‌ای و مدیریت اسپات — کاملاً جدا از چارت اصلی و لیست فیوچرز'
                      : 'Dedicated Spot exit alerts — kept completely separate from main chart & Futures alarms'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {spotAlarmHoldings.length > 0 && (
                  <div
                    dir={isFa ? 'rtl' : 'ltr'}
                    className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]"
                  >
                    {(
                      [
                        {
                          id: 'all',
                          label: isFa ? 'همه' : 'All',
                          count: spotAlarmHoldings.length,
                        },
                        {
                          id: 'armed',
                          label: isFa ? 'در انتظار' : 'Armed',
                          count: spotAlarmHoldings.filter(
                            (r) => !r.isTargetReached && !r.isStoppedOut,
                          ).length,
                        },
                        {
                          id: 'hit',
                          label: isFa ? 'رسیده / استاپ' : 'Hit',
                          count: spotAlarmHoldings.filter(
                            (r) => r.isTargetReached || r.isStoppedOut,
                          ).length,
                        },
                      ] as const
                    ).map((tab, idx) => (
                      <div key={tab.id} className="inline-flex items-center">
                        {idx > 0 && (
                          <span
                            aria-hidden="true"
                            className="w-px h-3.5 bg-zinc-200/90 dark:bg-white/[0.1] mx-0.5"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setSpotAlarmFilter(tab.id)}
                          className={`h-7 px-2.5 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                            spotAlarmFilter === tab.id
                              ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                              : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className="font-display tabular-nums text-[10px] opacity-80">
                            {tab.count}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {activePortfolio && activePortfolio.holdings.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openSpotAlarmModal(activePortfolio.holdings[0])
                    }
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {isFa ? 'تنظیم تارگت اسپات' : 'Set Spot Target'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {spotAlarmHoldings.length === 0 ? (
              <div className="px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-[#8E8E93]">
                <span>
                  {isFa
                    ? 'هنوز تارگت فروش یا حد ضرر اسپاتی برای ارزهای این سبد نگذاشته‌اید. با دکمه «آلارم» کنار هر ارز، تارگت اسپات خود را جدا از چارت اصلی ست کنید.'
                    : 'No Spot sell targets or stops set for this portfolio yet. Set one on any holding to monitor it separately from your Futures/Chart alarms.'}
                </span>
              </div>
            ) : filteredSpotAlarms.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-zinc-500 dark:text-[#8E8E93]">
                {isFa
                  ? 'آلارم اسپاتی در این فیلتر یافت نشد.'
                  : 'No Spot alarms match this filter.'}
              </div>
            ) : (
              <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredSpotAlarms.map((row) => {
                  const h = row.holding;
                  const isHitTp = row.isTargetReached;
                  const isHitSl = row.isStoppedOut;
                  return (
                    <div
                      key={h.id}
                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                        isHitSl
                          ? 'bg-rose-500/[0.04] border-rose-500/30 dark:border-rose-500/25'
                          : isHitTp
                            ? 'bg-emerald-500/[0.05] border-emerald-500/35 dark:border-emerald-500/25'
                            : 'bg-zinc-50/80 dark:bg-[#101116] border-zinc-200/85 dark:border-white/[0.07]'
                      }`}
                    >
                      {/* Top row: Coin + Live Price + Status */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CoinBadge baseAsset={h.baseAsset} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-xs sm:text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                                {h.baseAsset}
                              </span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-200/75 dark:bg-white/[0.07] text-zinc-600 dark:text-[#A1A1AA]">
                                {isFa ? 'اسپات سبد' : 'Spot'}
                              </span>
                            </div>
                            <div
                              dir="ltr"
                              className="font-display tabular-nums text-[11px] text-zinc-500 dark:text-[#8E8E93]"
                            >
                              {isFa ? 'قیمت فعلی:' : 'Spot:'} $
                              {formatPrice(row.livePrice)} ·{' '}
                              {formatQty(h.quantity)} {h.baseAsset}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isHitSl ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[10.5px] font-bold text-rose-600 dark:text-rose-400">
                              <OctagonAlert className="w-3 h-3" />
                              <span>{isFa ? 'استاپ خورد' : 'Stopped Out'}</span>
                            </span>
                          ) : isHitTp ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[10.5px] font-bold text-emerald-600 dark:text-[#26A69A]">
                              <Check className="w-3 h-3" />
                              <span>
                                {isFa ? 'تارگت رسید · آماده فروش' : 'Target Hit · Sell'}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.08] text-[10.5px] font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                              <Bell className="w-3 h-3" />
                              <span>{isFa ? 'فعال' : 'Armed'}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Target & Stop Levels */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" dir="ltr">
                        {row.targetPrice !== null && (
                          <div
                            className={`rounded-lg px-2.5 py-2 border text-[11px] space-y-0.5 ${
                              isHitTp
                                ? 'bg-emerald-500/10 border-emerald-500/30'
                                : 'bg-white dark:bg-[#16171E] border-zinc-200/80 dark:border-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-500 dark:text-[#8E8E93]">
                              <span>{isFa ? 'تارگت فروش اسپات' : 'Spot Sell Target'}</span>
                              {row.estTpProfitUsd !== null && (
                                <span
                                  className={`font-display tabular-nums font-semibold ${
                                    row.estTpProfitUsd >= 0
                                      ? 'text-emerald-600 dark:text-[#26A69A]'
                                      : 'text-rose-600 dark:text-[#F23645]'
                                  }`}
                                >
                                  {row.estTpProfitUsd >= 0 ? '+' : ''}
                                  {formatUsd(row.estTpProfitUsd)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 font-display tabular-nums">
                              <span className="font-bold text-zinc-950 dark:text-[#F4F4F5]">
                                ${formatPrice(row.targetPrice)}
                              </span>
                              {isHitTp ? (
                                <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-[#26A69A]">
                                  {h.targetReachedPrice
                                    ? `@ $${formatPrice(h.targetReachedPrice)}`
                                    : isFa
                                      ? 'رسید'
                                      : 'Reached'}
                                </span>
                              ) : row.toTargetPct !== null ? (
                                <span className="text-[10.5px] font-medium text-zinc-500 dark:text-[#9CA3AF]">
                                  {row.toTargetPct >= 0 ? '+' : ''}
                                  {row.toTargetPct.toFixed(1)}%
                                </span>
                              ) : null}
                            </div>
                          </div>
                        )}

                        {row.stopLossPrice !== null && (
                          <div
                            className={`rounded-lg px-2.5 py-2 border text-[11px] space-y-0.5 ${
                              isHitSl
                                ? 'bg-rose-500/10 border-rose-500/30'
                                : 'bg-white dark:bg-[#16171E] border-zinc-200/80 dark:border-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-500 dark:text-[#8E8E93]">
                              <span>{isFa ? 'حد ضرر اسپات' : 'Spot Stop Loss'}</span>
                              {row.estSlPnlUsd !== null && (
                                <span
                                  className={`font-display tabular-nums font-semibold ${
                                    row.estSlPnlUsd >= 0
                                      ? 'text-emerald-600 dark:text-[#26A69A]'
                                      : 'text-rose-600 dark:text-[#F23645]'
                                  }`}
                                >
                                  {row.estSlPnlUsd >= 0 ? '+' : ''}
                                  {formatUsd(row.estSlPnlUsd)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 font-display tabular-nums">
                              <span className="font-bold text-zinc-950 dark:text-[#F4F4F5]">
                                ${formatPrice(row.stopLossPrice)}
                              </span>
                              {isHitSl ? (
                                <span className="text-[10.5px] font-semibold text-rose-600 dark:text-[#F23645]">
                                  {h.stoppedOutPrice
                                    ? `@ $${formatPrice(h.stoppedOutPrice)}`
                                    : isFa
                                      ? 'استاپ شد'
                                      : 'Stopped'}
                                </span>
                              ) : row.toStopPct !== null ? (
                                <span className="text-[10.5px] font-medium text-zinc-500 dark:text-[#9CA3AF]">
                                  {row.toStopPct.toFixed(1)}%
                                </span>
                              ) : null}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openSpotAlarmModal(h)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-white/[0.08] hover:bg-zinc-300/80 dark:hover:bg-white/[0.14] text-[11px] font-medium text-zinc-800 dark:text-[#F4F4F5] transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>{isFa ? 'ویرایش / صدا' : 'Edit / Sound'}</span>
                          </button>

                          {h.targetReachedAt && row.targetPrice !== null && (
                            <button
                              type="button"
                              onClick={() => void handleResetSpotTarget(h)}
                              disabled={resettingSpotTargetId === h.id}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 text-[11px] font-medium text-emerald-700 dark:text-[#26A69A] transition-colors cursor-pointer disabled:opacity-60"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{isFa ? 'ریست تارگت' : 'Re-arm TP'}</span>
                            </button>
                          )}

                          {isHitSl && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleReactivateHolding(h, row.marketPrice)
                              }
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-zinc-200/80 dark:bg-white/[0.08] hover:bg-zinc-300 dark:hover:bg-white/[0.14] text-[11px] font-medium text-zinc-800 dark:text-[#F4F4F5] transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{isFa ? 'فعال‌سازی مجدد' : 'Reactivate'}</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleClearSpotAlarm(h)}
                          disabled={clearingSpotAlarmId === h.id}
                          title={isFa ? 'حذف آلارم اسپات این ارز' : 'Clear Spot alarm'}
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isFa ? 'حذف' : 'Clear'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Holdings Ledger Card */}
          <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.08] overflow-hidden">
            {/* Search & Sort Header */}
            <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-[#8E8E93] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isFa ? 'جستجوی ارز در سبد...' : 'Filter holdings...'}
                  className="w-full h-8 ps-8 pe-3 rounded-xl border border-zinc-200/90 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0D0E14] text-xs text-zinc-900 dark:text-[#F4F4F5] placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div
                dir={isFa ? 'rtl' : 'ltr'}
                className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100/95 dark:bg-[#181920] border border-zinc-200/90 dark:border-white/[0.08]"
              >
                {(
                  [
                    { id: 'value', label: isFa ? 'ارزش' : 'Value' },
                    { id: 'pnl', label: isFa ? 'سود/زیان' : 'PnL %' },
                    { id: 'weight', label: isFa ? 'وزن' : 'Share' },
                    { id: 'name', label: isFa ? 'نام' : 'Name' },
                  ] as const
                ).map((s, idx) => (
                  <div key={s.id} className="inline-flex items-center">
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="w-px h-3.5 bg-zinc-200/90 dark:bg-white/[0.1] mx-0.5"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setSortBy(s.id)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                        sortBy === s.id
                          ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                          : 'text-zinc-600 dark:text-[#9CA3AF] hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {visibleHoldings.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500 dark:text-[#8E8E93]">
                {isFa
                  ? 'ارزی مطابق جستجوی شما در این سبد یافت نشد.'
                  : 'No matching assets in this portfolio.'}
              </div>
            ) : (
              <>
                {/* Desktop High-Density Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200/80 dark:border-white/[0.06] text-[11px] font-medium text-zinc-500 dark:text-[#8E8E93] bg-zinc-50/70 dark:bg-[#17171B]">
                        <th className="py-2.5 px-4 text-start font-medium">
                          {isFa ? 'ارز و مدت نگهداری' : 'Asset & Held Time'}
                        </th>
                        <th className="py-2.5 px-3 text-end font-medium">
                          {isFa ? 'قیمت اسپات' : 'Spot Price'}
                        </th>
                        <th className="py-2.5 px-3 text-end font-medium">
                          {isFa
                            ? 'خریدها (قیمت و مقدار) / میانگین کل'
                            : 'Buy Lots & Weighted Avg'}
                        </th>
                        <th className="py-2.5 px-3 text-end font-medium">
                          {isFa
                            ? 'ارزش / فاصله تا تارگت و استاپ'
                            : 'Value / Target & Stop Distance'}
                        </th>
                        <th className="py-2.5 px-3 text-end font-medium">
                          {isFa ? 'سود / زیان' : 'Unrealized PnL'}
                        </th>
                        <th className="py-2.5 px-4 text-end font-medium">
                          {isFa ? 'ابزارها' : 'Actions'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                      {visibleHoldings.map((row) => {
                        const h = row.holding;
                        const isProfit = row.pnlUsd >= 0;
                        const isUp24 = row.change24h >= 0;
                        const hasAlarmLevels = Boolean(
                          h.targetPrice || h.stopLossPrice,
                        );
                        return (
                          <tr
                            key={h.id}
                            className={`transition-colors ${
                              row.isStoppedOut
                                ? 'bg-rose-500/[0.04] dark:bg-rose-500/[0.06] hover:bg-rose-500/[0.07] dark:hover:bg-rose-500/[0.09]'
                                : 'hover:bg-zinc-50/80 dark:hover:bg-white/[0.025]'
                            }`}
                          >
                            {/* Column 1: Asset + Holding Duration */}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => onSelectSymbolAndChart(h.symbol)}
                                  className="flex items-center gap-2.5 text-start cursor-pointer group/coin"
                                >
                                  <CoinBadge baseAsset={h.baseAsset} size="sm" />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-display text-xs font-bold text-zinc-950 dark:text-[#F4F4F5] group-hover/coin:underline">
                                        {h.baseAsset}
                                        <span className="text-zinc-400 dark:text-[#6E717A] font-normal">
                                          /USDT
                                        </span>
                                      </span>
                                      {row.isStoppedOut && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                          <OctagonAlert className="w-2.5 h-2.5" />
                                          {isFa ? 'استاپ خورده' : 'Stopped'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[10.5px] text-zinc-500 dark:text-[#8E8E93] mt-0.5">
                                      <Clock className="w-3 h-3 shrink-0" />
                                      <span>
                                        {isFa ? 'نگهداری:' : 'Held:'}{' '}
                                        {row.holdingDurationLabel}
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              </div>
                            </td>

                            {/* Column 2: Live Spot Price */}
                            <td className="py-3 px-3 text-end" dir="ltr">
                              <div
                                className={`font-display tabular-nums font-semibold ${
                                  row.isStoppedOut
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                                }`}
                              >
                                ${formatPrice(row.livePrice)}
                              </div>
                              {row.isStoppedOut ? (
                                <div className="font-display tabular-nums text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                                  {isFa ? 'متوقف · بازار:' : 'Paused · Mkt:'} $
                                  {formatPrice(row.marketPrice)}
                                </div>
                              ) : (
                                <div
                                  className={`font-display tabular-nums text-[11px] font-medium ${
                                    isUp24
                                      ? 'text-emerald-600 dark:text-[#26A69A]'
                                      : 'text-rose-600 dark:text-[#F23645]'
                                  }`}
                                >
                                  {isUp24 ? '+' : ''}
                                  {row.change24h.toFixed(2)}%
                                </div>
                              )}
                            </td>

                            {/* Column 3: BOTH Individual Purchase Steps AND Weighted Average */}
                            <td className="py-3 px-3 text-end">
                              <div
                                dir="ltr"
                                className="font-display tabular-nums font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {isFa ? 'میانگین:' : 'Avg:'} $
                                {formatPrice(h.avgBuyPrice)} ·{' '}
                                {formatQty(h.quantity)} {h.baseAsset}
                              </div>

                              {/* Individual buy lot breakdown */}
                              <div className="mt-0.5 flex flex-col items-end gap-0.5">
                                {row.buyLots.slice(0, 2).map((lot, lIdx) => (
                                  <div
                                    key={lot.id}
                                    dir="ltr"
                                    className="text-[10.5px] font-display tabular-nums text-zinc-500 dark:text-[#8E8E93]"
                                  >
                                    {row.buyLots.length > 1
                                      ? `#${lIdx + 1}: `
                                      : isFa
                                        ? 'خرید: '
                                        : 'Buy: '}
                                    {formatUsd(lot.usdAmount)} (
                                    {formatQty(lot.quantity)}) @ $
                                    {formatPrice(lot.buyPrice)}
                                  </div>
                                ))}
                                {row.buyLots.length > 2 && (
                                  <span className="text-[10px] text-zinc-400 dark:text-[#71717A]">
                                    +{row.buyLots.length - 2}{' '}
                                    {isFa ? 'پله خرید دیگر' : 'more lots'}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Column 4: Current Value + Live Distance Remaining to Target / Stop */}
                            <td className="py-3 px-3 text-end" dir="ltr">
                              <div className="font-display tabular-nums font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                                {formatUsd(row.currentValue)}{' '}
                                <span className="text-[10.5px] font-normal text-zinc-500 dark:text-[#8E8E93]">
                                  ({row.weightPct.toFixed(1)}%)
                                </span>
                              </div>

                              {hasAlarmLevels ? (
                                <div className="mt-0.5 flex flex-col items-end gap-0.5 text-[10.5px] font-display tabular-nums">
                                  {h.targetPrice && row.toTargetPct !== null && (
                                    <span
                                      className={
                                        row.isTargetReached
                                          ? 'text-emerald-600 dark:text-[#26A69A] font-semibold'
                                          : 'text-zinc-600 dark:text-[#A1A1AA]'
                                      }
                                    >
                                      {row.isTargetReached
                                        ? isFa
                                          ? `تارگت $${formatPrice(h.targetPrice)} (رسید)`
                                          : `TP $${formatPrice(h.targetPrice)} (Hit)`
                                        : isFa
                                          ? `تا تارگت ($${formatPrice(h.targetPrice)}): +${row.toTargetPct.toFixed(1)}%`
                                          : `To TP ($${formatPrice(h.targetPrice)}): +${row.toTargetPct.toFixed(1)}%`}
                                    </span>
                                  )}
                                  {h.stopLossPrice && row.toStopPct !== null && (
                                    <span
                                      className={
                                        row.isStoppedOut
                                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                          : 'text-zinc-500 dark:text-[#8E8E93]'
                                      }
                                    >
                                      {row.isStoppedOut
                                        ? isFa
                                          ? `استاپ $${formatPrice(h.stopLossPrice)} (خورد)`
                                          : `SL $${formatPrice(h.stopLossPrice)} (Hit)`
                                        : isFa
                                          ? `تا استاپ ($${formatPrice(h.stopLossPrice)}): ${row.toStopPct.toFixed(1)}%`
                                          : `To SL ($${formatPrice(h.stopLossPrice)}): ${row.toStopPct.toFixed(1)}%`}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openSpotAlarmModal(h)}
                                  className="mt-0.5 text-[10.5px] text-zinc-400 dark:text-[#71717A] hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                                >
                                  {isFa
                                    ? '+ تعیین تارگت / استاپ اسپات'
                                    : '+ Set Spot TP / SL'}
                                </button>
                              )}
                            </td>

                            {/* Column 5: Unrealized PnL */}
                            <td className="py-3 px-3 text-end" dir="ltr">
                              <div
                                className={`font-display tabular-nums font-semibold ${
                                  isProfit
                                    ? 'text-emerald-600 dark:text-[#26A69A]'
                                    : 'text-rose-600 dark:text-[#F23645]'
                                }`}
                              >
                                {isProfit ? '+' : ''}
                                {formatUsd(row.pnlUsd)}
                              </div>
                              <div
                                className={`font-display tabular-nums text-[11px] font-medium ${
                                  isProfit
                                    ? 'text-emerald-600 dark:text-[#26A69A]'
                                    : 'text-rose-600 dark:text-[#F23645]'
                                }`}
                              >
                                {isProfit ? '+' : ''}
                                {row.pnlPct.toFixed(2)}%
                              </div>
                            </td>

                            {/* Column 6: Actions (Spot Alarm, Buy Lots/DCA, Share, Edit, Delete) */}
                            <td className="py-3 px-4 text-end">
                              <div
                                className="inline-flex items-center justify-end gap-1"
                                dir="ltr"
                              >
                                {row.isStoppedOut && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReactivateHolding(
                                        h,
                                        row.marketPrice,
                                      )
                                    }
                                    title={
                                      isFa
                                        ? 'فعال‌سازی مجدد پوزیشن'
                                        : 'Reactivate position'
                                    }
                                    className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 bg-zinc-200/80 dark:bg-white/[0.08] hover:bg-zinc-300 dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {/* Spot Alarm Button ("آلارم" - shows remaining to Target / Stop & Sound) */}
                                <button
                                  type="button"
                                  onClick={() => openSpotAlarmModal(h)}
                                  title={
                                    isFa
                                      ? 'آلارم اسپات (فاصله تا تارگت و استاپ + صدا)'
                                      : 'Spot Alarm (Distance to Target & Stop + Sound)'
                                  }
                                  className={`inline-flex items-center gap-1 h-7.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                                    hasAlarmLevels
                                      ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                                      : 'bg-zinc-100 dark:bg-[#1A1B22] text-zinc-700 dark:text-[#D4D4D8] hover:bg-zinc-200 dark:hover:bg-[#252732]'
                                  }`}
                                >
                                  <Bell className="w-3 h-3" />
                                  <span>{isFa ? 'آلارم' : 'Alarm'}</span>
                                </button>

                                {/* Buy Lots & Weighted Average Button ("پله خرید / میانگین") */}
                                <button
                                  type="button"
                                  onClick={() => openDcaModal(h)}
                                  title={
                                    isFa
                                      ? 'پله‌های خرید و محاسبه میانگین'
                                      : 'Buy Lots & Average Calculator'
                                  }
                                  className="inline-flex items-center gap-1 h-7.5 px-2 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-[#1A1B22] text-zinc-700 dark:text-[#D4D4D8] hover:bg-zinc-200 dark:hover:bg-[#252732] transition-colors cursor-pointer"
                                >
                                  <Calculator className="w-3 h-3" />
                                  <span>
                                    {isFa
                                      ? `میانگین (${row.buyLots.length})`
                                      : `Avg (${row.buyLots.length})`}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShareCopied(false);
                                    setShareEditingSl(false);
                                    setShareTarget({
                                      kind: 'coin',
                                      holdingId: h.id,
                                    });
                                  }}
                                  title={
                                    isFa
                                      ? 'اشتراک‌گذاری سود و زیان (Share PnL)'
                                      : 'Share PnL Card'
                                  }
                                  className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg text-zinc-400 dark:text-[#8E8E93] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditHolding(h)}
                                  title={isFa ? 'ویرایش' : 'Edit holding'}
                                  className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg text-zinc-400 dark:text-[#8E8E93] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteHolding(h.id)}
                                  title={isFa ? 'حذف از سبد' : 'Remove coin'}
                                  className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg text-zinc-400 dark:text-[#8E8E93] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Clean Rows */}
                <div className="md:hidden divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                  {visibleHoldings.map((row) => {
                    const h = row.holding;
                    const isProfit = row.pnlUsd >= 0;
                    const hasAlarmLevels = Boolean(
                      h.targetPrice || h.stopLossPrice,
                    );
                    return (
                      <div
                        key={h.id}
                        className={`p-3.5 space-y-2.5 ${
                          row.isStoppedOut
                            ? 'bg-rose-500/[0.04] dark:bg-rose-500/[0.06]'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectSymbolAndChart(h.symbol)}
                            className="flex items-center gap-2.5 min-w-0 text-start cursor-pointer"
                          >
                            <CoinBadge baseAsset={h.baseAsset} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-display text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                                  {h.baseAsset}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500 dark:text-[#8E8E93]">
                                  <Clock className="w-2.5 h-2.5" />
                                  {row.holdingDurationLabel}
                                </span>
                              </div>
                              <div className="font-display tabular-nums text-[11px] text-zinc-500 dark:text-[#8E8E93]">
                                {formatQty(h.quantity)} ·{' '}
                                {row.weightPct.toFixed(1)}%
                              </div>
                            </div>
                          </button>

                          <div className="text-end" dir="ltr">
                            <div className="font-display tabular-nums text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                              {formatUsd(row.currentValue)}
                            </div>
                            <div
                              className={`font-display tabular-nums text-[11px] font-semibold ${
                                isProfit
                                  ? 'text-emerald-600 dark:text-[#26A69A]'
                                  : 'text-rose-600 dark:text-[#F23645]'
                              }`}
                            >
                              {isProfit ? '+' : ''}
                              {formatUsd(row.pnlUsd)} ({isProfit ? '+' : ''}
                              {row.pnlPct.toFixed(2)}%)
                            </div>
                          </div>
                        </div>

                        {/* Buy Price, Average & Target/Stop Distance */}
                        <div
                          dir="ltr"
                          className="rounded-xl bg-zinc-50 dark:bg-[#181920] border border-zinc-200/70 dark:border-white/[0.05] px-2.5 py-2 space-y-1 text-[11px] font-display tabular-nums text-zinc-600 dark:text-[#A1A1AA]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {isFa ? 'قیمت اسپات:' : 'Spot:'} $
                              {formatPrice(row.livePrice)}
                            </span>
                            <span className="font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                              {isFa ? 'میانگین خرید:' : 'Avg Buy:'} $
                              {formatPrice(h.avgBuyPrice)} ({row.buyLots.length}{' '}
                              {isFa ? 'پله' : 'lots'})
                            </span>
                          </div>
                          {(h.targetPrice || h.stopLossPrice) && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/60 dark:border-white/[0.05] text-[10.5px]">
                              {h.targetPrice && row.toTargetPct !== null ? (
                                <span
                                  className={
                                    row.isTargetReached
                                      ? 'text-emerald-600 dark:text-[#26A69A] font-semibold'
                                      : ''
                                  }
                                >
                                  {row.isTargetReached
                                    ? isFa
                                      ? `تارگت $${formatPrice(h.targetPrice)} (رسید)`
                                      : `TP $${formatPrice(h.targetPrice)} (Hit)`
                                    : `${isFa ? 'تا تارگت' : 'To TP'} ($${formatPrice(h.targetPrice)}): +${row.toTargetPct.toFixed(1)}%`}
                                </span>
                              ) : (
                                <span />
                              )}
                              {h.stopLossPrice && row.toStopPct !== null ? (
                                <span>
                                  {isFa ? 'تا استاپ' : 'To SL'} ($
                                  {formatPrice(h.stopLossPrice)}):{' '}
                                  {row.toStopPct.toFixed(1)}%
                                </span>
                              ) : null}
                            </div>
                          )}
                        </div>

                        {/* Mobile Action Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openSpotAlarmModal(h)}
                              className={`inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                                hasAlarmLevels
                                  ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                                  : 'bg-zinc-100 dark:bg-[#1A1B22] text-zinc-700 dark:text-[#D4D4D8]'
                              }`}
                            >
                              <Bell className="w-3 h-3" />
                              <span>{isFa ? 'آلارم' : 'Alarm'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openDcaModal(h)}
                              className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-[#1A1B22] text-zinc-700 dark:text-[#D4D4D8] cursor-pointer"
                            >
                              <Calculator className="w-3 h-3" />
                              <span>
                                {isFa
                                  ? `پله خرید / میانگین (${row.buyLots.length})`
                                  : `Avg (${row.buyLots.length})`}
                              </span>
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShareCopied(false);
                                setShareEditingSl(false);
                                setShareTarget({
                                  kind: 'coin',
                                  holdingId: h.id,
                                });
                              }}
                              aria-label={isFa ? 'شیر PnL' : 'Share PnL'}
                              className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg bg-zinc-100 dark:bg-[#1A1B22] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditHolding(h)}
                              aria-label={isFa ? 'ویرایش' : 'Edit'}
                              className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg bg-zinc-100 dark:bg-[#1A1B22] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteHolding(h.id)}
                              aria-label={isFa ? 'حذف' : 'Delete'}
                              className="w-7.5 h-7.5 inline-flex items-center justify-center rounded-lg bg-zinc-100 dark:bg-[#1A1B22] text-zinc-500 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* Modal 1: Create / Rename Portfolio */}
      {portfolioModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPortfolioModal(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSavePortfolioMeta}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] p-4 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                {portfolioModal.mode === 'create'
                  ? isFa
                    ? 'ساخت سبد ارز جدید'
                    : 'Create New Portfolio'
                  : isFa
                    ? 'تغییر نام سبد ارز'
                    : 'Rename Portfolio'}
              </h3>
              <button
                type="button"
                onClick={() => setPortfolioModal(null)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                {isFa ? 'نام سبد' : 'Portfolio Name'}
              </label>
              <input
                type="text"
                maxLength={60}
                autoFocus
                value={portfolioNameInput}
                onChange={(e) => setPortfolioNameInput(e.target.value)}
                placeholder={
                  isFa ? 'مثلاً هولد بلندمدت' : 'e.g. Long-Term Hold'
                }
                className="w-full h-9.5 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {portfolioModalError && (
              <div className="text-xs px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
                {portfolioModalError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={portfolioSaving}
                className="flex-1 h-9 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {portfolioSaving
                  ? isFa
                    ? 'در حال ذخیره...'
                    : 'Saving...'
                  : isFa
                    ? 'ذخیره'
                    : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setPortfolioModal(null)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Multi-Coin Batch Add Coin */}
      {addCoinOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setAddCoinOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={handleAddHoldingSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5]">
                  {isFa ? 'افزودن ارز به سبد' : 'Add Coins to Portfolio'}
                </h3>
                <span className="px-2 py-0.5 rounded-lg bg-zinc-200/80 dark:bg-white/[0.08] text-[11px] font-semibold font-display tabular-nums text-zinc-700 dark:text-[#D4D4D8]">
                  {addQueue.length} {isFa ? 'ارز' : 'selected'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAddCoinOpen(false)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {/* Multi-Select Search & Quick Chips */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={coinSearchQuery}
                    onChange={(e) => setCoinSearchQuery(e.target.value)}
                    placeholder={
                      isFa
                        ? 'جستجو و انتخاب چند ارز همزمان (مثلاً BTC, ETH, SUI)...'
                        : 'Search & select multiple coins (e.g. BTC, ETH, SUI)...'
                    }
                    className="w-full h-9 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {(coinSearchQuery.trim()
                    ? coinSearchResults
                    : QUICK_COIN_CHIPS
                  ).map((item) => {
                    const selected = addQueue.some(
                      (q) => q.asset.symbol === item.symbol,
                    );
                    return (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => handleToggleCoinInQueue(item)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white border-zinc-800 dark:border-[#3E4251]'
                            : 'bg-slate-50 dark:bg-[#0D0E14] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:border-zinc-400'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                        <CoinBadge baseAsset={item.baseAsset} size="xs" />
                        <span className="font-display font-semibold">
                          {item.baseAsset}
                        </span>
                      </button>
                    );
                  })}
                  {searchingCoins && (
                    <span className="text-[11px] text-slate-400 px-1 py-1">
                      {isFa ? 'در حال جستجو...' : 'Searching...'}
                    </span>
                  )}
                </div>
              </div>

              {/* 3-Mode Sizing Selector: $ / Qty / % */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0D0E14] border border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setBatchSizingMode('usd')}
                  className={`py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    batchSizingMode === 'usd'
                      ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                      : 'text-slate-600 dark:text-[#8E8E93]'
                  }`}
                >
                  {isFa ? 'مبلغ ($)' : 'Amount ($)'}
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSizingMode('qty')}
                  className={`py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    batchSizingMode === 'qty'
                      ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                      : 'text-slate-600 dark:text-[#8E8E93]'
                  }`}
                >
                  {isFa ? 'تعداد کوین' : 'Quantity'}
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSizingMode('pct')}
                  className={`py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    batchSizingMode === 'pct'
                      ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                      : 'text-slate-600 dark:text-[#8E8E93]'
                  }`}
                >
                  {isFa ? 'درصدی (% بودجه)' : '% of Budget'}
                </button>
              </div>

              {/* Total Budget Bar when in % mode */}
              {batchSizingMode === 'pct' && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0D0E14] border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-[#9CA3AF]">
                      {isFa
                        ? 'کل بودجه خرید (USDT / $)'
                        : 'Total Capital Budget (USDT)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleEqualizeQueueWeights}
                        className="text-[11px] font-medium text-zinc-700 dark:text-[#D4D4D8] hover:underline cursor-pointer"
                      >
                        {isFa ? 'تقسیم مساوی' : 'Equal Split'}
                      </button>
                      <span
                        dir="ltr"
                        className={`font-display tabular-nums text-[11px] font-semibold ${
                          Math.abs(batchTotalWeightPct - 100) <= 0.5
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {batchTotalWeightPct.toFixed(1)}% / 100%
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5" dir="ltr">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      value={batchTotalBudget}
                      onChange={(e) => setBatchTotalBudget(e.target.value)}
                      placeholder="1000"
                      className="flex-1 h-8.5 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs font-semibold text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                    />
                    {['500', '1000', '5000'].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setBatchTotalBudget(amt)}
                        className="h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141418] font-display tabular-nums text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:border-zinc-500 cursor-pointer"
                      >
                        ${amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Apply TP/SL/No-SL Strip for All Selected Coins */}
              {addQueue.length > 0 && (
                <div className="rounded-xl bg-slate-50/80 dark:bg-[#0D0E14] border border-slate-200/80 dark:border-white/[0.07] p-2.5 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93] me-auto">
                    {isFa ? 'اعمال سریع به همه:' : 'Quick apply all:'}
                  </span>
                  <div className="flex items-center gap-1" dir="ltr">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={batchQuickTpPct}
                      onChange={(e) => setBatchQuickTpPct(e.target.value)}
                      placeholder="TP +%"
                      className="w-16 h-7 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-[11px] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBatchTp}
                      className="h-7 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold cursor-pointer"
                    >
                      {isFa ? 'اعمال TP' : 'Set TP'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1" dir="ltr">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="99"
                      value={batchQuickSlPct}
                      onChange={(e) => setBatchQuickSlPct(e.target.value)}
                      placeholder="SL -%"
                      className="w-16 h-7 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-[11px] text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBatchSl}
                      className="h-7 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[10.5px] font-semibold cursor-pointer"
                    >
                      {isFa ? 'اعمال SL' : 'Set SL'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisableAllSl}
                    className="h-7 px-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141418] hover:border-rose-500/50 text-[10.5px] font-medium text-slate-600 dark:text-zinc-300 cursor-pointer"
                  >
                    {isFa ? 'بدون استاپ برای همه' : 'No SL all'}
                  </button>
                </div>
              )}

              {/* Queued Coins List */}
              {addQueue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1] p-6 text-center text-xs text-slate-500 dark:text-[#8E8E93]">
                  {isFa
                    ? 'از لیست بالا یک یا چند ارز را انتخاب کنید.'
                    : 'Select one or more coins from above to configure your batch.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {addQueue.map((item) => {
                    const m = resolveQueueItemMetrics(
                      item,
                      batchSizingMode,
                      Number(batchTotalBudget) || 0,
                    );
                    return (
                      <div
                        key={item.asset.symbol}
                        className="rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-slate-50/60 dark:bg-[#0D0E14] p-3 space-y-2.5"
                      >
                        {/* Coin Card Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CoinBadge baseAsset={item.asset.baseAsset} size="xs" />
                            <span className="font-display text-xs font-bold text-slate-950 dark:text-white">
                              {item.asset.baseAsset}/USDT
                            </span>
                            <span
                              dir="ltr"
                              className="font-display tabular-nums text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                            >
                              {item.livePrice
                                ? `$${formatPrice(item.livePrice)}`
                                : '—'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleCoinInQueue(item.asset)}
                            aria-label={isFa ? 'حذف از صف' : 'Remove'}
                            className="w-6.5 h-6.5 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Size + Entry Price */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" dir="ltr">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10.5px] font-medium text-slate-500 dark:text-[#8E8E93]">
                                {batchSizingMode === 'usd'
                                  ? isFa
                                    ? 'مبلغ ($)'
                                    : 'Amount ($)'
                                  : batchSizingMode === 'qty'
                                    ? isFa
                                      ? `تعداد (${item.asset.baseAsset})`
                                      : `Quantity (${item.asset.baseAsset})`
                                    : isFa
                                      ? 'درصد از بودجه (%)'
                                      : 'Allocation (%)'}
                              </label>
                              {batchSizingMode === 'pct' && m.usd > 0 && (
                                <span className="font-display tabular-nums text-[10px] text-zinc-600 dark:text-[#A1A1AA]">
                                  ≈ {formatUsd(m.usd)}
                                </span>
                              )}
                            </div>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={
                                batchSizingMode === 'usd'
                                  ? item.usdAmountInput
                                  : batchSizingMode === 'qty'
                                    ? item.qtyInput
                                    : item.weightPctInput
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (batchSizingMode === 'usd') {
                                  handleUpdateQueueItem(item.asset.symbol, {
                                    usdAmountInput: val,
                                  });
                                } else if (batchSizingMode === 'qty') {
                                  handleUpdateQueueItem(item.asset.symbol, {
                                    qtyInput: val,
                                  });
                                } else {
                                  handleUpdateQueueItem(item.asset.symbol, {
                                    weightPctInput: val,
                                  });
                                }
                              }}
                              placeholder={
                                batchSizingMode === 'usd'
                                  ? '500'
                                  : batchSizingMode === 'qty'
                                    ? '1.5'
                                    : '25'
                              }
                              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10.5px] font-medium text-slate-500 dark:text-[#8E8E93]">
                                {isFa ? 'نقطه ورود ($)' : 'Entry Price ($)'}
                              </label>
                              {item.livePrice &&
                                item.entryPriceInput !== String(item.livePrice) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateQueueItem(item.asset.symbol, {
                                        entryPriceInput: String(item.livePrice),
                                      })
                                    }
                                    className="text-[10px] text-zinc-600 dark:text-[#D4D4D8] hover:underline cursor-pointer"
                                  >
                                    {isFa ? 'قیمت فعلی' : 'Live'}
                                  </button>
                                )}
                            </div>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={item.entryPriceInput}
                              onChange={(e) =>
                                handleUpdateQueueItem(item.asset.symbol, {
                                  entryPriceInput: e.target.value,
                                })
                              }
                              placeholder={
                                item.livePrice ? String(item.livePrice) : '0.00'
                              }
                              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                            />
                          </div>
                        </div>

                        {/* Exit / Take Profit + Stop Loss ($ / % / None) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" dir="ltr">
                          {/* Take Profit / Exit */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[10.5px] font-medium text-slate-500 dark:text-[#8E8E93]">
                                {isFa ? 'نقطه خروج / تارگت (TP)' : 'Exit / TP'}
                              </label>
                              <div className="inline-flex rounded-md bg-slate-200/80 dark:bg-white/[0.06] p-0.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      tpMode: 'price',
                                      tpInput: '',
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                                    item.tpMode === 'price'
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  $
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      tpMode: 'pct',
                                      tpInput: '',
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                                    item.tpMode === 'pct'
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  +%
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={item.tpInput}
                                onChange={(e) =>
                                  handleUpdateQueueItem(item.asset.symbol, {
                                    tpInput: e.target.value,
                                  })
                                }
                                placeholder={
                                  item.tpMode === 'pct' ? 'e.g. 20 (%)' : '0.00'
                                }
                                className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-emerald-500"
                              />
                              {item.tpMode === 'pct' && m.resolvedTp && (
                                <span className="text-[10px] font-display tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                                  =${formatPrice(m.resolvedTp)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Stop Loss ($ / -% / None) */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[10.5px] font-medium text-slate-500 dark:text-[#8E8E93]">
                                {isFa ? 'استاپ لاس (SL)' : 'Stop Loss (SL)'}
                              </label>
                              <div className="inline-flex rounded-md bg-slate-200/80 dark:bg-white/[0.06] p-0.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      slMode: 'price',
                                      slInput: '',
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                                    item.slMode === 'price'
                                      ? 'bg-amber-500 text-black'
                                      : 'text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  $
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      slMode: 'pct',
                                      slInput: '',
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                                    item.slMode === 'pct'
                                      ? 'bg-amber-500 text-black'
                                      : 'text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  -%
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      slMode: 'none',
                                      slInput: '',
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                                    item.slMode === 'none'
                                      ? 'bg-rose-600 text-white'
                                      : 'text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  {isFa ? 'بدون SL' : 'None'}
                                </button>
                              </div>
                            </div>
                            {item.slMode === 'none' ? (
                              <div className="h-8 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] bg-slate-100/70 dark:bg-white/[0.03] flex items-center text-[11px] text-slate-500 dark:text-[#8E8E93]">
                                {isFa ? 'بدون استاپ لاس' : 'No Stop Loss'}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max={item.slMode === 'pct' ? '99' : undefined}
                                  value={item.slInput}
                                  onChange={(e) =>
                                    handleUpdateQueueItem(item.asset.symbol, {
                                      slInput: e.target.value,
                                    })
                                  }
                                  placeholder={
                                    item.slMode === 'pct' ? 'e.g. 8 (%)' : '0.00'
                                  }
                                  className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-amber-500"
                                />
                                {item.slMode === 'pct' && m.resolvedSl && (
                                  <span className="text-[10px] font-display tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                                    =${formatPrice(m.resolvedSl)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Note + Computed Live Summary */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <input
                            type="text"
                            maxLength={120}
                            value={item.noteInput}
                            onChange={(e) =>
                              handleUpdateQueueItem(item.asset.symbol, {
                                noteInput: e.target.value,
                              })
                            }
                            placeholder={
                              isFa ? 'یادداشت (اختیاری)...' : 'Note (optional)...'
                            }
                            className="flex-1 min-w-[140px] h-7.5 px-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#141418] text-[11px] text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                          />
                          {m.qty > 0 && m.entryPrice > 0 && (
                            <div
                              dir="ltr"
                              className="text-[10.5px] font-display tabular-nums text-zinc-700 dark:text-[#D4D4D8] bg-zinc-200/70 dark:bg-white/[0.08] px-2 py-1 rounded-lg"
                            >
                              {formatQty(m.qty)} {item.asset.baseAsset} ·{' '}
                              {formatUsd(m.usd)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                role="checkbox"
                aria-checked={mergeExisting}
                onClick={() => setMergeExisting((prev) => !prev)}
                className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#9CA3AF] cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${
                    mergeExisting
                      ? 'bg-zinc-800 dark:bg-[#2B2E39] border-zinc-800 dark:border-[#3E4251] text-white'
                      : 'border-slate-300 dark:border-zinc-600'
                  }`}
                >
                  {mergeExisting && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span>
                  {isFa
                    ? 'اگر ارزی از قبل در سبد هست، به عنوان پله خرید جدید اضافه و میانگین‌گیری شود'
                    : 'Add as a new buy lot & recalculate weighted average if coin exists'}
                </span>
              </button>

              {holdingError && (
                <div className="text-xs px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
                  {holdingError}
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="flex items-center gap-2 p-4 pt-3 border-t border-slate-200/80 dark:border-white/[0.08] shrink-0">
              <button
                type="submit"
                disabled={submittingHolding || addQueue.length === 0}
                className="flex-1 h-9.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {submittingHolding
                  ? isFa
                    ? 'در حال افزودن...'
                    : 'Adding...'
                  : isFa
                    ? addQueue.length > 1
                      ? `افزودن ${addQueue.length} ارز به سبد`
                      : 'افزودن به سبد'
                    : addQueue.length > 1
                      ? `Add ${addQueue.length} Coins to Portfolio`
                      : 'Add to Portfolio'}
              </button>
              <button
                type="button"
                onClick={() => setAddCoinOpen(false)}
                className="h-9.5 px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Edit Existing Holding */}
      {editingHolding && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingHolding(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEditHolding}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] p-4 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CoinBadge baseAsset={editingHolding.baseAsset} size="xs" />
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                  {isFa
                    ? `ویرایش ${editingHolding.baseAsset}`
                    : `Edit ${editingHolding.baseAsset}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingHolding(null)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5" dir="ltr">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'تعداد ارز' : 'Quantity'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'میانگین خرید ($)' : 'Avg Buy Price ($)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editBuyPrice}
                  onChange={(e) => setEditBuyPrice(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5" dir="ltr">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'تارگت فروش (TP $)' : 'Target Price ($)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editTargetPrice}
                  onChange={(e) => setEditTargetPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'استاپ لاس (SL $)' : 'Stop Loss ($)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editStopLoss}
                  onChange={(e) => setEditStopLoss(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'تاریخ شروع نگهداری' : 'Purchase Date'}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  value={editAddedDate}
                  onChange={(e) => setEditAddedDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'یادداشت' : 'Note'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            {editingHolding.status === 'stopped_out' && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400">
                  <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isFa
                      ? `استاپ خورده روی قیمت $${formatPrice(editingHolding.stoppedOutPrice ?? editingHolding.stopLossPrice ?? 0)}`
                      : `Stopped out at $${formatPrice(editingHolding.stoppedOutPrice ?? editingHolding.stopLossPrice ?? 0)}`}
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-zinc-200 select-none">
                  <input
                    type="checkbox"
                    checked={editReactivate}
                    onChange={(e) => setEditReactivate(e.target.checked)}
                    className="rounded border-rose-400 text-amber-500 focus:ring-amber-500"
                  />
                  <span>
                    {isFa
                      ? 'فعال‌سازی مجدد پوزیشن (بازگشت به رصد زنده قیمت)'
                      : 'Reactivate position (resume live price tracking)'}
                  </span>
                </label>
              </div>
            )}

            {editError && (
              <div className="text-xs px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
                {editError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 h-9 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {savingEdit
                  ? isFa
                    ? 'در حال ذخیره...'
                    : 'Saving...'
                  : isFa
                    ? 'ذخیره تغییرات'
                    : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={() => setEditingHolding(null)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 4: Smart / Guided Portfolio Basket Builder ("سبد برام بچینی") */}
      {builderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setBuilderOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={handleBuildPortfolioSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-700 dark:text-[#D4D4D8] flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5]">
                    {isFa
                      ? 'چیدمان هوشمند سبد ارز دیجیتال'
                      : 'Smart Crypto Basket Builder'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                    {isFa
                      ? 'استراتژی و بودجه را انتخاب کنید یا درصد هر ارز را به دلخواه تغییر دهید'
                      : 'Choose a strategy & USDT budget, or customize exact weights per coin'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="w-7.5 h-7.5 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Strategy Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  {
                    id: 'conservative',
                    label: isFa ? 'محافظه‌کار' : 'Conservative',
                  },
                  { id: 'balanced', label: isFa ? 'متعادل' : 'Balanced' },
                  { id: 'growth', label: isFa ? 'پربازده (آلت)' : 'High Growth' },
                  { id: 'custom', label: isFa ? 'چیدمان دلخواه' : 'Custom' },
                ] as const
              ).map((item) => {
                const active = builderStrategy === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSwitchStrategyPreset(item.id)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-800 dark:bg-[#2B2E39] border-zinc-800 dark:border-[#3E4251] text-white'
                        : 'bg-slate-50 dark:bg-[#0D0E14] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {builderStrategy !== 'custom' && (
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                {isFa
                  ? PORTFOLIO_PRESETS[builderStrategy].descFa
                  : PORTFOLIO_PRESETS[builderStrategy].descEn}
              </p>
            )}

            {/* Name + Budget Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'نام سبد' : 'Portfolio Name'}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={builderName}
                  onChange={(e) => setBuilderName(e.target.value)}
                  className="w-full h-9.5 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa ? 'بودجه کل (تتر / دلار)' : 'Total Capital (USDT)'}
                </label>
                <div className="flex items-center gap-1.5" dir="ltr">
                  <input
                    type="number"
                    step="any"
                    min="1"
                    value={builderBudget}
                    onChange={(e) => setBuilderBudget(e.target.value)}
                    className="flex-1 h-9.5 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs font-semibold text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                  />
                  {['500', '1000', '5000'].map((presetAmt) => (
                    <button
                      key={presetAmt}
                      type="button"
                      onClick={() => setBuilderBudget(presetAmt)}
                      className="h-9.5 px-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0D0E14] font-display tabular-nums text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:border-zinc-500 cursor-pointer"
                    >
                      ${presetAmt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Add extra coin to Basket Builder */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {isFa
                    ? 'ارزها و درصد تخصیص'
                    : 'Coins & Target Allocation'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEqualizeWeights}
                    className="text-[11px] font-medium text-zinc-700 dark:text-[#D4D4D8] hover:underline cursor-pointer"
                  >
                    {isFa ? 'تقسیم مساوی' : 'Equal Split'}
                  </button>
                  <span
                    dir="ltr"
                    className={`font-display tabular-nums text-[11px] font-semibold ${
                      Math.abs(totalBuilderWeight - 100) <= 0.5
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {totalBuilderWeight.toFixed(1)}% / 100%
                  </span>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={builderSearch}
                  onChange={(e) => setBuilderSearch(e.target.value)}
                  placeholder={
                    isFa
                      ? 'افزودن ارز جدید به این چیدمان...'
                      : 'Add another coin to this basket...'
                  }
                  className="w-full h-8.5 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D0E14] text-xs text-slate-950 dark:text-white focus:outline-none focus:border-zinc-500"
                />
              </div>

              {builderSearchResults.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {builderSearchResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => handleAddCoinToBuilder(item)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0D0E14] hover:border-zinc-500 text-xs font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-zinc-500" />
                      <CoinBadge baseAsset={item.baseAsset} size="xs" />
                      <span className="font-display font-semibold">
                        {item.baseAsset}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Allocations Editable Preview Table */}
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] divide-y divide-slate-200/70 dark:divide-white/[0.06] overflow-hidden">
              {builderAllocations.map((item) => {
                const budget = Number(builderBudget) || 0;
                const weightRatio =
                  totalBuilderWeight > 0
                    ? item.weightPct / totalBuilderWeight
                    : 0;
                const usdAlloc = budget * weightRatio;
                const livePrice =
                  builderQuotes[item.symbol] ??
                  tickerMap.get(item.symbol)?.price ??
                  0;
                const estQty = livePrice > 0 ? usdAlloc / livePrice : 0;

                return (
                  <div
                    key={item.symbol}
                    className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/50 dark:bg-[#0D0E14]"
                  >
                    <div className="flex items-center gap-2 min-w-[110px]">
                      <CoinBadge baseAsset={item.baseAsset} size="xs" />
                      <div>
                        <div className="font-display text-xs font-bold text-slate-900 dark:text-white">
                          {item.baseAsset}
                        </div>
                        <div
                          dir="ltr"
                          className="font-display tabular-nums text-[10.5px] text-slate-500 dark:text-[#8E8E93]"
                        >
                          {livePrice > 0
                            ? `$${formatPrice(livePrice)}`
                            : quotingBuilder
                              ? '...'
                              : '—'}
                        </div>
                      </div>
                    </div>

                    <div
                      dir="ltr"
                      className="flex items-center gap-2 font-display tabular-nums text-xs"
                    >
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="100"
                          value={item.weightPct}
                          onChange={(e) =>
                            handleBuilderWeightChange(item.symbol, e.target.value)
                          }
                          className="w-14 h-7.5 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] text-center font-display tabular-nums text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-zinc-500"
                        />
                        <span className="text-[11px] text-slate-500">%</span>
                      </div>

                      <div className="text-end min-w-[100px]">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {formatUsd(usdAlloc)}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-[#8E8E93]">
                          {estQty > 0
                            ? `${formatQty(estQty)} ${item.baseAsset}`
                            : '—'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveCoinFromBuilder(item.symbol)}
                        aria-label={isFa ? 'حذف' : 'Remove'}
                        className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {builderError && (
              <div className="text-xs px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
                {builderError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={buildingPortfolio}
                className="flex-1 h-9.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {buildingPortfolio
                  ? isFa
                    ? 'در حال چیدمان سبد...'
                    : 'Building Portfolio...'
                  : isFa
                    ? 'ساخت و ذخیره این سبد'
                    : 'Create & Save Portfolio'}
              </button>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="h-9.5 px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 5: Share PnL Card */}
      {shareSnapshot && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShareTarget(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.1] p-4 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-zinc-600 dark:text-[#D4D4D8]" />
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                  {isFa ? 'کارت سود و زیان (Share PnL)' : 'Share PnL Card'}
                </h3>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShareHideAmounts((prev) => !prev)}
                  title={
                    shareHideAmounts
                      ? isFa
                        ? 'نمایش مبالغ دلاری'
                        : 'Show $ amounts'
                      : isFa
                        ? 'مخفی کردن مبالغ دلاری'
                        : 'Hide $ amounts'
                  }
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-slate-600 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white bg-slate-100 dark:bg-white/[0.06] cursor-pointer"
                >
                  {shareHideAmounts ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {shareHideAmounts
                      ? isFa
                        ? 'فقط درصد'
                        : '% Only'
                      : isFa
                        ? 'با مبلغ'
                        : 'Show $'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareTarget(null)}
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Visual Share Card Preview */}
            <div className="relative overflow-hidden rounded-2xl bg-[#0B0C11] border border-white/[0.1] p-5 text-white space-y-4">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -top-14 -end-14 w-48 h-48 rounded-full blur-3xl opacity-30 ${
                  shareSnapshot.isProfit ? 'bg-[#26A69A]' : 'bg-[#F23645]'
                }`}
              />

              {/* Card Header */}
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {shareSnapshot.kind === 'coin' ? (
                    <CoinBadge baseAsset={shareSnapshot.baseAsset} size="sm" />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.14] text-zinc-200 flex items-center justify-center shrink-0">
                      <Wallet className="w-4.5 h-4.5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold text-white truncate">
                      {shareSnapshot.title}
                    </div>
                    <div className="text-[11px] text-[#8E8E93] truncate">
                      {shareSnapshot.portfolioName} · {shareSnapshot.subtitle}
                    </div>
                  </div>
                </div>

                <span
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    shareSnapshot.isStoppedOut
                      ? 'bg-[#F23645]/20 border-[#F23645]/50 text-[#F23645]'
                      : shareSnapshot.isProfit
                        ? 'bg-[#26A69A]/15 border-[#26A69A]/40 text-[#26A69A]'
                        : 'bg-[#F23645]/15 border-[#F23645]/40 text-[#F23645]'
                  }`}
                >
                  {shareSnapshot.isStoppedOut && (
                    <OctagonAlert className="w-3 h-3" />
                  )}
                  {shareSnapshot.isStoppedOut
                    ? isFa
                      ? 'استاپ خورده'
                      : 'STOPPED OUT'
                    : shareSnapshot.isProfit
                      ? isFa
                        ? 'در سود'
                        : 'IN PROFIT'
                      : isFa
                        ? 'در ضرر'
                        : 'IN LOSS'}
                </span>
              </div>

              {/* Hero PnL Metric */}
              <div className="relative space-y-0.5" dir="ltr">
                <div
                  className={`font-display tabular-nums text-4xl font-extrabold tracking-tight ${
                    shareSnapshot.isProfit && !shareSnapshot.isStoppedOut
                      ? 'text-[#26A69A]'
                      : 'text-[#F23645]'
                  }`}
                >
                  {shareSnapshot.pnlPct >= 0 ? '+' : ''}
                  {shareSnapshot.pnlPct.toFixed(2)}%
                </div>
                {!shareHideAmounts && (
                  <div className="font-display tabular-nums text-sm font-semibold text-zinc-200">
                    {shareSnapshot.pnlUsd >= 0 ? '+' : ''}
                    {formatUsd(shareSnapshot.pnlUsd)}
                  </div>
                )}
              </div>

              {/* Distance From Entry Callout */}
              <div
                className={`relative rounded-xl px-3.5 py-2.5 border text-xs ${
                  shareSnapshot.isBelowEntry || shareSnapshot.isStoppedOut
                    ? 'bg-[#F23645]/10 border-[#F23645]/30 text-rose-200'
                    : shareSnapshot.isAboveEntry
                      ? 'bg-[#26A69A]/10 border-[#26A69A]/30 text-emerald-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                }`}
              >
                {shareSnapshot.kind === 'coin' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {shareSnapshot.isStoppedOut
                        ? isFa
                          ? 'توقف در حد ضرر (استاپ لاس فعال شد):'
                          : 'Stopped out at Stop Loss:'
                        : shareSnapshot.isBelowEntry
                          ? isFa
                            ? 'فاصله پایین‌تر از نقطه ورود:'
                            : 'Below your entry point:'
                          : shareSnapshot.isAboveEntry
                            ? isFa
                              ? 'رشد بالاتر از نقطه ورود:'
                              : 'Above your entry point:'
                            : isFa
                              ? 'وضعیت نسبت به ورود:'
                              : 'Distance from entry:'}
                    </span>
                    <span
                      dir="ltr"
                      className={`font-display tabular-nums font-bold ${
                        shareSnapshot.isBelowEntry || shareSnapshot.isStoppedOut
                          ? 'text-[#F23645]'
                          : shareSnapshot.isAboveEntry
                            ? 'text-[#26A69A]'
                            : 'text-white'
                      }`}
                    >
                      {shareSnapshot.isBelowEntry
                        ? '↓ '
                        : shareSnapshot.isAboveEntry
                          ? '↑ '
                          : ''}
                      {shareSnapshot.priceDiffPct >= 0 ? '+' : ''}
                      {shareSnapshot.priceDiffPct.toFixed(2)}% (
                      {shareSnapshot.priceDiffUsd >= 0 ? '+' : '-'}$
                      {formatPrice(Math.abs(shareSnapshot.priceDiffUsd))})
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {shareSnapshot.isBelowEntry
                        ? isFa
                          ? 'افت کل سبد نسبت به سرمایه ورود:'
                          : 'Below initial capital:'
                        : isFa
                          ? 'بازدهی کل سبد نسبت به سرمایه ورود:'
                          : 'Return on initial capital:'}
                    </span>
                    <span
                      dir="ltr"
                      className={`font-display tabular-nums font-bold ${
                        shareSnapshot.isBelowEntry
                          ? 'text-[#F23645]'
                          : 'text-[#26A69A]'
                      }`}
                    >
                      {shareSnapshot.pnlPct >= 0 ? '+' : ''}
                      {shareSnapshot.pnlPct.toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Entry vs Current Price, Stop Loss & Capital Breakdown */}
              <div className="relative grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.08] text-xs">
                {shareSnapshot.kind === 'coin' ? (
                  <>
                    <div>
                      <div className="text-[11px] text-[#8E8E93]">
                        {isFa ? 'نقطه ورود شما' : 'Your Entry Price'}
                      </div>
                      <div
                        dir="ltr"
                        className="font-display tabular-nums text-sm font-bold text-white mt-0.5"
                      >
                        ${formatPrice(shareSnapshot.entryPrice)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8E8E93]">
                        {shareSnapshot.isStoppedOut
                          ? isFa
                            ? 'قیمت توقف (استاپ)'
                            : 'Exit Price (Stopped)'
                          : isFa
                            ? 'قیمت فعلی بازار'
                            : 'Current Price'}
                      </div>
                      <div
                        dir="ltr"
                        className={`font-display tabular-nums text-sm font-bold mt-0.5 ${
                          shareSnapshot.isStoppedOut
                            ? 'text-[#F23645]'
                            : 'text-white'
                        }`}
                      >
                        ${formatPrice(shareSnapshot.currentPrice)}
                      </div>
                    </div>

                    {/* Stop Loss Row (with inline quick-add/edit) */}
                    <div className="col-span-2 rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2">
                      {shareEditingSl ? (
                        <form
                          onSubmit={handleSaveQuickShareStopLoss}
                          className="flex items-center gap-2"
                          dir="ltr"
                        >
                          <span className="text-[11px] font-medium text-amber-400 shrink-0">
                            SL $
                          </span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            autoFocus
                            value={shareSlInput}
                            onChange={(e) => setShareSlInput(e.target.value)}
                            placeholder={formatPrice(shareSnapshot.entryPrice * 0.92)}
                            className="flex-1 h-7 px-2.5 rounded-lg border border-white/[0.14] bg-[#0B0C11] font-display tabular-nums text-xs text-white focus:outline-none focus:border-amber-500"
                          />
                          <button
                            type="submit"
                            disabled={savingShareSl}
                            className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isFa ? 'ثبت' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShareEditingSl(false)}
                            className="h-7 px-2 rounded-lg text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] text-[#8E8E93] flex items-center gap-1.5">
                              <span>
                                {isFa ? 'استاپ لاس (حد ضرر)' : 'Stop Loss (SL)'}
                              </span>
                              {shareSnapshot.isStoppedOut && (
                                <span className="text-[10px] font-bold text-[#F23645]">
                                  · {isFa ? 'فعال شد (متوقف)' : 'Triggered'}
                                </span>
                              )}
                            </div>
                            <div
                              dir="ltr"
                              className="font-display tabular-nums text-sm font-bold mt-0.5 flex flex-wrap items-center gap-1.5"
                            >
                              {shareSnapshot.stopLossPrice ? (
                                <>
                                  <span
                                    className={
                                      shareSnapshot.isStoppedOut
                                        ? 'text-[#F23645]'
                                        : 'text-amber-400'
                                    }
                                  >
                                    ${formatPrice(shareSnapshot.stopLossPrice)}
                                  </span>
                                  {shareSnapshot.slFromEntryPct !== null && (
                                    <span className="text-[11px] font-medium text-zinc-400">
                                      ({shareSnapshot.slFromEntryPct >= 0 ? '+' : ''}
                                      {shareSnapshot.slFromEntryPct.toFixed(2)}%{' '}
                                      {isFa ? 'از ورود' : 'from entry'})
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-xs font-medium text-zinc-500">
                                  {isFa ? 'تعیین نشده' : 'Not set'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {shareSnapshot.isStoppedOut && shareSnapshot.holding && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleReactivateHolding(
                                    shareSnapshot.holding!,
                                    shareSnapshot.marketPrice,
                                  )
                                }
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-medium text-amber-300 cursor-pointer shrink-0"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>
                                  {isFa ? 'فعال‌سازی مجدد' : 'Reactivate'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setShareSlInput(
                                  shareSnapshot.stopLossPrice
                                    ? String(shareSnapshot.stopLossPrice)
                                    : '',
                                );
                                setShareEditingSl(true);
                              }}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-amber-400 cursor-pointer shrink-0"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>
                                {shareSnapshot.stopLossPrice
                                  ? isFa
                                    ? 'ویرایش SL'
                                    : 'Edit SL'
                                  : isFa
                                    ? 'افزودن SL'
                                    : 'Add SL'}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {!shareHideAmounts && (
                      <>
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">
                            {isFa ? 'ارزش ورود / تعداد' : 'Cost Basis / Qty'}
                          </div>
                          <div
                            dir="ltr"
                            className="font-display tabular-nums text-xs font-semibold text-zinc-300 mt-0.5"
                          >
                            {formatUsd(shareSnapshot.costBasis)} ·{' '}
                            {formatQty(shareSnapshot.quantity)}{' '}
                            {shareSnapshot.baseAsset}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">
                            {shareSnapshot.isStoppedOut
                              ? isFa
                                ? 'ارزش خروج (متوقف)'
                                : 'Exit Value (Stopped)'
                              : isFa
                                ? 'ارزش فعلی پوزیشن'
                                : 'Current Value'}
                          </div>
                          <div
                            dir="ltr"
                            className="font-display tabular-nums text-xs font-semibold text-zinc-300 mt-0.5"
                          >
                            {formatUsd(shareSnapshot.currentValue)}
                          </div>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-[11px] text-[#8E8E93]">
                        {isFa ? 'سرمایه اولیه' : 'Cost Basis'}
                      </div>
                      <div
                        dir="ltr"
                        className="font-display tabular-nums text-sm font-bold text-white mt-0.5"
                      >
                        {shareHideAmounts
                          ? '••••••'
                          : formatUsd(shareSnapshot.costBasis)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8E8E93]">
                        {isFa ? 'ارزش فعلی سبد' : 'Current Balance'}
                      </div>
                      <div
                        dir="ltr"
                        className="font-display tabular-nums text-sm font-bold text-white mt-0.5"
                      >
                        {shareHideAmounts
                          ? '••••••'
                          : formatUsd(shareSnapshot.currentValue)}
                      </div>
                    </div>
                    {shareSnapshot.topPerformer && (
                      <div>
                        <div className="text-[11px] text-[#8E8E93]">
                          {isFa ? 'بهترین عملکرد' : 'Top Performer'}
                        </div>
                        <div
                          dir="ltr"
                          className="font-display tabular-nums text-xs font-semibold text-[#26A69A] mt-0.5"
                        >
                          {shareSnapshot.topPerformer.baseAsset}{' '}
                          {shareSnapshot.topPerformer.pnlPct >= 0 ? '+' : ''}
                          {shareSnapshot.topPerformer.pnlPct.toFixed(2)}%
                        </div>
                      </div>
                    )}
                    {shareSnapshot.worstPerformer && (
                      <div>
                        <div className="text-[11px] text-[#8E8E93]">
                          {isFa ? 'ضعیف‌ترین عملکرد' : 'Lowest Performer'}
                        </div>
                        <div
                          dir="ltr"
                          className={`font-display tabular-nums text-xs font-semibold mt-0.5 ${
                            shareSnapshot.worstPerformer.pnlPct >= 0
                              ? 'text-[#26A69A]'
                              : 'text-[#F23645]'
                          }`}
                        >
                          {shareSnapshot.worstPerformer.baseAsset}{' '}
                          {shareSnapshot.worstPerformer.pnlPct >= 0 ? '+' : ''}
                          {shareSnapshot.worstPerformer.pnlPct.toFixed(2)}%
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Share Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSharePng}
                disabled={downloadingSharePng}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {isFa ? 'دانلود تصویر کارت (PNG)' : 'Download Card (PNG)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyShareText()}
                className="inline-flex items-center justify-center gap-1.5 h-9.5 px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-100 dark:bg-[#191B24] hover:bg-slate-200 dark:hover:bg-[#232635] text-slate-800 dark:text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer"
              >
                {shareCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isFa ? 'کپی شد' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isFa ? 'کپی متن' : 'Copy Text'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Spot Alarm & Multi-Tone Sound Modal ("آلارم اسپات: فاصله تا تارگت و استاپ + صداهای متفاوت") */}
      {spotAlarmRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSpotAlarmHoldingId(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          {(() => {
            const h = spotAlarmRow.holding;
            const liveSpot = spotAlarmRow.livePrice;
            const avgBuy = h.avgBuyPrice;
            const parsedTp = spotTpInput.trim() ? Number(spotTpInput) : null;
            const parsedSl = spotSlInput.trim() ? Number(spotSlInput) : null;
            const validTp =
              parsedTp !== null && Number.isFinite(parsedTp) && parsedTp > 0
                ? parsedTp
                : null;
            const validSl =
              parsedSl !== null && Number.isFinite(parsedSl) && parsedSl > 0
                ? parsedSl
                : null;

            const distToTpUsd =
              validTp !== null && liveSpot > 0 ? validTp - liveSpot : null;
            const distToTpPct =
              distToTpUsd !== null && liveSpot > 0
                ? (distToTpUsd / liveSpot) * 100
                : null;
            const estTpProfitUsd =
              validTp !== null ? (validTp - avgBuy) * h.quantity : null;

            const distToSlUsd =
              validSl !== null && liveSpot > 0 ? validSl - liveSpot : null;
            const distToSlPct =
              distToSlUsd !== null && liveSpot > 0
                ? (distToSlUsd / liveSpot) * 100
                : null;
            const estSlPnlUsd =
              validSl !== null ? (validSl - avgBuy) * h.quantity : null;

            const distToSpotBuyUsd = liveSpot - avgBuy;
            const distToSpotBuyPct =
              avgBuy > 0 ? (distToSpotBuyUsd / avgBuy) * 100 : 0;

            // Progress bar position between SL/Entry and TP
            const lowBound = validSl ?? avgBuy * 0.9;
            const highBound = validTp ?? avgBuy * 1.15;
            const span = Math.max(0.000001, highBound - lowBound);
            const spotProgressPct = Math.min(
              100,
              Math.max(0, ((liveSpot - lowBound) / span) * 100),
            );
            const entryProgressPct = Math.min(
              100,
              Math.max(0, ((avgBuy - lowBound) / span) * 100),
            );

            return (
              <form
                onSubmit={handleSaveSpotAlarm}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-white/[0.1] p-4 space-y-3.5 shadow-2xl"
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-800 dark:text-[#F4F4F5] flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                        {isFa
                          ? `آلارم اسپات، تارگت و استاپ (${h.baseAsset})`
                          : `Spot Target, Stop & Alarm (${h.baseAsset})`}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-[#8E8E93]">
                        {isFa
                          ? 'نمایش فاصله باقی‌مانده تا تارگت یا استاپ اسپات + انتخاب صدای آلارم'
                          : 'Live remaining distance to Spot Target or Stop + Custom Alarm Sound'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpotAlarmHoldingId(null)}
                    className="w-7.5 h-7.5 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Coin Switcher inside portfolio if multiple holdings exist */}
                {enrichedHoldings.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {enrichedHoldings.map((r) => {
                      const active = r.holding.id === h.id;
                      return (
                        <button
                          key={r.holding.id}
                          type="button"
                          onClick={() => openSpotAlarmModal(r.holding)}
                          className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-display font-semibold shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-zinc-800 text-white dark:bg-[#2B2E39] dark:text-[#F4F4F5]'
                              : 'bg-zinc-100 dark:bg-[#1B1C22] text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          <CoinBadge baseAsset={r.holding.baseAsset} size="xs" />
                          <span>{r.holding.baseAsset}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Live Spot Distance Readout Card ("چقدر مونده تا تارگت یا اسپات / استاپ") */}
                <div className="rounded-xl bg-zinc-50 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.08] p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5 text-xs" dir="ltr">
                    <div>
                      <div className="text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                        {isFa ? 'قیمت لحظه‌ای اسپات' : 'Live Spot Price'}
                      </div>
                      <div className="font-display tabular-nums text-base font-bold text-zinc-950 dark:text-[#F4F4F5] mt-0.5">
                        ${formatPrice(liveSpot)}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                        {isFa
                          ? 'میانگین خرید اسپات شما'
                          : 'Your Spot Avg Entry'}
                      </div>
                      <div className="font-display tabular-nums text-sm font-bold text-zinc-900 dark:text-[#F4F4F5] mt-0.5">
                        ${formatPrice(avgBuy)}{' '}
                        <span
                          className={`text-[11px] font-semibold ${
                            distToSpotBuyPct >= 0
                              ? 'text-emerald-600 dark:text-[#26A69A]'
                              : 'text-rose-600 dark:text-[#F23645]'
                          }`}
                        >
                          ({distToSpotBuyPct >= 0 ? '+' : ''}
                          {distToSpotBuyPct.toFixed(2)}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Visual Spot Position Bar between Stop, Entry, and Target */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-display tabular-nums text-zinc-500 dark:text-[#8E8E93]" dir="ltr">
                      <span>
                        {validSl
                          ? `${isFa ? 'استاپ' : 'SL'}: $${formatPrice(validSl)}`
                          : `${isFa ? 'کف' : 'Low'}: $${formatPrice(lowBound)}`}
                      </span>
                      <span>
                        {isFa ? 'ورود اسپات' : 'Entry'}: ${formatPrice(avgBuy)}
                      </span>
                      <span>
                        {validTp
                          ? `${isFa ? 'تارگت' : 'TP'}: $${formatPrice(validTp)}`
                          : `${isFa ? 'سقف' : 'High'}: $${formatPrice(highBound)}`}
                      </span>
                    </div>
                    <div className="relative h-2.5 rounded-full bg-zinc-200 dark:bg-[#23252F] overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-zinc-500/70 dark:bg-[#6E7280] transition-all"
                        style={{ width: `${spotProgressPct}%` }}
                      />
                      <div
                        title={isFa ? 'میانگین خرید اسپات' : 'Spot Entry'}
                        className="absolute inset-y-0 w-0.5 bg-zinc-900 dark:bg-white"
                        style={{ left: `${entryProgressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Live Remaining Distance Cards: Target vs Stop */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-white/[0.07] p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                          {isFa ? 'چقدر مونده تا تارگت؟' : 'Remaining to Target'}
                        </span>
                        {validTp !== null && distToTpUsd !== null && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              distToTpUsd <= 0
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-[#26A69A]'
                                : 'bg-zinc-100 dark:bg-[#22242E] text-zinc-700 dark:text-[#D4D4D8]'
                            }`}
                          >
                            {distToTpUsd <= 0
                              ? isFa
                                ? 'تارگت زده شد'
                                : 'Target Reached'
                              : isFa
                                ? 'در مسیر تارگت'
                                : 'Active'}
                          </span>
                        )}
                      </div>
                      {validTp !== null &&
                      distToTpUsd !== null &&
                      distToTpPct !== null ? (
                        <div dir="ltr" className="space-y-0.5">
                          <div className="font-display tabular-nums text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                            {distToTpUsd > 0
                              ? `+$${formatPrice(distToTpUsd)} (+${distToTpPct.toFixed(2)}%)`
                              : isFa
                                ? `عبور از تارگت ($${formatPrice(validTp)})`
                                : `Above TP ($${formatPrice(validTp)})`}
                          </div>
                          {estTpProfitUsd !== null && (
                            <div className="font-display tabular-nums text-[10.5px] text-emerald-600 dark:text-[#26A69A]">
                              {isFa ? 'سود در تارگت:' : 'Profit at TP:'}{' '}
                              {estTpProfitUsd >= 0 ? '+' : ''}
                              {formatUsd(estTpProfitUsd)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-zinc-400 dark:text-[#71717A]">
                          {isFa
                            ? 'قیمت تارگت را در کادر پایین وارد کنید'
                            : 'Enter a target price below'}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-white/[0.07] p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                          {isFa ? 'چقدر مونده تا استاپ؟' : 'Distance to Stop'}
                        </span>
                        {validSl !== null && distToSlUsd !== null && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              liveSpot <= validSl
                                ? 'bg-rose-500/15 text-rose-600 dark:text-[#F23645]'
                                : 'bg-zinc-100 dark:bg-[#22242E] text-zinc-700 dark:text-[#D4D4D8]'
                            }`}
                          >
                            {liveSpot <= validSl
                              ? isFa
                                ? 'استاپ فعال شد'
                                : 'Stop Hit'
                              : isFa
                                ? 'فاصله امن'
                                : 'Armed'}
                          </span>
                        )}
                      </div>
                      {validSl !== null &&
                      distToSlUsd !== null &&
                      distToSlPct !== null ? (
                        <div dir="ltr" className="space-y-0.5">
                          <div className="font-display tabular-nums text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                            {liveSpot > validSl
                              ? `-$${formatPrice(Math.abs(distToSlUsd))} (${distToSlPct.toFixed(2)}%)`
                              : isFa
                                ? `رسیده به استاپ ($${formatPrice(validSl)})`
                                : `At/Below SL ($${formatPrice(validSl)})`}
                          </div>
                          {estSlPnlUsd !== null && (
                            <div
                              className={`font-display tabular-nums text-[10.5px] ${
                                estSlPnlUsd >= 0
                                  ? 'text-emerald-600 dark:text-[#26A69A]'
                                  : 'text-rose-600 dark:text-[#F23645]'
                              }`}
                            >
                              {isFa ? 'نتیجه در استاپ:' : 'PnL at SL:'}{' '}
                              {estSlPnlUsd >= 0 ? '+' : ''}
                              {formatUsd(estSlPnlUsd)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-zinc-400 dark:text-[#71717A]">
                          {isFa
                            ? 'قیمت استاپ را در کادر پایین وارد کنید'
                            : 'Enter a stop loss price below'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Target & Stop Inputs with Quick Percentage Presets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-[#A1A1AA]">
                        {isFa ? 'تارگت فروش اسپات (TP $)' : 'Spot Target ($)'}
                      </label>
                      {spotTpInput && (
                        <button
                          type="button"
                          onClick={() => setSpotTpInput('')}
                          className="text-[10px] text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          {isFa ? 'پاک کردن' : 'Clear'}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={spotTpInput}
                      onChange={(e) => setSpotTpInput(e.target.value)}
                      placeholder={formatPrice(liveSpot * 1.15)}
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs font-semibold text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-500"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      {[5, 10, 20, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setSpotTpInput(
                              String(
                                Number((liveSpot * (1 + pct / 100)).toPrecision(6)),
                              ),
                            )
                          }
                          className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#1B1C22] hover:bg-zinc-200 dark:hover:bg-[#272935] text-[10.5px] font-display tabular-nums text-zinc-700 dark:text-[#D4D4D8] cursor-pointer"
                        >
                          +{pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-[#A1A1AA]">
                        {isFa ? 'استاپ اسپات (SL $)' : 'Spot Stop Loss ($)'}
                      </label>
                      {spotSlInput && (
                        <button
                          type="button"
                          onClick={() => setSpotSlInput('')}
                          className="text-[10px] text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          {isFa ? 'پاک کردن' : 'Clear'}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={spotSlInput}
                      onChange={(e) => setSpotSlInput(e.target.value)}
                      placeholder={formatPrice(liveSpot * 0.94)}
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#0D0E14] font-display tabular-nums text-xs font-semibold text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-500"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      {[3, 5, 10].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setSpotSlInput(
                              String(
                                Number((liveSpot * (1 - pct / 100)).toPrecision(6)),
                              ),
                            )
                          }
                          className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#1B1C22] hover:bg-zinc-200 dark:hover:bg-[#272935] text-[10.5px] font-display tabular-nums text-zinc-700 dark:text-[#D4D4D8] cursor-pointer"
                        >
                          -{pct}%
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setSpotSlInput(
                            String(Number(avgBuy.toPrecision(6))),
                          )
                        }
                        className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#1B1C22] hover:bg-zinc-200 dark:hover:bg-[#272935] text-[10.5px] font-medium text-zinc-700 dark:text-[#D4D4D8] cursor-pointer"
                      >
                        {isFa ? 'سر به سر (ورود)' : 'Break-even'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Multi-Tone Alarm Sound Selector ("آلارم‌ها صدا هم داره؟ آلارم‌های متفاوت براش بزار") */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                      {isFa
                        ? 'صدای زنگ آلارم (چند ملودی متفاوت با قابلیت تست)'
                        : 'Alarm Sound Tone (Multiple Distinct Tones)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => playAlarmSound(spotSelectedSound)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1D24] hover:bg-zinc-200 dark:hover:bg-[#282A34] text-[11px] font-medium text-zinc-800 dark:text-[#F4F4F5] cursor-pointer"
                    >
                      {spotSelectedSound === 'mute' ? (
                        <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isFa ? 'تست صدای انتخابی' : 'Test Sound'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ALARM_SOUND_OPTIONS.map((opt) => {
                      const selected = spotSelectedSound === opt.id;
                      return (
                        <div
                          key={opt.id}
                          onClick={() => {
                            setSpotSelectedSound(opt.id);
                            if (opt.id !== 'mute') {
                              playAlarmSound(opt.id);
                            }
                          }}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            selected
                              ? 'bg-zinc-800 text-white border-zinc-800 dark:bg-[#2B2E39] dark:border-[#3E4251]'
                              : 'bg-zinc-50 dark:bg-[#0D0E14] border-zinc-200/80 dark:border-white/[0.08] text-zinc-700 dark:text-[#D4D4D8] hover:border-zinc-400'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {isFa ? opt.labelFa : opt.labelEn}
                            </div>
                            <div
                              className={`text-[10px] truncate ${
                                selected
                                  ? 'text-zinc-300'
                                  : 'text-zinc-400 dark:text-[#8E8E93]'
                              }`}
                            >
                              {isFa ? opt.descFa : opt.descEn}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSpotSelectedSound(opt.id);
                              playAlarmSound(opt.id);
                            }}
                            title={isFa ? 'پخش نمونه صدا' : 'Preview tone'}
                            className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer ${
                              selected
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300'
                            }`}
                          >
                            {opt.id === 'mute' ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Dedicated Spot Isolation Notice */}
                <div className="rounded-xl bg-zinc-50 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.06] px-3 py-2 text-[11px] text-zinc-600 dark:text-[#A1A1AA] leading-relaxed">
                  {isFa
                    ? 'این تارگت و حد ضرر فقط در بخش سبد اسپات نگهداری و از طریق تلگرام/نوتیفیکیشن پایش می‌شود و روی چارت اصلی یا آلارم‌های فیوچرز ثبت نمی‌شود.'
                    : 'This Spot target & stop is monitored separately in your Portfolio (with Telegram & internal alerts) and will not appear on your main chart or Futures alarms list.'}
                </div>

                {spotAlarmSavedMsg && (
                  <div className="text-xs px-3 py-2 rounded-xl bg-zinc-100 dark:bg-[#1E2028] border border-zinc-300 dark:border-white/[0.12] text-zinc-800 dark:text-[#F4F4F5]">
                    {spotAlarmSavedMsg}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingSpotAlarm}
                    className="flex-1 h-9.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingSpotAlarm
                      ? isFa
                        ? 'در حال ذخیره...'
                        : 'Saving...'
                      : isFa
                        ? 'ذخیره تارگت، استاپ و صدای آلارم'
                        : 'Save Spot Target, Stop & Sound'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpotAlarmHoldingId(null)}
                    className="h-9.5 px-4 rounded-xl border border-zinc-200 dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-[#8E8E93] hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    {isFa ? 'بستن' : 'Close'}
                  </button>
                </div>
              </form>
            );
          })()}
        </div>
      )}

      {/* Modal 7: Buy Lots & Weighted Average Calculator ("پله‌های خرید و میانگین‌گیری: رو چه قیمتی چقدر خریدی + میانگین کل") */}
      {dcaRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDcaHoldingId(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          {(() => {
            const h = dcaRow.holding;
            return (
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-white/[0.1] p-4 space-y-3.5 shadow-2xl"
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-800 dark:text-[#F4F4F5] flex items-center justify-center shrink-0">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-[#F4F4F5]">
                        {isFa
                          ? `پله‌های خرید و میانگین‌گیری (${h.baseAsset})`
                          : `Buy Lots & Weighted Average (${h.baseAsset})`}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-[#8E8E93]">
                        {isFa
                          ? 'نمایش همزمان هر پله خرید (روی چه قیمتی چقدر خریدی) و میانگین کل'
                          : 'View individual purchase prices/amounts alongside your combined average'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDcaHoldingId(null)}
                    className="w-7.5 h-7.5 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Combined Weighted Average Summary Box */}
                <div className="rounded-xl bg-zinc-50 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.08] p-3.5 grid grid-cols-3 gap-2 text-xs" dir="ltr">
                  <div>
                    <div className="text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                      {isFa ? 'میانگین کل خرید' : 'Weighted Avg Price'}
                    </div>
                    <div className="font-display tabular-nums text-sm sm:text-base font-bold text-zinc-950 dark:text-[#F4F4F5] mt-0.5">
                      ${formatPrice(h.avgBuyPrice)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                      {isFa ? 'مجموع تعداد کوین' : 'Total Quantity'}
                    </div>
                    <div className="font-display tabular-nums text-sm font-bold text-zinc-900 dark:text-[#F4F4F5] mt-0.5">
                      {formatQty(h.quantity)} {h.baseAsset}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                      {isFa ? 'کل مبلغ خرید' : 'Total Invested'}
                    </div>
                    <div className="font-display tabular-nums text-sm font-bold text-zinc-900 dark:text-[#F4F4F5] mt-0.5">
                      {formatUsd(dcaRow.costBasis)}
                    </div>
                  </div>
                </div>

                {/* Individual Recorded Purchase Lots List ("رو چه قیمتی چقدر خریدی") */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-zinc-500" />
                      <span>
                        {isFa
                          ? `پله‌های خرید ثبت‌شده (${dcaRow.buyLots.length} پله)`
                          : `Recorded Buy Lots (${dcaRow.buyLots.length})`}
                      </span>
                    </span>
                    <span className="text-[10.5px] font-normal text-zinc-500 dark:text-[#8E8E93]">
                      {isFa
                        ? `مدت نگهداری کل: ${dcaRow.holdingDurationLabel}`
                        : `Held: ${dcaRow.holdingDurationLabel}`}
                    </span>
                  </div>

                  <div className="rounded-xl border border-zinc-200/80 dark:border-white/[0.08] divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden">
                    {dcaRow.buyLots.map((lot, idx) => {
                      const sharePct =
                        dcaRow.costBasis > 0
                          ? (lot.usdAmount / dcaRow.costBasis) * 100
                          : 0;
                      const lotPnlPct =
                        lot.buyPrice > 0
                          ? ((dcaRow.livePrice - lot.buyPrice) / lot.buyPrice) *
                            100
                          : 0;
                      return (
                        <div
                          key={lot.id}
                          className="px-3 py-2.5 bg-white dark:bg-[#141418] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1E2028] font-display tabular-nums text-[10.5px] font-bold text-zinc-700 dark:text-[#D4D4D8]">
                                #{idx + 1}
                              </span>
                              <span className="font-display tabular-nums font-bold text-zinc-950 dark:text-[#F4F4F5]">
                                {formatUsd(lot.usdAmount)}
                              </span>
                              <span className="font-display tabular-nums text-zinc-500 dark:text-[#8E8E93]">
                                ({formatQty(lot.quantity)} {h.baseAsset})
                              </span>
                              <span className="font-display tabular-nums font-semibold text-zinc-800 dark:text-[#E4E4E7]">
                                @ ${formatPrice(lot.buyPrice)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                              <span>
                                {isFa ? 'سهم از خرید:' : 'Share:'}{' '}
                                {sharePct.toFixed(1)}%
                              </span>
                              <span>·</span>
                              <span>
                                {isFa ? 'نگهداری:' : 'Held:'}{' '}
                                {formatHoldingDuration(lot.purchasedAt, isFa)}
                              </span>
                              {lot.note && (
                                <>
                                  <span>·</span>
                                  <span>{lot.note}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0" dir="ltr">
                            <span
                              className={`font-display tabular-nums text-[11px] font-semibold ${
                                lotPnlPct >= 0
                                  ? 'text-emerald-600 dark:text-[#26A69A]'
                                  : 'text-rose-600 dark:text-[#F23645]'
                              }`}
                            >
                              {lotPnlPct >= 0 ? '+' : ''}
                              {lotPnlPct.toFixed(2)}%
                            </span>
                            {dcaRow.buyLots.length > 1 && (
                              <button
                                type="button"
                                disabled={savingDcaLot}
                                onClick={() => void handleDeleteDcaLot(lot.id)}
                                title={isFa ? 'حذف این پله خرید' : 'Delete lot'}
                                className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Add New Purchase Step Form */}
                <form
                  onSubmit={handleAddDcaLot}
                  className="rounded-xl bg-zinc-50 dark:bg-[#181920] border border-zinc-200/80 dark:border-white/[0.08] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-[#F4F4F5]">
                      {isFa
                        ? 'افزودن پله خرید جدید و محاسبه میانگین'
                        : 'Add New Purchase Lot & Calculate New Average'}
                    </span>
                    <div className="inline-flex rounded-lg bg-zinc-200/80 dark:bg-[#111217] p-0.5 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setDcaInputMode('usd')}
                        className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                          dcaInputMode === 'usd'
                            ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                            : 'text-zinc-600 dark:text-[#8E8E93]'
                        }`}
                      >
                        {isFa ? 'با مبلغ ($)' : 'By USD ($)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDcaInputMode('qty')}
                        className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                          dcaInputMode === 'qty'
                            ? 'bg-zinc-800 dark:bg-[#2B2E39] text-white'
                            : 'text-zinc-600 dark:text-[#8E8E93]'
                        }`}
                      >
                        {isFa ? 'با تعداد کوین' : 'By Quantity'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" dir="ltr">
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-medium text-zinc-600 dark:text-[#A1A1AA]">
                        {dcaInputMode === 'usd'
                          ? isFa
                            ? 'مبلغ خرید جدید ($)'
                            : 'Purchase USD ($)'
                          : isFa
                            ? `تعداد خرید (${h.baseAsset})`
                            : `Quantity (${h.baseAsset})`}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={dcaAmountInput}
                        onChange={(e) => setDcaAmountInput(e.target.value)}
                        placeholder={dcaInputMode === 'usd' ? '500' : '0.5'}
                        className="w-full h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="block text-[10.5px] font-medium text-zinc-600 dark:text-[#A1A1AA]">
                          {isFa ? 'روی چه قیمتی؟ ($)' : 'Buy Price ($)'}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDcaPriceInput(String(dcaRow.livePrice))
                          }
                          className="text-[10px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          {isFa ? 'قیمت فعلی' : 'Live'}
                        </button>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={dcaPriceInput}
                        onChange={(e) => setDcaPriceInput(e.target.value)}
                        placeholder={String(dcaRow.livePrice)}
                        className="w-full h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-medium text-zinc-600 dark:text-[#A1A1AA]">
                        {isFa ? 'تاریخ خرید' : 'Buy Date'}
                      </label>
                      <input
                        type="date"
                        value={dcaDateInput}
                        onChange={(e) => setDcaDateInput(e.target.value)}
                        className="w-full h-8.5 px-2 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] font-display tabular-nums text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-500"
                      />
                    </div>
                  </div>

                  {/* Live New Average Preview Box ("هم خرید جدید و هم میانگین جدید رو نشون بده") */}
                  {dcaLivePreview && (
                    <div
                      dir="ltr"
                      className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-white/[0.1] p-2.5 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-zinc-500 dark:text-[#8E8E93]">
                          {isFa ? 'این پله خرید:' : 'This purchase lot:'}
                        </span>
                        <span className="font-display tabular-nums font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          {formatUsd(dcaLivePreview.addedUsd)} (
                          {formatQty(dcaLivePreview.addedQty)} {h.baseAsset}) @ $
                          {formatPrice(dcaLivePreview.buyPrice)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/60 dark:border-white/[0.06]">
                        <span className="text-[11px] font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                          {isFa
                            ? 'میانگین جدید کل پس از ثبت:'
                            : 'New Combined Average:'}
                        </span>
                        <span className="font-display tabular-nums font-bold text-zinc-950 dark:text-white">
                          ${formatPrice(h.avgBuyPrice)} ➔ $
                          {formatPrice(dcaLivePreview.nextAvgPrice)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-500 dark:text-[#8E8E93]">
                        <span>
                          {isFa ? 'کل دارایی جدید:' : 'New Total:'}{' '}
                          {formatQty(dcaLivePreview.nextQty)} {h.baseAsset}
                        </span>
                        <span>
                          {isFa ? 'کل سرمایه جدید:' : 'New Cost:'}{' '}
                          {formatUsd(dcaLivePreview.nextCost)}
                        </span>
                      </div>
                    </div>
                  )}

                  {dcaError && (
                    <div className="text-xs px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
                      {dcaError}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={savingDcaLot}
                      className="flex-1 h-9 rounded-xl bg-zinc-800 hover:bg-zinc-700 dark:bg-[#2A2D37] dark:hover:bg-[#343846] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {savingDcaLot
                        ? isFa
                          ? 'در حال ثبت...'
                          : 'Saving...'
                        : isFa
                          ? 'ثبت پله خرید و به‌روزرسانی میانگین'
                          : 'Add Buy Lot & Update Average'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDcaHoldingId(null)}
                      className="h-9 px-3.5 rounded-xl border border-zinc-200 dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-[#8E8E93] hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                    >
                      {isFa ? 'بستن' : 'Close'}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

export default memo(PortfolioView);
