import type {
  AppLanguage,
  TelegramAccessUser,
  TelegramRole,
  TelegramStatus,
  TelegramUser,
} from '../shared/types.ts';
import {
  getAdminConfig,
  getConfiguredAdminUsername,
  isStrictTelegramAdmin,
} from './adminConfig.ts';
import { stampScenarioPlanBadge } from './chartImage.ts';
import {
  approveLoginChallenge,
  type ChallengeMode,
  clearPendingOwnerClaim,
  createLoginChallenge,
  createOneTimeLoginToken,
  getLoginChallengeMeta,
  issueSessionToken,
  setPendingOwnerClaim,
  verifyChallengeOtp,
} from './auth.ts';
import {
  addAuditEvent,
  claimUnownedDataForOwner,
  findAccessUserByChatId,
  findAccessUserByTarget,
  getPreferences,
  getStoredTelegramSettings,
  syncTelegramUserInteraction,
  updateStoredTelegramSettings,
  upsertAccessUser,
} from './store.ts';

interface RuntimeTelegramConfig {
  botToken: string;
  chatId: string;
  ownerChatId: string;
  ownerClaimedAt: string;
  botUsername: string;
  botName: string;
  publicUrl: string;
}

interface KnownChat {
  chatId: string;
  title: string;
  username?: string;
  type: string;
}

interface TelegramUpdateItem {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat?: {
      id: number;
      type: string;
      title?: string;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    from?: {
      id: number;
      is_bot?: boolean;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat?: {
        id: number;
        type: string;
      };
    };
  };
}

const persistedTg = getStoredTelegramSettings();

const runtimeConfig: RuntimeTelegramConfig = {
  botToken: persistedTg.botToken || '',
  chatId: persistedTg.chatId || '',
  ownerChatId: persistedTg.ownerChatId || '',
  ownerClaimedAt: persistedTg.ownerClaimedAt || '',
  botUsername: persistedTg.botUsername || '',
  botName: persistedTg.botName || '',
  publicUrl: persistedTg.publicUrl || '',
};

const knownChats = new Map<string, KnownChat>();
const processedUpdateIds = new Map<number, number>();
const processedCallbackIds = new Map<string, number>();

let detectedPublicOrigin = '';
let lastUpdateOffset = persistedTg.lastUpdateOffset || 0;
let pollerStarted = false;
let pollGeneration = 0;
let activePollController: AbortController | null = null;
let pollTimerHandle: ReturnType<typeof setTimeout> | null = null;
let lastWebhookClearedToken = '';
let lastSyncedCommandsKey = '';

const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,70}$/;
const CHAT_ID_REGEX = /^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/;
const USERNAME_REGEX = /^@?[A-Za-z0-9_]{3,32}$/;

function pruneTimedMap<K>(
  map: Map<K, number>,
  ttlMs: number,
  maxEntries = 500,
): void {
  const cutoff = Date.now() - ttlMs;
  for (const [k, ts] of map.entries()) {
    if (ts < cutoff || map.size > maxEntries) {
      map.delete(k);
    }
  }
}

function claimUpdateId(updateId: number): boolean {
  pruneTimedMap(processedUpdateIds, 10 * 60_000, 1000);
  if (processedUpdateIds.has(updateId)) return false;
  processedUpdateIds.set(updateId, Date.now());
  return true;
}

function claimCallbackId(callbackId: string): boolean {
  pruneTimedMap(processedCallbackIds, 5 * 60_000, 500);
  if (processedCallbackIds.has(callbackId)) return false;
  processedCallbackIds.set(callbackId, Date.now());
  return true;
}

async function callTelegramApi(
  token: string,
  method: string,
  payload: Record<string, unknown>,
  timeoutMs = 10_000,
  externalSignal?: AbortSignal,
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: unknown;
      description?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      result: data.result,
      description: data.description,
    };
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Telegram network error',
    };
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function getBotCommands(lang: AppLanguage) {
  return [
    {
      command: 'start',
      description:
        lang === 'en'
          ? 'Start & open Mini App'
          : 'شروع و ورود به مینی‌اپ',
    },
  ];
}

export async function syncTelegramBotCommands(
  lang: AppLanguage = getPreferences().language,
  force = false,
): Promise<boolean> {
  const token = getActiveToken();
  if (!token) return false;
  const commands = getBotCommands(lang);
  const syncKey = `minimal-v1:${token.slice(0, 12)}:${lang}`;
  if (!force && lastSyncedCommandsKey === syncKey) return true;
  const res = await callTelegramApi(token, 'setMyCommands', { commands });
  if (res.ok) {
    lastSyncedCommandsKey = syncKey;
    return true;
  }
  return false;
}

export function getActiveToken(): string {
  return (
    runtimeConfig.botToken.trim() ||
    (process.env.BOT_TOKEN ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim()
  );
}

export function hasClaimedOwner(): boolean {
  const envAdminId = (
    process.env.TELEGRAM_ADMIN_ID ??
    process.env.TELEGRAM_CHAT_ID ??
    ''
  ).trim();
  if (envAdminId) return true;
  return Boolean(runtimeConfig.ownerClaimedAt && runtimeConfig.ownerChatId);
}

export function getActiveChatId(): string {
  const envAdminId = (
    process.env.TELEGRAM_ADMIN_ID ??
    process.env.TELEGRAM_CHAT_ID ??
    ''
  ).trim();
  if (envAdminId) {
    return envAdminId;
  }
  if (runtimeConfig.ownerClaimedAt && runtimeConfig.ownerChatId) {
    return runtimeConfig.ownerChatId;
  }
  return runtimeConfig.chatId;
}

export function hasConfiguredBotToken(): boolean {
  return Boolean(getActiveToken());
}

export function claimOwnerAccount(tgUser: TelegramUser): void {
  const cleanId = tgUser.chatId.trim();
  if (!cleanId) return;
  const nowIso = new Date().toISOString();
  runtimeConfig.ownerChatId = cleanId;
  runtimeConfig.ownerClaimedAt = nowIso;
  runtimeConfig.chatId = cleanId;
  updateStoredTelegramSettings({
    ownerChatId: cleanId,
    ownerClaimedAt: nowIso,
    chatId: cleanId,
  });
  upsertAccessUser({
    chatId: cleanId,
    username: tgUser.username,
    firstName: tgUser.firstName,
    lastName: tgUser.lastName,
    role: 'owner',
    addedBy: cleanId,
  });
  claimUnownedDataForOwner(cleanId);
  clearPendingOwnerClaim();
}

export function resolveTelegramUserRole(
  chatId: string,
  username?: string,
): TelegramRole {
  const cleanId = chatId.trim();
  const ownerId = getActiveChatId();

  if (ownerId && cleanId === ownerId) {
    return 'owner';
  }

  const configuredAdminUsername = getConfiguredAdminUsername();
  if (configuredAdminUsername && username) {
    const cleanUsernameLower = username.trim().replace(/^@+/, '').toLowerCase();
    if (cleanUsernameLower && cleanUsernameLower === configuredAdminUsername) {
      return 'owner';
    }
  }

  const autoApprove =
    getAdminConfig().botSettings.allowNewUsersAutoApprove !== false;

  const byId = cleanId ? findAccessUserByChatId(cleanId) : undefined;
  if (byId) {
    if (byId.role === 'banned') return 'banned';
    if (byId.role === 'owner' && (ownerId || configuredAdminUsername)) {
      return 'member';
    }
    if (byId.role === 'pending' && autoApprove) {
      return 'member';
    }
    return byId.role;
  }

  if (username) {
    const cleanUname = username.trim().replace(/^@+/, '');
    if (cleanUname) {
      const byUname = findAccessUserByTarget(`@${cleanUname}`);
      if (byUname) {
        if (byUname.role === 'banned') return 'banned';
        if (byUname.role === 'owner' && (ownerId || configuredAdminUsername)) {
          return 'member';
        }
        if (byUname.role === 'pending' && autoApprove) {
          return 'member';
        }
        return byUname.role;
      }
    }
  }

  if (!ownerId && !configuredAdminUsername) {
    return 'owner';
  }

  return autoApprove ? 'member' : 'pending';
}

export function isTelegramUserAuthorized(
  chatId: string,
  username?: string,
): boolean {
  const role = resolveTelegramUserRole(chatId, username);
  return role === 'owner' || role === 'admin' || role === 'member';
}

export function isTelegramUserBanned(
  chatId: string,
  username?: string,
): boolean {
  return resolveTelegramUserRole(chatId, username) === 'banned';
}

export function isTelegramAdminOrOwner(
  chatId: string,
  username?: string,
): boolean {
  const role = resolveTelegramUserRole(chatId, username);
  return role === 'owner' || role === 'admin';
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]'
  );
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isLoopbackHost(lower)) return true;
  if (lower.endsWith('.local') || lower.endsWith('.internal')) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  if (
    lower.includes(':') &&
    (lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:'))
  ) {
    return true;
  }
  return false;
}

