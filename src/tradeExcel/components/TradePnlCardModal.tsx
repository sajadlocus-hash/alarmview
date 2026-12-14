import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { CryptoTradeRow } from '../types/cryptoTrade';
import { ExcelMode } from '../types/trade';
import {
  type CardMetrics,
  extractPnlCardMetrics,
} from '../utils/cryptoCalcShared';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { isInsideTelegramMiniApp } from '../utils/telegramWebApp';
import {
  formatSignedUsd,
  formatUsd,
} from '../utils/tradeCalculations';

export type CardTemplateId = 'certificate' | 'terminal' | 'glass' | 'swiss';

interface TradePnlCardModalProps {
  row: CryptoTradeRow | null;
  excelMode: ExcelMode;
  lang: AppLang;
  onClose: () => void;
  onShareTelegramPhoto?: (payload: {
    dataUrl: string;
    caption?: string;
    coin?: string;
    mode?: string;
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawChamferedBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chamfer: number
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - chamfer, y);
  ctx.lineTo(x + w, y + h * 0.5);
  ctx.lineTo(x + w - chamfer, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  weight: string,
  startSize: number,
  minSize: number,
  family: string,
  fillStyle: string | CanvasGradient,
  align: CanvasTextAlign = 'left',
  baseline: CanvasTextBaseline = 'alphabetic'
) {
  let size = startSize;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
  ctx.fillStyle = fillStyle;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
}

const SANS_FONT = 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';

// ---------------------------------------------------------------------------
// TEMPLATE 1: Luxury Gold Certificate (inspired by institutional certificate)
// ---------------------------------------------------------------------------
function renderGoldCertificateTemplate(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  row: CryptoTradeRow,
  m: CardMetrics,
  showDollar: boolean,
  lang: AppLang
) {
  const isFa = lang === 'fa';
  // Deep obsidian base
  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#070709');
  baseGrad.addColorStop(0.5, '#0F1014');
  baseGrad.addColorStop(1, '#060608');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle background candlesticks in center
  ctx.save();
  const candlePattern = [
    { x: 520, o: 520, c: 470, h: 450, l: 540 },
    { x: 552, o: 475, c: 420, h: 395, l: 495 },
    { x: 584, o: 425, c: 448, h: 410, l: 465 },
    { x: 616, o: 445, c: 375, h: 350, l: 460 },
    { x: 648, o: 378, c: 315, h: 295, l: 395 },
    { x: 680, o: 318, c: 342, h: 298, l: 365 },
    { x: 712, o: 340, c: 255, h: 230, l: 355 },
    { x: 744, o: 260, c: 205, h: 180, l: 280 },
    { x: 776, o: 210, c: 230, h: 192, l: 255 },
    { x: 808, o: 228, c: 155, h: 132, l: 245 },
  ];
  for (const c of candlePattern) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x + 7, c.h);
    ctx.lineTo(c.x + 7, c.l);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(c.x, Math.min(c.o, c.c), 14, Math.max(8, Math.abs(c.c - c.o)));
  }
  ctx.restore();

