import type {
  Candle,
  CoreEvaluation,
  IndicatorResult,
  IndicatorVerdict,
  SignalGrade,
  SupportEvaluation,
} from '../../shared/types.ts';

export interface SeriesBundle {
  hl2: number[];
  closes: number[];
  ema9: Array<number | null>;
  ema21: Array<number | null>;
  ema50: Array<number | null>;
  macdLine: Array<number | null>;
  macdSignal: Array<number | null>;
  macdHist: Array<number | null>;
  supertrend: Array<number | null>;
  supertrendDir: Array<'UP' | 'DOWN' | null>;
  rsi14: Array<number | null>;
  stochK: Array<number | null>;
  stochD: Array<number | null>;
}

/** Standard EMA with SMA seed for deterministic reproducibility */
export function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period || period <= 0) return out;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  out[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

/** Wilder RMA (Running Moving Average) */
export function computeWilderRMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period || period <= 0) return out;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let rma = sum / period;
  out[period - 1] = rma;

  for (let i = period; i < values.length; i++) {
    rma = (rma * (period - 1) + values[i]) / period;
    out[i] = rma;
  }
  return out;
}

/** MACD 120 / 180 / 40 (PDF provisional reference until legacy n8n code proof) */
export function computeMACD(
  closes: number[],
  fastPeriod = 120,
  slowPeriod = 180,
  signalPeriod = 40
): {
  macdLine: Array<number | null>;
  macdSignal: Array<number | null>;
  macdHist: Array<number | null>;
} {
  const emaFast = computeEMA(closes, fastPeriod);
  const emaSlow = computeEMA(closes, slowPeriod);
  const macdLine: Array<number | null> = new Array(closes.length).fill(null);
  const validMacdValues: number[] = [];
  const validMacdIndices: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const val = (emaFast[i] as number) - (emaSlow[i] as number);
      macdLine[i] = val;
      validMacdValues.push(val);
      validMacdIndices.push(i);
    }
  }

  const macdSignal: Array<number | null> = new Array(closes.length).fill(null);
  const macdHist: Array<number | null> = new Array(closes.length).fill(null);

  const signalRaw = computeEMA(validMacdValues, signalPeriod);
  for (let j = 0; j < signalRaw.length; j++) {
    const idx = validMacdIndices[j];
    if (signalRaw[j] !== null && macdLine[idx] !== null) {
      macdSignal[idx] = signalRaw[j];
      macdHist[idx] = (macdLine[idx] as number) - (signalRaw[j] as number);
    }
  }

  return { macdLine, macdSignal, macdHist };
}

/** SuperTrend ATR(30), Multiplier(4), Wilder RMA, source HL2 */
export function computeSuperTrend(
  candles: Candle[],
  atrPeriod = 30,
  multiplier = 4
): {
  supertrend: Array<number | null>;
  supertrendDir: Array<'UP' | 'DOWN' | null>;
} {
  const n = candles.length;
  const tr: number[] = new Array(n).fill(0);
  const hl2: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const c = candles[i];
    hl2[i] = (c.high + c.low) / 2;
    if (i === 0) {
      tr[i] = c.high - c.low;
    } else {
      const prevClose = candles[i - 1].close;
      tr[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
    }
  }

  const atr = computeWilderRMA(tr, atrPeriod);
  const finalUpper: Array<number | null> = new Array(n).fill(null);
  const finalLower: Array<number | null> = new Array(n).fill(null);
  const supertrend: Array<number | null> = new Array(n).fill(null);
  const supertrendDir: Array<'UP' | 'DOWN' | null> = new Array(n).fill(null);

  for (let i = 0; i < n; i++) {
    if (atr[i] === null) continue;
    const basicUpper = hl2[i] + multiplier * (atr[i] as number);
    const basicLower = hl2[i] - multiplier * (atr[i] as number);

    if (i === 0 || finalUpper[i - 1] === null || finalLower[i - 1] === null) {
      finalUpper[i] = basicUpper;
      finalLower[i] = basicLower;
      supertrendDir[i] = candles[i].close >= hl2[i] ? 'UP' : 'DOWN';
      supertrend[i] = supertrendDir[i] === 'UP' ? finalLower[i] : finalUpper[i];
      continue;
    }

    const prevClose = candles[i - 1].close;
    const prevUpper = finalUpper[i - 1] as number;
    const prevLower = finalLower[i - 1] as number;

    finalUpper[i] = basicUpper < prevUpper || prevClose > prevUpper ? basicUpper : prevUpper;
    finalLower[i] = basicLower > prevLower || prevClose < prevLower ? basicLower : prevLower;

    const prevST = supertrend[i - 1];
    if (prevST === prevUpper) {
      if (candles[i].close <= (finalUpper[i] as number)) {
        supertrend[i] = finalUpper[i];
        supertrendDir[i] = 'DOWN';
      } else {
        supertrend[i] = finalLower[i];
        supertrendDir[i] = 'UP';
      }
    } else {
      if (candles[i].close >= (finalLower[i] as number)) {
        supertrend[i] = finalLower[i];
        supertrendDir[i] = 'UP';
      } else {
        supertrend[i] = finalUpper[i];
        supertrendDir[i] = 'DOWN';
      }
    }
  }

  return { supertrend, supertrendDir };
}

