import { Bookmark, Check, FolderOpen, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  BtcVolumeFilterConfig,
  FilterCondition,
  FilterMetric,
  FilterRule,
  SavedFilterPreset,
} from '../shared/types.ts';

interface ManageFiltersModalProps {
  open: boolean;
  onClose: () => void;
  activeRules: FilterRule[];
  excludeStablecoins: boolean;
  btcVolumeFilter: BtcVolumeFilterConfig;
  savedPresets: SavedFilterPreset[];
  onApply: (payload: {
    rules: FilterRule[];
    excludeStablecoins: boolean;
    btcVolumeFilter: BtcVolumeFilterConfig;
  }) => void;
  onSavePreset: (preset: SavedFilterPreset) => void;
  onDeletePreset: (id: string) => void;
  onResetAll: () => void;
}

const METRIC_OPTIONS: Array<{ value: FilterMetric; label: string; unit: '$' | '%' }> = [
  { value: 'price', label: 'Price', unit: '$' },
  { value: 'cap', label: 'Market Cap', unit: '$' },
  { value: 'volume', label: 'Volume', unit: '$' },
  { value: 'liquidity', label: 'Liquidity', unit: '$' },
  { value: 'ath', label: 'All-Time High', unit: '$' },
  { value: 'delta1h', label: '1H Change', unit: '%' },
  { value: 'delta24h', label: '24H Change', unit: '%' },
  { value: 'delta7d', label: 'Weekly Change', unit: '%' },
];

