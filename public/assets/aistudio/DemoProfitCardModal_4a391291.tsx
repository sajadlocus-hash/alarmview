import React, { useMemo, useState } from 'react';
import { Check, Download, Send, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { DemoPositionRecord } from '../types/trading';
import type { Lang } from '../i18n/translations';

interface DemoProfitCardModalProps {
  isOpen: boolean;
  position: DemoPositionRecord | null;
  livePrice: number | null;
  lang: Lang;
  hasTelegram: boolean;
  onClose: () => void;
  onSendTelegramCard: (positionId: string) => Promise<void>;
}

function fmtPrice(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p >= 1000) return p.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (p >= 1) return p.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return p.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function computeStats(pos: DemoPositionRecord, livePrice: number | null) {
  const activePrice =
    pos.status === 'closed'
      ? pos.exitPrice ?? pos.entryPrice
      : livePrice && Number.isFinite(livePrice)
      ? livePrice
      : pos.entryPrice;

  const rawPnl =
    pos.direction === 'LONG'
      ? (activePrice - pos.entryPrice) * pos.qty
      : (pos.entryPrice - activePrice) * pos.qty;
  const netPnl = pos.status === 'closed' ? pos.realizedPnl ?? rawPnl : rawPnl;
  const roe = pos.margin > 0 ? (netPnl / pos.margin) * 100 : 0;

  let currentR = 0;
  if (pos.stopLoss) {
    const risk =
      pos.direction === 'LONG' ? pos.entryPrice - pos.stopLoss : pos.stopLoss - pos.entryPrice;
    if (risk > 0) {
      const move =
        pos.direction === 'LONG' ? activePrice - pos.entryPrice : pos.entryPrice - activePrice;
      currentR = Number((move / risk).toFixed(2));
    }
  }

  let plannedRR = 0;
  if (pos.stopLoss && pos.takeProfit) {
    const risk =
      pos.direction === 'LONG' ? pos.entryPrice - pos.stopLoss : pos.stopLoss - pos.entryPrice;
    const reward =
      pos.direction === 'LONG' ? pos.takeProfit - pos.entryPrice : pos.entryPrice - pos.takeProfit;
    if (risk > 0 && reward > 0) {
      plannedRR = Number((reward / risk).toFixed(2));
    }
  }

  return { activePrice, netPnl, roe, currentR, plannedRR };
}

export const DemoProfitCardModal: React.FC<DemoProfitCardModalProps> = ({
  isOpen,
  position,
  livePrice,
  lang,
  hasTelegram,
  onClose,
  onSendTelegramCard,
}) => {
  const [sendingTg, setSendingTg] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const stats = useMemo(
    () => (position ? computeStats(position, livePrice) : null),
    [position, livePrice]
  );

  if (!isOpen || !position || !stats) return null;

  const isWin = stats.netPnl >= 0;
  const roeStr = `${stats.roe >= 0 ? '+' : ''}${stats.roe.toFixed(2)}%`;
  const pnlStr = `${stats.netPnl >= 0 ? '+' : '-'}$${Math.abs(stats.netPnl).toFixed(2)}`;
  const rrDisplay = position.stopLoss
    ? `${stats.currentR >= 0 ? '+' : ''}${stats.currentR}R`
    : stats.plannedRR > 0
    ? `1:${stats.plannedRR}`
    : '—';

  const handleDownloadPng = () => {
    const W = 1200;
    const H = 675;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accent = isWin ? '#10b981' : '#f43f5e';
    const dirCol = position.direction === 'LONG' ? '#10b981' : '#f43f5e';

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#080808');
    bgGrad.addColorStop(1, '#141414');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(960, 140, 20, 960, 140, 480);
    glow.addColorStop(0, isWin ? 'rgba(16,185,129,0.22)' : 'rgba(244,63,94,0.22)');
    glow.addColorStop(1, 'rgba(20,20,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#242424';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, W - 64, H - 64);

    ctx.fillStyle = '#a1a1a1';
    ctx.font = '600 20px Inter, system-ui, sans-serif';
    ctx.fillText('CRYPTO TRADE EXCEL · DEMO FUTURES PNL CARD', 72, 92);

    // Direction + Leverage pill box
    ctx.fillStyle = position.direction === 'LONG' ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)';
    ctx.strokeStyle = dirCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(880, 58, 248, 46, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = dirCol;
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${position.direction} · ${position.leverage}x`, 1004, 88);
    ctx.textAlign = 'left';

    // Pair Title
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 54px Inter, system-ui, sans-serif';
    ctx.fillText(position.symbol, 72, 182);

    ctx.fillStyle = '#737373';
    ctx.font = '500 20px Inter, system-ui, sans-serif';
    ctx.fillText(
      `Position #${position.id} · ${position.status === 'closed' ? 'CLOSED REALIZED PNL' : 'OPEN UNREALIZED PNL'} · VIRTUAL DEMO FUNDS`,
      72,
      220
    );

    // Big ROE
    ctx.fillStyle = accent;
    ctx.font = '800 106px Inter, system-ui, sans-serif';
    ctx.fillText(roeStr, 72, 362);

    // Net PnL
    ctx.fillStyle = '#e5e5e5';
    ctx.font = '700 40px Inter, system-ui, sans-serif';
    ctx.fillText(`Net PnL: ${pnlStr} USDT`, 72, 428);

    // Divider
    ctx.strokeStyle = '#242424';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(72, 474);
    ctx.lineTo(W - 72, 474);
    ctx.stroke();

    const cols = [
      { label: 'ENTRY PRICE', val: `$${fmtPrice(position.entryPrice)}`, x: 72, color: '#f8fafc' },
      {
        label: position.status === 'closed' ? 'EXIT PRICE' : 'MARK PRICE',
        val: `$${fmtPrice(stats.activePrice)}`,
        x: 360,
        color: '#f8fafc',
      },
      { label: 'MARGIN USED', val: `$${position.margin.toFixed(2)}`, x: 648, color: '#f8fafc' },
      { label: 'R:R RATIO', val: rrDisplay, x: 920, color: accent },
    ];
    for (const c of cols) {
      ctx.fillStyle = '#737373';
      ctx.font = '600 17px Inter, system-ui, sans-serif';
      ctx.fillText(c.label, c.x, 524);
      ctx.fillStyle = c.color;
      ctx.font = '700 32px Inter, system-ui, sans-serif';
      ctx.fillText(c.val, c.x, 568);
    }

    const link = document.createElement('a');
    link.download = `demo-pnl-${position.symbol}-${position.id}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setFeedback(
      lang === 'fa' ? 'تصویر کارت سود با موفقیت ذخیره شد.' : 'Profit card PNG downloaded.'
    );
  };

  const handleSendTg = async () => {
    setSendingTg(true);
    setFeedback(null);
    try {
      await onSendTelegramCard(position.id);
      setFeedback(
        lang === 'fa' ? 'کارت سود با موفقیت به تلگرام ارسال شد!' : 'Profit card sent to Telegram!'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to send card.');
    } finally {
      setSendingTg(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {lang === 'fa'
              ? `کارت سود و زیان صرافی دمو · #${position.id}`
              : `Demo Exchange PnL Card · #${position.id}`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Exchange Card */}
        <div className="p-5">
          <div
            dir="ltr"
            className="relative overflow-hidden rounded-xl bg-slate-950 border border-slate-800 p-6 text-slate-100"
          >
            <div
              className={`pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full blur-3xl opacity-25 ${
                isWin ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Crypto Trade Excel · Demo Simulator
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold border ${
                  position.direction === 'LONG'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                }`}
              >
                {position.direction === 'LONG' ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {position.direction} · {position.leverage}x
                </span>
              </span>
            </div>

            <div className="mt-4">
              <div className="text-2xl font-extrabold text-white tracking-tight">
                {position.symbol}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                #{position.id} · {position.status === 'closed' ? 'Closed Realized' : 'Open Live'} ·
                Virtual Funds
              </div>
            </div>

            <div className="mt-5">
              <div
                className={`font-mono-num text-4xl sm:text-5xl font-extrabold tracking-tight ${
                  isWin ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {roeStr}
              </div>
              <div className="font-mono-num text-lg font-bold text-slate-200 mt-1">
                {pnlStr} USDT
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-[10px] text-slate-500 uppercase">Entry</div>
                <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                  ${fmtPrice(position.entryPrice)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase">
                  {position.status === 'closed' ? 'Exit' : 'Mark Price'}
                </div>
                <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                  ${fmtPrice(stats.activePrice)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase">Margin</div>
                <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                  ${position.margin.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase">R:R Ratio</div>
                <div
                  className={`font-mono-num text-sm font-bold mt-0.5 ${
                    isWin ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {rrDisplay}
                </div>
              </div>
            </div>
          </div>

          {feedback && (
            <div className="mt-3 px-3 py-2 rounded-md text-xs font-medium bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'fa' ? 'دانلود عکس کارت (PNG)' : 'Download PNG Card'}</span>
          </button>

          {hasTelegram && (
            <button
              type="button"
              disabled={sendingTg}
              onClick={handleSendTg}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {sendingTg
                  ? lang === 'fa'
                    ? 'در حال ارسال...'
                    : 'Sending...'
                  : lang === 'fa'
                  ? 'ارسال کارت به تلگرام'
                  : 'Send to Telegram'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            {lang === 'fa' ? 'بستن' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