  // Architectural diagonal metallic bands + corner gold ribbons
  ctx.save();
  const beamGrad = ctx.createLinearGradient(0, 0, W, H);
  beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
  beamGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.00)');
  beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0.035)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(220, 0);
  ctx.lineTo(540, 0);
  ctx.lineTo(140, H);
  ctx.lineTo(-100, H);
  ctx.closePath();
  ctx.fill();

  // Top-left gold accent ribbon (kept compact in corner so it never overlaps header brand)
  const goldRibbon = ctx.createLinearGradient(0, 0, 120, 120);
  goldRibbon.addColorStop(0, '#9E7423');
  goldRibbon.addColorStop(0.5, '#F6DF99');
  goldRibbon.addColorStop(1, '#7A5616');
  ctx.fillStyle = goldRibbon;
  ctx.beginPath();
  ctx.moveTo(0, 68);
  ctx.lineTo(78, 0);
  ctx.lineTo(94, 0);
  ctx.lineTo(0, 84);
  ctx.closePath();
  ctx.fill();

  // Bottom-right gold ribbon
  ctx.beginPath();
  ctx.moveTo(W, H - 150);
  ctx.lineTo(W - 180, H);
  ctx.lineTo(W - 154, H);
  ctx.lineTo(W, H - 126);
  ctx.closePath();
  ctx.fill();

  // Subtle gold dot matrix in right corner
  ctx.fillStyle = 'rgba(230, 200, 132, 0.20)';
  for (let rowIdx = 0; rowIdx < 10; rowIdx++) {
    for (let colIdx = 0; colIdx < 10; colIdx++) {
      if (rowIdx + colIdx >= 9) {
        ctx.beginPath();
        ctx.arc(W - 150 + colIdx * 13, H - 290 + rowIdx * 13, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Subtle inner hairline frame
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 20);
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Original Top-Left Crypto Journal Emblem (3 ascending gold bars inside rounded badge)
  const crestGrad = ctx.createLinearGradient(74, 56, 108, 90);
  crestGrad.addColorStop(0, '#FCE7A2');
  crestGrad.addColorStop(1, '#B3852E');
  drawRoundedRect(ctx, 74, 57, 34, 34, 9);
  ctx.fillStyle = 'rgba(230, 200, 132, 0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = crestGrad;
  ctx.fillRect(82, 76, 4.5, 8);
  ctx.fillRect(89, 70, 4.5, 14);
  ctx.fillRect(96, 64, 4.5, 20);

  drawFittedText(
    ctx,
    isFa ? m.exchangeTitle : m.exchangeTitle.split('').join(' '),
    118,
    74,
    500,
    '600',
    18,
    13,
    SANS_FONT,
    '#E5E7EB',
    'left',
    'middle'
  );

  // Top-right small kicker
  drawFittedText(
    ctx,
    isFa ? 'گواهی رسمی عملکرد پوزیشن' : 'POSITION  PERFORMANCE  CERTIFICATE',
    W - 72,
    74,
    420,
    '600',
    13,
    11,
    SANS_FONT,
    '#C4A053',
    'right',
    'middle'
  );

  // Headline: CERTIFICATE OF PROFIT / RESULT
  const whiteGrad = ctx.createLinearGradient(74, 130, 74, 185);
  whiteGrad.addColorStop(0, '#FFFFFF');
  whiteGrad.addColorStop(1, '#CBD5E1');
  drawFittedText(
    ctx,
    isFa ? 'گواهی عملکرد' : 'CERTIFICATE OF',
    74,
    176,
    670,
    '800',
    52,
    36,
    SANS_FONT,
    whiteGrad
  );

  const headlineGold = ctx.createLinearGradient(74, 190, 540, 255);
  headlineGold.addColorStop(0, '#FFF1BD');
  headlineGold.addColorStop(0.5, '#E4BD67');
  headlineGold.addColorStop(1, '#AE8028');
  const secondLine = isFa
    ? m.isPositive
      ? 'سود معاملاتی'
      : 'نتیجه معامله'
    : m.isPositive
      ? 'TRADING PROFIT'
      : 'TRADE RESULT';
  drawFittedText(
    ctx,
    secondLine,
    74,
    244,
    670,
    '800',
    62,
    42,
    SANS_FONT,
    headlineGold
  );

  // Thin gold gradient rule under headline
  const ruleGrad = ctx.createLinearGradient(74, 0, 560, 0);
  ruleGrad.addColorStop(0, '#E6C884');
  ruleGrad.addColorStop(1, 'rgba(230, 200, 132, 0)');
  ctx.strokeStyle = ruleGrad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(74, 270);
  ctx.lineTo(560, 270);
  ctx.stroke();

  // Sub-info lines
  drawFittedText(
    ctx,
    isFa ? 'گزارش تاییدشده پوزیشن' : 'VERIFIED POSITION SNAPSHOT',
    74,
    302,
    620,
    '600',
    15,
    12,
    SANS_FONT,
    '#D4D4D8'
  );
  drawFittedText(
    ctx,
    `${m.modeLabel}  ·  ${m.sideLabel}${row.timeframe ? `  ·  ${row.timeframe}` : ''}`,
    74,
    328,
    620,
    '600',
    14,
    11,
    SANS_FONT,
    '#9CA3AF'
  );

  // Pair Heading
  drawFittedText(
    ctx,
    isFa ? 'جفت ارز معامله‌شده' : 'VERIFIED INSTRUMENT',
    74,
    376,
    500,
    '600',
    13,
    11,
    SANS_FONT,
    '#C4A053'
  );
  drawFittedText(
    ctx,
    m.coinTitle,
    74,
    428,
    620,
    '800',
    48,
    30,
    SANS_FONT,
    '#FFFFFF'
  );

  const subCopy = isFa
    ? row.strategy?.trim()
      ? `اجرا با استراتژی ${row.strategy.trim()} در دفتر معاملات ${m.exchangeTitle}`
      : `ثبت و تاییدشده در دفتر عملکرد ${m.exchangeTitle}`
    : row.strategy?.trim()
      ? `Executed via ${row.strategy.trim()} strategy on ${m.exchangeTitle} journal ledger.`
      : `Recorded and verified on ${m.exchangeTitle} position performance ledger.`;
  drawFittedText(
    ctx,
    subCopy,
    74,
    462,
    640,
    '400',
    16,
    12,
    SANS_FONT,
    '#A1A1AA'
  );

  // Chamfered Gold Showcase Box (Hero Amount / ROE)
  drawChamferedBanner(ctx, 74, 488, 535, 114, 34);
  const boxFill = ctx.createLinearGradient(74, 488, 609, 602);
  boxFill.addColorStop(0, 'rgba(20, 18, 13, 0.92)');
  boxFill.addColorStop(1, 'rgba(34, 28, 16, 0.85)');
  ctx.fillStyle = boxFill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  let heroPrimary = m.statusText;
  let heroUnit = '';
  let heroCaption = isFa ? `وضعیت: ${m.statusText}` : `${m.statusText} POSITION`;

  if (showDollar && m.pnl !== null) {
    heroPrimary = formatSignedUsd(m.pnl);
    heroUnit = 'USD';
    heroCaption = isFa
      ? m.roePct !== null
        ? `ROE ${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%  ·  ${m.closedPct > 0 ? `${Number(m.closedPct.toFixed(0))}% سیو سود` : m.statusText}`
        : `سود خالص  ·  ${m.statusText}`
      : m.roePct !== null
        ? `ROE ${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%  ·  ${m.closedPct > 0 ? `${Number(m.closedPct.toFixed(0))}% PARTIAL` : m.statusText}`
        : `REALIZED PNL  ·  ${m.statusText}`;
  } else if (m.roePct !== null) {
    heroPrimary = `${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%`;
    heroUnit = 'ROE';
    heroCaption = isFa
      ? m.rr !== null
        ? `ریسک به ریوارد 1:${m.rr.toFixed(2)}  ·  ${m.statusText}`
        : `بازده مارجین  ·  ${m.statusText}`
      : m.rr !== null
        ? `RISK:REWARD 1:${m.rr.toFixed(2)}  ·  ${m.statusText}`
        : `${m.statusText} PERFORMANCE`;
  } else if (m.rr !== null) {
    heroPrimary = `1:${m.rr.toFixed(2)}`;
    heroUnit = 'R:R';
    heroCaption = isFa
      ? `نسبت ریسک به ریوارد  ·  ${m.statusText}`
      : `TARGET RISK TO REWARD  ·  ${m.statusText}`;
  }

  const numGold = ctx.createLinearGradient(96, 505, 96, 565);
  if (!m.isPositive && m.pnl !== null) {
    numGold.addColorStop(0, '#FECDD3');
    numGold.addColorStop(1, '#FB7185');
  } else {
    numGold.addColorStop(0, '#FFF5C4');
    numGold.addColorStop(0.5, '#ECC86F');
    numGold.addColorStop(1, '#B8892D');
  }

  drawFittedText(
    ctx,
    heroPrimary,
    98,
    552,
    395,
    '800',
    54,
    30,
    MONO_FONT,
    numGold
  );
  if (heroUnit) {
    drawFittedText(
      ctx,
      heroUnit,
      504,
      550,
      70,
      '700',
      20,
      14,
      SANS_FONT,
      m.isPositive ? '#E6C884' : '#FDA4AF'
    );
  }
  drawFittedText(
    ctx,
    heroCaption,
    98,
    584,
    460,
    '600',
    13,
    10,
    SANS_FONT,
    '#D4B36A'
  );

  // RIGHT COLUMN: Metallic Gold Circular Seal Medallion + Verified Badge + Signature
  const cx = 975;
  const cy = 278;

  // Radial glow behind medallion
  const medGlow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 185);
  medGlow.addColorStop(0, 'rgba(245, 208, 114, 0.32)');
  medGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = medGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, 185, 0, Math.PI * 2);
  ctx.fill();

  // Outer fluted gold ring
  const ringGrad = ctx.createLinearGradient(cx - 135, cy - 135, cx + 135, cy + 135);
  ringGrad.addColorStop(0, '#FFF1B8');
  ringGrad.addColorStop(0.35, '#D4A542');
  ringGrad.addColorStop(0.7, '#87601B');
  ringGrad.addColorStop(1, '#F6DE92');

  ctx.beginPath();
  ctx.arc(cx, cy, 134, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Inner dark disc
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.fillStyle = '#0D0E12';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Center original golden candlestick + breakout trend emblem inside medallion
  ctx.save();
  const medCandles = [
    { x: cx - 28, wickTop: cy - 16, bodyTop: cy - 6, bodyH: 22, wickBot: cy + 24 },
    { x: cx - 5, wickTop: cy - 28, bodyTop: cy - 18, bodyH: 24, wickBot: cy + 16 },
    { x: cx + 18, wickTop: cy - 40, bodyTop: cy - 30, bodyH: 26, wickBot: cy + 6 },
  ];
  for (const mc of medCandles) {
    ctx.strokeStyle = 'rgba(246, 222, 146, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(mc.x + 5, mc.wickTop);
    ctx.lineTo(mc.x + 5, mc.wickBot);
    ctx.stroke();
    ctx.fillStyle = ringGrad;
    drawRoundedRect(ctx, mc.x, mc.bodyTop, 10, mc.bodyH, 2.5);
    ctx.fill();
  }

  // Upward golden breakout arrow arc across the candlesticks
  ctx.strokeStyle = '#FFF3C4';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy + 32);
  ctx.quadraticCurveTo(cx - 2, cy + 20, cx + 34, cy - 34);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 23, cy - 33);
  ctx.lineTo(cx + 35, cy - 35);
  ctx.lineTo(cx + 34, cy - 22);
  ctx.stroke();
  ctx.restore();

  // Laurel arc dots on lower half of medallion (strictly inside radius 108)
  ctx.fillStyle = '#E6C884';
  for (let a = 32; a <= 148; a += 13) {
    if (a > 76 && a < 104) continue;
    const rad = (a * Math.PI) / 180;
    const lx = cx + Math.cos(rad) * 84;
    const ly = cy + Math.sin(rad) * 84;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 5.5, 2.6, rad + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Star at bottom of laurel & header text safely within inner ring
  drawFittedText(ctx, '★', cx, cy + 82, 26, '700', 16, 12, SANS_FONT, '#FCE69B', 'center', 'middle');
  drawFittedText(
    ctx,
    isFa ? 'مهر تایید معامله' : 'JOURNAL  ·  SEAL',
    cx,
    cy - 70,
    120,
    '700',
    10,
    9,
    SANS_FONT,
    '#E6C884',
    'center',
    'middle'
  );

  // Pill below medallion: VERIFIED · STATUS
  drawRoundedRect(ctx, cx - 122, 434, 244, 38, 19);
  ctx.fillStyle = 'rgba(24, 20, 12, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawFittedText(
    ctx,
    isFa ? `✓ تایید شده · ${m.statusText}` : `✓   VERIFIED  ·  ${m.statusText}`,
    cx,
    453,
    220,
    '700',
    13,
    10,
    SANS_FONT,
    '#F4DA8E',
    'center',
    'middle'
  );

  // Clean Structured Gold Trade Spec Plaque (replaces personal signature)
  drawRoundedRect(ctx, 825, 496, 300, 114, 14);
  ctx.fillStyle = 'rgba(22, 19, 13, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Horizontal & vertical hairline dividers inside plaque
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(975, 510);
  ctx.lineTo(975, 596);
  ctx.moveTo(843, 553);
  ctx.lineTo(1107, 553);
  ctx.stroke();

  const specCells = [
    { x: 843, y: 518, w: 120, k: isFa ? 'ریسک به ریوارد' : 'RISK : REWARD', v: m.rr !== null ? `1:${m.rr.toFixed(2)}` : '—', gold: true },
    { x: 991, y: 518, w: 120, k: isFa ? 'سیو سود' : 'PARTIAL CLOSE', v: m.closedPct > 0 ? `${Number(m.closedPct.toFixed(0))}% / ${Number(m.remainingPct.toFixed(0))}%` : m.statusText, gold: false },
    { x: 843, y: 574, w: 120, k: isFa ? 'استراتژی' : 'STRATEGY', v: row.strategy?.trim() || (isFa ? 'شخصی' : 'DISCRETIONARY'), gold: false },
    { x: 991, y: 574, w: 120, k: isFa ? 'تایم‌فریم' : 'TIMEFRAME', v: `${row.timeframe || 'PERP'} · ${row.orderType || 'MKT'}`, gold: false },
  ];

  for (const sc of specCells) {
    drawFittedText(ctx, sc.k, sc.x, sc.y, sc.w, '600', 10, 9, SANS_FONT, '#C4A053');
    drawFittedText(
      ctx,
      sc.v,
      sc.x,
      sc.y + 20,
      sc.w,
      '700',
      15,
      11,
      MONO_FONT,
      sc.gold ? '#FCE7A2' : '#F4F4F5'
    );
  }

  // Bottom 5-Column Metadata Strip (exact certificate grid look)
  const cols: { k: string; v: string }[] = [
    { k: isFa ? 'تاریخ و زمان' : 'DATE & TIME', v: m.timestampStr },
    { k: isFa ? 'قیمت ورود' : 'ENTRY PRICE', v: m.entryVal },
    { k: m.exitOrTpLabel, v: m.exitOrTpVal },
    { k: isFa ? 'حد ضرر' : 'STOP LOSS', v: m.slVal },
    showDollar
      ? {
          k: isFa ? 'مارجین / حجم' : 'MARGIN / SIZE',
          v:
            row.margin !== null
              ? `${formatUsd(row.margin)}${m.originalSize !== null ? ` / ${formatUsd(m.originalSize)}` : ''}`
              : '—',
        }
      : { k: isFa ? 'ریسک به ریوارد' : 'RISK : REWARD', v: m.rr !== null ? `1:${m.rr.toFixed(2)}` : '—' },
  ];

  const startX = 74;
  const totalFootW = W - 148;
  const colW = totalFootW / cols.length;
  cols.forEach((c, idx) => {
    const x = startX + idx * colW;
    if (idx > 0) {
      ctx.strokeStyle = 'rgba(230, 200, 132, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 12, 650);
      ctx.lineTo(x - 12, 690);
      ctx.stroke();
    }
    drawFittedText(ctx, c.k, x, 652, colW - 22, '600', 11, 9, SANS_FONT, '#C4A053', 'left', 'top');
    drawFittedText(ctx, c.v, x, 672, colW - 22, '700', 16, 11, MONO_FONT, '#F4F4F5', 'left', 'top');
  });

  // Very bottom hairline badge
  ctx.strokeStyle = 'rgba(230, 200, 132, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(74, 718);
  ctx.lineTo(445, 718);
  ctx.moveTo(W - 445, 718);
  ctx.lineTo(W - 74, 718);
  ctx.stroke();
  drawFittedText(
    ctx,
    isFa ? 'دفتر معاملات تاییدشده اکسل ترید' : 'V E R I F I E D   P O S I T I O N   L E D G E R',
    W / 2,
    718,
    360,
    '600',
    11,
    9,
    SANS_FONT,
    '#C4A053',
    'center',
    'middle'
  );
}