export function normalizePublicUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/\s/.test(trimmed)) return null;
  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (
      !parsed.hostname ||
      !parsed.hostname.includes('.') ||
      isPrivateOrLoopbackHost(parsed.hostname)
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function setPublicAppOrigin(origin: string): void {
  if (!origin) return;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (!isLoopbackHost(parsed.hostname)) {
        detectedPublicOrigin = parsed.origin;
      } else if (!detectedPublicOrigin) {
        detectedPublicOrigin = parsed.origin;
      }
    }
  } catch {
    // Ignore invalid origin
  }
}

export function getPublicAppOrigin(): string {
  const dynamicPublicUrl = getAdminConfig().apiKeys.publicAppUrl;
  if (
    dynamicPublicUrl &&
    (dynamicPublicUrl.startsWith('https://') ||
      dynamicPublicUrl.startsWith('http://'))
  ) {
    return dynamicPublicUrl.replace(/\/+$/, '');
  }
  if (runtimeConfig.publicUrl) {
    return runtimeConfig.publicUrl.replace(/\/+$/, '');
  }
  const envUrl = (process.env.APP_URL ?? '').trim();
  if (
    envUrl &&
    envUrl !== 'MY_APP_URL' &&
    (envUrl.startsWith('https://') || envUrl.startsWith('http://'))
  ) {
    return envUrl.replace(/\/+$/, '');
  }
  return detectedPublicOrigin;
}

export async function syncTelegramBotMenuButton(
  lang: AppLanguage = getPreferences().language,
): Promise<void> {
  const token = getActiveToken();
  if (!token) return;
  const origin = getPublicAppOrigin();
  const customLabel = getAdminConfig().botSettings.miniAppButtonLabel?.trim();
  if (origin.startsWith('https://') && !origin.includes('localhost')) {
    await callTelegramApi(token, 'setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: customLabel || (lang === 'en' ? 'Open Mini App' : 'ورود به مینی‌اپ'),
        web_app: { url: origin },
      },
    }).catch(() => {});
  } else {
    await callTelegramApi(token, 'setChatMenuButton', {
      menu_button: { type: 'default' },
    }).catch(() => {});
  }
}

export function maskBotToken(token: string): string {
  if (!token) return '';
  const colonIdx = token.indexOf(':');
  if (colonIdx <= 0) return '****';
  const idPart = token.slice(0, colonIdx);
  const secretPart = token.slice(colonIdx + 1);
  return `${idPart}:${secretPart.slice(0, 4)}...${secretPart.slice(-4)}`;
}

export function isValidBotToken(token: string): boolean {
  return BOT_TOKEN_REGEX.test(token.trim());
}

