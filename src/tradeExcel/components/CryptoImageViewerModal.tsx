import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ImagePlus,
  Pencil,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { CryptoTradeImage, CryptoTradeRow } from '../types/cryptoTrade';
import { ExcelMode } from '../types/trade';
import {
  computeCryptoRealizedPnl,
  computeCryptoRR,
} from '../utils/cryptoCalcShared';
import { compressImageFile } from '../utils/cryptoImageStorage';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { isInsideTelegramMiniApp } from '../utils/telegramWebApp';
import { formatSignedUsd } from '../utils/tradeCalculations';

interface CryptoImageViewerModalProps {
  row: CryptoTradeRow | null;
  positionNumber: number;
  excelMode?: ExcelMode;
  lang: AppLang;
  onClose: () => void;
  onUpdateImages: (rowId: string, images: CryptoTradeImage[]) => void;
  onUpdateNotes: (rowId: string, notes: string) => void;
  onEditFullPosition: (row: CryptoTradeRow) => void;
  onShareTelegramPhoto?: (payload: {
    dataUrl: string;
    caption?: string;
    coin?: string;
    mode?: string;
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
}

function dataUrlToBlobSync(dataUrl: string): Blob | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /^data:([^;]+);base64$/i.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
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

async function prepareCompactTelegramDataUrl(dataUrl: string): Promise<string> {
  // Keep already-compact JPEGs as-is; re-encode WebP/PNG/oversized images to compact JPEG (<450KB)
  const isCompactJpeg =
    /^data:image\/jpe?g;base64,/i.test(dataUrl) && dataUrl.length < 560_000;
  if (isCompactJpeg) return dataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1440;
      let width = img.naturalWidth || img.width || 1280;
      let height = img.naturalHeight || img.height || 720;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#0b0d12';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function ensurePngBlob(blob: Blob, dataUrl: string): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  return new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 800;
      canvas.height = img.naturalHeight || img.height || 600;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        (pngBlob) => {
          if (pngBlob) resolve(pngBlob);
          else reject(new Error('PNG conversion failed'));
        },
        'image/png'
      );
    };
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = dataUrl;
  });
}