// ---------------------------------------------------------------------------
// TEMPLATE 2: Exchange Pro Terminal (Candlesticks + Target/SL Chart Poster)
// ---------------------------------------------------------------------------
function renderExchangeTerminalTemplate(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  row: CryptoTradeRow,
  m: CardMetrics,
  showDollar: boolean,
  lang: AppLang
) {
  const isFa = lang === 'fa';
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070B12');
  bg.addColorStop(0.6, '#0C1320');
  bg.addColorStop(1, '#060A10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glowCol = m.isPositive ? 'rgba(16, 185, 129, 0.24)' : 'rgba(244, 63, 94, 0.24)';
  const rad = ctx.createRadialGradient(W * 0.78, H * 0.38, 20, W * 0.78, H * 0.38, 460);
  rad.addColorStop(0, glowCol);
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Subtle chart grid on right panel
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 60; gx < W; gx += 64) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 60; gy < H; gy += 64) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Stylized Trading Chart Visual on the Right Half
  const chartX = 690;
  const chartY = 148;
  const chartW = 520;
  const chartH = 330;
  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 20);
  ctx.fillStyle = 'rgba(10, 15, 25, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Horizontal TP / Entry / SL reference lines inside chart box
  const tpY = m.isPositive ? chartY + 64 : chartY + chartH - 64;
  const entY = chartY + chartH * 0.56;
  const slY = m.isPositive ? chartY + chartH - 54 : chartY + 54;

  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
  ctx.beginPath();
  ctx.moveTo(chartX + 20, tpY);
  ctx.lineTo(chartX + chartW - 20, tpY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.beginPath();
  ctx.moveTo(chartX + 20, entY);
  ctx.lineTo(chartX + chartW - 20, entY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
  ctx.beginPath();
  ctx.moveTo(chartX + 20, slY);
  ctx.lineTo(chartX + chartW - 20, slY);
  ctx.stroke();
  ctx.restore();

  // Draw crisp candlesticks inside chart box
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const progress = i / (steps - 1);
    const bx = chartX + 38 + i * 33;
    const wave = Math.sin(i * 1.4) * 16;
    const trendY = m.isPositive
      ? entY - progress * (entY - tpY - 12) + wave
      : entY + progress * (tpY - entY - 12) + wave;
    const isBull = i % 3 !== 1 ? m.isPositive : !m.isPositive;
    const bodyH = 18 + (i % 4) * 7;
    ctx.strokeStyle = isBull ? 'rgba(52, 211, 153, 0.65)' : 'rgba(251, 113, 133, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 7, trendY - bodyH * 0.7);
    ctx.lineTo(bx + 7, trendY + bodyH * 0.9);
    ctx.stroke();
    ctx.fillStyle = isBull ? '#10B981' : '#F43F5E';
    drawRoundedRect(ctx, bx, trendY - bodyH * 0.3, 14, bodyH, 3);
    ctx.fill();
  }

  // Header
  drawRoundedRect(ctx, 64, 54, 42, 42, 11);
  ctx.fillStyle = m.isPositive ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.16)';
  ctx.fill();
  ctx.strokeStyle = m.isPositive ? 'rgba(16, 185, 129, 0.5)' : 'rgba(244, 63, 94, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawFittedText(ctx, '▲', 85, 76, 30, '800', 18, 14, SANS_FONT, m.isPositive ? '#34D399' : '#FB7185', 'center', 'middle');

  drawFittedText(ctx, m.exchangeTitle, 120, 70, 360, '800', 24, 16, SANS_FONT, '#F8FAFC', 'left', 'middle');
  drawFittedText(ctx, m.modeLabel, 120, 94, 360, '600', 13, 10, SANS_FONT, '#94A3B8', 'left', 'middle');

  drawFittedText(ctx, m.timestampStr, W - 68, 70, 380, '600', 15, 11, MONO_FONT, '#94A3B8', 'right', 'middle');
  drawFittedText(ctx, isFa ? `وضعیت: ${m.statusText}` : `STATUS: ${m.statusText}`, W - 68, 94, 300, '700', 14, 11, SANS_FONT, m.isPositive ? '#34D399' : '#FB7185', 'right', 'middle');

  // Left side Pair + Badge
  drawFittedText(ctx, m.coinTitle, 64, 212, 420, '800', 52, 30, SANS_FONT, '#FFFFFF');
  const pairMeasure = Math.min(420, ctx.measureText(m.coinTitle).width);
  const bx = 64 + pairMeasure + 20;
  drawRoundedRect(ctx, bx, 174, 155, 38, 10);
  ctx.fillStyle = m.isShort ? 'rgba(244, 63, 94, 0.18)' : 'rgba(16, 185, 129, 0.18)';
  ctx.fill();
  ctx.strokeStyle = m.isShort ? 'rgba(244, 63, 94, 0.5)' : 'rgba(16, 185, 129, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  drawFittedText(ctx, m.sideLabel, bx + 77.5, 193, 140, '700', 16, 11, SANS_FONT, m.isShort ? '#FDA4AF' : '#6EE7B7', 'center', 'middle');

  const metaLine = [row.strategy?.trim(), row.timeframe?.trim(), row.orderType?.trim()].filter(Boolean).join(' · ') || (isFa ? 'فیوچرز پرپچوال' : 'PERPETUAL FUTURES');
  drawFittedText(ctx, metaLine, 64, 248, 560, '500', 17, 12, SANS_FONT, '#94A3B8');

  // Hero Metric
  const heroColor = m.isPositive ? '#22C55E' : '#F43F5E';
  const mainNum =
    m.roePct !== null
      ? `${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%`
      : showDollar && m.pnl !== null
        ? formatSignedUsd(m.pnl)
        : m.rr !== null
          ? `1:${m.rr.toFixed(2)}`
          : m.statusText;
  drawFittedText(ctx, mainNum, 64, 376, 590, '800', 96, 46, MONO_FONT, heroColor);

  const subMetric =
    showDollar && m.pnl !== null && m.roePct !== null
      ? isFa
        ? `سود خالص: ${formatSignedUsd(m.pnl)}`
        : `Net PnL: ${formatSignedUsd(m.pnl)}`
      : m.rr !== null
        ? isFa
          ? `ریسک به ریوارد 1:${m.rr.toFixed(2)}`
          : `Risk : Reward  1:${m.rr.toFixed(2)}`
        : '';
  if (subMetric) {
    drawFittedText(ctx, subMetric, 64, 430, 560, '700', 30, 18, MONO_FONT, '#E2E8F0');
  }

  if (m.closedPct > 0) {
    drawFittedText(
      ctx,
      isFa
        ? `سیو سود ${Number(m.closedPct.toFixed(1))}%  ·  باقی‌مانده ${Number(m.remainingPct.toFixed(1))}%`
        : `Partial Closed ${Number(m.closedPct.toFixed(1))}%  ·  Remaining ${Number(m.remainingPct.toFixed(1))}%`,
      64,
      470,
      560,
      '600',
      16,
      12,
      SANS_FONT,
      '#CBD5E1'
    );
  }

  // Bottom 4-column bar
  drawRoundedRect(ctx, 64, 524, W - 128, 128, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const specs = [
    { label: isFa ? 'قیمت ورود' : 'ENTRY PRICE', val: m.entryVal, color: '#F8FAFC' },
    { label: m.exitOrTpLabel, val: m.exitOrTpVal, color: row.exitPrice !== null ? '#F8FAFC' : '#4ADE80' },
    { label: isFa ? 'حد ضرر' : 'STOP LOSS', val: m.slVal, color: '#FB7185' },
    showDollar
      ? {
          label: isFa ? 'مارجین / حجم' : 'MARGIN / SIZE',
          val:
            row.margin !== null
              ? `${formatUsd(row.margin)}${m.originalSize !== null ? ` / ${formatUsd(m.originalSize)}` : ''}`
              : '—',
          color: '#E6C884',
        }
      : { label: isFa ? 'ریسک به ریوارد' : 'RISK : REWARD', val: m.rr !== null ? `1:${m.rr.toFixed(2)}` : '—', color: '#A78BFA' },
  ];

  const boxW = (W - 128) / specs.length;
  specs.forEach((s, i) => {
    const sx = 64 + i * boxW + 24;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(64 + i * boxW, 546);
      ctx.lineTo(64 + i * boxW, 630);
      ctx.stroke();
    }
    drawFittedText(ctx, s.label, sx, 550, boxW - 44, '600', 13, 10, SANS_FONT, '#94A3B8', 'left', 'top');
    drawFittedText(ctx, s.val, sx, 582, boxW - 44, '700', 24, 13, MONO_FONT, s.color, 'left', 'top');
  });

  drawFittedText(
    ctx,
    isFa ? 'AlarmView · گزارش حرفه‌ای اکسل ترید' : 'AlarmView · Trade Excel Pro Snapshot',
    64,
    688,
    500,
    '500',
    14,
    11,
    SANS_FONT,
    '#64748B',
    'left',
    'middle'
  );
  drawFittedText(
    ctx,
    isFa
      ? showDollar
        ? 'نمایش کامل مبلغ'
        : 'حالت مخفی (فقط درصد ROE)'
      : showDollar
        ? 'Full Metrics'
        : 'Privacy Mode (% ROE)',
    W - 64,
    688,
    300,
    '600',
    14,
    11,
    SANS_FONT,
    '#94A3B8',
    'right',
    'middle'
  );
}