export function isValidChatId(chatId: string): boolean {
  return CHAT_ID_REGEX.test(chatId.trim());
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getTelegramStatus(forOwner = true): TelegramStatus {
  const token = getActiveToken();
  const chatId = getActiveChatId();
  const hasEnvToken = Boolean(
    (process.env.BOT_TOKEN ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim(),
  );
  return {
    configured: Boolean(token && chatId),
    hasToken: Boolean(token),
    hasChatId: Boolean(chatId),
    hasEnvToken,
    ownerClaimed: hasClaimedOwner(),
    maskedToken: forOwner ? maskBotToken(token) : '',
    chatId: forOwner ? chatId : '',
    botUsername: runtimeConfig.botUsername,
    botName: runtimeConfig.botName,
    publicUrl: forOwner ? runtimeConfig.publicUrl : '',
    effectiveOrigin: forOwner ? getPublicAppOrigin() : '',
  };
}

export async function verifyTelegramBotToken(
  token: string,
  lang: AppLanguage = 'fa',
): Promise<{
  ok: boolean;
  username?: string;
  firstName?: string;
  error?: string;
}> {
  const isEn = lang === 'en';
  const trimmed = token.trim();
  if (!isValidBotToken(trimmed)) {
    return {
      ok: false,
      error: isEn
        ? 'Invalid bot token format (expected something like 123456789:ABC...).'
        : 'فرمت توکن ربات معتبر نیست (باید شبیه 123456789:ABC... باشد).',
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${trimmed}/getMe`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as {
      ok: boolean;
      result?: { username?: string; first_name?: string };
      description?: string;
    };
    if (!res.ok || !data.ok || !data.result) {
      return {
        ok: false,
        error:
          data.description ||
          (isEn
            ? 'Telegram rejected this bot token.'
            : 'توکن توسط تلگرام تایید نشد.'),
      };
    }
    return {
      ok: true,
      username: data.result.username ? `@${data.result.username}` : '',
      firstName: data.result.first_name || 'Telegram Bot',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to connect to Telegram servers.'
            : 'خطا در ارتباط با سرور تلگرام.',
    };
  }
}

export async function setTelegramPublicUrl(
  rawUrl: string,
  lang: AppLanguage = 'fa',
): Promise<{ ok: boolean; status: TelegramStatus; error?: string }> {
  const isEn = lang === 'en';
  const normalized = normalizePublicUrlInput(rawUrl);
  if (normalized === null) {
    return {
      ok: false,
      status: getTelegramStatus(),
      error: isEn
        ? 'Invalid public URL. Enter an address like https://example.com.'
        : 'لینک پابلیک معتبر نیست. آدرس را به شکل https://example.com وارد کنید.',
    };
  }

  runtimeConfig.publicUrl = normalized;
  updateStoredTelegramSettings({ publicUrl: normalized });

  if (getActiveToken()) {
    void syncTelegramBotMenuButton(getPreferences().language);
  }

  return { ok: true, status: getTelegramStatus() };
}

export async function setTelegramConfig(
  input: {
    botToken?: string;
    chatId?: string;
    publicUrl?: string;
  },
  lang: AppLanguage = 'fa',
): Promise<{ ok: boolean; status: TelegramStatus; error?: string }> {
  const isEn = lang === 'en';
  const nextToken =
    typeof input.botToken === 'string' && input.botToken.trim().length > 0
      ? input.botToken.trim()
      : getActiveToken();

  const nextChatId =
    typeof input.chatId === 'string' ? input.chatId.trim() : getActiveChatId();

  let nextPublicUrl = runtimeConfig.publicUrl;
  if (typeof input.publicUrl === 'string') {
    const normalized = normalizePublicUrlInput(input.publicUrl);
    if (normalized === null) {
      return {
        ok: false,
        status: getTelegramStatus(),
        error: isEn
          ? 'Invalid public URL. Enter an address like https://example.com.'
          : 'لینک پابلیک معتبر نیست. آدرس را به شکل https://example.com وارد کنید.',
      };
    }
    nextPublicUrl = normalized;
  }

  if (!nextToken) {
    return {
      ok: false,
      status: getTelegramStatus(),
      error: isEn
        ? 'Please enter a Telegram Bot Token.'
        : 'لطفاً توکن ربات تلگرام (Bot Token) را وارد کنید.',
    };
  }

  const verified = await verifyTelegramBotToken(nextToken, lang);
  if (!verified.ok) {
    return {
      ok: false,
      status: getTelegramStatus(),
      error: verified.error,
    };
  }

  if (nextChatId && !isValidChatId(nextChatId)) {
    return {
      ok: false,
      status: getTelegramStatus(),
      error: isEn
        ? 'Invalid Chat ID format (must be a numeric ID or channel @username).'
        : 'فرمت Chat ID معتبر نیست (باید عدد شناسه چت یا @username کانال باشد).',
    };
  }

  const previousToken = getActiveToken();
  const tokenChanged = nextToken !== previousToken;
  if (tokenChanged) {
    lastUpdateOffset = 0;
    lastSyncedCommandsKey = '';
    lastWebhookClearedToken = '';
    processedUpdateIds.clear();
  }

  runtimeConfig.botToken = nextToken;
  runtimeConfig.botUsername = verified.username || '';
  runtimeConfig.botName = verified.firstName || '';
  if (typeof input.chatId === 'string') {
    runtimeConfig.chatId = nextChatId;
    if (/^\d{5,20}$/.test(nextChatId)) {
      runtimeConfig.ownerChatId = nextChatId;
      if (!runtimeConfig.ownerClaimedAt) {
        runtimeConfig.ownerClaimedAt = new Date().toISOString();
      }
    }
  }
  if (typeof input.publicUrl === 'string') {
    runtimeConfig.publicUrl = nextPublicUrl;
  }

  updateStoredTelegramSettings({
    botToken: runtimeConfig.botToken,
    chatId: runtimeConfig.chatId,
    ownerChatId: runtimeConfig.ownerChatId,
    ownerClaimedAt: runtimeConfig.ownerClaimedAt,
    botUsername: runtimeConfig.botUsername,
    botName: runtimeConfig.botName,
    publicUrl: runtimeConfig.publicUrl,
    lastUpdateOffset,
  });

  if (tokenChanged && pollerStarted) {
    restartTelegramBotPoller();
  } else {
    void syncTelegramBotCommands(getPreferences().language, true);
  }
  void syncTelegramBotMenuButton(getPreferences().language);

  return { ok: true, status: getTelegramStatus() };
}

async function fetchTelegramUserMeta(
  token: string,
  chatId: string,
  timeoutMs = 5000,
): Promise<TelegramUser> {
  const cached = findAccessUserByChatId(chatId);
  const known = knownChats.get(chatId);
  try {
    const res = await callTelegramApi(
      token,
      'getChat',
      { chat_id: chatId },
      timeoutMs,
    );
    if (res.ok && res.result && typeof res.result === 'object') {
      const chatObj = res.result as {
        first_name?: string;
        last_name?: string;
        username?: string;
        title?: string;
      };
      return {
        chatId,
        firstName:
          chatObj.first_name ||
          chatObj.title ||
          cached?.firstName ||
          known?.title ||
          'Telegram User',
        lastName: chatObj.last_name || cached?.lastName,
        username:
          chatObj.username ||
          cached?.username ||
          known?.username?.replace(/^@/, ''),
      };
    }
  } catch {
    // Fallback to cached user info
  }
  return {
    chatId,
    firstName: cached?.firstName || known?.title || 'Telegram User',
    lastName: cached?.lastName,
    username: cached?.username || known?.username?.replace(/^@/, ''),
  };
}

function buildMiniAppStartPayload(
  tgUser: TelegramUser,
  lang: AppLanguage,
): { text: string; replyMarkup?: Record<string, unknown> } {
  const adminCfg = getAdminConfig();
  const origin = getPublicAppOrigin();
  const isHttps = origin.startsWith('https://') && !origin.includes('localhost');

  const safeFirstName = escapeTelegramHtml(
    tgUser.firstName || (lang === 'en' ? 'Friend' : 'دوست'),
  );
  const safeUsername = tgUser.username
    ? `@${escapeTelegramHtml(tgUser.username)}`
    : '';
  const safeChatId = escapeTelegramHtml(tgUser.chatId);

  const customWelcome = adminCfg.botSettings.welcomeMessage?.trim();
  const customBtnLabel = adminCfg.botSettings.miniAppButtonLabel?.trim();

  let text = customWelcome
    ? escapeTelegramHtml(customWelcome)
        .replace(/\{first_name\}/gi, safeFirstName)
        .replace(/\{username\}/gi, safeUsername)
        .replace(/\{chat_id\}/gi, safeChatId)
    : lang === 'en'
      ? `Hello ${safeFirstName}! 👋\nTap the button below to open the Mini App:`
      : `سلام ${safeFirstName} عزیز! 👋\nبرای ورود به مینی‌اپ روی دکمه زیر بزنید:`;

  const buttonText =
    customBtnLabel ||
    (lang === 'en' ? '🚀 Open Mini App' : '🚀 ورود به مینی‌اپ');

  if (isHttps) {
    return {
      text,
      replyMarkup: {
        inline_keyboard: [
          [
            {
              text: buttonText,
              web_app: { url: origin },
            },
          ],
        ],
      },
    };
  }

  if (origin) {
    text = `${text}\n\n🔗 ${escapeTelegramHtml(origin)}`;
  }

  return { text };
}

export async function sendMiniAppWelcomeMessage(
  token: string,
  chatId: string,
  tgUser: TelegramUser,
): Promise<void> {
  const lang = getPreferences(chatId).language;
  const payload = buildMiniAppStartPayload(tgUser, lang);
  await callTelegramApi(token, 'sendMessage', {
    chat_id: chatId,
    text: payload.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(payload.replyMarkup ? { reply_markup: payload.replyMarkup } : {}),
  });
}

export async function initiateTelegramIdLogin(
  rawInput: string,
  langHint?: AppLanguage,
): Promise<{
  ok: boolean;
  delivery?: 'code_sent' | 'needs_bot_start';
  blocked?: 'banned' | 'pending';
  challengeId?: string;
  chatId?: string;
  mode?: ChallengeMode;
  botUsername?: string;
  botStartUrl?: string;
  error?: string;
}> {
  const reqLang = langHint ?? getPreferences().language;
  const isReqEn = reqLang === 'en';
  const token = getActiveToken();
  if (!token) {
    return {
      ok: false,
      error: isReqEn
        ? 'Please configure the Telegram bot token in Settings first.'
        : 'ابتدا توکن ربات تلگرام را در تنظیمات وارد کنید.',
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: isReqEn
        ? 'Please enter your numeric Telegram ID.'
        : 'لطفاً آیدی عددی تلگرام خود را وارد کنید.',
    };
  }

  let targetChatId = '';
  if (/^\d{5,20}$/.test(trimmed)) {
    targetChatId = trimmed;
  } else if (USERNAME_REGEX.test(trimmed)) {
    const existing = findAccessUserByTarget(
      trimmed.startsWith('@') ? trimmed : `@${trimmed}`,
    );
    if (existing?.chatId && /^\d{5,20}$/.test(existing.chatId)) {
      targetChatId = existing.chatId;
    } else {
      return {
        ok: false,
        error: isReqEn
          ? 'Please enter your numeric Telegram ID (e.g., 123456789).'
          : 'لطفاً آیدی عددی تلگرام خود (مثلاً 123456789) را وارد کنید.',
      };
    }
  } else {
    return {
      ok: false,
      error: isReqEn
        ? 'Invalid ID format. Please enter your numeric Telegram ID.'
        : 'فرمت آیدی معتبر نیست. لطفاً آیدی عددی تلگرام خود را وارد کنید.',
    };
  }

  const userLang = langHint ?? getPreferences(targetChatId).language;
  const isUserEn = userLang === 'en';
  const claimingOwner = !hasClaimedOwner();
  const mode: ChallengeMode = claimingOwner ? 'claim_owner' : 'login';

  if (!claimingOwner) {
    const role = resolveTelegramUserRole(targetChatId);
    if (role === 'banned') {
      return {
        ok: false,
        blocked: 'banned',
        error: isUserEn
          ? 'Access for this Telegram account has been blocked by the primary owner.'
          : 'دسترسی این حساب تلگرام توسط مالک اصلی مسدود شده است.',
      };
    }
    if (role === 'pending') {
      return {
        ok: false,
        blocked: 'pending',
        error: isUserEn
          ? 'This Telegram ID has not been approved by the primary owner yet.'
          : 'این آیدی هنوز توسط مالک اصلی تایید نشده است.',
      };
    }
  }

  // Fast path: avoid a blocking getChat round-trip when user metadata is already known
  const cachedAccess = findAccessUserByChatId(targetChatId);
  const cachedKnown = knownChats.get(targetChatId);
  const tgUser: TelegramUser =
    cachedAccess || cachedKnown
      ? {
          chatId: targetChatId,
          firstName:
            cachedAccess?.firstName || cachedKnown?.title || 'Telegram User',
          lastName: cachedAccess?.lastName,
          username:
            cachedAccess?.username || cachedKnown?.username?.replace(/^@/, ''),
        }
      : await fetchTelegramUserMeta(token, targetChatId, 1500);

  const challenge = createLoginChallenge({
    mode,
    targetChatId,
    withOtp: true,
    userHint: tgUser,
  });

  if (challenge.cooldownRemainingSec) {
    return {
      ok: false,
      error: isUserEn
        ? `Please wait ${challenge.cooldownRemainingSec} seconds before requesting another code.`
        : `لطفاً ${challenge.cooldownRemainingSec} ثانیه دیگر صبر کنید.`,
    };
  }

  if (mode === 'claim_owner') {
    setPendingOwnerClaim(targetChatId, challenge.id);
  }

  const cleanUsername = runtimeConfig.botUsername.replace(/^@/, '');
  const startPrefix = mode === 'claim_owner' ? 'claim_' : 'login_';
  const botStartUrl = cleanUsername
    ? `https://t.me/${cleanUsername}?start=${startPrefix}${challenge.id}`
    : '';

  const lang = getPreferences(targetChatId).language;
  const codeText = challenge.code ?? '';
  const html =
    lang === 'en'
      ? `🔐 <b>Login Code:</b> <code>${codeText}</code>`
      : `🔐 <b>کد ورود ۶ رقمی:</b> <code>${codeText}</code>`;

  const sent = await callTelegramApi(token, 'sendMessage', {
    chat_id: targetChatId,
    text: html,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: lang === 'en' ? '✅ Approve Login' : '✅ تایید ورود',
            callback_data: `approve:${challenge.id}`,
          },
        ],
      ],
    },
  });

  if (!sent.ok) {
    const desc = (sent.description ?? '').toLowerCase();
    const needsStart =
      desc.includes('initiate conversation') ||
      desc.includes('chat not found') ||
      desc.includes('bot was blocked') ||
      desc.includes('user is deactivated') ||
      desc.includes('forbidden');

    if (needsStart) {
      return {
        ok: true,
        delivery: 'needs_bot_start',
        challengeId: challenge.id,
        chatId: targetChatId,
        mode,
        botUsername: runtimeConfig.botUsername,
        botStartUrl,
      };
    }

    return {
      ok: false,
      error:
        sent.description ||
        (isUserEn
          ? 'Failed to send verification code to Telegram.'
          : 'ارسال کد تایید به تلگرام انجام نشد.'),
    };
  }

  return {
    ok: true,
    delivery: 'code_sent',
    challengeId: challenge.id,
    chatId: targetChatId,
    mode,
    botUsername: runtimeConfig.botUsername,
    botStartUrl,
  };
}

