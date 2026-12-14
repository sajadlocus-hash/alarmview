import crypto from 'node:crypto';
import { getLatestIndicatorValues } from '../shared/indicators.ts';
import {
  computeWindowStatus,
  getZoneOffsetMinutes,
  resolveDisplayTimeZoneName,
  SESSION_DEFINITIONS,
  type ComputedWindowStatus,
  type SessionDefinition,
} from '../shared/sessions.ts';
import type {
  AlarmCondition,
  AppLanguage,
  CandleBar,
  ChartInterval,
  EconomicCalendarEvent,
  MarketTicker,
  NotificationLog,
  PortfolioHolding,
  PriceAlarm,
  SessionChecklistItem,
  SessionTimezoneMode,
} from '../shared/types.ts';
import {
  DEFAULT_ALERT_TIMEFRAMES,
  formatBaseVolume,
  getTimeframeBadgeLabel,
  normalizeChartTimeframes,
  renderAlarmChartPng,
} from './chartImage.ts';
import { getKlines, getLiveTickers } from './market.ts';
import { getMacroNewsDashboard } from './macroNews.ts';
import {
  addAuditEvent,
  addLog,
  findAccessUserByChatId,
  getAlarmById,
  getAlarms,
  getPortfolioHoldingById,
  getPreferences,
  hasMacroAlertFired,
  hasSessionAlertFired,
  listActivePortfolioStopLossHoldings,
  listActivePortfolioTargetHoldings,
  listMacroAlarmWorkspaces,
  listSessionAlarmWorkspaces,
  markMacroAlertFired,
  markPortfolioHoldingStoppedOut,
  markPortfolioHoldingTargetReached,
  markSessionAlertFired,
  saveNotificationImage,
  updateAlarm,
  updateAlarmLastPriceInMemory,
} from './store.ts';
import {
  escapeTelegramHtml,
  getActiveChatId,
  isTelegramUserBanned,
  sendTelegramMessage,
  sendTelegramPhoto,
} from './telegram.ts';

function formatUsdPrice(price: number): string {
  if (!Number.isFinite(price)) return '0';
  if (price >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (price >= 1) {
    return Number(price.toFixed(4)).toString();
  }
  if (price >= 0.01) {
    return Number(price.toFixed(5)).toString();
  }
  return Number(price.toFixed(8)).toString();
}

const FIXED_INTERVAL_SECONDS: Partial<Record<ChartInterval, number>> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
};

const WEEK_MONDAY_OFFSET_SEC = 4 * 86400; // 1970-01-01 was Thursday; Monday 00:00 UTC is +4d

function getCandleCloseTimeSec(
  tf: ChartInterval,
  openTimeSec: number,
): number {
  if (tf === '1M') {
    const d = new Date(openTimeSec * 1000);
    return Math.floor(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0) / 1000,
    );
  }
  const dur = FIXED_INTERVAL_SECONDS[tf] ?? 3600;
  return openTimeSec + dur;
}

export function getLatestExpectedClosedCandleOpenSec(
  tf: ChartInterval,
  nowSec = Math.floor(Date.now() / 1000),
): number {
  if (tf === '1M') {
    const d = new Date(nowSec * 1000);
    return Math.floor(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1, 0, 0, 0) / 1000,
    );
  }
  if (tf === '1w') {
    const dur = 604800;
    const currentOpen =
      Math.floor((nowSec - WEEK_MONDAY_OFFSET_SEC) / dur) * dur +
      WEEK_MONDAY_OFFSET_SEC;
    return currentOpen - dur;
  }
  const dur = FIXED_INTERVAL_SECONDS[tf] ?? 3600;
  const currentOpen = Math.floor(nowSec / dur) * dur;
  return currentOpen - dur;
}

function getEffectiveAlarmChartTimeframes(
  alarm: PriceAlarm,
  override?: ChartInterval[],
): ChartInterval[] {
  if (alarm.triggerMode === 'candle_close' && alarm.confirmTimeframe) {
    return [alarm.confirmTimeframe];
  }
  return normalizeChartTimeframes(
    override ?? alarm.timeframes,
    DEFAULT_ALERT_TIMEFRAMES,
  );
}

function getConditionArrow(condition: AlarmCondition): string {
  switch (condition) {
    case 'above':
      return '⬆️';
    case 'below':
      return '⬇️';
    case 'cross':
      return '⬆️⬇️';
  }
}

const NUMERIC_TG_CHAT_ID_REGEX = /^-?\d{5,20}$/;