// ---------------------------------------------------------------------------
// TEMPLATE 3: Aurora Glass (Centered Glass Spotlight & Neon Glow)
// ---------------------------------------------------------------------------
function renderAuroraGlassTemplate(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  row: CryptoTradeRow,
  m: CardMetrics,
  showDollar: boolean,
  lang: AppLang
) {
  const isFa = lang === 'fa';
  ctx.fillStyle = '#05070C';
  ctx.fillRect(0, 0, W, H);

  // Dual atmospheric radial orbs
  const orb1 = ctx.createRadialGradient(W * 0.25, H * 0.2, 20, W * 0.25, H * 0.2, 480);
  orb1.addColorStop(0, m.isPositive ? 'rgba(16, 185, 129, 0.34)' : 'rgba(244, 63, 94, 0.34)');
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, H);

  const orb2 = ctx.createRadialGradient(W * 0.8, H * 0.78, 20, W * 0.8, H * 0.78, 460);
  orb2.addColorStop(0, m.isPositive ? 'rgba(56, 189, 248, 0.22)' : 'rgba(249, 115, 22, 0.22)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, W, H);

  // Frosted Glass Container
  drawRoundedRect(ctx, 76, 58, W - 152, H - 116, 30);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.fill();
  const glassStroke = ctx.createLinearGradient(76, 58, W - 76, H - 58);
  glassStroke.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  glassStroke.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  glassStroke.addColorStop(1, m.isPositive ? 'rgba(52, 211, 153, 0.35)' : 'rgba(251, 113, 133, 0.35)');
  ctx.strokeStyle = glassStroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top center kicker
  drawFittedText(
    ctx,
    `${m.exchangeTitle}  ·  ${m.modeLabel}  ·  ${m.timestampStr}`,
    W / 2,
    112,
    920,
    '600',
    15,
    11,
    SANS_FONT,
    '#CBD5E1',
    'center',
    'middle'
  );

  // Pair & Side centered
  drawFittedText(
    ctx,
    `${m.coinTitle}   ·   ${m.sideLabel}`,
    W / 2,
    182,
    960,
    '800',
    44,
    26,
    SANS_FONT,
    '#FFFFFF',
    'center',
    'middle'
  );

  // Center luminous outcome
  const heroColor = m.isPositive ? '#4ADE80' : '#FB7185';
  const heroPrimary =
    showDollar && m.pnl !== null
      ? formatSignedUsd(m.pnl)
      : m.roePct !== null
        ? `${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%`
        : m.rr !== null
          ? `1:${m.rr.toFixed(2)}`
          : m.statusText;

  drawFittedText(ctx, heroPrimary, W / 2, 314, 940, '800', 112, 52, MONO_FONT, heroColor, 'center', 'middle');

  const subRow = [
    m.roePct !== null && showDollar ? `ROE ${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%` : '',
    m.rr !== null ? `R:R 1:${m.rr.toFixed(2)}` : '',
    m.closedPct > 0
      ? isFa
        ? `سیو سود ${Number(m.closedPct.toFixed(0))}%`
        : `Partial ${Number(m.closedPct.toFixed(0))}%`
      : '',
    m.statusText,
  ]
    .filter(Boolean)
    .join('   ·   ');

  drawFittedText(ctx, subRow, W / 2, 412, 920, '700', 22, 14, MONO_FONT, '#E2E8F0', 'center', 'middle');

  // Hairline divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(132, 470);
  ctx.lineTo(W - 132, 470);
  ctx.stroke();

  // Bottom 4 balanced glass metrics
  const items = [
    { k: isFa ? 'ورود' : 'ENTRY', v: m.entryVal, c: '#FFFFFF' },
    { k: m.exitOrTpLabel, v: m.exitOrTpVal, c: row.exitPrice !== null ? '#FFFFFF' : '#4ADE80' },
    { k: isFa ? 'حد ضرر' : 'STOP LOSS', v: m.slVal, c: '#FDA4AF' },
    showDollar
      ? {
          k: isFa ? 'مارجین / حجم' : 'MARGIN / SIZE',
          v:
            row.margin !== null
              ? `${formatUsd(row.margin)}${m.originalSize !== null ? ` / ${formatUsd(m.originalSize)}` : ''}`
              : '—',
          c: '#FDE68A',
        }
      : { k: isFa ? 'تایم‌فریم' : 'TIMEFRAME', v: row.timeframe || '—', c: '#C4B5FD' },
  ];

  const colSpan = (W - 264) / items.length;
  items.forEach((it, idx) => {
    const cx = 132 + idx * colSpan + colSpan / 2;
    drawFittedText(ctx, it.k, cx, 520, colSpan - 20, '600', 13, 10, SANS_FONT, '#94A3B8', 'center', 'middle');
    drawFittedText(ctx, it.v, cx, 562, colSpan - 20, '700', 24, 13, MONO_FONT, it.c, 'center', 'middle');
  });

  drawFittedText(
    ctx,
    isFa ? 'ALARMVIEW · کارت شیشه‌ای نتیجه معامله' : 'ALARMVIEW · AURORA GLASS SNAPSHOT',
    W / 2,
    650,
    700,
    '600',
    12,
    10,
    SANS_FONT,
    'rgba(255,255,255,0.42)',
    'center',
    'middle'
  );
}