export async function completeChallengeOtpVerification(
  challengeId: string,
  code: string,
  lang: AppLanguage = 'fa',
): Promise<{
  ok: boolean;
  user?: TelegramUser;
  role?: TelegramRole;
  sessionToken?: string;
  mode?: ChallengeMode;
  error?: string;
}> {
  const isEn = lang === 'en';
  const token = getActiveToken();
  const check = verifyChallengeOtp(challengeId, code);
  if (!check.ok || !check.chatId) {
    return {
      ok: false,
      error:
        check.reason === 'locked'
          ? isEn
            ? 'Too many failed attempts. Please request a new code.'
            : 'تعداد تلاش‌های اشتباه بیش از حد مجاز بود. لطفاً کد جدید بگیرید.'
          : check.reason === 'expired'
            ? isEn
              ? 'Verification code expired. Please request a new one.'
              : 'کد تایید منقضی شده است. دوباره کد جدید دریافت کنید.'
            : isEn
              ? 'The 6-digit verification code is incorrect.'
              : 'کد ۶ رقمی واردشده اشتباه است.',
    };
  }

  const chatId = check.chatId;
  const tgUser =
    check.userHint ??
    (token
      ? await fetchTelegramUserMeta(token, chatId, 1500)
      : { chatId, firstName: 'Owner' });

  if (check.mode === 'claim_owner' && !hasClaimedOwner()) {
    claimOwnerAccount(tgUser);
  }

  const role = resolveTelegramUserRole(tgUser.chatId, tgUser.username);
  if (role === 'banned' || role === 'pending') {
    return {
      ok: false,
      error:
        role === 'banned'
          ? isEn
            ? 'Access for this account has been blocked in the bot.'
            : 'دسترسی این حساب در ربات مسدود شده است.'
          : isEn
            ? 'This account has not been approved by the primary owner yet.'
            : 'این حساب هنوز توسط مالک اصلی تایید نشده است.',
    };
  }

  if (role === 'owner') {
    claimUnownedDataForOwner(tgUser.chatId);
  }

  if (token && check.mode === 'claim_owner') {
    void syncTelegramBotCommands(getPreferences(chatId).language, true);
    void sendMiniAppWelcomeMessage(token, chatId, tgUser);
  }

  return {
    ok: true,
    user: tgUser,
    role,
    sessionToken: issueSessionToken(tgUser),
    mode: check.mode,
  };
}

