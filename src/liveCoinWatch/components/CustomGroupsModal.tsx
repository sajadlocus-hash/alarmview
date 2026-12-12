import { Check, FolderPlus, Pencil, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AppLanguage } from '../../../shared/types';
import { cleanCoinSymbol } from '../lib/formatters.ts';
import type { CoinItem, CustomCoinGroup } from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';

interface CustomGroupsModalProps {
  lang?: AppLanguage;
  open: boolean;
  onClose: () => void;
  groups: CustomCoinGroup[];
  selectedGroupId: string | null;
  coins: CoinItem[];
  onSelectGroup: (groupId: string | null) => void;
  onSaveGroup: (group: Partial<CustomCoinGroup> & { name: string }) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
}

const GROUP_COLORS = ['#6366f1', '#E6C884', '#34d399', '#60a5fa', '#a78bfa', '#f43f5e'];

export function CustomGroupsModal({
  lang = 'en',
  open,
  onClose,
  groups,
  selectedGroupId,
  coins,
  onSelectGroup,
  onSaveGroup,
  onDeleteGroup,
}: CustomGroupsModalProps) {
  const isFa = lang === 'fa';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [coinSearch, setCoinSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredCoins = useMemo(() => {
    const q = coinSearch.trim().toLowerCase();
    const list = q
      ? coins.filter(
          (c) =>
            c.code.toLowerCase().includes(q) ||
            cleanCoinSymbol(c.code).toLowerCase().includes(q) ||
            c.name.toLowerCase().includes(q),
        )
      : coins;
    return list.slice(0, 60);
  }, [coins, coinSearch]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setColor('#6366f1');
    setSelectedCodes([]);
    setCoinSearch('');
  };

  const startEdit = (group: CustomCoinGroup) => {
    setEditingId(group.id);
    setName(group.name);
    setColor(group.color);
    setSelectedCodes(group.coinCodes);
  };

  const toggleCode = (code: string) => {
    const upper = code.toUpperCase();
    setSelectedCodes((prev) => (prev.includes(upper) ? prev.filter((c) => c !== upper) : [...prev, upper]));
  };

  const handleSave = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSaveGroup({
        ...(editingId ? { id: editingId } : {}),
        name: name.trim(),
        color,
        coinCodes: selectedCodes,
      });
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-groups-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl border border-slate-200/90 dark:border-white/[0.08] bg-white/98 dark:bg-[#0D0D10]/98 p-5 sm:p-6 text-slate-900 dark:text-[#F4F4F5] max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="custom-groups-title" className="text-lg sm:text-xl font-bold text-slate-950 dark:text-[#F4F4F5]">
              {isFa ? 'دسته‌بندی‌ها و گروه‌های شخصی ارزها' : 'Personal Coin Categories & Groups'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-1">
              {isFa
                ? 'واچ‌لیست‌ها و دسته‌بندی‌های اختصاصی خودتان را فقط برای فضای کاری شخصی بسازید'
                : 'Create private custom watchlists and coin categories exclusive to your workspace'}
            </p>
          </div>
          <button
            type="button"
            aria-label={isFa ? 'بستن گروه‌های شخصی' : 'Close custom groups'}
            onClick={onClose}
            className="w-8 h-8 -me-1 -mt-1 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E1E24] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Existing Personal Groups */}
        {groups.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8E8E93]">
              {isFa ? `گروه‌های ذخیره‌شده شما (${groups.length})` : `Your Saved Groups (${groups.length})`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {groups.map((g) => {
                const isActive = selectedGroupId === g.id;
                return (
                  <div
                    key={g.id}
                    className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'border-indigo-500/60 bg-indigo-500/12'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGroup(isActive ? null : g.id);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 min-w-0 text-start flex-1"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: g.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-950 dark:text-[#F4F4F5] truncate">{g.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-[#8E8E93] font-mono-tabular">
                          {isFa ? `${g.coinCodes.length} ارز` : `${g.coinCodes.length} coins`}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={isFa ? `ویرایش ${g.name}` : `Edit ${g.name}`}
                        onClick={() => startEdit(g)}
                        className="p-1.5 rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.06]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={isFa ? `حذف ${g.name}` : `Delete ${g.name}`}
                        onClick={() => void onDeleteGroup(g.id)}
                        className="p-1.5 rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Group Editor Form */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5] flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
              <span>
                {editingId
                  ? isFa ? 'ویرایش گروه' : 'Edit Group'
                  : isFa ? 'ساخت گروه شخصی جدید' : 'Create New Personal Group'}
              </span>
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white"
              >
                {isFa ? 'انصراف از ویرایش' : 'Cancel Edit'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                {isFa ? 'نام گروه' : 'Group Name'}
              </span>
              <input
                type="text"
                placeholder={isFa ? 'مثلاً ارزهای هوش مصنوعی، منتخب من...' : 'e.g. AI Gems, High Conviction...'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                className="w-full rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] focus:outline-none focus:border-indigo-500/80"
              />
            </label>

            <div className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-zinc-300 block">
                {isFa ? 'رنگ شاخص' : 'Accent Color'}
              </span>
              <div className="flex items-center gap-2 h-[34px]">
                {GROUP_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={isFa ? `انتخاب رنگ ${hex}` : `Select color ${hex}`}
                    onClick={() => setColor(hex)}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                      color === hex ? 'scale-110 ring-2 ring-slate-900 dark:ring-white' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {color === hex && <Check className="w-3.5 h-3.5 text-slate-950 stroke-[3]" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Coin Multi-Select Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-zinc-300 font-medium">
                {isFa ? `انتخاب ارزها (${selectedCodes.length} انتخاب شده)` : `Select Coins (${selectedCodes.length} selected)`}
              </span>
              {selectedCodes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCodes([])}
                  className="text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white"
                >
                  {isFa ? 'پاک‌کردن انتخاب' : 'Clear selection'}
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder={isFa ? 'جستجوی ارز برای افزودن...' : 'Search LiveCoinWatch coins to add...'}
                value={coinSearch}
                onChange={(e) => setCoinSearch(e.target.value)}
                className="w-full rounded-full bg-white dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] ps-9 pe-3.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] focus:outline-none focus:border-indigo-500/80"
              />
            </div>

            <div className="max-h-48 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pe-1">
              {filteredCoins.map((c) => {
                const picked = selectedCodes.includes(c.code.toUpperCase());
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => toggleCode(c.code)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-full border text-start transition-colors ${
                      picked
                        ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                        : 'border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#222227]'
                    }`}
                  >
                    <CoinAvatar code={cleanCoinSymbol(c.code)} name={c.name} src={c.png32 ?? c.png64} color={c.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold font-mono-tabular truncate">{cleanCoinSymbol(c.code)}</div>
                      <div className="text-[10px] text-slate-500 dark:text-[#8E8E93] truncate">{c.name}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={!name.trim() || saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-semibold shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-colors"
            >
              {saving
                ? isFa ? 'در حال ذخیره...' : 'Saving...'
                : editingId
                  ? isFa ? 'به‌روزرسانی گروه' : 'Update Group'
                  : isFa ? 'ایجاد گروه' : 'Create Group'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
