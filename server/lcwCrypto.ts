import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let cachedKey: Buffer | null = null;
const SECRET_SALT = 'alarmview-lcw-api-credentials-v1';

function readPersistedSessionSecret(): string {
  try {
    const secretPath = path.resolve(process.cwd(), 'data', '.session-secret');
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf8').trim();
      if (saved.length >= 16) return saved;
    }
  } catch {
    // Ignore file read errors
  }
  return '';
}

function deriveKeyFromMaterial(material: string): Buffer {
  return crypto.scryptSync(material, SECRET_SALT, 32);
}

function getCandidateKeyMaterials(): string[] {
  const candidates = [
    (process.env.LCW_ENCRYPTION_KEY || '').trim(),
    (process.env.SESSION_SECRET || '').trim(),
    (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    (process.env.SQL_PASSWORD || '').trim(),
    readPersistedSessionSecret(),
  ].filter((m) => m.length >= 12);
  return Array.from(new Set(candidates));
}

function getEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;
  const candidates = getCandidateKeyMaterials();
  if (candidates.length > 0) {
    cachedKey = deriveKeyFromMaterial(candidates[0]);
  } else {
    cachedKey = crypto.randomBytes(32);
  }
  return cachedKey;
}

export function encryptApiKey(plainKey: string): string {
  const clean = plainKey.trim();
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(clean, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptApiKey(stored: string): string {
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Stored API credential format is invalid.');
  }
  const [, ivStr, tagStr, cipherStr] = parts;
  const iv = Buffer.from(ivStr, 'base64url');
  const tag = Buffer.from(tagStr, 'base64url');
  const ciphertext = Buffer.from(cipherStr, 'base64url');

  const tryDecryptWithKey = (key: Buffer): string => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  };

  const primaryKey = getEncryptionKey();
  try {
    return tryDecryptWithKey(primaryKey);
  } catch (primaryErr) {
    for (const material of getCandidateKeyMaterials()) {
      const candidateKey = deriveKeyFromMaterial(material);
      if (candidateKey.equals(primaryKey)) continue;
      try {
        return tryDecryptWithKey(candidateKey);
      } catch {
        // Try next candidate key material
      }
    }
    throw primaryErr;
  }
}

export function maskApiKey(plainKey: string): string {
  const clean = plainKey.trim();
  if (clean.length <= 6) {
    return '••••••';
  }
  if (clean.length <= 10) {
    return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function hashApiKey(plainKey: string): string {
  return crypto
    .createHash('sha256')
    .update(plainKey.trim())
    .digest('hex');
}