export async function detectLatestChatId(
  optionalToken?: string,
  lang: AppLanguage = 'fa',
): Promise<{
  ok: boolean;
  chats: KnownChat[];
  error?: string;
}> {
  const isEn = lang === 'en';
  const token = optionalToken?.trim() || getActiveToken();
  if (!token || !isValidBotToken(token)) {
    return {
      ok: false,
      chats: [],
      error: isEn
        ? 'Please enter a valid Telegram bot token first.'
        : 'ابتدا توکن معتبر ربات تلگرام را وارد کنید.',
    };
  }

  try {
    if (!optionalToken?.trim() && knownChats.size > 0) {
      return { ok: true, chats: Array.from(knownChats.values()).reverse() };
    }

    const res = await fetch(
      `https://api.telegram.org/bot${token}/getUpdates?limit=20`,
      { headers: { Accept: 'application/json' } },
    );
    const data = (await res.json()) as {
      ok: boolean;
      description?: string;
      result?: TelegramUpdateItem[];
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        chats: Array.from(knownChats.values()).reverse(),
        error:
          data.description ||
          (isEn
            ? 'Failed to fetch recent bot messages.'
            : 'دریافت پیام‌های اخیر ربات ناموفق بود.'),
      };
    }

    const found = new Map<string, KnownChat>();
    for (const upd of data.result ?? []) {
      const chat = upd.message?.chat;
      if (!chat) continue;
      const cid = String(chat.id);
      const title =
        chat.title ||
        [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
        chat.username ||
        cid;
      const item: KnownChat = {
        chatId: cid,
        title,
        username: chat.username ? `@${chat.username}` : undefined,
        type: chat.type,
      };
      found.set(cid, item);
      knownChats.set(cid, item);
    }

    return {
      ok: true,
      chats: Array.from(found.values()).reverse(),
    };
  } catch (err) {
    return {
      ok: false,
      chats: Array.from(knownChats.values()).reverse(),
      error:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to connect to Telegram API.'
            : 'خطا در اتصال به API تلگرام.',
    };
  }
}

export async function sendTelegramMessage(
  htmlText: string,
  overrideChatId?: string,
  replyMarkup?: Record<string, unknown>,
  lang?: AppLanguage,
  options?: { allowChannelMirror?: boolean },
): Promise<{
  ok: boolean;
  detail: string;
}> {
  const token = getActiveToken();
  const hasExplicitOverride = overrideChatId !== undefined;
  const chatId = hasExplicitOverride
    ? (overrideChatId ?? '').trim()
    : getActiveChatId();
  const effectiveLang = lang ?? getPreferences(chatId || undefined).language;
  const isEn = effectiveLang === 'en';

  if (!token || !chatId) {
    return {
      ok: false,
      detail: isEn
        ? hasExplicitOverride
          ? 'No Telegram account is linked to this workspace.'
          : 'Telegram bot is not configured yet (Bot Token or Chat ID is missing).'
        : hasExplicitOverride
          ? 'حساب تلگرامی به این فضای کاری متصل نیست.'
          : 'ربات تلگرام هنوز تنظیم نشده است (Bot Token یا Chat ID خالی است).',
    };
  }

  try {
    const data = await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });

    if (!data.ok) {
      return {
        ok: false,
        detail: data.description || (isEn ? 'Telegram API error' : 'خطای تلگرام'),
      };
    }

    const resultObj = data.result as { message_id?: number } | undefined;

    // Mirror to public channel only when explicitly requested for the primary owner feed
    const liveCfg = getAdminConfig();
    const channelId = liveCfg.apiKeys.alertChannelId;
    const ownerChatId = getActiveChatId();
    if (
      options?.allowChannelMirror === true &&
      ownerChatId &&
      chatId === ownerChatId &&
      liveCfg.botSettings.broadcastAlertsToChannel &&
      channelId &&
      channelId !== chatId
    ) {
      void callTelegramApi(token, 'sendMessage', {
        chat_id: channelId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }).catch(() => {});
    }

    return {
      ok: true,
      detail: isEn
        ? `Sent (Message #${resultObj?.message_id ?? 'OK'})`
        : `ارسال موفق (Message #${resultObj?.message_id ?? 'OK'})`,
    };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Network error sending Telegram message'
            : 'خطای شبکه در ارسال پیام تلگرام',
    };
  }
}

function clampTelegramHtmlCaption(html: string, maxLen = 1024): string {
  if (html.length <= maxLen) return html;
  const lines = html.split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    const candidate = kept.length === 0 ? line : `${kept.join('\n')}\n${line}`;
    if (candidate.length <= maxLen - 3) {
      kept.push(line);
    } else {
      break;
    }
  }
  if (kept.length > 0) {
    return `${kept.join('\n')}\n...`;
  }
  return html.slice(0, maxLen).replace(/<[^>]*$/, '');
}

function detectTelegramPhotoFormat(
  buffer: Buffer,
  overrideMimeType?: string,
  overrideFileName?: string,
): { mimeType: string; fileName: string } {
  if (overrideMimeType && overrideFileName) {
    return { mimeType: overrideMimeType, fileName: overrideFileName };
  }
  // JPEG magic bytes: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return {
      mimeType: overrideMimeType || 'image/jpeg',
      fileName: overrideFileName || 'photo.jpg',
    };
  }
  // PNG magic bytes: 89 50 4E 47
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return {
      mimeType: overrideMimeType || 'image/png',
      fileName: overrideFileName || 'chart.png',
    };
  }
  return {
    mimeType: overrideMimeType || 'image/jpeg',
    fileName: overrideFileName || 'photo.jpg',
  };
}

async function postTelegramPhotoOnce(
  token: string,
  targetChatId: string,
  imageBuffer: Buffer,
  caption: string,
  replyMarkup?: Record<string, unknown>,
  timeoutMs = 25_000,
  mimeType?: string,
  fileName?: string,
): Promise<{
  ok: boolean;
  status: number;
  description?: string;
  messageId?: number;
}> {
  const form = new FormData();
  form.append('chat_id', targetChatId);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  if (replyMarkup) {
    form.append('reply_markup', JSON.stringify(replyMarkup));
  }
  const fmt = detectTelegramPhotoFormat(imageBuffer, mimeType, fileName);
  const blob = new Blob([new Uint8Array(imageBuffer)], { type: fmt.mimeType });
  form.append('photo', blob, fmt.fileName);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };
    return {
      ok: Boolean(res.ok && data.ok),
      status: res.status,
      description: data.description,
      messageId: data.result?.message_id,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendTelegramPhoto(
  imageBuffer: Buffer,
  captionHtml: string,
  overrideChatId?: string,
  replyMarkup?: Record<string, unknown>,
  lang?: AppLanguage,
  mimeType?: string,
  fileName?: string,
  options?: { allowChannelMirror?: boolean },
): Promise<{
  ok: boolean;
  detail: string;
}> {
  const token = getActiveToken();
  const hasExplicitOverride = overrideChatId !== undefined;
  const chatId = hasExplicitOverride
    ? (overrideChatId ?? '').trim()
    : getActiveChatId();
  const effectiveLang = lang ?? getPreferences(chatId || undefined).language;
  const isEn = effectiveLang === 'en';

  if (!token || !chatId) {
    return {
      ok: false,
      detail: isEn
        ? hasExplicitOverride
          ? 'No Telegram account is linked to this workspace.'
          : 'Telegram bot is not configured yet (Bot Token or Chat ID is missing).'
        : hasExplicitOverride
          ? 'حساب تلگرامی به این فضای کاری متصل نیست.'
          : 'ربات تلگرام هنوز تنظیم نشده است (Bot Token یا Chat ID خالی است).',
    };
  }

  try {
    const clampedCaption = clampTelegramHtmlCaption(captionHtml, 1024);
    const data = await postTelegramPhotoOnce(
      token,
      chatId,
      imageBuffer,
      clampedCaption,
      replyMarkup,
      25_000,
      mimeType,
      fileName,
    );

    if (!data.ok) {
      return {
        ok: false,
        detail:
          data.description ||
          (isEn
            ? `Failed to send chart photo (HTTP ${data.status})`
            : `خطای ارسال تصویر (${data.status})`),
      };
    }

    const liveCfg = getAdminConfig();
    const channelId = liveCfg.apiKeys.alertChannelId;
    const ownerChatId = getActiveChatId();
    if (
      options?.allowChannelMirror === true &&
      ownerChatId &&
      chatId === ownerChatId &&
      liveCfg.botSettings.broadcastAlertsToChannel &&
      channelId &&
      channelId !== chatId
    ) {
      void postTelegramPhotoOnce(
        token,
        channelId,
        imageBuffer,
        clampedCaption,
        undefined,
        25_000,
        mimeType,
        fileName,
      ).catch(() => {});
    }

    return {
      ok: true,
      detail: isEn
        ? `Chart photo sent (Message #${data.messageId ?? 'OK'})`
        : `تصویر چارت ارسال شد (Message #${data.messageId ?? 'OK'})`,
    };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Network error sending chart photo'
            : 'خطای شبکه در ارسال تصویر',
    };
  }
}

