import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Flame } from 'lucide-react';
import { AppLang } from '../utils/cryptoI18n';
import {
  computePositionPlan,
  parseLocaleNumber,
} from '../utils/positionCalculatorMath';
import { formatUsd } from '../utils/tradeCalculations';

interface PositionCalculatorSheetProps {
  defaultRiskPercent: number;
  initialBalance?: number;
  lang: AppLang;
}

function fmtNum(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function PositionCalculatorSheet({
  defaultRiskPercent,
  initialBalance,
  lang,
}: PositionCalculatorSheetProps) {
  const isFa = lang === 'fa';
  const capitalTouchedRef = useRef(false);

  const [capitalStr, setCapitalStr] = useState(() =>
    initialBalance && Number.isFinite(initialBalance) && initialBalance > 0
      ? String(initialBalance)
      : '1000'
  );
  const [riskStr, setRiskStr] = useState(
    String(defaultRiskPercent > 0 ? defaultRiskPercent : 1)
  );
  const [leverageStr, setLeverageStr] = useState('10');
  const [slPctStr, setSlPctStr] = useState('1');
  const [feePctStr, setFeePctStr] = useState('0');
  const [copiedKey, setCopiedKey] = useState<'margin' | 'size' | null>(null);

  useEffect(() => {
    if (
      !capitalTouchedRef.current &&
      initialBalance &&
      Number.isFinite(initialBalance) &&
      initialBalance > 0
    ) {
      setCapitalStr(String(initialBalance));
    }
  }, [initialBalance]);

  const parsedCapital = parseLocaleNumber(capitalStr) ?? 0;
  const effectiveRiskPct = parseLocaleNumber(riskStr) ?? 0;
  const parsedLeverage = parseLocaleNumber(leverageStr) ?? 0;
  const parsedSlPct = parseLocaleNumber(slPctStr) ?? 0;
  const parsedFeePct = parseLocaleNumber(feePctStr) ?? 0;

  const plan = useMemo(
    () =>
      computePositionPlan({
        capital: parsedCapital,
        riskPercent: effectiveRiskPct,
        leverage: parsedLeverage,
        slMode: 'percent',
        side: 'Long',
        stopLossPercentDirect: parsedSlPct,
        entryPrice: null,
        stopLossPrice: null,
        takeProfitPrice: null,
        roundTripFeePercent: parsedFeePct,
        maxDailyLosses: 1,
      }),
    [
      parsedCapital,
      effectiveRiskPct,
      parsedLeverage,
      parsedSlPct,
      parsedFeePct,
    ]
  );

  const handleCopy = async (key: 'margin' | 'size', rawValue: string) => {
    try {
      await navigator.clipboard.writeText(rawValue);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <main
      dir={isFa ? 'rtl' : 'ltr'}
      className="flex-1 overflow-y-auto bg-[#F8FAFC] dark:bg-[#000000] px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-2xl mx-auto space-y-3.5">
        {/* Compact Luxury Inputs Card */}
        <section className="bg-white dark:bg-[#131317] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Total Capital */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                  {isFa ? '۱. کل سرمایه ($)' : '1. Capital ($)'}
                </label>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  {isFa ? 'موجودی حساب' : 'Account'}
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={capitalStr}
                  onChange={(e) => {
                    capitalTouchedRef.current = true;
                    setCapitalStr(e.target.value);
                  }}
                  placeholder="1000"
                  className="w-full px-3.5 py-2 pr-11 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#0C0C10] border border-slate-200 dark:border-white/[0.09] text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500/80 transition-colors"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold tracking-wide text-slate-400 dark:text-zinc-500">
                  USD
                </span>
              </div>
            </div>

            {/* 2. Risk Per Trade (%) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                  {isFa ? '۲. ریسک هر معامله (%)' : '2. Risk Per Trade (%)'}
                </label>
                <span
                  dir="ltr"
                  className="text-[11px] font-mono-num font-semibold text-rose-600 dark:text-rose-400"
                >
                  = ${fmtNum(plan.riskAmountUsd, 2)}
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={riskStr}
                  onChange={(e) => setRiskStr(e.target.value)}
                  placeholder="1"
                  className={`w-full px-3.5 py-2 pr-9 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#0C0C10] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                    effectiveRiskPct >= 100
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-200 dark:border-white/[0.09] focus:border-amber-500/80'
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-zinc-500">
                  %
                </span>
              </div>
            </div>

            {/* 3. Custom Leverage */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                  {isFa ? '۳. لوریج (Leverage)' : '3. Leverage (x)'}
                </label>
                <span className="text-[11px] text-amber-600 dark:text-[#E6C884]">
                  {plan.maxSafeLeverage !== null && plan.effectiveSlPercent > 0
                    ? isFa
                      ? `سقف مجاز: ${plan.maxSafeLeverage}x`
                      : `Max safe: ${plan.maxSafeLeverage}x`
                    : isFa
                      ? 'دلخواه'
                      : 'Custom'}
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={leverageStr}
                  onChange={(e) => setLeverageStr(e.target.value)}
                  placeholder="10"
                  className={`w-full px-3.5 py-2 pr-9 text-sm font-mono-num font-bold rounded-xl bg-slate-50 dark:bg-[#0C0C10] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                    plan.validationError === 'sl_liquidation'
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-200 dark:border-white/[0.09] focus:border-amber-500/80'
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-600 dark:text-[#E6C884]">
                  x
                </span>
              </div>
            </div>

            {/* 4. Stop Loss (%) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                  {isFa ? '۴. استاپ‌لاس (%)' : '4. Stop Loss (%)'}
                </label>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  {parsedLeverage > 0
                    ? isFa
                      ? `سقف مجاز در ${parsedLeverage}x: ${plan.maxSafeSlPercent}%`
                      : `Max @ ${parsedLeverage}x: ${plan.maxSafeSlPercent}%`
                    : isFa
                      ? 'فاصله استاپ'
                      : 'SL %'}
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={slPctStr}
                  onChange={(e) => setSlPctStr(e.target.value)}
                  placeholder="1"
                  className={`w-full px-3.5 py-2 pr-9 text-sm font-mono-num font-semibold rounded-xl bg-slate-50 dark:bg-[#0C0C10] border text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                    plan.validationError === 'sl_liquidation'
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-200 dark:border-white/[0.09] focus:border-amber-500/80'
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-zinc-500">
                  %
                </span>
              </div>
            </div>
          </div>

          {/* Compact Round-Trip Fee Row + High Risk Note */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
              {isFa ? 'کارمزد رفت‌وبرگشت (%) — اختیاری:' : 'Round-trip fee (%) — optional:'}
            </label>
            <div className="relative w-32">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={feePctStr}
                onChange={(e) => setFeePctStr(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-1.5 pr-7 text-xs font-mono-num font-semibold rounded-lg bg-slate-50 dark:bg-[#0C0C10] border border-slate-200 dark:border-white/[0.09] text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500/80 transition-colors"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 dark:text-zinc-500">
                %
              </span>
            </div>
          </div>

          {plan.highRiskWarning && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              {isFa
                ? 'هشدار: ریسک بالای ۵٪ در یک معامله پرخطر است.'
                : 'Caution: Risking over 5% on a single trade is high risk.'}
            </p>
          )}
        </section>

        {/* Validation Error Banner */}
        {!plan.valid && (
          <div className="bg-rose-50 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800/70 rounded-2xl p-3.5 space-y-2.5 text-rose-900 dark:text-rose-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <div className="text-xs space-y-0.5">
                <p className="font-bold">
                  {plan.validationError === 'sl_liquidation'
                    ? isFa
                      ? `با لوریج ${parsedLeverage}x نمی‌توانید استاپ ${fmtNum(plan.effectiveSlPercent, 2)}% بگذارید!`
                      : `You cannot set a ${fmtNum(plan.effectiveSlPercent, 2)}% Stop Loss with ${parsedLeverage}x leverage!`
                    : plan.validationError === 'risk_over_100'
                      ? isFa
                        ? 'درصد ریسک نمی‌تواند ۱۰۰٪ یا بیشتر از کل سرمایه باشد!'
                        : 'Risk percentage cannot be 100% or higher of your total capital!'
                      : plan.validationError === 'sl_missing'
                        ? isFa
                          ? 'لطفاً درصد استاپ‌لاس معتبر (بزرگ‌تر از صفر) وارد کنید.'
                          : 'Please enter a valid Stop Loss percentage greater than zero.'
                        : isFa
                          ? 'کل سرمایه، درصد ریسک و لوریج باید بزرگ‌تر از صفر باشند.'
                          : 'Capital, Risk %, and Leverage must all be greater than zero.'}
                </p>
                {plan.validationError === 'sl_liquidation' && (
                  <p className="opacity-90 leading-relaxed">
                    {isFa
                      ? `در لوریج ${parsedLeverage}x حد لیکوئید شدن حدود ${fmtNum(plan.estLiquidationDistancePct, 2)}% است و معامله قبل از استاپ لیکوئید می‌شود.`
                      : `At ${parsedLeverage}x leverage, isolated liquidation triggers around ${fmtNum(plan.estLiquidationDistancePct, 2)}%, wiping out your margin before Stop Loss.`}
                  </p>
                )}
              </div>
            </div>

            {plan.validationError === 'sl_liquidation' && (
              <div className="flex flex-wrap gap-2">
                {plan.maxSafeLeverage !== null && plan.maxSafeLeverage >= 1 && (
                  <button
                    type="button"
                    onClick={() => setLeverageStr(String(plan.maxSafeLeverage))}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                  >
                    {isFa
                      ? `لوریج مجاز: ${plan.maxSafeLeverage}x`
                      : `Use ${plan.maxSafeLeverage}x Leverage`}
                  </button>
                )}
                {plan.maxSafeSlPercent > 0 && (
                  <button
                    type="button"
                    onClick={() => setSlPctStr(String(plan.maxSafeSlPercent))}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/85 dark:bg-[#222229] hover:bg-white dark:hover:bg-[#2C2C35] text-rose-700 dark:text-rose-200 border border-rose-300 dark:border-rose-700/60 transition-colors cursor-pointer"
                  >
                    {isFa
                      ? `تنظیم استاپ روی ${plan.maxSafeSlPercent}%`
                      : `Set SL to ${plan.maxSafeSlPercent}%`}
                  </button>
                )}
              </div>
            )}

            {plan.validationError === 'risk_over_100' && (
              <button
                type="button"
                onClick={() => setRiskStr('1')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
              >
                {isFa ? 'تنظیم ریسک روی ۱٪' : 'Reset Risk to 1%'}
              </button>
            )}
          </div>
        )}

        {/* Margin Exceeds Capital Guard */}
        {plan.valid && plan.marginExceedsCapital && (
          <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700/60 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold">
                  {isFa
                    ? `مارجین لازم (${formatUsd(plan.marginUsd)}) از کل سرمایه (${formatUsd(plan.capital)}) بیشتر است!`
                    : `Required margin (${formatUsd(plan.marginUsd)}) exceeds capital (${formatUsd(plan.capital)})!`}
                </p>
                <p className="opacity-85 text-[11px]">
                  {isFa
                    ? `حداقل لوریج لازم: ${plan.minRequiredLeverage}x`
                    : `Minimum leverage needed: ${plan.minRequiredLeverage}x`}
                </p>
              </div>
            </div>
            {plan.minRequiredLeverage !== null && (
              <button
                type="button"
                onClick={() => setLeverageStr(String(plan.minRequiredLeverage))}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer shrink-0"
              >
                {isFa ? `تنظیم روی ${plan.minRequiredLeverage}x` : `Set ${plan.minRequiredLeverage}x`}
              </button>
            )}
          </div>
        )}

        {/* Compact Unified 3-Metric Result Strip */}
        <section className="bg-white dark:bg-[#131317] border border-slate-200/85 dark:border-white/[0.09] rounded-2xl shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-3">
            {/* 1. Entry Margin (x) */}
            <div
              className={`flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3 sm:py-3.5 border-b sm:border-b-0 sm:border-e border-slate-100 dark:border-white/[0.06] ${
                plan.valid && plan.marginExceedsCapital
                  ? 'bg-amber-50/70 dark:bg-amber-950/20'
                  : 'bg-amber-500/[0.03] dark:bg-[#E6C884]/[0.035]'
              }`}
            >
              <div className="space-y-0.5 sm:space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-amber-700 dark:text-[#EBD090]">
                    {isFa ? 'مارجین ورودی (x)' : 'Entry Margin (x)'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                  {plan.valid
                    ? isFa
                      ? (
                        <>
                          <span dir="ltr" className="inline-block">{fmtNum(plan.capitalUsagePct, 1)}%</span>{' '}
                          سرمایه · آزاد{' '}
                          <span dir="ltr" className="inline-block">{formatUsd(Math.max(0, plan.remainingFreeCapitalUsd))}</span>
                        </>
                      )
                      : `${fmtNum(plan.capitalUsagePct, 1)}% cap · Free ${formatUsd(Math.max(0, plan.remainingFreeCapitalUsd))}`
                    : isFa
                      ? 'مبلغ ورود معامله'
                      : 'Trade collateral'}
                </p>
              </div>
              <div className="flex items-center sm:justify-between gap-2 sm:mt-1">
                <span
                  dir="ltr"
                  className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-white tracking-tight"
                >
                  {plan.valid ? formatUsd(plan.marginUsd) : '—'}
                </span>
                {plan.valid && (
                  <button
                    type="button"
                    onClick={() => handleCopy('margin', plan.marginUsd.toFixed(2))}
                    aria-label={isFa ? 'کپی مارجین' : 'Copy margin'}
                    className="p-1 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedKey === 'margin' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 2. Max Loss at Stop */}
            <div className="flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3 sm:py-3.5 border-b sm:border-b-0 sm:border-e border-slate-100 dark:border-white/[0.06]">
              <div className="space-y-0.5 sm:space-y-1">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-500/85 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    {isFa ? 'حداکثر ضرر در استاپ' : 'Max Loss at SL'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                  {plan.valid
                    ? isFa
                      ? (
                        <>
                          ROE مارجین:{' '}
                          <span dir="ltr" className="inline-block">{fmtNum(plan.roeLossOnMarginPct, 1)}%</span>
                          {plan.estimatedFeeUsd > 0 && (
                            <>
                              {' '}· کارمزد{' '}
                              <span dir="ltr" className="inline-block">${fmtNum(plan.estimatedFeeUsd, 2)}</span>
                            </>
                          )}
                        </>
                      )
                      : `Margin ROE: ${fmtNum(plan.roeLossOnMarginPct, 1)}%${plan.estimatedFeeUsd > 0 ? ` · Fee $${fmtNum(plan.estimatedFeeUsd, 2)}` : ''}`
                    : isFa
                      ? 'سقف ریسک مجاز'
                      : 'Strict risk cap'}
                </p>
              </div>
              <div className="sm:mt-1">
                <span
                  dir="ltr"
                  className="text-lg sm:text-xl font-extrabold font-mono-num text-rose-600 dark:text-rose-400 tracking-tight"
                >
                  {plan.valid ? `-${formatUsd(plan.riskAmountUsd)}` : '—'}
                </span>
              </div>
            </div>

            {/* 3. Total Position Size */}
            <div className="flex sm:flex-col items-center sm:items-stretch justify-between gap-2 px-4 py-3 sm:py-3.5">
              <div className="space-y-0.5 sm:space-y-1">
                <span className="text-[11px] font-bold text-slate-700 dark:text-zinc-200 block">
                  {isFa ? 'حجم کل پوزیشن (با لوریج)' : 'Total Position Size'}
                </span>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                  {plan.valid
                    ? isFa
                      ? `مارجین × ${plan.leverage}x لوریج`
                      : `Margin × ${plan.leverage}x lev`
                    : isFa
                      ? 'حجم واقعی در بازار'
                      : 'Market exposure'}
                </p>
              </div>
              <div className="flex items-center sm:justify-between gap-2 sm:mt-1">
                <span
                  dir="ltr"
                  className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-white tracking-tight"
                >
                  {plan.valid ? formatUsd(plan.notionalSizeUsd) : '—'}
                </span>
                {plan.valid && (
                  <button
                    type="button"
                    onClick={() => handleCopy('size', plan.notionalSizeUsd.toFixed(2))}
                    aria-label={isFa ? 'کپی حجم کل' : 'Copy total size'}
                    className="p-1 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedKey === 'size' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Near-liquidation subtle notice */}
        {plan.valid && plan.liquidationWarningClose && (
          <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-300/75 dark:border-amber-700/50 rounded-xl px-3.5 py-2 flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {isFa
                ? `نزدیک به حد لیکوئیدی: ${fmtNum(Math.abs(plan.roeLossOnMarginPct), 1)}% مارجین درگیر است (لیکوئیدی حدود ${fmtNum(plan.estLiquidationDistancePct, 2)}%).`
                : `Close to liquidation: ${fmtNum(Math.abs(plan.roeLossOnMarginPct), 1)}% of margin at risk (liquidation ~${fmtNum(plan.estLiquidationDistancePct, 2)}%).`}
            </span>
          </div>
        )}
      </div>
    </main>
  );
}
