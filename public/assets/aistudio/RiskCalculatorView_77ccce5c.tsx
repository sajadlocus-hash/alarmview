import React, { useMemo, useState } from 'react';
import { Calculator, RotateCcw } from 'lucide-react';
import { formatCurrency, round2 } from '../utils/calculations';
import { Lang, TEXT } from '../i18n/translations';

interface RiskCalculatorViewProps {
  lang: Lang;
}

function normalizeDecimalInput(raw: string): string {
  // Convert Persian/Arabic numerals to ASCII and strip invalid characters
  const ascii = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/,/g, '.')
    .replace(/[^\d.]/g, '');

  const firstDot = ascii.indexOf('.');
  if (firstDot === -1) return ascii;
  return ascii.slice(0, firstDot + 1) + ascii.slice(firstDot + 1).replace(/\./g, '');
}

export const RiskCalculatorView: React.FC<RiskCalculatorViewProps> = ({ lang }) => {
  const t = TEXT[lang].risk;

  const [totalCapitalStr, setTotalCapitalStr] = useState<string>('1000');
  const [riskPercentStr, setRiskPercentStr] = useState<string>('1');
  const [leverageStr, setLeverageStr] = useState<string>('10');
  const [stopLossPercentStr, setStopLossPercentStr] = useState<string>('1');

  const [showSlHelper, setShowSlHelper] = useState<boolean>(false);
  const [entryHelper, setEntryHelper] = useState<string>('');
  const [slPriceHelper, setSlPriceHelper] = useState<string>('');

  const totalCapital = totalCapitalStr.trim() === '' ? NaN : Number(totalCapitalStr);
  const riskPercent = riskPercentStr.trim() === '' ? NaN : Number(riskPercentStr);
  const leverage = leverageStr.trim() === '' ? NaN : Number(leverageStr);
  const stopLossPercent = stopLossPercentStr.trim() === '' ? NaN : Number(stopLossPercentStr);

  const calc = useMemo(() => {
    const valid =
      Number.isFinite(totalCapital) &&
      Number.isFinite(riskPercent) &&
      Number.isFinite(leverage) &&
      Number.isFinite(stopLossPercent) &&
      totalCapital > 0 &&
      riskPercent > 0 &&
      leverage > 0 &&
      stopLossPercent > 0;

    if (!valid) {
      return {
        valid: false,
        riskDollar: 0,
        rightFactor: 0,
        marginX: 0,
        notionalValue: 0,
        capitalSharePct: 0,
        marginExceeds: false,
      };
    }

    const riskDollar = round2(totalCapital * (riskPercent / 100));
    const rightFactor = leverage * (stopLossPercent / 100);
    const marginX = round2(riskDollar / rightFactor);
    const notionalValue = round2(marginX * leverage);
    const capitalSharePct = round2((marginX / totalCapital) * 100);

    return {
      valid: true,
      riskDollar,
      rightFactor: Number(rightFactor.toFixed(6)),
      marginX,
      notionalValue,
      capitalSharePct,
      marginExceeds: marginX > totalCapital,
    };
  }, [totalCapital, riskPercent, leverage, stopLossPercent]);

  const handleApplySlFromPrices = () => {
    const entryVal = Number(normalizeDecimalInput(entryHelper));
    const slVal = Number(normalizeDecimalInput(slPriceHelper));
    if (Number.isFinite(entryVal) && Number.isFinite(slVal) && entryVal > 0 && slVal > 0 && entryVal !== slVal) {
      const pct = Number(((Math.abs(entryVal - slVal) / entryVal) * 100).toFixed(2));
      if (pct > 0) {
        setStopLossPercentStr(String(pct));
      }
    }
  };

  const handleResetExample = () => {
    setTotalCapitalStr('1000');
    setRiskPercentStr('1');
    setLeverageStr('10');
    setStopLossPercentStr('1');
  };

  const allEmpty =
    totalCapitalStr === '' ||
    riskPercentStr === '' ||
    leverageStr === '' ||
    stopLossPercentStr === '';

  return (
    <div className="space-y-5">
      {/* Header + Main Formula Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.title}</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.subtitle}</p>
          </div>

          <button
            type="button"
            onClick={handleResetExample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.resetExampleBtn}</span>
          </button>
        </div>

        <div className="p-3.5 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 rounded-md">
          <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">
            {t.formulaLabel}
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            {t.formulaText}
          </div>
        </div>
      </div>

      {/* Interactive Inputs & Live Step-by-Step Solution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: 4 Inputs (String-backed so clearing never snaps back to 0 or 1) */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-800 dark:text-slate-200 mb-1">
                {t.totalCapitalLabel}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={totalCapitalStr}
                onChange={(e) => setTotalCapitalStr(normalizeDecimalInput(e.target.value))}
                placeholder="1000"
                className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{t.totalCapitalHint}</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-slate-200 mb-1">
                {t.riskPctLabel}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={riskPercentStr}
                onChange={(e) => setRiskPercentStr(normalizeDecimalInput(e.target.value))}
                placeholder="1"
                className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{t.riskPctHint}</p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-slate-800 dark:text-slate-200">
                  {t.leverageLabel}
                </label>
                <div className="flex items-center gap-1" dir="ltr">
                  {[5, 10, 20, 50].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setLeverageStr(String(lv))}
                      className={`px-1.5 py-0.5 text-[10px] font-mono-num rounded border ${
                        leverage === lv
                          ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {lv}x
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={leverageStr}
                onChange={(e) => setLeverageStr(normalizeDecimalInput(e.target.value))}
                placeholder="10"
                className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{t.leverageHint}</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-slate-200 mb-1">
                {t.slPctLabel}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={stopLossPercentStr}
                onChange={(e) => setStopLossPercentStr(normalizeDecimalInput(e.target.value))}
                placeholder="1"
                className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{t.slPctHint}</p>
            </div>
          </div>

          {/* Optional Entry/SL helper */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowSlHelper((v) => !v)}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
            >
              {t.slHelperToggle}
            </button>

            {showSlHelper && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">{t.entryHelper}</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={entryHelper}
                    onChange={(e) => setEntryHelper(normalizeDecimalInput(e.target.value))}
                    placeholder="95000"
                    className="w-full px-2.5 py-1.5 font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">{t.slPriceHelper}</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={slPriceHelper}
                    onChange={(e) => setSlPriceHelper(normalizeDecimalInput(e.target.value))}
                    placeholder="94050"
                    className="w-full px-2.5 py-1.5 font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplySlFromPrices}
                  className="px-3 py-1.5 font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded transition-colors"
                >
                  {t.applySlBtn}
                </button>
              </div>
            )}
          </div>

          {!calc.valid && !allEmpty && (
            <div className="p-3 text-xs bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 rounded-md">
              {t.invalidInputWarn}
            </div>
          )}

          {calc.valid && calc.marginExceeds && (
            <div className="p-3 text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 rounded-md">
              {t.marginExceedsWarn}
            </div>
          )}
        </section>

        {/* Right: Results + Live Step-by-Step Solution */}
        <section className="lg:col-span-6 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t.resultMarginTitle}
              </div>
              <div dir="ltr" className="font-mono-num text-3xl font-bold text-emerald-900 dark:text-emerald-200 mt-1">
                {calc.valid ? formatCurrency(calc.marginX) : '—'}
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                {t.resultMarginSub}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.riskDollarTitle}</div>
                <div dir="ltr" className="font-mono-num text-base font-bold text-rose-600 dark:text-rose-400 mt-1">
                  {calc.valid ? formatCurrency(calc.riskDollar) : '—'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.notionalTitle}</div>
                <div dir="ltr" className="font-mono-num text-base font-bold text-slate-900 dark:text-white mt-1">
                  {calc.valid ? formatCurrency(calc.notionalValue) : '—'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.capitalShareTitle}</div>
                <div dir="ltr" className="font-mono-num text-base font-bold text-sky-700 dark:text-sky-400 mt-1">
                  {calc.valid ? `${calc.capitalSharePct}%` : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Step-by-Step Notebook Equation Solver */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.solutionTitle}</h3>
            {calc.valid ? (
              <div
                dir="ltr"
                className="font-mono-num text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-2 text-slate-800 dark:text-slate-200"
              >
                <div>
                  {totalCapital} × ({riskPercent} / 100) = x × {leverage} × ({stopLossPercent} / 100)
                </div>
                <div>
                  {calc.riskDollar} = x × {calc.rightFactor}
                </div>
                <div className="pt-1 border-t border-slate-200 dark:border-slate-800 font-bold text-emerald-700 dark:text-emerald-400">
                  x = {calc.riskDollar} ÷ {calc.rightFactor} = {calc.marginX} ($)
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400">{t.invalidInputWarn}</div>
            )}
          </div>
        </section>
      </div>

      {/* Notebook Definitions Reference */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.definitionsTitle}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {t.defs.map((item) => (
            <div
              key={item.term}
              className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md space-y-1"
            >
              <div className="font-bold text-rose-600 dark:text-rose-400">{item.term}</div>
              <div className="text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
