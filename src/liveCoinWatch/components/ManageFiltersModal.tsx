import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  FolderOpen,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppLanguage } from '../../../shared/types';
import {
  DEFAULT_TREND_FILTER,
  type BtcVolumeFilterConfig,
  type FilterCondition,
  type FilterMetric,
  type FilterRule,
  type ListingAgeFilter,
  type QuoteCurrency,
  type SavedFilterPreset,
  type TrendDirection,
  type TrendFilterConfig,
  type TrendPairScope,
  type TrendTimeframe,
} from '../shared/types.ts';
import { TREND_TIMEFRAME_OPTIONS } from './TrendDirectionFilter.tsx';

interface ManageFiltersModalProps {
  open: boolean;
  onClose: () => void;
  lang?: AppLanguage;
  quoteCurrency: QuoteCurrency;
  activeRules: FilterRule[];
  excludeStablecoins: boolean;
  btcVolumeFilter: BtcVolumeFilterConfig;
  trendFilter: TrendFilterConfig;
  listingAgeFilter: ListingAgeFilter;
  savedPresets: SavedFilterPreset[];
  onApply: (payload: {
    rules: FilterRule[];
    excludeStablecoins: boolean;
    btcVolumeFilter: BtcVolumeFilterConfig;
    trendFilter: TrendFilterConfig;
    listingAgeFilter: ListingAgeFilter;
  }) => void;
  onSavePreset: (preset: SavedFilterPreset) => void;
  onDeletePreset: (id: string) => void;
  onResetAll: () => void;
}

function getConditionOptions(
  isFa: boolean,
): Array<{ value: FilterCondition; label: string }> {
  return [
    { value: 'gte', label: isFa ? 'حداقل (≥)' : 'At least (≥)' },
    { value: 'lte', label: isFa ? 'حداکثر (≤)' : 'At most (≤)' },
  ];
}

function getMetricOptions(
  quoteCurrency: QuoteCurrency,
  isFa: boolean,
): Array<{ value: FilterMetric; label: string; unit: string }> {
  const quoteUnit = quoteCurrency === 'BTC' ? '₿' : '$';
  return [
    { value: 'price', label: isFa ? `قیمت (${quoteCurrency})` : `Price (${quoteCurrency})`, unit: quoteUnit },
    { value: 'cap', label: isFa ? `ارزش بازار (${quoteCurrency})` : `Market Cap (${quoteCurrency})`, unit: quoteUnit },
    { value: 'volume', label: isFa ? `حجم ۲۴ ساعته (${quoteCurrency})` : `Volume 24h (${quoteCurrency})`, unit: quoteUnit },
    { value: 'volumeBtc', label: isFa ? 'حجم ۲۴ ساعته BTC (₿)' : '24h BTC Volume (₿)', unit: '₿' },
    { value: 'liquidity', label: isFa ? `نقدینگی ±۲٪ (${quoteCurrency})` : `Liquidity ±2% (${quoteCurrency})`, unit: quoteUnit },
    { value: 'ath', label: isFa ? 'سقف تاریخی (USD)' : 'All-Time High (USD)', unit: '$' },
    { value: 'age', label: isFa ? 'سن لیست شدن (روز)' : 'Listing Age (Days)', unit: isFa ? 'ر' : 'd' },
    { value: 'delta1h', label: isFa ? 'تغییر ۱ ساعته (%)' : '1H Change (%)', unit: '%' },
    { value: 'delta24h', label: isFa ? 'تغییر ۲۴ ساعته (%)' : '24H Change (%)', unit: '%' },
    { value: 'delta7d', label: isFa ? 'تغییر ۷ روزه (%)' : '7D Change (%)', unit: '%' },
    { value: 'delta30d', label: isFa ? 'تغییر ۳۰ روزه (%)' : '30D Change (%)', unit: '%' },
    { value: 'delta90d', label: isFa ? 'تغییر ۹۰ روزه (%)' : '90D Change (%)', unit: '%' },
    { value: 'delta1y', label: isFa ? 'تغییر ۱ ساله (%)' : '1Y Change (%)', unit: '%' },
  ];
}

