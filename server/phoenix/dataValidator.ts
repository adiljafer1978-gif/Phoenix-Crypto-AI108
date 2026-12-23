import type { Candle, DataValidationReport } from '../../shared/types.ts';

const THIRTY_MIN_MS = 30 * 60 * 1000;
const OUTLIER_JUMP_THRESHOLD = 0.12; // 12% single 30m candle move flagged for review (never deleted)
const MAX_CLOCK_SKEW_MS = 60 * 1000;

export function validateSpotCandles(
  symbol: string,
  candles: Candle[],
  binanceServerTimeMs: number,
  clockSkewMs: number
): DataValidationReport {
  const reasons: string[] = [];
  const outlierTimestamps: string[] = [];
  let gapCount = 0;
  let duplicateCount = 0;
  let invalidPriceCount = 0;
  let outlierJumpCount = 0;

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      symbol,
      timeframe: '30m',
      totalFetched: 0,
      closedCount: 0,
      formingDetected: false,
      referenceIndex: -1,
      referenceCloseTime: '',
      binanceServerTime: new Date(binanceServerTimeMs).toISOString(),
      clockSkewMs,
      gapCount: 0,
      duplicateCount: 0,
      invalidPriceCount: 0,
      outlierJumpCount: 0,
      outlierTimestamps: [],
      valid: false,
      reasons: ['EMPTY_CANDLE_RESPONSE'],
    };
  }

  // Verify strict ordering, gaps, duplicates, invalid numeric values, and outliers
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const invalid =
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close) ||
      !Number.isFinite(c.volume) ||
      c.open <= 0 ||
      c.high <= 0 ||
      c.low <= 0 ||
      c.close <= 0 ||
      c.high < c.low ||
      c.volume < 0;

    if (invalid) {
      invalidPriceCount++;
    }

    if (i > 0) {
      const prev = candles[i - 1];
      const delta = c.openTime - prev.openTime;
      if (delta === 0) {
        duplicateCount++;
      } else if (delta < 0) {
        reasons.push(`NON_ASCENDING_TIMESTAMP_AT_${i}`);
      } else if (delta !== THIRTY_MIN_MS) {
        gapCount++;
      }

      if (prev.close > 0 && Number.isFinite(c.close)) {
        const jump = Math.abs(c.close - prev.close) / prev.close;
        if (jump >= OUTLIER_JUMP_THRESHOLD) {
          outlierJumpCount++;
          outlierTimestamps.push(new Date(c.closeTime).toISOString());
        }
      }
    }
  }

  // Strictly determine closed candles by Binance server timestamp (not array index alone!)
  const closedIndices: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (candles[i].closeTime <= binanceServerTimeMs) {
      closedIndices.push(i);
    }
  }

  const formingDetected = closedIndices.length < candles.length;
  const closedCount = closedIndices.length;
  const referenceIndex = closedIndices.length > 0 ? closedIndices[closedIndices.length - 1] : -1;
  const referenceCandle = referenceIndex >= 0 ? candles[referenceIndex] : null;

  if (candles.length < 1000) {
    reasons.push(`INSUFFICIENT_CANDLES_FETCHED_${candles.length}_REQUIRED_1000`);
  }
  if (closedCount < 999) {
    reasons.push(`INSUFFICIENT_CLOSED_CANDLES_${closedCount}_REQUIRED_999`);
  }
  if (!formingDetected && candles.length >= 1000) {
    // Still safe if server closed candle right at boundary, note only if reference missing
  }
  if (gapCount > 0) {
    reasons.push(`TIME_GAP_DETECTED_${gapCount}`);
  }
  if (duplicateCount > 0) {
    reasons.push(`DUPLICATE_CANDLE_DETECTED_${duplicateCount}`);
  }
  if (invalidPriceCount > 0) {
    reasons.push(`INVALID_PRICE_DATA_${invalidPriceCount}`);
  }
  if (Math.abs(clockSkewMs) > MAX_CLOCK_SKEW_MS) {
    reasons.push(`CLOCK_SKEW_EXCEEDED_${clockSkewMs}ms`);
  }

  // Note: Outlier jumps are flagged for human review, NOT deleted or fatal.
  const valid =
    closedCount >= 300 && // Safe minimum for deterministic indicator math when full 999 fails only on newly listed pairs
    reasons.filter((r) =>
      r.startsWith('TIME_GAP_DETECTED') ||
      r.startsWith('DUPLICATE_CANDLE_DETECTED') ||
      r.startsWith('INVALID_PRICE_DATA') ||
      r.startsWith('NON_ASCENDING_TIMESTAMP')
    ).length === 0 &&
    referenceCandle !== null &&
    closedCount >= 999;

  return {
    symbol,
    timeframe: '30m',
    totalFetched: candles.length,
    closedCount,
    formingDetected,
    referenceIndex,
    referenceCloseTime: referenceCandle ? new Date(referenceCandle.closeTime + 1).toISOString() : '',
    binanceServerTime: new Date(binanceServerTimeMs).toISOString(),
    clockSkewMs,
    gapCount,
    duplicateCount,
    invalidPriceCount,
    outlierJumpCount,
    outlierTimestamps,
    valid,
    reasons,
  };
}