function resolveTelegramDeliveryChatId(ownerChatId?: string): string | undefined {
  const trimmed = ownerChatId?.trim();
  if (trimmed && NUMERIC_TG_CHAT_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function telegramHtmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|strong|i|em|code|pre|u|s|a)(?:\s+[^>]*)?>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function sendHtmlWithOptionalChart(options: {
  alarm: PriceAlarm;
  html: string;
  currentPrice: number;
  previousPrice?: number;
  showTriggerMarker?: boolean;
  timeframes?: ChartInterval[];
  closedBar?: CandleBar;
}): Promise<{ ok: boolean; detail: string; png: Buffer | null }> {
  const prefs = getPreferences(options.alarm.ownerChatId);
  const deliveryChatId = resolveTelegramDeliveryChatId(options.alarm.ownerChatId);
  if (
    deliveryChatId &&
    NUMERIC_TG_CHAT_ID_REGEX.test(deliveryChatId) &&
    isTelegramUserBanned(deliveryChatId)
  ) {
    return {
      ok: false,
      detail:
        prefs.language === 'en'
          ? 'Delivery cancelled because this user is banned.'
          : 'ارسال پیام برای این کاربر به دلیل مسدودیت (منع دسترسی) لغو شد.',
      png: null,
    };
  }

  if (!deliveryChatId) {
    let png: Buffer | null = null;
    if (!options.alarm.textOnly) {
      const resolvedTfs = getEffectiveAlarmChartTimeframes(
        options.alarm,
        options.timeframes,
      );
      const isCandleClose = options.alarm.triggerMode === 'candle_close';
      const alarmsForChart: PriceAlarm[] =
        !isCandleClose && options.alarm.targetPrice > 0 ? [options.alarm] : [];
      png = await renderAlarmChartPng({
        symbol: options.alarm.symbol,
        baseAsset: options.alarm.baseAsset,
        alarms: alarmsForChart,
        highlightAlarmId: isCandleClose ? undefined : options.alarm.id,
        showTriggerMarker: options.showTriggerMarker,
        isCandleClose,
        closedBar: options.closedBar,
        closedCandleTimeSec: options.closedBar?.time,
        forceRefresh: Boolean(options.showTriggerMarker || options.closedBar),
        timeframes: resolvedTfs,
        previousPrice: options.previousPrice,
        currentPriceOverride: options.currentPrice,
        theme: prefs.theme,
        showSma7: Boolean(options.alarm.showSma7),
        showRsi: Boolean(options.alarm.showRsi),
      });
    }
    return {
      ok: false,
      detail:
        prefs.language === 'en'
          ? 'No Telegram chat linked for this user workspace.'
          : 'حساب تلگرامی به این فضای کاری متصل نیست (ذخیره در اعلان‌های داخلی).',
      png,
    };
  }

  const allowMirror = Boolean(deliveryChatId && deliveryChatId === getActiveChatId());
  if (options.alarm.textOnly) {
    const res = await sendTelegramMessage(options.html, deliveryChatId, undefined, prefs.language, {
      allowChannelMirror: allowMirror,
    });
    return { ...res, png: null };
  }

  const resolvedTfs = getEffectiveAlarmChartTimeframes(
    options.alarm,
    options.timeframes,
  );
  const isCandleClose = options.alarm.triggerMode === 'candle_close';
  const alarmsForChart: PriceAlarm[] =
    !isCandleClose && options.alarm.targetPrice > 0 ? [options.alarm] : [];

  const png = await renderAlarmChartPng({
    symbol: options.alarm.symbol,
    baseAsset: options.alarm.baseAsset,
    alarms: alarmsForChart,
    highlightAlarmId: isCandleClose ? undefined : options.alarm.id,
    showTriggerMarker: options.showTriggerMarker,
    isCandleClose,
    closedBar: options.closedBar,
    closedCandleTimeSec: options.closedBar?.time,
    forceRefresh: Boolean(options.showTriggerMarker || options.closedBar),
    timeframes: resolvedTfs,
    previousPrice: options.previousPrice,
    currentPriceOverride: options.currentPrice,
    theme: prefs.theme,
    showSma7: Boolean(options.alarm.showSma7),
    showRsi: Boolean(options.alarm.showRsi),
  });

  if (png) {
    const photoRes = await sendTelegramPhoto(
      png,
      options.html,
      deliveryChatId,
      undefined,
      prefs.language,
      undefined,
      undefined,
      { allowChannelMirror: allowMirror },
    );
    if (photoRes.ok) return { ...photoRes, png };
  }

  const fallbackRes = await sendTelegramMessage(
    options.html,
    deliveryChatId,
    undefined,
    prefs.language,
    { allowChannelMirror: allowMirror },
  );
  return { ...fallbackRes, png: png ?? null };
}

function pinBarsToClosedCandle(
  bars: CandleBar[],
  closedBar?: CandleBar,
  closedCandleTimeSec?: number,
): CandleBar[] {
  const targetTime = closedBar?.time ?? closedCandleTimeSec;
  if (targetTime === undefined) return bars;

  const exactIdx = bars.findIndex((b) => b.time === targetTime);
  if (exactIdx !== -1) {
    const matched = bars[exactIdx];
    const finalized: CandleBar = closedBar
      ? {
          ...matched,
          open: closedBar.open,
          high: Math.max(matched.high, closedBar.high),
          low: Math.min(matched.low, closedBar.low),
          close: closedBar.close,
          volume: Math.max(matched.volume, closedBar.volume),
        }
      : matched;
    return [...bars.slice(0, exactIdx), finalized];
  }

  const older = bars.filter((b) => b.time < targetTime);
  if (closedBar) {
    return [...older, closedBar];
  }
  return older.length > 0 ? older : bars;
}

async function getCandleStatsLine(
  symbol: string,
  baseAsset: string,
  lang: AppLanguage,
  tf: ChartInterval = '1h',
  opts?: {
    showSma7?: boolean;
    showRsi?: boolean;
    currentPrice?: number;
    isCandleClose?: boolean;
    closedBar?: CandleBar;
    closedCandleTimeSec?: number;
    forceRefresh?: boolean;
  },
): Promise<string | null> {
  try {
    const needIndicators = Boolean(opts?.showSma7 || opts?.showRsi);
    const { bars } = await getKlines(
      symbol,
      tf,
      needIndicators ? 500 : 120,
      Boolean(opts?.forceRefresh),
    );
    if (bars.length === 0) return null;

    const isClosedSnapshot = Boolean(
      opts?.isCandleClose &&
        (opts.closedBar || opts.closedCandleTimeSec !== undefined),
    );
    const baseBars = isClosedSnapshot
      ? pinBarsToClosedCandle(bars, opts?.closedBar, opts?.closedCandleTimeSec)
      : bars;

    const lastBarRaw = baseBars[baseBars.length - 1];
    const shouldSyncLastBar =
      Boolean(opts?.currentPrice && opts.currentPrice > 0) && !isClosedSnapshot;
    const syncedBars =
      shouldSyncLastBar && opts?.currentPrice
        ? [
            ...baseBars.slice(0, -1),
            {
              ...lastBarRaw,
              close: opts.currentPrice,
              high: Math.max(lastBarRaw.high, opts.currentPrice),
              low: Math.min(lastBarRaw.low, opts.currentPrice),
            },
          ]
        : baseBars;
    const lastBar = syncedBars[syncedBars.length - 1];
    const volStr = formatBaseVolume(lastBar.volume);
    const tfLabel = getTimeframeBadgeLabel(tf);
    const tfEscaped = escapeTelegramHtml(tfLabel);
    const lines: string[] = [
      lang === 'en'
        ? `• Candle Vol (${tfEscaped}): <code>${escapeTelegramHtml(volStr)} ${escapeTelegramHtml(baseAsset)}</code>`
        : `• حجم کندل (${tfEscaped}): <code>${escapeTelegramHtml(volStr)} ${escapeTelegramHtml(baseAsset)}</code>`,
    ];

    if (needIndicators) {
      const { sma7, rsi14 } = getLatestIndicatorValues(syncedBars);
      if (opts?.showSma7 && sma7 !== null) {
        lines.push(
          `• SMA(7) (${tfEscaped}): <code>$${escapeTelegramHtml(formatUsdPrice(sma7))}</code>`,
        );
      }
      if (opts?.showRsi && rsi14 !== null) {
        lines.push(
          `• RSI(14) (${tfEscaped}): <code>${escapeTelegramHtml(rsi14.toFixed(2))}</code>`,
        );
      }
    }

    return lines.join('\n');
  } catch {
    return null;
  }
}

function buildTelegramAlertHtml(
  alarm: PriceAlarm,
  currentPrice: number,
  isTest = false,
  lang: AppLanguage = getPreferences(alarm.ownerChatId).language,
  candleStatsLine?: string | null,
  closedBar?: CandleBar,
): string {
  const targetStr = formatUsdPrice(alarm.targetPrice);
  const currentStr = formatUsdPrice(currentPrice);
  const conditionText = getConditionArrow(alarm.condition);
  const isCandleClose =
    alarm.triggerMode === 'candle_close' && Boolean(alarm.confirmTimeframe);
  const confirmTfLabel = alarm.confirmTimeframe
    ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
    : null;

  const tfSummary = getEffectiveAlarmChartTimeframes(alarm)
    .map((tf) => getTimeframeBadgeLabel(tf))
    .join(' · ');

  const closedChgPct =
    closedBar && closedBar.open > 0
      ? ((closedBar.close - closedBar.open) / closedBar.open) * 100
      : null;
  const closedIsBull = closedBar ? closedBar.close >= closedBar.open : null;

  if (lang === 'en') {
    if (isCandleClose) {
      const prefix = isTest
        ? `🧪 <b>Test ${escapeTelegramHtml(confirmTfLabel ?? '')} Candle Close Alert</b>`
        : `🕯 <b>${escapeTelegramHtml(confirmTfLabel ?? '')} Candle Closed</b>`;
      const lines = [
        prefix,
        '',
        `<b>${escapeTelegramHtml(alarm.baseAsset)}</b> <b>${escapeTelegramHtml(confirmTfLabel ?? '')}</b> candle closed at <b>$${escapeTelegramHtml(currentStr)}</b>!`,
        '',
        `• Pair: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
        `• Trigger: <code>${escapeTelegramHtml(confirmTfLabel ?? '')} Candle Close</code>`,
        `• Close Price: <code>$${escapeTelegramHtml(currentStr)}</code>`,
      ];
      if (closedBar && closedChgPct !== null && closedIsBull !== null) {
        const sign = closedChgPct >= 0 ? '+' : '';
        lines.push(
          `• Candle: ${closedIsBull ? '⬆️' : '⬇️'} (<code>${sign}${closedChgPct.toFixed(2)}%</code>)`,
        );
      }
      lines.push(
        alarm.textOnly
          ? '• Alert Mode: <code>💬 Text Message Only (No Chart)</code>'
          : `• Chart Timeframes: <code>${escapeTelegramHtml(tfSummary)}</code>`,
      );
      if (candleStatsLine) lines.push(candleStatsLine);
      if (alarm.note.trim()) {
        lines.push(`• Note: ${escapeTelegramHtml(alarm.note.trim())}`);
      }
      return lines.join('\n');
    }

    const prefix = isTest
      ? '🧪 <b>Test Price Alarm</b>'
      : '🔔 <b>Crypto Price Alert Triggered</b>';

    const lines = [
      prefix,
      '',
      `<b>${escapeTelegramHtml(alarm.baseAsset)}</b> has reached your target price of <b>$${escapeTelegramHtml(targetStr)}</b>!`,
      '',
      `• Pair: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
      `• Condition: ${conditionText}`,
      '• Trigger Mode: <code>Target Touch</code>',
      `• Target Price: <code>$${escapeTelegramHtml(targetStr)}</code>`,
      `• Live Price: <code>$${escapeTelegramHtml(currentStr)}</code>`,
      alarm.textOnly
        ? '• Alert Mode: <code>💬 Text Message Only (No Chart)</code>'
        : `• Chart Timeframes: <code>${escapeTelegramHtml(tfSummary)}</code>`,
    ];

    if (candleStatsLine) {
      lines.push(candleStatsLine);
    }

    if (alarm.note.trim()) {
      lines.push(`• Note: ${escapeTelegramHtml(alarm.note.trim())}`);
    }

    return lines.join('\n');
  }

  if (isCandleClose) {
    const prefix = isTest
      ? `🧪 <b>تست آلارم بسته شدن کندل ${escapeTelegramHtml(confirmTfLabel ?? '')}</b>`
      : `🕯 <b>کندل ${escapeTelegramHtml(confirmTfLabel ?? '')} بسته شد</b>`;
    const lines = [
      prefix,
      '',
      `کندل <b>${escapeTelegramHtml(confirmTfLabel ?? '')}</b> ارز <b>${escapeTelegramHtml(alarm.baseAsset)}</b> روی قیمت <b>$${escapeTelegramHtml(currentStr)}</b> بسته شد!`,
      '',
      `• نماد: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
      `• زمان ارسال: <code>بسته شدن کندل ${escapeTelegramHtml(confirmTfLabel ?? '')}</code>`,
      `• قیمت کلوز کندل: <code>$${escapeTelegramHtml(currentStr)}</code>`,
    ];
    if (closedBar && closedChgPct !== null && closedIsBull !== null) {
      const sign = closedChgPct >= 0 ? '+' : '';
      lines.push(
        `• جهت کندل: ${closedIsBull ? '⬆️' : '⬇️'} (<code>${sign}${closedChgPct.toFixed(2)}%</code>)`,
      );
    }
    lines.push(
      alarm.textOnly
        ? '• نوع اعلان: <code>💬 فقط پیام متنی (بدون عکس چارت)</code>'
        : `• تایم‌فریم چارت: <code>${escapeTelegramHtml(tfSummary)}</code>`,
    );
    if (candleStatsLine) lines.push(candleStatsLine);
    if (alarm.note.trim()) {
      lines.push(`• یادداشت: ${escapeTelegramHtml(alarm.note.trim())}`);
    }
    return lines.join('\n');
  }

  const prefix = isTest
    ? '🧪 <b>تست آلارم قیمت</b>'
    : '🔔 <b>هشدار قیمت ارز دیجیتال</b>';

  const lines = [
    prefix,
    '',
    `ارز <b>${escapeTelegramHtml(alarm.baseAsset)}</b> به قیمت <b>$${escapeTelegramHtml(targetStr)}</b> که آلارم گذاشته بودی رسید!`,
    '',
    `• نماد: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
    `• شرط آلارم: ${conditionText}`,
    '• نوع فعال‌سازی: <code>تاچ هدف</code>',
    `• قیمت هدف: <code>$${escapeTelegramHtml(targetStr)}</code>`,
    `• قیمت لحظه‌ای: <code>$${escapeTelegramHtml(currentStr)}</code>`,
    alarm.textOnly
      ? '• نوع اعلان: <code>💬 فقط پیام متنی (بدون عکس چارت)</code>'
      : `• تایم‌فریم‌های تصویر: <code>${escapeTelegramHtml(tfSummary)}</code>`,
  ];

  if (candleStatsLine) {
    lines.push(candleStatsLine);
  }

  if (alarm.note.trim()) {
    lines.push(`• یادداشت: ${escapeTelegramHtml(alarm.note.trim())}`);
  }

  return lines.join('\n');
}

const triggeredAlarmIdsGuard = new Set<string>();

function markAlarmTriggeredInGuard(id: string): void {
  triggeredAlarmIdsGuard.add(id);
  if (triggeredAlarmIdsGuard.size > 2000) {
    const first = triggeredAlarmIdsGuard.values().next().value;
    if (first) triggeredAlarmIdsGuard.delete(first);
  }
}

function shouldTriggerAlarm(
  alarm: PriceAlarm,
  prevPrice: number,
  currentPrice: number,
): boolean {
  if (
    alarm.status !== 'active' ||
    alarm.triggerCount > 0 ||
    Boolean(alarm.lastTriggeredAt) ||
    triggeredAlarmIdsGuard.has(alarm.id)
  ) {
    return false;
  }

  const target = alarm.targetPrice;
  if (
    !Number.isFinite(target) ||
    target <= 0 ||
    !Number.isFinite(currentPrice) ||
    currentPrice <= 0 ||
    !Number.isFinite(prevPrice) ||
    prevPrice <= 0
  ) {
    return false;
  }
  const eps = Math.max(target * 1e-9, 1e-12);

  switch (alarm.condition) {
    case 'above':
      return prevPrice < target - eps && currentPrice >= target - eps;
    case 'below':
      return prevPrice > target + eps && currentPrice <= target + eps;
    case 'cross':
      return (
        (prevPrice < target - eps && currentPrice >= target - eps) ||
        (prevPrice > target + eps && currentPrice <= target + eps)
      );
  }
}

export async function dispatchAlarmNotification(
  alarm: PriceAlarm,
  currentPrice: number,
  isTest = false,
  closedBar?: CandleBar,
): Promise<NotificationLog> {
  const lang = getPreferences(alarm.ownerChatId).language;
  const alertTimeframes = getEffectiveAlarmChartTimeframes(alarm);
  const primaryTf = alertTimeframes[0] ?? '1h';
  const isCandleClose =
    alarm.triggerMode === 'candle_close' && Boolean(alarm.confirmTimeframe);
  const candleStatsLine = await getCandleStatsLine(
    alarm.symbol,
    alarm.baseAsset,
    lang,
    primaryTf,
    {
      showSma7: alarm.showSma7,
      showRsi: alarm.showRsi,
      currentPrice,
      isCandleClose,
      closedBar,
      closedCandleTimeSec: closedBar?.time,
      forceRefresh: true,
    },
  );
  const html = buildTelegramAlertHtml(
    alarm,
    currentPrice,
    isTest,
    lang,
    candleStatsLine,
    closedBar,
  );
  const closeTfBadge = alarm.confirmTimeframe
    ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
    : '';
  const plainSummary =
    lang === 'en'
      ? isCandleClose
        ? `${alarm.baseAsset} ${closeTfBadge} candle closed at $${formatUsdPrice(currentPrice)}`
        : `${alarm.baseAsset} reached $${formatUsdPrice(alarm.targetPrice)} (Live: $${formatUsdPrice(currentPrice)})`
      : isCandleClose
        ? `کندل ${closeTfBadge} ارز ${alarm.baseAsset} روی $${formatUsdPrice(currentPrice)} بسته شد`
        : `ارز ${alarm.baseAsset} به قیمت $${formatUsdPrice(alarm.targetPrice)} رسید (قیمت لحظه‌ای: $${formatUsdPrice(currentPrice)})`;

  const result = await sendHtmlWithOptionalChart({
    alarm,
    html,
    currentPrice,
    showTriggerMarker: true,
    timeframes: alertTimeframes,
    closedBar,
  });

  if (!isTest) {
    const ownerId = getActiveChatId();
    const userRec = alarm.ownerChatId
      ? findAccessUserByChatId(alarm.ownerChatId)
      : undefined;
    const actorName = userRec
      ? [userRec.firstName, userRec.lastName].filter(Boolean).join(' ').trim() ||
        userRec.username ||
        userRec.id
      : alarm.ownerChatId && ownerId && alarm.ownerChatId === ownerId
        ? 'Owner'
        : alarm.ownerChatId || 'System';
    addAuditEvent({
      actorChatId: alarm.ownerChatId,
      actorName,
      actorUsername: userRec?.username,
      actorRole:
        alarm.ownerChatId && ownerId && alarm.ownerChatId === ownerId
          ? 'owner'
          : userRec?.role,
      action: 'alarm_triggered',
      detail: `${alarm.symbol} @ $${formatUsdPrice(alarm.targetPrice)} (live $${formatUsdPrice(currentPrice)})${alarm.textOnly ? ' [text-only]' : ''}`,
      source: 'system',
    });
  }

  const logId = crypto.randomUUID();
  const hasChartImage =
    Boolean(result.png) && saveNotificationImage(logId, result.png!);

  const log: NotificationLog = {
    id: logId,
    ownerChatId: alarm.ownerChatId,
    alarmId: alarm.id,
    symbol: alarm.symbol,
    baseAsset: alarm.baseAsset,
    targetPrice: alarm.targetPrice,
    triggeredPrice: currentPrice,
    message: isTest
      ? `${lang === 'en' ? '[Test]' : '[تست]'} ${plainSummary}`
      : plainSummary,
    telegramText: telegramHtmlToPlainText(html),
    eventType: isTest ? 'test' : isCandleClose ? 'candle_close' : 'triggered',
    hasChartImage,
    timeframes: alertTimeframes,
    condition: alarm.condition,
    triggerMode: alarm.triggerMode,
    confirmTimeframe: alarm.confirmTimeframe,
    textOnly: Boolean(alarm.textOnly),
    deliveryStatus: result.ok ? 'sent' : 'failed',
    detail: result.detail,
    createdAt: new Date().toISOString(),
  };

  addLog(log);
  return log;
}

export async function dispatchAlarmCreatedNotification(
  alarm: PriceAlarm,
  currentPrice: number,
): Promise<NotificationLog> {
  const lang = getPreferences(alarm.ownerChatId).language;
  const targetStr = formatUsdPrice(alarm.targetPrice);
  const currentStr = formatUsdPrice(currentPrice);
  const conditionText = getConditionArrow(alarm.condition);

  const triggerTfs = getEffectiveAlarmChartTimeframes(alarm);
  const isCandleClose =
    alarm.triggerMode === 'candle_close' && Boolean(alarm.confirmTimeframe);
  const confirmTfLabel = alarm.confirmTimeframe
    ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
    : '';
  const setChartTf: ChartInterval =
    isCandleClose && alarm.confirmTimeframe
      ? alarm.confirmTimeframe
      : (alarm.createdTimeframe ?? triggerTfs[0] ?? '1h');
  const setChartTfLabel = getTimeframeBadgeLabel(setChartTf);
  const triggerTfSummary = triggerTfs
    .map((tf) => getTimeframeBadgeLabel(tf))
    .join(' · ');

  const candleStatsLine = await getCandleStatsLine(
    alarm.symbol,
    alarm.baseAsset,
    lang,
    setChartTf,
    {
      showSma7: alarm.showSma7,
      showRsi: alarm.showRsi,
      currentPrice,
      forceRefresh: false,
    },
  );

  const lines =
    lang === 'en'
      ? isCandleClose
        ? [
            '✅ <b>Candle Close Alarm Set</b>',
            '',
            `• Pair: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
            `• Trigger: <code>${escapeTelegramHtml(confirmTfLabel)} Candle Close</code>`,
            `• Live: <code>$${escapeTelegramHtml(currentStr)}</code>`,
            alarm.textOnly
              ? '• Alert Mode: <code>💬 Text Only (No Chart)</code>'
              : `• Chart Timeframe: <code>${escapeTelegramHtml(setChartTfLabel)}</code>`,
          ]
        : [
            '✅ <b>Alarm Set</b>',
            '',
            `• Pair: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
            `• Target: <code>$${escapeTelegramHtml(targetStr)}</code> ${conditionText}`,
            '• Trigger Mode: <code>Target Touch</code>',
            `• Live: <code>$${escapeTelegramHtml(currentStr)}</code>`,
            alarm.textOnly
              ? '• Alert Mode: <code>💬 Text Only (No Chart)</code>'
              : `• Set on Chart: <code>${escapeTelegramHtml(setChartTfLabel)}</code>`,
            ...(!alarm.textOnly &&
            (triggerTfs.length > 1 || triggerTfs[0] !== setChartTf)
              ? [
                  `• Charts on Trigger: <code>${escapeTelegramHtml(triggerTfSummary)}</code>`,
                ]
              : []),
          ]
      : isCandleClose
        ? [
            '✅ <b>آلارم بسته شدن کندل ثبت شد</b>',
            '',
            `• نماد: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
            `• زمان ارسال: <code>بسته شدن کندل ${escapeTelegramHtml(confirmTfLabel)}</code>`,
            `• قیمت فعلی: <code>$${escapeTelegramHtml(currentStr)}</code>`,
            alarm.textOnly
              ? '• نوع اعلان: <code>💬 فقط پیام متنی (بدون عکس)</code>'
              : `• تایم‌فریم چارت: <code>${escapeTelegramHtml(setChartTfLabel)}</code>`,
          ]
        : [
            '✅ <b>آلارم ثبت شد</b>',
            '',
            `• نماد: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
            `• هدف: <code>$${escapeTelegramHtml(targetStr)}</code> ${conditionText}`,
            '• نوع فعال‌سازی: <code>تاچ هدف</code>',
            `• قیمت فعلی: <code>$${escapeTelegramHtml(currentStr)}</code>`,
            alarm.textOnly
              ? '• نوع اعلان: <code>💬 فقط پیام متنی (بدون عکس)</code>'
              : `• چارت ثبت‌شده: <code>${escapeTelegramHtml(setChartTfLabel)}</code>`,
            ...(!alarm.textOnly &&
            (triggerTfs.length > 1 || triggerTfs[0] !== setChartTf)
              ? [
                  `• چارت‌های زمان فعال‌سازی: <code>${escapeTelegramHtml(triggerTfSummary)}</code>`,
                ]
              : []),
          ];

  if (candleStatsLine) {
    lines.push(candleStatsLine);
  }

  if (alarm.note.trim()) {
    lines.push(
      lang === 'en'
        ? `• Note: ${escapeTelegramHtml(alarm.note.trim())}`
        : `• یادداشت: ${escapeTelegramHtml(alarm.note.trim())}`,
    );
  }

  const html = lines.join('\n');
  const result = await sendHtmlWithOptionalChart({
    alarm,
    html,
    currentPrice,
    timeframes: [setChartTf],
  });

  const logId = crypto.randomUUID();
  const hasChartImage =
    Boolean(result.png) && saveNotificationImage(logId, result.png!);

  const log: NotificationLog = {
    id: logId,
    ownerChatId: alarm.ownerChatId,
    alarmId: alarm.id,
    symbol: alarm.symbol,
    baseAsset: alarm.baseAsset,
    targetPrice: isCandleClose ? null : alarm.targetPrice,
    triggeredPrice: currentPrice,
    message:
      lang === 'en'
        ? isCandleClose
          ? `${alarm.baseAsset} ${confirmTfLabel} candle-close alarm set`
          : `${alarm.baseAsset} alarm set at $${targetStr}`
        : isCandleClose
          ? `آلارم بسته شدن کندل ${confirmTfLabel} برای ${alarm.baseAsset} ثبت شد`
          : `آلارم ${alarm.baseAsset} روی $${targetStr} ثبت شد`,
    telegramText: telegramHtmlToPlainText(html),
    eventType: 'set',
    hasChartImage,
    timeframes: alarm.textOnly ? undefined : [setChartTf],
    condition: alarm.condition,
    triggerMode: alarm.triggerMode,
    confirmTimeframe: alarm.confirmTimeframe,
    textOnly: Boolean(alarm.textOnly),
    deliveryStatus: result.ok ? 'sent' : 'failed',
    detail: result.detail,
    createdAt: new Date().toISOString(),
  };

  addLog(log);
  return log;
}

export async function dispatchAlarmMovedNotification(
  alarm: PriceAlarm,
  previousPrice: number,
  currentPrice: number,
  chartTimeframe?: ChartInterval,
): Promise<NotificationLog> {
  const lang = getPreferences(alarm.ownerChatId).language;
  const prevStr = formatUsdPrice(previousPrice);
  const nextStr = formatUsdPrice(alarm.targetPrice);
  const currentStr = formatUsdPrice(currentPrice);
  const conditionText = getConditionArrow(alarm.condition);
  const chosenTfs = getEffectiveAlarmChartTimeframes(alarm);
  const moveChartTf: ChartInterval =
    chartTimeframe ?? alarm.createdTimeframe ?? chosenTfs[0] ?? '1h';
  const isCandleClose =
    alarm.triggerMode === 'candle_close' && Boolean(alarm.confirmTimeframe);
  const confirmTfLabel = alarm.confirmTimeframe
    ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
    : '';
  const candleStatsLine = await getCandleStatsLine(
    alarm.symbol,
    alarm.baseAsset,
    lang,
    moveChartTf,
    {
      showSma7: alarm.showSma7,
      showRsi: alarm.showRsi,
      currentPrice,
      forceRefresh: false,
    },
  );

  const lines =
    lang === 'en'
      ? [
          '✏️ <b>Price Alarm Moved</b>',
          '',
          `• Pair: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
          `• Previous Target: <code>$${escapeTelegramHtml(prevStr)}</code>`,
          `• New Target: <code>$${escapeTelegramHtml(nextStr)}</code>`,
          `• New Condition: ${conditionText}`,
          ...(isCandleClose
            ? [
                `• Trigger Mode: <code>${escapeTelegramHtml(confirmTfLabel)} Candle Close</code>`,
              ]
            : ['• Trigger Mode: <code>Target Touch</code>']),
          `• Live Price: <code>$${escapeTelegramHtml(currentStr)}</code>`,
        ]
      : [
          '✏️ <b>آلارم قیمت جابه‌جا شد</b>',
          '',
          `• نماد: <code>${escapeTelegramHtml(alarm.baseAsset)}/USDT</code>`,
          `• قیمت قبلی: <code>$${escapeTelegramHtml(prevStr)}</code>`,
          `• قیمت جدید: <code>$${escapeTelegramHtml(nextStr)}</code>`,
          `• شرط جدید: ${conditionText}`,
          ...(isCandleClose
            ? [
                `• نوع فعال‌سازی: <code>بسته شدن کندل ${escapeTelegramHtml(confirmTfLabel)}</code>`,
              ]
            : ['• نوع فعال‌سازی: <code>تاچ هدف</code>']),
          `• قیمت فعلی: <code>$${escapeTelegramHtml(currentStr)}</code>`,
        ];

  if (candleStatsLine) {
    lines.push(candleStatsLine);
  }

  const html = lines.join('\n');
  const result = await sendHtmlWithOptionalChart({
    alarm,
    html,
    currentPrice,
    previousPrice,
    timeframes: [moveChartTf],
  });

  const logId = crypto.randomUUID();
  const hasChartImage =
    Boolean(result.png) && saveNotificationImage(logId, result.png!);

  const log: NotificationLog = {
    id: logId,
    ownerChatId: alarm.ownerChatId,
    alarmId: alarm.id,
    symbol: alarm.symbol,
    baseAsset: alarm.baseAsset,
    targetPrice: alarm.targetPrice,
    triggeredPrice: currentPrice,
    message:
      lang === 'en'
        ? `${alarm.baseAsset} alarm moved from $${prevStr} to $${nextStr}`
        : `آلارم ${alarm.baseAsset} از $${prevStr} به $${nextStr} جابه‌جا شد`,
    telegramText: telegramHtmlToPlainText(html),
    eventType: 'moved',
    hasChartImage,
    timeframes: alarm.textOnly ? undefined : [moveChartTf],
    condition: alarm.condition,
    triggerMode: alarm.triggerMode,
    confirmTimeframe: alarm.confirmTimeframe,
    textOnly: Boolean(alarm.textOnly),
    deliveryStatus: result.ok ? 'sent' : 'failed',
    detail: result.detail,
    createdAt: new Date().toISOString(),
  };

  addLog(log);
  return log;
}

function shouldTriggerCandleCloseAlarm(
  alarm: PriceAlarm,
  closedBar: CandleBar,
): boolean {
  if (
    alarm.status !== 'active' ||
    alarm.triggerCount > 0 ||
    Boolean(alarm.lastTriggeredAt) ||
    triggeredAlarmIdsGuard.has(alarm.id)
  ) {
    return false;
  }

  // Unconditional candle-close alert: fires as soon as the selected timeframe candle closes (up or down, any price)
  return Number.isFinite(closedBar.close) && closedBar.close > 0;
}

const MAX_CONCURRENT_DISPATCHES = 3;
const MAX_CONCURRENT_KLINE_FETCHES = 6;
const dispatchQueue: Array<() => Promise<void>> = [];
let activeDispatches = 0;

function drainDispatchQueue(): void {
  while (activeDispatches < MAX_CONCURRENT_DISPATCHES && dispatchQueue.length > 0) {
    const task = dispatchQueue.shift();
    if (!task) break;
    activeDispatches += 1;
    void task()
      .catch((err) => {
        console.error('Queued alarm dispatch failed:', err);
      })
      .finally(() => {
        activeDispatches -= 1;
        drainDispatchQueue();
      });
  }
}

function enqueueAlertDispatch(task: () => Promise<void>): void {
  dispatchQueue.push(task);
  drainDispatchQueue();
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const current = items[nextIdx++];
        await worker(current);
      }
    }),
  );
}

let evalLock: Promise<number> = Promise.resolve(0);

export async function evaluateAlarmsWithTickers(
  tickers: MarketTicker[],
  options?: { awaitCandleClose?: boolean },
): Promise<number> {
  const awaitCandleClose = options?.awaitCandleClose !== false;
  const run = async (): Promise<number> => {
    const tickerBySymbol = new Map(tickers.map((t) => [t.symbol, t]));
    const activeAlarms = getAlarms().filter((a) => a.status === 'active');
    let triggeredCount = 0;

    const nowSec = Math.floor(Date.now() / 1000);
    const candleCloseCandidates: Array<{
      alarm: PriceAlarm;
      tf: ChartInterval;
      expectedClosedOpen: number;
    }> = [];

    for (const alarm of activeAlarms) {
      const fresh = getAlarmById(alarm.id);
      if (!fresh || fresh.status !== 'active') continue;

      const ticker = tickerBySymbol.get(fresh.symbol);
      const currentPrice = ticker?.price;

      // Handle Candle-Close Confirmation Alarms separately from instant tick triggers
      if (fresh.triggerMode === 'candle_close') {
        if (currentPrice && fresh.lastEvaluatedPrice !== currentPrice) {
          updateAlarmLastPriceInMemory(fresh.id, currentPrice);
        }
        const tf: ChartInterval =
          fresh.confirmTimeframe ?? fresh.timeframes?.[0] ?? '1h';
        const expectedClosedOpen = getLatestExpectedClosedCandleOpenSec(
          tf,
          nowSec,
        );
        if ((fresh.lastCheckedCandleTime ?? 0) < expectedClosedOpen) {
          candleCloseCandidates.push({
            alarm: fresh,
            tf,
            expectedClosedOpen,
          });
        }
        continue;
      }

      if (!currentPrice) continue;
      const prevPrice = fresh.lastEvaluatedPrice ?? fresh.createdPrice;
      const triggered = shouldTriggerAlarm(fresh, prevPrice, currentPrice);

      if (triggered) {
        triggeredCount += 1;
        markAlarmTriggeredInGuard(fresh.id);
        const nowIso = new Date().toISOString();
        const updatedAlarm =
          updateAlarm(fresh.id, {
            status: 'triggered',
            frequency: 'once',
            lastEvaluatedPrice: currentPrice,
            lastTriggeredAt: nowIso,
            triggerCount: fresh.triggerCount + 1,
          }) ?? {
            ...fresh,
            status: 'triggered',
            frequency: 'once',
            lastEvaluatedPrice: currentPrice,
            lastTriggeredAt: nowIso,
            triggerCount: fresh.triggerCount + 1,
          };
        // Dispatch chart + Telegram notification through bounded queue so bursts never stall the server
        enqueueAlertDispatch(async () => {
          await dispatchAlarmNotification(updatedAlarm, currentPrice, false);
        });
      } else if (fresh.lastEvaluatedPrice !== currentPrice) {
        updateAlarmLastPriceInMemory(fresh.id, currentPrice);
      }
    }

    const evaluateCandleCloseCandidates = async (): Promise<number> => {
      let ccTriggered = 0;
      const uniquePairs = new Map<
        string,
        { symbol: string; tf: ChartInterval }
      >();
      for (const c of candleCloseCandidates) {
        const key = `${c.alarm.symbol}:${c.tf}`;
        if (!uniquePairs.has(key)) {
          uniquePairs.set(key, { symbol: c.alarm.symbol, tf: c.tf });
        }
      }

      const klineResults = new Map<string, CandleBar[]>();
      await runWithConcurrency(
        Array.from(uniquePairs.entries()),
        MAX_CONCURRENT_KLINE_FETCHES,
        async ([key, pair]) => {
          try {
            const { bars } = await getKlines(pair.symbol, pair.tf, 6, true);
            klineResults.set(key, bars);
          } catch (err) {
            console.error(
              `Candle-close kline fetch failed for ${key}:`,
              err,
            );
          }
        },
      );

      for (const { alarm, tf, expectedClosedOpen } of candleCloseCandidates) {
        const fresh = getAlarmById(alarm.id);
        if (!fresh || fresh.status !== 'active') continue;
        if ((fresh.lastCheckedCandleTime ?? 0) >= expectedClosedOpen) continue;

        const key = `${fresh.symbol}:${tf}`;
        const bars = klineResults.get(key);
        if (!bars || bars.length === 0) continue;

        // Find the most recent finalized closed candle matching >= expectedClosedOpen
        let closedBar: CandleBar | undefined;
        for (let i = bars.length - 1; i >= 0; i -= 1) {
          const b = bars[i];
          const closeSec = getCandleCloseTimeSec(tf, b.time);
          const hasNewerBar = i < bars.length - 1;
          const isFinalized =
            closeSec <= nowSec && (hasNewerBar || nowSec >= closeSec + 4);
          if (isFinalized && b.time >= expectedClosedOpen) {
            closedBar = b;
            break;
          }
        }

        if (!closedBar) {
          // Exchange hasn't rolled the closed candle yet; retry on next 3s tick
          continue;
        }

        const createdSec = Math.floor(new Date(fresh.createdAt).getTime() / 1000);
        const closedBarCloseSec = getCandleCloseTimeSec(tf, closedBar.time);
        if (closedBarCloseSec < createdSec - 5) {
          // Historical candle closed before this alarm was created — record and wait for next close
          updateAlarm(fresh.id, { lastCheckedCandleTime: closedBar.time });
          continue;
        }

        const triggered = shouldTriggerCandleCloseAlarm(fresh, closedBar);
        if (triggered) {
          ccTriggered += 1;
          markAlarmTriggeredInGuard(fresh.id);
          const nowIso = new Date().toISOString();
          const closedDir: AlarmCondition =
            closedBar.close >= closedBar.open ? 'above' : 'below';
          const updatedAlarm =
            updateAlarm(fresh.id, {
              status: 'triggered',
              condition: closedDir,
              targetPrice: closedBar.close,
              frequency: 'once',
              lastCheckedCandleTime: closedBar.time,
              lastEvaluatedPrice: closedBar.close,
              lastTriggeredAt: nowIso,
              triggerCount: fresh.triggerCount + 1,
            }) ?? {
              ...fresh,
              status: 'triggered',
              condition: closedDir,
              targetPrice: closedBar.close,
              frequency: 'once',
              lastCheckedCandleTime: closedBar.time,
              lastEvaluatedPrice: closedBar.close,
              lastTriggeredAt: nowIso,
              triggerCount: fresh.triggerCount + 1,
            };
          enqueueAlertDispatch(async () => {
            await dispatchAlarmNotification(
              updatedAlarm,
              closedBar.close,
              false,
              closedBar,
            );
          });
        } else {
          // Candle closed without satisfying target — mark checked so we wait for next candle
          updateAlarm(fresh.id, { lastCheckedCandleTime: closedBar.time });
        }
      }
      return ccTriggered;
    };

    // Batch-fetch klines only when at least one candle-close boundary has just completed
    if (candleCloseCandidates.length > 0) {
      if (awaitCandleClose) {
        triggeredCount += await evaluateCandleCloseCandidates();
      } else {
        void evaluateCandleCloseCandidates().catch((err) => {
          console.error('Async candle-close evaluation failed:', err);
        });
      }
    }

    return triggeredCount;
  };

  const pending = evalLock.then(run, run);
  evalLock = pending.catch(() => 0);
  return pending;
}

function formatTimezoneBadge(mode: SessionTimezoneMode, lang: AppLanguage): string {
  if (mode === 'utc') return 'UTC';
  if (mode === 'tehran') return lang === 'fa' ? 'تهران (IRST)' : 'Tehran (UTC+3:30)';
  return lang === 'fa' ? 'تهران / سیستم' : 'Tehran';
}

export function buildSessionAlarmHtml(opts: {
  cfg: SessionDefinition;
  status: ComputedWindowStatus;
  timezoneMode: SessionTimezoneMode;
  lang: AppLanguage;
  kind: 'open' | 'pre_open';
  leadMinutes?: number;
  notes?: string;
  checklist?: SessionChecklistItem[];
  isTest?: boolean;
}): string {
  const { cfg, status, timezoneMode, lang, kind, leadMinutes = 15, notes = '', checklist = [], isTest = false } = opts;
  const tzLabel = formatTimezoneBadge(timezoneMode, lang);
  const testTag = isTest ? (lang === 'en' ? ' [Test]' : ' [تست]') : '';
  const checklistLines = checklist
    .slice(0, 6)
    .map((item) => `${item.checked ? '✅' : '▫️'} ${escapeTelegramHtml(item.label)}`)
    .join('\n');
  const trimmedNote = notes.trim().slice(0, 500);

  const weekendTagEn = status.isCalendarWeekend ? ' (24/7 Weekend Schedule)' : '';
  const weekendTagFa = status.isCalendarWeekend ? ' (۲۴/۷ · تعطیلات بازار)' : '';

  if (lang === 'en') {
    const header =
      kind === 'open'
        ? `🟢 <b>Session Open Alert${testTag} — ${escapeTelegramHtml(cfg.nameEn)}</b>`
        : `⏰ <b>Pre-Session Alert${testTag} — ${escapeTelegramHtml(cfg.nameEn)}</b>`;
    const timingLine =
      kind === 'open'
        ? `• Status: <b>Market session is now OPEN${weekendTagEn}</b>`
        : `• Countdown: <b>Opens in ${leadMinutes} minute${leadMinutes === 1 ? '' : 's'}${weekendTagEn}</b>`;
    return [
      header,
      timingLine,
      `• Window (${escapeTelegramHtml(tzLabel)}): <code>${escapeTelegramHtml(status.displayWindowStr)}</code>`,
      `• City Clock (${escapeTelegramHtml(cfg.cityEn)}): <code>${escapeTelegramHtml(status.localClockStr)}</code>`,
      `• Key Assets: <code>${escapeTelegramHtml(cfg.pairsEn)}</code>`,
      checklistLines ? `\n<b>Checklist:</b>\n${checklistLines}` : '',
      trimmedNote ? `\n<b>Rules:</b>\n${escapeTelegramHtml(trimmedNote)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const header =
    kind === 'open'
      ? `🟢 <b>آلارم باز شدن سشن${testTag} — ${escapeTelegramHtml(cfg.nameFa)}</b>`
      : `⏰ <b>یادآور پیش از سشن${testTag} — ${escapeTelegramHtml(cfg.nameFa)}</b>`;
  const timingLine =
    kind === 'open'
      ? `• وضعیت: <b>این سشن هم‌اکنون باز شد${weekendTagFa}</b>`
      : `• زمان باقی‌مانده: <b>${leadMinutes} دقیقه تا باز شدن سشن${weekendTagFa}</b>`;
  return [
    header,
    timingLine,
    `• بازه زمانی (${escapeTelegramHtml(tzLabel)}): <code>${escapeTelegramHtml(status.displayWindowStr)}</code>`,
    `• ساعت محلی شهر: <code>${escapeTelegramHtml(status.localClockStr)}</code>`,
    `• دارایی‌های کلیدی: <code>${escapeTelegramHtml(cfg.pairsFa)}</code>`,
    checklistLines ? `\n<b>چک‌لیست آمادگی:</b>\n${checklistLines}` : '',
    trimmedNote ? `\n<b>قوانین شخصی:</b>\n${escapeTelegramHtml(trimmedNote)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function dispatchSessionAlertMessage(opts: {
  workspaceKey: string;
  cfg: SessionDefinition;
  status: ComputedWindowStatus;
  timezoneMode: SessionTimezoneMode;
  lang: AppLanguage;
  kind: 'open' | 'pre_open';
  leadMinutes?: number;
  notes?: string;
  checklist?: SessionChecklistItem[];
  isTest?: boolean;
}): Promise<{ ok: boolean; detail: string }> {
  const deliveryChatId = resolveTelegramDeliveryChatId(opts.workspaceKey);
  if (
    deliveryChatId &&
    NUMERIC_TG_CHAT_ID_REGEX.test(deliveryChatId) &&
    isTelegramUserBanned(deliveryChatId)
  ) {
    return {
      ok: false,
      detail:
        opts.lang === 'en'
          ? 'Delivery cancelled because this user is banned.'
          : 'ارسال پیام برای این کاربر به دلیل مسدودیت لغو شد.',
    };
  }

  const html = buildSessionAlarmHtml(opts);
  const allowMirror = Boolean(deliveryChatId && deliveryChatId === getActiveChatId());
  const tgRes = deliveryChatId
    ? await sendTelegramMessage(html, deliveryChatId, undefined, opts.lang, {
        allowChannelMirror: allowMirror,
      })
    : {
        ok: false,
        detail:
          opts.lang === 'en'
            ? 'No Telegram chat linked for this user workspace.'
            : 'حساب تلگرامی به این فضای کاری متصل نیست.',
      };

  addLog({
    id: crypto.randomUUID(),
    ownerChatId: opts.workspaceKey,
    alarmId: null,
    symbol: 'SESSION',
    baseAsset: opts.cfg.id.toUpperCase(),
    targetPrice: null,
    triggeredPrice: null,
    message: telegramHtmlToPlainText(html),
    telegramText: html,
    eventType: 'session',
    deliveryStatus: tgRes.ok ? 'sent' : 'failed',
    detail: tgRes.detail,
    createdAt: new Date().toISOString(),
  });

  return tgRes;
}

const PRE_OPEN_TRIGGER_WINDOW_SEC = 75;
const OPEN_TRIGGER_WINDOW_SEC = 90;
const DELIVERY_DEDUPE_TTL_MS = 36 * 60 * 60 * 1000;
const dispatchedSessionDeliveryGuard = new Map<string, number>();
const dispatchedMacroDeliveryGuard = new Map<string, number>();
let sessionTickRunning = false;

function hasDeliveryGuardFired(
  guard: Map<string, number>,
  key: string,
  nowMs: number,
): boolean {
  const ts = guard.get(key);
  if (ts === undefined) return false;
  if (nowMs - ts > DELIVERY_DEDUPE_TTL_MS) {
    guard.delete(key);
    return false;
  }
  return true;
}

function markDeliveryGuardFired(
  guard: Map<string, number>,
  key: string,
  nowMs: number,
): void {
  if (guard.size > 1500) {
    for (const [k, ts] of guard.entries()) {
      if (nowMs - ts > DELIVERY_DEDUPE_TTL_MS) guard.delete(k);
    }
    while (guard.size > 1500) {
      const oldest = guard.keys().next().value;
      if (oldest === undefined) break;
      guard.delete(oldest);
    }
  }
  guard.set(key, nowMs);
}

export async function evaluateSessionAlarmsTick(now = new Date()): Promise<number> {
  if (sessionTickRunning) return 0;
  sessionTickRunning = true;
  let dispatched = 0;
  const nowMs = now.getTime();

  try {
    const workspaces = listSessionAlarmWorkspaces();
    if (workspaces.length === 0) return 0;

    const statusCache = new Map<string, ComputedWindowStatus>();
    const getStatusFor = (
      cfg: SessionDefinition,
      tzMode: SessionTimezoneMode,
      weekdayOnly: boolean,
    ): ComputedWindowStatus => {
      const displayTz = resolveDisplayTimeZoneName(tzMode, 'Asia/Tehran');
      const cacheKey = `${cfg.id}:${displayTz}:${weekdayOnly ? 'wd' : '247'}`;
      const existing = statusCache.get(cacheKey);
      if (existing) return existing;
      const displayOffsetMin = getZoneOffsetMinutes(now, displayTz);
      const computed = computeWindowStatus(
        now,
        cfg.timeZone,
        cfg.openHour,
        cfg.openMinute,
        cfg.closeHour,
        cfg.closeMinute,
        displayOffsetMin,
        weekdayOnly,
      );
      statusCache.set(cacheKey, computed);
      return computed;
    };

    for (const ws of workspaces) {
      const { workspaceKey, tradingSessions, language } = ws;
      const tzMode = tradingSessions.timezoneMode;
      const weekdayOnly = !(tradingSessions.includeWeekends ?? true);
      const deliveryChatId = resolveTelegramDeliveryChatId(workspaceKey);
      const deliveryScopeKey = deliveryChatId || workspaceKey;

      for (const cfg of SESSION_DEFINITIONS) {
        const status = getStatusFor(cfg, tzMode, weekdayOnly);
        const notes = tradingSessions.sessionNotes?.[cfg.id] ?? '';
        const checklist = tradingSessions.sessionChecklists?.[cfg.id] ?? [];

        // 1) Pre-open lead reminders (e.g., 15m, 30m, custom minutes before session opens)
        const leads = tradingSessions.preOpenMinutes?.[cfg.id] ?? [];
        for (const leadMin of leads) {
          const leadSec = leadMin * 60;
          if (
            status.secondsUntilNextOpen > 0 &&
            status.secondsUntilNextOpen <= leadSec &&
            status.secondsUntilNextOpen > Math.max(0, leadSec - PRE_OPEN_TRIGGER_WINDOW_SEC)
          ) {
            const fireKey = `${cfg.id}:pre:${leadMin}:${status.nextOpenDateKey}`;
            const deliveryGuardKey = `${deliveryScopeKey}:${fireKey}`;
            const alreadyFired =
              hasDeliveryGuardFired(dispatchedSessionDeliveryGuard, deliveryGuardKey, nowMs) ||
              hasSessionAlertFired(workspaceKey, fireKey) ||
              (deliveryChatId !== undefined &&
                deliveryChatId !== workspaceKey &&
                hasSessionAlertFired(deliveryChatId, fireKey));
            if (!alreadyFired) {
              markDeliveryGuardFired(dispatchedSessionDeliveryGuard, deliveryGuardKey, nowMs);
              markSessionAlertFired(workspaceKey, fireKey);
              if (deliveryChatId && deliveryChatId !== workspaceKey) {
                markSessionAlertFired(deliveryChatId, fireKey);
              }
              dispatched += 1;
              enqueueAlertDispatch(async () => {
                await dispatchSessionAlertMessage({
                  workspaceKey,
                  cfg,
                  status,
                  timezoneMode: tzMode,
                  lang: language,
                  kind: 'pre_open',
                  leadMinutes: leadMin,
                  notes,
                  checklist,
                });
              });
            }
          }
        }

        // 2) Exact Session Open alarm
        if (
          tradingSessions.alertOnOpen?.[cfg.id] &&
          status.secondsSinceTodayOpen !== null &&
          status.secondsSinceTodayOpen >= 0 &&
          status.secondsSinceTodayOpen <= OPEN_TRIGGER_WINDOW_SEC
        ) {
          const fireKey = `${cfg.id}:open:${status.localDateKey}`;
          const deliveryGuardKey = `${deliveryScopeKey}:${fireKey}`;
          const alreadyFired =
            hasDeliveryGuardFired(dispatchedSessionDeliveryGuard, deliveryGuardKey, nowMs) ||
            hasSessionAlertFired(workspaceKey, fireKey) ||
            (deliveryChatId !== undefined &&
              deliveryChatId !== workspaceKey &&
              hasSessionAlertFired(deliveryChatId, fireKey));
          if (!alreadyFired) {
            markDeliveryGuardFired(dispatchedSessionDeliveryGuard, deliveryGuardKey, nowMs);
            markSessionAlertFired(workspaceKey, fireKey);
            if (deliveryChatId && deliveryChatId !== workspaceKey) {
              markSessionAlertFired(deliveryChatId, fireKey);
            }
            dispatched += 1;
            enqueueAlertDispatch(async () => {
              await dispatchSessionAlertMessage({
                workspaceKey,
                cfg,
                status,
                timezoneMode: tzMode,
                lang: language,
                kind: 'open',
                notes,
                checklist,
              });
            });
          }
        }
      }
    }
    return dispatched;
  } catch (err) {
    console.error('Background session alarm tick error:', err);
    return dispatched;
  } finally {
    sessionTickRunning = false;
  }
}

function formatMacroEventClock(
  timestampMs: number,
  timezoneMode: SessionTimezoneMode,
  lang: AppLanguage,
): string {
  const tzName = resolveDisplayTimeZoneName(timezoneMode, 'Asia/Tehran');
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fa-IR', {
      timeZone: tzName,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString();
  }
}

export function buildMacroNewsAlarmHtml(opts: {
  event: EconomicCalendarEvent;
  timezoneMode: SessionTimezoneMode;
  lang: AppLanguage;
  kind: 'start' | 'pre_release';
  leadMinutes?: number;
  note?: string;
  isTest?: boolean;
}): string {
  const {
    event,
    timezoneMode,
    lang,
    kind,
    leadMinutes = 10,
    note = '',
    isTest = false,
  } = opts;
  const tzLabel = formatTimezoneBadge(timezoneMode, lang);
  const whenStr = formatMacroEventClock(event.timestampMs, timezoneMode, lang);
  const testTag = isTest ? (lang === 'en' ? ' [Test]' : ' [تست]') : '';
  const trimmedNote = note.trim().slice(0, 700);
  const forecast = event.forecast || '—';
  const previous = event.previous || '—';
  const numbersLine = event.actual
    ? `${event.actual} / ${forecast} / ${previous}`
    : `${forecast} / ${previous}`;

  if (lang === 'en') {
    const header =
      kind === 'start'
        ? `🚨 <b>Macro News Started${testTag} — ${escapeTelegramHtml(event.title)}</b>`
        : `⏰ <b>Pre-News Alert${testTag} — ${escapeTelegramHtml(event.title)}</b>`;
    const timingLine =
      kind === 'start'
        ? '• Status: <b>This release is STARTING NOW!</b>'
        : `• Countdown: <b>Starts in ${leadMinutes} minute${leadMinutes === 1 ? '' : 's'}</b>`;
    return [
      header,
      timingLine,
      `• Release (${escapeTelegramHtml(tzLabel)}): <code>${escapeTelegramHtml(whenStr)}</code>`,
      `• ${event.actual ? 'Actual / Est / Prev' : 'Est / Prev'}: <code>${escapeTelegramHtml(numbersLine)}</code>`,
      event.explanationEn ? `• Impact: ${escapeTelegramHtml(event.explanationEn)}` : '',
      trimmedNote ? `\n📝 <b>Personal Note:</b>\n${escapeTelegramHtml(trimmedNote)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const header =
    kind === 'start'
      ? `🚨 <b>آلارم شروع خبر مهم${testTag} — ${escapeTelegramHtml(event.titleFa)}</b>`
      : `⏰ <b>یادآور قبل از خبر مهم${testTag} — ${escapeTelegramHtml(event.titleFa)}</b>`;
  const timingLine =
    kind === 'start'
      ? '• وضعیت: <b>این خبر هم‌اکنون شروع شد!</b>'
      : `• زمان باقی‌مانده: <b>${leadMinutes} دقیقه دیگر این خبر شروع می‌شود</b>`;
  return [
    header,
    timingLine,
    `• عنوان انگلیسی: <code>${escapeTelegramHtml(event.title)}</code>`,
    `• زمان انتشار (${escapeTelegramHtml(tzLabel)}): <code>${escapeTelegramHtml(whenStr)}</code>`,
    `• ${event.actual ? 'اعلام‌شده / پیش‌بینی / قبلی' : 'پیش‌بینی / قبلی'}: <code>${escapeTelegramHtml(numbersLine)}</code>`,
    event.explanationFa ? `• اثر بر کریپتو: ${escapeTelegramHtml(event.explanationFa)}` : '',
    trimmedNote ? `\n📝 <b>یادداشت شخصی:</b>\n${escapeTelegramHtml(trimmedNote)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function dispatchMacroNewsAlertMessage(opts: {
  workspaceKey: string;
  event: EconomicCalendarEvent;
  timezoneMode: SessionTimezoneMode;
  lang: AppLanguage;
  kind: 'start' | 'pre_release';
  leadMinutes?: number;
  note?: string;
  isTest?: boolean;
}): Promise<{ ok: boolean; detail: string }> {
  const deliveryChatId = resolveTelegramDeliveryChatId(opts.workspaceKey);
  if (
    deliveryChatId &&
    NUMERIC_TG_CHAT_ID_REGEX.test(deliveryChatId) &&
    isTelegramUserBanned(deliveryChatId)
  ) {
    return {
      ok: false,
      detail:
        opts.lang === 'en'
          ? 'Delivery cancelled because this user is banned.'
          : 'ارسال پیام برای این کاربر به دلیل مسدودیت لغو شد.',
    };
  }

  const html = buildMacroNewsAlarmHtml(opts);
  const allowMirror = Boolean(deliveryChatId && deliveryChatId === getActiveChatId());
  let tgRes = deliveryChatId
    ? await sendTelegramMessage(html, deliveryChatId, undefined, opts.lang, {
        allowChannelMirror: allowMirror,
      })
    : {
        ok: false,
        detail:
          opts.lang === 'en'
            ? 'No Telegram chat linked for this user workspace.'
            : 'حساب تلگرامی به این فضای کاری متصل نیست.',
      };

  if (deliveryChatId && !tgRes.ok) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    tgRes = await sendTelegramMessage(html, deliveryChatId, undefined, opts.lang, {
      allowChannelMirror: allowMirror,
    });
  }

  addLog({
    id: crypto.randomUUID(),
    ownerChatId: opts.workspaceKey,
    alarmId: null,
    symbol: 'MACRO',
    baseAsset: 'USD',
    targetPrice: null,
    triggeredPrice: null,
    message: telegramHtmlToPlainText(html),
    telegramText: html,
    eventType: 'news',
    deliveryStatus: tgRes.ok ? 'sent' : 'failed',
    detail: tgRes.detail,
    createdAt: new Date().toISOString(),
  });

  return tgRes;
}

const MACRO_PRE_TRIGGER_WINDOW_SEC = 120;
const MACRO_START_TRIGGER_WINDOW_SEC = 180;
let macroNewsTickRunning = false;

export async function evaluateMacroNewsAlarmsTick(now = new Date()): Promise<number> {
  if (macroNewsTickRunning) return 0;
  macroNewsTickRunning = true;
  let dispatched = 0;

  try {
    const workspaces = listMacroAlarmWorkspaces();
    if (workspaces.length === 0) return 0;

    const dashboard = await getMacroNewsDashboard(false);
    const events = dashboard.calendarEvents ?? [];
    if (events.length === 0) return 0;

    const nowMs = now.getTime();

    for (const ws of workspaces) {
      const { workspaceKey, macroNewsAlarms, language } = ws;
      const tzMode = macroNewsAlarms.timezoneMode;
      const globalNote = macroNewsAlarms.globalNote?.trim() ?? '';
      const deliveryChatId = resolveTelegramDeliveryChatId(workspaceKey);
      const deliveryScopeKey = deliveryChatId || workspaceKey;

      for (const ev of events) {
        const override = macroNewsAlarms.eventOverrides?.[ev.id];
        const eventNote = override?.note?.trim() ?? '';
        const combinedNote = [eventNote, globalNote].filter(Boolean).join('\n');
        const diffSec = (ev.timestampMs - nowMs) / 1000;

        // 1) Pre-release custom lead reminders (default 10 min or per-event override)
        const leads =
          override?.preMinutes !== undefined
            ? override.preMinutes
            : macroNewsAlarms.defaultPreMinutes;

        if (diffSec > 0 && Array.isArray(leads) && leads.length > 0) {
          for (const leadMin of leads) {
            const leadSec = leadMin * 60;
            const windowMinSec = Math.max(5, leadSec - MACRO_PRE_TRIGGER_WINDOW_SEC);
            if (diffSec <= leadSec && diffSec > windowMinSec) {
              const fireKey = `${ev.id}:pre:${leadMin}`;
              const deliveryGuardKey = `${deliveryScopeKey}:${fireKey}`;
              const alreadyFired =
                hasDeliveryGuardFired(dispatchedMacroDeliveryGuard, deliveryGuardKey, nowMs) ||
                hasMacroAlertFired(workspaceKey, fireKey) ||
                (deliveryChatId !== undefined &&
                  deliveryChatId !== workspaceKey &&
                  hasMacroAlertFired(deliveryChatId, fireKey));
              if (!alreadyFired) {
                markDeliveryGuardFired(dispatchedMacroDeliveryGuard, deliveryGuardKey, nowMs);
                markMacroAlertFired(workspaceKey, fireKey);
                if (deliveryChatId && deliveryChatId !== workspaceKey) {
                  markMacroAlertFired(deliveryChatId, fireKey);
                }
                dispatched += 1;
                enqueueAlertDispatch(async () => {
                  await dispatchMacroNewsAlertMessage({
                    workspaceKey,
                    event: ev,
                    timezoneMode: tzMode,
                    lang: language,
                    kind: 'pre_release',
                    leadMinutes: leadMin,
                    note: combinedNote,
                  });
                });
              }
            }
          }
        }

        // 2) Unconditional exact start-of-news alarm (بلا استثا)
        const secondsSinceStart = (nowMs - ev.timestampMs) / 1000;
        if (
          secondsSinceStart >= 0 &&
          secondsSinceStart <= MACRO_START_TRIGGER_WINDOW_SEC
        ) {
          const fireKey = `${ev.id}:start`;
          const deliveryGuardKey = `${deliveryScopeKey}:${fireKey}`;
          const alreadyFired =
            hasDeliveryGuardFired(dispatchedMacroDeliveryGuard, deliveryGuardKey, nowMs) ||
            hasMacroAlertFired(workspaceKey, fireKey) ||
            (deliveryChatId !== undefined &&
              deliveryChatId !== workspaceKey &&
              hasMacroAlertFired(deliveryChatId, fireKey));
          if (!alreadyFired) {
            markDeliveryGuardFired(dispatchedMacroDeliveryGuard, deliveryGuardKey, nowMs);
            markMacroAlertFired(workspaceKey, fireKey);
            if (deliveryChatId && deliveryChatId !== workspaceKey) {
              markMacroAlertFired(deliveryChatId, fireKey);
            }
            dispatched += 1;
            enqueueAlertDispatch(async () => {
              await dispatchMacroNewsAlertMessage({
                workspaceKey,
                event: ev,
                timezoneMode: tzMode,
                lang: language,
                kind: 'start',
                note: combinedNote,
              });
            });
          }
        }
      }
    }

    return dispatched;
  } catch (err) {
    console.error('Background macro news alarm tick error:', err);
    return dispatched;
  } finally {
    macroNewsTickRunning = false;
  }
}

function formatUsdAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '0.00';
  const abs = Math.abs(amount);
  if (abs >= 1000) {
    return abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (abs >= 1) return abs.toFixed(2);
  if (abs === 0) return '0.00';
  return Number(abs.toFixed(4)).toString();
}

function formatHoldingQty(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  if (qty >= 1000) {
    return qty.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  if (qty >= 1) return Number(qty.toFixed(4)).toString();
  return Number(qty.toFixed(6)).toString();
}

export function buildPortfolioStopLossHtml(opts: {
  portfolioName: string;
  holding: PortfolioHolding;
  triggerPrice: number;
  lang: AppLanguage;
}): string {
  const { portfolioName, holding, triggerPrice, lang } = opts;
  const entryPrice = holding.avgBuyPrice;
  const slPrice = holding.stopLossPrice ?? triggerPrice;
  const exitPrice = holding.stoppedOutPrice ?? triggerPrice;
  const qty = holding.quantity;
  const entryValue = qty * entryPrice;
  const exitValue = qty * exitPrice;
  const pnlUsd = exitValue - entryValue;
  const pnlPct = entryValue > 0 ? (pnlUsd / entryValue) * 100 : 0;
  const isLoss = pnlUsd < 0;

  const entryStr = formatUsdPrice(entryPrice);
  const slStr = formatUsdPrice(slPrice);
  const exitStr = formatUsdPrice(exitPrice);
  const qtyStr = formatHoldingQty(qty);
  const entryValStr = formatUsdAmount(entryValue);
  const exitValStr = formatUsdAmount(exitValue);
  const pnlAbsStr = formatUsdAmount(Math.abs(pnlUsd));
  const pnlSign = pnlUsd >= 0 ? '+' : '-';
  const pctSign = pnlPct >= 0 ? '+' : '';
  const trimmedNote = holding.note?.trim().slice(0, 140) ?? '';

  if (lang === 'en') {
    const pnlLabel = isLoss ? 'Realized Loss' : 'Locked PnL';
    const pnlIcon = isLoss ? '📉' : '📈';
    return [
      `🛑 <b>Stop Loss Triggered — ${escapeTelegramHtml(holding.baseAsset)}/USDT</b>`,
      '',
      `<b>${escapeTelegramHtml(holding.baseAsset)}</b> in portfolio <b>"${escapeTelegramHtml(portfolioName)}"</b> hit your stop loss and is now <b>Stopped Out</b>.`,
      '',
      `• Portfolio: <b>${escapeTelegramHtml(portfolioName)}</b>`,
      `• Pair: <code>${escapeTelegramHtml(holding.baseAsset)}/USDT</code>`,
      `• Your Entry Price: <code>$${escapeTelegramHtml(entryStr)}</code>`,
      `• Stop Loss (SL): <code>$${escapeTelegramHtml(slStr)}</code>`,
      `• Trigger / Exit Price: <code>$${escapeTelegramHtml(exitStr)}</code>`,
      `• Quantity: <code>${escapeTelegramHtml(qtyStr)} ${escapeTelegramHtml(holding.baseAsset)}</code>`,
      `• Value (Entry → Exit): <code>$${escapeTelegramHtml(entryValStr)} → $${escapeTelegramHtml(exitValStr)}</code>`,
      `• ${pnlLabel}: <code>${pnlSign}$${escapeTelegramHtml(pnlAbsStr)} (${pctSign}${pnlPct.toFixed(2)}%)</code> ${pnlIcon}`,
      '• Position Status: <b>Stopped Out (Paused)</b>',
      trimmedNote ? `• Note: ${escapeTelegramHtml(trimmedNote)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const pnlLabelFa = isLoss ? 'میزان ضرر شما' : 'سود قفل‌شده';
  const pnlIcon = isLoss ? '📉' : '📈';
  return [
    `🛑 <b>استاپ لاس (حد ضرر) فعال شد — ${escapeTelegramHtml(holding.baseAsset)}/USDT</b>`,
    '',
    `ارز <b>${escapeTelegramHtml(holding.baseAsset)}</b> در سبد <b>«${escapeTelegramHtml(portfolioName)}»</b> به حد ضرر رسید و در سبد <b>متوقف (استاپ خورده)</b> شد.`,
    '',
    `• نام سبد: <b>${escapeTelegramHtml(portfolioName)}</b>`,
    `• نماد: <code>${escapeTelegramHtml(holding.baseAsset)}/USDT</code>`,
    `• نقطه ورود شما: <code>$${escapeTelegramHtml(entryStr)}</code>`,
    `• استاپ لاس (حد ضرر): <code>$${escapeTelegramHtml(slStr)}</code>`,
    `• قیمت توقف (اجرا در بازار): <code>$${escapeTelegramHtml(exitStr)}</code>`,
    `• مقدار دارایی: <code>${escapeTelegramHtml(qtyStr)} ${escapeTelegramHtml(holding.baseAsset)}</code>`,
    `• ارزش ورود ← ارزش خروج: <code>$${escapeTelegramHtml(entryValStr)} → $${escapeTelegramHtml(exitValStr)}</code>`,
    `• ${pnlLabelFa}: <code>${pnlSign}$${escapeTelegramHtml(pnlAbsStr)} (${pctSign}${pnlPct.toFixed(2)}%)</code> ${pnlIcon}`,
    '• وضعیت در سبد: <b>استاپ خورده (متوقف شده)</b>',
    trimmedNote ? `• یادداشت: ${escapeTelegramHtml(trimmedNote)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function dispatchPortfolioStopLossNotification(opts: {
  workspaceKey: string;
  portfolioId: string;
  portfolioName: string;
  holding: PortfolioHolding;
  triggerPrice: number;
  language?: AppLanguage;
}): Promise<{ ok: boolean; detail: string }> {
  const lang = opts.language ?? getPreferences(opts.workspaceKey).language;
  const deliveryChatId = resolveTelegramDeliveryChatId(opts.workspaceKey);
  if (
    deliveryChatId &&
    NUMERIC_TG_CHAT_ID_REGEX.test(deliveryChatId) &&
    isTelegramUserBanned(deliveryChatId)
  ) {
    return {
      ok: false,
      detail:
        lang === 'en'
          ? 'Delivery cancelled because this user is banned.'
          : 'ارسال پیام برای این کاربر به دلیل مسدودیت لغو شد.',
    };
  }

  const html = buildPortfolioStopLossHtml({
    portfolioName: opts.portfolioName,
    holding: opts.holding,
    triggerPrice: opts.triggerPrice,
    lang,
  });
  const allowMirror = Boolean(deliveryChatId && deliveryChatId === getActiveChatId());
  const tgRes = deliveryChatId
    ? await sendTelegramMessage(html, deliveryChatId, undefined, lang, {
        allowChannelMirror: allowMirror,
      })
    : {
        ok: false,
        detail:
          lang === 'en'
            ? 'No Telegram chat linked for this user workspace.'
            : 'حساب تلگرامی به این فضای کاری متصل نیست.',
      };

  const entryValue = opts.holding.quantity * opts.holding.avgBuyPrice;
  const exitPrice = opts.holding.stoppedOutPrice ?? opts.triggerPrice;
  const exitValue = opts.holding.quantity * exitPrice;
  const pnlUsd = exitValue - entryValue;
  const pnlPct = entryValue > 0 ? (pnlUsd / entryValue) * 100 : 0;
  const pnlSign = pnlUsd >= 0 ? '+' : '-';
  const pnlStr = `${pnlSign}$${formatUsdAmount(Math.abs(pnlUsd))} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;

  const summary =
    lang === 'en'
      ? `Stop Loss hit for ${opts.holding.baseAsset} in "${opts.portfolioName}" · Entry $${formatUsdPrice(opts.holding.avgBuyPrice)} → Exit $${formatUsdPrice(exitPrice)} · PnL ${pnlStr}`
      : `استاپ لاس ${opts.holding.baseAsset} در سبد «${opts.portfolioName}» فعال شد · ورود $${formatUsdPrice(opts.holding.avgBuyPrice)} ← خروج $${formatUsdPrice(exitPrice)} · نتیجه: ${pnlStr}`;

  addLog({
    id: crypto.randomUUID(),
    ownerChatId: opts.workspaceKey,
    alarmId: null,
    symbol: opts.holding.symbol,
    baseAsset: opts.holding.baseAsset,
    targetPrice: opts.holding.stopLossPrice ?? exitPrice,
    triggeredPrice: exitPrice,
    message: summary,
    telegramText: telegramHtmlToPlainText(html),
    eventType: 'portfolio_stop',
    condition: 'below',
    deliveryStatus: tgRes.ok ? 'sent' : 'failed',
    detail: tgRes.detail,
    createdAt: new Date().toISOString(),
  });

  return tgRes;
}

const triggeredPortfolioSlGuard = new Set<string>();

function markPortfolioSlGuard(guardKey: string): void {
  triggeredPortfolioSlGuard.add(guardKey);
  if (triggeredPortfolioSlGuard.size > 2000) {
    const first = triggeredPortfolioSlGuard.values().next().value;
    if (first) triggeredPortfolioSlGuard.delete(first);
  }
}

let portfolioSlEvalLock: Promise<number> = Promise.resolve(0);

export async function evaluatePortfolioStopLossesWithTickers(
  tickers: MarketTicker[],
): Promise<number> {
  if (tickers.length === 0) return 0;

  const run = async (): Promise<number> => {
    const tickerBySymbol = new Map(tickers.map((t) => [t.symbol, t]));
    const targets = listActivePortfolioStopLossHoldings();
    if (targets.length === 0) return 0;

    let triggeredCount = 0;
    const nowIso = new Date().toISOString();

    for (const target of targets) {
      const freshWrap = getPortfolioHoldingById(
        target.workspaceKey,
        target.portfolioId,
        target.holding.id,
      );
      if (!freshWrap) continue;
      const fresh = freshWrap.holding;
      if ((fresh.status ?? 'active') !== 'active') continue;

      const sl = fresh.stopLossPrice;
      if (typeof sl !== 'number' || !Number.isFinite(sl) || sl <= 0) continue;

      const guardKey = `${target.portfolioId}:${fresh.id}:${fresh.updatedAt}`;
      if (triggeredPortfolioSlGuard.has(guardKey)) continue;

      const tk = tickerBySymbol.get(fresh.symbol);
      if (!tk || !Number.isFinite(tk.price) || tk.price <= 0) continue;

      const eps = Math.max(sl * 1e-9, 1e-12);
      if (tk.price <= sl + eps) {
        const marked = markPortfolioHoldingStoppedOut(
          target.workspaceKey,
          target.portfolioId,
          fresh.id,
          tk.price,
          nowIso,
        );
        if (!marked) continue;

        markPortfolioSlGuard(guardKey);
        triggeredCount += 1;

        enqueueAlertDispatch(async () => {
          await dispatchPortfolioStopLossNotification({
            workspaceKey: target.workspaceKey,
            portfolioId: target.portfolioId,
            portfolioName: freshWrap.portfolioName,
            holding: marked.holding,
            triggerPrice: tk.price,
            language: target.language,
          });
        });
      }
    }

    return triggeredCount;
  };

  const pending = portfolioSlEvalLock.then(run, run);
  portfolioSlEvalLock = pending.catch(() => 0);
  return pending;
}

export function buildPortfolioTargetHtml(opts: {
  portfolioName: string;
  holding: PortfolioHolding;
  triggerPrice: number;
  lang: AppLanguage;
}): string {
  const { portfolioName, holding, triggerPrice, lang } = opts;
  const entryPrice = holding.avgBuyPrice;
  const tpPrice = holding.targetPrice ?? triggerPrice;
  const livePrice = holding.targetReachedPrice ?? triggerPrice;
  const qty = holding.quantity;
  const entryValue = qty * entryPrice;
  const currentValue = qty * livePrice;
  const pnlUsd = currentValue - entryValue;
  const pnlPct = entryValue > 0 ? (pnlUsd / entryValue) * 100 : 0;
  const isGain = pnlUsd >= 0;

  const entryStr = formatUsdPrice(entryPrice);
  const tpStr = formatUsdPrice(tpPrice);
  const liveStr = formatUsdPrice(livePrice);
  const qtyStr = formatHoldingQty(qty);
  const entryValStr = formatUsdAmount(entryValue);
  const currentValStr = formatUsdAmount(currentValue);
  const pnlAbsStr = formatUsdAmount(Math.abs(pnlUsd));
  const pnlSign = isGain ? '+' : '-';
  const pctSign = pnlPct >= 0 ? '+' : '';
  const trimmedNote = holding.note?.trim().slice(0, 140) ?? '';

  if (lang === 'en') {
    return [
      `🎯 <b>Spot Sell Target Reached — ${escapeTelegramHtml(holding.baseAsset)}/USDT</b>`,
      '',
      `<b>${escapeTelegramHtml(holding.baseAsset)}</b> in Spot portfolio <b>"${escapeTelegramHtml(portfolioName)}"</b> reached your sell target of <b>$${escapeTelegramHtml(tpStr)}</b>.`,
      '',
      `• Spot Portfolio: <b>${escapeTelegramHtml(portfolioName)}</b>`,
      `• Pair: <code>${escapeTelegramHtml(holding.baseAsset)}/USDT</code>`,
      `• Spot Avg Entry: <code>$${escapeTelegramHtml(entryStr)}</code>`,
      `• Sell Target (TP): <code>$${escapeTelegramHtml(tpStr)}</code>`,
      `• Live Price: <code>$${escapeTelegramHtml(liveStr)}</code>`,
      `• Quantity Held: <code>${escapeTelegramHtml(qtyStr)} ${escapeTelegramHtml(holding.baseAsset)}</code>`,
      `• Value (Entry → Now): <code>$${escapeTelegramHtml(entryValStr)} → $${escapeTelegramHtml(currentValStr)}</code>`,
      `• Estimated PnL: <code>${pnlSign}$${escapeTelegramHtml(pnlAbsStr)} (${pctSign}${pnlPct.toFixed(2)}%)</code> ${isGain ? '🚀' : '📊'}`,
      '• Action Cue: <b>Spot Target Hit — Ready to Sell / Take Profit</b>',
      trimmedNote ? `• Note: ${escapeTelegramHtml(trimmedNote)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `🎯 <b>تارگت فروش سبد اسپات رسید — ${escapeTelegramHtml(holding.baseAsset)}/USDT</b>`,
    '',
    `ارز <b>${escapeTelegramHtml(holding.baseAsset)}</b> در سبد اسپات <b>«${escapeTelegramHtml(portfolioName)}»</b> به تارگت فروش <b>$${escapeTelegramHtml(tpStr)}</b> رسید و آماده فروش است!`,
    '',
    `• سبد اسپات: <b>${escapeTelegramHtml(portfolioName)}</b>`,
    `• نماد: <code>${escapeTelegramHtml(holding.baseAsset)}/USDT</code>`,
    `• میانگین خرید شما: <code>$${escapeTelegramHtml(entryStr)}</code>`,
    `• تارگت فروش اسپات: <code>$${escapeTelegramHtml(tpStr)}</code>`,
    `• قیمت لحظه‌ای: <code>$${escapeTelegramHtml(liveStr)}</code>`,
    `• موجودی سبد: <code>${escapeTelegramHtml(qtyStr)} ${escapeTelegramHtml(holding.baseAsset)}</code>`,
    `• ارزش خرید ← ارزش فعلی: <code>$${escapeTelegramHtml(entryValStr)} → $${escapeTelegramHtml(currentValStr)}</code>`,
    `• سود تخمینی در تارگت: <code>${pnlSign}$${escapeTelegramHtml(pnlAbsStr)} (${pctSign}${pnlPct.toFixed(2)}%)</code> ${isGain ? '🚀' : '📊'}`,
    '• وضعیت: <b>تارگت اسپات تاچ شد (زمان فروش / سیو سود)</b>',
    trimmedNote ? `• یادداشت: ${escapeTelegramHtml(trimmedNote)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function dispatchPortfolioTargetNotification(opts: {
  workspaceKey: string;
  portfolioId: string;
  portfolioName: string;
  holding: PortfolioHolding;
  triggerPrice: number;
  language?: AppLanguage;
}): Promise<{ ok: boolean; detail: string }> {
  const lang = opts.language ?? getPreferences(opts.workspaceKey).language;
  const deliveryChatId = resolveTelegramDeliveryChatId(opts.workspaceKey);
  if (
    deliveryChatId &&
    NUMERIC_TG_CHAT_ID_REGEX.test(deliveryChatId) &&
    isTelegramUserBanned(deliveryChatId)
  ) {
    return {
      ok: false,
      detail:
        lang === 'en'
          ? 'Delivery cancelled because this user is banned.'
          : 'ارسال پیام برای این کاربر به دلیل مسدودیت لغو شد.',
    };
  }

  const html = buildPortfolioTargetHtml({
    portfolioName: opts.portfolioName,
    holding: opts.holding,
    triggerPrice: opts.triggerPrice,
    lang,
  });
  const allowMirror = Boolean(deliveryChatId && deliveryChatId === getActiveChatId());
  const tgRes = deliveryChatId
    ? await sendTelegramMessage(html, deliveryChatId, undefined, lang, {
        allowChannelMirror: allowMirror,
      })
    : {
        ok: false,
        detail:
          lang === 'en'
            ? 'No Telegram chat linked for this user workspace.'
            : 'حساب تلگرامی به این فضای کاری متصل نیست.',
      };

  const entryValue = opts.holding.quantity * opts.holding.avgBuyPrice;
  const livePrice = opts.holding.targetReachedPrice ?? opts.triggerPrice;
  const currentValue = opts.holding.quantity * livePrice;
  const pnlUsd = currentValue - entryValue;
  const pnlPct = entryValue > 0 ? (pnlUsd / entryValue) * 100 : 0;
  const pnlSign = pnlUsd >= 0 ? '+' : '-';
  const pnlStr = `${pnlSign}$${formatUsdAmount(Math.abs(pnlUsd))} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;

  const summary =
    lang === 'en'
      ? `Spot Sell Target hit for ${opts.holding.baseAsset} in "${opts.portfolioName}" · Entry $${formatUsdPrice(opts.holding.avgBuyPrice)} → Target $${formatUsdPrice(opts.holding.targetPrice ?? livePrice)} · PnL ${pnlStr}`
      : `تارگت فروش اسپات ${opts.holding.baseAsset} در سبد «${opts.portfolioName}» رسید · خرید $${formatUsdPrice(opts.holding.avgBuyPrice)} ← تارگت $${formatUsdPrice(opts.holding.targetPrice ?? livePrice)} · سود: ${pnlStr}`;

  addLog({
    id: crypto.randomUUID(),
    ownerChatId: opts.workspaceKey,
    alarmId: null,
    symbol: opts.holding.symbol,
    baseAsset: opts.holding.baseAsset,
    targetPrice: opts.holding.targetPrice ?? livePrice,
    triggeredPrice: livePrice,
    message: summary,
    telegramText: telegramHtmlToPlainText(html),
    eventType: 'portfolio_target',
    condition: 'above',
    deliveryStatus: tgRes.ok ? 'sent' : 'failed',
    detail: tgRes.detail,
    createdAt: new Date().toISOString(),
  });

  return tgRes;
}

const triggeredPortfolioTargetGuard = new Set<string>();

function markPortfolioTargetGuard(guardKey: string): void {
  triggeredPortfolioTargetGuard.add(guardKey);
  if (triggeredPortfolioTargetGuard.size > 2000) {
    const first = triggeredPortfolioTargetGuard.values().next().value;
    if (first) triggeredPortfolioTargetGuard.delete(first);
  }
}

let portfolioTargetEvalLock: Promise<number> = Promise.resolve(0);

export async function evaluatePortfolioTargetsWithTickers(
  tickers: MarketTicker[],
): Promise<number> {
  if (tickers.length === 0) return 0;

  const run = async (): Promise<number> => {
    const tickerBySymbol = new Map(tickers.map((t) => [t.symbol, t]));
    const targets = listActivePortfolioTargetHoldings();
    if (targets.length === 0) return 0;

    let triggeredCount = 0;
    const nowIso = new Date().toISOString();

    for (const target of targets) {
      const freshWrap = getPortfolioHoldingById(
        target.workspaceKey,
        target.portfolioId,
        target.holding.id,
      );
      if (!freshWrap) continue;
      const fresh = freshWrap.holding;
      if ((fresh.status ?? 'active') !== 'active') continue;
      if (fresh.targetReachedAt) continue;

      const tp = fresh.targetPrice;
      if (typeof tp !== 'number' || !Number.isFinite(tp) || tp <= 0) continue;

      const guardKey = `${target.portfolioId}:${fresh.id}:tp:${tp}:${fresh.updatedAt}`;
      if (triggeredPortfolioTargetGuard.has(guardKey)) continue;

      const tk = tickerBySymbol.get(fresh.symbol);
      if (!tk || !Number.isFinite(tk.price) || tk.price <= 0) continue;

      const eps = Math.max(tp * 1e-9, 1e-12);
      if (tk.price >= tp - eps) {
        const marked = markPortfolioHoldingTargetReached(
          target.workspaceKey,
          target.portfolioId,
          fresh.id,
          tk.price,
          nowIso,
        );
        if (!marked) continue;

        markPortfolioTargetGuard(guardKey);
        triggeredCount += 1;

        enqueueAlertDispatch(async () => {
          await dispatchPortfolioTargetNotification({
            workspaceKey: target.workspaceKey,
            portfolioId: target.portfolioId,
            portfolioName: freshWrap.portfolioName,
            holding: marked.holding,
            triggerPrice: tk.price,
            language: target.language,
          });
        });
      }
    }

    return triggeredCount;
  };

  const pending = portfolioTargetEvalLock.then(run, run);
  portfolioTargetEvalLock = pending.catch(() => 0);
  return pending;
}

let monitorRunning = false;
let monitorIntervalHandle: ReturnType<typeof setInterval> | null = null;
let sessionIntervalHandle: ReturnType<typeof setInterval> | null = null;

export function startBackgroundPriceMonitor(): void {
  if (!sessionIntervalHandle) {
    void evaluateSessionAlarmsTick();
    void evaluateMacroNewsAlarmsTick();
    sessionIntervalHandle = setInterval(() => {
      void evaluateSessionAlarmsTick();
      void evaluateMacroNewsAlarmsTick();
    }, 5000);
  }

  if (monitorIntervalHandle) return;
  const runTick = async () => {
    if (monitorRunning) return;
    const activeAlarms = getAlarms().filter((a) => a.status === 'active');
    const activeSlHoldings = listActivePortfolioStopLossHoldings();
    const activeTpHoldings = listActivePortfolioTargetHoldings();
    if (
      activeAlarms.length === 0 &&
      activeSlHoldings.length === 0 &&
      activeTpHoldings.length === 0
    ) {
      return;
    }

    monitorRunning = true;
    try {
      const symbolAssets = new Map<
        string,
        { symbol: string; baseAsset: string; nameFa: string; nameEn: string }
      >();
      for (const alarm of activeAlarms) {
        if (!symbolAssets.has(alarm.symbol)) {
          symbolAssets.set(alarm.symbol, {
            symbol: alarm.symbol,
            baseAsset: alarm.baseAsset,
            nameFa: alarm.baseAsset,
            nameEn: alarm.baseAsset,
          });
        }
      }
      for (const target of [...activeSlHoldings, ...activeTpHoldings]) {
        const h = target.holding;
        if (!symbolAssets.has(h.symbol)) {
          symbolAssets.set(h.symbol, {
            symbol: h.symbol,
            baseAsset: h.baseAsset,
            nameFa: h.nameFa || h.baseAsset,
            nameEn: h.nameEn || h.baseAsset,
          });
        }
      }
      let tickers: MarketTicker[] = [];
      try {
        tickers = await getLiveTickers(
          Array.from(symbolAssets.values()),
          true,
        );
      } catch (tickerErr) {
        console.error('Background monitor ticker fetch error:', tickerErr);
      }
      if (activeAlarms.length > 0) {
        await evaluateAlarmsWithTickers(tickers);
      }
      if (activeSlHoldings.length > 0) {
        await evaluatePortfolioStopLossesWithTickers(tickers);
      }
      if (activeTpHoldings.length > 0) {
        await evaluatePortfolioTargetsWithTickers(tickers);
      }
    } catch (err) {
      console.error('Background price monitor tick error:', err);
    } finally {
      monitorRunning = false;
    }
  };

  monitorIntervalHandle = setInterval(() => {
    void runTick();
  }, 3000);
}
