import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import sharp from 'sharp';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
  net.setDefaultAutoSelectFamilyAttemptTimeout(300);
}
import type {
  AlarmCondition,
  AlarmFrequency,
  AlarmStatus,
  AlarmTriggerMode,
  AppLanguage,
  AppTheme,
  AuditAction,
  CandleBar,
  ChartInterval,
  CoinAnalysisBias,
  CoinAnalysisStage,
  OwnerReportResponse,
  OwnerReportUserSummary,
  PortfolioAssetPeriodChanges,
  PortfolioDailyAssetSegment,
  PortfolioHistoryPoint,
  PortfolioStrategy,
  PriceAlarm,
  ScenarioBias,
  ScenarioDirection,
  ScenarioSessionTag,
  ScenarioStatus,
  TelegramRole,
  TelegramUser,
  TradeScenario,
  WatchlistAsset,
  WatchlistFlagColor,
} from './shared/types.ts';
import {
  SESSION_COOKIE_NAME,
  WORKSPACE_COOKIE_NAME,
  checkLoginChallenge,
  clearSessionCookie,
  consumeOneTimeLoginToken,
  createLoginChallenge,
  createNewWorkspaceId,
  extractCookieValue,
  issueSessionToken,
  issueWorkspaceToken,
  setSessionCookie,
  setWorkspaceCookie,
  verifySessionToken,
  verifyTelegramWebAppInitData,
  verifyWorkspaceToken,
} from './server/auth.ts';
import {
  getCoinIconAsset,
  getKlines,
  getLiveTickers,
  preloadWatchlistIcons,
  searchUsdtSymbols,
  verifyUsdtSymbol,
} from './server/market.ts';
import {
  dispatchAlarmCreatedNotification,
  dispatchAlarmMovedNotification,
  dispatchAlarmNotification,
  dispatchMacroNewsAlertMessage,
  dispatchSessionAlertMessage,
  evaluateAlarmsWithTickers,
  evaluatePortfolioStopLossesWithTickers,
  evaluatePortfolioTargetsWithTickers,
  getLatestExpectedClosedCandleOpenSec,
  startBackgroundPriceMonitor,
  telegramHtmlToPlainText,
} from './server/monitor.ts';
import {
  computeWindowStatus,
  getZoneOffsetMinutes,
  resolveDisplayTimeZoneName,
  SESSION_DEFINITIONS,
} from './shared/sessions.ts';
import { getMarketFlowSnapshot } from './server/flow.ts';
import {
  addAuditEvent,
  addLog,
  addPortfolioHolding,
  addPortfolioHoldingsBatch,
  addToWatchlist,
  claimUnownedDataForOwner,
  clearAuditEvents,
  clearLogs,
  createAlarm,
  createPortfolio,
  createTradeScenario,
  createWatchlistCollection,
  deleteAlarm,
  deleteCoinAnalysis,
  deletePortfolio,
  deletePortfolioHolding,
  deleteTradeScenario,
  deleteWatchlistCollection,
  findAccessUserByChatId,
  getAccessUsers,
  getAlarmById,
  getAlarms,
  getAllWatchlistAssets,
  getAuditEvents,
  getCoinAnalyses,
  getLogs,
  getMacroNewsAlarmsState,
  getPortfoliosState,
  getPreferences,
  getScenarioChannelId,
  getTradeChecklistState,
  getTradeExcelState,
  getTradeScenarios,
  getTradingSessionsState,
  getUserWatchlistsCount,
  getWatchlist,
  getWatchlistDrawings,
  getWatchlistsState,
  hasPersistedPreferences,
  readNotificationImage,
  recordPortfolioSnapshot,
  removeAccessUser,
  removeFromWatchlist,
  renameWatchlistCollection,
  setActivePortfolio,
  setActiveWatchlist,
  setScenarioChannelId,
  setWatchlistSymbolDrawings,
  setWatchlistSymbolFlag,
  syncTelegramUserInteraction,
  updatePortfolio,
  updatePortfolioHolding,
  updateAlarm,
  updateMacroNewsAlarmsState,
  updatePreferences,
  updateTradeChecklistState,
  updateTradeExcelState,
  updateTradeScenario,
  updateTradingSessionsState,
  upsertAccessUser,
  upsertCoinAnalysis,
} from './server/store.ts';
import {
  completeChallengeOtpVerification,
  detectLatestChatId,
  getActiveChatId,
  getActiveToken,
  getTelegramStatus,
  hasConfiguredBotToken,
  initiateTelegramIdLogin,
  isTelegramUserAuthorized,
  isTelegramUserBanned,
  notifyTargetUserRoleChange,
  resolveTelegramUserRole,
  sendPublicSiteAccessMessage,
  sendTelegramDocument,
  sendTelegramMessage,
  sendTelegramPhoto,
  sendTelegramScenarioPackage,
  setPublicAppOrigin,
  setTelegramConfig,
  setTelegramPublicUrl,
  startTelegramBotPoller,
  syncTelegramBotCommands,
  syncTelegramBotMenuButton,
} from './server/telegram.ts';
import {
  fetchLcwCoinIconWithFallback,
  getLcwApiStatus,
  getLcwCoinHistory,
  getLcwCoinSingle,
  getLcwCoins,
  getLcwLiquidityBatch,
  getLcwOverview,
  getLcwSparklinesBatch,
  sanitizeChartTimeframe,
  sanitizeQuoteCurrency,
  startLcwSharedMarketCollector,
} from './server/livecoinwatch.ts';
import {
  calculateCreditBudget,
  controlSyncAction,
  createApiProfile,
  deleteApiProfile,
  ensureControlCenterInitialized,
  getControlCenterSnapshot,
  probeRawKeyCredits,
  registerLcwSseClient,
  resetControlConfiguration,
  resetUsageStatistics,
  syncDynamicLcwApiKey,
  testAllApiProfiles,
  testApiProfileById,
  updateApiProfile,
  updateControlConfiguration,
} from './server/lcwControlCenter.ts';
import {
  getAdminConfig,
  getConfiguredAdminUsername,
  isStrictTelegramAdmin,
  saveAdminConfig,
} from './server/adminConfig.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { getOrCreateUser, isConfiguredAdminEmail } from './src/db/users.ts';
import {
  deleteLcwCustomGroup,
  deleteLcwWorkspaceLayout,
  getLcwWorkspace,
  patchLcwWorkspace,
  resetLcwWorkspace,
  restoreLcwWorkspaceLayout,
  saveLcwWorkspaceLayout,
  upsertLcwCustomGroup,
} from './server/lcwWorkspaceStore.ts';
import { getMacroNewsDashboard } from './server/macroNews.ts';

const PORT = Number(process.env.PORT) || 3000;
const VALID_INTERVALS = new Set<ChartInterval>([
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
]);
const CANONICAL_INTERVALS: ChartInterval[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
];
const DEFAULT_ALERT_TIMEFRAMES: ChartInterval[] = ['15m', '1h', '4h', '1d'];
const VALID_CONDITIONS = new Set<AlarmCondition>(['above', 'below', 'cross']);
const VALID_FREQUENCIES = new Set<AlarmFrequency>(['once', 'recurring']);
const VALID_STATUSES = new Set<AlarmStatus>(['active', 'triggered']);

function sanitizeAlarmTimeframes(raw: unknown): ChartInterval[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ALERT_TIMEFRAMES];
  const picked = new Set<ChartInterval>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_INTERVALS.has(item as ChartInterval)) {
      picked.add(item as ChartInterval);
    }
  }
  const ordered = CANONICAL_INTERVALS.filter((tf) => picked.has(tf));
  return ordered.length > 0 ? ordered : [...DEFAULT_ALERT_TIMEFRAMES];
}

interface OptionalAuthRequest extends Request {
  authUser?: TelegramUser;
  authSource?: 'bearer' | 'cookie';
  invalidAuth?: boolean;
  blockedBearerRole?: 'banned' | 'pending';
  workspaceId?: string;
  workspaceToken?: string;
  workspaceFromCookie?: boolean;
}

const NUMERIC_TG_ID_REGEX = /^-?\d{5,20}$/;

function resolveTelegramDeliveryTarget(ownerOrWorkspaceId?: string): string | undefined {
  const clean = ownerOrWorkspaceId?.trim();
  if (clean && NUMERIC_TG_ID_REGEX.test(clean)) {
    return clean;
  }
  return undefined;
}

function extractPresentedAuth(req: Request): {
  user: TelegramUser | null;
  source?: 'bearer' | 'cookie';
  hadToken: boolean;
} {
  const rawInitData = req.headers['x-telegram-init-data'];
  if (typeof rawInitData === 'string' && rawInitData.trim()) {
    const botToken = getActiveToken();
    if (botToken) {
      const verified = verifyTelegramWebAppInitData(
        rawInitData.trim(),
        botToken,
      );
      if (verified.ok && verified.user) {
        syncTelegramUserInteraction({
          chatId: verified.user.chatId,
          username: verified.user.username,
          firstName: verified.user.firstName,
          lastName: verified.user.lastName,
          defaultRoleIfNew:
            getAdminConfig().botSettings.allowNewUsersAutoApprove !== false
              ? 'member'
              : 'pending',
        });
        return {
          user: verified.user,
          source: 'bearer',
          hadToken: true,
        };
      }
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      return {
        user: verifySessionToken(token),
        source: 'bearer',
        hadToken: true,
      };
    }
  }
  const cookieToken = extractCookieValue(req, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return {
      user: verifySessionToken(cookieToken),
      source: 'cookie',
      hadToken: true,
    };
  }
  return { user: null, hadToken: false };
}

function attachOriginMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'http';
  const forwardedHost = req.headers['x-forwarded-host'];
  const host =
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim()
      : req.headers.host;

  if (host) {
    setPublicAppOrigin(`${proto}://${host}`);
  }
  next();
}

function attachOptionalAuth(
  req: OptionalAuthRequest,
  res: Response,
  next: NextFunction,
): void {
  const { user, source, hadToken } = extractPresentedAuth(req);
  if (hadToken) {
    req.authSource = source;
    if (!user) {
      req.invalidAuth = true;
    } else if (!isTelegramUserAuthorized(user.chatId, user.username)) {
      req.blockedBearerRole = isTelegramUserBanned(user.chatId, user.username)
        ? 'banned'
        : 'pending';
    } else {
      req.authUser = user;
    }
  }

  // Strictly isolated per-browser workspace identity (HMAC-signed, never client-chosen)
  const rawHeaderWs = req.headers['x-workspace-token'];
  const headerWsToken =
    typeof rawHeaderWs === 'string' ? rawHeaderWs.trim() : undefined;
  const cookieWsToken = extractCookieValue(req, WORKSPACE_COOKIE_NAME);

  const verifiedFromHeader = verifyWorkspaceToken(headerWsToken);
  const verifiedFromCookie = verifyWorkspaceToken(cookieWsToken);

  if (verifiedFromHeader) {
    req.workspaceId = verifiedFromHeader;
    req.workspaceToken = issueWorkspaceToken(verifiedFromHeader);
    req.workspaceFromCookie = false;
    if (
      req.path.startsWith('/api/') &&
      (!verifiedFromCookie || verifiedFromCookie !== verifiedFromHeader)
    ) {
      setWorkspaceCookie(req, res, req.workspaceToken);
    }
  } else if (verifiedFromCookie) {
    req.workspaceId = verifiedFromCookie;
    req.workspaceToken = issueWorkspaceToken(verifiedFromCookie);
    req.workspaceFromCookie = true;
  } else if (req.path.startsWith('/api/')) {
    const newId = createNewWorkspaceId();
    const newToken = issueWorkspaceToken(newId);
    req.workspaceId = newId;
    req.workspaceToken = newToken;
    req.workspaceFromCookie = false;
    setWorkspaceCookie(req, res, newToken);
  }

  next();
}

function getRequestLanguage(req: OptionalAuthRequest): AppLanguage {
  const headerLang =
    typeof req.headers['x-app-language'] === 'string'
      ? req.headers['x-app-language'].trim().toLowerCase()
      : '';
  if (headerLang === 'en' || headerLang === 'fa') {
    return headerLang;
  }
  const ownerId = req.authUser?.chatId || req.workspaceId;
  if (ownerId) {
    return getPreferences(ownerId).language;
  }
  return getPreferences().language;
}

function apiMsg(req: OptionalAuthRequest, fa: string, en: string): string {
  return getRequestLanguage(req) === 'en' ? en : fa;
}

function rejectIfInvalidOrBlocked(
  req: OptionalAuthRequest,
  res: Response,
): boolean {
  if (req.invalidAuth) {
    if (req.authSource === 'cookie') {
      clearSessionCookie(req, res);
    }
    res.status(401).json({
      error: apiMsg(
        req,
        'نشست شما منقضی یا نامعتبر شده است. لطفاً دوباره وارد شوید.',
        'Your session has expired or is invalid. Please sign in again.',
      ),
    });
    return true;
  }
  if (req.blockedBearerRole) {
    if (req.authSource === 'cookie') {
      clearSessionCookie(req, res);
    }
    res.status(403).json({
      error:
        req.blockedBearerRole === 'banned'
          ? apiMsg(
              req,
              'دسترسی شما در ربات تلگرام مسدود (منع) شده است.',
              'Your access in the Telegram bot has been blocked.',
            )
          : apiMsg(
              req,
              'حساب تلگرام شما هنوز توسط مدیر ربات تایید نشده است.',
              'Your Telegram account has not been approved by the bot admin yet.',
            ),
    });
    return true;
  }
  if (
    req.authSource !== 'bearer' &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.method !== 'OPTIONS'
  ) {
    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
        : '';
    const directHost = (req.headers.host || '').trim().toLowerCase();
    const allowedHosts = new Set<string>(
      [forwardedHost, directHost].filter(Boolean),
    );
    const hasMatches = (candidateHost: string): boolean => {
      const low = candidateHost.toLowerCase();
      if (allowedHosts.has(low)) return true;
      const stripPort = low.replace(/:\d+$/, '');
      for (const h of allowedHosts) {
        if (h.replace(/:\d+$/, '') === stripPort) return true;
      }
      return false;
    };

    if (originHeader && allowedHosts.size > 0) {
      try {
        const parsedOrigin = new URL(originHeader);
        if (!hasMatches(parsedOrigin.host)) {
          res.status(403).json({
            error: apiMsg(
              req,
              'درخواست نامعتبر (عدم تطابق مبدا).',
              'Invalid request origin.',
            ),
          });
          return true;
        }
      } catch {
        res
          .status(403)
          .json({ error: apiMsg(req, 'درخواست نامعتبر.', 'Invalid request.') });
        return true;
      }
    } else if (refererHeader && allowedHosts.size > 0) {
      try {
        const parsedReferer = new URL(refererHeader);
        if (!hasMatches(parsedReferer.host)) {
          res.status(403).json({
            error: apiMsg(
              req,
              'درخواست نامعتبر (عدم تطابق مبدا).',
              'Invalid request origin.',
            ),
          });
          return true;
        }
      } catch {
        res
          .status(403)
          .json({ error: apiMsg(req, 'درخواست نامعتبر.', 'Invalid request.') });
        return true;
      }
    } else {
      const xRequestedWith = String(req.headers['x-requested-with'] ?? '')
        .trim()
        .toLowerCase();
      const hasCustomWsHeader =
        typeof req.headers['x-workspace-token'] === 'string' &&
        req.headers['x-workspace-token'].trim().length > 0;
      if (xRequestedWith !== 'xmlhttprequest' && !hasCustomWsHeader) {
        res.status(403).json({
          error: apiMsg(
            req,
            'درخواست نامعتبر (هدر امنیتی ارسال نشده است).',
            'Invalid request (missing security header).',
          ),
        });
        return true;
      }
    }
  }
  return false;
}

function isBootstrapMode(): boolean {
  return !hasConfiguredBotToken();
}

function isOwnerAuth(req: OptionalAuthRequest): boolean {
  if (!req.authUser) return isBootstrapMode();
  return (
    resolveTelegramUserRole(req.authUser.chatId, req.authUser.username) ===
    'owner'
  );
}

function requireAuthUser(req: OptionalAuthRequest, res: Response): boolean {
  if (rejectIfInvalidOrBlocked(req, res)) return false;
  return true;
}

function requireOwnerUser(req: OptionalAuthRequest, res: Response): boolean {
  if (rejectIfInvalidOrBlocked(req, res)) return false;
  if (!isOwnerAuth(req)) {
    res.status(403).json({
      error: apiMsg(
        req,
        'فقط مالک اصلی ربات اجازه دسترسی به این بخش را دارد. لطفاً ابتدا با حساب مالک در تلگرام وارد شوید.',
        'Only the primary bot owner can access this section. Please sign in with the owner Telegram account first.',
      ),
    });
    return false;
  }
  return true;
}

function recordAudit(
  req: OptionalAuthRequest,
  action: AuditAction,
  target?: string,
  detail?: string,
  source: 'web' | 'bot' | 'system' = 'web',
): void {
  const actorChatId = req.authUser?.chatId || req.workspaceId || 'local';
  const actorName = req.authUser
    ? [req.authUser.firstName, req.authUser.lastName]
        .filter(Boolean)
        .join(' ')
        .trim()
    : req.workspaceId
      ? `Web (${req.workspaceId.slice(3, 9)})`
      : 'Owner';
  const actorRole: TelegramRole = req.authUser
    ? resolveTelegramUserRole(req.authUser.chatId, req.authUser.username)
    : 'member';
  addAuditEvent({
    actorChatId,
    actorName: actorName || undefined,
    actorUsername: req.authUser?.username,
    actorRole,
    action,
    target,
    detail,
    source,
  });
}

function resolveOwnerChatId(req: OptionalAuthRequest): string {
  if (req.authUser) return req.authUser.chatId;
  return req.workspaceId || createNewWorkspaceId();
}

function shouldIncludeUnowned(
  req: OptionalAuthRequest,
  ownerChatId?: string,
): boolean {
  if (!req.authUser || !ownerChatId || ownerChatId.startsWith('ws_')) {
    return false;
  }
  const primaryOwnerId = getActiveChatId();
  return Boolean(primaryOwnerId && ownerChatId === primaryOwnerId && isOwnerAuth(req));
}

