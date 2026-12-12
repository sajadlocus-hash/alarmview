import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminBotCommandAction,
  AdminCustomApiKey,
  AdminDynamicCommand,
  AdminDynamicConfig,
  TelegramUser,
} from '../shared/types.ts';

const ADMIN_CONFIG_PATH = path.resolve(process.cwd(), 'admin-config.json');
const ADMIN_CONFIG_TMP_PATH = path.resolve(
  process.cwd(),
  'admin-config.json.tmp',
);

const COMMAND_NAME_REGEX = /^[a-z0-9_]{1,32}$/;
const CUSTOM_KEY_NAME_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_ACTIONS = new Set<AdminBotCommandAction>([
  'reply',
  'open_webapp',
  'lcw_summary',
  'alarms_summary',
]);
const VALID_TABS = new Set([
  'workspace',
  'watchlist',
  'alarms',
  'flow',
  'tradeExcel',
  'liveCoinWatch',
  'logs',
  'help',
]);

export function getConfiguredAdminUsername(): string {
  return (process.env.TELEGRAM_ADMIN_USERNAME || 'Meapii')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

function getConfiguredAdminId(): string {
  return (
    process.env.TELEGRAM_ADMIN_ID ||
    process.env.TELEGRAM_CHAT_ID ||
    ''
  ).trim();
}

/**
 * Strictly checks whether a cryptographically verified Telegram user
 * matches TELEGRAM_ADMIN_USERNAME (default: Meapii) or TELEGRAM_ADMIN_ID.
 */
export function isStrictTelegramAdmin(user: TelegramUser | null | undefined): boolean {
  if (!user) return false;
  const targetUsername = getConfiguredAdminUsername();
  const targetAdminId = getConfiguredAdminId();

  const userUsername = (user.username ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  const userChatId = (user.chatId ?? '').trim();

  if (targetUsername && userUsername && userUsername === targetUsername) {
    return true;
  }
  if (targetAdminId && userChatId && userChatId === targetAdminId) {
    return true;
  }
  return false;
}

function createDefaultAdminConfig(): AdminDynamicConfig {
  return {
    updatedAt: new Date(0).toISOString(),
    apiKeys: {
      geminiApiKey: '',
      liveCoinWatchApiKey: '',
      exchangeApiKey: '',
      exchangeApiSecret: '',
      webhookUrl: '',
      alertChannelId: '',
      publicAppUrl: '',
      customKeys: [],
    },
    botSettings: {
      welcomeMessage: '',
      miniAppButtonLabel: '',
      helpFooterMessage: '',
      broadcastAlertsToChannel: false,
      allowNewUsersAutoApprove: true,
      maintenanceMode: false,
      maintenanceMessage:
        '🛠 ربات موقتاً در حال بروزرسانی است. لطفاً دقایقی دیگر تلاش کنید.',
    },
    commands: [],
  };
}

function sanitizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 512);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function sanitizeSecretString(raw: unknown, maxLen = 512): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeText(raw: unknown, maxLen = 4000): string {
  if (typeof raw !== 'string') return '';
  return raw.slice(0, maxLen).trim();
}

function sanitizeChatOrChannelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 64);
  if (!trimmed) return '';
  if (/^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeCommands(raw: unknown): AdminDynamicCommand[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AdminDynamicCommand[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const normalizedCmd =
      typeof obj.command === 'string'
        ? obj.command.trim().replace(/^\/+/, '').toLowerCase()
        : '';
    if (!COMMAND_NAME_REGEX.test(normalizedCmd)) continue;
    if (seen.has(normalizedCmd)) continue;
    seen.add(normalizedCmd);

    const actionRaw =
      typeof obj.action === 'string' ? (obj.action as AdminBotCommandAction) : 'reply';
    const action: AdminBotCommandAction = VALID_ACTIONS.has(actionRaw)
      ? actionRaw
      : 'reply';

    const webappTabRaw =
      typeof obj.webappTab === 'string' ? obj.webappTab.trim() : '';
    const webappTab = VALID_TABS.has(webappTabRaw) ? webappTabRaw : undefined;

    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 48)
          : `cmd_${crypto.randomBytes(6).toString('hex')}`,
      command: normalizedCmd,
      description: sanitizeText(obj.description, 200) || `/${normalizedCmd}`,
      replyText: sanitizeText(obj.replyText, 3500),
      action,
      webappTab,
      buttonLabel: sanitizeText(obj.buttonLabel, 64) || undefined,
      enabled: obj.enabled !== false,
    });
    if (out.length >= 40) break;
  }

  return out;
}

function sanitizeCustomKeys(raw: unknown): AdminCustomApiKey[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AdminCustomApiKey[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const keyName =
      typeof obj.keyName === 'string' ? obj.keyName.trim() : '';
    if (!CUSTOM_KEY_NAME_REGEX.test(keyName) || FORBIDDEN_KEYS.has(keyName)) {
      continue;
    }
    const lowerKey = keyName.toLowerCase();
    if (seen.has(lowerKey)) continue;
    seen.add(lowerKey);

    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 48)
          : `key_${crypto.randomBytes(6).toString('hex')}`,
      label: sanitizeText(obj.label, 80) || keyName,
      keyName,
      value: sanitizeSecretString(obj.value, 512),
    });
    if (out.length >= 50) break;
  }

  return out;
}