// ---------------------------------------------------------------------------
// TEMPLATE 4: Light Editorial (Warm Ivory Swiss Print Poster)
// ---------------------------------------------------------------------------
function renderLightEditorialTemplate(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  row: CryptoTradeRow,
  m: CardMetrics,
  showDollar: boolean,
  lang: AppLang
) {
  const isFa = lang === 'fa';
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);

  // Crisp subtle hairline border frame
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 18);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top Editorial Bar
  drawFittedText(ctx, m.exchangeTitle, 74, 82, 420, '800', 24, 16, SANS_FONT, '#0F172A', 'left', 'middle');
  drawFittedText(ctx, `${m.modeLabel} · ${m.timestampStr}`, W - 74, 82, 540, '600', 14, 10, MONO_FONT, '#475569', 'right', 'middle');

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(74, 120);
  ctx.lineTo(W - 74, 120);
  ctx.stroke();

  // Pair & Side Banner
  drawFittedText(ctx, m.coinTitle, 74, 210, 560, '800', 58, 34, SANS_FONT, '#0F172A');

  // Status + Side tag pill on top right of main grid
  drawRoundedRect(ctx, W - 270, 166, 196, 46, 23);
  ctx.fillStyle = m.isShort ? '#FFE4E6' : '#DCFCE7';
  ctx.fill();
  ctx.strokeStyle = m.isShort ? '#FDA4AF' : '#86EFAC';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawFittedText(ctx, `${m.sideLabel}`, W - 172, 189, 170, '800', 16, 11, SANS_FONT, m.isShort ? '#BE123C' : '#15803D', 'center', 'middle');

  // Outcome Display
  const inkColor = m.isPositive ? '#047857' : '#BE123C';
  const bigStr =
    showDollar && m.pnl !== null
      ? formatSignedUsd(m.pnl)
      : m.roePct !== null
        ? `${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}%`
        : m.rr !== null
          ? `1:${m.rr.toFixed(2)}`
          : m.statusText;

  drawFittedText(ctx, bigStr, 74, 358, 720, '800', 108, 48, MONO_FONT, inkColor);

  const secondaryRight =
    m.roePct !== null && showDollar
      ? `${m.roePct >= 0 ? '+' : ''}${m.roePct.toFixed(2)}% ROE`
      : m.rr !== null
        ? `R:R 1:${m.rr.toFixed(2)}`
        : m.statusText;
  drawFittedText(ctx, secondaryRight, W - 74, 336, 360, '800', 36, 20, MONO_FONT, '#0F172A', 'right', 'alphabetic');
  drawFittedText(
    ctx,
    isFa
      ? `وضعیت: ${m.statusText}${m.closedPct > 0 ? ` · ${Number(m.closedPct.toFixed(0))}% سیو سود` : ''}`
      : `STATUS: ${m.statusText}${m.closedPct > 0 ? ` · ${Number(m.closedPct.toFixed(0))}% PARTIAL` : ''}`,
    W - 74,
    370,
    360,
    '700',
    15,
    11,
    SANS_FONT,
    '#B45309',
    'right',
    'alphabetic'
  );

  // Horizontal rule
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.moveTo(74, 434);
  ctx.lineTo(W - 74, 434);
  ctx.stroke();

  // Specs Table
  const rowsData = [
    { k: isFa ? 'قیمت ورود' : 'ENTRY PRICE', v: m.entryVal },
    { k: m.exitOrTpLabel, v: m.exitOrTpVal },
    { k: isFa ? 'حد ضرر' : 'STOP LOSS', v: m.slVal },
    { k: isFa ? 'ریسک به ریوارد' : 'RISK : REWARD', v: m.rr !== null ? `1:${m.rr.toFixed(2)}` : '—' },
    showDollar
      ? {
          k: isFa ? 'مارجین / حجم' : 'MARGIN / SIZE',
          v:
            row.margin !== null
              ? `${formatUsd(row.margin)}${m.originalSize !== null ? ` / ${formatUsd(m.originalSize)}` : ''}`
              : '—',
        }
      : { k: isFa ? 'استراتژی / تایم‌فریم' : 'STRATEGY / TF', v: [row.strategy, row.timeframe].filter(Boolean).join(' · ') || '—' },
  ];

  const colW = (W - 148) / rowsData.length;
  rowsData.forEach((cell, i) => {
    const cx = 74 + i * colW;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
      ctx.beginPath();
      ctx.moveTo(cx - 12, 466);
      ctx.lineTo(cx - 12, 566);
      ctx.stroke();
    }
    drawFittedText(ctx, cell.k, cx, 474, colW - 24, '700', 12, 9, SANS_FONT, '#64748B', 'left', 'top');
    drawFittedText(ctx, cell.v, cx, 506, colW - 24, '800', 22, 12, MONO_FONT, '#0F172A', 'left', 'top');
  });

  // Footer Bar
  ctx.fillStyle = '#0F172A';
  drawRoundedRect(ctx, 74, 616, W - 148, 58, 12);
  ctx.fill();
  drawFittedText(
    ctx,
    isFa ? 'اکسل ترید AlarmView · نسخه چاپ' : 'ALARMVIEW TRADE EXCEL  ·  PRINT EDITION',
    100,
    645,
    500,
    '700',
    13,
    10,
    SANS_FONT,
    '#E6C884',
    'left',
    'middle'
  );
  drawFittedText(
    ctx,
    isFa
      ? showDollar
        ? 'گزارش تاییدشده سود و ضرر'
        : 'حالت مخفی (فقط درصد ROE)'
      : showDollar
        ? 'VERIFIED PNL SNAPSHOT'
        : 'PRIVACY ROE SNAPSHOT',
    W - 100,
    645,
    400,
    '600',
    13,
    10,
    SANS_FONT,
    '#CBD5E1',
    'right',
    'middle'
  );
}