export async function sendTelegramDocument(
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string,
  captionHtml: string,
  overrideChatId?: string,
  replyMarkup?: Record<string, unknown>,
  lang?: AppLanguage,
): Promise<{
  ok: boolean;
  detail: string;
}> {
  const token = getActiveToken();
  const hasExplicitOverride = overrideChatId !== undefined;
  const chatId = hasExplicitOverride
    ? (overrideChatId ?? '').trim()
    : getActiveChatId();
  const effectiveLang = lang ?? getPreferences(chatId || undefined).language;
  const isEn = effectiveLang === 'en';

  if (!token || !chatId) {
    return {
      ok: false,
      detail: isEn
        ? hasExplicitOverride
          ? 'No Telegram account is linked to this workspace.'
          : 'Telegram bot is not configured yet (Bot Token or Chat ID is missing).'
        : hasExplicitOverride
          ? 'حساب تلگرامی به این فضای کاری متصل نیست.'
          : 'ربات تلگرام هنوز تنظیم نشده است (Bot Token یا Chat ID خالی است).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const form = new FormData();
    form.append('chat_id', chatId);
    const clampedCaption = clampTelegramHtmlCaption(captionHtml, 1024);
    if (clampedCaption) {
      form.append('caption', clampedCaption);
      form.append('parse_mode', 'HTML');
    }
    if (replyMarkup) {
      form.append('reply_markup', JSON.stringify(replyMarkup));
    }
    const safeName = (fileName || 'trade-excel.xlsx')
      .replace(/[^\w.\-()+ ]+/g, '_')
      .slice(0, 120);
    const blob = new Blob([new Uint8Array(fileBuffer)], {
      type:
        mimeType ||
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    form.append('document', blob, safeName || 'trade-excel.xlsx');

    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        detail:
          data.description ||
          (isEn
            ? `Failed to send document (HTTP ${res.status})`
            : `خطای ارسال فایل اکسل (${res.status})`),
      };
    }

    return {
      ok: true,
      detail: isEn
        ? `Excel file sent (Message #${data.result?.message_id ?? 'OK'})`
        : `فایل اکسل ارسال شد (Message #${data.result?.message_id ?? 'OK'})`,
    };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Network error sending document'
            : 'خطای شبکه در ارسال فایل',
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeImageDataUrl(dataUrl: string): {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
} | null {
  const match = /^data:(image\/(png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
  try {
    const buffer = Buffer.from(match[3], 'base64');
    if (buffer.length === 0) return null;
    return { buffer, mimeType, fileName: `plan.${ext}` };
  } catch {
    return null;
  }
}

function formatTelegramDeliveryError(
  rawDesc: string | undefined,
  isEn: boolean,
  isChannel: boolean,
): string {
  const lower = (rawDesc || '').toLowerCase();
  if (
    isChannel &&
    (lower.includes('administrator') ||
      lower.includes('chat_admin_required') ||
      lower.includes('not a member') ||
      lower.includes('have enough rights') ||
      lower.includes('chat not found'))
  ) {
    return isEn
      ? 'Cannot post to this channel. Make sure the channel ID/@username is correct and the bot is added as an Admin with permission to post messages.'
      : 'امکان ارسال به کانال وجود ندارد. مطمئن شوید آیدی/یوزرنیم کانال درست است و ربات را به عنوان ادمین (Admin) با دسترسی ارسال پیام به کانال اضافه کرده‌اید.';
  }
  return rawDesc || (isEn ? 'Telegram API error' : 'خطای ارسال در تلگرام');
}

export async function sendTelegramScenarioPackage(opts: {
  htmlText: string;
  targetChatId: string;
  images?: Array<{ dataUrl: string; planKey?: string; caption?: string }>;
  lang?: AppLanguage;
  isChannel?: boolean;
}): Promise<{ ok: boolean; detail: string }> {
  const token = getActiveToken();
  const target = opts.targetChatId.trim();
  const isEn = (opts.lang ?? 'fa') === 'en';
  const isChannel = Boolean(opts.isChannel);

  if (!token || !target) {
    return {
      ok: false,
      detail: isEn
        ? 'Telegram bot token or destination chat/channel is missing.'
        : 'توکن ربات یا مقصد (پی‌وی / کانال) مشخص نشده است.',
    };
  }

  const decodedImages = (
    await Promise.all(
      (opts.images ?? []).slice(0, 10).map(async (item) => {
        const parsed = decodeImageDataUrl(item.dataUrl);
        if (!parsed) return null;
        const stamped = item.planKey
          ? await stampScenarioPlanBadge({
              buffer: parsed.buffer,
              mimeType: parsed.mimeType,
              planKey: item.planKey,
            })
          : null;
        const finalImg = stamped ?? parsed;
        return {
          ...finalImg,
          caption: item.caption ? clampTelegramHtmlCaption(item.caption, 1024) : undefined,
        };
      }),
    )
  ).filter((item): item is NonNullable<typeof item> => Boolean(item));

  const canAttachFullTextAsCaption = opts.htmlText.length <= 1024;

  try {
    // Case 1: Single photo -> send combined photo + text post if text fits Telegram's 1024 caption limit
    if (decodedImages.length === 1 && canAttachFullTextAsCaption) {
      const img = decodedImages[0];
      const form = new FormData();
      form.append('chat_id', target);
      form.append('caption', opts.htmlText);
      form.append('parse_mode', 'HTML');
      form.append('photo', new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.fileName);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18_000);
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
          method: 'POST',
          body: form,
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          description?: string;
          result?: { message_id?: number };
        };
        if (!res.ok || !data.ok) {
          return {
            ok: false,
            detail: formatTelegramDeliveryError(data.description, isEn, isChannel),
          };
        }
        return {
          ok: true,
          detail: isEn
            ? `Scenario & image sent (Message #${data.result?.message_id ?? 'OK'})`
            : `سناریو و تصویر با موفقیت ارسال شد (Message #${data.result?.message_id ?? 'OK'})`,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    // Case 2: Multiple photos -> sendMediaGroup with scenario text attached ONLY on item 0 so Telegram groups ALL photos + text in 1 post bubble!
    if (decodedImages.length > 1) {
      const form = new FormData();
      form.append('chat_id', target);
      const media = decodedImages.map((img, idx) => {
        const attachName = `photo${idx}`;
        form.append(attachName, new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.fileName);
        return {
          type: 'photo',
          media: `attach://${attachName}`,
          ...(idx === 0 && canAttachFullTextAsCaption
            ? { caption: opts.htmlText, parse_mode: 'HTML' }
            : {}),
        };
      });
      form.append('media', JSON.stringify(media));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      let albumData: {
        ok?: boolean;
        description?: string;
        result?: Array<{ message_id?: number }>;
      } = {};
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMediaGroup`, {
          method: 'POST',
          body: form,
          signal: controller.signal,
        });
        albumData = (await res.json().catch(() => ({}))) as typeof albumData;
      } finally {
        clearTimeout(timer);
      }

      if (albumData.ok) {
        if (!canAttachFullTextAsCaption) {
          const textRes = await callTelegramApi(token, 'sendMessage', {
            chat_id: target,
            text: opts.htmlText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
          if (!textRes.ok) {
            return {
              ok: false,
              detail: formatTelegramDeliveryError(textRes.description, isEn, isChannel),
            };
          }
        }
        const firstId = albumData.result?.[0]?.message_id ?? 'OK';
        return {
          ok: true,
          detail: isEn
            ? `Scenario & ${decodedImages.length} tagged photos sent (Message #${firstId})`
            : `سناریو و ${decodedImages.length} تصویر نشانه‌گذاری‌شده در یک پست ارسال شد (Message #${firstId})`,
        };
      }

      // If album delivery itself returned a channel/permission error, surface it immediately
      const albumErr = albumData.description || '';
      if (
        albumErr.toLowerCase().includes('administrator') ||
        albumErr.toLowerCase().includes('chat_admin_required') ||
        albumErr.toLowerCase().includes('not a member') ||
        albumErr.toLowerCase().includes('chat not found')
      ) {
        return {
          ok: false,
          detail: formatTelegramDeliveryError(albumErr, isEn, isChannel),
        };
      }
    }

    // Case 3: No images, single photo with >1024 caption, or album fallback -> send full HTML text + any photos cleanly
    const msgRes = await callTelegramApi(token, 'sendMessage', {
      chat_id: target,
      text: opts.htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });

    if (!msgRes.ok) {
      return {
        ok: false,
        detail: formatTelegramDeliveryError(msgRes.description, isEn, isChannel),
      };
    }

    const msgId = (msgRes.result as { message_id?: number } | undefined)?.message_id;

    for (const img of decodedImages) {
      const singleForm = new FormData();
      singleForm.append('chat_id', target);
      if (img.caption) {
        singleForm.append('caption', img.caption);
        singleForm.append('parse_mode', 'HTML');
      }
      singleForm.append(
        'photo',
        new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }),
        img.fileName,
      );
      await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        body: singleForm,
        signal: AbortSignal.timeout(15_000),
      }).catch(() => {});
    }

    return {
      ok: true,
      detail: isEn
        ? `Sent (Message #${msgId ?? 'OK'})`
        : `ارسال موفق (Message #${msgId ?? 'OK'})`,
    };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? err.message
          : isEn
            ? 'Network error sending scenario to Telegram'
            : 'خطای شبکه در ارسال سناریو به تلگرام',
    };
  }
}

