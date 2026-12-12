import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { AppLanguage, TelegramUser } from '../shared/types.ts';

function resolveSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET ?? '').trim();
  if (fromEnv.length >= 16) return fromEnv;

  const secretDir = path.resolve(process.cwd(), 'data');
  const secretPath = path.join(secretDir, '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    fs.mkdirSync(secretDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET: string = resolveSessionSecret();


export const SESSION_COOKIE_NAME = 'av_session';
export const WORKSPACE_COOKIE_NAME = 'av_workspace';
const ONE_TIME_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const WORKSPACE_TTL_SEC = 365 * 24 * 60 * 60; // 1 year
const WORKSPACE_ID_REGEX = /^ws_[a-f0-9]{24}$/;

export function createNewWorkspaceId(): string {
  return `ws_${crypto.randomBytes(12).toString('hex')}`;
}

export function issueWorkspaceToken(workspaceId: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`workspace:${workspaceId}`)
    .digest('base64url');
  return `${workspaceId}.${sig}`;
}

export function verifyWorkspaceToken(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [workspaceId, sig] = parts;
  if (!workspaceId || !sig || !WORKSPACE_ID_REGEX.test(workspaceId)) {
    return null;
  }
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`workspace:${workspaceId}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  return workspaceId;
}

export function extractCookieValue(req: Request, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const val = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure || req.protocol === 'https';
}

function appendSetCookie(res: Response, cookieStr: string): void {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

export function setWorkspaceCookie(
  req: Request,
  res: Response,
  workspaceToken: string,
): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${WORKSPACE_COOKIE_NAME}=${encodeURIComponent(workspaceToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${WORKSPACE_TTL_SEC}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

export function setSessionCookie(
  req: Request,
  res: Response,
  sessionToken: string,
): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

interface OneTimeLoginEntry {
  user: TelegramUser;
  expiresAt: number;
}

export type ChallengeMode = 'login' | 'claim_owner';

interface LoginChallengeEntry {
  id: string;
  expiresAt: number;
  status: 'pending' | 'approved';
  mode: ChallengeMode;
  targetChatId?: string;
  codeHash?: string;
  attempts: number;
  userHint?: TelegramUser;
  user?: TelegramUser;
  sessionToken?: string;
}

interface PendingOwnerClaimEntry {
  chatId: string;
  challengeId: string;
  expiresAt: number;
}

const oneTimeTokens = new Map<string, OneTimeLoginEntry>();
const loginChallenges = new Map<string, LoginChallengeEntry>();
const otpCooldownByChat = new Map<string, number>();
let pendingOwnerClaim: PendingOwnerClaimEntry | null = null;

function hashOtpCode(challengeId: string, code: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${challengeId}:${code}`)
    .digest('hex');
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [k, v] of oneTimeTokens.entries()) {
    if (v.expiresAt <= now) oneTimeTokens.delete(k);
  }
  for (const [k, v] of loginChallenges.entries()) {
    if (v.expiresAt <= now) loginChallenges.delete(k);
  }
  for (const [k, ts] of otpCooldownByChat.entries()) {
    if (now - ts > 60_000) otpCooldownByChat.delete(k);
  }
  if (pendingOwnerClaim && pendingOwnerClaim.expiresAt <= now) {
    pendingOwnerClaim = null;
  }
}

export function issueSessionToken(user: TelegramUser): string {
  const payload = {
    chatId: user.chatId,
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): TelegramUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as TelegramUser & { exp?: number };
    if (!parsed.chatId || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      chatId: parsed.chatId,
      firstName: parsed.firstName || 'Telegram User',
      lastName: parsed.lastName,
      username: parsed.username,
    };
  } catch {
    return null;
  }
}

export function createOneTimeLoginToken(user: TelegramUser): string {
  pruneExpired();
  const token = crypto.randomBytes(24).toString('base64url');
  oneTimeTokens.set(token, {
    user,
    expiresAt: Date.now() + ONE_TIME_TOKEN_TTL_MS,
  });
  return token;
}

