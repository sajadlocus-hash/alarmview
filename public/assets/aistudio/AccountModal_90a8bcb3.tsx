import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { TradingAccount } from '../types/trading';
import { formatAccountName, Lang, TEXT } from '../i18n/translations';

interface AccountModalProps {
  isOpen: boolean;
  accounts: TradingAccount[];
  activeAccount: TradingAccount;
  onClose: () => void;
  onSaveAccount: (account: TradingAccount, isNew: boolean) => void;
  onDeleteAccount: (accountId: string) => void;
  lang: Lang;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  accounts,
  activeAccount,
  onClose,
  onSaveAccount,
  onDeleteAccount,
  lang,
}) => {
  const t = TEXT[lang];

  const [mode, setMode] = useState<'edit' | 'new'>('edit');
  const [name, setName] = useState('');
  const [marketFocus, setMarketFocus] = useState<'Futures' | 'Spot' | 'Mixed'>('Futures');
  const [initialCapital, setInitialCapital] = useState(10000);
  const [dailyLossLimitPercent, setDailyLossLimitPercent] = useState(5);
  const [maxDrawdownLimitPercent, setMaxDrawdownLimitPercent] = useState(15);
  const [defaultRiskPercent, setDefaultRiskPercent] = useState(1.5);

  useEffect(() => {
    if (isOpen) {
      if (mode === 'edit') {
        setName(formatAccountName(activeAccount.name, lang));
        setMarketFocus(activeAccount.marketFocus);
        setInitialCapital(activeAccount.initialCapital);
        setDailyLossLimitPercent(activeAccount.dailyLossLimitPercent);
        setMaxDrawdownLimitPercent(activeAccount.maxDrawdownLimitPercent);
        setDefaultRiskPercent(activeAccount.defaultRiskPercent);
      } else {
        setName('');
        setMarketFocus('Futures');
        setInitialCapital(5000);
        setDailyLossLimitPercent(5);
        setMaxDrawdownLimitPercent(15);
        setDefaultRiskPercent(1.5);
      }
    }
  }, [isOpen, mode, activeAccount, lang]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const acc: TradingAccount = {
      id: mode === 'edit' ? activeAccount.id : `acc-${Date.now()}`,
      name: name.trim() || 'Crypto Account',
      marketFocus,
      initialCapital: Math.max(100, initialCapital),
      dailyLossLimitPercent,
      maxDrawdownLimitPercent,
      defaultRiskPercent,
    };
    onSaveAccount(acc, mode === 'new');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.accountModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`flex-1 py-1.5 rounded font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.accountModal.editTab}
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`flex-1 py-1.5 rounded font-medium transition-colors ${
                mode === 'new'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.accountModal.newTab}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">
              {t.accountModal.nameLabel}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.accountModal.namePlaceholder}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">
                {t.accountModal.initCap}
              </label>
              <input
                type="number"
                required
                dir="ltr"
                min={100}
                value={initialCapital}
                onChange={(e) => setInitialCapital(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">
                {t.accountModal.defaultRisk}
              </label>
              <input
                type="number"
                step="0.1"
                dir="ltr"
                value={defaultRiskPercent}
                onChange={(e) => setDefaultRiskPercent(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">
                {t.accountModal.dailyLimit}
              </label>
              <input
                type="number"
                step="0.5"
                dir="ltr"
                value={dailyLossLimitPercent}
                onChange={(e) => setDailyLossLimitPercent(Number(e.target.value) || 5)}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">
                {t.accountModal.maxDdLimit}
              </label>
              <input
                type="number"
                step="0.5"
                dir="ltr"
                value={maxDrawdownLimitPercent}
                onChange={(e) => setMaxDrawdownLimitPercent(Number(e.target.value) || 10)}
                className="w-full px-3 py-2 font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
            {mode === 'edit' && accounts.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteAccount(activeAccount.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.accountModal.deleteBtn}</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.accountModal.closeBtn}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md"
              >
                {mode === 'edit' ? t.accountModal.saveBtn : t.accountModal.createBtn}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