export function CryptoImageViewerModal({
  row,
  positionNumber,
  excelMode,
  lang,
  onClose,
  onUpdateImages,
  onUpdateNotes,
  onEditFullPosition,
  onShareTelegramPhoto,
}: CryptoImageViewerModalProps) {
  const t = CRYPTO_LABELS[lang];
  const [activeIdx, setActiveIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [shareStatus, setShareStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const images = row?.images ?? [];

  const showShareStatus = (type: 'ok' | 'err', text: string) => {
    setShareStatus({ type, text });
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setShareStatus(null);
    }, 3200);
  };

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setActiveIdx(0);
    setErrorMsg(null);
    setNotesDraft(row?.notes ?? '');
    setNotesSaved(false);
    setShareStatus(null);
    setCopiedImg(false);
  }, [row?.id, row?.notes]);

  useEffect(() => {
    if (activeIdx >= images.length && images.length > 0) {
      setActiveIdx(images.length - 1);
    }
  }, [images.length, activeIdx]);

  const flushNotesAndClose = () => {
    if (row && notesDraft !== (row.notes ?? '')) {
      onUpdateNotes(row.id, notesDraft);
    }
    onClose();
  };

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notesDraft !== (row.notes ?? '')) {
          onUpdateNotes(row.id, notesDraft);
        }
        onClose();
      } else if (
        e.key === 'ArrowLeft' &&
        images.length > 1 &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setActiveIdx((i) => (i - 1 + images.length) % images.length);
      } else if (
        e.key === 'ArrowRight' &&
        images.length > 1 &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setActiveIdx((i) => (i + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, images.length, notesDraft, onUpdateNotes, onClose]);

  if (!row) return null;

  const processFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;

    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const compressed = await Promise.all(
        fileArr.map((file) => compressImageFile(file))
      );
      const next = [...images, ...compressed];
      onUpdateImages(row.id, next);
      setActiveIdx(next.length - 1);
    } catch {
      setErrorMsg(t.uploadError);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void processFiles(files);
    }
  };

  const handleDeleteCurrent = (imgId: string) => {
    const next = images.filter((img) => img.id !== imgId);
    onUpdateImages(row.id, next);
  };

  const handleSaveNotes = () => {
    onUpdateNotes(row.id, notesDraft);
    setNotesSaved(true);
    window.setTimeout(() => setNotesSaved(false), 1800);
  };

  const currentImg = images[activeIdx] ?? null;
  const rr = computeCryptoRR(row);
  const pnl = computeCryptoRealizedPnl(row);

  const safeCoin = (row.coin || 'position').replace(/[^a-zA-Z0-9_-]+/g, '-');

  const triggerDownload = (dataUrl: string, filename: string) => {
    const blob = dataUrlToBlobSync(dataUrl);
    const href = blob ? URL.createObjectURL(blob) : dataUrl;
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (blob) {
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
    }
    showShareStatus('ok', t.viewerDownloaded);
  };

  const handleDownloadImage = () => {
    if (!currentImg) return;
    const ext = currentImg.dataUrl.startsWith('data:image/png')
      ? 'png'
      : currentImg.dataUrl.startsWith('data:image/webp')
        ? 'webp'
        : 'jpg';
    triggerDownload(currentImg.dataUrl, `${safeCoin}-pos-${positionNumber}.${ext}`);
  };

  const handleCopyImage = async () => {
    if (!currentImg) return;
    try {
      const rawBlob = dataUrlToBlobSync(currentImg.dataUrl);
      if (!rawBlob || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        handleDownloadImage();
        return;
      }
      const pngBlob = await ensurePngBlob(rawBlob, currentImg.dataUrl);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      setCopiedImg(true);
      showShareStatus('ok', t.viewerCopiedHint);
      window.setTimeout(() => setCopiedImg(false), 2000);
    } catch {
      handleDownloadImage();
    }
  };

  const handleSendToTelegram = async () => {
    if (!currentImg || !onShareTelegramPhoto || sendingTelegram) return;
    setSendingTelegram(true);
    try {
      const compactDataUrl = await prepareCompactTelegramDataUrl(currentImg.dataUrl);
      const sideText = row.side === 'Long' ? t.sideLong : row.side === 'Short' ? t.sideShort : '';
      const lines = [
        `#${positionNumber}${sideText ? ` · ${sideText}` : ''}`,
        rr !== null ? `R:R: 1:${rr.toFixed(2)}` : '',
        pnl !== null ? `${t.netPnlShort} ${formatSignedUsd(pnl)}` : '',
        notesDraft.trim() ? notesDraft.trim().slice(0, 350) : '',
      ].filter(Boolean);

      const res = await onShareTelegramPhoto({
        dataUrl: compactDataUrl,
        caption: lines.join('\n'),
        coin: row.coin || undefined,
        mode: excelMode,
      });
      if (res.ok) {
        showShareStatus('ok', t.viewerTelegramSent);
      } else {
        showShareStatus('err', res.error || t.viewerTelegramFailed);
      }
    } catch {
      showShareStatus('err', t.viewerTelegramFailed);
    } finally {
      setSendingTelegram(false);
    }
  };

  const handleShareImage = async () => {
    if (!currentImg) return;
    // Decode synchronously so navigator.share keeps user-gesture activation on iOS/Android/WebView
    const rawBlob = dataUrlToBlobSync(currentImg.dataUrl);
    if (!rawBlob) return;

    try {
      const ext = rawBlob.type === 'image/png' ? 'png' : rawBlob.type === 'image/webp' ? 'webp' : 'jpg';
      const file = new File([rawBlob], `${safeCoin}-pos-${positionNumber}.${ext}`, {
        type: rawBlob.type || 'image/jpeg',
      });
      const sideText = row.side === 'Long' ? t.sideLong : row.side === 'Short' ? t.sideShort : '';
      const summaryLine = [
        `#${positionNumber}`,
        row.coin || '',
        sideText,
        rr !== null ? `R:R 1:${rr.toFixed(2)}` : '',
        pnl !== null ? formatSignedUsd(pnl) : '',
      ]
        .filter(Boolean)
        .join(' · ');

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          files: [file],
          title: `${row.coin || 'Crypto'} #${positionNumber}`,
          text: summaryLine,
        });
        showShareStatus('ok', t.viewerShareReady);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }

    // Inside Telegram Mini App, native WebView blocks clipboard image writes & <a download>.
    // Send directly to the user's Telegram chat so Share works seamlessly in 1 tap.
    if (isInsideTelegramMiniApp() && onShareTelegramPhoto) {
      await handleSendToTelegram();
      return;
    }

    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const pngBlob = await ensurePngBlob(rawBlob, currentImg.dataUrl);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        setCopiedImg(true);
        showShareStatus('ok', t.viewerCopiedHint);
        window.setTimeout(() => setCopiedImg(false), 2000);
        return;
      }
    } catch {
      // Fallback to direct download below
    }
    handleDownloadImage();
  };

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-modal-title"
      onPaste={handlePaste}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-[2px] p-3 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) flushNotesAndClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#2A2A32] shadow-2xl">
        {/* Header with position identity */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#24242A] bg-slate-50 dark:bg-[#0E0E11] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <h2
              id="viewer-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-[#F4F4F5]"
            >
              {t.viewerTitle} #{positionNumber}
            </h2>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-zinc-200">
              {row.coin || '—'}
            </span>
            {row.side && (
              <>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span
                  className={`font-semibold ${
                    row.side === 'Long'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {row.side === 'Long' ? t.sideLong : t.sideShort}
                </span>
              </>
            )}
            {rr !== null && (
              <>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span dir="ltr" className="font-mono-num text-slate-600 dark:text-zinc-400">
                  1:{rr.toFixed(2)}
                </span>
              </>
            )}
            {pnl !== null && (
              <>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span
                  dir="ltr"
                  className={`font-mono-num font-semibold ${
                    pnl > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : pnl < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-zinc-300'
                  }`}
                >
                  {formatSignedUsd(pnl)}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (notesDraft !== (row.notes ?? '')) {
                  onUpdateNotes(row.id, notesDraft);
                }
                onClose();
                onEditFullPosition({ ...row, notes: notesDraft });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#1A1A20] border border-slate-200 dark:border-[#2E2E36] hover:bg-slate-100 dark:hover:bg-[#23232B] rounded-md transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.editPositionBtn}</span>
            </button>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                if (e.target.files) void processFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md transition-colors cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isProcessing ? t.uploadProcessing : t.addPhoto}</span>
            </button>

            <button
              type="button"
              onClick={flushNotesAndClose}
              aria-label={t.closeBtn}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-sm cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-5 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {shareStatus && (
          <div
            className={`px-5 py-2 border-b text-xs font-medium ${
              shareStatus.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
            }`}
          >
            {shareStatus.text}
          </div>
        )}

        {/* Body: Image Stage + Editable Position Notes Side/Bottom Panel */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto">
          {/* Left / Top: Image Viewer */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files) void processFiles(e.dataTransfer.files);
              }}
              className={`flex-1 min-h-[260px] flex flex-col items-center justify-center p-4 overflow-hidden relative bg-slate-100 dark:bg-[#0B0B0D] ${
                isDragging ? 'ring-2 ring-inset ring-violet-500' : ''
              }`}
            >
              {currentImg ? (
                <div className="relative w-full h-full flex items-center justify-center min-h-[240px] max-h-[54vh]">
                  <img
                    src={currentImg.dataUrl}
                    alt={currentImg.name}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-[52vh] object-contain border border-slate-200 dark:border-[#24242A] bg-black"
                  />

                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label={t.viewerPrev}
                        onClick={() =>
                          setActiveIdx((i) => (i - 1 + images.length) % images.length)
                        }
                        className="absolute start-2 top-1/2 -translate-y-1/2 p-2 bg-black/70 hover:bg-black text-white border border-white/15 rounded-md cursor-pointer"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t.viewerNext}
                        onClick={() => setActiveIdx((i) => (i + 1) % images.length)}
                        className="absolute end-2 top-1/2 -translate-y-1/2 p-2 bg-black/70 hover:bg-black text-white border border-white/15 rounded-md cursor-pointer"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div
                  onClick={() => fileRef.current?.click()}
                  className="w-full max-w-md border border-dashed border-slate-300 dark:border-[#2E2E36] bg-white dark:bg-[#121216] p-8 text-center space-y-2 cursor-pointer hover:border-violet-500 transition-colors"
                >
                  <ImagePlus className="w-8 h-8 mx-auto text-violet-500" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                    {t.viewerEmpty}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {t.uploadDropTitle}
                  </p>
                </div>
              )}
            </div>

            {images.length > 0 && currentImg && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-[#24242A] bg-slate-50 dark:bg-[#0E0E11] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2 overflow-x-auto max-w-full py-0.5">
                  {images.map((img, i) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActiveIdx(i)}
                      className={`w-12 h-9 shrink-0 border overflow-hidden cursor-pointer transition-opacity ${
                        i === activeIdx
                          ? 'border-violet-500 ring-2 ring-violet-500/40 opacity-100'
                          : 'border-slate-300 dark:border-[#2B2B33] opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                  <span className="text-slate-500 dark:text-zinc-400 font-mono-num text-xs ps-1">
                    {activeIdx + 1} / {images.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleShareImage()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/35 border border-violet-200 dark:border-violet-800/60 hover:bg-violet-100 dark:hover:bg-violet-900/45 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.viewerShare}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyImage()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#1A1A20] border border-slate-200 dark:border-[#2E2E36] hover:bg-slate-100 dark:hover:bg-[#23232B] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedImg ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{copiedImg ? t.viewerCopied : t.viewerCopy}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/45 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.viewerDownload}</span>
                  </button>

                  {onShareTelegramPhoto && (
                    <button
                      type="button"
                      disabled={sendingTelegram}
                      onClick={() => void handleSendToTelegram()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/45 rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{sendingTelegram ? t.viewerSending : t.viewerTelegram}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteCurrent(currentImg.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.viewerRemove}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right / Bottom: Editable Position Notes */}
          <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-[#24242A] bg-white dark:bg-[#121216] p-4 flex flex-col gap-3 shrink-0">
            <div className="flex items-center justify-between">
              <label
                htmlFor="viewer-position-notes"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-200"
              >
                <FileText className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                <span>{t.fieldNotes}</span>
              </label>

              {notesSaved && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>{t.notesSaved}</span>
                </span>
              )}
            </div>

            <textarea
              id="viewer-position-notes"
              rows={8}
              placeholder={t.phNotes}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={() => {
                if (notesDraft !== (row.notes ?? '')) {
                  onUpdateNotes(row.id, notesDraft);
                }
              }}
              className="flex-1 min-h-[160px] w-full px-3 py-2 text-xs leading-relaxed bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-sm text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-2 focus:outline-violet-500 resize-y"
            />

            <button
              type="button"
              onClick={handleSaveNotes}
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md transition-colors cursor-pointer"
            >
              {t.saveNotes}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
