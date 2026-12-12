import { Check, FolderPlus, Pencil, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CoinItem, CustomCoinGroup } from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';

interface CustomGroupsModalProps {
  open: boolean;
  onClose: () => void;
  groups: CustomCoinGroup[];
  selectedGroupId: string | null;
  coins: CoinItem[];
  onSelectGroup: (groupId: string | null) => void;
  onSaveGroup: (group: Partial<CustomCoinGroup> & { name: string }) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
}

const GROUP_COLORS = ['#3fd2b6', '#60a5fa', '#a78bfa', '#f59e0b', '#f43f5e', '#34d399'];

export function CustomGroupsModal({
  open,
  onClose,
  groups,
  selectedGroupId,
  coins,
  onSelectGroup,
  onSaveGroup,
  onDeleteGroup,
}: CustomGroupsModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3fd2b6');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [coinSearch, setCoinSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredCoins = useMemo(() => {
    const q = coinSearch.trim().toLowerCase();
    const list = q
      ? coins.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      : coins;
    return list.slice(0, 60);
  }, [coins, coinSearch]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setColor('#3fd2b6');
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-groups-title"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-2xl rounded-2xl p-6 text-slate-100 max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="custom-groups-title" className="text-xl font-semibold text-white">
              Personal Coin Categories &amp; Groups
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Create private custom watchlists and coin categories exclusive to your workspace
            </p>
          </div>
          <button
            type="button"
            aria-label="Close custom groups"
            onClick={onClose}
            className="p-2 -mr-2 -mt-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Existing Personal Groups */}
        {groups.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Your Saved Groups ({groups.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {groups.map((g) => {
                const isActive = selectedGroupId === g.id;
                return (
                  <div
                    key={g.id}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'border-[#3fd2b6]/60 bg-[#3fd2b6]/10'
                        : 'border-white/[0.08] bg-white/[0.02]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGroup(isActive ? null : g.id);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: g.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{g.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular">
                          {g.coinCodes.length} coins
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${g.name}`}
                        onClick={() => startEdit(g)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${g.name}`}
                        onClick={() => void onDeleteGroup(g.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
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
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#3fd2b6]" />
              <span>{editingId ? 'Edit Group' : 'Create New Personal Group'}</span>
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-400 hover:text-white"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Group Name</span>
              <input
                type="text"
                placeholder="e.g. AI Gems, High Conviction..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                className="w-full glass-control rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
              />
            </label>

            <div className="space-y-1">
              <span className="text-xs text-slate-300 block">Accent Color</span>
              <div className="flex items-center gap-2 h-[38px]">
                {GROUP_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setColor(hex)}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                      color === hex ? 'scale-110 ring-2 ring-white' : 'opacity-80 hover:opacity-100'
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
              <span className="text-slate-300">Select Coins ({selectedCodes.length} selected)</span>
              {selectedCodes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCodes([])}
                  className="text-slate-400 hover:text-white"
                >
                  Clear selection
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="Search LiveCoinWatch coins to add..."
                value={coinSearch}
                onChange={(e) => setCoinSearch(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f12] border border-white/[0.08] pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#3fd2b6]"
              />
            </div>

            <div className="max-h-48 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
              {filteredCoins.map((c) => {
                const picked = selectedCodes.includes(c.code.toUpperCase());
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => toggleCode(c.code)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                      picked
                        ? 'border-[#3fd2b6]/60 bg-[#3fd2b6]/15 text-white'
                        : 'border-white/[0.06] bg-white/[0.02] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <CoinAvatar code={c.code} name={c.name} src={c.png32 ?? c.png64} color={c.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold font-mono-tabular truncate">{c.code}</div>
                      <div className="text-[10px] text-slate-400 truncate">{c.name}</div>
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
              className="px-4 py-2 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
            >
              {saving ? 'Saving...' : editingId ? 'Update Group' : 'Create Group'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
