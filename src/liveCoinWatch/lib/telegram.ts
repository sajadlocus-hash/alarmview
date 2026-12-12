interface TelegramBackButton {
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface TelegramMainButton {
  setText: (text: string) => void;
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface TelegramHapticFeedback {
  selectionChanged?: () => void;
  notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
}

export interface TelegramWebAppHandle {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  BackButton?: TelegramBackButton;
  MainButton?: TelegramMainButton;
  HapticFeedback?: TelegramHapticFeedback;
}

export function getTelegramWebApp(): TelegramWebAppHandle | null {
  if (typeof window === 'undefined') return null;
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebAppHandle } })
    .Telegram?.WebApp;
  if (!tg || typeof tg.initData !== 'string' || tg.initData.length === 0) {
    return null;
  }
  return tg;
}

export function initializeTelegramMiniApp(
  onUpdate?: (info: { isTelegram: boolean }) => void,
): { isTelegram: boolean } {
  const wa = getTelegramWebApp();
  const isTelegram = Boolean(wa);
  if (wa) {
    try {
      wa.ready?.();
      wa.expand?.();
    } catch {
      // ignore outside Telegram
    }
  }
  onUpdate?.({ isTelegram });
  return { isTelegram };
}
