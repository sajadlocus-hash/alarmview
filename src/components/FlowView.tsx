import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  RefreshCw,
  Globe,
  Smartphone,
  Maximize2,
  Minimize2,
  Layers,
  Cpu,
  Coins,
  Flame,
  Network,
  Landmark,
  Server,
  Gem,
  Gamepad2,
  HelpCircle,
} from 'lucide-react';
import type { AppLanguage } from '../../shared/types';

interface FlowViewProps {
  lang?: AppLanguage;
  authHeaders?: (extra?: Record<string, string>) => Record<string, string>;
}

type MarketType = 'futures' | 'spot';
type FlowTab = 'flow' | 'advanced';
type TimeframeKey = '5m' | '15m' | '1h' | '4h' | '1d';
type SortByMode = 'flow' | 'volatility' | 'volume';
type FlowDirFilter = 'all' | 'inflow' | 'outflow';
type AdvFlowMode = 'inflow' | 'outflow';

interface BaseCoin24h {
  symbol: string;
  sector: string;
  price: number;
  changePct: number;
  volume24h: number;
  buy24h: number;
  sell24h: number;
  netFlow24h: number;
}

interface ExchangeFlowItem {
  exchange: string;
  symbol: string;
  price: number;
  changePct: number;
  volume24h: number;
  buy24h: number;
  sell24h: number;
  netFlow24h: number;
}

interface ScaledCoinFlow {
  symbol: string;
  sector: string;
  price: number;
  changePct: number;
  volume24h: number;
  totalVolume: number;
  buyVolume: number;
  sellVolume: number;
  netFlow: number;
}

interface SectorGroup {
  name: string;
  inflow: number;
  outflow: number;
  inCoins: ScaledCoinFlow[];
  outCoins: ScaledCoinFlow[];
}

// ==================== دسته‌بندی کامل و به‌روز ارزها ====================
const SECTOR_MAP: Record<string, string> = {
  // Bitcoin & PoW
  BTC: 'Bitcoin & PoW',
  LTC: 'Bitcoin & PoW',
  BCH: 'Bitcoin & PoW',
  ETC: 'Bitcoin & PoW',
  KAS: 'Bitcoin & PoW',
  XMR: 'Bitcoin & PoW',
  ZEC: 'Bitcoin & PoW',
  DASH: 'Bitcoin & PoW',
  RVN: 'Bitcoin & PoW',
  CKB: 'Bitcoin & PoW',

  // Layer 1
  ETH: 'Layer 1',
  SOL: 'Layer 1',
  BNB: 'Layer 1',
  XRP: 'Layer 1',
  ADA: 'Layer 1',
  AVAX: 'Layer 1',
  TRX: 'Layer 1',
  DOT: 'Layer 1',
  SUI: 'Layer 1',
  APT: 'Layer 1',
  TON: 'Layer 1',
  ATOM: 'Layer 1',
  ALGO: 'Layer 1',
  HBAR: 'Layer 1',
  ICP: 'Layer 1',
  VET: 'Layer 1',
  FTM: 'Layer 1',
  S: 'Layer 1',
  SEI: 'Layer 1',
  INJ: 'Layer 1',
  EGLD: 'Layer 1',
  KAVA: 'Layer 1',
  MINA: 'Layer 1',
  FLOW: 'Layer 1',
  XTZ: 'Layer 1',
  EOS: 'Layer 1',
  NEO: 'Layer 1',
  IOTA: 'Layer 1',
  BERA: 'Layer 1',
  IP: 'Layer 1',
  KAIA: 'Layer 1',
  MOVE: 'Layer 1',
  PI: 'Layer 1',

  // Layer 2
  ARB: 'Layer 2',
  OP: 'Layer 2',
  POL: 'Layer 2',
  MATIC: 'Layer 2',
  STRK: 'Layer 2',
  ZK: 'Layer 2',
  MNT: 'Layer 2',
  METIS: 'Layer 2',
  BLAST: 'Layer 2',
  SCROLL: 'Layer 2',
  TAIKO: 'Layer 2',
  LINEA: 'Layer 2',
  MODE: 'Layer 2',

  // DeFi
  LINK: 'DeFi',
  UNI: 'DeFi',
  AAVE: 'DeFi',
  ENA: 'DeFi',
  JUP: 'DeFi',
  MKR: 'DeFi',
  SKY: 'DeFi',
  CRV: 'DeFi',
  LDO: 'DeFi',
  PENDLE: 'DeFi',
  RUNE: 'DeFi',
  DYDX: 'DeFi',
  GMX: 'DeFi',
  SNX: 'DeFi',
  COMP: 'DeFi',
  CAKE: 'DeFi',
  RAY: 'DeFi',
  AERO: 'DeFi',
  MORPHO: 'DeFi',
  EIGEN: 'DeFi',
  ETHFI: 'DeFi',
  HYPE: 'DeFi',
  SUSHI: 'DeFi',
  '1INCH': 'DeFi',
  BAL: 'DeFi',
  CVX: 'DeFi',

  // AI
  NEAR: 'AI',
  FET: 'AI',
  RENDER: 'AI',
  RNDR: 'AI',
  TAO: 'AI',
  WLD: 'AI',
  ARKM: 'AI',
  VIRTUAL: 'AI',
  AI16Z: 'AI',
  AIXBT: 'AI',
  GRT: 'AI',
  AKT: 'AI',
  IO: 'AI',
  GRASS: 'AI',
  ATH: 'AI',
  PHB: 'AI',
  OCEAN: 'AI',
  AGIX: 'AI',

  // Meme
  DOGE: 'Meme',
  SHIB: 'Meme',
  PEPE: 'Meme',
  WIF: 'Meme',
  FLOKI: 'Meme',
  BONK: 'Meme',
  TRUMP: 'Meme',
  MELANIA: 'Meme',
  PENGU: 'Meme',
  POPCAT: 'Meme',
  BRETT: 'Meme',
  NEIRO: 'Meme',
  TURBO: 'Meme',
  MEME: 'Meme',
  BOME: 'Meme',
  NOT: 'Meme',
  DOGS: 'Meme',
  HMSTR: 'Meme',
  PNUT: 'Meme',
  ACT: 'Meme',
  GOAT: 'Meme',
  MOG: 'Meme',
  SPX: 'Meme',
  FARTCOIN: 'Meme',
  BABYDOGE: 'Meme',

  // Gaming
  SAND: 'Gaming',
  MANA: 'Gaming',
  AXS: 'Gaming',
  GALA: 'Gaming',
  IMX: 'Gaming',
  BEAM: 'Gaming',
  RON: 'Gaming',
  PIXEL: 'Gaming',
  PORTAL: 'Gaming',
  XAI: 'Gaming',
  ENJ: 'Gaming',
  ILV: 'Gaming',
  PRIME: 'Gaming',
  YGG: 'Gaming',
  MAGIC: 'Gaming',
  SUPER: 'Gaming',
  GMT: 'Gaming',
  ALICE: 'Gaming',
  TLM: 'Gaming',
  SLP: 'Gaming',
  BIGTIME: 'Gaming',
  MAVIA: 'Gaming',
  MYRIA: 'Gaming',
  ACE: 'Gaming',
  VOXEL: 'Gaming',
  GHST: 'Gaming',
  HIGH: 'Gaming',
  DAR: 'Gaming',
  COMBO: 'Gaming',
  WAXP: 'Gaming',
  CHZ: 'Gaming',

  // Infrastructure
  FIL: 'Infrastructure',
  AR: 'Infrastructure',
  PYTH: 'Infrastructure',
  TIA: 'Infrastructure',
  W: 'Infrastructure',
  ZRO: 'Infrastructure',
  AXL: 'Infrastructure',
  STG: 'Infrastructure',
  ENS: 'Infrastructure',
  QNT: 'Infrastructure',
  THETA: 'Infrastructure',
  ANKR: 'Infrastructure',
  API3: 'Infrastructure',
  BAND: 'Infrastructure',
  UMA: 'Infrastructure',
  ALT: 'Infrastructure',
  OMNI: 'Infrastructure',

  // Exchange
  OKB: 'Exchange',
  CRO: 'Exchange',
  KCS: 'Exchange',
  GT: 'Exchange',
  MX: 'Exchange',
  WOO: 'Exchange',

  // RWA & Gold
  ONDO: 'RWA & Gold',
  OM: 'RWA & Gold',
  PAXG: 'RWA & Gold',
  XAUT: 'RWA & Gold',
  RSR: 'RWA & Gold',
  CFG: 'RWA & Gold',
  POLYX: 'RWA & Gold',
  TRU: 'RWA & Gold',
};