export async function notifyTargetUserRoleChange(
  token: string,
  targetUser: TelegramAccessUser,
  newRole: TelegramRole,
): Promise<void> {
  if (!token || !targetUser.chatId) return;
  const lang = getPreferences(targetUser.chatId).language;

  if (newRole === 'banned') {
    await callTelegramApi(token, 'sendMessage', {
      chat_id: targetUser.chatId,
      text:
        lang === 'en'
          ? '🚫 Your access has been restricted.'
          : '🚫 دسترسی شما به مینی‌اپ مسدود شد.',
      parse_mode: 'HTML',
    }).catch(() => {});
    return;
  }

  const tgUser: TelegramUser = {
    chatId: targetUser.chatId,
    firstName: targetUser.firstName || (lang === 'en' ? 'User' : 'کاربر'),
    lastName: targetUser.lastName,
    username: targetUser.username,
  };
  await sendMiniAppWelcomeMessage(token, targetUser.chatId, tgUser).catch(
    () => {},
  );
}

export async function sendPublicSiteAccessMessage(
  overrideChatId?: string,
  tgUser?: TelegramUser,
  langOverride?: AppLanguage,
): Promise<{ ok: boolean; detail: string }> {
  const token = getActiveToken();
  const chatId = (overrideChatId ?? '').trim() || getActiveChatId();
  const lang = langOverride ?? getPreferences(chatId || undefined).language;
  const isEn = lang === 'en';
  const origin = getPublicAppOrigin();

  if (!token || !chatId) {
    return {
      ok: false,
      detail: isEn
        ? 'Please configure the Bot Token and Chat ID first.'
        : 'ابتدا توکن ربات و Chat ID را تنظیم کنید.',
    };
  }
  if (!origin) {
    return {
      ok: false,
      detail: isEn
        ? 'Public site URL has not been set or detected yet.'
        : 'لینک پابلیک سایت هنوز ثبت یا شناسایی نشده است.',
    };
  }

  const userForMsg: TelegramUser = tgUser ?? {
    chatId,
    firstName: isEn ? 'Friend' : 'کاربر',
  };
  const payload = buildMiniAppStartPayload(userForMsg, lang);

  // If browser auto-login link is helpful in non-HTTPS environments, append clean link
  const isHttps = origin.startsWith('https://') && !origin.includes('localhost');
  if (!isHttps) {
    const oneTimeToken = createOneTimeLoginToken(userForMsg);
    payload.text = `${payload.text}\n${escapeTelegramHtml(`${origin}/?tg_login=${oneTimeToken}`)}`;
  }

  const sendRes = await sendTelegramMessage(
    payload.text,
    chatId,
    payload.replyMarkup,
    lang,
  );
  if (sendRes.ok && chatId) {
    addAuditEvent({
      actorChatId: chatId,
      actorName: tgUser?.firstName || 'Admin',
      actorUsername: tgUser?.username,
      actorRole: resolveTelegramUserRole(chatId, tgUser?.username),
      action: 'site_link_sent',
      detail: origin,
      source: 'bot',
    });
  }
  return sendRes;
}

export async function initTelegramOnStartup(): Promise<void> {
  const token = getActiveToken();
  if (!token) return;
  const info = await verifyTelegramBotToken(token);
  if (info.ok) {
    runtimeConfig.botUsername = info.username || '';
    runtimeConfig.botName = info.firstName || '';
    updateStoredTelegramSettings({
      botUsername: runtimeConfig.botUsername,
      botName: runtimeConfig.botName,
    });
    void syncTelegramBotCommands(getPreferences().language, true);
    void syncTelegramBotMenuButton(getPreferences().language);
  }
}