const CONDITION_OPTIONS: Array<{ value: FilterCondition; label: string }> = [
  { value: 'gte', label: 'At least' },
  { value: 'lte', label: 'At most' },
];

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
  activeRules,
  excludeStablecoins,
  btcVolumeFilter,
  savedPresets,
  onApply,
  onSavePreset,
  onDeletePreset,
  onResetAll,
}: ManageFiltersModalProps) {
  const [draftRules, setDraftRules] = useState<FilterRule[]>([createEmptyRule()]);
  const [draftExcludeStablecoins, setDraftExcludeStablecoins] = useState(excludeStablecoins);
  const [draftBtcFilter, setDraftBtcFilter] = useState<BtcVolumeFilterConfig>(btcVolumeFilter);
  const [showLoadMenu, setShowLoadMenu] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    if (open) {
      setDraftRules(activeRules.length > 0 ? activeRules.map((r) => ({ ...r })) : [createEmptyRule()]);
      setDraftExcludeStablecoins(excludeStablecoins);
      setDraftBtcFilter({ ...btcVolumeFilter });
      setShowLoadMenu(false);
      setSavingPrompt(false);
      setPresetName('');
    }
  }, [open, activeRules, excludeStablecoins, btcVolumeFilter]);

  if (!open) return null;

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    setDraftRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRuleAfter = (idx: number) => {
    const next = [...draftRules];
    next.splice(idx + 1, 0, createEmptyRule('cap'));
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
      excludeStablecoins: draftExcludeStablecoins,
      btcVolumeFilter: draftBtcFilter,
    });
    onClose();
  };

  const handleReset = () => {
    setDraftRules([createEmptyRule('volume')]);
    setDraftExcludeStablecoins(false);
    setDraftBtcFilter({ enabled: false, timeframe: '24h', min: '', max: '' });
    onResetAll();
  };

  const handleSavePreset = () => {
    const cleanName = presetName.trim();
    if (!cleanName) return;
    onSavePreset({
      id: `preset_${Date.now()}`,
      name: cleanName,
      excludeStablecoins: draftExcludeStablecoins,
      rules: draftRules.filter((r) => r.value.trim() !== ''),
      btcVolumeFilter: { ...draftBtcFilter },
      createdAt: Date.now(),
    });
    setSavingPrompt(false);
    setPresetName('');
  };

  const handleLoadPreset = (preset: SavedFilterPreset) => {
    setDraftExcludeStablecoins(preset.excludeStablecoins);
    setDraftRules(preset.rules.length > 0 ? preset.rules.map((r) => ({ ...r })) : [createEmptyRule()]);
    setDraftBtcFilter({ ...preset.btcVolumeFilter });
    setShowLoadMenu(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-filters-title"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-[740px] rounded-2xl p-6 sm:p-7 text-slate-100 relative max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="manage-filters-title" className="text-2xl font-semibold tracking-tight text-white">
              Manage Filters
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Only coins matching all filter criteria will be shown
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Manage Filters"
            onClick={onClose}
            className="p-2 -mr-2 -mt-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Exclude Stablecoins Toggle */}
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={draftExcludeStablecoins}
            onClick={() => setDraftExcludeStablecoins((v) => !v)}
            className={`relative w-11 h-6 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3fd2b6] ${
              draftExcludeStablecoins ? 'bg-[#de4848]' : 'bg-slate-600/80'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-4 h-4 rounded-sm bg-white transition-transform ${
                draftExcludeStablecoins ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
          <span
            onClick={() => setDraftExcludeStablecoins((v) => !v)}
            className="text-sm font-medium text-slate-300 cursor-pointer select-none"
          >
            Exclude stablecoins
          </span>
        </div>

        {/* Multi-Condition Filter Rows */}
        <div className="mt-5 space-y-2.5">
          {draftRules.map((rule, index) => {
            const metricMeta = METRIC_OPTIONS.find((m) => m.value === rule.metric) ?? METRIC_OPTIONS[2];
            return (
              <div
                key={rule.id}
                className="rounded-xl border border-white/[0.08] bg-[#1a1a21]/85 px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5"
              >
                <span className="w-5 text-center text-sm text-slate-400 font-mono-tabular shrink-0">
                  {index + 1}
                </span>

                <select
                  aria-label={`Filter ${index + 1} metric`}
                  value={rule.metric}
                  onChange={(e) => updateRule(rule.id, { metric: e.target.value as FilterMetric })}
                  className="glass-control rounded-lg px-3 py-2 text-sm text-slate-100 min-w-[136px] focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                >
                  {METRIC_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#16161b] text-slate-100">
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={`Filter ${index + 1} condition`}
                  value={rule.condition}
                  onChange={(e) => updateRule(rule.id, { condition: e.target.value as FilterCondition })}
                  className="glass-control rounded-lg px-3 py-2 text-sm text-slate-100 min-w-[116px] focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
                >
                  {CONDITION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#16161b] text-slate-100">
                      {opt.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                  <span className="text-base font-medium text-slate-200 w-4 text-center shrink-0">
                    {metricMeta.unit}
                  </span>
                  <input
                    type="number"
                    step="any"
                    placeholder="Enter Value..."
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    className="w-full rounded-lg bg-[#121216] border border-white/[0.08] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#3fd2b6]"
                  />
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    aria-label="Remove filter row"
                    onClick={() => removeRule(rule.id)}
                    className="w-8 h-8 rounded-md bg-slate-600/50 hover:bg-slate-600 text-slate-200 flex items-center justify-center transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Add filter row"
                    onClick={() => addRuleAfter(index)}
                    className="w-8 h-8 rounded-md bg-[#3fd2b6] hover:bg-[#35bda3] text-slate-950 flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated BTC Volume Filter Section */}
        <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2.5">
                <input
                  id="btc-vol-toggle"
                  type="checkbox"
                  checked={draftBtcFilter.enabled}
                  onChange={(e) =>
                    setDraftBtcFilter((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#3fd2b6] rounded"
                />
                <label htmlFor="btc-vol-toggle" className="text-sm font-semibold text-slate-100 cursor-pointer">
                  BTC-Denominated Trading Volume Filter
                </label>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Distinguishes BTC-denominated total volume from USD-denominated volume above.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0f0f12] border border-white/[0.06]">
              {(['1h', '4h', '24h'] as const).map((tf) => {
                const label = tf === '1h' ? '1 Hour' : tf === '4h' ? '4 Hours' : '24 Hours';
                const active = draftBtcFilter.timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setDraftBtcFilter((prev) => ({ ...prev, timeframe: tf }))}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#3fd2b6] text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {draftBtcFilter.timeframe === '24h' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Min 24h BTC-Denominated Total Volume (BTC)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 500"
                  value={draftBtcFilter.min}
                  onChange={(e) =>
                    setDraftBtcFilter((prev) => ({ ...prev, min: e.target.value, enabled: true }))
                  }
                  className="w-full rounded-lg bg-[#121216] border border-white/[0.08] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#3fd2b6]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Max 24h BTC-Denominated Total Volume (BTC)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Optional max BTC..."
                  value={draftBtcFilter.max}
                  onChange={(e) =>
                    setDraftBtcFilter((prev) => ({ ...prev, max: e.target.value, enabled: true }))
                  }
                  className="w-full rounded-lg bg-[#121216] border border-white/[0.08] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#3fd2b6]"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
              <strong>Unavailable from LiveCoinWatch API:</strong> LiveCoinWatch provides 24-hour total
              cryptocurrency volume denominated in BTC or USD, but does not provide 1-hour or 4-hour
              BTC-pair historical rolling volume on listing endpoints. Select <strong>24 Hours</strong> to
              filter by verified BTC-denominated volume.
            </div>
          )}
        </div>

        {/* Save Preset Inline Prompt */}
        {savingPrompt && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#3fd2b6]/30 bg-[#16161b] p-3">
            <input
              type="text"
              maxLength={48}
              placeholder="Preset name (e.g. High Liquidity Altcoins)..."
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg bg-[#0f0f12] border border-white/[0.1] px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#3fd2b6]"
            />
            <button
              type="button"
              onClick={handleSavePreset}
              className="px-3.5 py-1.5 rounded-lg bg-[#3fd2b6] text-slate-950 font-semibold text-xs hover:bg-[#35bda3]"
            >
              Confirm Save
            </button>
            <button
              type="button"
              onClick={() => setSavingPrompt(false)}
              className="px-3 py-1.5 rounded-lg glass-control text-slate-300 text-xs"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Footer Action Bar (matches Screenshot 1) */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 relative">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLoadMenu((v) => !v)}
                className="glass-control rounded-lg px-3.5 py-2 text-sm font-medium text-slate-200 flex items-center gap-2 whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 text-slate-300" />
                <span>Load Filter</span>
              </button>

              {showLoadMenu && (
                <div className="absolute left-0 bottom-12 z-20 w-64 rounded-xl glass-panel border border-white/10 p-1.5 shadow-2xl">
                  {savedPresets.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-400">
                      No saved filters yet. Use Save Filter to store one.
                    </div>
                  ) : (
                    savedPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadPreset(preset)}
                          className="text-left flex-1 truncate text-slate-200 font-medium"
                        >
                          {preset.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${preset.name}`}
                          onClick={() => onDeletePreset(preset.id)}
                          className="p-1 text-slate-400 hover:text-rose-400"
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
              className="glass-control rounded-lg px-3.5 py-2 text-sm font-medium text-slate-200 flex items-center gap-2 whitespace-nowrap"
            >
              <Bookmark className="w-4 h-4 text-slate-300" />
              <span>Save Filter</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={handleReset}
              className="glass-control rounded-lg px-3.5 py-2 text-sm font-medium text-slate-200 flex items-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 text-slate-300" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="rounded-lg px-4 py-2 text-sm font-semibold bg-[#3fd2b6] hover:bg-[#35bda3] text-slate-950 flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Apply Filters</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