export function consumeOneTimeLoginToken(token: string): {
  user: TelegramUser;
  sessionToken: string;
} | null {
  pruneExpired();
  const trimmed = token.trim();
  const entry = oneTimeTokens.get(trimmed);
  if (!entry) return null;
  oneTimeTokens.delete(trimmed);
  if (entry.expiresAt <= Date.now()) return null;

  return {
    user: entry.user,
    sessionToken: issueSessionToken(entry.user),
  };
}

export function createLoginChallenge(options?: {
  mode?: ChallengeMode;
  targetChatId?: string;
  withOtp?: boolean;
  userHint?: TelegramUser;
}): {
  id: string;
  expiresAt: number;
  code?: string;
  cooldownRemainingSec?: number;
} {
  pruneExpired();
  const targetChatId = options?.targetChatId?.trim();
  if (options?.withOtp && targetChatId) {
    const lastSentAt = otpCooldownByChat.get(targetChatId) ?? 0;
    const elapsedMs = Date.now() - lastSentAt;
    if (elapsedMs < 10_000) {
      return {
        id: '',
        expiresAt: 0,
        cooldownRemainingSec: Math.max(1, Math.ceil((10_000 - elapsedMs) / 1000)),
      };
    }
    otpCooldownByChat.set(targetChatId, Date.now());
  }

  const id = crypto.randomBytes(12).toString('base64url');
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const code = options?.withOtp
    ? String(crypto.randomInt(100000, 1000000))
    : undefined;

  loginChallenges.set(id, {
    id,
    expiresAt,
    status: 'pending',
    mode: options?.mode ?? 'login',
    targetChatId,
    codeHash: code ? hashOtpCode(id, code) : undefined,
    attempts: 0,
    userHint: options?.userHint,
  });
  return { id, expiresAt, code };
}

export function getLoginChallengeMeta(challengeId: string): {
  found: boolean;
  mode?: ChallengeMode;
  targetChatId?: string;
} {
  pruneExpired();
  const entry = loginChallenges.get(challengeId);
  if (!entry || entry.expiresAt <= Date.now()) {
    return { found: false };
  }
  return {
    found: true,
    mode: entry.mode,
    targetChatId: entry.targetChatId,
  };
}

export function setPendingOwnerClaim(
  chatId: string,
  challengeId: string,
): void {
  pruneExpired();
  pendingOwnerClaim = {
    chatId: chatId.trim(),
    challengeId,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
}

export function clearPendingOwnerClaim(): void {
  pendingOwnerClaim = null;
}

export function approveLoginChallenge(
  challengeId: string,
  user: TelegramUser,
): boolean {
  pruneExpired();
  const entry = loginChallenges.get(challengeId);
  if (!entry || entry.expiresAt <= Date.now()) return false;
  if (entry.targetChatId && entry.targetChatId !== user.chatId) {
    return false;
  }
  entry.status = 'approved';
  entry.user = user;
  entry.sessionToken = issueSessionToken(user);
  return true;
}

export function verifyChallengeOtp(
  challengeId: string,
  rawCode: string,
): {
  ok: boolean;
  reason?: 'expired' | 'invalid' | 'locked';
  chatId?: string;
  mode?: ChallengeMode;
  userHint?: TelegramUser;
} {
  pruneExpired();
  const entry = loginChallenges.get(challengeId.trim());
  if (!entry || entry.expiresAt <= Date.now() || !entry.codeHash || !entry.targetChatId) {
    return { ok: false, reason: 'expired' };
  }
  const cleanCode = rawCode.replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    return { ok: false, reason: 'invalid' };
  }
  if (entry.attempts >= 5) {
    loginChallenges.delete(entry.id);
    return { ok: false, reason: 'locked' };
  }
  entry.attempts += 1;

  const candidateHash = hashOtpCode(entry.id, cleanCode);
  const expectedBuf = Buffer.from(entry.codeHash, 'utf8');
  const candidateBuf = Buffer.from(candidateHash, 'utf8');
  if (
    expectedBuf.length !== candidateBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, candidateBuf)
  ) {
    if (entry.attempts >= 5) {
      loginChallenges.delete(entry.id);
      return { ok: false, reason: 'locked' };
    }
    return { ok: false, reason: 'invalid' };
  }

  const chatId = entry.targetChatId;
  const mode = entry.mode;
  const userHint = entry.userHint;
  loginChallenges.delete(entry.id);
  return { ok: true, chatId, mode, userHint };
}