function canMutateAlarm(
  req: OptionalAuthRequest,
  ownerChatId: string | undefined,
  existingOwnerChatId: string | undefined,
): boolean {
  if (!ownerChatId) return false;
  if (!existingOwnerChatId) {
    return Boolean(req.authUser && isOwnerAuth(req));
  }
  return existingOwnerChatId === ownerChatId;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });
  app.use(express.json({ limit: '25mb' }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    const accept = String(req.headers['accept-encoding'] ?? '');
    if (
      !accept.includes('gzip') ||
      req.method === 'HEAD' ||
      req.path === '/api/lcw/stream'
    ) {
      next();
      return;
    }

    const origSend = res.send.bind(res);
    res.send = ((body?: unknown): Response => {
      if (
        res.headersSent ||
        res.getHeader('Content-Encoding') ||
        res.statusCode < 200 ||
        res.statusCode >= 300 ||
        res.statusCode === 204 ||
        res.statusCode === 304
      ) {
        return origSend(body);
      }

      const rawType = String(res.getHeader('Content-Type') ?? '').toLowerCase();
      const isTextOrJson =
        !rawType ||
        rawType.includes('json') ||
        rawType.startsWith('text/') ||
        rawType.includes('javascript') ||
        rawType.includes('svg+xml');
      if (!isTextOrJson) {
        return origSend(body);
      }

      const buf = Buffer.isBuffer(body)
        ? body
        : typeof body === 'string'
          ? Buffer.from(body, 'utf8')
          : null;
      if (!buf || buf.length < 1024) {
        return origSend(body);
      }

      try {
        zlib.gzip(
          buf,
          { level: zlib.constants.Z_BEST_SPEED },
          (err, compressed) => {
            if (res.headersSent) return;
            if (err || !compressed) {
              origSend(buf);
              return;
            }
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', String(compressed.length));
            origSend(compressed);
          },
        );
        return res;
      } catch {
        return origSend(body);
      }
    }) as Response['send'];

    next();
  });
  app.use(attachOriginMiddleware);
  app.use(attachOptionalAuth);

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // --- Per-User App Preferences (Isolated Per User / Workspace) ---
  app.get('/api/preferences', (req: OptionalAuthRequest, res) => {
    const ownerId = resolveOwnerChatId(req);
    res.json({
      ...getPreferences(ownerId),
      persisted: hasPersistedPreferences(ownerId),
    });
  });

  app.patch('/api/preferences', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const rawLang = req.body?.language;
    const rawTheme = req.body?.theme;

    const patch: { language?: AppLanguage; theme?: AppTheme } = {};
    if (rawLang !== undefined) {
      if (rawLang !== 'fa' && rawLang !== 'en') {
        res.status(400).json({
          error: apiMsg(
            req,
            'زبان انتخاب‌شده معتبر نیست.',
            'Invalid language preference.',
          ),
        });
        return;
      }
      patch.language = rawLang;
    }
    if (rawTheme !== undefined) {
      if (rawTheme !== 'dark' && rawTheme !== 'light') {
        res.status(400).json({
          error: apiMsg(
            req,
            'تم انتخاب‌شده معتبر نیست.',
            'Invalid theme preference.',
          ),
        });
        return;
      }
      patch.theme = rawTheme;
    }

    const ownerId = resolveOwnerChatId(req);
    const updated = updatePreferences(patch, ownerId);
    res.json(updated);
  });

  // --- Telegram Auth & Per-User Isolated Workspace Session ---
  app.get('/api/auth/session', (req: OptionalAuthRequest, res) => {
    if ((req.invalidAuth || req.blockedBearerRole) && req.authSource === 'cookie') {
      clearSessionCookie(req, res);
    }
    const refreshedToken = req.authUser
      ? issueSessionToken(req.authUser)
      : null;
    const role = req.authUser
      ? resolveTelegramUserRole(req.authUser.chatId, req.authUser.username)
      : isBootstrapMode()
        ? 'owner'
        : 'member';
    res.json({
      authenticated: Boolean(req.authUser),
      user: req.authUser ?? null,
      role,
      sessionToken: refreshedToken,
      workspaceId: req.workspaceId ?? null,
      workspaceToken: req.workspaceToken ?? null,
      tokenRequired: false,
      blockedReason: req.blockedBearerRole ?? null,
    });
  });

  app.post('/api/auth/logout', (req: OptionalAuthRequest, res) => {
    if (req.authUser) {
      recordAudit(req, 'logout', undefined, 'Signed out from web');
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/telegram/exchange', (req: OptionalAuthRequest, res) => {
    const rawToken =
      typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken) {
      res.status(400).json({
        error: apiMsg(req, 'توکن ورود نامعتبر است.', 'Invalid login token.'),
      });
      return;
    }

    const result = consumeOneTimeLoginToken(rawToken);
    if (!result) {
      res.status(401).json({
        error: apiMsg(
          req,
          'لینک ورود منقضی شده یا قبلاً استفاده شده است. دوباره در ربات /start بزنید.',
          'This login link has expired or was already used. Send /start in the bot to get a new one.',
        ),
      });
      return;
    }

    if (
      !isTelegramUserAuthorized(result.user.chatId, result.user.username)
    ) {
      const banned = isTelegramUserBanned(
        result.user.chatId,
        result.user.username,
      );
      res.status(403).json({
        error: banned
          ? apiMsg(
              req,
              'دسترسی شما در ربات تلگرام منع (مسدود) شده است.',
              'Your access in the Telegram bot has been blocked.',
            )
          : apiMsg(
              req,
              'حساب شما هنوز توسط ادمین ربات تایید نشده است.',
              'Your account has not been approved by the bot admin yet.',
            ),
      });
      return;
    }

    const role = resolveTelegramUserRole(
      result.user.chatId,
      result.user.username,
    );
    if (role === 'owner') {
      claimUnownedDataForOwner(result.user.chatId);
    }

    addAuditEvent({
      actorChatId: result.user.chatId,
      actorName: [result.user.firstName, result.user.lastName]
        .filter(Boolean)
        .join(' '),
      actorUsername: result.user.username,
      actorRole: role,
      action: 'login_web',
      detail: 'Signed in via one-time Telegram link',
      source: 'web',
    });

    setSessionCookie(req, res, result.sessionToken);
    res.json({
      ok: true,
      sessionToken: result.sessionToken,
      user: result.user,
      role,
    });
  });

  app.post('/api/auth/telegram/webapp', (req: OptionalAuthRequest, res) => {
    const initData =
      typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
    const token = getActiveToken();
    if (!token) {
      res.status(400).json({
        error: apiMsg(
          req,
          'ربات تلگرام هنوز تنظیم نشده است.',
          'Telegram bot is not configured yet.',
        ),
      });
      return;
    }

    const verified = verifyTelegramWebAppInitData(
      initData,
      token,
      getRequestLanguage(req),
    );
    if (!verified.ok || !verified.user) {
      res.status(401).json({
        error:
          verified.error ??
          apiMsg(
            req,
            'احراز هویت مینی‌اپ ناموفق بود.',
            'Telegram Mini App authentication failed.',
          ),
      });
      return;
    }

    syncTelegramUserInteraction({
      chatId: verified.user.chatId,
      username: verified.user.username,
      firstName: verified.user.firstName,
      lastName: verified.user.lastName,
      defaultRoleIfNew:
        getAdminConfig().botSettings.allowNewUsersAutoApprove !== false
          ? 'member'
          : 'pending',
    });

    if (
      !isTelegramUserAuthorized(verified.user.chatId, verified.user.username)
    ) {
      const banned = isTelegramUserBanned(
        verified.user.chatId,
        verified.user.username,
      );
      res.status(403).json({
        error: banned
          ? apiMsg(
              req,
              'دسترسی شما در این ربات منع (مسدود) شده است.',
              'Your access in this bot has been blocked.',
            )
          : apiMsg(
              req,
              'حساب شما هنوز توسط مدیر ربات تایید نشده است. ابتدا در ربات /start بزنید.',
              'Your account has not been approved by the bot admin yet. Send /start in the bot first.',
            ),
      });
      return;
    }

    const role = resolveTelegramUserRole(
      verified.user.chatId,
      verified.user.username,
    );
    if (role === 'owner') {
      claimUnownedDataForOwner(verified.user.chatId);
    }

    addAuditEvent({
      actorChatId: verified.user.chatId,
      actorName: [verified.user.firstName, verified.user.lastName]
        .filter(Boolean)
        .join(' '),
      actorUsername: verified.user.username,
      actorRole: role,
      action: 'login_webapp',
      detail: 'Opened Telegram Mini App workspace',
      source: 'web',
    });

    const sessionToken = issueSessionToken(verified.user);
    setSessionCookie(req, res, sessionToken);
    res.json({
      ok: true,
      sessionToken,
      user: verified.user,
      role,
    });
  });

  app.post('/api/auth/telegram/challenge', (req: OptionalAuthRequest, res) => {
    if (!hasConfiguredBotToken()) {
      res.status(400).json({
        error: apiMsg(
          req,
          'ابتدا توکن ربات تلگرام را در بخش تنظیمات تلگرام وارد کنید.',
          'Please configure the Telegram bot token in Telegram Settings first.',
        ),
      });
      return;
    }
    const challenge = createLoginChallenge();
    const status = getTelegramStatus();
    const cleanUsername = status.botUsername.replace(/^@/, '');
    const botStartUrl = cleanUsername
      ? `https://t.me/${cleanUsername}?start=login_${challenge.id}`
      : '';

    res.json({
      challengeId: challenge.id,
      expiresAt: challenge.expiresAt,
      botUsername: status.botUsername,
      botStartUrl,
    });
  });

  app.post('/api/auth/telegram/id-login', async (req: OptionalAuthRequest, res) => {
    const rawIdentifier =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier
        : typeof req.body?.chatId === 'string'
          ? req.body.chatId
          : '';
    const result = await initiateTelegramIdLogin(
      rawIdentifier,
      getRequestLanguage(req),
    );
    if (!result.ok) {
      res.status(result.blocked ? 403 : 400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/auth/telegram/verify-code', async (req: OptionalAuthRequest, res) => {
    const challengeId =
      typeof req.body?.challengeId === 'string'
        ? req.body.challengeId.trim()
        : '';
    const code =
      typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!challengeId || !code) {
      res.status(400).json({
        ok: false,
        error: apiMsg(
          req,
          'لطفاً کد ۶ رقمی ارسال‌شده به تلگرام را وارد کنید.',
          'Please enter the 6-digit code sent to Telegram.',
        ),
      });
      return;
    }

    const result = await completeChallengeOtpVerification(
      challengeId,
      code,
      getRequestLanguage(req),
    );
    if (!result.ok || !result.user || !result.sessionToken || !result.role) {
      res.status(401).json({
        ok: false,
        error:
          result.error ??
          apiMsg(req, 'کد تایید نامعتبر است.', 'Invalid verification code.'),
      });
      return;
    }

    addAuditEvent({
      actorChatId: result.user.chatId,
      actorName: [result.user.firstName, result.user.lastName]
        .filter(Boolean)
        .join(' '),
      actorUsername: result.user.username,
      actorRole: result.role,
      action: 'login_web',
      detail:
        result.mode === 'claim_owner'
          ? 'Claimed primary owner & signed in via Telegram code'
          : 'Signed in via Telegram ID & 6-digit code',
      source: 'web',
    });

    setSessionCookie(req, res, result.sessionToken);
    res.json({
      ok: true,
      user: result.user,
      role: result.role,
      sessionToken: result.sessionToken,
    });
  });

  app.get('/api/auth/telegram/challenge/:id', (req: OptionalAuthRequest, res) => {
    const check = checkLoginChallenge(req.params.id);
    if (!check.found) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    if (check.status === 'approved' && check.user && check.sessionToken) {
      if (!isTelegramUserAuthorized(check.user.chatId, check.user.username)) {
        const banned = isTelegramUserBanned(
          check.user.chatId,
          check.user.username,
        );
        res.status(403).json({
          status: 'blocked',
          error: banned
            ? apiMsg(
                req,
                'دسترسی شما در ربات تلگرام منع (مسدود) شده است.',
                'Your access in the Telegram bot has been blocked.',
              )
            : apiMsg(
                req,
                'حساب شما هنوز توسط ادمین ربات تایید نشده است.',
                'Your account has not been approved by the bot admin yet.',
              ),
        });
        return;
      }
      const role = resolveTelegramUserRole(
        check.user.chatId,
        check.user.username,
      );
      if (role === 'owner') {
        claimUnownedDataForOwner(check.user.chatId);
      }
      addAuditEvent({
        actorChatId: check.user.chatId,
        actorName: [check.user.firstName, check.user.lastName]
          .filter(Boolean)
          .join(' '),
        actorUsername: check.user.username,
        actorRole: role,
        action: 'login_web',
        detail:
          check.mode === 'claim_owner'
            ? 'Claimed primary owner via Telegram bot'
            : 'Approved browser login via Telegram bot',
        source: 'web',
      });
      setSessionCookie(req, res, check.sessionToken);
      res.json({
        status: 'approved',
        user: check.user,
        role,
        sessionToken: check.sessionToken,
      });
      return;
    }
    res.json({ status: 'pending' });
  });

  // --- Live Market Data (Isolated Per Authenticated User) ---
  app.get('/api/market/tickers', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const userChatId = resolveOwnerChatId(req);
      const includeUnowned = shouldIncludeUnowned(req, userChatId);
      const watchlist = getWatchlist(userChatId);
      const allAssets = getAllWatchlistAssets(userChatId);
      const { watchlists, activeWatchlistId } = getWatchlistsState(userChatId);
      const alarms = getAlarms(userChatId, includeUnowned);
      const assetMap = new Map(allAssets.map((w) => [w.symbol, w]));
      for (const alarm of alarms) {
        if (!assetMap.has(alarm.symbol)) {
          assetMap.set(alarm.symbol, {
            symbol: alarm.symbol,
            baseAsset: alarm.baseAsset,
            nameFa: alarm.baseAsset,
            nameEn: alarm.baseAsset,
          });
        }
      }

      if (typeof req.query.symbols === 'string' && req.query.symbols.trim()) {
        const extraSymbols = req.query.symbols
          .split(',')
          .map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
          .filter((s) => s.length >= 5 && s.length <= 24 && s.endsWith('USDT'))
          .slice(0, 10);
        for (const sym of extraSymbols) {
          if (!assetMap.has(sym)) {
            const baseAsset = sym.slice(0, -4);
            if (baseAsset) {
              assetMap.set(sym, {
                symbol: sym,
                baseAsset,
                nameFa: baseAsset,
                nameEn: baseAsset,
              });
            }
          }
        }
      }

      const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
      const tickers = await getLiveTickers(Array.from(assetMap.values()), fresh);
      void (async () => {
        try {
          await evaluateAlarmsWithTickers(tickers, {
            awaitCandleClose: false,
          });
          if (tickers.length > 0) {
            await evaluatePortfolioStopLossesWithTickers(tickers);
            await evaluatePortfolioTargetsWithTickers(tickers);
          }
        } catch (evalErr) {
          console.error('Background ticker evaluation error:', evalErr);
        }
      })();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tickers,
        watchlist,
        watchlists,
        activeWatchlistId,
        triggeredCount: 0,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در دریافت قیمت‌های لحظه‌ای بازار.',
                'Failed to fetch live market prices.',
              ),
      });
    }
  });

  app.get('/api/market/klines', async (req: OptionalAuthRequest, res) => {
    const rawSymbol =
      typeof req.query.symbol === 'string' ? req.query.symbol : 'SUIUSDT';
    const symbol = rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const rawInterval =
      typeof req.query.interval === 'string' ? req.query.interval : '1h';
    const interval: ChartInterval = VALID_INTERVALS.has(
      rawInterval as ChartInterval,
    )
      ? (rawInterval as ChartInterval)
      : '1h';

    if (!symbol || !symbol.endsWith('USDT')) {
      res.status(400).json({
        error: apiMsg(req, 'نماد ارز معتبر نیست.', 'Invalid coin symbol.'),
      });
      return;
    }

    try {
      const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
      const parsedLimit = Number(req.query.limit);
      const limit =
        Number.isFinite(parsedLimit) && parsedLimit >= 50
          ? Math.min(1000, Math.round(parsedLimit))
          : 1000;
      const parsedBefore = Number(req.query.before);
      const beforeSec =
        Number.isFinite(parsedBefore) && parsedBefore > 0
          ? Math.floor(parsedBefore)
          : undefined;

      const data = await getKlines(
        symbol,
        interval,
        limit,
        beforeSec ? false : fresh,
        beforeSec,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        symbol,
        interval,
        ...data,
        hasMore: data.bars.length >= 20,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در دریافت داده‌های نمودار.',
                'Failed to load chart data.',
              ),
      });
    }
  });

  app.get('/api/market/search', async (req: OptionalAuthRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const parsedLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit >= 1
        ? Math.min(100, Math.round(parsedLimit))
        : 40;
    try {
      const userChatId = resolveOwnerChatId(req);
      const known = userChatId ? getAllWatchlistAssets(userChatId) : [];
      const knownSet = new Set(known.map((a) => a.symbol));
      const results = (await searchUsdtSymbols(q, known, limit)).map(
        (item) => ({
          ...item,
          inWatchlist: knownSet.has(item.symbol),
        }),
      );
      res.json({ results });
    } catch {
      res.json({ results: [] });
    }
  });

  app.get('/api/market/coin-icon/:symbol', async (req, res) => {
    const clean = req.params.symbol
      .toUpperCase()
      .replace(/USDT$/, '')
      .replace(/[^A-Z0-9]/g, '');

    if (!clean) {
      res.status(400).end();
      return;
    }

    const asset = await getCoinIconAsset(clean);
    if (asset) {
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(asset.buffer);
      return;
    }

    const palette = [
      ['#38BDF8', '#0284C7'],
      ['#F59E0B', '#D97706'],
      ['#818CF8', '#4F46E5'],
      ['#34D399', '#059669'],
      ['#FB7185', '#E11D48'],
      ['#A78BFA', '#7C3AED'],
    ];
    let hash = 0;
    for (let i = 0; i < clean.length; i += 1) {
      hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
    }
    const [c1, c2] = palette[hash % palette.length];
    const label = clean.slice(0, 3);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><radialGradient id="g" cx="35%" cy="28%" r="75%"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.45"/><stop offset="45%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></radialGradient></defs><circle cx="32" cy="32" r="30" fill="url(#g)"/><text x="32" y="38" text-anchor="middle" fill="#FFFFFF" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="800">${label}</text></svg>`;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svg);
  });

  // --- Watchlists & Flags ---
  const VALID_FLAGS = new Set<WatchlistFlagColor>([
    'red',
    'green',
    'blue',
    'orange',
    'purple',
    'cyan',
  ]);

  app.get('/api/watchlists', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    res.json(getWatchlistsState(resolveOwnerChatId(req)));
  });

  app.post('/api/watchlists', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const copyFromId =
      typeof req.body?.copyFromId === 'string' ? req.body.copyFromId : undefined;
    if (!rawName) {
      res.status(400).json({
        error: apiMsg(
          req,
          'نام واچ‌لیست را وارد کنید.',
          'Please enter a watchlist name.',
        ),
      });
      return;
    }
    const userChatId = resolveOwnerChatId(req);
    const result = createWatchlistCollection(rawName, copyFromId, userChatId);
    recordAudit(req, 'watchlist_changed', rawName, 'Created watchlist');
    res.status(201).json({
      ...result,
      watchlist: result.created.assets,
    });
  });

  app.patch('/api/watchlists/active', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const id = typeof req.body?.watchlistId === 'string' ? req.body.watchlistId : '';
    const userChatId = resolveOwnerChatId(req);
    const result = setActiveWatchlist(id, userChatId);
    if (!result) {
      res.status(404).json({
        error: apiMsg(req, 'واچ‌لیست پیدا نشد.', 'Watchlist not found.'),
      });
      return;
    }
    res.json(result);
  });

  app.patch('/api/watchlists/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!rawName) {
      res.status(400).json({
        error: apiMsg(
          req,
          'نام جدید واچ‌لیست معتبر نیست.',
          'Invalid watchlist name.',
        ),
      });
      return;
    }
    const userChatId = resolveOwnerChatId(req);
    const result = renameWatchlistCollection(req.params.id, rawName, userChatId);
    if (!result) {
      res.status(404).json({
        error: apiMsg(req, 'واچ‌لیست پیدا نشد.', 'Watchlist not found.'),
      });
      return;
    }
    recordAudit(req, 'watchlist_changed', rawName, 'Renamed watchlist');
    res.json(result);
  });

  app.delete('/api/watchlists/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const userChatId = resolveOwnerChatId(req);
    const result = deleteWatchlistCollection(req.params.id, userChatId);
    if (!result) {
      res.status(400).json({
        error: apiMsg(
          req,
          'حداقل یک واچ‌لیست باید باقی بماند.',
          'At least one watchlist must remain.',
        ),
      });
      return;
    }
    recordAudit(req, 'watchlist_changed', req.params.id, 'Deleted watchlist');
    res.json(result);
  });

  app.patch('/api/watchlists/:id/flag', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const rawSym = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
    const symbol = rawSym.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const rawColor = req.body?.color;
    const color: WatchlistFlagColor | null =
      rawColor === null || rawColor === ''
        ? null
        : typeof rawColor === 'string' &&
            VALID_FLAGS.has(rawColor as WatchlistFlagColor)
          ? (rawColor as WatchlistFlagColor)
          : null;

    if (!symbol) {
      res.status(400).json({
        error: apiMsg(req, 'نماد معتبر نیست.', 'Invalid symbol.'),
      });
      return;
    }
    if (rawColor !== null && rawColor !== '' && color === null) {
      res.status(400).json({
        error: apiMsg(req, 'رنگ انتخابی معتبر نیست.', 'Invalid flag color.'),
      });
      return;
    }

    const userChatId = resolveOwnerChatId(req);
    const result = setWatchlistSymbolFlag(
      req.params.id,
      symbol,
      color,
      userChatId,
    );
    if (!result) {
      res.status(404).json({
        error: apiMsg(req, 'واچ‌لیست پیدا نشد.', 'Watchlist not found.'),
      });
      return;
    }
    res.json(result);
  });

  app.post('/api/watchlist', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
    const watchlistId =
      typeof req.body?.watchlistId === 'string' ? req.body.watchlistId : undefined;
    if (!rawSymbol.trim()) {
      res.status(400).json({
        error: apiMsg(
          req,
          'نماد ارز را وارد کنید (مثلاً SUI یا BTC).',
          'Enter a coin symbol (e.g., SUI or BTC).',
        ),
      });
      return;
    }

    try {
      const verified = await verifyUsdtSymbol(rawSymbol);
      if (!verified) {
        const cleanSym = rawSymbol.toUpperCase();
        res.status(404).json({
          error: apiMsg(
            req,
            `جفت‌ارز ${cleanSym}/USDT در صرافی‌های پشتیبانی‌شده پیدا نشد.`,
            `Pair ${cleanSym}/USDT was not found on supported exchanges.`,
          ),
        });
        return;
      }
      const userChatId = resolveOwnerChatId(req);
      const watchlist = addToWatchlist(verified, watchlistId, userChatId);
      const wlState = getWatchlistsState(userChatId);
      void getCoinIconAsset(verified.baseAsset);
      recordAudit(req, 'watchlist_changed', verified.symbol, 'Added symbol');
      res.status(201).json({ asset: verified, watchlist, ...wlState });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در بررسی نماد ارز.',
                'Failed to verify coin symbol.',
              ),
      });
    }
  });

  app.delete('/api/watchlist/:symbol', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const symbol = req.params.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const watchlistId =
      typeof req.query.watchlistId === 'string'
        ? req.query.watchlistId
        : undefined;
    const userChatId = resolveOwnerChatId(req);
    const watchlist = removeFromWatchlist(symbol, watchlistId, userChatId);
    const wlState = getWatchlistsState(userChatId);
    recordAudit(req, 'watchlist_changed', symbol, 'Removed symbol');
    res.json({ watchlist, ...wlState });
  });

  // --- Watchlist Coin Technical Analyses ---
  const VALID_ANALYSIS_BIAS = new Set<CoinAnalysisBias>([
    'bullish',
    'bearish',
    'neutral',
    'watching',
  ]);
  const VALID_ANALYSIS_STAGE = new Set<CoinAnalysisStage>([
    'research',
    'watching',
    'ready',
    'entered',
  ]);

  function parseOptionalPositivePrice(raw: unknown): number | null | 'invalid' {
    if (raw === null || raw === undefined || raw === '') return null;
    const normalized =
      typeof raw === 'string'
        ? raw
            .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
            .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
            .replace(/[٬,،\s$]/g, '')
            .replace(/[٫/]/g, '.')
        : raw;
    if (normalized === '') return null;
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) return 'invalid';
    return num;
  }

  app.get('/api/watchlist/analyses', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const userChatId = resolveOwnerChatId(req);
    res.json({ analyses: getCoinAnalyses(userChatId) });
  });

  app.put('/api/watchlist/analyses/:symbol', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const symbol = req.params.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!symbol || !symbol.endsWith('USDT') || symbol.length > 24) {
      res.status(400).json({
        error: apiMsg(req, 'نماد ارز معتبر نیست.', 'Invalid coin symbol.'),
      });
      return;
    }

    const rawBias = typeof req.body?.bias === 'string' ? req.body.bias : 'watching';
    const rawStage =
      typeof req.body?.stage === 'string' ? req.body.stage : 'watching';
    const rawTf =
      typeof req.body?.timeframe === 'string' ? req.body.timeframe : '4h';

    if (!VALID_ANALYSIS_BIAS.has(rawBias as CoinAnalysisBias)) {
      res.status(400).json({
        error: apiMsg(req, 'دیدگاه بازار معتبر نیست.', 'Invalid market bias.'),
      });
      return;
    }
    if (!VALID_ANALYSIS_STAGE.has(rawStage as CoinAnalysisStage)) {
      res.status(400).json({
        error: apiMsg(req, 'مرحله ستاپ معتبر نیست.', 'Invalid setup stage.'),
      });
      return;
    }
    if (!VALID_INTERVALS.has(rawTf as ChartInterval)) {
      res.status(400).json({
        error: apiMsg(req, 'تایم‌فریم انتخابی معتبر نیست.', 'Invalid timeframe.'),
      });
      return;
    }

    const entryPrice = parseOptionalPositivePrice(req.body?.entryPrice);
    const stopLoss = parseOptionalPositivePrice(req.body?.stopLoss);
    const takeProfit = parseOptionalPositivePrice(req.body?.takeProfit);
    const support = parseOptionalPositivePrice(req.body?.support);
    const resistance = parseOptionalPositivePrice(req.body?.resistance);

    if (
      entryPrice === 'invalid' ||
      stopLoss === 'invalid' ||
      takeProfit === 'invalid' ||
      support === 'invalid' ||
      resistance === 'invalid'
    ) {
      res.status(400).json({
        error: apiMsg(
          req,
          'مقادیر سطوح قیمت باید عدد مثبت معتبر باشند.',
          'Price levels must be valid positive numbers.',
        ),
      });
      return;
    }

    const thesis =
      typeof req.body?.thesis === 'string'
        ? req.body.thesis.trim().slice(0, 2500)
        : '';

    const userChatId = resolveOwnerChatId(req);
    const result = upsertCoinAnalysis(
      symbol,
      {
        bias: rawBias as CoinAnalysisBias,
        stage: rawStage as CoinAnalysisStage,
        timeframe: rawTf as ChartInterval,
        entryPrice,
        stopLoss,
        takeProfit,
        support,
        resistance,
        thesis,
      },
      userChatId,
    );
    recordAudit(req, 'watchlist_changed', symbol, `Updated analysis (${rawBias})`);
    res.json(result);
  });

  app.delete(
    '/api/watchlist/analyses/:symbol',
    (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      const symbol = req.params.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!symbol || !symbol.endsWith('USDT')) {
        res.status(400).json({
          error: apiMsg(req, 'نماد ارز معتبر نیست.', 'Invalid coin symbol.'),
        });
        return;
      }
      const userChatId = resolveOwnerChatId(req);
      const result = deleteCoinAnalysis(symbol, userChatId);
      recordAudit(req, 'watchlist_changed', symbol, 'Cleared analysis');
      res.json(result);
    },
  );

  // --- Watchlist Chart Drawings (Per-Coin Interactive Lines) ---
  app.get('/api/watchlist/drawings', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const userChatId = resolveOwnerChatId(req);
    res.json({ drawings: getWatchlistDrawings(userChatId) });
  });

  app.put(
    '/api/watchlist/drawings/:symbol',
    (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      const symbol = req.params.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!symbol || !symbol.endsWith('USDT')) {
        res.status(400).json({
          error: apiMsg(req, 'نماد ارز معتبر نیست.', 'Invalid coin symbol.'),
        });
        return;
      }
      const userChatId = resolveOwnerChatId(req);
      const drawings = setWatchlistSymbolDrawings(
        symbol,
        req.body?.drawings,
        userChatId,
      );
      res.json({ symbol, drawings });
    },
  );

  // --- Crypto Portfolios (Baskets, Holdings & Live Valuation) ---
  async function getPortfolioLiveTickers(
    userChatId: string | undefined,
    forceFresh = false,
  ) {
    const state = getPortfoliosState(userChatId);
    const assetMap = new Map<string, WatchlistAsset>();
    for (const pf of state.portfolios) {
      for (const h of pf.holdings) {
        if (!assetMap.has(h.symbol)) {
          assetMap.set(h.symbol, {
            symbol: h.symbol,
            baseAsset: h.baseAsset,
            nameFa: h.nameFa || h.baseAsset,
            nameEn: h.nameEn || h.baseAsset,
          });
        }
      }
    }
    const assets = Array.from(assetMap.values());
    const tickers =
      assets.length > 0 ? await getLiveTickers(assets, forceFresh) : [];
    let currentState = state;
    if (tickers.length > 0) {
      const slTriggered = await evaluatePortfolioStopLossesWithTickers(tickers);
      const tpTriggered = await evaluatePortfolioTargetsWithTickers(tickers);
      if (slTriggered > 0 || tpTriggered > 0) {
        currentState = getPortfoliosState(userChatId);
      }

      // Automatically record today's daily snapshot for each non-empty portfolio
      const tickerPriceMap = new Map(tickers.map((t) => [t.symbol, t.price]));
      const tickerChangeMap = new Map(tickers.map((t) => [t.symbol, t.change24h]));
      const todayIso = new Date().toISOString().slice(0, 10);
      const todayTimestampSec = Math.floor(Date.parse(`${todayIso}T00:00:00Z`) / 1000);
      let recordedAny = false;

      for (const pf of currentState.portfolios) {
        if (!pf.holdings || pf.holdings.length === 0) continue;
        let totalCost = 0;
        let totalValue = 0;
        let prev24hTotal = 0;
        const prelimAssets: Array<{
          symbol: string;
          baseAsset: string;
          costBasis: number;
          valueUsd: number;
          pnlUsd: number;
          pnlPct: number;
        }> = [];

        for (const h of pf.holdings) {
          const isStoppedOut =
            h.status === 'stopped_out' &&
            typeof h.stoppedOutPrice === 'number' &&
            Number.isFinite(h.stoppedOutPrice) &&
            h.stoppedOutPrice > 0;
          const mktPrice = tickerPriceMap.get(h.symbol);
          const livePrice = isStoppedOut
            ? h.stoppedOutPrice!
            : mktPrice && mktPrice > 0
              ? mktPrice
              : h.avgBuyPrice;
          const costBasis = h.quantity * h.avgBuyPrice;
          const valueUsd = h.quantity * livePrice;
          const pnlUsd = valueUsd - costBasis;
          const pnlPct = costBasis > 0 ? (pnlUsd / costBasis) * 100 : 0;
          const chg24 = isStoppedOut ? 0 : (tickerChangeMap.get(h.symbol) ?? 0);
          const prevVal = chg24 > -99 ? valueUsd / (1 + chg24 / 100) : valueUsd;

          totalCost += costBasis;
          totalValue += valueUsd;
          prev24hTotal += prevVal;
          prelimAssets.push({
            symbol: h.symbol,
            baseAsset: h.baseAsset,
            costBasis,
            valueUsd,
            pnlUsd,
            pnlPct,
          });
        }

        const netPnlUsd = totalValue - totalCost;
        const netPnlPct = totalCost > 0 ? (netPnlUsd / totalCost) * 100 : 0;
        const dailyChangeUsd = totalValue - prev24hTotal;
        const dailyChangePct = prev24hTotal > 0 ? (dailyChangeUsd / prev24hTotal) * 100 : 0;

        const snapshotAssets: PortfolioDailyAssetSegment[] = prelimAssets.map((a) => ({
          ...a,
          costSharePct: totalCost > 0 ? (a.costBasis / totalCost) * 100 : 0,
          valueSharePct: totalValue > 0 ? (a.valueUsd / totalValue) * 100 : 0,
        }));

        recordPortfolioSnapshot(
          pf.id,
          {
            date: todayIso,
            timestampSec: todayTimestampSec,
            totalCost,
            totalValue,
            netPnlUsd,
            netPnlPct,
            dailyChangeUsd,
            dailyChangePct,
            isRecordedSnapshot: true,
            assets: snapshotAssets,
          },
          userChatId,
        );
        recordedAny = true;
      }

      if (recordedAny) {
        currentState = getPortfoliosState(userChatId);
      }
    }
    return { ...currentState, tickers };
  }

  app.get('/api/portfolios', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const forceFresh = req.query.fresh === '1';
    try {
      const result = await getPortfolioLiveTickers(
        resolveOwnerChatId(req),
        forceFresh,
      );
      res.json(result);
    } catch {
      res.json({
        ...getPortfoliosState(resolveOwnerChatId(req)),
        tickers: [],
      });
    }
  });

  app.get('/api/portfolios/:id/history', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const userChatId = resolveOwnerChatId(req);
      const state = getPortfoliosState(userChatId);
      const portfolio =
        state.portfolios.find((p) => p.id === req.params.id) ?? state.portfolios[0];
      if (!portfolio || portfolio.holdings.length === 0) {
        res.json({
          history: [],
          assetPeriodChanges: {},
          portfolioPeriodChanges: {
            change1dUsd: 0,
            change1dPct: 0,
            change7dUsd: 0,
            change7dPct: 0,
            change30dUsd: 0,
            change30dPct: 0,
          },
        });
        return;
      }

      const uniqueSymbols = Array.from(
        new Set(portfolio.holdings.map((h) => h.symbol)),
      ).slice(0, 30);

      // Fetch daily candles (last 35 days) + live tickers in parallel
      const holdingAssets: WatchlistAsset[] = uniqueSymbols.map((sym) => {
        const h = portfolio.holdings.find((item) => item.symbol === sym);
        return {
          symbol: sym,
          baseAsset: h?.baseAsset || sym.replace(/USDT$/, ''),
          nameFa: h?.nameFa || sym,
          nameEn: h?.nameEn || sym,
        };
      });

      const [liveTickers, klineEntries] = await Promise.all([
        getLiveTickers(holdingAssets, false),
        Promise.all(
          uniqueSymbols.map(async (sym) => {
            try {
              const k = await getKlines(sym, '1d', 35, false);
              return [sym, k.bars] as const;
            } catch {
              return [sym, [] as CandleBar[]] as const;
            }
          }),
        ),
      ]);

      const livePriceBySym = new Map<string, number>();
      const change24hBySym = new Map<string, number>();
      for (const tk of liveTickers) {
        if (tk.price > 0) livePriceBySym.set(tk.symbol, tk.price);
        change24hBySym.set(tk.symbol, tk.change24h);
      }

      // Build daily close map per symbol keyed by YYYY-MM-DD
      const closeBySymDate = new Map<string, Map<string, number>>();
      const allDatesSet = new Set<string>();
      const todayIso = new Date().toISOString().slice(0, 10);

      for (const [sym, bars] of klineEntries) {
        const dateMap = new Map<string, number>();
        for (const bar of bars) {
          if (!bar || !Number.isFinite(bar.close) || bar.close <= 0) continue;
          const dateStr = new Date(bar.time * 1000).toISOString().slice(0, 10);
          dateMap.set(dateStr, bar.close);
          allDatesSet.add(dateStr);
        }
        closeBySymDate.set(sym, dateMap);
      }

      // Ensure at least a 30-day calendar sequence ending today
      for (let d = 29; d >= 0; d--) {
        const dt = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
        allDatesSet.add(dt);
      }
      const sortedDates = Array.from(allDatesSet).sort().slice(-31);

      // Helper to resolve a symbol's price on a given date with forward/backward fill
      const resolveSymPriceOnDate = (sym: string, dateStr: string, fallbackBuyPrice: number): number => {
        if (dateStr === todayIso) {
          const live = livePriceBySym.get(sym);
          if (live && live > 0) return live;
        }
        const dateMap = closeBySymDate.get(sym);
        if (dateMap) {
          const exact = dateMap.get(dateStr);
          if (exact && exact > 0) return exact;
          // Nearest prior date or earliest available date
          let nearestPrice = 0;
          for (const [dKey, closeVal] of dateMap.entries()) {
            if (dKey <= dateStr && closeVal > 0) {
              nearestPrice = closeVal;
            } else if (nearestPrice === 0 && closeVal > 0) {
              nearestPrice = closeVal;
            }
          }
          if (nearestPrice > 0) return nearestPrice;
        }
        return livePriceBySym.get(sym) ?? fallbackBuyPrice;
      };

      // Map persisted user snapshots by date so true recorded snapshots take priority
      const persistedByDate = new Map<string, PortfolioHistoryPoint>();
      for (const snap of portfolio.snapshots ?? []) {
        if (snap && snap.date) {
          persistedByDate.set(snap.date, snap);
        }
      }

      const history: PortfolioHistoryPoint[] = [];
      for (let i = 0; i < sortedDates.length; i++) {
        const dateStr = sortedDates[i];
        const persisted = persistedByDate.get(dateStr);
        // Use persisted snapshot for past days if cost basis matches current holdings, or always build live for today
        if (persisted && dateStr !== todayIso && persisted.assets.length > 0) {
          const prevPoint = history[history.length - 1];
          const dailyChangeUsd = prevPoint ? persisted.totalValue - prevPoint.totalValue : persisted.dailyChangeUsd;
          const dailyChangePct =
            prevPoint && prevPoint.totalValue > 0
              ? (dailyChangeUsd / prevPoint.totalValue) * 100
              : persisted.dailyChangePct;
          history.push({
            ...persisted,
            dailyChangeUsd,
            dailyChangePct,
            isRecordedSnapshot: true,
          });
          continue;
        }

        let totalCost = 0;
        let totalValue = 0;
        const prelimAssets: Array<{
          symbol: string;
          baseAsset: string;
          costBasis: number;
          valueUsd: number;
          pnlUsd: number;
          pnlPct: number;
        }> = [];

        for (const h of portfolio.holdings) {
          const isStoppedOut =
            h.status === 'stopped_out' &&
            typeof h.stoppedOutPrice === 'number' &&
            Number.isFinite(h.stoppedOutPrice) &&
            h.stoppedOutPrice > 0;
          const stoppedOutDate =
            isStoppedOut && h.stoppedOutAt ? h.stoppedOutAt.slice(0, 10) : null;
          const useFrozenStop =
            isStoppedOut && (!stoppedOutDate || dateStr >= stoppedOutDate);

          const priceOnDay = useFrozenStop
            ? h.stoppedOutPrice!
            : resolveSymPriceOnDate(h.symbol, dateStr, h.avgBuyPrice);

          const costBasis = h.quantity * h.avgBuyPrice;
          const valueUsd = h.quantity * priceOnDay;
          const pnlUsd = valueUsd - costBasis;
          const pnlPct = costBasis > 0 ? (pnlUsd / costBasis) * 100 : 0;

          totalCost += costBasis;
          totalValue += valueUsd;
          prelimAssets.push({
            symbol: h.symbol,
            baseAsset: h.baseAsset,
            costBasis,
            valueUsd,
            pnlUsd,
            pnlPct,
          });
        }

        const netPnlUsd = totalValue - totalCost;
        const netPnlPct = totalCost > 0 ? (netPnlUsd / totalCost) * 100 : 0;
        const prevPoint = history[history.length - 1];
        const dailyChangeUsd = prevPoint ? totalValue - prevPoint.totalValue : 0;
        const dailyChangePct =
          prevPoint && prevPoint.totalValue > 0
            ? (dailyChangeUsd / prevPoint.totalValue) * 100
            : 0;

        const assets: PortfolioDailyAssetSegment[] = prelimAssets.map((a) => ({
          ...a,
          costSharePct: totalCost > 0 ? (a.costBasis / totalCost) * 100 : 0,
          valueSharePct: totalValue > 0 ? (a.valueUsd / totalValue) * 100 : 0,
        }));

        const point: PortfolioHistoryPoint = {
          date: dateStr,
          timestampSec: Math.floor(Date.parse(`${dateStr}T00:00:00Z`) / 1000),
          totalCost,
          totalValue,
          netPnlUsd,
          netPnlPct,
          dailyChangeUsd,
          dailyChangePct,
          isRecordedSnapshot: dateStr === todayIso || persistedByDate.has(dateStr),
          assets,
        };
        history.push(point);

        if (dateStr === todayIso) {
          recordPortfolioSnapshot(portfolio.id, point, userChatId);
        }
      }

      // Compute 1D (Yesterday), 7D (Last 7 Days), and 30D (Last Month) changes per asset
      const assetPeriodChanges: Record<string, PortfolioAssetPeriodChanges> = {};
      const len = sortedDates.length;
      const date1d = sortedDates[Math.max(0, len - 2)] ?? todayIso;
      const date7d = sortedDates[Math.max(0, len - 8)] ?? sortedDates[0] ?? todayIso;
      const date30d = sortedDates[0] ?? todayIso;

      for (const h of portfolio.holdings) {
        const sym = h.symbol;
        const isStoppedOut =
          h.status === 'stopped_out' &&
          typeof h.stoppedOutPrice === 'number' &&
          Number.isFinite(h.stoppedOutPrice) &&
          h.stoppedOutPrice > 0;
        const priceNow = isStoppedOut
          ? h.stoppedOutPrice!
          : resolveSymPriceOnDate(sym, todayIso, h.avgBuyPrice);
        const raw1d = resolveSymPriceOnDate(sym, date1d, h.avgBuyPrice);
        const ticker24 = change24hBySym.get(sym);
        const price1dAgo =
          !isStoppedOut && typeof ticker24 === 'number' && ticker24 > -99
            ? priceNow / (1 + ticker24 / 100)
            : raw1d;
        const price7dAgo = resolveSymPriceOnDate(sym, date7d, h.avgBuyPrice);
        const price30dAgo = resolveSymPriceOnDate(sym, date30d, h.avgBuyPrice);

        const change1dPct =
          isStoppedOut
            ? 0
            : price1dAgo > 0
              ? ((priceNow - price1dAgo) / price1dAgo) * 100
              : 0;
        const change7dPct =
          price7dAgo > 0 ? ((priceNow - price7dAgo) / price7dAgo) * 100 : 0;
        const change30dPct =
          price30dAgo > 0 ? ((priceNow - price30dAgo) / price30dAgo) * 100 : 0;

        assetPeriodChanges[sym] = {
          symbol: sym,
          priceNow,
          price1dAgo,
          price7dAgo,
          price30dAgo,
          change1dPct,
          change7dPct,
          change30dPct,
        };
      }

      const latestPt = history[history.length - 1];
      const pt1d = history[Math.max(0, history.length - 2)] ?? latestPt;
      const pt7d = history[Math.max(0, history.length - 8)] ?? history[0] ?? latestPt;
      const pt30d = history[0] ?? latestPt;

      const nowVal = latestPt?.totalValue ?? 0;
      const val1d = pt1d?.totalValue ?? nowVal;
      const val7d = pt7d?.totalValue ?? nowVal;
      const val30d = pt30d?.totalValue ?? nowVal;

      res.json({
        history,
        assetPeriodChanges,
        portfolioPeriodChanges: {
          change1dUsd: nowVal - val1d,
          change1dPct: val1d > 0 ? ((nowVal - val1d) / val1d) * 100 : 0,
          change7dUsd: nowVal - val7d,
          change7dPct: val7d > 0 ? ((nowVal - val7d) / val7d) * 100 : 0,
          change30dUsd: nowVal - val30d,
          change30dPct: val30d > 0 ? ((nowVal - val30d) / val30d) * 100 : 0,
        },
      });
    } catch (err) {
      console.error('GET /api/portfolios/:id/history error:', err);
      res.status(500).json({
        error: apiMsg(
          req,
          'خطا در دریافت تاریخچه سبد.',
          'Failed to load portfolio history.',
        ),
      });
    }
  });

  app.post(
    '/api/portfolios/quote-prices',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const rawSymbols = Array.isArray(req.body?.symbols)
          ? req.body.symbols
          : [];
        const uniqueSyms = Array.from(
          new Set<string>(
            rawSymbols
              .map((s: unknown) =>
                typeof s === 'string'
                  ? s
                      .trim()
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                  : '',
              )
              .filter((s: string): s is string => Boolean(s))
              .slice(0, 30),
          ),
        );
        if (uniqueSyms.length === 0) {
          res.json({ tickers: [], resolvedAssets: [] });
          return;
        }
        const userChatId = resolveOwnerChatId(req);
        const known = userChatId ? getAllWatchlistAssets(userChatId) : [];
        const knownMap = new Map(known.map((a) => [a.symbol, a]));
        const verifiedResults = await Promise.all(
          uniqueSyms.map(async (rawSym) => {
            const sym = rawSym.endsWith('USDT') ? rawSym : `${rawSym}USDT`;
            const fromKnown = knownMap.get(sym);
            if (fromKnown) return fromKnown;
            return verifyUsdtSymbol(sym);
          }),
        );
        const assets = verifiedResults.filter((a): a is WatchlistAsset =>
          Boolean(a),
        );
        const tickers =
          assets.length > 0 ? await getLiveTickers(assets, true) : [];
        res.json({ tickers, resolvedAssets: assets });
      } catch (err) {
        console.error('POST /api/portfolios/quote-prices error:', err);
        res.status(502).json({
          error: apiMsg(
            req,
            'خطا در دریافت قیمت لحظه‌ای ارزها.',
            'Failed to fetch live coin quotes.',
          ),
        });
      }
    },
  );

  app.post('/api/portfolios', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const rawName =
        typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!rawName) {
        res.status(400).json({
          error: apiMsg(
            req,
            'نام سبد ارز را وارد کنید.',
            'Please enter a portfolio name.',
          ),
        });
        return;
      }

      const userChatId = resolveOwnerChatId(req);
      const known = userChatId ? getAllWatchlistAssets(userChatId) : [];
      const knownMap = new Map(known.map((a) => [a.symbol, a]));
      const rawHoldings = Array.isArray(req.body?.holdings)
        ? req.body.holdings.slice(0, 30)
        : [];

      const preparedHoldings: Array<{
        symbol: string;
        baseAsset: string;
        nameFa: string;
        nameEn: string;
        quantity: number;
        avgBuyPrice: number;
        targetPrice?: number | null;
        stopLossPrice?: number | null;
        note?: string;
      }> = [];

      if (rawHoldings.length > 0) {
        const candidateSyms = rawHoldings
          .map((h: Record<string, unknown>) =>
            typeof h?.symbol === 'string'
              ? h.symbol
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
              : '',
          )
          .filter(Boolean);

        const resolvedList = await Promise.all(
          candidateSyms.map(async (rawSym: string) => {
            const sym = rawSym.endsWith('USDT') ? rawSym : `${rawSym}USDT`;
            return knownMap.get(sym) ?? (await verifyUsdtSymbol(sym));
          }),
        );
        const validAssets = resolvedList.filter((a): a is WatchlistAsset =>
          Boolean(a),
        );
        const liveTickers =
          validAssets.length > 0 ? await getLiveTickers(validAssets, true) : [];
        const tickerPriceMap = new Map(
          liveTickers.map((tk) => [tk.symbol, tk.price]),
        );
        const assetMetaMap = new Map(validAssets.map((a) => [a.symbol, a]));

        for (const rawItem of rawHoldings) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const item = rawItem as Record<string, unknown>;
          const cleanRaw =
            typeof item.symbol === 'string'
              ? item.symbol
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
              : '';
          if (!cleanRaw) continue;
          const sym = cleanRaw.endsWith('USDT') ? cleanRaw : `${cleanRaw}USDT`;
          const meta = assetMetaMap.get(sym);
          if (!meta) continue;
          const livePrice = tickerPriceMap.get(sym) ?? 0;
          const hasExplicitBuy =
            item.avgBuyPrice !== null &&
            item.avgBuyPrice !== undefined &&
            String(item.avgBuyPrice).trim() !== '';
          const avgBuyNum = hasExplicitBuy ? Number(item.avgBuyPrice) : NaN;
          const avgBuyPrice =
            Number.isFinite(avgBuyNum) && avgBuyNum > 0 ? avgBuyNum : livePrice;
          let qty = Number(item.quantity);
          const allocatedUsd = Number(item.allocatedUsd);
          if (
            (!Number.isFinite(qty) || qty <= 0) &&
            Number.isFinite(allocatedUsd) &&
            allocatedUsd > 0 &&
            avgBuyPrice > 0
          ) {
            qty = allocatedUsd / avgBuyPrice;
          }
          if (!Number.isFinite(qty) || qty <= 0) continue;
          const tp =
            item.targetPrice === null ||
            item.targetPrice === undefined ||
            item.targetPrice === ''
              ? NaN
              : Number(item.targetPrice);
          const sl =
            item.stopLossPrice === null ||
            item.stopLossPrice === undefined ||
            item.stopLossPrice === ''
              ? NaN
              : Number(item.stopLossPrice);
          preparedHoldings.push({
            symbol: meta.symbol,
            baseAsset: meta.baseAsset,
            nameFa: meta.nameFa,
            nameEn: meta.nameEn,
            quantity: qty,
            avgBuyPrice,
            targetPrice: Number.isFinite(tp) && tp > 0 ? tp : null,
            stopLossPrice: Number.isFinite(sl) && sl > 0 ? sl : null,
            note: typeof item.note === 'string' ? item.note : '',
          });
        }
      }

      const strategy =
        typeof req.body?.strategy === 'string'
          ? (req.body.strategy as PortfolioStrategy)
          : 'custom';
      const result = createPortfolio(
        {
          name: rawName,
          strategy,
          holdings: preparedHoldings,
        },
        userChatId,
      );
      const withTickers = await getPortfolioLiveTickers(userChatId, false);
      res.status(201).json({
        ...result,
        tickers: withTickers.tickers,
      });
    } catch (err) {
      console.error('POST /api/portfolios error:', err);
      res.status(500).json({
        error: apiMsg(
          req,
          'خطا در ایجاد سبد ارز.',
          'Failed to create portfolio.',
        ),
      });
    }
  });

  app.patch('/api/portfolios/active', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const id =
      typeof req.body?.portfolioId === 'string' ? req.body.portfolioId : '';
    const result = setActivePortfolio(id, resolveOwnerChatId(req));
    if (!result) {
      res.status(404).json({
        error: apiMsg(req, 'سبد ارز پیدا نشد.', 'Portfolio not found.'),
      });
      return;
    }
    res.json(result);
  });

  app.patch('/api/portfolios/:id', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const userChatId = resolveOwnerChatId(req);
      const result = updatePortfolio(
        req.params.id,
        {
          name: typeof req.body?.name === 'string' ? req.body.name : undefined,
          strategy:
            typeof req.body?.strategy === 'string'
              ? (req.body.strategy as PortfolioStrategy)
              : undefined,
          holdings: Array.isArray(req.body?.holdings)
            ? req.body.holdings
            : undefined,
        },
        userChatId,
      );
      if (!result) {
        res.status(404).json({
          error: apiMsg(req, 'سبد ارز پیدا نشد.', 'Portfolio not found.'),
        });
        return;
      }
      const withTickers = await getPortfolioLiveTickers(userChatId, false);
      res.json({ ...result, tickers: withTickers.tickers });
    } catch (err) {
      console.error('PATCH /api/portfolios/:id error:', err);
      res.status(500).json({
        error: apiMsg(
          req,
          'خطا در بروزرسانی سبد ارز.',
          'Failed to update portfolio.',
        ),
      });
    }
  });

  app.delete('/api/portfolios/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const result = deletePortfolio(req.params.id, resolveOwnerChatId(req));
    if (!result) {
      res.status(404).json({
        error: apiMsg(req, 'سبد ارز پیدا نشد.', 'Portfolio not found.'),
      });
      return;
    }
    res.json(result);
  });

  app.post(
    '/api/portfolios/:id/holdings',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const rawSymbol =
          typeof req.body?.symbol === 'string' ? req.body.symbol : '';
        const cleanSym = rawSymbol
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');
        if (!cleanSym) {
          res.status(400).json({
            error: apiMsg(
              req,
              'نماد ارز را وارد کنید.',
              'Please enter a coin symbol.',
            ),
          });
          return;
        }
        const userChatId = resolveOwnerChatId(req);
        const known = userChatId ? getAllWatchlistAssets(userChatId) : [];
        const fullSym = cleanSym.endsWith('USDT')
          ? cleanSym
          : `${cleanSym}USDT`;
        const asset =
          known.find((a) => a.symbol === fullSym) ??
          (await verifyUsdtSymbol(cleanSym));
        if (!asset) {
          res.status(404).json({
            error: apiMsg(
              req,
              'این ارز در بازار اسپات USDT یافت نشد.',
              'This coin was not found on the USDT spot market.',
            ),
          });
          return;
        }

        const liveTickers = await getLiveTickers([asset], true);
        const livePrice = liveTickers[0]?.price ?? 0;

        const rawAvg = req.body?.avgBuyPrice;
        const hasExplicitBuy =
          rawAvg !== null &&
          rawAvg !== undefined &&
          String(rawAvg).trim() !== '';
        const rawBuyNum = hasExplicitBuy ? Number(rawAvg) : NaN;
        const avgBuyPrice =
          Number.isFinite(rawBuyNum) && rawBuyNum > 0 ? rawBuyNum : livePrice;

        if (!Number.isFinite(avgBuyPrice) || avgBuyPrice <= 0) {
          res.status(400).json({
            error: apiMsg(
              req,
              'قیمت ورود معتبر نیست یا قیمت لحظه‌ای در دسترس نیست.',
              'Invalid entry price and live price unavailable.',
            ),
          });
          return;
        }

        let quantity = Number(req.body?.quantity);
        const investedUsd = Number(req.body?.investedUsd);
        if (
          (!Number.isFinite(quantity) || quantity <= 0) &&
          Number.isFinite(investedUsd) &&
          investedUsd > 0
        ) {
          quantity = investedUsd / avgBuyPrice;
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {
          res.status(400).json({
            error: apiMsg(
              req,
              'مقدار ارز یا مبلغ سرمایه‌گذاری معتبر نیست.',
              'Quantity or invested amount must be greater than zero.',
            ),
          });
          return;
        }

        const rawTarget = req.body?.targetPrice;
        const targetNum =
          rawTarget === null || rawTarget === undefined || rawTarget === ''
            ? null
            : Number(rawTarget);

        const rawStopLoss = req.body?.stopLossPrice;
        const stopLossNum =
          rawStopLoss === null ||
          rawStopLoss === undefined ||
          rawStopLoss === ''
            ? null
            : Number(rawStopLoss);
        const disableStopLoss = Boolean(req.body?.disableStopLoss);

        const added = addPortfolioHolding(
          req.params.id,
          {
            symbol: asset.symbol,
            baseAsset: asset.baseAsset,
            nameFa: asset.nameFa,
            nameEn: asset.nameEn,
            quantity,
            avgBuyPrice,
            purchasedAt:
              typeof req.body?.purchasedAt === 'string'
                ? req.body.purchasedAt
                : undefined,
            targetPrice:
              targetNum !== null && Number.isFinite(targetNum) && targetNum > 0
                ? targetNum
                : null,
            stopLossPrice:
              !disableStopLoss &&
              stopLossNum !== null &&
              Number.isFinite(stopLossNum) &&
              stopLossNum > 0
                ? stopLossNum
                : null,
            clearStopLossPrice: disableStopLoss,
            note: typeof req.body?.note === 'string' ? req.body.note : '',
            mergeExisting: Boolean(req.body?.mergeExisting),
          },
          userChatId,
        );

        if (!added) {
          res.status(404).json({
            error: apiMsg(req, 'سبد ارز پیدا نشد.', 'Portfolio not found.'),
          });
          return;
        }

        const withTickers = await getPortfolioLiveTickers(userChatId, false);
        res.status(201).json({
          ...added,
          tickers: withTickers.tickers,
        });
      } catch (err) {
        console.error('POST /api/portfolios/:id/holdings error:', err);
        res.status(500).json({
          error: apiMsg(
            req,
            'خطا در افزودن ارز به سبد.',
            'Failed to add holding to portfolio.',
          ),
        });
      }
    },
  );

  app.post(
    '/api/portfolios/:id/holdings/batch',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const rawItems = Array.isArray(req.body?.items)
          ? req.body.items.slice(0, 30)
          : [];
        if (rawItems.length === 0) {
          res.status(400).json({
            error: apiMsg(
              req,
              'حداقل یک ارز برای افزودن به سبد انتخاب کنید.',
              'Select at least one coin to add.',
            ),
          });
          return;
        }

        const sizingMode: 'usd' | 'qty' | 'pct' =
          req.body?.sizingMode === 'qty' || req.body?.sizingMode === 'pct'
            ? req.body.sizingMode
            : 'usd';
        const totalBudgetUsd = Number(req.body?.totalBudgetUsd);
        if (
          sizingMode === 'pct' &&
          (!Number.isFinite(totalBudgetUsd) || totalBudgetUsd <= 0)
        ) {
          res.status(400).json({
            error: apiMsg(
              req,
              'در حالت درصدی، مبلغ بودجه کل (USDT) باید بیشتر از صفر باشد.',
              'Total USDT budget must be greater than zero in percentage mode.',
            ),
          });
          return;
        }

        const userChatId = resolveOwnerChatId(req);
        const known = userChatId ? getAllWatchlistAssets(userChatId) : [];
        const knownMap = new Map(known.map((a) => [a.symbol, a]));

        const cleanedSymbols = Array.from(
          new Set<string>(
            rawItems
              .map((it: Record<string, unknown>) =>
                typeof it?.symbol === 'string'
                  ? it.symbol
                      .trim()
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                  : '',
              )
              .filter(Boolean),
          ),
        );

        const resolvedAssets = await Promise.all(
          cleanedSymbols.map(async (rawSym) => {
            const sym = rawSym.endsWith('USDT') ? rawSym : `${rawSym}USDT`;
            return knownMap.get(sym) ?? (await verifyUsdtSymbol(sym));
          }),
        );
        const validAssets = resolvedAssets.filter((a): a is WatchlistAsset =>
          Boolean(a),
        );
        const assetMap = new Map(validAssets.map((a) => [a.symbol, a]));
        const liveTickers =
          validAssets.length > 0 ? await getLiveTickers(validAssets, true) : [];
        const livePriceMap = new Map(
          liveTickers.map((tk) => [tk.symbol, tk.price]),
        );

        const prepared: Array<{
          symbol: string;
          baseAsset: string;
          nameFa: string;
          nameEn: string;
          quantity: number;
          avgBuyPrice: number;
          purchasedAt?: string;
          targetPrice?: number | null;
          stopLossPrice?: number | null;
          clearStopLossPrice?: boolean;
          note?: string;
          mergeExisting?: boolean;
        }> = [];

        for (const rawEntry of rawItems) {
          if (!rawEntry || typeof rawEntry !== 'object') continue;
          const item = rawEntry as Record<string, unknown>;
          const cleanRaw =
            typeof item.symbol === 'string'
              ? item.symbol
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
              : '';
          if (!cleanRaw) continue;
          const sym = cleanRaw.endsWith('USDT') ? cleanRaw : `${cleanRaw}USDT`;
          const meta = assetMap.get(sym);
          if (!meta) {
            res.status(404).json({
              error: apiMsg(
                req,
                `ارز ${cleanRaw} در بازار اسپات USDT یافت نشد.`,
                `Coin ${cleanRaw} was not found on the USDT spot market.`,
              ),
            });
            return;
          }

          const livePrice = livePriceMap.get(sym) ?? 0;
          const rawAvg = item.avgBuyPrice;
          const hasExplicitBuy =
            rawAvg !== null &&
            rawAvg !== undefined &&
            String(rawAvg).trim() !== '';
          const explicitBuy = hasExplicitBuy ? Number(rawAvg) : NaN;
          const avgBuyPrice =
            Number.isFinite(explicitBuy) && explicitBuy > 0
              ? explicitBuy
              : livePrice;

          if (!Number.isFinite(avgBuyPrice) || avgBuyPrice <= 0) {
            res.status(400).json({
              error: apiMsg(
                req,
                `قیمت ورود برای ${meta.baseAsset} نامعتبر است.`,
                `Invalid entry price for ${meta.baseAsset}.`,
              ),
            });
            return;
          }

          let quantity = NaN;
          if (sizingMode === 'pct') {
            const pct = Number(item.weightPct);
            if (!Number.isFinite(pct) || pct <= 0) {
              res.status(400).json({
                error: apiMsg(
                  req,
                  `درصد سرمایه‌گذاری برای ${meta.baseAsset} باید بیشتر از صفر باشد.`,
                  `Allocation percentage for ${meta.baseAsset} must be > 0.`,
                ),
              });
              return;
            }
            quantity = (totalBudgetUsd * (pct / 100)) / avgBuyPrice;
          } else if (sizingMode === 'usd') {
            const usdAmt = Number(item.usdAmount ?? item.investedUsd);
            if (!Number.isFinite(usdAmt) || usdAmt <= 0) {
              res.status(400).json({
                error: apiMsg(
                  req,
                  `مبلغ دلاری برای ${meta.baseAsset} باید بیشتر از صفر باشد.`,
                  `USD amount for ${meta.baseAsset} must be > 0.`,
                ),
              });
              return;
            }
            quantity = usdAmt / avgBuyPrice;
          } else {
            quantity = Number(item.quantity);
          }

          if (!Number.isFinite(quantity) || quantity <= 0) {
            res.status(400).json({
              error: apiMsg(
                req,
                `مقدار کوین برای ${meta.baseAsset} نامعتبر است.`,
                `Invalid coin quantity for ${meta.baseAsset}.`,
              ),
            });
            return;
          }

          const rawTp = item.targetPrice;
          const tpNum =
            rawTp === null || rawTp === undefined || rawTp === ''
              ? null
              : Number(rawTp);
          const disableStopLoss = Boolean(item.disableStopLoss);
          const rawSl = item.stopLossPrice;
          const slNum =
            rawSl === null || rawSl === undefined || rawSl === ''
              ? null
              : Number(rawSl);

          prepared.push({
            symbol: meta.symbol,
            baseAsset: meta.baseAsset,
            nameFa: meta.nameFa,
            nameEn: meta.nameEn,
            quantity,
            avgBuyPrice,
            purchasedAt:
              typeof item.purchasedAt === 'string' ? item.purchasedAt : undefined,
            targetPrice:
              tpNum !== null && Number.isFinite(tpNum) && tpNum > 0
                ? tpNum
                : null,
            stopLossPrice:
              !disableStopLoss &&
              slNum !== null &&
              Number.isFinite(slNum) &&
              slNum > 0
                ? slNum
                : null,
            clearStopLossPrice: disableStopLoss,
            note: typeof item.note === 'string' ? item.note : '',
            mergeExisting:
              item.mergeExisting !== undefined
                ? Boolean(item.mergeExisting)
                : Boolean(req.body?.mergeExisting ?? true),
          });
        }

        const result = addPortfolioHoldingsBatch(
          req.params.id,
          prepared,
          userChatId,
        );
        if (!result) {
          res.status(404).json({
            error: apiMsg(req, 'سبد ارز پیدا نشد.', 'Portfolio not found.'),
          });
          return;
        }

        const withTickers = await getPortfolioLiveTickers(userChatId, false);
        res.status(201).json({
          ...result,
          tickers: withTickers.tickers,
        });
      } catch (err) {
        console.error('POST /api/portfolios/:id/holdings/batch error:', err);
        res.status(500).json({
          error: apiMsg(
            req,
            'خطا در افزودن دسته‌ای ارزها به سبد.',
            'Failed to batch add holdings to portfolio.',
          ),
        });
      }
    },
  );

  app.patch(
    '/api/portfolios/:id/holdings/:holdingId',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const userChatId = resolveOwnerChatId(req);
        const updated = updatePortfolioHolding(
          req.params.id,
          req.params.holdingId,
          {
            quantity:
              req.body?.quantity !== undefined
                ? Number(req.body.quantity)
                : undefined,
            avgBuyPrice:
              req.body?.avgBuyPrice !== undefined
                ? Number(req.body.avgBuyPrice)
                : undefined,
            buyLots: Array.isArray(req.body?.buyLots)
              ? req.body.buyLots
              : undefined,
            addedAt:
              typeof req.body?.addedAt === 'string'
                ? req.body.addedAt
                : undefined,
            targetPrice:
              req.body?.targetPrice !== undefined
                ? req.body.targetPrice === null || req.body.targetPrice === ''
                  ? null
                  : Number(req.body.targetPrice)
                : undefined,
            resetTarget: Boolean(req.body?.resetTarget),
            stopLossPrice:
              req.body?.stopLossPrice !== undefined
                ? req.body.stopLossPrice === null ||
                  req.body.stopLossPrice === ''
                  ? null
                  : Number(req.body.stopLossPrice)
                : undefined,
            spotAlarmSound:
              typeof req.body?.spotAlarmSound === 'string'
                ? req.body.spotAlarmSound
                : undefined,
            status:
              req.body?.status === 'active' ||
              req.body?.status === 'stopped_out'
                ? req.body.status
                : undefined,
            note:
              typeof req.body?.note === 'string' ? req.body.note : undefined,
          },
          userChatId,
        );
        if (!updated) {
          res.status(404).json({
            error: apiMsg(
              req,
              'آیتم سبد ارز پیدا نشد یا مقدار معتبر نیست.',
              'Portfolio holding not found or invalid values.',
            ),
          });
          return;
        }
        const withTickers = await getPortfolioLiveTickers(userChatId, false);
        const latestPortfolio =
          withTickers.portfolios.find((p) => p.id === updated.portfolio.id) ??
          updated.portfolio;
        const latestHolding =
          latestPortfolio.holdings.find((h) => h.id === updated.holding.id) ??
          updated.holding;
        res.json({
          holding: latestHolding,
          portfolio: latestPortfolio,
          portfolios: withTickers.portfolios,
          tickers: withTickers.tickers,
        });
      } catch (err) {
        console.error(
          'PATCH /api/portfolios/:id/holdings/:holdingId error:',
          err,
        );
        res.status(500).json({
          error: apiMsg(
            req,
            'خطا در ویرایش آیتم سبد.',
            'Failed to update portfolio holding.',
          ),
        });
      }
    },
  );

  app.delete(
    '/api/portfolios/:id/holdings/:holdingId',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const userChatId = resolveOwnerChatId(req);
        const deleted = deletePortfolioHolding(
          req.params.id,
          req.params.holdingId,
          userChatId,
        );
        if (!deleted) {
          res.status(404).json({
            error: apiMsg(req, 'آیتم سبد ارز پیدا نشد.', 'Holding not found.'),
          });
          return;
        }
        const withTickers = await getPortfolioLiveTickers(userChatId, false);
        res.json({ ...deleted, tickers: withTickers.tickers });
      } catch (err) {
        console.error(
          'DELETE /api/portfolios/:id/holdings/:holdingId error:',
          err,
        );
        res.status(500).json({
          error: apiMsg(
            req,
            'خطا در حذف آیتم سبد.',
            'Failed to delete portfolio holding.',
          ),
        });
      }
    },
  );

  // --- Alarms & Logs ---
  app.get('/api/alarms', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const includeUnowned = shouldIncludeUnowned(req, ownerChatId);
    res.json({
      alarms: getAlarms(ownerChatId, includeUnowned),
      logs: getLogs(ownerChatId, includeUnowned),
    });
  });

  app.post('/api/alarms', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const ownerChatId = resolveOwnerChatId(req);
      const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
      const symbol = rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const targetPrice = Number(req.body?.targetPrice);
      const triggerMode: AlarmTriggerMode =
        req.body?.triggerMode === 'candle_close' ? 'candle_close' : 'instant';
      const condition: AlarmCondition =
        triggerMode === 'candle_close'
          ? 'cross'
          : (req.body?.condition as AlarmCondition);
      const rawConfirmTf =
        typeof req.body?.confirmTimeframe === 'string'
          ? (req.body.confirmTimeframe as ChartInterval)
          : undefined;
      const frequency: AlarmFrequency = 'once';
      let timeframes = sanitizeAlarmTimeframes(req.body?.timeframes);
      const confirmTimeframe: ChartInterval | undefined =
        triggerMode === 'candle_close'
          ? rawConfirmTf && VALID_INTERVALS.has(rawConfirmTf)
            ? rawConfirmTf
            : timeframes[0] ?? '1h'
          : undefined;
      if (triggerMode === 'candle_close' && confirmTimeframe) {
        timeframes = [confirmTimeframe];
      }
      const rawCreatedTf =
        typeof req.body?.createdTimeframe === 'string' &&
        VALID_INTERVALS.has(req.body.createdTimeframe as ChartInterval)
          ? (req.body.createdTimeframe as ChartInterval)
          : undefined;
      const createdTimeframe: ChartInterval =
        triggerMode === 'candle_close' && confirmTimeframe
          ? confirmTimeframe
          : (rawCreatedTf ?? timeframes[0] ?? '1h');
      const textOnly = Boolean(req.body?.textOnly);
      const showSma7 = Boolean(req.body?.showSma7);
      const showRsi = Boolean(req.body?.showRsi);
      const note =
        typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 240) : '';

      if (!symbol || !symbol.endsWith('USDT')) {
        res.status(400).json({
          error: apiMsg(req, 'نماد ارز معتبر نیست.', 'Invalid coin symbol.'),
        });
        return;
      }
      if (
        triggerMode !== 'candle_close' &&
        (!Number.isFinite(targetPrice) || targetPrice <= 0)
      ) {
        res.status(400).json({
          error: apiMsg(
            req,
            'قیمت هدف باید یک عدد مثبت معتبر باشد.',
            'Target price must be a valid positive number.',
          ),
        });
        return;
      }
      if (triggerMode !== 'candle_close' && !VALID_CONDITIONS.has(condition)) {
        res.status(400).json({
          error: apiMsg(req, 'شرط آلارم معتبر نیست.', 'Invalid alarm condition.'),
        });
        return;
      }

      const baseAsset = symbol.slice(0, -4);
      let createdPrice = Number(req.body?.currentPrice);
      if (!Number.isFinite(createdPrice) || createdPrice <= 0) {
        try {
          const tickers = await getLiveTickers(
            [{ symbol, baseAsset, nameFa: baseAsset, nameEn: baseAsset }],
            true,
          );
          createdPrice =
            tickers[0]?.price ??
            (Number.isFinite(targetPrice) && targetPrice > 0 ? targetPrice : 0);
        } catch (tickerErr) {
          console.error(
            `POST /api/alarms live ticker lookup failed for ${symbol}:`,
            tickerErr,
          );
          createdPrice =
            Number.isFinite(targetPrice) && targetPrice > 0 ? targetPrice : 0;
        }
      }

      const effectiveTargetPrice =
        triggerMode === 'candle_close' ? 0 : targetPrice;

      const alarmScope =
        req.body?.alarmScope === 'spot' ? 'spot' : 'futures';

      const alarm: PriceAlarm = {
        id: crypto.randomUUID(),
        ownerChatId,
        alarmScope,
        symbol,
        baseAsset,
        targetPrice: effectiveTargetPrice,
        condition,
        triggerMode,
        confirmTimeframe,
        lastCheckedCandleTime:
          triggerMode === 'candle_close' && confirmTimeframe
            ? getLatestExpectedClosedCandleOpenSec(confirmTimeframe)
            : undefined,
        frequency,
        status: 'active',
        createdTimeframe,
        timeframes,
        textOnly,
        showSma7,
        showRsi,
        note,
        createdPrice,
        lastEvaluatedPrice: createdPrice,
        triggerCount: 0,
        createdAt: new Date().toISOString(),
      };

      createAlarm(alarm);
      recordAudit(
        req,
        'alarm_created',
        `${baseAsset}/USDT`,
        triggerMode === 'candle_close' && confirmTimeframe
          ? `candle close ${confirmTimeframe}${textOnly ? ' (text-only)' : ''}`
          : `$${effectiveTargetPrice}${textOnly ? ' (text-only)' : ''}`,
      );
      void dispatchAlarmCreatedNotification(alarm, createdPrice).catch((err) => {
        console.error('dispatchAlarmCreatedNotification failed:', err);
      });
      res.status(201).json({ alarm });
    } catch (err) {
      console.error('POST /api/alarms error:', err);
      res.status(500).json({
        error: apiMsg(
          req,
          'خطا در ثبت آلارم. لطفاً دوباره تلاش کنید.',
          'Failed to create alarm. Please try again.',
        ),
      });
    }
  });

  app.patch('/api/alarms/:id', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    try {
      const existing = getAlarmById(req.params.id);
      if (!existing) {
        res.status(404).json({
          error: apiMsg(req, 'آلارم مورد نظر یافت نشد.', 'Alarm not found.'),
        });
        return;
      }

      const ownerChatId = resolveOwnerChatId(req);
      if (!canMutateAlarm(req, ownerChatId, existing.ownerChatId)) {
        res.status(403).json({
          error: apiMsg(
            req,
            'شما اجازه تغییر این آلارم را ندارید.',
            'You do not have permission to edit this alarm.',
          ),
        });
        return;
      }

      if (existing.status === 'triggered') {
        res.status(400).json({
          error: apiMsg(
            req,
            'این آلارم قبلاً عمل کرده و بسته شده است؛ برای رصد مجدد یک آلارم جدید ثبت کنید.',
            'This alarm has already triggered and closed. Create a new alarm to monitor again.',
          ),
        });
        return;
      }

      const patch: Partial<PriceAlarm> = {};
      const previousTargetPrice = existing.targetPrice;
      let priceChanged = false;

      if (req.body?.status !== undefined) {
        const nextStatus = req.body.status as AlarmStatus;
        if (!VALID_STATUSES.has(nextStatus)) {
          res.status(400).json({
            error: apiMsg(req, 'وضعیت آلارم معتبر نیست.', 'Invalid alarm status.'),
          });
          return;
        }
        patch.status = nextStatus;
      }
      if (req.body?.targetPrice !== undefined) {
        const nextPrice = Number(req.body.targetPrice);
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
          res.status(400).json({
            error: apiMsg(req, 'قیمت هدف معتبر نیست.', 'Invalid target price.'),
          });
          return;
        }
        patch.targetPrice = nextPrice;
        priceChanged = nextPrice !== previousTargetPrice;
      }
      if (req.body?.condition !== undefined) {
        const nextCondition = req.body.condition as AlarmCondition;
        if (!VALID_CONDITIONS.has(nextCondition)) {
          res.status(400).json({
            error: apiMsg(
              req,
              'شرط آلارم معتبر نیست.',
              'Invalid alarm condition.',
            ),
          });
          return;
        }
        patch.condition = nextCondition;
      }
      if (req.body?.frequency !== undefined) {
        const nextFreq = req.body.frequency as AlarmFrequency;
        if (!VALID_FREQUENCIES.has(nextFreq)) {
          res.status(400).json({
            error: apiMsg(
              req,
              'حالت تکرار معتبر نیست.',
              'Invalid alarm frequency.',
            ),
          });
          return;
        }
        patch.frequency = nextFreq;
      }
      if (req.body?.note !== undefined && typeof req.body.note === 'string') {
        patch.note = req.body.note.trim().slice(0, 240);
      }
      if (typeof req.body?.textOnly === 'boolean') {
        patch.textOnly = req.body.textOnly;
      }
      if (typeof req.body?.showSma7 === 'boolean') {
        patch.showSma7 = req.body.showSma7;
      }
      if (typeof req.body?.showRsi === 'boolean') {
        patch.showRsi = req.body.showRsi;
      }
      if (Array.isArray(req.body?.timeframes)) {
        patch.timeframes = sanitizeAlarmTimeframes(req.body.timeframes);
      }
      if (
        req.body?.triggerMode === 'instant' ||
        req.body?.triggerMode === 'candle_close'
      ) {
        patch.triggerMode = req.body.triggerMode;
      }
      if (
        typeof req.body?.confirmTimeframe === 'string' &&
        VALID_INTERVALS.has(req.body.confirmTimeframe as ChartInterval)
      ) {
        patch.confirmTimeframe = req.body.confirmTimeframe as ChartInterval;
      }

      const effectiveTriggerMode =
        patch.triggerMode ?? existing.triggerMode ?? 'instant';
      const effectiveConfirmTf =
        patch.confirmTimeframe ??
        existing.confirmTimeframe ??
        patch.timeframes?.[0] ??
        existing.timeframes?.[0] ??
        '1h';

      let currentMarketPrice = existing.lastEvaluatedPrice ?? existing.createdPrice;
      if (priceChanged) {
        try {
          const tickers = await getLiveTickers(
            [
              {
                symbol: existing.symbol,
                baseAsset: existing.baseAsset,
                nameFa: existing.baseAsset,
                nameEn: existing.baseAsset,
              },
            ],
            true,
          );
          if (tickers[0]?.price) {
            currentMarketPrice = tickers[0].price;
          }
        } catch (tickerErr) {
          console.error(
            `PATCH /api/alarms/${existing.id} live ticker lookup failed:`,
            tickerErr,
          );
        }
        patch.lastEvaluatedPrice = currentMarketPrice;
      }

      if (effectiveTriggerMode === 'candle_close') {
        patch.confirmTimeframe = effectiveConfirmTf;
        patch.timeframes = [effectiveConfirmTf];
        patch.targetPrice = 0;
        patch.condition = 'cross';
        priceChanged = false;
        if (
          patch.triggerMode !== undefined ||
          patch.confirmTimeframe !== undefined
        ) {
          patch.lastCheckedCandleTime =
            getLatestExpectedClosedCandleOpenSec(effectiveConfirmTf);
        }
      }

      const movedChartTf =
        typeof req.body?.chartTimeframe === 'string' &&
        VALID_INTERVALS.has(req.body.chartTimeframe as ChartInterval)
          ? (req.body.chartTimeframe as ChartInterval)
          : undefined;

      const updated = updateAlarm(existing.id, patch);
      if (updated && priceChanged) {
        recordAudit(
          req,
          'alarm_moved',
          `${updated.baseAsset}/USDT`,
          `$${previousTargetPrice} → $${updated.targetPrice}`,
        );
        void dispatchAlarmMovedNotification(
          updated,
          previousTargetPrice,
          currentMarketPrice,
          movedChartTf,
        ).catch((err) => {
          console.error('dispatchAlarmMovedNotification failed:', err);
        });
      }
      res.json({ alarm: updated });
    } catch (err) {
      console.error('PATCH /api/alarms/:id error:', err);
      res.status(500).json({
        error: apiMsg(
          req,
          'خطا در ویرایش آلارم. لطفاً دوباره تلاش کنید.',
          'Failed to update alarm. Please try again.',
        ),
      });
    }
  });

  app.delete('/api/alarms/triggered', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const includeUnowned = shouldIncludeUnowned(req, ownerChatId);
    const matching = getAlarms(ownerChatId, includeUnowned).filter(
      (a) => a.status === 'triggered',
    );
    let deleted = 0;
    for (const item of matching) {
      if (deleteAlarm(item.id)) deleted += 1;
    }
    if (deleted > 0) {
      recordAudit(req, 'alarms_cleared', undefined, `Cleared ${deleted} triggered`);
    }
    res.json({ ok: true, deleted });
  });

  app.delete('/api/alarms/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const existing = getAlarmById(req.params.id);
    if (!existing) {
      res.status(404).json({
        error: apiMsg(req, 'آلارم مورد نظر یافت نشد.', 'Alarm not found.'),
      });
      return;
    }
    const ownerChatId = resolveOwnerChatId(req);
    if (!canMutateAlarm(req, ownerChatId, existing.ownerChatId)) {
      res.status(403).json({
        error: apiMsg(
          req,
          'شما اجازه حذف این آلارم را ندارید.',
          'You do not have permission to delete this alarm.',
        ),
      });
      return;
    }
    deleteAlarm(existing.id);
    recordAudit(
      req,
      'alarm_deleted',
      `${existing.baseAsset}/USDT`,
      `$${existing.targetPrice}`,
    );
    res.json({ ok: true });
  });

  app.post(
    '/api/alarms/:id/test-trigger',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;
      try {
        const existing = getAlarmById(req.params.id);
        if (!existing) {
          res.status(404).json({
            error: apiMsg(req, 'آلارم مورد نظر یافت نشد.', 'Alarm not found.'),
          });
          return;
        }
        const ownerChatId = resolveOwnerChatId(req);
        if (!canMutateAlarm(req, ownerChatId, existing.ownerChatId)) {
          res.status(403).json({
            error: apiMsg(req, 'دسترسی غیرمجاز.', 'Unauthorized access.'),
          });
          return;
        }

        const fallbackPrice =
          existing.targetPrice > 0
            ? existing.targetPrice
            : (existing.lastEvaluatedPrice ?? existing.createdPrice);
        let currentPrice = fallbackPrice;
        try {
          const tickers = await getLiveTickers([
            {
              symbol: existing.symbol,
              baseAsset: existing.baseAsset,
              nameFa: existing.baseAsset,
              nameEn: existing.baseAsset,
            },
          ]);
          if (tickers[0]?.price) {
            currentPrice = tickers[0].price;
          }
        } catch {
          // Use fallback price
        }

        let closedBar: CandleBar | undefined;
        if (existing.triggerMode === 'candle_close') {
          const confirmTf =
            existing.confirmTimeframe ?? existing.timeframes?.[0] ?? '1h';
          try {
            const { bars } = await getKlines(existing.symbol, confirmTf, 6, true);
            if (bars.length >= 2) {
              closedBar = bars[bars.length - 2];
              if (closedBar.close > 0) {
                currentPrice = closedBar.close;
              }
            }
          } catch {
            // Proceed with live ticker price
          }
        }
        const log = await dispatchAlarmNotification(
          existing,
          currentPrice,
          true,
          closedBar,
        );
        res.json({ log });
      } catch (err) {
        console.error('POST /api/alarms/:id/test-trigger error:', err);
        res.status(500).json({
          error: apiMsg(
            req,
            'خطا در ارسال تست آلارم. لطفاً دوباره تلاش کنید.',
            'Failed to send test alarm. Please try again.',
          ),
        });
      }
    },
  );

  app.get('/api/notifications/:id/image', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const includeUnowned = shouldIncludeUnowned(req, ownerChatId);
    const png = readNotificationImage(
      req.params.id,
      ownerChatId,
      includeUnowned,
    );
    if (!png) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(png);
  });

  app.delete('/api/logs', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    clearLogs(ownerChatId, shouldIncludeUnowned(req, ownerChatId));
    res.json({ ok: true });
  });

  // --- Telegram Configuration (Strictly Owner-Only) ---
  app.get('/api/telegram/status', (req: OptionalAuthRequest, res) => {
    const showSecrets = !hasConfiguredBotToken() || isOwnerAuth(req);
    res.json(getTelegramStatus(showSecrets));
  });

  app.post('/api/telegram/config', async (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const botToken =
      typeof req.body?.botToken === 'string' ? req.body.botToken : undefined;
    const chatId =
      typeof req.body?.chatId === 'string' ? req.body.chatId : undefined;
    const publicUrl =
      typeof req.body?.publicUrl === 'string' ? req.body.publicUrl : undefined;

    const result = await setTelegramConfig(
      { botToken, chatId, publicUrl },
      getRequestLanguage(req),
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/telegram/public-url', async (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const rawUrl =
      typeof req.body?.publicUrl === 'string' ? req.body.publicUrl : '';
    const result = await setTelegramPublicUrl(rawUrl, getRequestLanguage(req));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/telegram/send-site-link', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    if (!req.authUser && !isBootstrapMode()) {
      res.status(401).json({
        ok: false,
        error: apiMsg(
          req,
          'برای ارسال لینک ورود، ابتدا با حساب تلگرام خود وارد شوید.',
          'Please sign in with your Telegram account before sending a login link.',
        ),
      });
      return;
    }
    const ownerChatId = resolveOwnerChatId(req);
    const tgTarget = resolveTelegramDeliveryTarget(ownerChatId);
    if (!tgTarget) {
      res.status(401).json({
        ok: false,
        error: apiMsg(
          req,
          'برای ارسال به تلگرام، حساب تلگرام خود را متصل کنید.',
          'Please connect your Telegram account first.',
        ),
      });
      return;
    }
    const result = await sendPublicSiteAccessMessage(
      tgTarget,
      req.authUser,
      getRequestLanguage(req),
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.detail });
      return;
    }
    recordAudit(req, 'site_link_sent', undefined, 'Sent site login link to Telegram');
    res.json({ ok: true, detail: result.detail });
  });

  app.post('/api/telegram/detect-chat', async (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const optionalToken =
      typeof req.body?.botToken === 'string' ? req.body.botToken : undefined;
    const result = await detectLatestChatId(
      optionalToken,
      getRequestLanguage(req),
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/telegram/test', async (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const tgTarget =
      resolveTelegramDeliveryTarget(ownerChatId) ||
      (getActiveChatId() || undefined);
    const lang = getRequestLanguage(req);
    const testHtml =
      lang === 'en'
        ? '✅ <b>AlarmView Bot Connection Test</b>\n\nYour Telegram bot is connected successfully. Any price alert triggered from now on will be delivered directly to this chat.'
        : '✅ <b>تست اتصال ربات AlarmView</b>\n\nاتصال ربات تلگرام شما با موفقیت برقرار شد. از این پس هر آلارم قیمتی که فعال شود، فوراً به همین چت ارسال خواهد شد.';
    const result = tgTarget
      ? await sendTelegramMessage(testHtml, tgTarget, undefined, lang)
      : { ok: false, detail: apiMsg(req, 'شناسه چت تلگرام تنظیم نشده است.', 'Telegram chat ID is not configured.') };

    const log = addLog({
      id: crypto.randomUUID(),
      ownerChatId,
      alarmId: null,
      symbol: 'SYSTEM',
      baseAsset: 'TELEGRAM',
      targetPrice: null,
      triggeredPrice: null,
      message:
        lang === 'en'
          ? 'Telegram bot connection test message'
          : 'پیام تست اتصال ربات تلگرام',
      telegramText: telegramHtmlToPlainText(testHtml),
      eventType: 'test',
      deliveryStatus: result.ok ? 'sent' : 'failed',
      detail: result.detail,
      createdAt: new Date().toISOString(),
    });

    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.detail, log });
      return;
    }
    res.json({ ok: true, detail: result.detail, log });
  });

  app.post(
    '/api/telegram/send-trade-summary',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawMode = typeof body.mode === 'string' ? body.mode.trim() : 'live';
      const mode: 'live' | 'backtest' | 'forward' | 'prop' =
        rawMode === 'backtest' || rawMode === 'forward' || rawMode === 'prop'
          ? rawMode
          : 'live';

      const clampInt = (v: unknown, max = 100000): number => {
        const n = Number(v);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(max, Math.round(n)));
      };
      const clampNum = (v: unknown, limit = 1e12): number => {
        const n = Number(v);
        if (!Number.isFinite(n)) return 0;
        return Math.max(-limit, Math.min(limit, n));
      };
      const escapeHtml = (s: string): string =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const totalTrades = clampInt(body.totalTrades);
      const openCount = clampInt(body.openCount);
      const winCount = clampInt(body.winCount);
      const lossCount = clampInt(body.lossCount);
      const beCount = clampInt(body.beCount);
      const netPnl = clampNum(body.netPnl);
      const initialBalance = Math.max(0, clampNum(body.initialBalance));

      const recentSymbols: string[] = Array.isArray(body.recentSymbols)
        ? body.recentSymbols
            .filter((s): s is string => typeof s === 'string')
            .map((s) =>
              s
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9/_-]/g, '')
                .slice(0, 20),
            )
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const ownerChatId = resolveOwnerChatId(req);
      const tgTarget = resolveTelegramDeliveryTarget(ownerChatId);
      const lang = getRequestLanguage(req);

      const closedCount = winCount + lossCount + beCount;
      const winRate =
        closedCount > 0 ? ((winCount / closedCount) * 100).toFixed(1) : '0.0';
      const roiPct =
        initialBalance > 0
          ? ((netPnl / initialBalance) * 100).toFixed(2)
          : null;
      const pnlSign = netPnl > 0 ? '+' : '';
      const pnlEmoji = netPnl > 0 ? '🟢' : netPnl < 0 ? '🔴' : '⚪️';

      const modeLabel =
        lang === 'en'
          ? mode === 'backtest'
            ? 'Backtest'
            : mode === 'forward'
              ? 'Forward Test'
              : mode === 'prop'
                ? 'Prop'
                : 'Live Journal'
          : mode === 'backtest'
            ? 'بک‌تست (Backtest)'
            : mode === 'forward'
              ? 'فوروارد تست (Forward)'
              : mode === 'prop'
                ? 'پراپ (Prop)'
                : 'ژورنال واقعی (Live)';

      const symbolsLine =
        recentSymbols.length > 0
          ? lang === 'en'
            ? `\n🪙 <b>Recent Pairs:</b> <code>${escapeHtml(recentSymbols.join(', '))}</code>`
            : `\n🪙 <b>نمادهای اخیر:</b> <code>${escapeHtml(recentSymbols.join(' ، '))}</code>`
          : '';

      const summaryHtml =
        lang === 'en'
          ? [
              `📊 <b>Trade Excel Summary — ${escapeHtml(modeLabel)}</b>`,
              '',
              `🧾 <b>Total Trades:</b> <code>${totalTrades}</code>  (Open: <code>${openCount}</code>)`,
              `🎯 <b>Results:</b> ✅ <code>${winCount}</code>W  ·  ❌ <code>${lossCount}</code>L  ·  ⚖️ <code>${beCount}</code>BE`,
              `📈 <b>Win Rate:</b> <code>${winRate}%</code>`,
              `${pnlEmoji} <b>Net PnL:</b> <code>${pnlSign}$${netPnl.toFixed(2)}</code>${roiPct !== null ? `  (<code>${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%</code>)` : ''}`,
              `💰 <b>Capital:</b> <code>$${initialBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}</code>${symbolsLine}`,
            ].join('\n')
          : [
              `📊 <b>گزارش خلاصه اکسل ترید — ${escapeHtml(modeLabel)}</b>`,
              '',
              `🧾 <b>تعداد معاملات:</b> <code>${totalTrades}</code>  (باز: <code>${openCount}</code>)`,
              `🎯 <b>نتایج:</b> ✅ <code>${winCount}</code> برد  ·  ❌ <code>${lossCount}</code> باخت  ·  ⚖️ <code>${beCount}</code> سربه‌سر`,
              `📈 <b>وین‌ریت:</b> <code>${winRate}%</code>`,
              `${pnlEmoji} <b>سود/زیان خالص:</b> <code>${pnlSign}$${netPnl.toFixed(2)}</code>${roiPct !== null ? `  (<code>${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%</code>)` : ''}`,
              `💰 <b>سرمایه پایه:</b> <code>$${initialBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}</code>${symbolsLine}`,
            ].join('\n');

      const tgStatus = getTelegramStatus();
      const effectiveOrigin = (tgStatus.effectiveOrigin ?? '')
        .trim()
        .replace(/\/+$/, '');
      const replyMarkup = effectiveOrigin.startsWith('https://')
        ? {
            inline_keyboard: [
              [
                {
                  text:
                    lang === 'en'
                      ? '📊 Open Trade Excel'
                      : '📊 باز کردن اکسل ترید',
                  web_app: { url: `${effectiveOrigin}/?tab=tradeExcel` },
                },
              ],
            ],
          }
        : undefined;

      const result = tgTarget
        ? await sendTelegramMessage(
            summaryHtml,
            tgTarget,
            replyMarkup,
            lang,
          )
        : {
            ok: false,
            detail: apiMsg(
              req,
              'ابتدا ربات را در تلگرام خود استارت کنید.',
              'Please start the bot in Telegram first.',
            ),
          };

      const log = addLog({
        id: crypto.randomUUID(),
        ownerChatId,
        alarmId: null,
        symbol: 'EXCEL',
        baseAsset: mode.toUpperCase(),
        targetPrice: null,
        triggeredPrice: null,
        message:
          lang === 'en'
            ? `Trade Excel (${modeLabel}) summary: ${totalTrades} trades, Net ${pnlSign}$${netPnl.toFixed(2)}`
            : `گزارش اکسل ترید (${modeLabel}): ${totalTrades} معامله، خالص ${pnlSign}$${netPnl.toFixed(2)}`,
        telegramText: telegramHtmlToPlainText(summaryHtml),
        eventType: 'triggered',
        deliveryStatus: result.ok ? 'sent' : 'failed',
        detail: result.detail,
        createdAt: new Date().toISOString(),
      });

      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.detail, log });
        return;
      }

      recordAudit(
        req,
        'site_link_sent',
        `tradeExcel:${mode}`,
        `Sent Trade Excel (${mode}) summary to Telegram`,
      );
      res.json({ ok: true, detail: result.detail, log });
    },
  );

  app.post(
    '/api/telegram/send-trade-excel',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawBase64 =
        typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
      const strippedBase64 = rawBase64
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/\s+/g, '');

      if (!strippedBase64 || !/^[A-Za-z0-9+/=]+$/.test(strippedBase64)) {
        res.status(400).json({
          ok: false,
          error: apiMsg(
            req,
            'داده فایل اکسل نامعتبر است.',
            'Invalid Excel file payload.',
          ),
        });
        return;
      }

      const fileBuffer = Buffer.from(strippedBase64, 'base64');
      if (
        fileBuffer.length < 4 ||
        fileBuffer.length > 15 * 1024 * 1024 ||
        fileBuffer[0] !== 0x50 ||
        fileBuffer[1] !== 0x4b
      ) {
        res.status(400).json({
          ok: false,
          error: apiMsg(
            req,
            'فایل ارسال‌شده یک فایل اکسل (.xlsx) معتبر نیست یا حجم آن بیش از ۱۵ مگابایت است.',
            'Uploaded file is not a valid .xlsx workbook or exceeds 15 MB.',
          ),
        });
        return;
      }

      const rawFilename =
        typeof body.filename === 'string' ? body.filename.trim() : '';
      const cleanNameBase = (rawFilename || 'trade-excel.xlsx')
        .replace(/[/\\]/g, '_')
        .replace(/[^\w.\-()+ ]+/g, '_')
        .slice(0, 110);
      const safeFilename = cleanNameBase.toLowerCase().endsWith('.xlsx')
        ? cleanNameBase
        : `${cleanNameBase || 'trade-excel'}.xlsx`;

      const rawMode = typeof body.mode === 'string' ? body.mode.trim() : 'live';
      const mode: 'live' | 'backtest' | 'forward' | 'prop' =
        rawMode === 'backtest' || rawMode === 'forward' || rawMode === 'prop'
          ? rawMode
          : 'live';

      const summary =
        body.summary && typeof body.summary === 'object'
          ? (body.summary as Record<string, unknown>)
          : {};

      const clampInt = (v: unknown, max = 100000): number => {
        const n = Number(v);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(max, Math.round(n)));
      };
      const clampNum = (v: unknown, limit = 1e12): number => {
        const n = Number(v);
        if (!Number.isFinite(n)) return 0;
        return Math.max(-limit, Math.min(limit, n));
      };
      const escapeHtml = (s: string): string =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const totalTrades = clampInt(summary.totalTrades);
      const openCount = clampInt(summary.openCount);
      const winCount = clampInt(summary.winCount);
      const lossCount = clampInt(summary.lossCount);
      const beCount = clampInt(summary.beCount);
      const netPnl = clampNum(summary.netPnl);
      const initialBalance = Math.max(0, clampNum(summary.initialBalance));
      const hideAmounts = Boolean(summary.hideAmounts);
      const scopeLabel =
        typeof summary.scopeLabel === 'string'
          ? summary.scopeLabel.trim().slice(0, 48)
          : '';

      const ownerChatId = resolveOwnerChatId(req);
      const tgTarget = resolveTelegramDeliveryTarget(ownerChatId);
      const lang = getRequestLanguage(req);

      const closedCount = winCount + lossCount + beCount;
      const winRate =
        closedCount > 0 ? ((winCount / closedCount) * 100).toFixed(1) : '0.0';
      const roiPct =
        initialBalance > 0 ? ((netPnl / initialBalance) * 100).toFixed(2) : null;
      const pnlSign = netPnl > 0 ? '+' : '';
      const pnlEmoji = netPnl > 0 ? '🟢' : netPnl < 0 ? '🔴' : '⚪️';

      const modeLabel =
        lang === 'en'
          ? mode === 'backtest'
            ? 'Backtest'
            : mode === 'forward'
              ? 'Forward Test'
              : mode === 'prop'
                ? 'Prop'
                : 'Live Journal'
          : mode === 'backtest'
            ? 'بک‌تست (Backtest)'
            : mode === 'forward'
              ? 'فوروارد تست (Forward)'
              : mode === 'prop'
                ? 'پراپ (Prop)'
                : 'ژورنال واقعی (Live)';

      const amountLine = hideAmounts
        ? lang === 'en'
          ? `${pnlEmoji} <b>Return:</b> <code>${roiPct !== null ? `${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%` : '—'}</code>`
          : `${pnlEmoji} <b>بازده درصدی:</b> <code>${roiPct !== null ? `${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%` : '—'}</code>`
        : lang === 'en'
          ? `${pnlEmoji} <b>Net PnL:</b> <code>${pnlSign}$${netPnl.toFixed(2)}</code>${roiPct !== null ? `  (<code>${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%</code>)` : ''}`
          : `${pnlEmoji} <b>سود/زیان خالص:</b> <code>${pnlSign}$${netPnl.toFixed(2)}</code>${roiPct !== null ? `  (<code>${Number(roiPct) >= 0 ? '+' : ''}${roiPct}%</code>)` : ''}`;

      const captionHtml =
        lang === 'en'
          ? [
              `📎 <b>Trade Excel File — ${escapeHtml(modeLabel)}</b>`,
              scopeLabel ? `📌 <b>Scope:</b> ${escapeHtml(scopeLabel)}` : '',
              `🧾 <b>Trades:</b> <code>${totalTrades}</code>  (Open: <code>${openCount}</code>)`,
              `🎯 <b>Results:</b> ✅ <code>${winCount}</code>W · ❌ <code>${lossCount}</code>L · ⚖️ <code>${beCount}</code>BE · 📈 WR: <code>${winRate}%</code>`,
              amountLine,
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `📎 <b>فایل اکسل معاملات — ${escapeHtml(modeLabel)}</b>`,
              scopeLabel ? `📌 <b>محدوده:</b> ${escapeHtml(scopeLabel)}` : '',
              `🧾 <b>تعداد معاملات:</b> <code>${totalTrades}</code>  (باز: <code>${openCount}</code>)`,
              `🎯 <b>نتایج:</b> ✅ <code>${winCount}</code> برد · ❌ <code>${lossCount}</code> باخت · ⚖️ <code>${beCount}</code> سربه‌سر · 📈 وین‌ریت: <code>${winRate}%</code>`,
              amountLine,
            ]
              .filter(Boolean)
              .join('\n');

      const tgStatus = getTelegramStatus();
      const effectiveOrigin = (tgStatus.effectiveOrigin ?? '')
        .trim()
        .replace(/\/+$/, '');
      const replyMarkup = effectiveOrigin.startsWith('https://')
        ? {
            inline_keyboard: [
              [
                {
                  text:
                    lang === 'en'
                      ? '📊 Open Trade Excel'
                      : '📊 باز کردن اکسل ترید',
                  web_app: { url: `${effectiveOrigin}/?tab=tradeExcel` },
                },
              ],
            ],
          }
        : undefined;

      const result = tgTarget
        ? await sendTelegramDocument(
            fileBuffer,
            safeFilename,
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            captionHtml,
            tgTarget,
            replyMarkup,
            lang,
          )
        : {
            ok: false,
            detail: apiMsg(
              req,
              'برای ارسال فایل اکسل به تلگرام، ابتدا با حساب تلگرام خود وارد شوید و ربات را استارت کنید.',
              'Sign in with Telegram and start the bot first to receive the Excel file.',
            ),
          };

      const log = addLog({
        id: crypto.randomUUID(),
        ownerChatId,
        alarmId: null,
        symbol: 'EXCEL',
        baseAsset: mode.toUpperCase(),
        targetPrice: null,
        triggeredPrice: null,
        message:
          lang === 'en'
            ? `Trade Excel file (${safeFilename}) · ${totalTrades} trades`
            : `فایل اکسل معاملات (${safeFilename}) · ${totalTrades} معامله`,
        telegramText: telegramHtmlToPlainText(captionHtml),
        eventType: 'triggered',
        deliveryStatus: result.ok ? 'sent' : 'failed',
        detail: result.detail,
        createdAt: new Date().toISOString(),
      });

      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.detail, log });
        return;
      }

      recordAudit(
        req,
        'site_link_sent',
        `tradeExcelXlsx:${mode}`,
        `Sent Trade Excel workbook (${safeFilename}) to Telegram`,
      );
      res.json({ ok: true, detail: result.detail, log });
    },
  );

  // --- Owner-Only Activity Report & User Management ---
  app.get('/api/owner/report', (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const ownerChatId = getActiveChatId();
    const accessUsers = getAccessUsers();
    const allAlarms = getAlarms();
    const auditEvents = getAuditEvents();

    const users: OwnerReportUserSummary[] = [];

    if (ownerChatId) {
      const ownerAlarms = allAlarms.filter(
        (a) => !a.ownerChatId || a.ownerChatId === ownerChatId,
      );
      users.push({
        id: `owner_${ownerChatId}`,
        chatId: ownerChatId,
        firstName: req.authUser?.firstName || 'Owner',
        lastName: req.authUser?.lastName,
        username: req.authUser?.username,
        role: 'owner',
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date().toISOString(),
        activeAlarmsCount: ownerAlarms.filter((a) => a.status === 'active').length,
        triggeredAlarmsCount: ownerAlarms.filter((a) => a.status === 'triggered').length,
        watchlistsCount: getUserWatchlistsCount(ownerChatId),
      });
    }

    for (const u of accessUsers) {
      if (ownerChatId && u.chatId === ownerChatId) continue;
      const userAlarms = u.chatId
        ? allAlarms.filter((a) => a.ownerChatId === u.chatId)
        : [];
      users.push({
        ...u,
        activeAlarmsCount: userAlarms.filter((a) => a.status === 'active').length,
        triggeredAlarmsCount: userAlarms.filter((a) => a.status === 'triggered').length,
        watchlistsCount: u.chatId ? getUserWatchlistsCount(u.chatId) : 0,
      });
    }

    const payload: OwnerReportResponse = {
      ownerChatId,
      totals: {
        users: users.length,
        pending: users.filter((u) => u.role === 'pending').length,
        admins: users.filter((u) => u.role === 'admin' || u.role === 'owner').length,
        banned: users.filter((u) => u.role === 'banned').length,
        activeAlarms: allAlarms.filter((a) => a.status === 'active').length,
        totalEvents: auditEvents.length,
      },
      users,
      events: auditEvents,
    };
    res.json(payload);
  });

  app.post('/api/owner/users/:chatId/role', (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const targetChatId = req.params.chatId.trim();
    if (!targetChatId || targetChatId.length > 64 || !/^[A-Za-z0-9:_-]+$/.test(targetChatId)) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه کاربر معتبر نیست.', 'Invalid user ID.'),
      });
      return;
    }
    const targetRole = req.body?.role;
    if (
      targetRole !== 'admin' &&
      targetRole !== 'member' &&
      targetRole !== 'banned'
    ) {
      res.status(400).json({
        error: apiMsg(req, 'نقش انتخاب‌شده معتبر نیست.', 'Invalid role selected.'),
      });
      return;
    }

    const ownerId = getActiveChatId();
    if (ownerId && targetChatId === ownerId) {
      res.status(400).json({
        error: apiMsg(
          req,
          'نقش مالک اصلی قابل تغییر نیست.',
          'The primary owner role cannot be changed.',
        ),
      });
      return;
    }

    const existing = findAccessUserByChatId(targetChatId);
    const updated = upsertAccessUser({
      chatId: targetChatId,
      username: existing?.username,
      firstName: existing?.firstName,
      lastName: existing?.lastName,
      role: targetRole,
      addedBy: req.authUser?.chatId || ownerId || 'owner',
    });

    const token = getActiveToken();
    if (token && updated.role !== existing?.role) {
      void notifyTargetUserRoleChange(token, updated, updated.role);
    }

    recordAudit(
      req,
      'user_role_change',
      updated.username ? `@${updated.username}` : targetChatId,
      `${existing?.role ?? 'new'} → ${updated.role}`,
      'web',
    );
    res.json({ ok: true, user: updated });
  });

  app.delete('/api/owner/users/:chatId', (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    const targetChatId = req.params.chatId.trim();
    if (!targetChatId || targetChatId.length > 64 || !/^[A-Za-z0-9:_-]+$/.test(targetChatId)) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه کاربر معتبر نیست.', 'Invalid user ID.'),
      });
      return;
    }
    const ownerId = getActiveChatId();
    if (ownerId && targetChatId === ownerId) {
      res.status(400).json({
        error: apiMsg(
          req,
          'مالک اصلی قابل حذف نیست.',
          'The primary owner cannot be removed.',
        ),
      });
      return;
    }
    const existing = findAccessUserByChatId(targetChatId);
    const removed = removeAccessUser(targetChatId);
    if (!removed) {
      res.status(404).json({
        error: apiMsg(req, 'کاربر مورد نظر یافت نشد.', 'User not found.'),
      });
      return;
    }
    recordAudit(
      req,
      'user_removed',
      existing?.username ? `@${existing.username}` : targetChatId,
      'Removed from web Owner Report',
      'web',
    );
    res.json({ ok: true });
  });

  app.delete('/api/owner/audit', (req: OptionalAuthRequest, res) => {
    if (!requireOwnerUser(req, res)) return;
    clearAuditEvents();
    res.json({ ok: true });
  });

  // --- Isolated Per-User Trade Excel & Trade Checklist Database API ---
  app.get('/api/trade-excel', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      userScopeKey: ownerChatId,
      tradeExcel: getTradeExcelState(ownerChatId),
    });
  });

  app.put('/api/trade-excel', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const saved = updateTradeExcelState(req.body ?? {}, ownerChatId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      userScopeKey: ownerChatId,
      updatedAt: saved.updatedAt,
    });
  });

  app.post(
    '/api/trade-excel/share-photo',
    async (req: OptionalAuthRequest, res) => {
      if (!requireAuthUser(req, res)) return;

      const body = (req.body ?? {}) as Record<string, unknown>;
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
      const match = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
        dataUrl,
      );
      if (!match) {
        res.status(400).json({
          ok: false,
          error: apiMsg(
            req,
            'فرمت تصویر نامعتبر است. فقط تصاویر PNG، JPG یا WEBP پشتیبانی می‌شوند.',
            'Invalid image format. Only PNG, JPG, or WEBP data URLs are supported.',
          ),
        });
        return;
      }

      const rawImageBuffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (rawImageBuffer.length === 0 || rawImageBuffer.length > 12 * 1024 * 1024) {
        res.status(400).json({
          ok: false,
          error: apiMsg(
            req,
            'حجم تصویر نامعتبر یا بیش از ۱۲ مگابایت است.',
            'Image payload is empty or exceeds the 12 MB limit.',
          ),
        });
        return;
      }

      let uploadBuffer: Buffer = rawImageBuffer;
      let uploadMimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      let uploadFileName = uploadMimeType === 'image/png' ? 'trade-shot.png' : 'trade-shot.jpg';
      try {
        uploadBuffer = await sharp(rawImageBuffer)
          .rotate()
          .resize({
            width: 1920,
            height: 1920,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .flatten({ background: '#0b0d12' })
          .jpeg({ quality: 90, mozjpeg: true })
          .toBuffer();
        uploadMimeType = 'image/jpeg';
        uploadFileName = 'trade-shot.jpg';
      } catch {
        // Keep original buffer if sharp cannot transcode it
      }

      const rawMode = typeof body.mode === 'string' ? body.mode.trim() : 'live';
      const mode: 'live' | 'backtest' | 'forward' | 'prop' =
        rawMode === 'backtest' || rawMode === 'forward' || rawMode === 'prop'
          ? rawMode
          : 'live';
      const coin =
        typeof body.coin === 'string'
          ? body.coin.trim().toUpperCase().slice(0, 32)
          : '';
      const rawCaption =
        typeof body.caption === 'string' ? body.caption.trim().slice(0, 600) : '';

      const escapeHtml = (s: string): string =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const ownerChatId = resolveOwnerChatId(req);
      const tgTarget = resolveTelegramDeliveryTarget(ownerChatId);
      const lang = getRequestLanguage(req);

      const modeLabel =
        lang === 'en'
          ? mode === 'backtest'
            ? 'Backtest'
            : mode === 'forward'
              ? 'Forward Test'
              : mode === 'prop'
                ? 'Prop'
                : 'Trade Excel'
          : mode === 'backtest'
            ? 'بک‌تست'
            : mode === 'forward'
              ? 'فوروارد تست'
              : mode === 'prop'
                ? 'پراپ'
                : 'اکسل ترید';

      const headerLine = coin
        ? lang === 'en'
          ? `📸 <b>${escapeHtml(coin)} · ${escapeHtml(modeLabel)}</b>`
          : `📸 <b>${escapeHtml(coin)} · ${escapeHtml(modeLabel)}</b>`
        : lang === 'en'
          ? `📸 <b>${escapeHtml(modeLabel)} Position Shot</b>`
          : `📸 <b>تصویر پوزیشن ${escapeHtml(modeLabel)}</b>`;

      const captionHtml = [headerLine, rawCaption ? escapeHtml(rawCaption) : '']
        .filter(Boolean)
        .join('\n\n');

      const result = tgTarget
        ? await sendTelegramPhoto(
            uploadBuffer,
            captionHtml,
            tgTarget,
            undefined,
            lang,
            uploadMimeType,
            uploadFileName,
          )
        : {
            ok: false,
            detail: apiMsg(
              req,
              'ابتدا ربات را در بخش تنظیمات تلگرام متصل کنید.',
              'Connect the Telegram bot in settings first.',
            ),
          };

      const log = addLog({
        id: crypto.randomUUID(),
        ownerChatId,
        alarmId: null,
        symbol: 'EXCEL',
        baseAsset: coin || mode.toUpperCase(),
        targetPrice: null,
        triggeredPrice: null,
        message: rawCaption
          ? `${coin ? `${coin} · ` : ''}${rawCaption}`
          : lang === 'en'
            ? `Shared ${modeLabel} snapshot${coin ? ` (${coin})` : ''}`
            : `ارسال تصویر ${modeLabel}${coin ? ` (${coin})` : ''}`,
        telegramText: telegramHtmlToPlainText(captionHtml),
        eventType: 'triggered',
        deliveryStatus: result.ok ? 'sent' : 'failed',
        detail: result.detail,
        createdAt: new Date().toISOString(),
      });

      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.detail, log });
        return;
      }

      res.json({ ok: true, detail: result.detail, log });
    },
  );

  app.get('/api/trade-checklist', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      userScopeKey: ownerChatId,
      tradeChecklist: getTradeChecklistState(ownerChatId),
    });
  });

  app.put('/api/trade-checklist', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const saved = updateTradeChecklistState(req.body ?? {}, ownerChatId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      userScopeKey: ownerChatId,
      tradeChecklist: saved,
    });
  });

  // LiveCoinWatch Glass Pro Market Screener & Personal Workspace API
  const resolveLcwScope = (req: OptionalAuthRequest): {
    scopeKey: string;
    telegramUser: { id: string; first_name?: string; username?: string } | null;
  } => {
    if (req.authUser?.chatId) {
      return {
        scopeKey: `tg:${req.authUser.chatId}`,
        telegramUser: {
          id: req.authUser.chatId,
          first_name: req.authUser.firstName,
          username: req.authUser.username,
        },
      };
    }
    const wsId = req.workspaceId || resolveOwnerChatId(req);
    return {
      scopeKey: `ws:${wsId}`,
      telegramUser: null,
    };
  };

  // Strict RBAC verification for LiveCoinWatch API Control Center
  // Supports verified Telegram Owner/Admin sessions AND Firebase Auth Google Admin tokens
  const resolveLcwAdminContext = async (
    req: OptionalAuthRequest,
  ): Promise<{
    isAdmin: boolean;
    actor: string | null;
    method: 'telegram' | 'firebase' | null;
    email?: string | null;
  }> => {
    // 1. Verified Telegram Owner/Admin session
    if (req.authUser) {
      const tgRole = resolveTelegramUserRole(
        req.authUser.chatId,
        req.authUser.username,
      );
      if (tgRole === 'owner' || tgRole === 'admin') {
        const actor = req.authUser.username
          ? `tg:@${req.authUser.username}`
          : `tg:${req.authUser.chatId}`;
        return { isAdmin: true, actor, method: 'telegram' };
      }
    }

    // 2. Verified Firebase ID Token (Google Sign-In admin)
    const rawFbHeader = req.headers['x-firebase-token'];
    const fbToken =
      typeof rawFbHeader === 'string' ? rawFbHeader.trim() : '';
    if (fbToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(fbToken);
        const email = decoded.email || '';
        const dbUser = await getOrCreateUser(decoded.uid, email);
        if (dbUser?.role === 'admin' || isConfiguredAdminEmail(email)) {
          return {
            isAdmin: true,
            actor: email ? `google:${email}` : `google:${decoded.uid}`,
            method: 'firebase',
            email,
          };
        }
      } catch {
        // Invalid or expired Firebase token
      }
    }

    return { isAdmin: false, actor: null, method: null };
  };

  const requireLcwAdmin = async (
    req: OptionalAuthRequest,
    res: Response,
  ): Promise<{ actor: string; method: 'telegram' | 'firebase' } | null> => {
    if (rejectIfInvalidOrBlocked(req, res)) return null;
    const ctx = await resolveLcwAdminContext(req);
    if (!ctx.isAdmin || !ctx.actor || !ctx.method) {
      res.status(403).json({
        error: apiMsg(
          req,
          'دسترسی ادمین لازم است. با حساب مجاز تلگرام یا حساب ادمین گوگل وارد شوید.',
          'Administrator privileges required. Sign in with the authorized Telegram admin or Google administrator account.',
        ),
      });
      return null;
    }
    return { actor: ctx.actor, method: ctx.method };
  };

  app.get('/api/lcw/status', async (req: OptionalAuthRequest, res) => {
    try {
      const tg = getTelegramStatus(false);
      const adminCtx = await resolveLcwAdminContext(req);
      const statusInfo = await getLcwApiStatus(
        Boolean(tg.hasToken),
        tg.botUsername || null,
        adminCtx.isAdmin,
      );
      res.json(statusInfo);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'بررسی وضعیت LiveCoinWatch ناموفق بود.',
                'Failed to check LiveCoinWatch status.',
              ),
      });
    }
  });

  // Real-Time Shared Market Data SSE Stream (all users share one LiveCoinWatch collector)
  app.get('/api/lcw/stream', async (req: OptionalAuthRequest, res) => {
    const currency = sanitizeQuoteCurrency(req.query.currency);
    try {
      await ensureControlCenterInitialized();
    } catch {
      // Allow SSE stream to connect cleanly even while DB warms up
    }
    const unsubscribe = registerLcwSseClient(res, currency);
    req.on('close', () => {
      unsubscribe();
    });
  });

  // --- API CONTROL CENTER (Strict Admin-Only Endpoints) ---
  app.get('/api/lcw/admin/access', async (req: OptionalAuthRequest, res) => {
    const ctx = await resolveLcwAdminContext(req);
    res.json({
      isAdmin: ctx.isAdmin,
      actor: ctx.isAdmin ? ctx.actor : null,
      method: ctx.isAdmin ? ctx.method : null,
      email: ctx.isAdmin ? (ctx.email ?? null) : null,
    });
  });

  app.get('/api/lcw/admin/control-center', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      const snapshot = await getControlCenterSnapshot();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در بارگذاری مرکز کنترل API.',
                'Failed to load API Control Center.',
              ),
      });
    }
  });

  app.post('/api/lcw/admin/profiles/test-raw', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (apiKey.length < 8 || apiKey.length > 256) {
      res.status(400).json({
        error: apiMsg(
          req,
          'لطفاً یک کلید معتبر LiveCoinWatch وارد کنید.',
          'Please enter a valid LiveCoinWatch API key.',
        ),
      });
      return;
    }
    try {
      const result = await probeRawKeyCredits(apiKey, 10_000);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'تست کلید API ناموفق بود.', 'Failed to test API key.'),
      });
    }
  });

  app.post('/api/lcw/admin/profiles/test-all', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      const results = await testAllApiProfiles(admin.actor);
      const snapshot = await getControlCenterSnapshot();
      res.json({ results, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'تست پروفایل‌های API ناموفق بود.', 'Failed to test API profiles.'),
      });
    }
  });

  app.post('/api/lcw/admin/profiles', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : '';
      const priority =
        req.body?.priority !== undefined ? Number(req.body.priority) : undefined;
      const enabled =
        req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true;

      const created = await createApiProfile(
        { name, apiKey, priority, enabled },
        admin.actor,
      );
      const snapshot = await getControlCenterSnapshot();
      res.status(201).json({ ...created, snapshot });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'ایجاد پروفایل API ناموفق بود.', 'Failed to create API profile.'),
      });
    }
  });

  app.patch('/api/lcw/admin/profiles/:id', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه پروفایل معتبر نیست.', 'Invalid profile ID.'),
      });
      return;
    }
    try {
      const profile = await updateApiProfile(
        id,
        {
          name: typeof req.body?.name === 'string' ? req.body.name : undefined,
          apiKey:
            typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined,
          priority:
            req.body?.priority !== undefined
              ? Number(req.body.priority)
              : undefined,
          enabled:
            typeof req.body?.enabled === 'boolean'
              ? req.body.enabled
              : undefined,
        },
        admin.actor,
      );
      const snapshot = await getControlCenterSnapshot();
      res.json({ profile, snapshot });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'ویرایش پروفایل API ناموفق بود.', 'Failed to update API profile.'),
      });
    }
  });

  app.delete('/api/lcw/admin/profiles/:id', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه پروفایل معتبر نیست.', 'Invalid profile ID.'),
      });
      return;
    }
    try {
      await deleteApiProfile(id, admin.actor);
      const snapshot = await getControlCenterSnapshot();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'حذف پروفایل API ناموفق بود.', 'Failed to delete API profile.'),
      });
    }
  });

  app.post('/api/lcw/admin/profiles/:id/test', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه پروفایل معتبر نیست.', 'Invalid profile ID.'),
      });
      return;
    }
    try {
      const result = await testApiProfileById(id, admin.actor);
      const snapshot = await getControlCenterSnapshot();
      res.json({ ...result, snapshot });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'تست پروفایل API ناموفق بود.', 'Failed to test API profile.'),
      });
    }
  });

  app.post('/api/lcw/admin/budget-estimate', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      await ensureControlCenterInitialized();
      const interval = Math.max(
        1,
        Math.min(3600, Math.round(Number(req.body?.intervalSeconds) || 30)),
      );
      const reserve =
        req.body?.dailyCreditReserve !== undefined
          ? Math.max(0, Math.round(Number(req.body.dailyCreditReserve)))
          : undefined;
      const estimate = calculateCreditBudget(interval, reserve);
      res.json(estimate);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'محاسبه بودجه کردیت ناموفق بود.', 'Failed to calculate credit budget.'),
      });
    }
  });

  app.patch('/api/lcw/admin/config', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const config = await updateControlConfiguration(
        {
          selectionMode: body.selectionMode,
          activeProfileId: body.activeProfileId,
          syncRunning: body.syncRunning,
          refreshIntervalSeconds: body.refreshIntervalSeconds,
          maxRequestsPerMinute: body.maxRequestsPerMinute,
          maxRequestsPerHour: body.maxRequestsPerHour,
          maxRequestsPerDay: body.maxRequestsPerDay,
          dailyCreditReserve: body.dailyCreditReserve,
          maxSimultaneousRequests: body.maxSimultaneousRequests,
          requestTimeoutMs: body.requestTimeoutMs,
          retryCount: body.retryCount,
          retryDelayMs: body.retryDelayMs,
          adminPreferences: body.adminPreferences,
        },
        admin.actor,
      );
      const snapshot = await getControlCenterSnapshot();
      res.json({ config, snapshot });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'بروزرسانی تنظیمات مرکز کنترل API ناموفق بود.',
                'Failed to update API Control Center configuration.',
              ),
      });
    }
  });

  app.post('/api/lcw/admin/sync/:action', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    const action = req.params.action;
    if (
      action !== 'start' &&
      action !== 'pause' &&
      action !== 'resume' &&
      action !== 'force_refresh'
    ) {
      res.status(400).json({
        error: apiMsg(req, 'دستور همگام‌سازی معتبر نیست.', 'Invalid sync action.'),
      });
      return;
    }
    try {
      const snapshot = await controlSyncAction(action, admin.actor);
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'اجرای فرمان همگام‌سازی ناموفق بود.',
                'Failed to execute synchronization command.',
              ),
      });
    }
  });

  app.post('/api/lcw/admin/reset-stats', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      await resetUsageStatistics(admin.actor);
      const snapshot = await getControlCenterSnapshot();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'بازنشانی آمار مصرف ناموفق بود.', 'Failed to reset usage statistics.'),
      });
    }
  });

  app.post('/api/lcw/admin/reset-config', async (req: OptionalAuthRequest, res) => {
    const admin = await requireLcwAdmin(req, res);
    if (!admin) return;
    try {
      await resetControlConfiguration(admin.actor);
      const snapshot = await getControlCenterSnapshot();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'بازنشانی تنظیمات کنترل ناموفق بود.', 'Failed to reset control configuration.'),
      });
    }
  });

  app.get('/api/lcw/overview', async (req: OptionalAuthRequest, res) => {
    try {
      const force = req.query.force === '1' || req.query.force === 'true';
      const overview = await getLcwOverview(force);
      res.json(overview);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'دریافت نمای کلی بازار ناموفق بود.', 'Failed to load market overview.'),
      });
    }
  });

  app.get('/api/lcw/icon', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '?';
    const src = typeof req.query.src === 'string' ? req.query.src : null;
    const color = typeof req.query.color === 'string' ? req.query.color : null;
    try {
      const asset = await fetchLcwCoinIconWithFallback({ code, src, color });
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(asset.buffer);
    } catch {
      const safe = code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 3) || '?';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#4F46E5"/><text x="32" y="34" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${safe}</text></svg>`;
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).send(svg);
    }
  });

  app.get('/api/lcw/coins', async (req: OptionalAuthRequest, res) => {
    try {
      const currency = sanitizeQuoteCurrency(req.query.currency);
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 200;
      const btcVolume = req.query.btcVolume === '1' || req.query.btcVolume === 'true';
      const force = req.query.force === '1' || req.query.force === 'true';
      const data = await getLcwCoins({ currency, limit, btcVolume, force });
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در دریافت فهرست کوین‌های LiveCoinWatch.',
                'Failed to load LiveCoinWatch coins list.',
              ),
      });
    }
  });

  app.get('/api/lcw/coins/:code/history', async (req: OptionalAuthRequest, res) => {
    try {
      const code = String(req.params.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      if (!code || code.length > 96) {
        res.status(400).json({
          error: apiMsg(req, 'کد کوین معتبر نیست.', 'Invalid coin code.'),
        });
        return;
      }
      const currency = sanitizeQuoteCurrency(req.query.currency);
      const timeframe = sanitizeChartTimeframe(req.query.timeframe);
      const force = req.query.force === '1' || req.query.force === 'true';
      const data = await getLcwCoinHistory({ code, timeframe, currency, force });
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'خطا در دریافت تاریخچه قیمت کوین.', 'Failed to load coin history.'),
      });
    }
  });

  app.get('/api/lcw/coins/:code', async (req: OptionalAuthRequest, res) => {
    try {
      const code = String(req.params.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      if (!code || code.length > 96) {
        res.status(400).json({
          error: apiMsg(req, 'کد کوین معتبر نیست.', 'Invalid coin code.'),
        });
        return;
      }
      const currency = sanitizeQuoteCurrency(req.query.currency);
      const force = req.query.force === '1' || req.query.force === 'true';
      const detail = await getLcwCoinSingle(code, currency, force);
      res.setHeader('Cache-Control', 'no-store');
      res.json(detail);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'خطا در دریافت جزئیات کوین.', 'Failed to load coin details.'),
      });
    }
  });

  app.post('/api/lcw/sparklines', async (req: OptionalAuthRequest, res) => {
    try {
      const codes = Array.isArray(req.body?.codes) ? req.body.codes : [];
      const currency = sanitizeQuoteCurrency(req.body?.currency);
      const sparklines = await getLcwSparklinesBatch(codes, currency);
      res.json({ sparklines });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'خطا در دریافت اسپارک‌لاین‌ها.', 'Failed to load sparklines.'),
      });
    }
  });

  app.post('/api/lcw/liquidity', async (req: OptionalAuthRequest, res) => {
    try {
      const codes = Array.isArray(req.body?.codes) ? req.body.codes : [];
      const currency = sanitizeQuoteCurrency(req.body?.currency);
      const liquidity = await getLcwLiquidityBatch(codes, currency);
      res.json({ liquidity });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'خطا در دریافت نقدینگی کوین‌ها.', 'Failed to load liquidity batch.'),
      });
    }
  });

  app.get('/api/lcw/workspace', (req: OptionalAuthRequest, res) => {
    const { scopeKey, telegramUser } = resolveLcwScope(req);
    const workspace = getLcwWorkspace(scopeKey);
    res.json({ workspace, telegramUser });
  });

  app.patch('/api/lcw/workspace', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const patch = req.body && typeof req.body === 'object' ? req.body : {};
    const workspace = patchLcwWorkspace(scopeKey, patch);
    res.json({ workspace });
  });

  app.post('/api/lcw/workspace/reset', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const mode = req.body?.mode === 'full' ? 'full' : 'filters';
    const workspace = resetLcwWorkspace(scopeKey, mode);
    res.json({ workspace });
  });

  app.post('/api/lcw/workspace/groups', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      res.status(400).json({
        error: apiMsg(req, 'نام گروه الزامی است.', 'Group name is required.'),
      });
      return;
    }
    const workspace = upsertLcwCustomGroup(scopeKey, {
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      name,
      color: typeof req.body?.color === 'string' ? req.body.color : undefined,
      coinCodes: Array.isArray(req.body?.coinCodes) ? req.body.coinCodes : [],
    });
    res.json({ workspace });
  });

  app.delete('/api/lcw/workspace/groups/:id', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const workspace = deleteLcwCustomGroup(scopeKey, String(req.params.id || ''));
    res.json({ workspace });
  });

  app.post('/api/lcw/workspace/layouts', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || !req.body?.config) {
      res.status(400).json({
        error: apiMsg(
          req,
          'نام و تنظیمات چیدمان الزامی است.',
          'Layout name and config are required.',
        ),
      });
      return;
    }
    const workspace = saveLcwWorkspaceLayout(scopeKey, name, req.body.config);
    res.json({ workspace });
  });

  app.post('/api/lcw/workspace/layouts/:id/restore', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const workspace = restoreLcwWorkspaceLayout(scopeKey, String(req.params.id || ''));
    res.json({ workspace });
  });

  app.delete('/api/lcw/workspace/layouts/:id', (req: OptionalAuthRequest, res) => {
    const { scopeKey } = resolveLcwScope(req);
    const workspace = deleteLcwWorkspaceLayout(scopeKey, String(req.params.id || ''));
    res.json({ workspace });
  });

  // ============================================================================
  // Private Admin Settings API (/api/admin/*)
  // Strictly verifies Telegram WebApp initData HMAC-SHA256 signature on EVERY
  // request and allows ONLY TELEGRAM_ADMIN_USERNAME (default: Meapii) or
  // TELEGRAM_ADMIN_ID. All unauthorized requests receive HTTP 403 Forbidden.
  // ============================================================================
  interface TelegramAdminRequest extends OptionalAuthRequest {
    verifiedTelegramAdmin?: TelegramUser;
  }

  function extractTelegramInitData(req: Request): string {
    const headerVal = req.headers['x-telegram-init-data'];
    if (typeof headerVal === 'string' && headerVal.trim()) {
      return headerVal.trim();
    }
    const authHeader = req.headers.authorization;
    if (
      typeof authHeader === 'string' &&
      authHeader.toLowerCase().startsWith('tma ')
    ) {
      return authHeader.slice(4).trim();
    }
    return '';
  }

  const requireTelegramAdminInitData = (
    req: TelegramAdminRequest,
    res: Response,
    next: NextFunction,
  ): void => {
    const initData = extractTelegramInitData(req);
    const botToken = getActiveToken();
    if (!initData || !botToken) {
      res.status(403).json({
        error: apiMsg(
          req,
          'دسترسی مجاز نیست: احراز هویت ادمین مینی‌اپ تلگرام الزامی است.',
          'Forbidden: Telegram WebApp admin authentication required.',
        ),
      });
      return;
    }

    const verified = verifyTelegramWebAppInitData(
      initData,
      botToken,
      getRequestLanguage(req),
    );
    if (!verified.ok || !verified.user) {
      res.status(403).json({
        error: apiMsg(
          req,
          'دسترسی مجاز نیست: امضای initData تلگرام نامعتبر یا منقضی شده است.',
          'Forbidden: Invalid or expired Telegram initData signature.',
        ),
      });
      return;
    }

    if (!isStrictTelegramAdmin(verified.user)) {
      res.status(403).json({
        error: apiMsg(
          req,
          'دسترسی مجاز نیست: سطح دسترسی ادمین لازم است.',
          'Forbidden: Admin privileges required.',
        ),
      });
      return;
    }

    req.verifiedTelegramAdmin = verified.user;
    next();
  };

  app.get('/api/admin/access', (req: TelegramAdminRequest, res) => {
    const initData = extractTelegramInitData(req);
    const botToken = getActiveToken();
    if (!initData || !botToken) {
      res.json({ authorized: false, user: null });
      return;
    }
    const verified = verifyTelegramWebAppInitData(
      initData,
      botToken,
      getRequestLanguage(req),
    );
    if (!verified.ok || !verified.user || !isStrictTelegramAdmin(verified.user)) {
      res.json({ authorized: false, user: null });
      return;
    }
    res.json({
      authorized: true,
      user: verified.user,
      adminUsername: getConfiguredAdminUsername(),
    });
  });

  app.use('/api/admin', requireTelegramAdminInitData);

  app.get('/api/admin/config', (_req: TelegramAdminRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      config: getAdminConfig(),
      adminUsername: getConfiguredAdminUsername(),
      botTokenConfigured: Boolean(getActiveToken()),
    });
  });

  app.put('/api/admin/config', async (req: TelegramAdminRequest, res) => {
    try {
      const adminUser = req.verifiedTelegramAdmin;
      const actor = adminUser?.username
        ? `@${adminUser.username}`
        : adminUser?.chatId || 'admin';
      const prevConfig = getAdminConfig();
      const saved = saveAdminConfig(req.body, actor);

      if (saved.apiKeys.publicAppUrl) {
        setPublicAppOrigin(saved.apiKeys.publicAppUrl);
      }

      let lcwSynced = false;
      let lcwWarning: string | undefined;
      if (
        saved.apiKeys.liveCoinWatchApiKey &&
        saved.apiKeys.liveCoinWatchApiKey !==
          prevConfig.apiKeys.liveCoinWatchApiKey
      ) {
        const lcwRes = await syncDynamicLcwApiKey(
          saved.apiKeys.liveCoinWatchApiKey,
          actor,
        );
        lcwSynced = lcwRes.synced;
        if (!lcwRes.ok && lcwRes.error) {
          lcwWarning = lcwRes.error;
        }
      }

      const commandsSynced = await syncTelegramBotCommands(
        getPreferences().language,
        true,
      ).catch(() => false);
      await syncTelegramBotMenuButton(getPreferences().language).catch(() => {});

      if (adminUser) {
        addAuditEvent({
          actorChatId: adminUser.chatId,
          actorName: [adminUser.firstName, adminUser.lastName]
            .filter(Boolean)
            .join(' '),
          actorUsername: adminUser.username,
          actorRole: 'owner',
          action: 'admin_config_updated',
          detail: 'Updated dynamic admin-config.json',
          source: 'web',
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        config: saved,
        lcwSynced,
        lcwWarning,
        commandsSynced,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'ذخیره تنظیمات ادمین ناموفق بود.',
                'Failed to save admin configuration.',
              ),
      });
    }
  });

  // --- Trading Sessions & Trade Scenarios ---
  app.get('/api/sessions', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    res.json(getTradingSessionsState(resolveOwnerChatId(req)));
  });

  app.patch('/api/sessions', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const updated = updateTradingSessionsState(req.body ?? {}, ownerChatId);
    res.json(updated);
  });

  app.post('/api/sessions/send-telegram', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const lang = getRequestLanguage(req);
    const sessionName =
      typeof req.body?.sessionName === 'string' ? req.body.sessionName.trim().slice(0, 80) : '';
    const statusLabel =
      typeof req.body?.statusLabel === 'string' ? req.body.statusLabel.trim().slice(0, 80) : '';
    const countdownLabel =
      typeof req.body?.countdownLabel === 'string'
        ? req.body.countdownLabel.trim().slice(0, 80)
        : '';
    const windowLabel =
      typeof req.body?.windowLabel === 'string' ? req.body.windowLabel.trim().slice(0, 80) : '';
    const checkedItems = Array.isArray(req.body?.checklist)
      ? (req.body.checklist as Array<{ label?: string; checked?: boolean }>)
      : [];
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 800) : '';

    if (!sessionName) {
      res.status(400).json({
        error: apiMsg(req, 'سشن معتبر مشخص نشده است.', 'Invalid trading session payload.'),
      });
      return;
    }

    const esc = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const checklistLines = checkedItems
      .slice(0, 15)
      .map((item) => `${item.checked ? '✅' : '▫️'} ${esc(String(item.label ?? ''))}`)
      .join('\n');

    const html =
      lang === 'en'
        ? [
            `🕒 <b>Trading Session Briefing — ${esc(sessionName)}</b>`,
            statusLabel ? `• Status: <b>${esc(statusLabel)}</b>` : '',
            windowLabel ? `• Window: <code>${esc(windowLabel)}</code>` : '',
            countdownLabel ? `• Timing: ${esc(countdownLabel)}` : '',
            checklistLines ? `\n<b>Checklist:</b>\n${checklistLines}` : '',
            notes ? `\n<b>Playbook Rules:</b>\n${esc(notes)}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `🕒 <b>گزارش سشن معاملاتی — ${esc(sessionName)}</b>`,
            statusLabel ? `• وضعیت: <b>${esc(statusLabel)}</b>` : '',
            windowLabel ? `• بازه زمانی: <code>${esc(windowLabel)}</code>` : '',
            countdownLabel ? `• تایمر: ${esc(countdownLabel)}` : '',
            checklistLines ? `\n<b>چک‌لیست سشن:</b>\n${checklistLines}` : '',
            notes ? `\n<b>قوانین شخصی سشن:</b>\n${esc(notes)}` : '',
          ]
            .filter(Boolean)
            .join('\n');

    const deliveryTarget = resolveTelegramDeliveryTarget(ownerChatId);
    const tgRes = deliveryTarget
      ? await sendTelegramMessage(html, deliveryTarget, undefined, lang)
      : {
          ok: false,
          detail: apiMsg(
            req,
            'برای ارسال به تلگرام، ابتدا وارد ربات تلگرام شوید.',
            'Sign in with Telegram to send session summaries to Telegram.',
          ),
        };

    addLog({
      id: crypto.randomUUID(),
      ownerChatId,
      alarmId: null,
      symbol: 'SESSION',
      baseAsset: 'SESSION',
      targetPrice: null,
      triggeredPrice: null,
      message: telegramHtmlToPlainText(html),
      telegramText: html,
      eventType: 'session',
      deliveryStatus: tgRes.ok ? 'sent' : 'failed',
      detail: tgRes.detail,
      createdAt: new Date().toISOString(),
    });

    if (!tgRes.ok) {
      res.status(400).json({ error: tgRes.detail });
      return;
    }
    res.json({ ok: true, detail: tgRes.detail });
  });

  app.post('/api/sessions/test-alarm', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const lang = getRequestLanguage(req);
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : 'london';
    const mode = req.body?.mode === 'open' ? 'open' : 'pre_open';
    const rawMin = Number(req.body?.minutes);
    const leadMinutes =
      Number.isFinite(rawMin) && rawMin >= 1 && rawMin <= 180 ? Math.round(rawMin) : 15;

    const cfg =
      SESSION_DEFINITIONS.find((s) => s.id === sessionId) ?? SESSION_DEFINITIONS[2];
    const sessionsState = getTradingSessionsState(ownerChatId);
    const now = new Date();
    const displayTz = resolveDisplayTimeZoneName(sessionsState.timezoneMode, 'Asia/Tehran');
    const displayOffsetMin = getZoneOffsetMinutes(now, displayTz);
    const status = computeWindowStatus(
      now,
      cfg.timeZone,
      cfg.openHour,
      cfg.openMinute,
      cfg.closeHour,
      cfg.closeMinute,
      displayOffsetMin,
      !(sessionsState.includeWeekends ?? true),
    );

    const tgRes = await dispatchSessionAlertMessage({
      workspaceKey: ownerChatId ?? '__unowned__',
      cfg,
      status,
      timezoneMode: sessionsState.timezoneMode,
      lang,
      kind: mode,
      leadMinutes,
      notes: sessionsState.sessionNotes?.[cfg.id] ?? '',
      checklist: sessionsState.sessionChecklists?.[cfg.id] ?? [],
      isTest: true,
    });

    if (!tgRes.ok) {
      res.status(400).json({ error: tgRes.detail });
      return;
    }
    res.json({ ok: true, detail: tgRes.detail });
  });

  app.get('/api/scenarios', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const scenarios = getTradeScenarios(ownerChatId);
    const channelId = getScenarioChannelId(ownerChatId);
    const forceFresh = req.query.fresh === '1';
    try {
      const assetMap = new Map<string, WatchlistAsset>();
      for (const s of scenarios) {
        if (!assetMap.has(s.symbol)) {
          assetMap.set(s.symbol, {
            symbol: s.symbol,
            baseAsset: s.baseAsset,
            nameFa: s.baseAsset,
            nameEn: s.baseAsset,
          });
        }
      }
      const assets = Array.from(assetMap.values());
      const tickers = assets.length > 0 ? await getLiveTickers(assets, forceFresh) : [];
      res.json({ scenarios, tickers, channelId });
    } catch {
      res.json({ scenarios, tickers: [], channelId });
    }
  });

  app.patch('/api/scenarios/channel', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const rawChannel = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';
    const saved = setScenarioChannelId(rawChannel, ownerChatId);
    if (rawChannel && !saved) {
      res.status(400).json({
        error: apiMsg(
          req,
          'فرمت آیدی یا یوزرنیم کانال معتبر نیست. مثال: @my_channel یا -1001234567890',
          'Invalid channel format. Example: @my_channel or -1001234567890',
        ),
      });
      return;
    }
    res.json({ ok: true, channelId: saved });
  });

  app.post('/api/scenarios', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    try {
      const body = (req.body ?? {}) as Partial<TradeScenario> & {
        direction?: ScenarioDirection;
        bias?: ScenarioBias;
        status?: ScenarioStatus;
        sessionTag?: ScenarioSessionTag;
      };
      const rawSymbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
      if (!rawSymbol) {
        res.status(400).json({
          error: apiMsg(req, 'نماد ارز را مشخص کنید.', 'Please specify a coin symbol.'),
        });
        return;
      }
      const normSym = rawSymbol.endsWith('USDT') ? rawSymbol : `${rawSymbol}USDT`;
      const known = ownerChatId ? getAllWatchlistAssets(ownerChatId) : [];
      const fromKnown = known.find((a) => a.symbol === normSym);
      if (!fromKnown) {
        const verified = await verifyUsdtSymbol(normSym);
        if (!verified) {
          res.status(400).json({
            error: apiMsg(req, 'جفت‌ارز USDT معتبر پیدا نشد.', 'Valid USDT trading pair not found.'),
          });
          return;
        }
      }
      const scenario = createTradeScenario({ ...body, symbol: normSym, baseAsset: normSym.slice(0, -4) }, ownerChatId);
      if (!scenario) {
        res.status(400).json({
          error: apiMsg(req, 'اطلاعات سناریو نامعتبر است.', 'Invalid scenario payload.'),
        });
        return;
      }
      res.status(201).json({ scenario, scenarios: getTradeScenarios(ownerChatId) });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(req, 'ایجاد سناریو ناموفق بود.', 'Failed to create scenario.'),
      });
    }
  });

  app.patch('/api/scenarios/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const id = req.params.id?.trim();
    if (!id) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه سناریو الزامی است.', 'Scenario ID required.'),
      });
      return;
    }
    const updated = updateTradeScenario(id, req.body ?? {}, ownerChatId);
    if (!updated) {
      res.status(404).json({
        error: apiMsg(req, 'سناریو پیدا نشد.', 'Scenario not found.'),
      });
      return;
    }
    res.json({ scenario: updated, scenarios: getTradeScenarios(ownerChatId) });
  });

  app.delete('/api/scenarios/:id', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const id = req.params.id?.trim();
    if (!id) {
      res.status(400).json({
        error: apiMsg(req, 'شناسه سناریو الزامی است.', 'Scenario ID required.'),
      });
      return;
    }
    const remaining = deleteTradeScenario(id, ownerChatId);
    if (!remaining) {
      res.status(404).json({
        error: apiMsg(req, 'سناریو پیدا نشد.', 'Scenario not found.'),
      });
      return;
    }
    res.json({ ok: true, scenarios: remaining });
  });

  app.post('/api/scenarios/:id/send-telegram', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const id = req.params.id?.trim();
    const targetMode: 'dm' | 'channel' =
      req.body?.target === 'channel' ? 'channel' : 'dm';
    const scenarios = getTradeScenarios(ownerChatId);
    const sc = scenarios.find((s) => s.id === id);
    if (!sc) {
      res.status(404).json({
        error: apiMsg(req, 'سناریو پیدا نشد.', 'Scenario not found.'),
      });
      return;
    }

    const lang = getRequestLanguage(req);
    const esc = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fmt = (n: number | null | undefined) =>
      n !== null && n !== undefined && Number.isFinite(n)
        ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 8 })}`
        : '—';

    const checkSummary =
      sc.checklist.length > 0
        ? sc.checklist.map((c) => `${c.met ? '✅' : '▫️'} ${esc(c.text)}`).join('\n')
        : '';

    const hasLevels = Boolean(
      sc.entryPrice || sc.stopLoss || sc.takeProfit1 || sc.takeProfit2,
    );

    const resolvedBranches =
      Array.isArray(sc.branches) && sc.branches.length > 0
        ? sc.branches
        : [
            {
              id: 'A',
              key: 'A',
              title: sc.title,
              condition: sc.ifCondition,
              image: sc.planAImage,
              priceLevel: null,
            },
            ...(sc.planBTitle || sc.invalidationPrice || sc.elseCondition || sc.planBImage
              ? [
                  {
                    id: 'B',
                    key: 'B',
                    title: sc.planBTitle ?? '',
                    condition: sc.elseCondition,
                    image: sc.planBImage,
                    priceLevel: sc.invalidationPrice,
                  },
                ]
              : []),
            ...(sc.planCTitle || sc.planCPrice || sc.planCCondition || sc.planCImage
              ? [
                  {
                    id: 'C',
                    key: 'C',
                    title: sc.planCTitle ?? '',
                    condition: sc.planCCondition ?? '',
                    image: sc.planCImage,
                    priceLevel: sc.planCPrice ?? null,
                  },
                ]
              : []),
          ];

    const dotCycle = ['🟢', '🟡', '🔵', '🟣', '🔴', '🟠'];
    const lines: string[] = [
      `📌 <b>${esc(sc.title)}</b>`,
      sc.contextNote ? `\n${esc(sc.contextNote)}` : '',
    ];

    const images: Array<{ dataUrl: string; planKey: string; caption?: string }> = [];

    resolvedBranches.forEach((br, idx) => {
      const key = (br.key || String.fromCharCode(65 + idx)).toUpperCase();
      const dot = dotCycle[idx % dotCycle.length];
      const titleSuffix =
        idx > 0 && br.title && br.title !== sc.title ? ` — ${esc(br.title)}` : '';
      const heading =
        lang === 'en'
          ? `${dot} <b>Scenario ${esc(key)}${titleSuffix}</b>`
          : `${dot} <b>سناریو ${esc(key)}${titleSuffix}</b>`;

      const branchImages =
        Array.isArray(br.images) && br.images.length > 0
          ? br.images
          : br.image
            ? [br.image]
            : [];

      const hasContent =
        idx === 0 ||
        Boolean(br.title || br.condition || branchImages.length > 0 || br.priceLevel || hasLevels);
      if (!hasContent) return;

      lines.push(`\n${heading}`);
      if (idx > 0 && br.priceLevel) {
        lines.push(
          lang === 'en'
            ? `• Level: <code>${fmt(br.priceLevel)}</code>`
            : `• سطح: <code>${fmt(br.priceLevel)}</code>`,
        );
      }
      if (br.condition) {
        lines.push(esc(br.condition));
      }
      if (idx === 0 && hasLevels) {
        lines.push(
          lang === 'en'
            ? `• Entry: <code>${fmt(sc.entryPrice)}</code> | SL: <code>${fmt(sc.stopLoss)}</code>`
            : `• ورود: <code>${fmt(sc.entryPrice)}</code> | حد ضرر: <code>${fmt(sc.stopLoss)}</code>`,
        );
        if (sc.takeProfit1 || sc.takeProfit2) {
          lines.push(
            lang === 'en'
              ? `• TP1: <code>${fmt(sc.takeProfit1)}</code> | TP2: <code>${fmt(sc.takeProfit2)}</code>`
              : `• تارگت ۱: <code>${fmt(sc.takeProfit1)}</code> | تارگت ۲: <code>${fmt(sc.takeProfit2)}</code>`,
          );
        }
      }
      if (idx === 0 && checkSummary) {
        lines.push(
          lang === 'en'
            ? `\n<b>Checklist:</b>\n${checkSummary}`
            : `\n<b>شروط تایید:</b>\n${checkSummary}`,
        );
      }
      for (const imgDataUrl of branchImages) {
        images.push({
          dataUrl: imgDataUrl,
          planKey: key,
          caption: heading,
        });
      }
    });

    const html = lines.filter(Boolean).join('\n');

    let destinationTarget = '';
    if (targetMode === 'channel') {
      destinationTarget = getScenarioChannelId(ownerChatId);
      if (!destinationTarget) {
        res.status(400).json({
          error: apiMsg(
            req,
            'ابتدا آیدی یا یوزرنیم کانال تلگرام را در بخش تنظیم کانال بالای سناریوها وارد و ذخیره کنید.',
            'Please set your Telegram channel ID or @username in the Scenarios channel settings first.',
          ),
        });
        return;
      }
    } else {
      destinationTarget =
        req.authUser?.chatId || resolveTelegramDeliveryTarget(ownerChatId) || '';
    }

    const tgRes = destinationTarget
      ? await sendTelegramScenarioPackage({
          htmlText: html,
          targetChatId: destinationTarget,
          images,
          lang,
          isChannel: targetMode === 'channel',
        })
      : {
          ok: false,
          detail: apiMsg(
            req,
            'برای ارسال به پی‌وی تلگرام، ابتدا با حساب تلگرام خود وارد شوید.',
            'Sign in with your Telegram account to send scenarios to your private DM.',
          ),
        };

    addLog({
      id: crypto.randomUUID(),
      ownerChatId,
      alarmId: null,
      symbol: sc.symbol,
      baseAsset: sc.baseAsset,
      targetPrice: sc.entryPrice,
      triggeredPrice: null,
      message: telegramHtmlToPlainText(html),
      telegramText: html,
      eventType: 'scenario',
      deliveryStatus: tgRes.ok ? 'sent' : 'failed',
      detail: tgRes.detail,
      createdAt: new Date().toISOString(),
    });

    if (!tgRes.ok) {
      res.status(400).json({ error: tgRes.detail });
      return;
    }
    res.json({ ok: true, detail: tgRes.detail, target: targetMode });
  });

  // --- Market Liquidity & Sector Flow ---
  app.get('/api/flow', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const marketType = req.query.markets === 'spot' ? 'spot' : 'futures';
    try {
      const data = await getMarketFlowSnapshot(marketType);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در دریافت داده‌های جریان نقدینگی بازار.',
                'Failed to load market flow data.',
              ),
      });
    }
  });

  // --- Macro Economic Calendar, US Indicators & Headlines ---
  app.get('/api/news', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const forceFresh = req.query.fresh === '1';
    try {
      const data = await getMacroNewsDashboard(forceFresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : apiMsg(
                req,
                'خطا در دریافت داده‌های اقتصادی و اخبار.',
                'Failed to load macro economic data.',
              ),
      });
    }
  });

  app.post('/api/news/send-telegram', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const lang = getRequestLanguage(req);

    const customTitle =
      typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const customSummary =
      typeof req.body?.summary === 'string' ? req.body.summary.trim().slice(0, 700) : '';
    const customMeta =
      typeof req.body?.meta === 'string' ? req.body.meta.trim().slice(0, 200) : '';
    const customUrl =
      typeof req.body?.url === 'string' && /^https?:\/\//i.test(req.body.url.trim())
        ? req.body.url.trim().slice(0, 400)
        : '';
    const scope = req.body?.scope === 'today' ? 'today' : 'default';

    const esc = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    let html = '';
    if (customTitle) {
      html =
        lang === 'en'
          ? [
              `📰 <b>Crypto & US Macro News</b>`,
              `• <b>${esc(customTitle)}</b>`,
              customMeta ? `• ${esc(customMeta)}` : '',
              customSummary ? `\n${esc(customSummary)}` : '',
              customUrl ? `\n🔗 <a href="${esc(customUrl)}">Read full article</a>` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `📰 <b>خبر و رویداد مهم</b>`,
              `• <b>${esc(customTitle)}</b>`,
              customMeta ? `• ${esc(customMeta)}` : '',
              customSummary ? `\n${esc(customSummary)}` : '',
              customUrl ? `\n🔗 <a href="${esc(customUrl)}">مطالعه منبع خبر</a>` : '',
            ]
              .filter(Boolean)
              .join('\n');
    } else if (scope === 'today') {
      const data = await getMacroNewsDashboard(false);
      const alarmsState = getMacroNewsAlarmsState(ownerChatId);
      const tz =
        alarmsState.timezoneMode === 'utc'
          ? 'UTC'
          : 'Asia/Tehran';
      const todayKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const todayEvents = data.calendarEvents.filter((ev) => {
        const evKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(ev.timestampMs));
        return evKey === todayKey;
      });
      const listToUse =
        todayEvents.length > 0
          ? todayEvents
          : data.calendarEvents.filter((e) => e.timestampMs >= Date.now()).slice(0, 5);

      const blocks = listToUse.map((e) => {
        const clock = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(new Date(e.timestampMs));
        const statsParts = [
          e.actual ? (lang === 'en' ? `Actual: <b>${esc(e.actual)}</b>` : `اعلام‌شده: <b>${esc(e.actual)}</b>`) : '',
          lang === 'en'
            ? `Prev: <code>${esc(e.previous || '—')}</code>`
            : `قبلی: <code>${esc(e.previous || '—')}</code>`,
          lang === 'en'
            ? `Est: <code>${esc(e.forecast || '—')}</code>`
            : `پیش‌بینی: <code>${esc(e.forecast || '—')}</code>`,
        ].filter(Boolean);
        return [
          `🔹 <b>${esc(lang === 'en' ? e.title : e.titleFa)}</b>`,
          `⏰ ${lang === 'en' ? 'Time' : 'ساعت'} (${tz === 'UTC' ? 'UTC' : lang === 'en' ? 'Tehran' : 'تهران'}): <code>${esc(clock)}</code>`,
          `📊 ${statsParts.join(' | ')}`,
          `❓ ${esc(lang === 'en' ? e.explanationEn : e.explanationFa)}`,
        ].join('\n');
      });

      html =
        blocks.length > 0
          ? [
              lang === 'en' ? `❗️ <b>Key US Economic Releases Today</b>` : `❗️ <b>اخبار مهم امروز اقتصاد آمریکا</b>`,
              '',
              blocks.join('\n\n'),
            ].join('\n')
          : lang === 'en'
            ? 'No key US economic releases scheduled for today.'
            : 'رویداد اقتصادی مهمی برای امروز ثبت نشده است.';
    } else {
      const data = await getMacroNewsDashboard(false);
      const indLines = data.indicators
        .slice(0, 5)
        .map(
          (ind) =>
            `• ${esc(lang === 'en' ? ind.labelEn : ind.labelFa)}: <b>${esc(ind.valueDisplay)}</b>` +
            (ind.secondaryDisplay ? ` (${esc(ind.secondaryDisplay)})` : ''),
        )
        .join('\n');

      const nowMs = Date.now();
      const nextHigh = data.calendarEvents
        .filter((e) => e.timestampMs >= nowMs && e.impact === 'High')
        .slice(0, 6)
        .map(
          (e) =>
            `• [${esc(e.country)}] <b>${esc(lang === 'en' ? e.title : e.titleFa)}</b>` +
            (e.forecast ? ` | Est: <code>${esc(e.forecast)}</code>` : '') +
            (e.previous ? ` | Prev: <code>${esc(e.previous)}</code>` : ''),
        )
        .join('\n');

      html =
        lang === 'en'
          ? [
              `🏛 <b>US Macro Digest & Economic Calendar</b>`,
              indLines ? `\n<b>Official US Indicators:</b>\n${indLines}` : '',
              nextHigh ? `\n<b>Upcoming High-Impact Events:</b>\n${nextHigh}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `🏛 <b>خلاصه شاخص‌های اقتصاد کلان آمریکا و تقویم مهم</b>`,
              indLines ? `\n<b>شاخص‌های رسمی آمریکا (فدرال رزرو):</b>\n${indLines}` : '',
              nextHigh ? `\n<b>رویدادهای مهم پیش‌رو:</b>\n${nextHigh}` : '',
            ]
              .filter(Boolean)
              .join('\n');
    }

    const deliveryTarget = resolveTelegramDeliveryTarget(ownerChatId);
    const tgRes = deliveryTarget
      ? await sendTelegramMessage(html, deliveryTarget, undefined, lang)
      : {
          ok: false,
          detail: apiMsg(
            req,
            'برای ارسال به تلگرام، ابتدا وارد ربات تلگرام شوید.',
            'Sign in with Telegram to send macro news to Telegram.',
          ),
        };

    addLog({
      id: crypto.randomUUID(),
      ownerChatId,
      alarmId: null,
      symbol: 'MACRO',
      baseAsset: 'MACRO',
      targetPrice: null,
      triggeredPrice: null,
      message: telegramHtmlToPlainText(html),
      telegramText: html,
      eventType: 'news',
      deliveryStatus: tgRes.ok ? 'sent' : 'failed',
      detail: tgRes.detail,
      createdAt: new Date().toISOString(),
    });

    if (!tgRes.ok) {
      res.status(400).json({ error: tgRes.detail });
      return;
    }
    res.json({ ok: true, detail: tgRes.detail });
  });

  app.get('/api/news/alarms', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    res.json(getMacroNewsAlarmsState(resolveOwnerChatId(req)));
  });

  app.patch('/api/news/alarms', (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const updated = updateMacroNewsAlarmsState(req.body ?? {}, resolveOwnerChatId(req));
    res.json(updated);
  });

  app.post('/api/news/test-alarm', async (req: OptionalAuthRequest, res) => {
    if (!requireAuthUser(req, res)) return;
    const ownerChatId = resolveOwnerChatId(req);
    const lang = getRequestLanguage(req);
    const eventId = typeof req.body?.eventId === 'string' ? req.body.eventId.trim() : '';
    const mode = req.body?.mode === 'start' ? 'start' : 'pre_release';
    const rawMin = Number(req.body?.minutes);
    const leadMinutes =
      Number.isFinite(rawMin) && rawMin >= 1 && rawMin <= 180 ? Math.round(rawMin) : 10;

    const alarmsState = getMacroNewsAlarmsState(ownerChatId);
    const dashboard = await getMacroNewsDashboard(false);
    const events = dashboard.calendarEvents ?? [];
    const nowMs = Date.now();
    const matched =
      (eventId ? events.find((e) => e.id === eventId) : undefined) ??
      events.find((e) => e.timestampMs > nowMs) ??
      events[0] ?? {
        id: 'sample-cpi-test',
        title: 'US CPI y/y (Sample Test)',
        titleFa: 'شاخص تورم مصرف‌کننده آمریکا (CPI)',
        country: 'USD',
        category: 'inflation' as const,
        dateIso: new Date(nowMs + leadMinutes * 60_000).toISOString(),
        timestampMs: nowMs + leadMinutes * 60_000,
        impact: 'High' as const,
        forecast: '2.8%',
        previous: '2.9%',
        explanationEn: 'Key Federal Reserve inflation gauge affecting BTC liquidity and dollar strength.',
        explanationFa: 'شاخص کلیدی تورم آمریکا با اثر مستقیم بر نقدینگی بیت‌کوین و شاخص دلار.',
      };

    const ov = alarmsState.eventOverrides?.[matched.id];
    const combinedNote = [ov?.note?.trim() ?? '', alarmsState.globalNote?.trim() ?? '']
      .filter(Boolean)
      .join('\n');

    const tgRes = await dispatchMacroNewsAlertMessage({
      workspaceKey: ownerChatId ?? '__unowned__',
      event: matched,
      timezoneMode: alarmsState.timezoneMode,
      lang,
      kind: mode,
      leadMinutes,
      note: combinedNote,
      isTest: true,
    });

    if (!tgRes.ok) {
      res.status(400).json({ error: tgRes.detail });
      return;
    }
    res.json({ ok: true, detail: tgRes.detail });
  });

  // JSON error handler for all /api/* routes so clients never receive HTML 500 pages
  app.use(
    '/api',
    (
      err: unknown,
      req: OptionalAuthRequest,
      res: Response,
      _next: NextFunction,
    ) => {
      console.error('Unhandled API error:', err);
      if (res.headersSent) return;
      res.status(500).json({
        error: apiMsg(
          req,
          'خطای داخلی سرور. لطفاً دوباره تلاش کنید.',
          'Internal server error. Please try again.',
        ),
      });
    },
  );

  app.use('/api', (req: OptionalAuthRequest, res) => {
    res.status(404).json({
      error: apiMsg(req, 'مسیر API پیدا نشد.', 'API endpoint not found.'),
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        allowedHosts: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '7d',
        immutable: true,
      }),
    );
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AlarmView server running on http://0.0.0.0:${PORT}`);
    startBackgroundPriceMonitor();
    startTelegramBotPoller();
    startLcwSharedMarketCollector();
    void preloadWatchlistIcons(getWatchlist().map((w) => w.baseAsset));
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection (guarded):', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception (guarded):', err);
});

void startServer();