const LOGICAL_CARD_W = 1280;
const LOGICAL_CARD_H = 760;
const THUMB_CARD_W = 384;
const THUMB_CARD_H = 228;

const TEMPLATE_RENDERERS: Record<
  CardTemplateId,
  (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    r: CryptoTradeRow,
    m: CardMetrics,
    show: boolean,
    lang: AppLang
  ) => void
> = {
  certificate: renderGoldCertificateTemplate,
  terminal: renderExchangeTerminalTemplate,
  glass: renderAuroraGlassTemplate,
  swiss: renderLightEditorialTemplate,
};

function renderCardDataUrl(
  row: CryptoTradeRow,
  metrics: CardMetrics,
  templateId: CardTemplateId,
  showDollar: boolean,
  lang: AppLang,
  outW: number,
  outH: number,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.92
): string {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.save();
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, outW, outH);
  }
  if (outW !== LOGICAL_CARD_W || outH !== LOGICAL_CARD_H) {
    ctx.scale(outW / LOGICAL_CARD_W, outH / LOGICAL_CARD_H);
  }
  TEMPLATE_RENDERERS[templateId](ctx, LOGICAL_CARD_W, LOGICAL_CARD_H, row, metrics, showDollar, lang);
  ctx.restore();
  return mimeType === 'image/jpeg'
    ? canvas.toDataURL('image/jpeg', quality)
    : canvas.toDataURL('image/png');
}