const ALL_SECTOR_NAMES = [
  'Bitcoin & PoW',
  'Layer 1',
  'Layer 2',
  'DeFi',
  'AI',
  'Meme',
  'Gaming',
  'Infrastructure',
  'Exchange',
  'RWA & Gold',
  'Other',
];

const EXCLUDED_SYMBOLS = new Set([
  'USDT', 'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'EUR', 'AEUR', 'EURI',
  'USDE', 'PYUSD', 'USTC', 'USDD', 'WBTC', 'STETH', 'WETH', 'CBETH', 'BETH',
]);

const TIMEFRAME_SCALES: Record<TimeframeKey, number> = {
  '5m': 0.012,
  '15m': 0.03,
  '1h': 0.1,
  '4h': 0.32,
  '1d': 1,
};

// ==================== تصاویر رسمی و به‌روز ارزها (HD CoinGecko CDN) ====================
const COINGECKO_LOGOS: Record<string, string> = {
  BTC: 'https://assets.coingecko.com/coins/images/1/large/bitcoin.png',
  ETH: 'https://assets.coingecko.com/coins/images/279/large/ethereum.png',
  BNB: 'https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
  SOL: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
  XRP: 'https://assets.coingecko.com/coins/images/44/large/xrp-symbol-white-128.png',
  DOGE: 'https://assets.coingecko.com/coins/images/5/large/dogecoin.png',
  ADA: 'https://assets.coingecko.com/coins/images/975/large/cardano.png',
  TRX: 'https://assets.coingecko.com/coins/images/1094/large/tron-logo.png',
  AVAX: 'https://assets.coingecko.com/coins/images/12559/large/Avalanche_Circle_RedWhite_Trans.png',
  SHIB: 'https://assets.coingecko.com/coins/images/11939/large/shiba.png',
  TON: 'https://assets.coingecko.com/coins/images/17980/large/ton_symbol.png',
  LINK: 'https://assets.coingecko.com/coins/images/877/large/chainlink-new-logo.png',
  DOT: 'https://assets.coingecko.com/coins/images/12171/large/polkadot.png',
  SUI: 'https://assets.coingecko.com/coins/images/26375/large/sui-ocean-square.png',
  PEPE: 'https://assets.coingecko.com/coins/images/29850/large/pepe-token.jpeg',
  NEAR: 'https://assets.coingecko.com/coins/images/10365/large/near.jpg',
  LTC: 'https://assets.coingecko.com/coins/images/2/large/litecoin.png',
  BCH: 'https://assets.coingecko.com/coins/images/780/large/bitcoin-cash-circle.png',
  APT: 'https://assets.coingecko.com/coins/images/26455/large/aptos_round.png',
  UNI: 'https://assets.coingecko.com/coins/images/12504/large/uni.jpg',
  ICP: 'https://assets.coingecko.com/coins/images/14495/large/Internet_Computer_logo.png',
  ETC: 'https://assets.coingecko.com/coins/images/453/large/ethereum-classic-logo.png',
  POL: 'https://assets.coingecko.com/coins/images/4713/large/polygon.png',
  MATIC: 'https://assets.coingecko.com/coins/images/4713/large/polygon.png',
  RENDER: 'https://assets.coingecko.com/coins/images/11636/large/rndr.png',
  FET: 'https://assets.coingecko.com/coins/images/5681/large/Fetch.jpg',
  TAO: 'https://assets.coingecko.com/coins/images/28452/large/ARUsPeNQ_400x400.jpeg',
  HBAR: 'https://assets.coingecko.com/coins/images/3688/large/hbar.png',
  XLM: 'https://assets.coingecko.com/coins/images/100/large/Stellar_symbol_black_RGB.png',
  ATOM: 'https://assets.coingecko.com/coins/images/1481/large/cosmos_hub.png',
  ARB: 'https://assets.coingecko.com/coins/images/16547/large/arb.jpg',
  OP: 'https://assets.coingecko.com/coins/images/25244/large/Optimism.png',
  FIL: 'https://assets.coingecko.com/coins/images/12817/large/filecoin.png',
  VET: 'https://assets.coingecko.com/coins/images/1167/large/VET_Token_Icon.png',
  INJ: 'https://assets.coingecko.com/coins/images/12882/large/Secondary_Symbol.png',
  IMX: 'https://assets.coingecko.com/coins/images/17233/large/immutableX-symbol-BLK-RGB.png',
  KAS: 'https://assets.coingecko.com/coins/images/25751/large/kaspa-icon-exchanges.png',
  WIF: 'https://assets.coingecko.com/coins/images/33566/large/dogwifhat.jpg',
  BONK: 'https://assets.coingecko.com/coins/images/28600/large/bonk.jpg',
  FLOKI: 'https://assets.coingecko.com/coins/images/16746/large/PNG_image.png',
  AAVE: 'https://assets.coingecko.com/coins/images/12645/large/AAVE.png',
  ENA: 'https://assets.coingecko.com/coins/images/36530/large/ethena.png',
  ONDO: 'https://assets.coingecko.com/coins/images/26580/large/ONDO.png',
  JUP: 'https://assets.coingecko.com/coins/images/34188/large/jup.png',
  TIA: 'https://assets.coingecko.com/coins/images/31967/large/tia.jpg',
  SEI: 'https://assets.coingecko.com/coins/images/28205/large/Sei_Logo_-_Transparent.png',
  STRK: 'https://assets.coingecko.com/coins/images/26433/large/starknet.png',
  ZK: 'https://assets.coingecko.com/coins/images/38043/large/ZKTokenBlack.png',
  STX: 'https://assets.coingecko.com/coins/images/2069/large/Stacks_logo_full.png',
  GRT: 'https://assets.coingecko.com/coins/images/13397/large/Graph_Token.png',
  ALGO: 'https://assets.coingecko.com/coins/images/4380/large/download.png',
  RUNE: 'https://assets.coingecko.com/coins/images/6595/large/Rune200x200.png',
  LDO: 'https://assets.coingecko.com/coins/images/13573/large/Lido_DAO.png',
  CRV: 'https://assets.coingecko.com/coins/images/12124/large/Curve.png',
  MKR: 'https://assets.coingecko.com/coins/images/1364/large/Mark_Maker.png',
  PENDLE: 'https://assets.coingecko.com/coins/images/15069/large/Pendle_Logo_Normal-03.png',
  PYTH: 'https://assets.coingecko.com/coins/images/31924/large/pyth.png',
  WLD: 'https://assets.coingecko.com/coins/images/31069/large/worldcoin.jpeg',
  ARKM: 'https://assets.coingecko.com/coins/images/30929/large/Arkham_Logo_CG.png',
  TRUMP: 'https://assets.coingecko.com/coins/images/53746/large/trump.png',
  PENGU: 'https://assets.coingecko.com/coins/images/52622/large/PUDGY_PENGUINS_PENGU_PFP.png',
  HYPE: 'https://assets.coingecko.com/coins/images/50882/large/hyperliquid.jpg',
  VIRTUAL: 'https://assets.coingecko.com/coins/images/34057/large/LOGOMARK.png',
  S: 'https://assets.coingecko.com/coins/images/38108/large/200x200_Sonic_Logo.png',
  FTM: 'https://assets.coingecko.com/coins/images/4001/large/Fantom_round.png',
  BERA: 'https://assets.coingecko.com/coins/images/25235/large/BERA.png',
  IP: 'https://assets.coingecko.com/coins/images/54035/large/Transparent_bg.png',
  KAIA: 'https://assets.coingecko.com/coins/images/39901/large/Kaia.png',
  MOVE: 'https://assets.coingecko.com/coins/images/39345/large/movement-testnet-token.png',
  SAND: 'https://assets.coingecko.com/coins/images/12129/large/sandbox_logo.jpg',
  MANA: 'https://assets.coingecko.com/coins/images/878/large/decentraland-mana.png',
  AXS: 'https://assets.coingecko.com/coins/images/13029/large/axie_infinity_logo.png',
  GALA: 'https://assets.coingecko.com/coins/images/12493/large/GALA_token_image_-_200PNG.png',
  BEAM: 'https://assets.coingecko.com/coins/images/32417/large/chain-logo.png',
  RON: 'https://assets.coingecko.com/coins/images/20009/large/ronin.jpg',
  PIXEL: 'https://assets.coingecko.com/coins/images/35100/large/pixel-icon.png',
  ENJ: 'https://assets.coingecko.com/coins/images/1102/large/enjin-coin-logo.png',
  ILV: 'https://assets.coingecko.com/coins/images/14468/large/logo-200x200.png',
  PRIME: 'https://assets.coingecko.com/coins/images/29053/large/PRIMELOGO.png',
  YGG: 'https://assets.coingecko.com/coins/images/17358/large/le1nzlO6_400x400.jpg',
  GMT: 'https://assets.coingecko.com/coins/images/23597/large/gmt.png',
  CHZ: 'https://assets.coingecko.com/coins/images/8834/large/CHZ_Token_updated.png',
  CAKE: 'https://assets.coingecko.com/coins/images/12632/large/pancakeswap-cake-logo_%281%29.png',
  RAY: 'https://assets.coingecko.com/coins/images/13928/large/PSigc4ie_400x400.jpg',
  DYDX: 'https://assets.coingecko.com/coins/images/17500/large/hjnIm9bV.jpg',
  SNX: 'https://assets.coingecko.com/coins/images/3406/large/SNX.png',
  COMP: 'https://assets.coingecko.com/coins/images/10775/large/COMP.png',
  ENS: 'https://assets.coingecko.com/coins/images/19785/large/acatxTm8_400x400.jpg',
  QNT: 'https://assets.coingecko.com/coins/images/3370/large/5ZOu7brX_400x400.jpg',
  THETA: 'https://assets.coingecko.com/coins/images/2538/large/theta-token-logo.png',
  AR: 'https://assets.coingecko.com/coins/images/4343/large/oRt6SiEN_400x400.jpg',
  NOT: 'https://assets.coingecko.com/coins/images/33453/large/rFmTh942_400x400.jpg',
  DOGS: 'https://assets.coingecko.com/coins/images/39699/large/dogs_logo_200x200.png',
  HMSTR: 'https://assets.coingecko.com/coins/images/39102/large/hamster-removebg-preview.png',
  POPCAT: 'https://assets.coingecko.com/coins/images/33760/large/image.jpg',
  BRETT: 'https://assets.coingecko.com/coins/images/35529/large/1000050750.png',
  BOME: 'https://assets.coingecko.com/coins/images/36071/large/bome.png',
  MEME: 'https://assets.coingecko.com/coins/images/32528/large/memecoin_%282%29.png',
  TURBO: 'https://assets.coingecko.com/coins/images/30117/large/TurboMark-QL_200.png',
  NEIRO: 'https://assets.coingecko.com/coins/images/39488/large/neiro.jpg',
  PNUT: 'https://assets.coingecko.com/coins/images/51301/large/Peanut_the_Squirrel.png',
  OM: 'https://assets.coingecko.com/coins/images/12151/large/OM_Token.png',
  PAXG: 'https://assets.coingecko.com/coins/images/9519/large/paxgold.png',
  ZEC: 'https://assets.coingecko.com/coins/images/486/large/circle-zcash-color.png',
  XMR: 'https://assets.coingecko.com/coins/images/69/large/monero_logo.png',
  CKB: 'https://assets.coingecko.com/coins/images/9566/large/Nervos_White.png',
  EIGEN: 'https://assets.coingecko.com/coins/images/37441/large/eigen.jpg',
  ETHFI: 'https://assets.coingecko.com/coins/images/35958/large/etherfi.jpeg',
  MORPHO: 'https://assets.coingecko.com/coins/images/29837/large/Morpho-token-icon.png',
  ZRO: 'https://assets.coingecko.com/coins/images/28206/large/ftxG9_TJ_400x400.jpeg',
  W: 'https://assets.coingecko.com/coins/images/35087/large/womrhole_logo_full_color_rgb_2000px_72ppi_fb766ac85a.png',
};

