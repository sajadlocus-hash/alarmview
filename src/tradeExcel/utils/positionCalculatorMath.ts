export function parseLocaleNumber(raw: string): number | null {
  const cleaned = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[٫,٬]/g, (ch) => (ch === '٫' ? '.' : ''))
    .replace(/[$,x%\s]/gi, '')
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export interface PositionPlanInput {
  capital: number;
  riskPercent: number;
  leverage: number;
  slMode: 'percent' | 'price';
  side: 'Long' | 'Short';
  stopLossPercentDirect: number;
  entryPrice: number | null;
  stopLossPrice: number | null;
  takeProfitPrice: number | null;
  roundTripFeePercent: number;
  maxDailyLosses: number;
}

export type PositionValidationError =
  | 'invalid_inputs'
  | 'risk_over_100'
  | 'sl_missing'
  | 'sl_liquidation'
  | null;

export interface PositionPlanResult {
  valid: boolean;
  validationError: PositionValidationError;
  capital: number;
  leverage: number;
  effectiveSlPercent: number;
  riskAmountUsd: number;
  notionalSizeUsd: number;
  marginUsd: number;
  estimatedFeeUsd: number;
  capitalUsagePct: number;
  remainingFreeCapitalUsd: number;
  roeLossOnMarginPct: number;
  estLiquidationDistancePct: number;
  maxSafeLeverage: number | null;
  maxSafeSlPercent: number;
  minRequiredLeverage: number | null;
  marginExceedsCapital: boolean;
  highRiskWarning: boolean;
  liquidationWarningClose: boolean;
}

export function computePositionPlan(
  input: PositionPlanInput
): PositionPlanResult {
  const capital = Number.isFinite(input.capital) ? input.capital : 0;
  const riskPercent = Number.isFinite(input.riskPercent) ? input.riskPercent : 0;
  const leverage = Number.isFinite(input.leverage) ? input.leverage : 0;
  const feePct =
    Number.isFinite(input.roundTripFeePercent) && input.roundTripFeePercent > 0
      ? input.roundTripFeePercent
      : 0;

  let effectiveSlPercent = 0;
  if (input.slMode === 'percent') {
    effectiveSlPercent =
      Number.isFinite(input.stopLossPercentDirect) &&
      input.stopLossPercentDirect > 0
        ? input.stopLossPercentDirect
        : 0;
  } else if (
    input.entryPrice !== null &&
    input.stopLossPrice !== null &&
    input.entryPrice > 0
  ) {
    effectiveSlPercent =
      (Math.abs(input.entryPrice - input.stopLossPrice) / input.entryPrice) *
      100;
  }

  const riskAmountUsd =
    capital > 0 && riskPercent > 0 ? capital * (riskPercent / 100) : 0;
  const estLiquidationDistancePct = leverage > 0 ? (100 / leverage) * 0.95 : 0;
  const maxSafeLeverage =
    effectiveSlPercent > 0 ? Math.max(1, Math.floor(95 / effectiveSlPercent)) : null;
  const maxSafeSlPercent =
    leverage > 0 ? Number(((95 / leverage)).toFixed(2)) : 0;
  const highRiskWarning = riskPercent > 5 && riskPercent < 100;

  const baseInvalid = (
    validationError: PositionValidationError
  ): PositionPlanResult => ({
    valid: false,
    validationError,
    capital,
    leverage,
    effectiveSlPercent,
    riskAmountUsd,
    notionalSizeUsd: 0,
    marginUsd: 0,
    estimatedFeeUsd: 0,
    capitalUsagePct: 0,
    remainingFreeCapitalUsd: capital,
    roeLossOnMarginPct: 0,
    estLiquidationDistancePct,
    maxSafeLeverage,
    maxSafeSlPercent,
    minRequiredLeverage: null,
    marginExceedsCapital: false,
    highRiskWarning,
    liquidationWarningClose: false,
  });

  if (capital <= 0 || riskPercent <= 0 || leverage <= 0) {
    return baseInvalid('invalid_inputs');
  }

  if (riskPercent >= 100) {
    return baseInvalid('risk_over_100');
  }

  if (effectiveSlPercent <= 0) {
    return baseInvalid('sl_missing');
  }

  if (effectiveSlPercent >= estLiquidationDistancePct) {
    return baseInvalid('sl_liquidation');
  }

  const effectiveDenom = effectiveSlPercent / 100 + feePct / 100;
  const notionalSizeUsd = riskAmountUsd / effectiveDenom;
  const marginUsd = notionalSizeUsd / leverage;
  const estimatedFeeUsd = notionalSizeUsd * (feePct / 100);
  const capitalUsagePct = capital > 0 ? (marginUsd / capital) * 100 : 0;
  const remainingFreeCapitalUsd = capital - marginUsd;
  const roeLossOnMarginPct =
    marginUsd > 0 ? -(riskAmountUsd / marginUsd) * 100 : 0;
  const marginExceedsCapital = marginUsd > capital + 0.0001;
  const minRequiredLeverage =
    capital > 0 ? Math.max(1, Math.ceil(notionalSizeUsd / capital)) : null;
  const liquidationWarningClose =
    Math.abs(roeLossOnMarginPct) >= 75 ||
    effectiveSlPercent >= estLiquidationDistancePct * 0.78;

  return {
    valid: true,
    validationError: null,
    capital,
    leverage,
    effectiveSlPercent,
    riskAmountUsd,
    notionalSizeUsd,
    marginUsd,
    estimatedFeeUsd,
    capitalUsagePct,
    remainingFreeCapitalUsd,
    roeLossOnMarginPct,
    estLiquidationDistancePct,
    maxSafeLeverage,
    maxSafeSlPercent,
    minRequiredLeverage,
    marginExceedsCapital,
    highRiskWarning,
    liquidationWarningClose,
  };
}
