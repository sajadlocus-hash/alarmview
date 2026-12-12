interface SafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramMiniAppExtended {
  initData?: string;
  platform?: string;
  version?: string;
  isExpanded?: boolean;
  isFullscreen?: boolean;
  safeAreaInset?: SafeAreaInset;
  contentSafeAreaInset?: SafeAreaInset;
  ready?: () => void;
  expand?: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  isVersionAtLeast?: (version: string) => boolean;
  onEvent?: (eventType: string, callback: (...args: unknown[]) => void) => void;
  offEvent?: (eventType: string, callback: (...args: unknown[]) => void) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    selectionChanged?: () => void;
  };
}

let immersiveFallbackActive = false;
let telegramFullscreenRequested = false;
let toggleInFlight: Promise<boolean> | null = null;

function getTelegramWebAppRaw(): TelegramMiniAppExtended | null {
  try {
    const w = window as unknown as {
      Telegram?: { WebApp?: TelegramMiniAppExtended };
    };
    return w.Telegram?.WebApp ?? null;
  } catch {
    return null;
  }
}

export function isInsideTelegramMiniApp(): boolean {
  try {
    const tg = getTelegramWebAppRaw();
    return Boolean(tg?.initData && tg.initData.length > 0);
  } catch {
    return false;
  }
}

function getActiveTelegramMiniApp(): TelegramMiniAppExtended | null {
  const tg = getTelegramWebAppRaw();
  if (!tg || !tg.initData || tg.initData.length === 0) return null;
  return tg;
}

function canUseNativeTelegramFullscreen(tg: TelegramMiniAppExtended | null): boolean {
  if (!tg) return false;
  if (typeof tg.requestFullscreen !== 'function') return false;
  if (typeof tg.isVersionAtLeast === 'function') {
    return tg.isVersionAtLeast('8.0');
  }
  return false;
}

export function syncTelegramSafeAreaVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tg = getActiveTelegramMiniApp();
  if (!tg) {
    root.style.setProperty('--av-safe-top', '0px');
    root.style.setProperty('--av-safe-bottom', '0px');
    return;
  }

  const safeTop = Number(tg.safeAreaInset?.top ?? 0);
  const contentTop = Number(tg.contentSafeAreaInset?.top ?? 0);
  const safeBottom = Number(tg.safeAreaInset?.bottom ?? 0);
  const contentBottom = Number(tg.contentSafeAreaInset?.bottom ?? 0);

  const totalTop =
    (Number.isFinite(safeTop) ? Math.max(0, safeTop) : 0) +
    (Number.isFinite(contentTop) ? Math.max(0, contentTop) : 0);
  const totalBottom =
    (Number.isFinite(safeBottom) ? Math.max(0, safeBottom) : 0) +
    (Number.isFinite(contentBottom) ? Math.max(0, contentBottom) : 0);

  if (tg.isFullscreen) {
    // Guarantee clearance below Telegram's native floating Close/Menu bar on phones
    if (totalTop >= 56) {
      root.style.setProperty('--av-safe-top', `${totalTop}px`);
    } else {
      root.style.setProperty(
        '--av-safe-top',
        'max(calc(var(--tg-safe-area-inset-top, env(safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px)), 56px)',
      );
    }
  } else if (totalTop > 0) {
    root.style.setProperty('--av-safe-top', `${totalTop}px`);
  } else {
    root.style.setProperty('--av-safe-top', '0px');
  }

  if (totalBottom > 0) {
    root.style.setProperty('--av-safe-bottom', `${totalBottom}px`);
  } else if (tg.isFullscreen) {
    root.style.setProperty(
      '--av-safe-bottom',
      'var(--tg-safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))',
    );
  } else {
    root.style.setProperty('--av-safe-bottom', '0px');
  }
}

function getDocFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function getFullscreenState(): boolean {
  if (typeof document === 'undefined') return false;
  const tg = getActiveTelegramMiniApp();
  if (tg?.isFullscreen) return true;
  if (getDocFullscreenElement()) return true;
  return immersiveFallbackActive;
}

function emitLocalFullscreenChange(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event('av:fullscreen-change'));
  } catch {
    // ignore
  }
}

