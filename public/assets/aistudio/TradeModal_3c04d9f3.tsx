import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare, Plus, Trash2, X } from 'lucide-react';
import {
  MarketType,
  Trade,
  TradeDirection,
  TradeTimeframe,
} from '../types/trading';
import { calculateRawTradeValues, formatCurrency } from '../utils/calculations';
import {
  ChecklistItem,
  MISTAKE_OPTIONS,
  PRE_TRADE_CHECKLIST_ITEMS,
  SETUP_OPTIONS,
} from '../data/seedTrades';
import { CHECKLIST_LABELS, formatMistakeLabel, Lang, TEXT } from '../i18n/translations';

interface TradeModalProps {
  isOpen: boolean;
  editingTrade: Trade | null;
  prefillTrade?: Partial<Trade> | null;
  currentEquity: number;
  onClose: () => void;
  onSave: (trade: Trade, isEdit: boolean, checklistTotalCount?: number) => void;
  lang: Lang;
  customChecklistRules?: string[];
  onCustomChecklistChange?: (rules: string[]) => void;
}

const CHECKLIST_STORAGE_KEY = 'crypto_excel_checklist_template_v1';

export const TradeModal: React.FC<TradeModalProps> = ({
  isOpen,
  editingTrade,
  prefillTrade,
  currentEquity,
  onClose,
  onSave,
  lang,
  customChecklistRules,
  onCustomChecklistChange,
}) => {
  const t = TEXT[lang];

  const [checklistTemplate, setChecklistTemplate] = useState<ChecklistItem[]>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return PRE_TRADE_CHECKLIST_ITEMS;
  });

  useEffect(() => {
    if (!customChecklistRules) return;
    const customItems: ChecklistItem[] = customChecklistRules.map((encoded) => {
      const sep = encoded.indexOf('::');
      if (sep > 0) {
        return {
          id: encoded.slice(0, sep),
          label: encoded.slice(sep + 2),
          isDefault: false,
        };
      }
      return {
        id: `custom-${encoded.slice(0, 24)}`,
        label: encoded,
        isDefault: false,
      };
    });
    setChecklistTemplate([...PRE_TRADE_CHECKLIST_ITEMS, ...customItems]);
  }, [customChecklistRules]);

  const [newCriterion, setNewCriterion] = useState('');

  const [form, setForm] = useState<Trade>({
    id: '',
    date: new Date().toISOString().slice(0, 10),
    time: '14:30',
    symbol: 'BTCUSDT',
    market: 'Futures',
    direction: 'LONG',
    entryPrice: 92000,
    exitPrice: 94500,
    stopLoss: 90800,
    takeProfit: 95000,
    volume: 0.2,
    leverage: 10,
    fee: 14,
    setup: SETUP_OPTIONS[0],
    timeframe: '1h',
    mistake: MISTAKE_OPTIONS[0],
    notes: '',
    rating: 4,
    checklist: [],
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checklistTemplate));
    } catch {
      // ignore
    }
  }, [checklistTemplate]);

  useEffect(() => {
    if (isOpen) {
      if (editingTrade) {
        setForm({
          ...editingTrade,
          checklist: editingTrade.checklist || [],
        });
      } else {
        setForm({
          id: `cr-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          time: new Date().toTimeString().slice(0, 5),
          symbol: prefillTrade?.symbol || 'BTCUSDT',
          market: prefillTrade?.market || 'Futures',
          direction: prefillTrade?.direction || 'LONG',
          entryPrice: prefillTrade?.entryPrice ?? 92000,
          exitPrice: prefillTrade?.exitPrice ?? 94500,
          stopLoss: prefillTrade?.stopLoss ?? 90800,
          takeProfit: prefillTrade?.takeProfit ?? 95000,
          volume: prefillTrade?.volume ?? 0.2,
          leverage: prefillTrade?.leverage ?? 10,
          fee: prefillTrade?.fee ?? 14,
          setup: prefillTrade?.setup || SETUP_OPTIONS[0],
          timeframe: prefillTrade?.timeframe || '1h',
          mistake: MISTAKE_OPTIONS[0],
          notes: prefillTrade?.notes || '',
          rating: 5,
          checklist: [],
        });
      }
      setNewCriterion('');
    }
  }, [isOpen, editingTrade, prefillTrade]);

  const preview = useMemo(() => {
    return calculateRawTradeValues(form, currentEquity > 0 ? currentEquity : 10000);
  }, [form, currentEquity]);

  const checkedIds = useMemo(() => new Set(form.checklist || []), [form.checklist]);
  const checkedCount = useMemo(
    () => checklistTemplate.filter((item) => checkedIds.has(item.id)).length,
    [checklistTemplate, checkedIds]
  );
  const checklistPercent =
    checklistTemplate.length > 0 ? Math.round((checkedCount / checklistTemplate.length) * 100) : 0;

  if (!isOpen) return null;

  const toggleChecklistItem = (id: string) => {
    const next = new Set(form.checklist || []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setForm({ ...form, checklist: Array.from(next) });
  };

  const toggleAllChecklist = () => {
    if (checkedCount === checklistTemplate.length) {
      setForm({ ...form, checklist: [] });
    } else {
      setForm({ ...form, checklist: checklistTemplate.map((item) => item.id) });
    }
  };

  const handleAddCriterion = () => {
    const label = newCriterion.trim().slice(0, 120);
    if (!label) return;
    const id = `custom-${Date.now()}`;
    const nextTemplate = [...checklistTemplate, { id, label, isDefault: false }];
    setChecklistTemplate(nextTemplate);
    if (onCustomChecklistChange) {
      onCustomChecklistChange(
        nextTemplate.filter((item) => !item.isDefault).map((item) => `${item.id}::${item.label}`)
      );
    }
    setForm((prev) => ({ ...prev, checklist: [...(prev.checklist || []), id] }));
    setNewCriterion('');
  };

  const handleRemoveCriterion = (id: string) => {
    const nextTemplate = checklistTemplate.filter((item) => item.id !== id);
    setChecklistTemplate(nextTemplate);
    if (onCustomChecklistChange) {
      onCustomChecklistChange(
        nextTemplate.filter((item) => !item.isDefault).map((item) => `${item.id}::${item.label}`)
      );
    }
    setForm((prev) => ({
      ...prev,
      checklist: (prev.checklist || []).filter((cid) => cid !== id),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(
      {
        ...form,
        symbol: form.symbol.trim().toUpperCase() || 'BTCUSDT',
        leverage: form.market === 'Spot' ? 1 : Math.max(1, form.leverage),
      },
      !!editingTrade,
      checklistTemplate.length
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {editingTrade ? t.modal.editTitle(editingTrade.symbol) : t.modal.newTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
          {/* Live Formula Preview Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
            <div>
              <div className="text-[11px] text-slate-500">{t.modal.previewNetPnl}</div>
              <div
                dir="ltr"
                className={`font-mono-num text-sm font-bold mt-0.5 ${
                  preview.netPnl >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatCurrency(preview.netPnl, true)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">{t.modal.previewMargin}</div>
              <div dir="ltr" className="font-mono-num text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {formatCurrency(preview.marginUsed)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">{t.modal.previewRR}</div>
              <div dir="ltr" className="font-mono-num text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {preview.plannedRR > 0 ? `1 : ${preview.plannedRR}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">{t.modal.previewRealR}</div>
              <div dir="ltr" className="font-mono-num text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {preview.riskDollar > 0 ? `${preview.realizedR}R ($${preview.riskDollar})` : '—'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.date}</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.time}</label>
              <input
                type="time"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.timeframe}</label>
              <select
                value={form.timeframe}
                onChange={(e) => setForm({ ...form, timeframe: e.target.value as TradeTimeframe })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="5m">5m</option>
                <option value="15m">15m</option>
                <option value="1h">1h</option>
                <option value="4h">4h</option>
                <option value="1D">1D</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.market}</label>
              <select
                value={form.market}
                onChange={(e) => {
                  const m = e.target.value as MarketType;
                  setForm({
                    ...form,
                    market: m,
                    leverage: m === 'Spot' ? 1 : form.leverage,
                    direction: m === 'Spot' ? 'LONG' : form.direction,
                  });
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="Futures">{t.modal.futuresOpt}</option>
                <option value="Spot">{t.modal.spotOpt}</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.pair}</label>
              <input
                type="text"
                dir="ltr"
                required
                value={form.symbol}
                onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })}
                placeholder="BTCUSDT / SOLUSDT"
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.side}</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, direction: 'LONG' as TradeDirection })}
                  className={`py-2 rounded-md font-semibold border transition-colors ${
                    form.direction === 'LONG'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {t.modal.longBtn}
                </button>
                <button
                  type="button"
                  disabled={form.market === 'Spot'}
                  onClick={() => setForm({ ...form, direction: 'SHORT' as TradeDirection })}
                  className={`py-2 rounded-md font-semibold border transition-colors disabled:opacity-40 ${
                    form.direction === 'SHORT'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {t.modal.shortBtn}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.entry}</label>
              <input
                type="number"
                step="any"
                dir="ltr"
                required
                value={form.entryPrice}
                onChange={(e) => setForm({ ...form, entryPrice: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.exit}</label>
              <input
                type="number"
                step="any"
                dir="ltr"
                required
                value={form.exitPrice}
                onChange={(e) => setForm({ ...form, exitPrice: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.qty}</label>
              <input
                type="number"
                step="any"
                dir="ltr"
                required
                value={form.volume}
                onChange={(e) => setForm({ ...form, volume: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.sl}</label>
              <input
                type="number"
                step="any"
                dir="ltr"
                value={form.stopLoss}
                onChange={(e) => setForm({ ...form, stopLoss: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.tp}</label>
              <input
                type="number"
                step="any"
                dir="ltr"
                value={form.takeProfit}
                onChange={(e) => setForm({ ...form, takeProfit: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.lev}</label>
                <input
                  type="number"
                  min={1}
                  max={125}
                  dir="ltr"
                  disabled={form.market === 'Spot'}
                  value={form.market === 'Spot' ? 1 : form.leverage}
                  onChange={(e) =>
                    setForm({ ...form, leverage: Math.max(1, parseInt(e.target.value, 10) || 1) })
                  }
                  className="w-full px-2.5 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.fee}</label>
                <input
                  type="number"
                  step="any"
                  dir="ltr"
                  value={form.fee}
                  onChange={(e) => setForm({ ...form, fee: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2.5 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.setup}</label>
              <select
                value={form.setup}
                onChange={(e) => setForm({ ...form, setup: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                {SETUP_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.mistake}</label>
              <select
                value={form.mistake}
                onChange={(e) => setForm({ ...form, mistake: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                {MISTAKE_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {formatMistakeLabel(m, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">{t.modal.rating}</label>
              <select
                value={form.rating}
                onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value={5}>{t.modal.ratings[0]}</option>
                <option value={4}>{t.modal.ratings[1]}</option>
                <option value={3}>{t.modal.ratings[2]}</option>
                <option value={2}>{t.modal.ratings[3]}</option>
                <option value={1}>{t.modal.ratings[4]}</option>
              </select>
            </div>
          </div>

          {/* Pre-trade Checklist Section */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 bg-slate-50/60 dark:bg-slate-950/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <CheckSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {t.modal.checklistTitle}
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span
                  className={`font-medium ${
                    checkedCount === checklistTemplate.length && checklistTemplate.length > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t.modal.checklistProgress(checkedCount, checklistTemplate.length, checklistPercent)}
                </span>
              </div>

              <button
                type="button"
                onClick={toggleAllChecklist}
                className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                {checkedCount === checklistTemplate.length ? t.modal.uncheckAll : t.modal.checkAll}
              </button>
            </div>

            <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  checklistPercent === 100
                    ? 'bg-emerald-600'
                    : checklistPercent >= 60
                    ? 'bg-sky-600'
                    : 'bg-amber-500'
                }`}
                style={{ width: `${checklistPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {checklistTemplate.map((item) => {
                const isChecked = checkedIds.has(item.id);
                const displayLabel = item.isDefault
                  ? CHECKLIST_LABELS[item.id]?.[lang] ?? item.label
                  : item.label;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded border transition-colors ${
                      isChecked
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900 text-slate-900 dark:text-slate-100'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleChecklistItem(item.id)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                      />
                      <span className="leading-snug">{displayLabel}</span>
                    </label>
                    {!item.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCriterion(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newCriterion}
                onChange={(e) => setNewCriterion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCriterion();
                  }
                }}
                placeholder={t.modal.addCriterionPlaceholder}
                className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={handleAddCriterion}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.modal.addCriterionBtn}</span>
              </button>
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-slate-600 dark:text-slate-400 mb-1">
              {t.modal.notesLabel}
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={t.modal.notesPlaceholder}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {checkedCount < checklistTemplate.length
                ? t.modal.checklistUncheckedNote(checklistTemplate.length - checkedCount)
                : t.modal.checklistAllDone}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.modal.cancel}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors"
              >
                {editingTrade ? t.modal.saveChanges : t.modal.submitNew}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
