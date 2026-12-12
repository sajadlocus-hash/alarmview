import {
  db,
  isCloudSqlSocketAvailable,
  isSqlConfigured,
  isTransientPgError,
} from './index.ts';
import { users } from './schema.ts';

const PRIMARY_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'sajadlocus@gmail.com'
)
  .trim()
  .toLowerCase();

export function isConfiguredAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export async function getOrCreateUser(uid: string, email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const desiredRole = isConfiguredAdminEmail(normalizedEmail) ? 'admin' : 'user';
  if (!isSqlConfigured() || !isCloudSqlSocketAvailable()) {
    return {
      id: 1,
      uid,
      email: normalizedEmail,
      role: desiredRole,
      createdAt: new Date(),
    };
  }
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        role: desiredRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(desiredRole === 'admin' ? { role: 'admin' } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    if (isTransientPgError(error)) {
      console.warn(
        'Cloud SQL temporarily unavailable during user sync; using fallback profile:',
        error instanceof Error ? error.message : String(error),
      );
      return {
        id: 1,
        uid,
        email: normalizedEmail,
        role: desiredRole,
        createdAt: new Date(),
      };
    }
    console.error('Failed to sync user record:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}
