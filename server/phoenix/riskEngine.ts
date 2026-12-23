import type { ExchangeSymbolRules, RiskConfig, RiskSizingResult } from '../../shared/types.ts';

function decimalsFromStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 6;
  const s = step.toString();
  if (s.includes('e-')) {
    const exp = Number(s.split('e-')[1]);
    return Number.isFinite(exp) ? Math.min(exp, 8) : 6;
  }
  const parts = s.split('.');
  return parts.length > 1 ? Math.min(parts[1].length, 8) : 0;
}

function roundToStep(value: number, step: number, mode: 'floor' | 'round' = 'floor'): number {
  if (!Number.isFinite(step) || step <= 0) return value;
  const factor = 1 / step;
  const scaled = mode === 'floor' ? Math.floor(value * factor + 1e-9) : Math.round(value * factor);
  const dec = decimalsFromStep(step);
  return Number((scaled / factor).toFixed(dec));
}

/**
 * Independent Risk Engine shared by Backtesting, Paper Trading, and Signal Sizing Preview.
 * STRICT RULE: SPOT LONG ONLY — Leverage is hardcoded to 1, no shorting or margin allowed.
 */
export function evaluateSpotLongRisk(params: {
  entryPrice: number;
  config: RiskConfig;
  availableCashUsdt: number;
  currentOpenRiskUsdt: number;
  currentSymbolExposureUsdt: number;
  exchangeRules: ExchangeSymbolRules | null;
}): RiskSizingResult {
  const {
    entryPrice,
    config,
    availableCashUsdt,
    currentOpenRiskUsdt,
    currentSymbolExposureUsdt,
    exchangeRules,
  } = params;

  const reasons: string[] = [];

  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    return {
      allowed: false,
      reasons: ['INVALID_ENTRY_PRICE'],
      entryPrice: 0,
      stopLossPrice: 0,
      takeProfitPrice: 0,
      quantity: 0,
      notionalUsdt: 0,
      riskAmountUsdt: 0,
      estimatedFeesUsdt: 0,
      estimatedSlippageUsdt: 0,
      exposurePct: 0,
      riskRewardRatio: 0,
      exchangeRules,
    };
  }

  const tickSize = exchangeRules?.tickSize ?? (entryPrice >= 100 ? 0.01 : entryPrice >= 1 ? 0.001 : 0.00001);
  const stepSize = exchangeRules?.stepSize ?? (entryPrice >= 1000 ? 0.00001 : 0.01);
  const minQty = exchangeRules?.minQty ?? 0.0001;
  const minNotional = exchangeRules?.minNotional ?? 5;

  const effectiveEntry = entryPrice * (1 + config.slippagePct / 100);
  const stopLossRaw = effectiveEntry * (1 - config.stopLossPct / 100);
  const takeProfitRaw = effectiveEntry * (1 + config.takeProfitPct / 100);

  const stopLossPrice = roundToStep(stopLossRaw, tickSize, 'round');
  const takeProfitPrice = roundToStep(takeProfitRaw, tickSize, 'round');
  const stopDistance = Math.max(effectiveEntry - stopLossPrice, effectiveEntry * 0.001);

  const capitalBase = Math.max(config.virtualCapitalUsdt, 0);
  const maxRiskBudgetUsdt = (capitalBase * config.riskPerTradePct) / 100;
  const maxTotalOpenRiskUsdt = (capitalBase * config.maxTotalOpenRiskPct) / 100;
  const remainingRiskBudgetUsdt = Math.max(maxTotalOpenRiskUsdt - currentOpenRiskUsdt, 0);

  const maxSymbolNotionalUsdt = (capitalBase * config.maxSingleSymbolExposurePct) / 100;
  const remainingSymbolNotionalUsdt = Math.max(maxSymbolNotionalUsdt - currentSymbolExposureUsdt, 0);

  // Position size from risk budget / stop distance, capped by symbol exposure and spot cash (no leverage!)
  const qtyByRisk = maxRiskBudgetUsdt / stopDistance;
  const qtyBySymbolCap = remainingSymbolNotionalUsdt / effectiveEntry;
  const qtyByCash = (Math.max(availableCashUsdt, 0) * (1 - config.feeRatePct / 100)) / effectiveEntry;

  const rawQty = Math.min(qtyByRisk, qtyBySymbolCap, qtyByCash);
  const quantity = roundToStep(Math.max(rawQty, 0), stepSize, 'floor');
  const notionalUsdt = Number((quantity * effectiveEntry).toFixed(2));
  const riskAmountUsdt = Number((quantity * stopDistance).toFixed(2));
  const estimatedFeesUsdt = Number((notionalUsdt * (config.feeRatePct / 100) * 2).toFixed(4)); // Entry + Exit estimate
  const estimatedSlippageUsdt = Number((notionalUsdt * (config.slippagePct / 100) * 2).toFixed(4));
  const exposurePct = capitalBase > 0 ? Number(((notionalUsdt / capitalBase) * 100).toFixed(2)) : 0;
  const riskRewardRatio = stopDistance > 0 ? Number(((takeProfitPrice - effectiveEntry) / stopDistance).toFixed(2)) : 0;

  if (exchangeRules && exchangeRules.status !== 'TRADING') {
    reasons.push(`SYMBOL_STATUS_${exchangeRules.status}`);
  }
  if (remainingRiskBudgetUsdt < Math.min(maxRiskBudgetUsdt * 0.5, 1)) {
    reasons.push('MAX_TOTAL_OPEN_RISK_REACHED');
  }
  if (remainingSymbolNotionalUsdt < minNotional) {
    reasons.push('MAX_SINGLE_SYMBOL_EXPOSURE_REACHED');
  }
  if (quantity < minQty) {
    reasons.push(`BELOW_MIN_QTY_${minQty}`);
  }
  if (notionalUsdt < minNotional) {
    reasons.push(`BELOW_MIN_NOTIONAL_${minNotional}_USDT`);
  }
  if (notionalUsdt > availableCashUsdt + 0.01) {
    reasons.push('INSUFFICIENT_SPOT_CASH_NO_LEVERAGE');
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    entryPrice: Number(effectiveEntry.toFixed(decimalsFromStep(tickSize))),
    stopLossPrice,
    takeProfitPrice,
    quantity,
    notionalUsdt,
    riskAmountUsdt,
    estimatedFeesUsdt,
    estimatedSlippageUsdt,
    exposurePct,
    riskRewardRatio,
    exchangeRules,
  };
}
