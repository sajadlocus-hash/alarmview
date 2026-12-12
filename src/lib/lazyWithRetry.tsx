import { Component, lazy, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import type { AppLanguage } from '../../shared/types';

const CHUNK_RELOAD_KEY = 'alarmview_chunk_reload_at';

function isChunkLoadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk')
  );
}

function isStaleReactHookMismatchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('invalid hook call') ||
    (msg.includes('cannot read properties of null') &&
      (msg.includes("reading 'usestate'") ||
        msg.includes("reading 'useeffect'") ||
        msg.includes("reading 'usememo'") ||
        msg.includes("reading 'useref'") ||
        msg.includes("reading 'usecallback'") ||
        msg.includes("reading 'usecontext'")))
  );
}

function tryGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(
      window.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0',
    );
    if (!Number.isFinite(lastReload) || Date.now() - lastReload > 10_000) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return false;
}

/**
 * Resilient wrapper around React.lazy that retries transient network/dev-server
 * dynamic import failures and triggers a single guarded reload if a stale chunk
 * hash cannot be fetched.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries = 2,
) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, 350 * (attempt + 1)),
          );
        }
      }
    }

    if (
      (isChunkLoadError(lastError) || isStaleReactHookMismatchError(lastError)) &&
      tryGuardedReload()
    ) {
      // Keep Suspense pending while browser reloads so no error flashes
      return await new Promise<{ default: T }>(() => {});
    }

    throw lastError;
  });
}

interface LazyErrorBoundaryProps {
  lang: AppLanguage;
  children: ReactNode;
}

interface LazyErrorBoundaryState {
  hasError: boolean;
}

export class LazyErrorBoundary extends Component<
  LazyErrorBoundaryProps,
  LazyErrorBoundaryState
> {
  state: LazyErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): LazyErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Lazy view load error:', error, info);
    if (isChunkLoadError(error) || isStaleReactHookMismatchError(error)) {
      tryGuardedReload();
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isFa = this.props.lang === 'fa';
      return (
        <div className="flex-1 flex items-center justify-center p-6 min-h-[40dvh]">
          <div className="max-w-sm w-full rounded-xl border border-slate-200 dark:border-[#1B1F2A] bg-white dark:bg-[#08090D] p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {isFa
                ? 'بارگذاری این بخش با خطا مواجه شد'
                : 'Failed to load this section'}
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              {isFa
                ? 'احتمالاً صفحه پس از به‌روزرسانی نیاز به بارگذاری مجدد دارد.'
                : 'A quick reload is needed to fetch the latest module.'}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-2 rounded-lg bg-[#2962FF] hover:bg-[#1E53E5] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {isFa ? 'بارگذاری مجدد' : 'Reload'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