export function subscribeFullscreenChange(cb: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  syncTelegramSafeAreaVars();

  const handleChange = () => {
    const tg = getActiveTelegramMiniApp();
    if (tg && !tg.isFullscreen) {
      telegramFullscreenRequested = false;
    }
    syncTelegramSafeAreaVars();
    cb();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && immersiveFallbackActive) {
      immersiveFallbackActive = false;
      document.documentElement.classList.remove('av-immersive-fullscreen');
      handleChange();
    }
  };

  document.addEventListener('fullscreenchange', handleChange);
  document.addEventListener('webkitfullscreenchange', handleChange);
  document.addEventListener('keydown', handleKeyDown);
  window.addEventListener('av:fullscreen-change', handleChange);

  const tg = getActiveTelegramMiniApp();
  const tgEvents = [
    'fullscreenChanged',
    'fullscreenFailed',
    'viewportChanged',
    'safeAreaChanged',
    'contentSafeAreaChanged',
  ];
  if (tg?.onEvent) {
    for (const ev of tgEvents) {
      tg.onEvent(ev, handleChange);
    }
  }

  return () => {
    document.removeEventListener('fullscreenchange', handleChange);
    document.removeEventListener('webkitfullscreenchange', handleChange);
    document.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('av:fullscreen-change', handleChange);
    if (tg?.offEvent) {
      for (const ev of tgEvents) {
        tg.offEvent(ev, handleChange);
      }
    }
  };
}

async function tryBrowserEnterFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
      return Boolean(getDocFullscreenElement());
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return Boolean(getDocFullscreenElement());
    }
  } catch {
    return false;
  }
  return false;
}

async function tryBrowserExitFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  try {
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (
      doc.webkitFullscreenElement &&
      typeof doc.webkitExitFullscreen === 'function'
    ) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
}

async function runToggleAppFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const tg = getActiveTelegramMiniApp();
  const currentlyFullscreen = getFullscreenState();

  try {
    tg?.HapticFeedback?.impactOccurred?.('light');
  } catch {
    // ignore
  }

  if (currentlyFullscreen) {
    immersiveFallbackActive = false;
    telegramFullscreenRequested = false;
    document.documentElement.classList.remove('av-immersive-fullscreen');

    const shouldExitTg =
      tg &&
      typeof tg.exitFullscreen === 'function' &&
      (tg.isFullscreen || telegramFullscreenRequested || canUseNativeTelegramFullscreen(tg));

    if (shouldExitTg && tg.exitFullscreen) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          tg.offEvent?.('fullscreenChanged', onChanged);
        };
        const onChanged = () => {
          if (settled) return;
          if (!tg.isFullscreen) {
            settled = true;
            cleanup();
            resolve();
          }
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        }, 450);

        tg.onEvent?.('fullscreenChanged', onChanged);
        try {
          tg.exitFullscreen?.();
        } catch {
          if (!settled) {
            settled = true;
            cleanup();
            resolve();
          }
        }
      });
    }

    await tryBrowserExitFullscreen();
    syncTelegramSafeAreaVars();
    emitLocalFullscreenChange();
    return getFullscreenState();
  }

  // Entering fullscreen: inside real Telegram Mini App with Bot API 8.0+
  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
    } catch {
      // ignore
    }

    if (canUseNativeTelegramFullscreen(tg) && tg.requestFullscreen) {
      telegramFullscreenRequested = true;
      const tgResult = await new Promise<'entered' | 'failed' | 'timeout'>((resolve) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          tg.offEvent?.('fullscreenChanged', onChanged);
          tg.offEvent?.('fullscreenFailed', onFailed);
        };
        const onChanged = () => {
          if (settled) return;
          if (tg.isFullscreen) {
            settled = true;
            cleanup();
            resolve('entered');
          }
        };
        const onFailed = (payload: unknown) => {
          if (settled) return;
          const errCode =
            payload && typeof payload === 'object' && 'error' in payload
              ? String((payload as { error?: unknown }).error ?? '')
              : '';
          settled = true;
          cleanup();
          if (errCode === 'ALREADY_FULLSCREEN' || tg.isFullscreen) {
            resolve('entered');
          } else {
            resolve('failed');
          }
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(tg.isFullscreen ? 'entered' : 'timeout');
        }, 650);

        tg.onEvent?.('fullscreenChanged', onChanged);
        tg.onEvent?.('fullscreenFailed', onFailed);
        try {
          tg.requestFullscreen?.();
        } catch {
          onFailed({ error: 'THROW' });
        }
      });

      if (tgResult === 'entered' || tgResult === 'timeout') {
        syncTelegramSafeAreaVars();
        emitLocalFullscreenChange();
        return getFullscreenState();
      }
      telegramFullscreenRequested = false;
    }
  }

  // Browser / fallback path: call requestFullscreen synchronously from click gesture
  const browserEntered = await tryBrowserEnterFullscreen();
  if (!browserEntered) {
    immersiveFallbackActive = true;
    document.documentElement.classList.add('av-immersive-fullscreen');
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
  }
  syncTelegramSafeAreaVars();
  emitLocalFullscreenChange();
  return getFullscreenState();
}

export function toggleAppFullscreen(): Promise<boolean> {
  if (toggleInFlight) return toggleInFlight;
  const pending = runToggleAppFullscreen().finally(() => {
    if (toggleInFlight === pending) {
      toggleInFlight = null;
    }
  });
  toggleInFlight = pending;
  return pending;
}