// کش درون‌حافظه‌ای برای جلوگیری از تلاش مجدد روی URLهای خطادار لوگو
const FAILED_LOGO_URLS = new Set<string>();

const AVATAR_PALETTE = [
  'from-indigo-500 to-purple-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-sky-500 to-blue-600',
  'from-rose-500 to-pink-600',
  'from-violet-500 to-fuchsia-600',
];

// ==================== کامپوننت آواتار فوق‌سریع با کش خطا ====================
const CoinAvatar = React.memo(function CoinAvatar({ symbol }: { symbol: string }) {
  const sym = (symbol || '').toUpperCase().replace(/^1000/, '');
  const lower = sym.toLowerCase();

  const sources = useMemo(() => {
    const raw: string[] = [];
    if (COINGECKO_LOGOS[sym]) raw.push(COINGECKO_LOGOS[sym]);
    raw.push(`https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${lower}.png`);
    raw.push(`https://assets.coincap.io/assets/icons/${lower}@2x.png`);
    return raw.filter((url) => !FAILED_LOGO_URLS.has(url));
  }, [sym, lower]);

  const [srcIdx, setSrcIdx] = useState(0);

  useEffect(() => {
    setSrcIdx(0);
  }, [sym]);

  const colorGrad = AVATAR_PALETTE[(sym.charCodeAt(0) || 0) % AVATAR_PALETTE.length];
  const currentUrl = sources[srcIdx];

  if (!currentUrl) {
    return (
      <div
        className={`w-11 h-11 text-[11px] rounded-full bg-gradient-to-br ${colorGrad} flex items-center justify-center font-black text-white tracking-tight shrink-0 shadow-inner`}
      >
        {sym.slice(0, 4)}
      </div>
    );
  }

  return (
    <img
      src={currentUrl}
      alt={sym}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        FAILED_LOGO_URLS.add(currentUrl);
        setSrcIdx((prev) => prev + 1);
      }}
      className="w-11 h-11 rounded-full object-cover bg-slate-900 shrink-0"
    />
  );
});

// ==================== کامپوننت فلش منحنی بهینه ====================
const FLOW_PATH_D = 'M 32 2 C 32 26, 22 36, 22 54 C 22 68, 32 76, 32 88';