async function handleIncomingMessage(
  token: string,
  msg: NonNullable<TelegramUpdateItem['message']>,
): Promise<void> {
  if (!msg.chat || msg.from?.is_bot) return;

  const chatId = String(msg.chat.id);
  const title =
    msg.chat.title ||
    [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') ||
    msg.chat.username ||
    chatId;

  knownChats.set(chatId, {
    chatId,
    title,
    username: msg.chat.username ? `@${msg.chat.username}` : undefined,
    type: msg.chat.type,
  });

  const text = (msg.text ?? '').trim();
  if (!text) return;

  // ONLY handle /start — ignore all other commands and plain text messages
  const startMatch = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s+(.+))?$/i.exec(text);
  if (!startMatch) return;

  const startArg = (startMatch[1] ?? '').trim();
  const tgUser: TelegramUser = {
    chatId,
    firstName: msg.from?.first_name || msg.chat.first_name || 'User',
    lastName: msg.from?.last_name || msg.chat.last_name,
    username: msg.from?.username || msg.chat.username,
  };

  // Auto-claim owner ONLY if matches configured admin or no admin is configured
  if (
    msg.chat.type === 'private' &&
    (isStrictTelegramAdmin(tgUser) ||
      (!hasClaimedOwner() && !getActiveChatId() && !getConfiguredAdminUsername()))
  ) {
    if (runtimeConfig.ownerChatId !== chatId) {
      claimOwnerAccount(tgUser);
    }
  }

  // Handle silent login / claim deep-links (?start=login_<id> or ?start=claim_<id>)
  if (startArg.startsWith('login_') || startArg.startsWith('claim_')) {
    const challengeId = startArg.replace(/^(login_|claim_)/, '').trim();
    const meta = getLoginChallengeMeta(challengeId);
    if (meta && (!meta.targetChatId || meta.targetChatId === chatId)) {
      if (
        meta.mode === 'claim_owner' &&
        (isStrictTelegramAdmin(tgUser) || !hasClaimedOwner())
      ) {
        claimOwnerAccount(tgUser);
      }
      const roleNow = resolveTelegramUserRole(chatId, tgUser.username);
      if (roleNow !== 'banned' && roleNow !== 'pending') {
        approveLoginChallenge(challengeId, tgUser);
      }
    }
  }

  const adminCfg = getAdminConfig();
  const currentRole = resolveTelegramUserRole(chatId, tgUser.username);
  const msgLang = getPreferences(chatId).language;
  const isMsgEn = msgLang === 'en';

  if (currentRole === 'banned') {
    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: isMsgEn
        ? '🚫 Your access has been blocked.'
        : '🚫 دسترسی شما مسدود شده است.',
    });
    return;
  }

  // Register user in store (auto-approve as member by default)
  if (msg.chat.type === 'private') {
    syncTelegramUserInteraction({
      chatId,
      username: tgUser.username,
      firstName: tgUser.firstName,
      lastName: tgUser.lastName,
      defaultRoleIfNew:
        adminCfg.botSettings.allowNewUsersAutoApprove !== false
          ? 'member'
          : 'pending',
    });
  }

  const isPrivileged =
    currentRole === 'owner' ||
    currentRole === 'admin' ||
    isTelegramAdminOrOwner(chatId, tgUser.username);

  if (adminCfg.botSettings.maintenanceMode && !isPrivileged) {
    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text:
        adminCfg.botSettings.maintenanceMessage ||
        (isMsgEn
          ? '🛠 Bot is temporarily under maintenance.'
          : '🛠 ربات موقتاً در حال بروزرسانی است.'),
    });
    return;
  }

  // Always respond with ONLY a clean greeting + single Mini App entry button
  await sendMiniAppWelcomeMessage(token, chatId, tgUser);
}

async function handleIncomingCallback(
  token: string,
  cb: NonNullable<TelegramUpdateItem['callback_query']>,
): Promise<void> {
  if (!claimCallbackId(cb.id)) return;
  const data = (cb.data ?? '').trim();

  // Only support web login approval callbacks (no glass panels or menu callbacks)
  if (data.startsWith('approve:')) {
    const challengeId = data.slice('approve:'.length).trim();
    const chatId = String(cb.from.id);
    const cbLang = getPreferences(chatId).language;
    const tgUser: TelegramUser = {
      chatId,
      firstName: cb.from.first_name || 'User',
      lastName: cb.from.last_name,
      username: cb.from.username,
    };
    const meta = getLoginChallengeMeta(challengeId);
    if (meta && (!meta.targetChatId || meta.targetChatId === chatId)) {
      if (meta.mode === 'claim_owner' && !hasClaimedOwner()) {
        claimOwnerAccount(tgUser);
      }
      const roleNow = resolveTelegramUserRole(chatId, tgUser.username);
      if (roleNow !== 'banned' && roleNow !== 'pending') {
        approveLoginChallenge(challengeId, tgUser);
        await callTelegramApi(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: cbLang === 'en' ? '✅ Login approved' : '✅ ورود تایید شد',
        });
        return;
      }
    }
  }

  await callTelegramApi(token, 'answerCallbackQuery', {
    callback_query_id: cb.id,
  }).catch(() => {});
}

async function pollLoop(generation: number): Promise<void> {
  const token = getActiveToken();
  if (!token) {
    pollTimerHandle = setTimeout(() => void pollLoop(generation), 5000);
    return;
  }

  if (lastWebhookClearedToken !== token) {
    await callTelegramApi(token, 'deleteWebhook', {
      drop_pending_updates: false,
    }).catch(() => {});
    lastWebhookClearedToken = token;
    void syncTelegramBotCommands(getPreferences().language, true);
    void syncTelegramBotMenuButton(getPreferences().language);
  }

  // Zero artificial sleep after healthy long-poll responses so bot commands respond immediately
  let delayMs = 0;
  try {
    const controller = new AbortController();
    activePollController = controller;
    const res = await callTelegramApi(
      token,
      'getUpdates',
      {
        offset: lastUpdateOffset > 0 ? lastUpdateOffset + 1 : undefined,
        timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      },
      32_000,
      controller.signal,
    );

    if (generation !== pollGeneration) return;

    if (res.ok && Array.isArray(res.result)) {
      const updates = res.result as TelegramUpdateItem[];
      let offsetChanged = false;
      for (const upd of updates) {
        if (upd.update_id > lastUpdateOffset) {
          lastUpdateOffset = upd.update_id;
          offsetChanged = true;
        }
        if (!claimUpdateId(upd.update_id)) continue;

        if (upd.message) {
          void handleIncomingMessage(token, upd.message).catch((err) => {
            console.error('[Telegram] Message handler error:', err);
          });
        } else if (upd.callback_query) {
          void handleIncomingCallback(token, upd.callback_query).catch((err) => {
            console.error('[Telegram] Callback handler error:', err);
          });
        }
      }
      if (offsetChanged) {
        updateStoredTelegramSettings({ lastUpdateOffset });
      }
    } else if (res.description?.toLowerCase().includes('conflict')) {
      delayMs = 4000;
    } else {
      delayMs = 2000;
    }
  } catch {
    delayMs = 2500;
  } finally {
    if (activePollController?.signal.aborted) {
      activePollController = null;
    }
  }

  if (generation === pollGeneration) {
    pollTimerHandle = setTimeout(() => void pollLoop(generation), delayMs);
  }
}

function restartTelegramBotPoller(): void {
  pollGeneration += 1;
  if (pollTimerHandle) {
    clearTimeout(pollTimerHandle);
    pollTimerHandle = null;
  }
  if (activePollController) {
    activePollController.abort();
    activePollController = null;
  }
  const gen = pollGeneration;
  void pollLoop(gen);
}

export function startTelegramBotPoller(): void {
  if (pollerStarted) return;
  pollerStarted = true;
  void initTelegramOnStartup();
  const gen = ++pollGeneration;
  void pollLoop(gen);
}