function createEmptyRule(metric: FilterMetric = 'volume'): FilterRule {
  return {
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    metric,
    condition: 'gte',
    value: '',
  };
}

export function ManageFiltersModal({
  open,
  onClose,
  lang = 'en',
  quoteCurrency,
  activeRules,
  excludeStablecoins,
  btcVolumeFilter,
  trendFilter,
  listingAgeFilter,
  savedPresets,
  onApply,
  onSavePreset,
  onDeletePreset,
  onResetAll,
}: ManageFiltersModalProps) {
  const isFa = lang === 'fa';
  const metricOptions = getMetricOptions(quoteCurrency, isFa);
  const conditionOptions = getConditionOptions(isFa);

  const [draftRules, setDraftRules] = useState<FilterRule[]>([createEmptyRule()]);
  const [draftBtcFilter, setDraftBtcFilter] = useState<BtcVolumeFilterConfig>(btcVolumeFilter);
  const [draftTrendFilter, setDraftTrendFilter] = useState<TrendFilterConfig>(trendFilter);
  const [draftAgeFilter, setDraftAgeFilter] = useState<ListingAgeFilter>(listingAgeFilter);
  const [showLoadMenu, setShowLoadMenu] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    if (open) {
      setDraftRules(
        activeRules.length > 0 ? activeRules.map((r) => ({ ...r })) : [createEmptyRule()],
      );
      setDraftBtcFilter({ ...btcVolumeFilter });
      setDraftTrendFilter({ ...trendFilter });
      setDraftAgeFilter(listingAgeFilter);
      setShowLoadMenu(false);
      setSavingPrompt(false);
      setPresetName('');
    }
  }, [open, activeRules, excludeStablecoins, btcVolumeFilter, trendFilter, listingAgeFilter]);

  if (!open) return null;

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    setDraftRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRuleAfter = (idx: number) => {
    const next = [...draftRules];
    next.splice(idx + 1, 0, createEmptyRule('delta24h'));
    setDraftRules(next);
  };

  const removeRule = (id: string) => {
    if (draftRules.length <= 1) {
      setDraftRules([createEmptyRule('volume')]);
      return;
    }
    setDraftRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleApply = () => {
    const cleaned = draftRules.filter((r) => r.value.trim() !== '');
    onApply({
      rules: cleaned,
      excludeStablecoins: true,
      btcVolumeFilter: draftBtcFilter,
      trendFilter: draftTrendFilter,
      listingAgeFilter: draftAgeFilter,
    });
    onClose();
  };

  const handleReset = () => {
    setDraftRules([createEmptyRule('volume')]);
    setDraftBtcFilter({ enabled: false, timeframe: '24h', min: '', max: '' });
    setDraftTrendFilter({ ...DEFAULT_TREND_FILTER });
    setDraftAgeFilter('all');
    onResetAll();
  };

  const handleSavePreset = () => {
    const cleanName = presetName.trim();
    if (!cleanName) return;
    onSavePreset({
      id: `preset_${Date.now()}`,
      name: cleanName,
      excludeStablecoins: true,
      rules: draftRules.filter((r) => r.value.trim() !== ''),
      btcVolumeFilter: { ...draftBtcFilter },
      trendFilter: { ...draftTrendFilter },
      listingAgeFilter: draftAgeFilter,
      createdAt: Date.now(),
    });
    setSavingPrompt(false);
    setPresetName('');
  };

  const handleLoadPreset = (preset: SavedFilterPreset) => {
    setDraftRules(
      preset.rules.length > 0 ? preset.rules.map((r) => ({ ...r })) : [createEmptyRule()],
    );
    setDraftBtcFilter({ ...preset.btcVolumeFilter });
    setDraftTrendFilter(
      preset.trendFilter ? { ...preset.trendFilter } : { ...DEFAULT_TREND_FILTER },
    );
    setDraftAgeFilter(preset.listingAgeFilter ?? 'all');
    setShowLoadMenu(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-filters-title"
      onClick={onClose}
    >
      <div
        dir={isFa ? 'rtl' : 'ltr'}
        className="w-full max-w-[760px] rounded-2xl border border-slate-200/90 dark:border-white/[0.1] bg-white/98 dark:bg-[#141418]/98 backdrop-blur-xl shadow-2xl p-5 sm:p-6 text-slate-900 dark:text-[#F4F4F5] relative max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="manage-filters-title"
              className="text-xl font-bold tracking-tight text-slate-950 dark:text-[#F4F4F5]"
            >
              {isFa ? 'مدیریت فیلترهای بازار' : 'Manage Filters'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-1">
              {isFa
                ? 'ارزهایی نمایش داده می‌شوند که تمام شرط‌های انتخاب‌شده را داشته باشند.'
                : 'Only coins matching all active criteria and timeframes will be shown'}
            </p>
          </div>
          <button
            type="button"
            aria-label={isFa ? 'بستن مدیریت فیلترها' : 'Close Manage Filters'}
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-Timeframe Bullish / Bearish & BTC-Pair Section */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0D0D10] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-[#F4F4F5]">
                {isFa ? 'فیلتر روند و تایم‌فریم‌ها' : 'Directional Trend & Timeframes'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#8E8E93] mt-0.5">
                {isFa
                  ? 'تفکیک ارزهای صعودی و نزولی (از جمله جفت‌های بیت‌کوین) در ۶ تایم‌فریم'
                  : 'Separate bullish and bearish movers (including BTC pairs) across 6 timeframes'}
              </p>
            </div>

            {/* Pair Scope Toggle */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08]">
              {(
                [
                  {
                    key: 'quote' as TrendPairScope,
                    label:
                      quoteCurrency === 'BTC'
                        ? isFa
                          ? '₿ جفت BTC'
                          : '₿ BTC Pair'
                        : isFa
                          ? '$ جفت USD'
                          : '$ USD Pair',
                  },
                  ...(quoteCurrency === 'USD'
                    ? [
                        {
                          key: 'btc' as TrendPairScope,
                          label: isFa ? '₿ جفت BTC' : '₿ BTC Pair',
                        },
                      ]
                    : []),
                ]
              ).map((opt) => {
                const active =
                  quoteCurrency === 'BTC'
                    ? true
                    : draftTrendFilter.pairScope === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setDraftTrendFilter((prev) => ({ ...prev, pairScope: opt.key }))
                    }
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold font-mono-tabular transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                        : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Direction Segmented Control */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08]">
              {(
                [
                  { key: 'all' as TrendDirection, label: isFa ? 'همه روندها' : 'All' },
                  { key: 'bullish' as TrendDirection, label: isFa ? 'صعودی' : 'Bullish' },
                  { key: 'bearish' as TrendDirection, label: isFa ? 'نزولی' : 'Bearish' },
                ]
              ).map((opt) => {
                const active = draftTrendFilter.direction === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setDraftTrendFilter((prev) => ({ ...prev, direction: opt.key }))
                    }
                    className={`px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      active
                        ? opt.key === 'bullish'
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : opt.key === 'bearish'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold'
                            : 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                        : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {opt.key === 'bullish' && <ArrowUp className="w-3.5 h-3.5" />}
                    {opt.key === 'bearish' && <ArrowDown className="w-3.5 h-3.5" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 6 Timeframe Buttons */}
            <div className="inline-flex items-center flex-wrap gap-1">
              {TREND_TIMEFRAME_OPTIONS.map((tf) => {
                const active = draftTrendFilter.timeframe === tf.value;
                return (
                  <button
                    key={tf.value}
                    type="button"
                    onClick={() =>
                      setDraftTrendFilter((prev) => ({
                        ...prev,
                        timeframe: tf.value as TrendTimeframe,
                      }))
                    }
                    className={`px-2.5 py-1 rounded-full text-xs font-mono-tabular transition-colors border ${
                      active
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* New Listings Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-600 dark:text-[#8E8E93]">
            {isFa ? 'فیلتر سن لیست شدن (فقط آلت‌کوین‌ها)' : 'Listing Age (Altcoins Only)'}
          </span>

          <div className="inline-flex items-center p-0.5 rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08]">
            {(
              [
                { key: 'all' as ListingAgeFilter, label: isFa ? 'همه ارزها' : 'All Coins' },
                { key: 'new90' as ListingAgeFilter, label: isFa ? 'تازه ≤۹۰روز' : 'New ≤90d' },
                { key: 'new30' as ListingAgeFilter, label: isFa ? 'جدید ≤۳۰روز' : 'Fresh ≤30d' },
              ]
            ).map((opt) => {
              const active = draftAgeFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setDraftAgeFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                      : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Multi-Condition Numeric Rules (Includes 1H, 24H, 7D, 30D, 90D, 1Y, BTC Vol, Age) */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {isFa ? 'شرط‌های عددی پیشرفته (تمامی تایم‌فریم‌ها)' : 'Custom Metric Rules (All Timeframes)'}
          </div>
          {draftRules.map((rule, index) => {
            const metricMeta =
              metricOptions.find((m) => m.value === rule.metric) ?? metricOptions[2];
            return (
              <div
                key={rule.id}
                className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#17171B] px-3 py-2 flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <span className="w-5 text-center text-xs text-slate-400 dark:text-[#8E8E93] font-mono-tabular shrink-0">
                  {index + 1}
                </span>

                <select
                  aria-label={isFa ? `شاخص فیلتر ${index + 1}` : `Filter ${index + 1} metric`}
                  value={rule.metric}
                  onChange={(e) =>
                    updateRule(rule.id, { metric: e.target.value as FilterMetric })
                  }
                  className="rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] min-w-[155px] focus:outline-none focus:border-indigo-500/80"
                >
                  {metricOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-white dark:bg-[#17171B] text-slate-900 dark:text-[#F4F4F5]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isFa ? `شرط فیلتر ${index + 1}` : `Filter ${index + 1} condition`}
                  value={rule.condition}
                  onChange={(e) =>
                    updateRule(rule.id, { condition: e.target.value as FilterCondition })
                  }
                  className="rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] min-w-[116px] focus:outline-none focus:border-indigo-500/80"
                >
                  {conditionOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-white dark:bg-[#17171B] text-slate-900 dark:text-[#F4F4F5]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                  <span className="text-xs font-mono-tabular font-semibold text-indigo-600 dark:text-indigo-400 w-4 text-center shrink-0">
                    {metricMeta.unit}
                  </span>
                  <input
                    type="number"
                    step="any"
                    dir="ltr"
                    placeholder={isFa ? 'مقدار عددی...' : 'Enter Value...'}
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    className="w-full rounded-full bg-white dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] font-mono-tabular focus:outline-none focus:border-indigo-500/80"
                  />
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ms-auto">
                  <button
                    type="button"
                    aria-label={isFa ? 'حذف ردیف فیلتر' : 'Remove filter row'}
                    onClick={() => removeRule(rule.id)}
                    className="w-7 h-7 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#23232B] hover:bg-slate-200/80 dark:hover:bg-[#34343B] text-slate-600 dark:text-zinc-200 flex items-center justify-center transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isFa ? 'افزودن ردیف فیلتر' : 'Add filter row'}
                    onClick={() => addRuleAfter(index)}
                    className="w-7 h-7 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated BTC Volume Filter Section */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0D0D10] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <input
                id="btc-vol-toggle"
                type="checkbox"
                checked={draftBtcFilter.enabled}
                onChange={(e) =>
                  setDraftBtcFilter((prev) => ({
                    ...prev,
                    enabled: e.target.checked,
                    timeframe: '24h',
                  }))
                }
                className="w-4 h-4 accent-indigo-500 rounded"
              />
              <label
                htmlFor="btc-vol-toggle"
                className="text-xs font-semibold text-slate-900 dark:text-[#F4F4F5] cursor-pointer"
              >
                {isFa ? 'فیلتر حجم ۲۴ ساعته بر حسب بیت‌کوین (BTC)' : '24h BTC-Denominated Volume Filter'}
              </label>
            </div>
            <span className="text-[11px] font-mono-tabular text-indigo-600 dark:text-[#E6C884]">
              {isFa ? 'حجم تاییدشده ۲۴ ساعته BTC' : '24H Verified BTC Vol'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-[#8E8E93] mb-1">
                {isFa ? 'حداقل حجم ۲۴ ساعته (BTC)' : 'Min 24h Volume (BTC)'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                dir="ltr"
                placeholder={isFa ? 'مثلاً 500' : 'e.g. 500'}
                value={draftBtcFilter.min}
                onChange={(e) =>
                  setDraftBtcFilter((prev) => ({
                    ...prev,
                    timeframe: '24h',
                    min: e.target.value,
                    enabled:
                      e.target.value.trim() !== '' || prev.max.trim() !== '',
                  }))
                }
                className="w-full rounded-full bg-white dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] px-3.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] font-mono-tabular focus:outline-none focus:border-indigo-500/80"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-[#8E8E93] mb-1">
                {isFa ? 'حداکثر حجم ۲۴ ساعته (BTC)' : 'Max 24h Volume (BTC)'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                dir="ltr"
                placeholder={isFa ? 'سقف اختیاری BTC...' : 'Optional max BTC...'}
                value={draftBtcFilter.max}
                onChange={(e) =>
                  setDraftBtcFilter((prev) => ({
                    ...prev,
                    timeframe: '24h',
                    max: e.target.value,
                    enabled:
                      e.target.value.trim() !== '' || prev.min.trim() !== '',
                  }))
                }
                className="w-full rounded-full bg-white dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] px-3.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] font-mono-tabular focus:outline-none focus:border-indigo-500/80"
              />
            </div>
          </div>
        </div>

        {/* Save Preset Inline Prompt */}
        {savingPrompt && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-500/35 bg-indigo-500/5 dark:bg-[#17171B] p-3">
            <input
              type="text"
              maxLength={48}
              placeholder={
                isFa
                  ? 'نام پیش‌تنظیم (مثلاً صعودی بالای ۵۰۰ BTC)...'
                  : 'Preset name (e.g. Bullish BTC Pairs ≥500 BTC)...'
              }
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              className="flex-1 min-w-[200px] rounded-full bg-white dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.1] px-3.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] focus:outline-none focus:border-indigo-500/80"
            />
            <button
              type="button"
              onClick={handleSavePreset}
              className="px-3.5 py-1.5 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-xs"
            >
              {isFa ? 'تایید و ذخیره' : 'Confirm Save'}
            </button>
            <button
              type="button"
              onClick={() => setSavingPrompt(false)}
              className="px-3 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100 dark:bg-[#23232B] text-slate-700 dark:text-zinc-300 text-xs"
            >
              {isFa ? 'انصراف' : 'Cancel'}
            </button>
          </div>
        )}

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2 relative">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLoadMenu((v) => !v)}
                className="rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#F4F4F5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-[#E6C884]" />
                <span>{isFa ? 'بارگذاری فیلتر' : 'Load Filter'}</span>
              </button>

              {showLoadMenu && (
                <div className="absolute start-0 bottom-11 z-20 w-64 rounded-2xl border border-slate-200/90 dark:border-white/[0.1] bg-white/98 dark:bg-[#141418]/98 backdrop-blur-xl p-1.5 shadow-2xl">
                  {savedPresets.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-[#8E8E93]">
                      {isFa
                        ? 'هنوز فیلتری ذخیره نشده است. از گزینه «ذخیره فیلتر» استفاده کنید.'
                        : 'No saved filters yet. Use Save Filter to store one.'}
                    </div>
                  ) : (
                    savedPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadPreset(preset)}
                          className="text-start flex-1 truncate text-slate-900 dark:text-[#F4F4F5] font-medium"
                        >
                          {preset.name}
                        </button>
                        <button
                          type="button"
                          aria-label={isFa ? `حذف ${preset.name}` : `Delete ${preset.name}`}
                          onClick={() => onDeletePreset(preset.id)}
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSavingPrompt(true)}
              className="rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#F4F4F5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5 text-slate-500 dark:text-[#E6C884]" />
              <span>{isFa ? 'ذخیره فیلتر' : 'Save Filter'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 ms-auto">
            <button
              type="button"
              onClick={handleReset}
              className="rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#F4F4F5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isFa ? 'بازنشانی' : 'Reset'}</span>
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="rounded-full px-4 py-1.5 text-xs font-semibold bg-indigo-500 hover:bg-indigo-400 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-[0_0_20px_rgba(99,102,241,0.3)]"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{isFa ? 'اعمال فیلترها' : 'Apply Filters'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
