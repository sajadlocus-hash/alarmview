import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { ChecklistItemConfig, CryptoTradeRow } from '../types/cryptoTrade';
import { ExcelMode } from '../types/trade';
import {
  buildCryptoTradesCsvArtifact,
  buildCryptoTradesXlsxArtifact,
  buildTradeExcelShareText,
  computeTradeExcelStats,
  downloadBlobSafe,
} from '../utils/cryptoExcelIO';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { isInsideTelegramMiniApp } from '../utils/telegramWebApp';
import { formatSignedUsd } from '../utils/tradeCalculations';
import type { TradeExcelTelegramSummary } from '../TradeExcelView';

export type ShareScope = 'all' | 'filtered' | 'selected';

interface TradeExcelShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  excelMode: ExcelMode;
  allRows: CryptoTradeRow[];
  filteredRows: CryptoTradeRow[];
  selectedRows: CryptoTradeRow[];
  initialScope?: ShareScope;
  initialBalance: number;
  checklistItems: ChecklistItemConfig[];
  lang: AppLang;
  onSendTelegramSummary?: (
    summary: TradeExcelTelegramSummary
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendTelegramExcel?: (payload: {
    base64: string;
    filename: string;
    mode?: string;
    totalTrades?: number;
    openCount?: number;
    winCount?: number;
    lossCount?: number;
    beCount?: number;
    netPnl?: number;
    initialBalance?: number;
    hideAmounts?: boolean;
    recentSymbols?: string[];
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
}

export function TradeExcelShareModal({
  isOpen,
  onClose,
  excelMode,
  allRows,
  filteredRows,
  selectedRows,
  initialScope = 'all',
  initialBalance,
  checklistItems,
  lang,
  onSendTelegramSummary,
  onSendTelegramExcel,
}: TradeExcelShareModalProps) {
  const t = CRYPTO_LABELS[lang];
  const isFa = lang === 'fa';
  const [scope, setScope] = useState<ShareScope>(initialScope);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialScope === 'selected' && selectedRows.length > 0) {
      setScope('selected');
    } else if (initialScope === 'filtered' && filteredRows.length > 0) {
      setScope('filtered');
    } else {
      setScope('all');
    }
    setFeedback(null);
    setCopiedText(false);
  }, [isOpen, initialScope, selectedRows.length, filteredRows.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const targetRows = useMemo(() => {
    if (scope === 'selected') return selectedRows;
    if (scope === 'filtered') return filteredRows;
    return allRows;
  }, [scope, selectedRows, filteredRows, allRows]);

  const modeLabel = useMemo(() => {
    if (excelMode === 'backtest') return t.modeBacktest;
    if (excelMode === 'forward') return t.modeForward;
    if (excelMode === 'prop') return t.modeProp;
    return t.modeLive;
  }, [excelMode, t]);

  const stats = useMemo(
    () => computeTradeExcelStats(targetRows, initialBalance),
    [targetRows, initialBalance]
  );

  const shareText = useMemo(
    () =>
      buildTradeExcelShareText({
        rows: targetRows,
        modeLabel,
        initialBalance,
        lang,
        hideAmounts,
      }),
    [targetRows, modeLabel, initialBalance, lang, hideAmounts]
  );

  const baseFilename = useMemo(() => {
    const modeSlug =
      excelMode === 'live'
        ? 'trade-excel'
        : excelMode === 'backtest'
          ? 'backtest-trades'
          : excelMode === 'forward'
            ? 'forward-trades'
            : 'prop-trades';
    const scopeSlug =
      scope === 'selected'
        ? '-selected'
        : scope === 'filtered'
          ? '-filtered'
          : '';
    return `${modeSlug}${scopeSlug}`;
  }, [excelMode, scope]);

  if (!isOpen) return null;

  const showStatus = (
    text: string,
    tone: 'success' | 'error' | 'info' = 'info'
  ) => {
    setFeedback({ text, tone });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleSendExcelTelegram = async () => {
    if (!onSendTelegramExcel || busyAction) return;
    if (targetRows.length === 0) {
      showStatus(t.shareNoRows, 'error');
      return;
    }
    setBusyAction('tg-xlsx');
    try {
      const artifact = await buildCryptoTradesXlsxArtifact(
        targetRows,
        `${baseFilename}.xlsx`,
        modeLabel,
        checklistItems,
        lang,
        { hideAmounts }
      );
      const res = await onSendTelegramExcel({
        base64: artifact.base64,
        filename: artifact.filename,
        mode: excelMode,
        totalTrades: stats.totalTrades,
        openCount: stats.openCount,
        winCount: stats.winCount,
        lossCount: stats.lossCount,
        beCount: stats.beCount,
        netPnl: stats.netPnl,
        initialBalance,
        hideAmounts,
        recentSymbols: stats.recentSymbols,
      });
      if (res.ok) {
        showStatus(t.shareSentTelegramXlsx, 'success');
      } else {
        showStatus(res.error || t.shareTelegramFailed, 'error');
      }
    } catch {
      showStatus(t.shareTelegramFailed, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendSummaryTelegram = async () => {
    if (!onSendTelegramSummary || busyAction) return;
    setBusyAction('tg-summary');
    try {
      const res = await onSendTelegramSummary({
        mode: excelMode,
        totalTrades: stats.totalTrades,
        openCount: stats.openCount,
        winCount: stats.winCount,
        lossCount: stats.lossCount,
        beCount: stats.beCount,
        netPnl: hideAmounts ? 0 : stats.netPnl,
        initialBalance: hideAmounts ? 0 : initialBalance,
        recentSymbols: stats.recentSymbols,
      });
      if (res.ok) {
        showStatus(t.shareSentTelegramSummary, 'success');
      } else {
        showStatus(res.error || t.shareTelegramFailed, 'error');
      }
    } catch {
      showStatus(t.shareTelegramFailed, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareExternalXlsx = async () => {
    if (busyAction) return;
    if (targetRows.length === 0) {
      showStatus(t.shareNoRows, 'error');
      return;
    }
    setBusyAction('ext-xlsx');
    try {
      const artifact = await buildCryptoTradesXlsxArtifact(
        targetRows,
        `${baseFilename}.xlsx`,
        modeLabel,
        checklistItems,
        lang,
        { hideAmounts }
      );
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [artifact.file] }))
      ) {
        try {
          await navigator.share({
            files: [artifact.file],
            title: modeLabel,
            text: shareText,
          });
          showStatus(t.shareFileReady, 'success');
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      if (isInsideTelegramMiniApp() && onSendTelegramExcel) {
        const res = await onSendTelegramExcel({
          base64: artifact.base64,
          filename: artifact.filename,
          mode: excelMode,
          totalTrades: stats.totalTrades,
          openCount: stats.openCount,
          winCount: stats.winCount,
          lossCount: stats.lossCount,
          beCount: stats.beCount,
          netPnl: stats.netPnl,
          initialBalance,
          hideAmounts,
          recentSymbols: stats.recentSymbols,
        });
        if (res.ok) {
          showStatus(t.shareSentTelegramXlsx, 'success');
          return;
        }
      }

      downloadBlobSafe(artifact.blob, artifact.filename);
      showStatus(t.shareWebViewFallback, 'info');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareExternalText = async () => {
    if (targetRows.length === 0) {
      showStatus(t.shareNoRows, 'error');
      return;
    }
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: `${t.brand} — ${modeLabel}`,
          text: shareText,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await handleCopyTextReport();
  };

  const handleCopyTextReport = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedText(true);
      showStatus(t.shareCopied, 'success');
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      showStatus(t.shareWebViewFallback, 'error');
    }
  };

  const handleDownloadXlsx = async () => {
    if (targetRows.length === 0) {
      showStatus(t.shareNoRows, 'error');
      return;
    }
    setBusyAction('dl-xlsx');
    try {
      const artifact = await buildCryptoTradesXlsxArtifact(
        targetRows,
        `${baseFilename}.xlsx`,
        modeLabel,
        checklistItems,
        lang,
        { hideAmounts }
      );
      downloadBlobSafe(artifact.blob, artifact.filename);
      showStatus(t.shareFileReady, 'success');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCsv = () => {
    if (targetRows.length === 0) {
      showStatus(t.shareNoRows, 'error');
      return;
    }
    const artifact = buildCryptoTradesCsvArtifact(
      targetRows,
      `${baseFilename}.csv`,
      checklistItems,
      lang,
      { hideAmounts }
    );
    downloadBlobSafe(artifact.blob, artifact.filename);
    showStatus(t.shareFileReady, 'success');
  };

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.shareModalTitle}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#121216] border border-slate-200/90 dark:border-white/[0.1] shadow-2xl p-4 sm:p-5 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/12 border border-indigo-500/25 flex items-center justify-center text-indigo-600 dark:text-indigo-300 shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F4F4F5] truncate">
                {t.shareModalTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                {t.shareModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1E1E24] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Selector */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
            {t.shareScopeLabel}
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100/90 dark:bg-[#18181E] border border-slate-200/70 dark:border-white/[0.06]">
            {(
              [
                {
                  id: 'all' as ShareScope,
                  label: t.shareScopeAll,
                  count: allRows.length,
                  disabled: false,
                },
                {
                  id: 'filtered' as ShareScope,
                  label: t.shareScopeFiltered,
                  count: filteredRows.length,
                  disabled: filteredRows.length === 0,
                },
                {
                  id: 'selected' as ShareScope,
                  label: t.shareScopeSelected,
                  count: selectedRows.length,
                  disabled: selectedRows.length === 0,
                },
              ]
            ).map((opt) => {
              const active = scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setScope(opt.id)}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-medium transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-slate-900 dark:bg-[#272731] text-white dark:text-[#E6C884] shadow-xs'
                      : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="font-mono-num opacity-75">({opt.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy Toggle + Live Preview Stats */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#16161B] p-3.5 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white dark:bg-[#1E1E25] border border-slate-200/70 dark:border-white/[0.06] py-2 px-2">
              <div className="text-[10px] text-slate-500 dark:text-[#8E8E93]">
                {t.sharePreviewTrades}
              </div>
              <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
                {stats.totalTrades}
              </div>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1E1E25] border border-slate-200/70 dark:border-white/[0.06] py-2 px-2">
              <div className="text-[10px] text-slate-500 dark:text-[#8E8E93]">
                {t.sharePreviewWinRate}
              </div>
              <div className="text-sm font-bold font-mono-num text-indigo-600 dark:text-indigo-300 mt-0.5">
                {stats.winRate.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1E1E25] border border-slate-200/70 dark:border-white/[0.06] py-2 px-2">
              <div className="text-[10px] text-slate-500 dark:text-[#8E8E93]">
                {t.sharePreviewNetPnl}
              </div>
              <div
                dir="ltr"
                className={`text-sm font-bold font-mono-num mt-0.5 ${
                  hideAmounts
                    ? 'text-slate-500 dark:text-zinc-400'
                    : stats.netPnl > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : stats.netPnl < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-zinc-300'
                }`}
              >
                {hideAmounts ? '***' : formatSignedUsd(stats.netPnl)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHideAmounts((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1E1E25] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-400/50 transition-colors cursor-pointer text-start"
          >
            <div className="flex items-center gap-2 min-w-0">
              {hideAmounts ? (
                <EyeOff className="w-4 h-4 text-amber-500 shrink-0" />
              ) : (
                <Eye className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                  {t.shareHideAmounts}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-[#8E8E93] truncate">
                  {t.shareHideAmountsHint}
                </div>
              </div>
            </div>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                hideAmounts
                  ? 'bg-amber-500 justify-end'
                  : 'bg-slate-300 dark:bg-zinc-700 justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>

        {/* Telegram Delivery Actions */}
        {(onSendTelegramExcel || onSendTelegramSummary) && (
          <div className="space-y-2">
            <div className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
              {t.shareTelegramGroup}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {onSendTelegramExcel && (
                <button
                  type="button"
                  disabled={Boolean(busyAction) || targetRows.length === 0}
                  onClick={() => void handleSendExcelTelegram()}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-[0_6px_18px_rgba(79,70,229,0.28)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>
                    {busyAction === 'tg-xlsx'
                      ? t.shareSending
                      : t.shareSendXlsxTelegram}
                  </span>
                </button>
              )}
              {onSendTelegramSummary && (
                <button
                  type="button"
                  disabled={Boolean(busyAction) || targetRows.length === 0}
                  onClick={() => void handleSendSummaryTelegram()}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-indigo-700 dark:text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {busyAction === 'tg-summary'
                      ? t.shareSending
                      : t.shareSendSummaryTelegram}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Share with other people / apps + Download */}
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
            {t.shareExternalGroup}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction) || targetRows.length === 0}
              onClick={() => void handleShareExternalXlsx()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-semibold text-slate-900 dark:text-[#E6C884] bg-amber-100/80 dark:bg-[#27241D] hover:bg-amber-200/80 dark:hover:bg-[#322E24] border border-amber-300/80 dark:border-[#E6C884]/30 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t.shareExternalXlsx}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction) || targetRows.length === 0}
              onClick={() => void handleShareExternalText()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1C1C23] hover:bg-slate-200 dark:hover:bg-[#262630] border border-slate-200 dark:border-white/[0.08] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>{t.shareExternalText}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTextReport()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#18181F] hover:bg-slate-50 dark:hover:bg-[#22222B] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer"
            >
              {copiedText ? (
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {copiedText ? t.pnlCardCopied : t.shareCopyText}
              </span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction) || targetRows.length === 0}
              onClick={() => void handleDownloadXlsx()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#18181F] hover:bg-slate-50 dark:hover:bg-[#22222B] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.shareDownloadXlsx}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction) || targetRows.length === 0}
              onClick={handleDownloadCsv}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#18181F] hover:bg-slate-50 dark:hover:bg-[#22222B] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.shareDownloadCsv}</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-medium border ${
              feedback.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : feedback.tone === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    </div>
  );
}
