import { formatCompactUsd, formatTimestamp } from '../lib/formatters.ts';
import {
  DEFAULT_DASHBOARD_CONFIG,
  type DashboardConfig,
  type MarketOverview,
  type OverviewMetricKey,
} from '../shared/types.ts';

interface MarketOverviewStripProps {
  overview: MarketOverview | null;
  loading: boolean;
  filteredCount: number;
  totalCount: number;
  dashboardConfig?: DashboardConfig;
}

export function MarketOverviewStrip({
  overview,
  loading,
  filteredCount,
  totalCount,
  dashboardConfig = DEFAULT_DASHBOARD_CONFIG,
}: MarketOverviewStripProps) {
  if (!dashboardConfig.showOverviewStrip) {
    return null;
  }

  const btcDomText =
    overview?.btcDominance !== null && overview?.btcDominance !== undefined
      ? `${(overview.btcDominance <= 1 ? overview.btcDominance * 100 : overview.btcDominance).toFixed(2)}%`
      : 'N/A';

  const allMetricCards: Record<OverviewMetricKey, { label: string; value: string }> = {
    cap: {
      label: 'Total Market Cap',
      value: formatCompactUsd(overview?.cap),
    },
    volume: {
      label: '24h Market Volume',
      value: formatCompactUsd(overview?.volume),
    },
    liquidity: {
      label: 'Global Liquidity ±2%',
      value: formatCompactUsd(overview?.liquidity),
    },
    btcDominance: {
      label: 'BTC Dominance',
      value: btcDomText,
    },
    matches: {
      label: 'Screener Matches',
      value: totalCount > 0 ? `${filteredCount} / ${totalCount}` : '0',
    },
  };

  const enabledKeys =
    dashboardConfig.overviewMetrics.length > 0
      ? dashboardConfig.overviewMetrics
      : DEFAULT_DASHBOARD_CONFIG.overviewMetrics;

  const items = enabledKeys
    .filter((key) => key in allMetricCards)
    .map((key) => ({ key, ...allMetricCards[key] }));

  return (
    <section aria-label="Global market overview" className="space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {items.map((item) => (
          <div key={item.key} className="glass-surface rounded-xl px-4 py-3 flex flex-col justify-between gap-1">
            <span className="text-[12px] text-slate-400 font-medium truncate">{item.label}</span>
            {loading && !overview ? (
              <div className="h-6 w-24 rounded bg-slate-700/40 animate-pulse" />
            ) : (
              <div className="text-base sm:text-lg font-semibold text-slate-100 font-mono-tabular truncate">
                {item.value}
              </div>
            )}
          </div>
        ))}
      </div>
      {overview && (
        <div className="flex items-center justify-between text-[12px] text-slate-400 px-1">
          <span>
            Market Feed <span aria-hidden="true">·</span> {overview.source}
          </span>
          <span className="font-mono-tabular">
            Updated {formatTimestamp(overview.updatedAt)}
          </span>
        </div>
      )}
    </section>
  );
}