function dataUrlToBlobSync(dataUrl: string): Blob | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /^data:([^;]+);base64$/i.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  try {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function TradePnlCardModal({
  row,
  excelMode,
  lang,
  onClose,
  onShareTelegramPhoto,
}: TradePnlCardModalProps) {
  const t = CRYPTO_LABELS[lang];
  const [showDollar, setShowDollar] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState<CardTemplateId>('certificate');
  const [thumbs, setThumbs] = useState<Record<CardTemplateId, string> | null>(null);
  const [activePreviewUrl, setActivePreviewUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const renderCacheRef = useRef<Map<string, string>>(new Map());

  const metrics = useMemo(
    () => (row ? extractPnlCardMetrics(row, excelMode, lang) : null),
    [row, excelMode, lang]
  );

  useEffect(() => {
    renderCacheRef.current.clear();
  }, [row, excelMode, lang]);

  useEffect(() => {
    if (!row || !metrics) {
      setThumbs(null);
      setActivePreviewUrl('');
      return;
    }

    const dollarKey = showDollar ? '1' : '0';
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const nextThumbs = {} as Record<CardTemplateId, string>;
      (['certificate', 'terminal', 'glass', 'swiss'] as const).forEach((tplId) => {
        const thumbKey = `t:${lang}:${tplId}:${dollarKey}`;
        let url = renderCacheRef.current.get(thumbKey);
        if (!url) {
          url = renderCardDataUrl(
            row,
            metrics,
            tplId,
            showDollar,
            lang,
            THUMB_CARD_W,
            THUMB_CARD_H
          );
          renderCacheRef.current.set(thumbKey, url);
        }
        nextThumbs[tplId] = url;
      });
      if (!cancelled) {
        setThumbs(nextThumbs);
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [row, metrics, showDollar, lang]);

  useEffect(() => {
    if (!row || !metrics) {
      setActivePreviewUrl('');
      return;
    }
    const fullKey = `f:${lang}:${selectedTemplate}:${showDollar ? '1' : '0'}`;
    let url = renderCacheRef.current.get(fullKey);
    if (!url) {
      url = renderCardDataUrl(
        row,
        metrics,
        selectedTemplate,
        showDollar,
        lang,
        LOGICAL_CARD_W,
        LOGICAL_CARD_H
      );
      renderCacheRef.current.set(fullKey, url);
    }
    setActivePreviewUrl(url);
  }, [row, metrics, selectedTemplate, showDollar, lang]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, onClose]);

  if (!row) return null;

  const templateOptions: { id: CardTemplateId; label: string }[] = [
    { id: 'certificate', label: t.pnlCardStyleCertificate },
    { id: 'terminal', label: t.pnlCardStyleTerminal },
    { id: 'glass', label: t.pnlCardStyleGlass },
    { id: 'swiss', label: t.pnlCardStyleSwiss },
  ];

  const safeCoinName = (row.coin || 'trade').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const filename = `${safeCoinName}-${selectedTemplate}-pnl.png`;

  const getPngBlob = (): Blob | null => {
    if (!activePreviewUrl) return null;
    return dataUrlToBlobSync(activePreviewUrl);
  };

  const handleDownload = () => {
    if (!activePreviewUrl) return;
    const blob = getPngBlob();
    const objectUrl = blob ? URL.createObjectURL(blob) : activePreviewUrl;
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (blob) {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    }
    setShareNote(t.pnlCardSavedHint);
    window.setTimeout(() => setShareNote(null), 2600);
  };

  const handleCopy = async () => {
    try {
      const blob = getPngBlob();
      if (!blob || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        handleDownload();
        return;
      }
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      setCopied(true);
      setShareNote(t.pnlCardCopiedHint);
      window.setTimeout(() => {
        setCopied(false);
        setShareNote(null);
      }, 2200);
    } catch {
      handleDownload();
    }
  };

  const handleSendToTelegram = async () => {
    if (!row || !onShareTelegramPhoto || sendingTelegram || !metrics) {
      return;
    }
    setSendingTelegram(true);
    try {
      // Export compact high-quality JPEG (typically ~140-220KB vs 1.2MB+ PNG for the Gold Certificate)
      // so uploads fly through Nginx reverse proxies and Telegram sendPhoto reliably.
      const compactJpegUrl =
        renderCardDataUrl(
          row,
          metrics,
          selectedTemplate,
          showDollar,
          lang,
          LOGICAL_CARD_W,
          LOGICAL_CARD_H,
          'image/jpeg',
          0.9
        ) || activePreviewUrl;

      if (!compactJpegUrl) return;

      const parts = [
        `${metrics.sideLabel} · ${metrics.statusText}`,
        metrics.rr !== null ? `R:R 1:${metrics.rr.toFixed(2)}` : '',
        showDollar && metrics.pnl !== null
          ? `${t.netPnlShort} ${formatSignedUsd(metrics.pnl)}`
          : '',
        metrics.roePct !== null
          ? `ROE ${metrics.roePct >= 0 ? '+' : ''}${metrics.roePct.toFixed(2)}%`
          : '',
      ].filter(Boolean);

      const res = await onShareTelegramPhoto({
        dataUrl: compactJpegUrl,
        caption: parts.join('\n'),
        coin: row.coin || undefined,
        mode: excelMode,
      });
      setShareNote(
        res.ok
          ? t.pnlCardTelegramSent
          : res.error || t.pnlCardTelegramFailed
      );
      window.setTimeout(() => setShareNote(null), 3200);
    } catch {
      setShareNote(t.pnlCardTelegramFailed);
      window.setTimeout(() => setShareNote(null), 3200);
    } finally {
      setSendingTelegram(false);
    }
  };

  const handleShare = async () => {
    // Convert synchronously so navigator.share keeps transient user-gesture activation on mobile/WebView
    const blob = getPngBlob();
    if (!blob) return;

    try {
      const file = new File([blob], filename, { type: 'image/png' });
      const titleText =
        lang === 'fa'
          ? `کارت سود ${row.coin || 'کریپتو'}`
          : `${row.coin || 'Crypto'} PnL Card`;
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          files: [file],
          title: titleText,
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }

    // Inside Telegram Mini App, native WebView blocks clipboard image writes & <a download>.
    // Deliver directly to the user's Telegram chat so Share works in 1 tap.
    if (isInsideTelegramMiniApp() && onShareTelegramPhoto) {
      await handleSendToTelegram();
      return;
    }

    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setShareNote(t.pnlCardCopiedHint);
        window.setTimeout(() => {
          setCopied(false);
          setShareNote(null);
        }, 2200);
        return;
      }
    } catch {
      // Fallback to direct download below
    }
    handleDownload();
  };

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 md:p-5 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/[0.10] shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
      >
        {/* Header */}
        <div className="px-4 md:px-5 py-3 border-b border-slate-200 dark:border-[#24242A] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {t.pnlCardTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
              {t.pnlCardSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDollar((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2C2C34] bg-slate-50 dark:bg-[#18181E] text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#22222A] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {showDollar ? (
                <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span>{t.pnlCardShowDollar}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeBtn}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E1E24] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Main Scrollable Content: Big Active Image + 4 Live Variants Strip */}
        <div className="p-3.5 md:p-5 overflow-y-auto flex-1 bg-slate-100/80 dark:bg-[#09090B] space-y-3.5">
          {/* Active Large Card Preview */}
          <div className="w-full flex flex-col items-center">
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt={
                  lang === 'fa'
                    ? `کارت سود ${row.coin || 'کریپتو'}`
                    : `${row.coin || 'Crypto'} PnL Card (${selectedTemplate})`
                }
                referrerPolicy="no-referrer"
                className="w-full max-h-[42vh] object-contain rounded-xl border border-slate-200 dark:border-white/[0.10] shadow-lg select-auto"
              />
            ) : (
              <div className="w-full aspect-[1280/760] rounded-xl bg-slate-900 animate-pulse" />
            )}
          </div>

          {/* 4 Distinct Card Variants Comparison Gallery */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
              {t.pnlCardPickHint}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {templateOptions.map((tpl) => {
                const thumbUrl = thumbs?.[tpl.id] ?? '';
                const isSelected = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`group text-start rounded-xl p-1.5 border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-amber-500 dark:border-[#E6C884] bg-amber-50/70 dark:bg-[#E6C884]/10 ring-1 ring-amber-400/50 dark:ring-[#E6C884]/40'
                        : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141418] hover:border-slate-300 dark:hover:border-white/[0.20]'
                    }`}
                  >
                    <div className="aspect-[1280/760] w-full overflow-hidden rounded-lg bg-slate-900">
                      {thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt={tpl.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div
                      className={`mt-1.5 px-0.5 text-[11px] font-semibold truncate ${
                        isSelected
                          ? 'text-amber-800 dark:text-[#F0D590]'
                          : 'text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {tpl.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-zinc-400 text-center">
            {shareNote ?? t.pnlCardLongHint}
          </p>
        </div>

        {/* Footer Actions: Copy / Share / Telegram / Download */}
        <div className="px-4 md:px-5 py-3 border-t border-slate-200 dark:border-[#24242A] bg-white dark:bg-[#121216] flex flex-wrap items-center justify-end gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#2C2C34] bg-slate-50 dark:bg-[#1A1A20] hover:bg-slate-100 dark:hover:bg-[#24242C] text-slate-800 dark:text-zinc-200 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{copied ? t.pnlCardCopied : t.pnlCardCopy}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-violet-300 dark:border-violet-700/60 bg-violet-50 dark:bg-violet-950/35 hover:bg-violet-100 dark:hover:bg-violet-900/45 text-violet-700 dark:text-violet-300 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.pnlCardShare}</span>
          </button>

          {onShareTelegramPhoto && (
            <button
              type="button"
              disabled={sendingTelegram || !activePreviewUrl}
              onClick={() => void handleSendToTelegram()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700/60 bg-indigo-50 dark:bg-indigo-950/35 hover:bg-indigo-100 dark:hover:bg-indigo-900/45 text-indigo-700 dark:text-indigo-200 font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{sendingTelegram ? t.pnlCardSending : t.pnlCardTelegram}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.pnlCardDownload}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