/** Wilder RSI(14) */
export function computeRSI(closes: number[], period = 14): Array<number | null> {
  const n = closes.length;
  const out: Array<number | null> = new Array(n).fill(null);
  if (n <= period) return out;

  const gains: number[] = new Array(n).fill(0);
  const losses: number[] = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1];
    gains[i] = diff > 0 ? diff : 0;
    losses[i] = diff < 0 ? -diff : 0;
  }

  const avgGain = computeWilderRMA(gains.slice(1), period);
  const avgLoss = computeWilderRMA(losses.slice(1), period);

  for (let i = 0; i < avgGain.length; i++) {
    if (avgGain[i] === null || avgLoss[i] === null) continue;
    const g = avgGain[i] as number;
    const l = avgLoss[i] as number;
    out[i + 1] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

/** Stochastic(14, 3, 3) */
export function computeStochastic(
  candles: Candle[],
  kPeriod = 14,
  dPeriod = 3
): { stochK: Array<number | null>; stochD: Array<number | null> } {
  const n = candles.length;
  const rawK: Array<number | null> = new Array(n).fill(null);

  for (let i = kPeriod - 1; i < n; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (candles[j].high > highest) highest = candles[j].high;
      if (candles[j].low < lowest) lowest = candles[j].low;
    }
    const range = highest - lowest;
    rawK[i] = range === 0 ? 50 : ((candles[i].close - lowest) / range) * 100;
  }

  // Smooth %K with SMA(3)
  const stochK: Array<number | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i < kPeriod + 1) continue;
    const vals = [rawK[i], rawK[i - 1], rawK[i - 2]];
    if (vals.every((v) => v !== null)) {
      stochK[i] = ((vals[0] as number) + (vals[1] as number) + (vals[2] as number)) / 3;
    }
  }

  // Smooth %D with SMA(dPeriod)
  const stochD: Array<number | null> = new Array(n).fill(null);
  for (let i = dPeriod - 1; i < n; i++) {
    const vals: number[] = [];
    for (let j = i - dPeriod + 1; j <= i; j++) {
      if (stochK[j] !== null) vals.push(stochK[j] as number);
    }
    if (vals.length === dPeriod) {
      stochD[i] = vals.reduce((a, b) => a + b, 0) / dPeriod;
    }
  }

  return { stochK, stochD };
}

export function computeSeriesBundle(candles: Candle[]): SeriesBundle {
  const hl2 = candles.map((c) => (c.high + c.low) / 2);
  const closes = candles.map((c) => c.close);

  const ema9 = computeEMA(hl2, 9);
  const ema21 = computeEMA(hl2, 21);
  const ema50 = computeEMA(hl2, 50);
  const { macdLine, macdSignal, macdHist } = computeMACD(closes, 120, 180, 40);
  const { supertrend, supertrendDir } = computeSuperTrend(candles, 30, 4);
  const rsi14 = computeRSI(closes, 14);
  const { stochK, stochD } = computeStochastic(candles, 14, 3);

  return {
    hl2,
    closes,
    ema9,
    ema21,
    ema50,
    macdLine,
    macdSignal,
    macdHist,
    supertrend,
    supertrendDir,
    rsi14,
    stochK,
    stochD,
  };
}

