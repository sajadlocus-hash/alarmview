export function normalizeUserScopeKey(userScopeKey?: string | null): string {
  const clean = typeof userScopeKey === 'string' ? userScopeKey.trim() : '';
  return clean ? clean.replace(/[^A-Za-z0-9:_-]/g, '_') : 'ws_guest';
}

export function buildScopedStorageKey(
  baseKey: string,
  userScopeKey?: string | null,
): string {
  return `${baseKey}::${normalizeUserScopeKey(userScopeKey)}`;
}