const FlowCurveArrow = React.memo(function FlowCurveArrow({
  direction = 'outflow',
  weight = 0.5,
}: {
  direction?: 'inflow' | 'outflow';
  weight?: number;
}) {
  const clamped = Math.max(0.22, Math.min(1, weight || 0.35));
  const strokeWidth = 3.5 + clamped * 10.5;
  const headWidth = Math.max(7.5, strokeWidth * 0.85);
  const headPoints = `${32 - headWidth},84 ${32 + headWidth},84 32,96`;
  const isOut = direction === 'outflow';

  return (
    <svg
      width="64"
      height="78"
      viewBox="0 0 64 98"
      className="overflow-visible shrink-0 select-none"
    >
      <path
        d={FLOW_PATH_D}
        fill="none"
        stroke={isOut ? 'url(#shared-flow-grad-outflow)' : 'url(#shared-flow-grad-inflow)'}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <path
        d={FLOW_PATH_D}
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth={Math.max(1.8, strokeWidth * 0.26)}
        strokeDasharray="4 10"
        strokeLinecap="round"
        className="flow-dash-anim"
      />
      <polygon points={headPoints} fill={isOut ? '#6366f1' : '#22c55e'} />
    </svg>
  );
});

// ==================== توابع کمکی فرمت اعداد و تبدیل داده‌های صرافی ====================
const formatMoney = (num: number): string => {
  const abs = Math.abs(num || 0);
  if (abs >= 1e12) return `${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(abs / 1e3).toFixed(1)}K`;
  return abs.toFixed(0);
};

const formatSignedMoney = (num: number): string => {
  if (!num || Math.abs(num) < 1) return '0';
  return `${num > 0 ? '+' : '-'}${formatMoney(num)}`;
};

const cleanSymbol = (s: string): string => (s || '').replace(/^1000/, '');

const computeBaseFlow = (
  exchange: string,
  sym: string,
  price: number,
  vol24: number,
  chg: number,
): ExchangeFlowItem => {
  const p = Math.max(-0.42, Math.min(0.42, Math.tanh(chg / 7) * 0.35));
  const buy24 = vol24 * (0.5 + p);
  const sell24 = vol24 - buy24;
  return {
    exchange,
    symbol: sym,
    price,
    changePct: chg,
    volume24h: vol24,
    buy24h: buy24,
    sell24h: sell24,
    netFlow24h: buy24 - sell24,
  };
};

// کش درون‌حافظه‌ای برای تغییر فوری بین بازارها و تایم‌فریم‌ها
const MARKET_DATA_CACHE = new Map<MarketType, BaseCoin24h[]>();

