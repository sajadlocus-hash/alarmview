import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  Bot,
  Check,
  Clock,
  Code2,
  Copy,
  Database,
  FileSpreadsheet,
  GitBranch,
  Globe,
  Home,
  Layers,
  LineChart,
  ListChecks,
  Lock,
  Newspaper,
  ShieldCheck,
  Terminal,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import type { AppLanguage, TelegramRole, TelegramStatus } from '../../shared/types';

export type HelpTargetTab =
  | 'home'
  | 'workspace'
  | 'watchlist'
  | 'alarms'
  | 'portfolio'
  | 'sessions'
  | 'scenarios'
  | 'news'
  | 'tradeExcel'
  | 'checklist'
  | 'flow'
  | 'liveCoinWatch';

interface HelpGuideViewProps {
  lang: AppLanguage;
  telegramStatus: TelegramStatus | null;
  authRole: TelegramRole | null;
  onNavigateTab: (tab: HelpTargetTab) => void;
}

type HelpFilter = 'all' | 'modules' | 'architecture' | 'commands';

interface ModuleGuideItem {
  id: HelpTargetTab;
  titleFa: string;
  titleEn: string;
  badgeFa: string;
  badgeEn: string;
  summaryFa: string;
  summaryEn: string;
  pointsFa: string[];
  pointsEn: string[];
  botLinkFa: string;
  botLinkEn: string;
  icon: typeof LineChart;
}