function sanitizeAdminConfig(
  raw: unknown,
  actor?: string,
): AdminDynamicConfig {
  const defaults = createDefaultAdminConfig();
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const apiKeysObj =
    obj.apiKeys && typeof obj.apiKeys === 'object' && !Array.isArray(obj.apiKeys)
      ? (obj.apiKeys as Record<string, unknown>)
      : {};

  const botSettingsObj =
    obj.botSettings &&
    typeof obj.botSettings === 'object' &&
    !Array.isArray(obj.botSettings)
      ? (obj.botSettings as Record<string, unknown>)
      : {};

  return {
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date().toISOString(),
    updatedBy:
      actor ??
      (typeof obj.updatedBy === 'string' ? obj.updatedBy.slice(0, 64) : undefined),
    apiKeys: {
      geminiApiKey: sanitizeSecretString(apiKeysObj.geminiApiKey),
      liveCoinWatchApiKey: sanitizeSecretString(apiKeysObj.liveCoinWatchApiKey),
      exchangeApiKey: sanitizeSecretString(apiKeysObj.exchangeApiKey),
      exchangeApiSecret: sanitizeSecretString(apiKeysObj.exchangeApiSecret),
      webhookUrl: sanitizeSafeUrl(apiKeysObj.webhookUrl),
      alertChannelId: sanitizeChatOrChannelId(apiKeysObj.alertChannelId),
      publicAppUrl: sanitizeSafeUrl(apiKeysObj.publicAppUrl),
      customKeys: sanitizeCustomKeys(apiKeysObj.customKeys),
    },
    botSettings: {
      welcomeMessage: sanitizeText(botSettingsObj.welcomeMessage, 3500),
      miniAppButtonLabel: sanitizeText(botSettingsObj.miniAppButtonLabel, 64),
      helpFooterMessage: sanitizeText(botSettingsObj.helpFooterMessage, 2000),
      broadcastAlertsToChannel: Boolean(botSettingsObj.broadcastAlertsToChannel),
      allowNewUsersAutoApprove:
        botSettingsObj.allowNewUsersAutoApprove !== undefined
          ? Boolean(botSettingsObj.allowNewUsersAutoApprove)
          : true,
      maintenanceMode: Boolean(botSettingsObj.maintenanceMode),
      maintenanceMessage:
        sanitizeText(botSettingsObj.maintenanceMessage, 1000) ||
        defaults.botSettings.maintenanceMessage,
    },
    commands: sanitizeCommands(obj.commands),
  };
}

let cachedConfig: AdminDynamicConfig | null = null;
let cachedMtimeMs = -1;

/**
 * Dynamically reads admin-config.json on demand, automatically refreshing whenever
 * the file's mtime changes so edits take effect immediately without restarting Node.js.
 */
export function getAdminConfig(): AdminDynamicConfig {
  try {
    if (!fs.existsSync(ADMIN_CONFIG_PATH)) {
      if (!cachedConfig) {
        cachedConfig = createDefaultAdminConfig();
      }
      return cachedConfig;
    }
    const stat = fs.statSync(ADMIN_CONFIG_PATH);
    if (cachedConfig && stat.mtimeMs === cachedMtimeMs) {
      return cachedConfig;
    }
    const rawText = fs.readFileSync(ADMIN_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(rawText) as unknown;
    cachedConfig = sanitizeAdminConfig(parsed);
    cachedMtimeMs = stat.mtimeMs;
    return cachedConfig;
  } catch (err) {
    console.warn('[AdminConfig] Unable to read admin-config.json:', err);
    return cachedConfig ?? createDefaultAdminConfig();
  }
}

/**
 * Atomically writes sanitized configuration to admin-config.json (mode 0600)
 * and updates the in-memory cache immediately.
 */
export function saveAdminConfig(
  input: unknown,
  actor?: string,
): AdminDynamicConfig {
  const sanitized = sanitizeAdminConfig(input, actor);
  sanitized.updatedAt = new Date().toISOString();
  if (actor) {
    sanitized.updatedBy = actor;
  }

  const serialized = `${JSON.stringify(sanitized, null, 2)}\n`;
  fs.writeFileSync(ADMIN_CONFIG_TMP_PATH, serialized, {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(ADMIN_CONFIG_TMP_PATH, ADMIN_CONFIG_PATH);
  try {
    fs.chmodSync(ADMIN_CONFIG_PATH, 0o600);
  } catch {
    // Windows filesystems may ignore POSIX chmod
  }

  const stat = fs.statSync(ADMIN_CONFIG_PATH);
  cachedConfig = sanitized;
  cachedMtimeMs = stat.mtimeMs;
  return sanitized;
}

/**
 * Dynamically resolves any API key by checking admin-config.json first
 * and falling back to process.env (always live, zero restart needed).
 */
export function getDynamicApiKey(
  keyName:
    | 'GEMINI_API_KEY'
    | 'LIVECOINWATCH_API_KEY'
    | 'EXCHANGE_API_KEY'
    | 'EXCHANGE_API_SECRET'
    | string,
): string {
  const cfg = getAdminConfig();
  const normalized = keyName.trim().toUpperCase();

  if (normalized === 'GEMINI_API_KEY' && cfg.apiKeys.geminiApiKey) {
    return cfg.apiKeys.geminiApiKey;
  }
  if (
    normalized === 'LIVECOINWATCH_API_KEY' &&
    cfg.apiKeys.liveCoinWatchApiKey
  ) {
    return cfg.apiKeys.liveCoinWatchApiKey;
  }
  if (normalized === 'EXCHANGE_API_KEY' && cfg.apiKeys.exchangeApiKey) {
    return cfg.apiKeys.exchangeApiKey;
  }
  if (normalized === 'EXCHANGE_API_SECRET' && cfg.apiKeys.exchangeApiSecret) {
    return cfg.apiKeys.exchangeApiSecret;
  }

  const customMatch = cfg.apiKeys.customKeys.find(
    (k) => k.keyName.trim().toUpperCase() === normalized && k.value.trim(),
  );
  if (customMatch) {
    return customMatch.value.trim();
  }

  return (process.env[keyName] ?? '').trim();
}
