import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

function shouldLoadTelegramSdk(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.Telegram?.WebApp) return true;
  const w = window as unknown as Record<string, unknown>;
  if (
    w.TelegramWebviewProxy !== undefined ||
    w.TelegramWebview !== undefined
  ) {
    return true;
  }
  const hash = window.location.hash || '';
  if (
    hash.includes('tgWebAppData=') ||
    hash.includes('tgWebAppVersion=') ||
    hash.includes('tgWebAppPlatform=') ||
    hash.includes('tgWebAppThemeParams=')
  ) {
    return true;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('tgWebApp') === '1' || params.has('tgWebAppStartParam')) {
    return true;
  }
  try {
    const stored = window.sessionStorage.getItem('__telegram__initParams');
    if (stored && stored !== '{}' && stored.includes('tgWebApp')) {
      return true;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return false;
}

function loadTelegramSdkIfNeeded(): Promise<void> {
  if (!shouldLoadTelegramSdk() || window.Telegram?.WebApp) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(done, 2500);
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      done();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      done();
    };
    document.head.appendChild(script);
  });
}

void loadTelegramSdkIfNeeded().then(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});