const MODULE_GUIDES: ModuleGuideItem[] = [
  {
    id: 'home',
    titleFa: 'هوم (مرکز فرماندهی ترید)',
    titleEn: 'Home Command Center',
    badgeFa: 'نمای یکپارچه بازار',
    badgeEn: 'Unified Hub',
    summaryFa:
      'داشبورد خلاصه لحظه‌ای شامل ارزش سبد ارز، آلارم‌های فعال، وضعیت سشن‌های جهانی، سناریوهای باز، واچ‌لیست و اخبار مهم آمریکا.',
    summaryEn:
      'Live executive overview combining portfolio valuation, active alerts, global trading desks, open scenarios, watchlist, and upcoming US macro releases.',
    pointsFa: [
      'مشاهده فوری ارزش سبد ارز، سود/ضرر کلی، تعداد آلارم‌های ست‌شده و زمان تا مهم‌ترین خبر اقتصادی آمریکا.',
      'نمایش ساعت زنده تهران به همراه وضعیت باز/بسته بودن سشن‌های سیدنی، توکیو، لندن و نیویورک.',
      'دسترسی تک‌کلیک به تمام بخش‌ها و کلیک مستقیم روی ارزهای واچ‌لیست برای باز کردن نمودار.',
    ],
    pointsEn: [
      'Track live portfolio valuation, net PnL, active alerts count, and countdown to the next high-impact US macro release.',
      'Live Tehran clock alongside real-time open/closed indicators for Sydney, Tokyo, London, and New York desks.',
      'One-tap launcher grid and direct watchlist coin links straight into the live chart workspace.',
    ],
    botLinkFa: 'وضعیت اتصال ربات و آخرین پیام ارسالی تلگرام در داشبورد نمایش داده می‌شود.',
    botLinkEn: 'Displays live Telegram bot connection health and recent notification activity.',
    icon: Home,
  },
  {
    id: 'workspace',
    titleFa: 'نمودار و آلارم (Chart & Alarms)',
    titleEn: 'Chart & Alarms Workspace',
    badgeFa: 'اتصال مستقیم به ربات',
    badgeEn: 'Direct Bot Link',
    summaryFa:
      'محیط اصلی تحلیل زنده با چارت تعاملی کندل‌استیک، ثبت آلارم با یک کلیک روی نمودار و جابه‌جایی خط قیمت با درگ کردن.',
    summaryEn:
      'Primary live charting workspace with interactive candlesticks, one-click price alerts on the canvas, and draggable price lines.',
    pointsFa: [
      'ثبت آلارم لحظه‌ای (Instant) یا پس از بسته شدن کندل (Candle Close) در تایم‌فریم‌های متعدد همزمان.',
      'نمایش/جابه‌جایی خطوط آلارم مستقیم روی چارت و پشتیبانی از اندیکاتور SMA7، RSI و حالت متن‌محور.',
      'ارسال فوری تصویر چارت (PNG) با خط آلارم، قیمت لحظه‌ای و جزئیات کامل به تلگرام در لحظه برخورد.',
    ],
    pointsEn: [
      'Create instant or multi-timeframe candle-close price alerts directly from the chart or side builder.',
      'Drag active alert lines on the chart with optional SMA7, RSI, and text-only notification toggles.',
      'Automatically renders and sends a live PNG chart snapshot to Telegram the moment price crosses.',
    ],
    botLinkFa: 'آلارم‌های فعال‌شده مستقیم با تصویر چارت به تلگرام ارسال می‌شوند.',
    botLinkEn: 'Triggered alerts send live chart PNGs directly to Telegram.',
    icon: LineChart,
  },
  {
    id: 'watchlist',
    titleFa: '۲. واچ‌لیست و تحلیل (Watchlist & Analysis)',
    titleEn: '2. Watchlist & Analysis',
    badgeFa: 'همگام با ربات',
    badgeEn: 'Synced with Bot',
    summaryFa:
      'مدیریت چند واچ‌لیست مجزا، پرچم‌گذاری رنگی روی ارزها، نمایش چارت‌های زنده همزمان و ذخیره یادداشت‌های تحلیلی و ترسیم‌ها.',
    summaryEn:
      'Manage multiple custom watchlists, color flags, live multi-chart views, saved drawings, and structured coin analysis notes.',
    pointsFa: [
      'ساخت، تغییر نام و سوییچ سریع بین چند واچ‌لیست اختصاصی (اصلی، اسکلپ، سوئینگ و...).',
      'نشانه‌گذاری رنگی، ثبت جهت تحلیل (صعودی/نزولی/خنثی) و مرحله معامله برای هر نماد.',
      'به‌روزرسانی خودکار قیمت‌ها و نمودارها درون مینی‌اپ تلگرام.',
    ],
    pointsEn: [
      'Create, rename, and switch between multiple watchlists with real-time price updates.',
      'Assign color flags, directional bias, trade stage notes, and persistent chart drawings per symbol.',
      'Live auto-refreshing prices and charts inside the Telegram Mini App.',
    ],
    botLinkFa: 'تمام مدیریت واچ‌لیست مستقیم داخل مینی‌اپ انجام می‌شود.',
    botLinkEn: 'Managed directly inside the Telegram Mini App.',
    icon: ListChecks,
  },
  {
    id: 'alarms',
    titleFa: '۳. وضعیت کلی آلارم‌ها (Overview)',
    titleEn: '3. Overview & All Alarms',
    badgeFa: 'موتور پایش ۲۴/۷',
    badgeEn: '24/7 Monitor Engine',
    summaryFa:
      'نمای یکپارچه همه آلارم‌های فعال و فعال‌شده (Triggered) با امکان ویرایش سریع قیمت، تست ارسال تلگرام و پاک‌سازی گروهی.',
    summaryEn:
      'Centralized ledger of every active and triggered alert with quick inline editing, Telegram test trigger, and bulk cleanup.',
    pointsFa: [
      'مشاهده فاصله درصدی قیمت فعلی تا تارگت هر آلارم به صورت زنده.',
      'تست فوری ارسال نوتیفیکیشن یک آلارم به تلگرام برای اطمینان از عملکرد ربات.',
      'پرش سریع از هر آلارم به نمودار همان ارز یا پاک‌سازی یکجای آلارم‌های اجراشده.',
    ],
    pointsEn: [
      'Track live distance (%) between current price and every active alert target.',
      'Trigger a manual Telegram delivery test on any alert to verify formatting and chat delivery.',
      'Jump straight into the symbol chart or clear triggered alerts in one click.',
    ],
    botLinkFa: 'پایش ۲۴/۷ و ارسال نوتیفیکیشن خودکار به چت تلگرام.',
    botLinkEn: '24/7 monitoring with automatic Telegram alert delivery.',
    icon: Bell,
  },
  {
    id: 'liveCoinWatch',
    titleFa: '۴. لایو کوین واچ (LiveCoinWatch Screener)',
    titleEn: '4. LiveCoinWatch Screener & API Center',
    badgeFa: 'اسکرینر + چارت تریدینگ‌ویو',
    badgeEn: 'Screener + TradingView Chart',
    summaryFa:
      'اسکرینر حرفه‌ای متصل به API رسمی LiveCoinWatch با فیلتر حجم بیت‌کوین (₿)، چارت زنده تریدینگ‌ویو (USDT/BTC) و پنل مدیریت کلیدهای API.',
    summaryEn:
      'Official LiveCoinWatch market screener featuring BTC volume (₿) filters, live TradingView OHLCV charts (USDT/BTC), and an admin API Control Center.',
    pointsFa: [
      'سوییچ بین قیمت دلاری ($) و جفت بیت‌کوین (₿) همراه با نمایش دقیق حجم و نقدینگی با نماد ₿.',
      'فیلتر پیشرفته (مثلاً حجم ≥ ۵۰۰ بیت‌کوین در ۲۴ ساعت، ارزهای تازه، رتبه، نقدینگی و صعودی/نزولی).',
      'چارت زنده تریدینگ‌ویو با آپدیت خودکار کندل‌ها و ثبت مستقیم آلارم قیمت.',
      'بخش API Control Center (ویژه مدیر): افزودن پروفایل API، پایش اعتبار و Failover خودکار.',
    ],
    pointsEn: [
      'Switch seamlessly between USD ($) and BTC (₿) quote mode with explicit ₿ volume/liquidity units.',
      'Filter by 24h BTC volume, new listings, rank, liquidity, and bullish/bearish splits.',
      'Live auto-updating TradingView OHLCV chart with one-tap price alerts.',
      'Admin API Control Center: API profiles, credit tracking, health checks, and automatic failover.',
    ],
    botLinkFa: 'دسترسی سریع داخل مینی‌اپ با آپدیت خودکار قیمت و کندل‌ها.',
    botLinkEn: 'Real-time updates directly inside the Telegram Mini App.',
    icon: Activity,
  },
  {
    id: 'flow',
    titleFa: 'جریان نقدینگی (Flow)',
    titleEn: 'Liquidity & Sector Flow Map',
    badgeFa: 'ورود و خروج پول زنده',
    badgeEn: 'Live Inflow / Outflow Map',
    summaryFa:
      'نقشه گرافیکی جریان نقدینگی بین استخر USDT و ارزهای بازار (فیوچرز و اسپات) به همراه تفکیک دسته‌بندی‌ها (Layer 1, AI, Meme, DeFi و ...).',
    summaryEn:
      'Visual liquidity flow map between the USDT pool and top Futures/Spot coins, plus sector-by-sector capital flow drill-down.',
    pointsFa: [
      'نمایش ۳۰ ارز با بیشترین ورودی و خروجی سرمایه در تایم‌فریم‌های ۵ دقیقه تا روزانه.',
      'بخش ادونس برای بررسی جریان نقدینگی هر دسته‌بندی (AI، Meme، DeFi، Layer 1/2 و ...) و مشاهده زیرمجموعه‌ها.',
      'حالت فیوچرز و اسپات با بروزرسانی خودکار و پشتیبانی از نمای موبایل و تمام‌صفحه.',
    ],
    pointsEn: [
      'Tracks top 30 capital inflows and outflows across 5m to 1d timeframes.',
      'Advanced tab aggregates capital flows by sector (AI, Meme, DeFi, Layer 1/2, Gaming, RWA) with instant asset drill-down.',
      'Supports Futures & Spot markets with live updates, mobile preview, and fullscreen mode.',
    ],
    botLinkFa: 'تحلیل لحظه‌ای جریان پول بازار مستقیم داخل پنل تحت وب و مینی‌اپ.',
    botLinkEn: 'Real-time multi-exchange flow insights directly inside the workspace.',
    icon: Activity,
  },
  {
    id: 'tradeExcel',
    titleFa: '۵. اکسل ترید (Trade Excel)',
    titleEn: '5. Trade Excel Journal',
    badgeFa: 'ارسال گزارش به تلگرام',
    badgeEn: 'Telegram Summary Sync',
    summaryFa:
      'ژورنال معاملاتی حرفه‌ای با سه حالت Live، Backtest و Forward، ماشین‌حساب ریسک پوزیشن، آنالیتیکس پیشرفته و ارسال خلاصه عملکرد به تلگرام.',
    summaryEn:
      'Professional crypto trade journal supporting Live, Backtest, and Forward modes, risk calculator, analytics, .xlsx I/O, and 1-tap Telegram summaries.',
    pointsFa: [
      'ثبت معاملات لانگ/شورت با محاسبه خودکار سود و زیان خالص، ریسک به ریوارد (R:R) و کارمزد.',
      'ذخیره اسکرین‌شات چارت در حافظه محلی (IndexedDB) + خروجی و ورودی فایل اکسل واقعی (.xlsx).',
      'دکمه «ارسال به تلگرام» در نوار بالایی اکسل برای ارسال فوری گزارش خلاصه وین‌ریت و PnL به ربات تلگرام.',
    ],
    pointsEn: [
      'Log Long/Short trades with automatic net PnL, R:R ratio, fee calculation, and Table/Cards views.',
      'Store chart screenshots locally in IndexedDB and import/export standard .xlsx spreadsheets.',
      'Use the top-bar "Send to Telegram" button to push your current Win Rate & Net PnL snapshot straight to the bot.',
    ],
    botLinkFa: 'ارسال گزارش خلاصه PnL مستقیم به تلگرام از نوار بالای اکسل.',
    botLinkEn: 'One-tap PnL summary dispatch to Telegram from the top bar.',
    icon: FileSpreadsheet,
  },
  {
    id: 'portfolio',
    titleFa: 'سبد ارز دیجیتال (Portfolio)',
    titleEn: 'Crypto Portfolio & PnL Basket',
    badgeFa: 'سود/ضرر و اشتراک PnL',
    badgeEn: 'Live PnL & Share Card',
    summaryFa:
      'ساخت چند سبد سرمایه‌گذاری با افزودن دسته‌ای ارزها، نمودار دایره‌ای سهم دارایی، نقطه ورود، تارگت و حد ضرر درصدی یا قیمتی.',
    summaryEn:
      'Build multiple crypto baskets with batch coin entry, allocation donut chart, entry/target prices, fixed or percentage Stop Loss, and PnL share cards.',
    pointsFa: [
      'افزودن همزمان چند ارز با تعیین مبلغ یا مقدار، نقطه ورود، خروج (TP) و حد ضرر (بدون استاپ، قیمتی یا درصدی).',
      'نمایش زنده میزان سود و ضرر و افت قیمت از نقطه ورود همراه با کارت اشتراک‌گذاری PnL.',
      'نمودار دایره‌ای سهم هر ارز در سبد برای مدیریت وزن و ریسک سرمایه.',
    ],
    pointsEn: [
      'Batch-add multiple coins at once with entry, exit targets, and optional price or percentage Stop Loss.',
      'Live profit/loss and drawdown tracking from entry price with shareable PnL summary cards.',
      'Interactive donut chart breaking down exact allocation percentage per coin.',
    ],
    botLinkFa: 'قیمت‌های سبد به صورت زنده از صرافی‌ها همگام‌سازی می‌شوند.',
    botLinkEn: 'Portfolio valuations stream live from multi-exchange tickers.',
    icon: Wallet,
  },
  {
    id: 'sessions',
    titleFa: 'سشن‌های معاملاتی (Trading Sessions)',
    titleEn: 'Global Trading Sessions & Killzones',
    badgeFa: 'ساعت خودکار + کیل‌زون',
    badgeEn: 'DST Clocks & Killzones',
    summaryFa:
      'پایش ۲۴ ساعته سشن‌های سیدنی، توکیو، لندن و نیویورک و وال‌استریت همراه با کیل‌زون‌های نقدینگی، چک‌لیست و ارسال به تلگرام.',
    summaryEn:
      'Track Sydney, Tokyo, London, New York, and NYSE hours with automatic DST conversion, ICT Killzones, per-session checklists, and Telegram briefs.',
    pointsFa: [
      'سوییچ ساعت نمایش بین تهران، ساعت سیستم و UTC همراه با شمارش معکوس دقیق باز و بسته شدن سشن.',
      'نمایش هم‌پوشانی لندن-نیویورک و کیل‌زون‌های شکار نقدینگی روی خط زمان ۲۴ ساعته.',
      'ثبت چک‌لیست و قوانین اختصاصی هر سشن و ارسال خلاصه آماده به ربات تلگرام.',
    ],
    pointsEn: [
      'Switch display clock between Tehran, Local System, and UTC with live open/close countdowns.',
      'Visual 24h timeline highlighting London–NY overlap and high-volatility Killzones.',
      'Save custom per-session rules and checklists and dispatch briefings directly to Telegram.',
    ],
    botLinkFa: 'ارسال خلاصه وضعیت و چک‌لیست سشن مستقیم به تلگرام.',
    botLinkEn: 'Push live session briefings and checklists directly to Telegram.',
    icon: Clock,
  },
  {
    id: 'scenarios',
    titleFa: 'سناریونویسی ترید (Trade Scenarios)',
    titleEn: 'Trade Scenario Planner (If–Then)',
    badgeFa: 'پلن A / پلن B + آلارم',
    badgeEn: 'Plan A/B + 1-Click Alert',
    summaryFa:
      'طراحی سناریوهای معاملاتی «اگر/آنگاه» با تعریف شرایط ورود، نقطه ابطال (Invalidation)، نسبت ریسک به ریوارد و ارسال به تلگرام.',
    summaryEn:
      'Write structured If–Then trade playbooks with Plan A triggers, Plan B invalidation levels, live R:R calculation, and one-click price alerts.',
    pointsFa: [
      'تعریف پلن A (ورود، SL، TP1، TP2 و شروط تاییدیه) در کنار پلن B برای سناریوی ابطال یا چرخش روند.',
      'تبدیل فوری سطح ورود یا ابطال به آلارم قیمتی فعال با یک کلیک.',
      'ثبت نتیجه معامله و محاسبه خودکار نرخ موفقیت (Win Rate) و میانگین R:R.',
    ],
    pointsEn: [
      'Structure Plan A (Entry, SL, TP1/TP2, condition checklist) alongside Plan B invalidation rules.',
      'Convert any entry or invalidation level into an active price alert in one click.',
      'Track outcomes with automatic Win Rate and average Risk:Reward analytics.',
    ],
    botLinkFa: 'ارسال کامل سناریو و سطوح کلیدی به چت تلگرام با یک دکمه.',
    botLinkEn: 'Dispatch complete scenarios and key levels to Telegram in one tap.',
    icon: GitBranch,
  },
  {
    id: 'news',
    titleFa: 'اخبار کلان و نرخ بهره (Macro & News)',
    titleEn: 'US Macro, Fed Rate, CPI & Calendar',
    badgeFa: 'فدرال رزرو + تقویم هفته',
    badgeEn: 'FRED Data + Calendar',
    summaryFa:
      'پایش نرخ بهره فدرال رزرو، تورم CPI و PPI، نرخ بیکاری، اشتغال NFP و تقویم اقتصادی هفته با شمارش معکوس و ارسال به تلگرام.',
    summaryEn:
      'Monitor official Federal Reserve rates, CPI, PPI, Unemployment, NFP, and the live US economic calendar with countdowns.',
    pointsFa: [
      'دریافت مستقیم شاخص‌های رسمی آمریکا (نرخ بهره، CPI، PPI، بیکاری، NFP) همراه با تحلیل تاثیر روی کریپتو.',
      'فیلتر تقویم اقتصادی بر اساس اهمیت (High/Medium/Low)، کشور، نرخ بهره/تورم/کار و ساعت تهران.',
      'ارسال خلاصه شاخص‌ها، اخبار مهم امروز یا تک‌تک رویدادها به تلگرام.',
    ],
    pointsEn: [
      'Track official US macro indicators (Fed Rate, CPI, PPI, Unemployment, NFP) with crypto impact notes.',
      'Filter calendar releases by impact, currency, and category synced to Tehran, Local, or UTC time.',
      'Push macro digests, today’s key releases, or individual high-impact events straight to Telegram.',
    ],
    botLinkFa: 'ارسال گزارش شاخص‌های اقتصاد کلان و رویدادهای مهم به ربات تلگرام.',
    botLinkEn: 'Send macro digests and calendar events directly to Telegram.',
    icon: Newspaper,
  },
  {
    id: 'checklist',
    titleFa: 'چک‌لیست ترید و مدیریت سرمایه',
    titleEn: 'Trade Checklist & Money Management',
    badgeFa: 'قبل از ورود به معامله',
    badgeEn: 'Pre-Trade Discipline',
    summaryFa:
      'چک‌لیست ۱۲ مرحله‌ای بررسی شرایط بازار قبل از ورود به معامله همراه با لیست‌های ذخیره‌شده و ماشین‌حساب مدیریت سرمایه.',
    summaryEn:
      '12-item pre-trade checklist with saved lists, custom templates, and our built-in position sizing money management calculator.',
    pointsFa: [
      'بررسی BTC، BTC.D، USDT.D، روند تایم‌فریم بالاتر، برخورد S/R، شکل کندل، جفت BTC، RSI، SMA 7، حجم، اخبار و SL/TP.',
      'ذخیره و مدیریت لیست‌های ذخیره‌شده در انتهای چک‌لیست با قابلیت بارگذاری مجدد و ساخت قالب شخصی.',
      'ماشین‌حساب مدیریت سرمایه با محاسبه دقیق مارجین ورودی، سقف ضرر، حجم کل و حد لیکوئیدی.',
    ],
    pointsEn: [
      'Evaluate BTC, BTC.D, USDT.D, HTF trend, S/R test, candle shape, BTC pair, RSI, SMA 7, volume, news, and SL/TP size.',
      'Store and reload saved checklists directly at the bottom, or build custom templates.',
      'Money management calculator powered by exact entry margin, max loss, position size, and liquidation formula.',
    ],
    botLinkFa: 'ذخیره‌سازی خودکار و در دسترس در مینی‌اپ تلگرام.',
    botLinkEn: 'Auto-saved and ready inside the Telegram Mini App.',
    icon: ListChecks,
  },
];