export function checkLoginChallenge(challengeId: string): {
  found: boolean;
  status: 'pending' | 'approved' | 'expired';
  user?: TelegramUser;
  sessionToken?: string;
  mode?: ChallengeMode;
} {
  pruneExpired();
  const entry = loginChallenges.get(challengeId);
  if (!entry) {
    return { found: false, status: 'expired' };
  }
  if (entry.status === 'approved' && entry.user && entry.sessionToken) {
    const result = {
      found: true,
      status: 'approved' as const,
      user: entry.user,
      sessionToken: entry.sessionToken,
      mode: entry.mode,
    };
    loginChallenges.delete(challengeId);
    return result;
  }
  return { found: true, status: 'pending', mode: entry.mode };
}

export function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string,
  lang: AppLanguage = 'fa',
): { ok: boolean; user?: TelegramUser; error?: string } {
  const isEn = lang === 'en';
  if (!initData || !botToken) {
    return {
      ok: false,
      error: isEn
        ? 'Telegram authentication data is incomplete.'
        : 'داده‌های احراز هویت تلگرام ناقص است.',
    };
  }

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
      return {
        ok: false,
        error: isEn
          ? 'Invalid Telegram digital signature.'
          : 'امضای دیجیتال تلگرام معتبر نیست.',
      };
    }

    const authDateStr = params.get('auth_date');
    const authDate = Number(authDateStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || nowSec - authDate > 86400 || authDate > nowSec + 300) {
      return {
        ok: false,
        error: isEn
          ? 'Telegram Mini App session expired. Please reopen from the bot.'
          : 'نشست مینی‌اپ تلگرام منقضی شده است. دوباره از ربات باز کنید.',
      };
    }

    params.delete('hash');
    const pairs: string[] = [];
    for (const [key, value] of params.entries()) {
      pairs.push(`${key}=${value}`);
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();
    const calculatedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const hashBuf = Buffer.from(hash.toLowerCase(), 'utf8');
    const calcBuf = Buffer.from(calculatedHash.toLowerCase(), 'utf8');
    if (
      hashBuf.length !== calcBuf.length ||
      !crypto.timingSafeEqual(hashBuf, calcBuf)
    ) {
      return {
        ok: false,
        error: isEn
          ? 'Telegram signature verification failed.'
          : 'تایید امضای تلگرام ناموفق بود.',
      };
    }

    const rawUser = params.get('user');
    if (!rawUser) {
      return {
        ok: false,
        error: isEn
          ? 'User information missing in Telegram payload.'
          : 'اطلاعات کاربر در داده تلگرام وجود ندارد.',
      };
    }

    const parsedUser = JSON.parse(rawUser) as {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
    };

    if (!parsedUser.id) {
      return {
        ok: false,
        error: isEn
          ? 'Telegram user ID not found.'
          : 'شناسه کاربری تلگرام یافت نشد.',
      };
    }

    return {
      ok: true,
      user: {
        chatId: String(parsedUser.id),
        firstName: parsedUser.first_name || (isEn ? 'User' : 'کاربر'),
        lastName: parsedUser.last_name,
        username: parsedUser.username,
      },
    };
  } catch {
    return {
      ok: false,
      error: isEn
        ? 'Failed to parse Telegram Mini App data.'
        : 'خطا در بررسی اطلاعات مینی‌اپ تلگرام.',
    };
  }
}