// ==================== کامپوننت اصلی داشبورد Flow ====================
export default function FlowView({ lang: appLang = 'fa', authHeaders }: FlowViewProps) {
  const [lang, setLang] = useState<AppLanguage>(appLang);
  useEffect(() => {
    setLang(appLang);
  }, [appLang]);
  const isRtl = lang === 'fa';

  const [mobileView, setMobileView] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // تب‌های اصلی: flow | advanced
  const [activeTab, setActiveTab] = useState<FlowTab>('flow');

  // انتخاب بازار (futures یا spot)
  const [marketType, setMarketType] = useState<MarketType>('futures');

  // فیلترهای نقشه جریان نقدینگی (Flow)
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1d');
  const [sortBy, setSortBy] = useState<SortByMode>('flow');
  const [flowDirFilter, setFlowDirFilter] = useState<FlowDirFilter>('all');

  // وضعیت‌های تب ادونس (Advanced)
  const [advFlowMode, setAdvFlowMode] = useState<AdvFlowMode>('inflow');
  const [selectedSector, setSelectedSector] = useState<string | null>(null);

  // داده‌های خام ۲۴ ساعته بازار
  const [rawCoins24h, setRawCoins24h] = useState<BaseCoin24h[]>(
    () => MARKET_DATA_CACHE.get('futures') || [],
  );
  const [loading, setLoading] = useState<boolean>(() => !MARKET_DATA_CACHE.has('futures'));
  const [refreshTick, setRefreshTick] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // همگام‌سازی وضعیت دکمه تمام‌صفحه با کلید ESC مرورگر
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const tfScale = TIMEFRAME_SCALES[timeframe] || 1;

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // دریافت داده‌های زنده با کنترل دقیق AbortController
  useEffect(() => {
    const masterController = new AbortController();
    const { signal } = masterController;

    const cached = MARKET_DATA_CACHE.get(marketType);
    if (cached) {
      setRawCoins24h(cached);
    }

    const fetchWithIsolatedTimeout = async (
      url: string,
      timeoutMs = 5000,
      headers?: Record<string, string>,
    ) => {
      const localCtrl = new AbortController();
      const onMasterAbort = () => localCtrl.abort();
      signal.addEventListener('abort', onMasterAbort, { once: true });
      const timer = setTimeout(() => localCtrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: localCtrl.signal, headers });
        return res;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', onMasterAbort);
      }
    };

    const loadMarketData = async () => {
      if (!mountedRef.current) return;
      setLoading(true);

      // ۱) تلاش سریع از API سرور داخلی (Bybit + Binance + OKX تجمیع‌شده)
      try {
        const headers = authHeaders ? authHeaders() : undefined;
        const cfRes = await fetchWithIsolatedTimeout(
          `/api/flow?tf=1d&markets=${marketType}&exchanges=binance,bybit,okx`,
          5000,
          headers,
        );
        if (cfRes.ok) {
          const cfJson = (await cfRes.json()) as {
            coins?: Array<{
              symbol: string;
              price?: number;
              changePct?: number;
              volume24h?: number;
              totalVolume?: number;
              buyVolume?: number;
              sellVolume?: number;
              netFlow?: number;
            }>;
          };
          if (
            Array.isArray(cfJson?.coins) &&
            cfJson.coins.length > 0 &&
            mountedRef.current &&
            !signal.aborted
          ) {
            const normalized: BaseCoin24h[] = cfJson.coins.map((c) => ({
              symbol: c.symbol,
              sector: SECTOR_MAP[c.symbol] || 'Other',
              price: c.price || 0,
              changePct: c.changePct || 0,
              volume24h: c.volume24h || c.totalVolume || 0,
              buy24h: c.buyVolume || 0,
              sell24h: c.sellVolume || 0,
              netFlow24h: c.netFlow || 0,
            }));
            MARKET_DATA_CACHE.set(marketType, normalized);
            setRawCoins24h(normalized);
            setLoading(false);
            return;
          }
        }
      } catch {
        // ادامه با دریافت مستقیم موازی از صرافی‌ها
      }

      // ۲) دریافت موازی و مستقل از Bybit، Binance و OKX
      const fetchBybit = async (): Promise<ExchangeFlowItem[]> => {
        try {
          const cat = marketType === 'futures' ? 'linear' : 'spot';
          const r = await fetchWithIsolatedTimeout(
            `https://api.bybit.com/v5/market/tickers?category=${cat}`,
            6000,
          );
          if (!r.ok) return [];
          const j = (await r.json()) as {
            result?: {
              list?: Array<{
                symbol?: string;
                turnover24h?: string;
                price24hPcnt?: string;
                lastPrice?: string;
              }>;
            };
          };
          const list = j?.result?.list || [];
          const out: ExchangeFlowItem[] = [];
          for (let i = 0; i < list.length; i += 1) {
            const x = list[i];
            if (!x.symbol || !x.symbol.endsWith('USDT')) continue;
            const sym = cleanSymbol(x.symbol.slice(0, -4));
            if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
            const vol24 = Number.parseFloat(x.turnover24h ?? '') || 0;
            if (vol24 < 100000) continue;
            const chg = (Number.parseFloat(x.price24hPcnt ?? '') || 0) * 100;
            out.push(computeBaseFlow('Bybit', sym, Number.parseFloat(x.lastPrice ?? '') || 0, vol24, chg));
          }
          return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 180);
        } catch {
          return [];
        }
      };

      const fetchBinance = async (): Promise<ExchangeFlowItem[]> => {
        try {
          const endpoint =
            marketType === 'futures'
              ? 'https://fapi.binance.com/fapi/v1/ticker/24hr'
              : 'https://data-api.binance.vision/api/v3/ticker/24hr';
          const r = await fetchWithIsolatedTimeout(endpoint, 6000);
          if (!r.ok) return [];
          const arr = (await r.json()) as Array<{
            symbol?: string;
            quoteVolume?: string;
            priceChangePercent?: string;
            lastPrice?: string;
          }>;
          if (!Array.isArray(arr)) return [];
          const out: ExchangeFlowItem[] = [];
          for (let i = 0; i < arr.length; i += 1) {
            const x = arr[i];
            if (!x.symbol || !x.symbol.endsWith('USDT')) continue;
            const sym = cleanSymbol(x.symbol.slice(0, -4));
            if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
            const vol24 = Number.parseFloat(x.quoteVolume ?? '') || 0;
            if (vol24 < 100000) continue;
            const chg = Number.parseFloat(x.priceChangePercent ?? '') || 0;
            out.push(computeBaseFlow('Binance', sym, Number.parseFloat(x.lastPrice ?? '') || 0, vol24, chg));
          }
          return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 180);
        } catch {
          return [];
        }
      };

      const fetchOKX = async (): Promise<ExchangeFlowItem[]> => {
        try {
          const inst = marketType === 'futures' ? 'SWAP' : 'SPOT';
          const suf = marketType === 'futures' ? '-USDT-SWAP' : '-USDT';
          const r = await fetchWithIsolatedTimeout(
            `https://www.okx.com/api/v5/market/tickers?instType=${inst}`,
            6000,
          );
          if (!r.ok) return [];
          const j = (await r.json()) as {
            data?: Array<{
              instId?: string;
              last?: string;
              volCcy24h?: string;
              open24h?: string;
            }>;
          };
          const data = j?.data || [];
          const out: ExchangeFlowItem[] = [];
          for (let i = 0; i < data.length; i += 1) {
            const x = data[i];
            if (!x.instId || !x.instId.endsWith(suf)) continue;
            const sym = cleanSymbol(x.instId.slice(0, -suf.length));
            if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
            const last = Number.parseFloat(x.last ?? '') || 0;
            const volCcy = Number.parseFloat(x.volCcy24h ?? '') || 0;
            const vol24 = marketType === 'futures' ? volCcy * last : volCcy;
            if (vol24 < 100000) continue;
            const open = Number.parseFloat(x.open24h ?? '') || last || 1;
            const chg = open > 0 ? ((last - open) / open) * 100 : 0;
            out.push(computeBaseFlow('OKX', sym, last, vol24, chg));
          }
          return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 140);
        } catch {
          return [];
        }
      };

      const mergeAndCommit = (lists: ExchangeFlowItem[][], isFinal = false) => {
        if (!mountedRef.current || signal.aborted) return;
        const merged = new Map<
          string,
          {
            symbol: string;
            sector: string;
            price: number;
            chgSum: number;
            wSum: number;
            volume24h: number;
            buy24h: number;
            sell24h: number;
            netFlow24h: number;
          }
        >();
        for (const list of lists) {
          for (let i = 0; i < list.length; i += 1) {
            const item = list[i];
            const prev = merged.get(item.symbol);
            if (!prev) {
              merged.set(item.symbol, {
                symbol: item.symbol,
                sector: SECTOR_MAP[item.symbol] || 'Other',
                price: item.price,
                chgSum: item.changePct * (item.volume24h || 1),
                wSum: item.volume24h || 1,
                volume24h: item.volume24h,
                buy24h: item.buy24h,
                sell24h: item.sell24h,
                netFlow24h: item.netFlow24h,
              });
            } else {
              prev.volume24h += item.volume24h;
              prev.buy24h += item.buy24h;
              prev.sell24h += item.sell24h;
              prev.netFlow24h += item.netFlow24h;
              prev.chgSum += item.changePct * (item.volume24h || 1);
              prev.wSum += item.volume24h || 1;
              if (item.exchange === 'Binance' || !prev.price) prev.price = item.price;
            }
          }
        }

        const finalCoins: BaseCoin24h[] = Array.from(merged.values())
          .map((c) => ({
            symbol: c.symbol,
            sector: c.sector,
            price: c.price,
            changePct: c.wSum > 0 ? c.chgSum / c.wSum : 0,
            volume24h: c.volume24h,
            buy24h: c.buy24h,
            sell24h: c.sell24h,
            netFlow24h: c.netFlow24h,
          }))
          .sort((a, b) => b.volume24h - a.volume24h)
          .slice(0, 220);

        if (finalCoins.length > 0) {
          MARKET_DATA_CACHE.set(marketType, finalCoins);
          setRawCoins24h(finalCoins);
        }
        if (isFinal) {
          setLoading(false);
        }
      };

      const resultsSoFar: ExchangeFlowItem[][] = [];
      let firstPainted = false;

      const wrapFast = (promise: Promise<ExchangeFlowItem[]>) =>
        promise.then((res) => {
          if (res.length > 0) {
            resultsSoFar.push(res);
            if (!firstPainted && !MARKET_DATA_CACHE.has(marketType)) {
              firstPainted = true;
              mergeAndCommit(resultsSoFar, false);
            }
          }
          return res;
        });

      const allLists = await Promise.all([
        wrapFast(fetchBybit()),
        wrapFast(fetchBinance()),
        wrapFast(fetchOKX()),
      ]);

      mergeAndCommit(allLists, true);
    };

    void loadMarketData();
    const interval = window.setInterval(() => {
      if (!document.hidden) void loadMarketData();
    }, 20000);
    return () => {
      masterController.abort();
      window.clearInterval(interval);
    };
  }, [authHeaders, marketType, refreshTick]);

  // اعمال فوری مقیاس تایم‌فریم روی داده‌های کش‌شده
  const coins = useMemo<ScaledCoinFlow[]>(() => {
    return rawCoins24h.map((c) => ({
      symbol: c.symbol,
      sector: c.sector,
      price: c.price,
      changePct: c.changePct,
      volume24h: c.volume24h,
      totalVolume: c.volume24h * tfScale,
      buyVolume: c.buy24h * tfScale,
      sellVolume: c.sell24h * tfScale,
      netFlow: c.netFlow24h * tfScale,
    }));
  }, [rawCoins24h, tfScale]);

  // آمار کلی بازار در تایم‌فریم انتخابی
  const marketStats = useMemo(() => {
    let inflowTotal = 0;
    let outflowTotal = 0;

    for (let i = 0; i < coins.length; i += 1) {
      const nf = coins[i].netFlow;
      if (nf >= 0) {
        inflowTotal += nf;
      } else {
        outflowTotal += -nf;
      }
    }

    return {
      inflowTotal,
      outflowTotal,
      netFlow: inflowTotal - outflowTotal,
    };
  }, [coins]);

  // ارزهای نمایشی در نقشه جریان نقدینگی (Flow Map - 30 ارز بالا و 30 ارز پایین)
  const { mapTopOutflows, mapBottomInflows, maxTopFlow, maxBottomFlow } = useMemo(() => {
    const sortFn = (a: ScaledCoinFlow, b: ScaledCoinFlow) => {
      if (sortBy === 'volatility') return Math.abs(b.changePct) - Math.abs(a.changePct);
      if (sortBy === 'volume') return b.totalVolume - a.totalVolume;
      return Math.abs(b.netFlow) - Math.abs(a.netFlow);
    };

    let topList: ScaledCoinFlow[] = [];
    let bottomList: ScaledCoinFlow[] = [];

    if (flowDirFilter === 'inflow') {
      const posCoins = coins.filter((c) => c.netFlow >= 0).sort(sortFn);
      topList = posCoins.slice(30, 60);
      bottomList = posCoins.slice(0, 30);
    } else if (flowDirFilter === 'outflow') {
      const negCoins = coins.filter((c) => c.netFlow < 0).sort(sortFn);
      topList = negCoins.slice(0, 30);
      bottomList = negCoins.slice(30, 60);
    } else {
      topList = coins.filter((c) => c.netFlow < 0).sort(sortFn).slice(0, 30);
      bottomList = coins.filter((c) => c.netFlow >= 0).sort(sortFn).slice(0, 30);
    }

    const maxTop = Math.max(1, ...topList.map((x) => Math.abs(x.netFlow) || 0));
    const maxBot = Math.max(1, ...bottomList.map((x) => Math.abs(x.netFlow) || 0));

    return {
      mapTopOutflows: topList,
      mapBottomInflows: bottomList,
      maxTopFlow: maxTop,
      maxBottomFlow: maxBot,
    };
  }, [coins, sortBy, flowDirFilter]);

  // داده‌های دسته‌بندی‌ها برای بخش ادونس
  const { sectorData, maxSectorAmount } = useMemo(() => {
    const groups = new Map<string, SectorGroup>();
    ALL_SECTOR_NAMES.forEach((name) => {
      groups.set(name, {
        name,
        inflow: 0,
        outflow: 0,
        inCoins: [],
        outCoins: [],
      });
    });

    for (let i = 0; i < coins.length; i += 1) {
      const c = coins[i];
      const sec = groups.get(c.sector) ?? groups.get('Other')!;
      if (c.netFlow >= 0) {
        sec.inflow += c.netFlow;
        sec.inCoins.push(c);
      } else {
        sec.outflow += Math.abs(c.netFlow);
        sec.outCoins.push(c);
      }
    }

    const list = Array.from(groups.values()).map((g) => {
      g.inCoins.sort((a, b) => b.netFlow - a.netFlow);
      g.outCoins.sort((a, b) => a.netFlow - b.netFlow);
      return g;
    });

    list.sort((a, b) => (advFlowMode === 'inflow' ? b.inflow - a.inflow : b.outflow - a.outflow));
    const maxAmt = Math.max(
      1,
      ...list.map((s) => (advFlowMode === 'inflow' ? s.inflow : s.outflow)),
    );

    return { sectorData: list, maxSectorAmount: maxAmt };
  }, [coins, advFlowMode]);

  const getSectorIcon = (name: string) => {
    switch (name) {
      case 'Bitcoin & PoW':
        return <Coins className="w-5 h-5" />;
      case 'Layer 1':
        return <Layers className="w-5 h-5" />;
      case 'Layer 2':
        return <Network className="w-5 h-5" />;
      case 'DeFi':
        return <Landmark className="w-5 h-5" />;
      case 'AI':
        return <Cpu className="w-5 h-5" />;
      case 'Meme':
        return <Flame className="w-5 h-5" />;
      case 'Gaming':
        return <Gamepad2 className="w-5 h-5" />;
      case 'Infrastructure':
        return <Server className="w-5 h-5" />;
      case 'Exchange':
        return <Coins className="w-5 h-5" />;
      case 'RWA & Gold':
        return <Gem className="w-5 h-5" />;
      default:
        return <HelpCircle className="w-5 h-5" />;
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex-1 bg-[#080a0f] text-slate-100 font-sans pb-8 selection:bg-indigo-500 selection:text-white"
    >
      {/* گرادینت‌های اشتراکی SVG و انیمیشن حرکت نقاط */}
      <svg width="0" height="0" className="absolute pointer-events-none">
        <defs>
          <linearGradient id="shared-flow-grad-outflow" x1="32" y1="0" x2="32" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="50%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
          <linearGradient id="shared-flow-grad-inflow" x1="32" y1="0" x2="32" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="50%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#22c55e" />
          </linearGradient>
        </defs>
      </svg>

      <style>{`
        @keyframes flowDash {
          to {
            stroke-dashoffset: -28;
          }
        }
        .flow-dash-anim {
          animation: flowDash 1.1s linear infinite;
        }
      `}</style>

      {/* کانتینر اصلی */}
      <div
        className={`mx-auto transition-all duration-300 px-3 pt-3 space-y-3 ${
          mobileView
            ? 'max-w-[430px] border-x border-slate-800/80 min-h-[calc(100dvh-130px)] bg-[#0a0d14] shadow-2xl'
            : 'max-w-[1440px]'
        }`}
      >
        {/* ==================== نوار ابزار بالایی ==================== */}
        <div className="w-full bg-[#10141f] border border-slate-800/90 rounded-full px-2 py-1.5 flex items-center justify-between gap-1.5">
          {/* دکمه تغییر زبان + دکمه بروزرسانی */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-bold text-slate-200 hover:bg-slate-800 transition shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-slate-400" />
              <span>{lang === 'fa' ? 'EN' : 'FA'}</span>
            </button>

            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              title={isRtl ? 'بروزرسانی' : 'Refresh'}
              aria-label={isRtl ? 'بروزرسانی' : 'Refresh'}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-200 hover:bg-slate-800 border border-slate-700/70 transition shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
            </button>
          </div>

          {/* دکمه حالت موبایل */}
          <button
            type="button"
            onClick={() => setMobileView((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-bold transition shrink-0 cursor-pointer ${
              mobileView
                ? 'bg-[#252b3d] text-white border border-slate-600/60'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-slate-400" />
            <span>{isRtl ? 'حالت موبایل' : 'Mobile View'}</span>
          </button>

          {/* دکمه تمام صفحه */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-bold text-slate-300 hover:bg-slate-800 transition shrink-0 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{isRtl ? 'تمام‌صفحه' : 'Fullscreen'}</span>
          </button>
        </div>

        {/* ==================== ردیف انتخاب بازار (فیوچرز / اسپات) و تب‌های اصلی (Flow / ادونس) ==================== */}
        <div className="w-full flex items-center justify-between gap-1.5 sm:gap-2">
          {/* دکمه کپسولی انتخاب بازار */}
          <div className="flex-1 min-w-0 sm:flex-none sm:w-56 flex items-center bg-[#10141f] border border-slate-800/90 rounded-full p-1">
            <button
              type="button"
              onClick={() => setMarketType('futures')}
              className={`flex-1 min-w-0 px-2 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-black transition text-center whitespace-nowrap cursor-pointer ${
                marketType === 'futures'
                  ? 'bg-[#635bff] text-white shadow-md shadow-indigo-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isRtl ? 'فیوچرز' : 'Futures'}
            </button>
            <button
              type="button"
              onClick={() => setMarketType('spot')}
              className={`flex-1 min-w-0 px-2 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-black transition text-center whitespace-nowrap cursor-pointer ${
                marketType === 'spot'
                  ? 'bg-[#635bff] text-white shadow-md shadow-indigo-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isRtl ? 'اسپات' : 'Spot'}
            </button>
          </div>

          {/* دکمه کپسولی جابجایی بین Flow و ادونس */}
          <div className="flex-1 min-w-0 sm:flex-none sm:w-64 flex items-center bg-[#10141f] border border-slate-800/90 rounded-full p-1">
            <button
              type="button"
              onClick={() => setActiveTab('flow')}
              className={`flex-1 min-w-0 flex items-center justify-center gap-1 px-2 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-black transition whitespace-nowrap cursor-pointer ${
                activeTab === 'flow'
                  ? 'bg-[#252b3d] text-white border border-slate-600/60 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity
                className={`w-3.5 h-3.5 shrink-0 ${
                  activeTab === 'flow' ? 'text-[#635bff]' : ''
                }`}
              />
              <span>Flow</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('advanced')}
              className={`flex-1 min-w-0 flex items-center justify-center gap-1 px-2 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-black transition whitespace-nowrap cursor-pointer ${
                activeTab === 'advanced'
                  ? 'bg-[#252b3d] text-white border border-slate-600/60 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 shrink-0 ${
                  activeTab === 'advanced' ? 'text-[#635bff]' : ''
                }`}
              />
              <span>{isRtl ? 'ادونس' : 'Advanced'}</span>
            </button>
          </div>
        </div>

        {/* ==================== تب ۱: FLOW (نقشه اصلی جریان نقدینگی - ۳۰ ارز بالا و ۳۰ ارز پایین) ==================== */}
        {activeTab === 'flow' && (
          <div className="bg-[#0e111a] border border-slate-800/90 rounded-3xl p-3 sm:p-4 space-y-3">
            {/* نوار تمام‌عرض تایم‌فریم‌ها */}
            <div
              dir="ltr"
              className="w-full grid grid-cols-5 gap-1.5 bg-[#121624] border border-slate-800/90 rounded-full p-1.5"
            >
              {(['5m', '15m', '1h', '4h', '1d'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`w-full py-2 rounded-full text-xs sm:text-sm font-black transition cursor-pointer ${
                    timeframe === tf
                      ? 'bg-[#252b3d] text-white border border-slate-600/60 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* باکس فیلترها با دکمه‌های کپسولی گرد و سه‌ستونه منظم */}
            <div className="bg-[#121624] border border-slate-800/80 rounded-3xl p-2.5 space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'flow', fa: 'بیشترین جریان', en: 'Top Flow' },
                  { id: 'volatility', fa: 'بیشترین نوسان', en: 'Volatility' },
                  { id: 'volume', fa: 'بیشترین حجم', en: 'Volume' },
                ] as const).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSortBy(item.id)}
                    className={`w-full py-2.5 px-2 rounded-full text-[11px] sm:text-xs font-black transition text-center truncate cursor-pointer ${
                      sortBy === item.id
                        ? 'bg-[#635bff] text-white shadow-md shadow-indigo-500/20'
                        : 'bg-[#1a1f30] text-slate-300 hover:bg-[#23293f]'
                    }`}
                  >
                    {isRtl ? item.fa : item.en}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'all', fa: 'همه', en: 'All' },
                  { id: 'inflow', fa: 'فقط ورودی', en: 'Inflow Only' },
                  { id: 'outflow', fa: 'فقط خروجی', en: 'Outflow Only' },
                ] as const).map((dirItem) => (
                  <button
                    key={dirItem.id}
                    type="button"
                    onClick={() => setFlowDirFilter(dirItem.id)}
                    className={`w-full py-2.5 px-2 rounded-full text-[11px] sm:text-xs font-black transition text-center truncate cursor-pointer ${
                      flowDirFilter === dirItem.id
                        ? 'bg-[#2e364f] text-white border border-slate-600/60'
                        : 'bg-[#1a1f30] text-slate-300 hover:bg-[#23293f]'
                    }`}
                  >
                    {isRtl ? dirItem.fa : dirItem.en}
                  </button>
                ))}
              </div>
            </div>

            {/* بوم اصلی نقشه جریان نقدینگی */}
            <div dir="ltr" className="w-full overflow-x-auto pb-2">
              <div
                style={{ minWidth: '2460px' }}
                className="w-full flex flex-col items-center pt-2 pb-4 select-none"
              >
                {/* ردیف بالای مپ: ۳۰ ارز خروجی با فلش منحنی به سمت استخر USDT */}
                <div className="flex items-end justify-between gap-2 w-full px-4">
                  {mapTopOutflows.map((c) => {
                    const isPos = c.netFlow >= 0;
                    const weight = Math.abs(c.netFlow) / maxTopFlow;
                    return (
                      <div key={c.symbol} className="w-[74px] shrink-0 flex flex-col items-center">
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            isPos ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatSignedMoney(c.netFlow)}
                        </span>
                        <span className="text-[11px] font-black text-white mb-1.5">
                          {c.symbol}
                        </span>
                        <div
                          className={`p-1 rounded-full border-2 ${
                            isPos
                              ? 'border-emerald-500/80 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                              : 'border-rose-500/80 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                          }`}
                        >
                          <CoinAvatar symbol={c.symbol} />
                        </div>
                        <div className="mt-1 -mb-1">
                          <FlowCurveArrow
                            direction={isPos ? 'inflow' : 'outflow'}
                            weight={weight}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* نوار میانی استخر تتر (USDT) */}
                <div className="w-full px-4 z-10">
                  <div className="w-full bg-[#121627] border-2 border-indigo-500/50 rounded-full py-2.5 px-6 flex items-center justify-between gap-4 shadow-[0_0_25px_rgba(99,102,241,0.18)]">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#00a878] flex items-center justify-center text-[#0b101b] font-black text-base shadow-inner">
                        ₮
                      </div>
                      <span className="text-base font-black tracking-wider text-white font-mono">
                        USDT
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-xs font-bold text-slate-400">OUT</span>
                      <span className="text-sm sm:text-base font-black text-rose-400">
                        -{formatMoney(marketStats.outflowTotal)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-xs font-bold text-slate-400">IN</span>
                      <span className="text-sm sm:text-base font-black text-emerald-400">
                        +{formatMoney(marketStats.inflowTotal)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-xs font-bold text-slate-400">NET</span>
                      <span
                        className={`text-sm sm:text-base font-black ${
                          marketStats.netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatSignedMoney(marketStats.netFlow)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ردیف پایین مپ: ۳۰ ارز ورودی با فلش منحنی از استخر USDT به سمت کوین‌ها */}
                <div className="flex items-start justify-between gap-2 w-full px-4">
                  {mapBottomInflows.map((c) => {
                    const isPos = c.netFlow >= 0;
                    const weight = Math.abs(c.netFlow) / maxBottomFlow;
                    return (
                      <div key={c.symbol} className="w-[74px] shrink-0 flex flex-col items-center">
                        <div className="-mt-1 mb-1">
                          <FlowCurveArrow
                            direction={isPos ? 'inflow' : 'outflow'}
                            weight={weight}
                          />
                        </div>
                        <div
                          className={`p-1 rounded-full border-2 ${
                            isPos
                              ? 'border-emerald-500/80 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                              : 'border-rose-500/80 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                          }`}
                        >
                          <CoinAvatar symbol={c.symbol} />
                        </div>
                        <span className="text-[11px] font-black text-white mt-1.5">
                          {c.symbol}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            isPos ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatSignedMoney(c.netFlow)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== تب ۲: ادونس (جریان نقدینگی دسته‌بندی‌ها) ==================== */}
        {activeTab === 'advanced' && (
          <div className="space-y-4">
            {/* دکمه‌های انتخاب جهت جریان دسته‌بندی‌ها */}
            <div className="bg-[#0e111a] border border-slate-800/90 rounded-3xl p-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdvFlowMode('inflow');
                    setSelectedSector(null);
                  }}
                  className={`py-2.5 px-3 rounded-full text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    advFlowMode === 'inflow'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
                      : 'bg-[#171c2b] text-slate-300 hover:bg-[#1e2438]'
                  }`}
                >
                  <ArrowUp className="w-4 h-4" />
                  <span>{isRtl ? 'ورودی نقدینگی دسته‌بندی‌ها' : 'Sector Inflows'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAdvFlowMode('outflow');
                    setSelectedSector(null);
                  }}
                  className={`py-2.5 px-3 rounded-full text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    advFlowMode === 'outflow'
                      ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                      : 'bg-[#171c2b] text-slate-300 hover:bg-[#1e2438]'
                  }`}
                >
                  <ArrowDown className="w-4 h-4" />
                  <span>{isRtl ? 'خروجی نقدینگی دسته‌بندی‌ها' : 'Sector Outflows'}</span>
                </button>
              </div>
            </div>

            {/* نمودار افقی دسته‌بندی‌ها متصل به نوار کپسولی */}
            <div dir="ltr" className="bg-[#0e111a] border border-slate-800/90 rounded-3xl p-4 overflow-x-auto">
              <div style={{ minWidth: '1040px' }} className="flex flex-col items-stretch select-none">
                <div className="w-full bg-[#121627] border-2 border-indigo-500/50 rounded-full py-2.5 px-6 flex items-center justify-between gap-4 shadow-[0_0_20px_rgba(99,102,241,0.16)]">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
                      <Layers className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs sm:text-sm font-black tracking-wide text-white uppercase font-mono">
                      SECTORS ({sectorData.length})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-xs font-bold text-slate-400">OUT</span>
                    <span className="text-sm font-black text-rose-400">
                      -{formatMoney(marketStats.outflowTotal)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-xs font-bold text-slate-400">IN</span>
                    <span className="text-sm font-black text-emerald-400">
                      +{formatMoney(marketStats.inflowTotal)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-xs font-bold text-slate-400">NET</span>
                    <span
                      className={`text-sm font-black ${
                        marketStats.netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedMoney(marketStats.netFlow)}
                    </span>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-4 w-full px-3">
                  {sectorData.map((sec) => {
                    const list = advFlowMode === 'inflow' ? sec.inCoins : sec.outCoins;
                    const amount = advFlowMode === 'inflow' ? sec.inflow : sec.outflow;
                    const isSelected = selectedSector === sec.name;
                    const isIn = advFlowMode === 'inflow';
                    const weight = amount / maxSectorAmount;

                    return (
                      <button
                        key={sec.name}
                        type="button"
                        onClick={() =>
                          setSelectedSector((prev) => (prev === sec.name ? null : sec.name))
                        }
                        className="w-[82px] shrink-0 flex flex-col items-center group focus:outline-none cursor-pointer"
                      >
                        <div className="-mt-1 mb-1">
                          <FlowCurveArrow
                            direction={isIn ? 'inflow' : 'outflow'}
                            weight={weight}
                          />
                        </div>
                        <div
                          className={`p-1 rounded-full border-2 transition-all ${
                            isSelected
                              ? isIn
                                ? 'border-emerald-400 scale-110 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                                : 'border-rose-400 scale-110 shadow-[0_0_20px_rgba(244,63,94,0.4)]'
                              : isIn
                              ? 'border-emerald-500/80 shadow-[0_0_16px_rgba(16,185,129,0.2)] group-hover:scale-105'
                              : 'border-rose-500/80 shadow-[0_0_16px_rgba(244,63,94,0.2)] group-hover:scale-105'
                          }`}
                        >
                          <div
                            className={`w-11 h-11 rounded-full flex items-center justify-center bg-[#121826] ${
                              isIn ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {getSectorIcon(sec.name)}
                          </div>
                        </div>
                        <span className="text-[11px] font-black text-white mt-2 text-center leading-tight">
                          {sec.name} ({list.length})
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold mt-0.5 ${
                            isIn ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isIn ? `+${formatMoney(amount)}` : `-${formatMoney(amount)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* پنل زیرمجموعه دسته انتخاب‌شده */}
            {selectedSector &&
              (() => {
                const sec = sectorData.find((s) => s.name === selectedSector);
                if (!sec) return null;
                const displayCoins = advFlowMode === 'inflow' ? sec.inCoins : sec.outCoins;
                const totalAmount = advFlowMode === 'inflow' ? sec.inflow : sec.outflow;
                const isIn = advFlowMode === 'inflow';
                const maxCoinFlow = Math.max(
                  1,
                  ...displayCoins.map((x) => Math.abs(x.netFlow) || 0),
                );

                return (
                  <div className="bg-[#0e111a] border border-slate-800 rounded-3xl p-4 space-y-3">
                    {/* هدر خلاصه دسته‌بندی انتخاب‌شده */}
                    <div
                      dir="ltr"
                      className="flex items-center justify-between gap-3 bg-[#131826] border border-slate-800 rounded-2xl p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                            isIn
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {getSectorIcon(sec.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-base font-black text-white truncate">{sec.name}</div>
                          <div className="text-xs text-slate-400 truncate">
                            {isIn
                              ? `All ${displayCoins.length} Bought Assets`
                              : `All ${displayCoins.length} Sold Assets`}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">
                          ALL {displayCoins.length} {isIn ? 'INFLOW' : 'OUTFLOW'}
                        </div>
                        <div
                          className={`text-lg font-black font-mono ${
                            isIn ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {totalAmount > 0
                            ? isIn
                              ? `+${formatMoney(totalAmount)}`
                              : `-${formatMoney(totalAmount)}`
                            : '0'}
                        </div>
                      </div>
                    </div>

                    {displayCoins.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-400">
                        {isRtl
                          ? 'در این دسته‌بندی ارزی در این جهت ثبت نشده است.'
                          : 'No assets in this direction for this sector.'}
                      </div>
                    ) : (
                      <div dir="ltr" className="w-full overflow-x-auto pb-3">
                        <div
                          style={{ minWidth: `${Math.max(640, displayCoins.length * 88)}px` }}
                          className="flex flex-col items-stretch select-none"
                        >
                          {/* نوار افقی کپسولی متصل به بالای فلش‌های ارزها */}
                          <div className="w-full bg-[#121627] border-2 border-indigo-500/50 rounded-full py-2.5 px-6 flex items-center justify-between gap-4 shadow-[0_0_20px_rgba(99,102,241,0.16)]">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center ${
                                  isIn
                                    ? 'bg-emerald-500/20 text-emerald-400'
                                    : 'bg-rose-500/20 text-rose-400'
                                }`}
                              >
                                {getSectorIcon(sec.name)}
                              </span>
                              <span className="text-xs sm:text-sm font-black tracking-wide text-white uppercase font-mono">
                                {sec.name} ({displayCoins.length})
                              </span>
                            </div>

                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-xs font-bold text-slate-400">OUT</span>
                              <span className="text-sm font-black text-rose-400">
                                -{formatMoney(sec.outflow)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-xs font-bold text-slate-400">IN</span>
                              <span className="text-sm font-black text-emerald-400">
                                +{formatMoney(sec.inflow)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-xs font-bold text-slate-400">NET</span>
                              <span
                                className={`text-sm font-black ${
                                  sec.inflow - sec.outflow >= 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {formatSignedMoney(sec.inflow - sec.outflow)}
                              </span>
                            </div>
                          </div>

                          {/* ردیف ارزهای زیرمجموعه متصل به نوار بالا */}
                          <div className="flex items-start justify-around gap-2 w-full px-3">
                            {displayCoins.map((c) => {
                              const weight = Math.abs(c.netFlow) / maxCoinFlow;
                              return (
                                <div
                                  key={c.symbol}
                                  className="w-[74px] shrink-0 flex flex-col items-center"
                                >
                                  <div className="-mt-1 mb-1">
                                    <FlowCurveArrow
                                      direction={isIn ? 'inflow' : 'outflow'}
                                      weight={weight}
                                    />
                                  </div>
                                  <div
                                    className={`p-1 rounded-full border-2 ${
                                      isIn
                                        ? 'border-emerald-500/80 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                                        : 'border-rose-500/80 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                                    }`}
                                  >
                                    <CoinAvatar symbol={c.symbol} />
                                  </div>
                                  <span className="text-[11px] font-black text-white mt-1.5">
                                    {c.symbol}
                                  </span>
                                  <span
                                    className={`text-[11px] font-mono font-bold ${
                                      isIn ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {formatSignedMoney(c.netFlow)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        )}
      </div>
    </div>
  );
}