interface BotCommandItem {
  cmd: string;
  descFa: string;
  descEn: string;
  moduleFa: string;
  moduleEn: string;
}

const BOT_COMMANDS: BotCommandItem[] = [
  {
    cmd: '/start',
    descFa: 'ارسال پیام سلام و دکمه ورود مستقیم به مینی‌اپ (تنها دستور فعال ربات)',
    descEn: 'Sends a clean greeting with the Mini App launch button (only bot command)',
    moduleFa: 'ورود به مینی‌اپ',
    moduleEn: 'Mini App Entry',
  },
];

export default function HelpGuideView({
  lang,
  telegramStatus,
  authRole,
  onNavigateTab,
}: HelpGuideViewProps) {
  const isFa = lang === 'fa';
  const [filter, setFilter] = useState<HelpFilter>('all');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const botReady = Boolean(telegramStatus?.configured);
  const botHandle = telegramStatus?.botUsername
    ? telegramStatus.botUsername.startsWith('@')
      ? telegramStatus.botUsername
      : `@${telegramStatus.botUsername}`
    : null;

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => {
        setCopiedCmd((cur) => (cur === cmd ? null : cur));
      }, 1600);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const canOpenModule = (_item: ModuleGuideItem): boolean => true;

  const showModules = filter === 'all' || filter === 'modules';
  const showArch = filter === 'all' || filter === 'architecture';
  const showCommands = filter === 'all' || filter === 'commands';

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="flex-1 w-full bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-[#F4F4F5] px-3 sm:px-5 py-4 pb-10"
    >
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Compact Obsidian Capsule Header */}
        <section className="rounded-3xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 shadow-sm dark:shadow-[0_14px_34px_rgba(0,0,0,0.5)]">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                  <BookOpen className="w-3.5 h-3.5" />
                  {isFa ? 'راهنمای جامع مینی‌اپ' : 'Mini App Interactive Guide'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    botReady
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                      : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  {botReady
                    ? isFa
                      ? `متصل به ربات واحد${botHandle ? ` (${botHandle})` : ''}`
                      : `Unified Bot Connected${botHandle ? ` (${botHandle})` : ''}`
                    : isFa
                      ? 'آماده اتصال توکن ربات تلگرام'
                      : 'Ready for Telegram Bot Token'}
                </span>
              </div>

              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                {isFa
                  ? 'راهنمای کامل بخش‌های سایت و ساختار یکپارچه ربات تلگرام'
                  : 'Complete Site Guide & Unified Telegram Bot Architecture'}
              </h1>
              <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-[#A1A1AA] max-w-3xl">
                {isFa
                  ? 'تمام بخش‌های AlarmView (چارت، واچ‌لیست، آلارم‌ها، لایو کوین واچ، اکسل ترید و گزارش‌ها) روی یک هسته مرکزی و متصل به یک ربات تلگرام واحد کار می‌کنند. از این صفحه می‌توانید کارکرد دقیق هر بخش، معماری کدنویسی و دستورات ربات را ببینید و مستقیم وارد هر بخش شوید.'
                  : 'Every AlarmView module (Charts, Watchlists, Alarms, LiveCoinWatch, Trade Excel, and Logs) runs on one unified server wired to a single Telegram Bot. Explore each module step-by-step, review the system architecture, or jump directly to any workspace.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => onNavigateTab('workspace')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-[#222228] hover:bg-slate-200 dark:hover:bg-[#2B2B33] text-slate-800 dark:text-[#E6C884] border border-slate-200/80 dark:border-white/[0.08] transition-colors cursor-pointer"
              >
                <LineChart className="w-3.5 h-3.5" />
                <span>{isFa ? 'رفتن به چارت' : 'Open Chart'}</span>
              </button>
            </div>
          </div>

          {/* Unified Single-Bot Connectivity Strip */}
          <div className="mt-4 pt-3.5 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-semibold text-slate-500 dark:text-[#8E8E93]">
              {isFa ? 'بخش‌های متصل به ربات واحد:' : 'Modules wired to the single bot:'}
            </span>
            {[
              { id: 'home' as HelpTargetTab, fa: 'هوم', en: 'Home' },
              { id: 'workspace' as HelpTargetTab, fa: 'نمودار و آلارم', en: 'Chart & Alarms' },
              { id: 'watchlist' as HelpTargetTab, fa: 'واچ‌لیست', en: 'Watchlist' },
              { id: 'alarms' as HelpTargetTab, fa: 'وضعیت آلارم‌ها', en: 'Overview' },
              { id: 'portfolio' as HelpTargetTab, fa: 'سبد ارز', en: 'Portfolio' },
              { id: 'sessions' as HelpTargetTab, fa: 'سشن‌ها', en: 'Sessions' },
              { id: 'scenarios' as HelpTargetTab, fa: 'سناریوها', en: 'Scenarios' },
              { id: 'news' as HelpTargetTab, fa: 'اخبار کلان', en: 'Macro & News' },
              { id: 'flow' as HelpTargetTab, fa: 'Flow', en: 'Flow' },
              { id: 'liveCoinWatch' as HelpTargetTab, fa: 'لایو کوین واچ', en: 'LiveCoinWatch' },
              { id: 'tradeExcel' as HelpTargetTab, fa: 'اکسل ترید', en: 'Trade Excel' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => onNavigateTab(chip.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100/90 dark:bg-[#1E1E24] hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-300 text-slate-700 dark:text-[#D4D4D8] border border-slate-200/80 dark:border-white/[0.07] transition-colors cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{isFa ? chip.fa : chip.en}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Compact Capsule Filter Switcher (Trade Excel Aesthetic) */}
        <div className="flex items-center gap-1.5 p-1 rounded-full bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] w-fit max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              { id: 'all', fa: 'همه موارد', en: 'All' },
              {
                id: 'modules',
                fa: `توضیح بخش‌های سایت (${MODULE_GUIDES.length.toLocaleString('fa-IR')})`,
                en: `Site Modules (${MODULE_GUIDES.length})`,
              },
              { id: 'architecture', fa: 'ساختار کدنویسی و اتصال', en: 'Code & Architecture' },
              { id: 'commands', fa: 'دستورات ربات تلگرام', en: 'Bot Commands' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {isFa ? tab.fa : tab.en}
            </button>
          ))}
        </div>

        {/* SECTION 1: Step-by-Step Guide to ALL 8 Modules */}
        {showModules && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-500" />
                <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                  {isFa
                    ? 'توضیح مو به موی تمام بخش‌های سایت'
                    : 'Step-by-Step Guide to Every Section'}
                </h2>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                {isFa ? 'روی هر بخش کلیک کنید تا مستقیم باز شود' : 'Tap any module to launch it'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {MODULE_GUIDES.map((item) => {
                const Icon = item.icon;
                const allowed = canOpenModule(item);
                const points = isFa ? item.pointsFa : item.pointsEn;
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 flex flex-col justify-between gap-3 hover:border-indigo-500/35 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1E1E25] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-center shrink-0 text-indigo-600 dark:text-[#E6C884]">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-950 dark:text-white leading-snug">
                              {isFa ? item.titleFa : item.titleEn}
                            </h3>
                            <span className="inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                              {isFa ? item.badgeFa : item.badgeEn}
                            </span>
                          </div>
                        </div>

                        {allowed ? (
                          <button
                            type="button"
                            onClick={() => onNavigateTab(item.id)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-semibold bg-slate-900 dark:bg-[#23232B] hover:bg-indigo-600 dark:hover:bg-indigo-600 text-[#EBD090] dark:text-[#E6C884] hover:text-white border border-slate-800 dark:border-white/[0.08] transition-colors shrink-0 cursor-pointer"
                          >
                            <span>{isFa ? 'باز کردن' : 'Open'}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-[#1C1C22] text-slate-500 dark:text-[#8E8E93] border border-slate-200/70 dark:border-white/[0.06] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>{isFa ? 'مخصوص مالک' : 'Owner Only'}</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs leading-relaxed text-slate-600 dark:text-[#B4B4BC]">
                        {isFa ? item.summaryFa : item.summaryEn}
                      </p>

                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#D4D4D8]">
                        {points.map((pt, idx) => (
                          <li key={idx} className="flex items-start gap-2 leading-relaxed">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isFa ? item.botLinkFa : item.botLinkEn}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 2: Code & Unified System Architecture */}
        {showArch && (
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <Code2 className="w-4 h-4 text-indigo-500" />
              <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                {isFa
                  ? 'ساختار کدنویسی و معماری یکپارچه پروژه'
                  : 'Codebase Structure & Unified Architecture'}
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {/* Layer 1: Frontend */}
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white">
                      {isFa ? '۱. لایه رابط کاربری (Frontend)' : '1. Frontend Layer (React SPA)'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                      React 19 · Vite · TypeScript · Tailwind CSS
                    </p>
                  </div>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#D4D4D8] leading-relaxed">
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-indigo-600 dark:text-[#E6C884]">
                      src/App.tsx
                    </code>{' '}
                    {isFa
                      ? 'پوسته مرکزی، مدیریت تب‌ها، دیپ‌لینک مینی‌اپ (?tab=...)، احراز هویت تلگرام و زبان/تم.'
                      : 'App shell, tab router, Mini App deep links (?tab=...), Telegram auth, and theme/lang sync.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-indigo-600 dark:text-[#E6C884]">
                      src/components/
                    </code>{' '}
                    {isFa
                      ? 'چارت زنده (Lightweight Charts)، واچ‌لیست، پنل آلارم، تاریخچه، تنظیمات تلگرام، گزارش مالک و این راهنما.'
                      : 'TradingChart, WatchlistAnalysis, AlarmPanel, Logs, TelegramSettings, OwnerReport, and HelpGuide.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-indigo-600 dark:text-[#E6C884]">
                      src/liveCoinWatch/
                    </code>{' '}
                    {isFa
                      ? 'اسکرینر لایو کوین واچ، فیلترهای ₿ و صعودی/نزولی، و پنل API Control Center.'
                      : 'LiveCoinWatch screener, ₿/directional filters, and Admin API Control Center.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-indigo-600 dark:text-[#E6C884]">
                      src/tradeExcel/
                    </code>{' '}
                    {isFa
                      ? 'ژورنال اکسل ترید، آنالیتیکس، ماشین‌حساب ریسک، خروجی .xlsx و دکمه ارسال گزارش تلگرام.'
                      : 'Trade Excel sheets, analytics, position calculator, .xlsx I/O, and Telegram summary dispatch.'}
                  </li>
                </ul>
              </div>

              {/* Layer 2: Backend & Storage */}
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white">
                      {isFa ? '۲. لایه سرور و دیتابیس (Backend)' : '2. Server & Data Layer'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                      Express · Cloud SQL (PostgreSQL) · Workers
                    </p>
                  </div>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#D4D4D8] leading-relaxed">
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-emerald-700 dark:text-emerald-300">
                      server.ts
                    </code>{' '}
                    {isFa
                      ? 'دروازه واحد REST API برای تمام بخش‌ها، کنترل دسترسی (RBAC) و اعتبارسنجی درخواست‌ها.'
                      : 'Single unified Express API gateway with session verification, RBAC guards, and input validation.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-emerald-700 dark:text-emerald-300">
                      server/monitor.ts
                    </code>{' '}
                    {isFa
                      ? 'موتور پس‌زمینه ۲۴/۷ بررسی قیمت‌ها و کندل‌های بسته‌شده برای تریگر کردن آلارم‌ها.'
                      : '24/7 background monitor checking live prices and closed candles to trigger alerts reliably.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-emerald-700 dark:text-emerald-300">
                      server/lcwControlCenter.ts
                    </code>{' '}
                    {isFa
                      ? 'ذخیره رمزنگاری‌شده کلیدهای LiveCoinWatch، پایش اعتبار و جابه‌جایی خودکار (Failover).'
                      : 'Encrypted LiveCoinWatch API key vault, credit telemetry, and automatic failover scheduler.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-emerald-700 dark:text-emerald-300">
                      server/store.ts &amp; src/db/
                    </code>{' '}
                    {isFa
                      ? 'ذخیره‌سازی ماندگار آلارم‌ها، واچ‌لیست‌ها، تنظیمات، کاربران و لاگ‌ها.'
                      : 'Persistent storage for alarms, watchlists, drawings, preferences, users, and logs.'}
                  </li>
                </ul>
              </div>

              {/* Layer 3: Unified Telegram Bot Engine */}
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/12 text-amber-600 dark:text-[#E6C884] flex items-center justify-center">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white">
                      {isFa ? '۳. موتور یکپارچه ربات تلگرام' : '3. Unified Telegram Bot Engine'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                      Single Bot Token · WebApp InitData · PNG Charts
                    </p>
                  </div>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#D4D4D8] leading-relaxed">
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-amber-700 dark:text-[#E6C884]">
                      server/telegram.ts
                    </code>{' '}
                    {isFa
                      ? 'همه بخش‌ها به یک ربات واحد وصل هستند: پولینگ دستورات، منوی شیشه‌ای، دیپ‌لینک هر بخش و احراز هویت مینی‌اپ.'
                      : 'Connects every module to one bot: command polling, glass menus, section deep links, and WebApp auth.'}
                  </li>
                  <li>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22222A] text-amber-700 dark:text-[#E6C884]">
                      server/chartImage.ts
                    </code>{' '}
                    {isFa
                      ? 'تولید تصویر چارت واقعی (PNG) سمت سرور برای نوتیفیکیشن برخورد آلارم در تلگرام.'
                      : 'Server-side PNG candlestick renderer powering triggered alert snapshots in Telegram.'}
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {isFa ? 'اتصال با یک توکن:' : 'Single-Token Switching:'}
                    </span>{' '}
                    {isFa
                      ? 'با وارد کردن Bot Token در بخش تنظیمات تلگرام، کل پروژه بلافاصله روی ربات شما فعال می‌شود و نیازی به ویرایش کد نیست.'
                      : 'Paste your Bot Token once in Telegram Settings (or share it to configure) — every feature binds to that bot immediately.'}
                  </li>
                </ul>
              </div>
            </div>

            {/* Security & Role Footnote */}
            <div className="rounded-2xl bg-slate-100/80 dark:bg-[#101014] border border-slate-200/80 dark:border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-[#A1A1AA]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {isFa
                    ? 'کلیدهای API و توکن ربات تلگرام کاملاً سمت سرور نگهداری می‌شوند و دسترسی‌های مدیریتی با احراز هویت امضاشده تلگرام محافظت شده‌اند.'
                    : 'All API keys and the Telegram Bot Token remain strictly server-side, with admin actions protected by signed Telegram authentication.'}
                </span>
              </div>
              {authRole && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-[#1C1C22] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#E6C884]">
                  {isFa ? `نقش فعلی شما: ${authRole}` : `Current Role: ${authRole}`}
                </span>
              )}
            </div>
          </section>
        )}

        {/* SECTION 3: Telegram Bot Commands Directory */}
        {showCommands && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-indigo-500" />
                <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                  {isFa
                    ? 'لیست کامل دستورات ربات تلگرام'
                    : 'Complete Telegram Bot Command Reference'}
                </h2>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                {isFa ? 'برای کپی روی دستور کلیک کنید' : 'Click any command to copy'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {BOT_COMMANDS.map((item) => {
                const isCopied = copiedCmd === item.cmd;
                return (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => void handleCopyCommand(item.cmd)}
                    className="text-start rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] hover:border-indigo-500/40 p-3.5 flex flex-col justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <code
                        dir="ltr"
                        className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#202028] text-indigo-600 dark:text-[#E6C884] border border-slate-200/80 dark:border-white/[0.06]"
                      >
                        {item.cmd}
                      </code>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-[#8E8E93]">
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {isFa ? 'کپی شد' : 'Copied'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{isFa ? item.moduleFa : item.moduleEn}</span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-[#B4B4BC]">
                      {isFa ? item.descFa : item.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