function fmt(n: number | null | undefined, digits = 4): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'N/A';
  if (Math.abs(n) >= 1000) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(Math.min(digits, 4));
  return n.toFixed(6);
}

/**
 * Deterministic core3-v1 evaluation strictly at closed reference candle index `idx`.
 * Never reads index > idx (zero look-ahead leakage).
 */
export function evaluateCore3V1AtIndex(
  candles: Candle[],
  series: SeriesBundle,
  idx: number,
  options?: {
    emaCrossoverRecencyCandles?: number;
    aPlusPolicy?: 'KEEP_A_PLUS' | 'CAP_AT_A';
  }
): {
  core: CoreEvaluation;
  support: SupportEvaluation;
  grade: SignalGrade;
  alertEligible: boolean;
  rejectionReasons: string[];
} {
  const recencyWindow = options?.emaCrossoverRecencyCandles ?? 5;
  const aPlusPolicy = options?.aPlusPolicy ?? 'KEEP_A_PLUS';
  const rejectionReasons: string[] = [];

  if (idx < 2 || idx >= candles.length) {
    const unknown = (key: string, name: string): IndicatorResult => ({
      name,
      key,
      verdict: 'UNKNOWN',
      valueLabel: 'بيانات غير كافية',
      details: {},
    });
    return {
      core: {
        macd: unknown('macd', 'MACD (120/180/40)'),
        supertrend: unknown('supertrend', 'SuperTrend (30, 4)'),
        ema: unknown('ema', 'EMA (9/21/50 HL2)'),
        allBuy: false,
      },
      support: {
        bos: unknown('bos', 'BOS'),
        priceAction: unknown('price_action', 'Price Action'),
        supportResistance: unknown('support_resistance', 'الدعم والمقاومة'),
        chartPatterns: unknown('chart_patterns', 'الأنماط'),
        rsiStochastic: unknown('rsi_stochastic', 'RSI + Stochastic'),
        supportBuyCount: 0,
        priceActionBonus: false,
      },
      grade: 'REJECTED',
      alertEligible: false,
      rejectionReasons: ['INSUFFICIENT_INDEX_FOR_EVALUATION'],
    };
  }

  // ---- CORE 1: MACD (120/180/40 HISTOGRAM) ----
  const hist = series.macdHist[idx];
  const prevHist = series.macdHist[idx - 1];
  const macdLineVal = series.macdLine[idx];
  const macdSignalVal = series.macdSignal[idx];

  let macdVerdict: IndicatorVerdict = 'UNKNOWN';
  if (hist !== null && prevHist !== null) {
    if (hist > 0 && hist >= prevHist * 0.999) {
      macdVerdict = 'BUY';
    } else if (hist > 0) {
      macdVerdict = 'BUY'; // Histogram positive in spot trend continuation
    } else if (hist < 0 && hist < prevHist) {
      macdVerdict = 'SELL';
    } else {
      macdVerdict = 'NEUTRAL';
    }
  }
  const macdResult: IndicatorResult = {
    name: 'MACD (120/180/40)',
    key: 'macd',
    verdict: macdVerdict,
    valueLabel: hist !== null ? `Hist ${fmt(hist, 6)}` : 'N/A',
    details: {
      histogram: hist !== null ? Number(hist.toFixed(8)) : null,
      prevHistogram: prevHist !== null ? Number(prevHist.toFixed(8)) : null,
      macdLine: macdLineVal !== null ? Number(macdLineVal.toFixed(8)) : null,
      signalLine: macdSignalVal !== null ? Number(macdSignalVal.toFixed(8)) : null,
      mode: 'HISTOGRAM',
      params: '120/180/40',
    },
    isProvisionalParam: true,
  };

  // ---- CORE 2: SuperTrend (ATR 30, mult 4, Wilder RMA, HL2) ----
  const stVal = series.supertrend[idx];
  const stDir = series.supertrendDir[idx];
  const close = candles[idx].close;
  let stVerdict: IndicatorVerdict = 'UNKNOWN';
  if (stVal !== null && stDir !== null) {
    stVerdict = stDir === 'UP' && close >= stVal ? 'BUY' : 'SELL';
  }
  const stResult: IndicatorResult = {
    name: 'SuperTrend (ATR 30, ×4)',
    key: 'supertrend',
    verdict: stVerdict,
    valueLabel: stVal !== null ? `${stDir} @ ${fmt(stVal)}` : 'N/A',
    details: {
      direction: stDir,
      lineValue: stVal !== null ? Number(stVal.toFixed(6)) : null,
      closePrice: close,
      distancePct: stVal ? Number((((close - stVal) / close) * 100).toFixed(3)) : null,
    },
  };

  // ---- CORE 3: EMA (9/21/50 HL2) + recent confirmed EMA9 > EMA21 crossover ----
  const e9 = series.ema9[idx];
  const e21 = series.ema21[idx];
  const e50 = series.ema50[idx];
  let recentCrossIndex: number | null = null;

  if (e9 !== null && e21 !== null && e50 !== null) {
    for (let k = idx; k >= Math.max(1, idx - recencyWindow); k--) {
      const c9 = series.ema9[k];
      const c21 = series.ema21[k];
      const p9 = series.ema9[k - 1];
      const p21 = series.ema21[k - 1];
      if (c9 !== null && c21 !== null && p9 !== null && p21 !== null) {
        if (p9 <= p21 && c9 > c21) {
          recentCrossIndex = k;
          break;
        }
      }
    }
  }

  let emaVerdict: IndicatorVerdict = 'UNKNOWN';
  if (e9 !== null && e21 !== null && e50 !== null) {
    const bullishStack = e9 > e21 && e21 > e50 && close >= e21;
    if (bullishStack && recentCrossIndex !== null) {
      emaVerdict = 'BUY';
    } else if (e9 < e21 && e21 < e50) {
      emaVerdict = 'SELL';
    } else {
      emaVerdict = 'NEUTRAL';
    }
  }

  const emaResult: IndicatorResult = {
    name: 'EMA (9/21/50 HL2)',
    key: 'ema',
    verdict: emaVerdict,
    valueLabel:
      e9 !== null && e21 !== null && e50 !== null
        ? `9:${fmt(e9)} > 21:${fmt(e21)} > 50:${fmt(e50)}`
        : 'N/A',
    details: {
      ema9: e9 !== null ? Number(e9.toFixed(6)) : null,
      ema21: e21 !== null ? Number(e21.toFixed(6)) : null,
      ema50: e50 !== null ? Number(e50.toFixed(6)) : null,
      bullishAlignment: e9 !== null && e21 !== null && e50 !== null ? e9 > e21 && e21 > e50 : false,
      candlesSinceCross: recentCrossIndex !== null ? idx - recentCrossIndex : null,
      recencyWindow,
    },
  };

  if (macdVerdict === 'UNKNOWN') rejectionReasons.push('CORE_MACD_UNKNOWN');
  else if (macdVerdict !== 'BUY') rejectionReasons.push(`CORE_MACD_${macdVerdict}`);

  if (stVerdict === 'UNKNOWN') rejectionReasons.push('CORE_SUPERTREND_UNKNOWN');
  else if (stVerdict !== 'BUY') rejectionReasons.push(`CORE_SUPERTREND_${stVerdict}`);

  if (emaVerdict === 'UNKNOWN') rejectionReasons.push('CORE_EMA_UNKNOWN');
  else if (emaVerdict !== 'BUY') rejectionReasons.push(`CORE_EMA_${emaVerdict}`);

  const allBuy = macdVerdict === 'BUY' && stVerdict === 'BUY' && emaVerdict === 'BUY';

  // ---- SUPPORT 1: BOS (Break of Structure - 20 candle swing high break) ----
  let bosVerdict: IndicatorVerdict = 'UNKNOWN';
  let swingHigh = 0;
  let swingLow = Infinity;
  if (idx >= 25) {
    for (let k = idx - 22; k < idx - 2; k++) {
      if (candles[k].high > swingHigh) swingHigh = candles[k].high;
      if (candles[k].low < swingLow) swingLow = candles[k].low;
    }
    if (close > swingHigh && candles[idx].close > candles[idx].open) {
      bosVerdict = 'BUY';
    } else if (close < swingLow) {
      bosVerdict = 'SELL';
    } else {
      bosVerdict = 'NEUTRAL';
    }
  }
  const bosResult: IndicatorResult = {
    name: 'BOS (Break of Structure)',
    key: 'bos',
    verdict: bosVerdict,
    valueLabel: swingHigh > 0 ? `High ${fmt(swingHigh)}` : 'N/A',
    details: {
      swingHigh20: swingHigh > 0 ? Number(swingHigh.toFixed(6)) : null,
      swingLow20: swingLow < Infinity ? Number(swingLow.toFixed(6)) : null,
      breakoutAbove: swingHigh > 0 ? close > swingHigh : false,
    },
  };

  // ---- SUPPORT 2: Price Action (bullish engulfing / strong close / hammer) ----
  const curr = candles[idx];
  const prev = candles[idx - 1];
  const body = Math.abs(curr.close - curr.open);
  const range = Math.max(curr.high - curr.low, 1e-12);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const bullishCandle = curr.close > curr.open;
  const bullishEngulfing =
    bullishCandle &&
    prev.close < prev.open &&
    curr.close >= prev.open &&
    curr.open <= prev.close;
  const bullishPinBar = lowerWick > body * 1.8 && upperWick < body * 0.8 && curr.close >= curr.low + range * 0.6;
  const strongMomentumClose = bullishCandle && body / range >= 0.62 && curr.close >= curr.high - range * 0.15;

  let paPattern = 'None';
  let paVerdict: IndicatorVerdict = 'NEUTRAL';
  if (bullishEngulfing) {
    paPattern = 'Bullish Engulfing';
    paVerdict = 'BUY';
  } else if (bullishPinBar) {
    paPattern = 'Hammer / Pin Bar';
    paVerdict = 'BUY';
  } else if (strongMomentumClose) {
    paPattern = 'Strong Bullish Body';
    paVerdict = 'BUY';
  } else if (curr.close < curr.open && body / range >= 0.65) {
    paPattern = 'Strong Bearish Body';
    paVerdict = 'SELL';
  }
  const priceActionResult: IndicatorResult = {
    name: 'Price Action',
    key: 'price_action',
    verdict: paVerdict,
    valueLabel: paPattern,
    details: {
      pattern: paPattern,
      bodyRatio: Number((body / range).toFixed(3)),
      bullishEngulfing,
      bullishPinBar,
    },
  };

  // ---- SUPPORT 3: Support & Resistance (50-candle demand zone & hold) ----
  let srVerdict: IndicatorVerdict = 'UNKNOWN';
  let srSupport = Infinity;
  let srResistance = 0;
  if (idx >= 55) {
    for (let k = idx - 52; k < idx - 2; k++) {
      if (candles[k].low < srSupport) srSupport = candles[k].low;
      if (candles[k].high > srResistance) srResistance = candles[k].high;
    }
    const span = Math.max(srResistance - srSupport, 1e-12);
    const positionInRange = (close - srSupport) / span;
    if (positionInRange <= 0.35 && close > curr.open) {
      srVerdict = 'BUY'; // Bouncing near support zone
    } else if (close > srResistance * 1.001) {
      srVerdict = 'BUY'; // Confirmed break above resistance
    } else if (positionInRange >= 0.92 && close < curr.open) {
      srVerdict = 'SELL';
    } else {
      srVerdict = 'NEUTRAL';
    }
  }
  const srResult: IndicatorResult = {
    name: 'الدعم والمقاومة (S/R)',
    key: 'support_resistance',
    verdict: srVerdict,
    valueLabel: srSupport < Infinity ? `S ${fmt(srSupport)} / R ${fmt(srResistance)}` : 'N/A',
    details: {
      supportLevel: srSupport < Infinity ? Number(srSupport.toFixed(6)) : null,
      resistanceLevel: srResistance > 0 ? Number(srResistance.toFixed(6)) : null,
      closePrice: close,
    },
  };

  // ---- SUPPORT 4: Chart Patterns (Higher Lows ascending structure) ----
  let patternVerdict: IndicatorVerdict = 'UNKNOWN';
  let patternName = 'None';
  if (idx >= 40) {
    const low1 = Math.min(...candles.slice(idx - 36, idx - 24).map((c) => c.low));
    const low2 = Math.min(...candles.slice(idx - 24, idx - 12).map((c) => c.low));
    const low3 = Math.min(...candles.slice(idx - 12, idx).map((c) => c.low));
    const high1 = Math.max(...candles.slice(idx - 36, idx - 24).map((c) => c.high));
    const high2 = Math.max(...candles.slice(idx - 24, idx - 12).map((c) => c.high));
    const high3 = Math.max(...candles.slice(idx - 12, idx).map((c) => c.high));

    if (low3 > low2 && low2 > low1 && high3 >= high2) {
      patternVerdict = 'BUY';
      patternName = 'Ascending Structure (HL)';
    } else if (high3 < high2 && high2 < high1 && low3 < low2) {
      patternVerdict = 'SELL';
      patternName = 'Descending Structure (LH)';
    } else {
      patternVerdict = 'NEUTRAL';
      patternName = 'Consolidation';
    }
  }
  const patternResult: IndicatorResult = {
    name: 'الأنماط (Patterns)',
    key: 'chart_patterns',
    verdict: patternVerdict,
    valueLabel: patternName,
    details: {
      structure: patternName,
    },
  };

  // ---- SUPPORT 5: RSI + Stochastic (COMBINED as ONE engine — anti-double-counting!) ----
  const rsiVal = series.rsi14[idx];
  const stK = series.stochK[idx];
  const stD = series.stochD[idx];
  let rsiStochVerdict: IndicatorVerdict = 'UNKNOWN';
  if (rsiVal !== null && stK !== null && stD !== null) {
    const rsiBull = rsiVal >= 45 && rsiVal <= 72;
    const stochBull = stK > stD && stK < 85;
    if (rsiBull && stochBull) {
      rsiStochVerdict = 'BUY';
    } else if (rsiVal > 75 || (rsiVal < 40 && stK < stD)) {
      rsiStochVerdict = 'SELL';
    } else {
      rsiStochVerdict = 'NEUTRAL';
    }
  }
  const rsiStochResult: IndicatorResult = {
    name: 'RSI + Stochastic (مدمج)',
    key: 'rsi_stochastic',
    verdict: rsiStochVerdict,
    valueLabel:
      rsiVal !== null && stK !== null && stD !== null
        ? `RSI ${rsiVal.toFixed(1)} · %K ${stK.toFixed(1)} / %D ${stD.toFixed(1)}`
        : 'N/A',
    details: {
      rsi14: rsiVal !== null ? Number(rsiVal.toFixed(2)) : null,
      stochK: stK !== null ? Number(stK.toFixed(2)) : null,
      stochD: stD !== null ? Number(stD.toFixed(2)) : null,
      combinedSingleEngine: true,
    },
  };

  const supportEngines = [bosResult, priceActionResult, srResult, patternResult, rsiStochResult];
  const supportBuyCount = supportEngines.filter((e) => e.verdict === 'BUY').length;
  const priceActionBonus = priceActionResult.verdict === 'BUY';

  let grade: SignalGrade = 'REJECTED';
  let alertEligible = false;

  if (allBuy) {
    const baseLetterMap: Record<number, 'A' | 'B' | 'C' | 'D' | 'E' | 'F'> = {
      5: 'A',
      4: 'B',
      3: 'C',
      2: 'D',
      1: 'E',
      0: 'F',
    };
    const base = baseLetterMap[supportBuyCount] ?? 'F';
    if (base === 'F') {
      grade = 'F';
      alertEligible = false; // PDF Rule: Grade F logged for analysis only, NEVER alerts!
    } else if (priceActionBonus && !(base === 'A' && aPlusPolicy === 'CAP_AT_A')) {
      grade = `${base}+` as SignalGrade;
      alertEligible = true;
    } else {
      grade = base;
      alertEligible = true;
    }
  }

  return {
    core: {
      macd: macdResult,
      supertrend: stResult,
      ema: emaResult,
      allBuy,
    },
    support: {
      bos: bosResult,
      priceAction: priceActionResult,
      supportResistance: srResult,
      chartPatterns: patternResult,
      rsiStochastic: rsiStochResult,
      supportBuyCount,
      priceActionBonus,
    },
    grade,
    alertEligible,
    rejectionReasons,
  };
}
