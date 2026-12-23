import type {
  BacktestResult,
  BacktestTrade,
  Candle,
  ExchangeSymbolRules,
  RiskConfig,
  SignalGrade,
} from '../../shared/types.ts';
import { computeSeriesBundle, evaluateCore3V1AtIndex } from './indicators.ts';
import { evaluateSpotLongRisk } from './riskEngine.ts';

const GRADE_RANK: Record<SignalGrade, number> = {
  'A+': 6,
  A: 5,
  'B+': 4.5,
  B: 4,
  'C+': 3.5,
  C: 3,
  'D+': 2.5,
  D: 2,
  'E+': 1.5,
  E: 1,
  F: 0,
  REJECTED: -1,
};

/**
 * Reproducible zero-lookahead backtest engine using the exact same core3-v1
 * deterministic rules and SPOT LONG risk engine.
 */
export function runSpotBacktest(params: {
  symbol: string;
  candles: Candle[];
  closedCount: number;
  dataSnapshotId: string;
  config: RiskConfig;
  minGrade: 'A' | 'B' | 'C' | 'D' | 'E';
  inSampleRatio?: number;
  exchangeRules: ExchangeSymbolRules | null;
  emaCrossoverRecencyCandles?: number;
  aPlusPolicy?: 'KEEP_A_PLUS' | 'CAP_AT_A';
}): BacktestResult {
  const {
    symbol,
    candles,
    closedCount,
    dataSnapshotId,
    config,
    minGrade,
    exchangeRules,
    emaCrossoverRecencyCandles = 5,
    aPlusPolicy = 'KEEP_A_PLUS',
  } = params;
  const inSampleRatio = Math.min(Math.max(params.inSampleRatio ?? 0.7, 0.5), 0.85);

  // Strictly use closed candles only
  const closed = candles.slice(0, Math.min(closedCount, candles.length));
  const series = computeSeriesBundle(closed);

  // MACD 120/180/40 requires ~220 candles warmup before valid signal generation
  const startIdx = Math.min(220, Math.max(60, Math.floor(closed.length * 0.25)));
  const splitIdx = startIdx + Math.floor((closed.length - startIdx) * inSampleRatio);

  const minRank = GRADE_RANK[minGrade];
  let cash = config.virtualCapitalUsdt;
  let peakEquity = cash;
  let maxDrawdownPct = 0;
  let totalFees = 0;
  let totalSlippage = 0;
  let inSampleEquityAtSplit = cash;

  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestResult['equity_curve'] = [];

  interface OpenPos {
    entryTime: string;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    highestPrice: number;
    quantity: number;
    notional: number;
    entryFee: number;
    entrySlippage: number;
    grade: SignalGrade;
    supportCount: number;
    segment: 'IN_SAMPLE' | 'OUT_OF_SAMPLE';
  }

  let openPos: OpenPos | null = null;

  for (let i = startIdx; i < closed.length; i++) {
    const c = closed[i];
    const segment: 'IN_SAMPLE' | 'OUT_OF_SAMPLE' = i < splitIdx ? 'IN_SAMPLE' : 'OUT_OF_SAMPLE';

    // Manage existing SPOT LONG position first (conservative intrabar SL check before TP)
    if (openPos) {
      if (c.high > openPos.highestPrice) {
        openPos.highestPrice = c.high;
      }

      const trailingStopPrice =
        config.trailingStopPct > 0
          ? openPos.highestPrice * (1 - config.trailingStopPct / 100)
          : 0;
      const effectiveStop = Math.max(openPos.stopLoss, trailingStopPrice);

      let exitReason: BacktestTrade['exit_reason'] | null = null;
      let rawExitPrice = 0;

      if (c.low <= effectiveStop) {
        exitReason = trailingStopPrice > openPos.stopLoss ? 'TRAILING_STOP' : 'STOP_LOSS';
        rawExitPrice = effectiveStop;
      } else if (c.high >= openPos.takeProfit) {
        exitReason = 'TAKE_PROFIT';
        rawExitPrice = openPos.takeProfit;
      } else if (i === closed.length - 1) {
        exitReason = 'END_OF_SERIES';
        rawExitPrice = c.close;
      }

      if (exitReason) {
        const slippageFactor = config.slippagePct / 100;
        const exitPrice = rawExitPrice * (1 - slippageFactor);
        const exitNotional = exitPrice * openPos.quantity;
        const exitFee = exitNotional * (config.feeRatePct / 100);
        const exitSlippage = rawExitPrice * openPos.quantity * slippageFactor;
        const grossPnl = exitNotional - openPos.notional;
        const totalTradeFees = openPos.entryFee + exitFee;
        const totalTradeSlippage = openPos.entrySlippage + exitSlippage;
        const netPnl = grossPnl - totalTradeFees;

        cash += exitNotional - exitFee;
        totalFees += totalTradeFees;
        totalSlippage += totalTradeSlippage;

        trades.push({
          symbol,
          entry_time: openPos.entryTime,
          exit_time: new Date(c.closeTime + 1).toISOString(),
          entry_price: Number(openPos.entryPrice.toFixed(6)),
          exit_price: Number(exitPrice.toFixed(6)),
          grade: openPos.grade,
          support_count: openPos.supportCount,
          quantity: openPos.quantity,
          notional_usdt: Number(openPos.notional.toFixed(2)),
          exit_reason: exitReason,
          fees_usdt: Number(totalTradeFees.toFixed(4)),
          slippage_usdt: Number(totalTradeSlippage.toFixed(4)),
          net_pnl_usdt: Number(netPnl.toFixed(2)),
          net_pnl_pct: openPos.notional > 0 ? Number(((netPnl / openPos.notional) * 100).toFixed(2)) : 0,
          segment: openPos.segment,
        });
        openPos = null;
      }
    } else if (i < closed.length - 2) {
      // Evaluate signal at strictly closed bar `i`, enter at next bar open (`i + 1`) — ZERO look-ahead!
      const evalRes = evaluateCore3V1AtIndex(closed, series, i, {
        emaCrossoverRecencyCandles,
        aPlusPolicy,
      });

      if (evalRes.core.allBuy && evalRes.alertEligible && GRADE_RANK[evalRes.grade] >= minRank) {
        const nextOpen = closed[i + 1].open;
        const sizing = evaluateSpotLongRisk({
          entryPrice: nextOpen,
          config: { ...config, virtualCapitalUsdt: cash },
          availableCashUsdt: cash,
          currentOpenRiskUsdt: 0,
          currentSymbolExposureUsdt: 0,
          exchangeRules,
        });

        if (sizing.allowed && sizing.quantity > 0) {
          const entryFee = sizing.notionalUsdt * (config.feeRatePct / 100);
          const entrySlippage = sizing.notionalUsdt * (config.slippagePct / 100);
          cash -= sizing.notionalUsdt + entryFee;
          openPos = {
            entryTime: new Date(closed[i + 1].openTime).toISOString(),
            entryPrice: sizing.entryPrice,
            stopLoss: sizing.stopLossPrice,
            takeProfit: sizing.takeProfitPrice,
            highestPrice: sizing.entryPrice,
            quantity: sizing.quantity,
            notional: sizing.notionalUsdt,
            entryFee,
            entrySlippage,
            grade: evalRes.grade,
            supportCount: evalRes.support.supportBuyCount,
            segment,
          };
        }
      }
    }

    const markEquity = openPos ? cash + openPos.quantity * c.close : cash;
    if (markEquity > peakEquity) peakEquity = markEquity;
    const ddPct = peakEquity > 0 ? ((peakEquity - markEquity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    if (i === splitIdx) {
      inSampleEquityAtSplit = markEquity;
    }

    // Downsample curve cleanly for crisp Recharts rendering (~120 points)
    const step = Math.max(1, Math.floor((closed.length - startIdx) / 120));
    if ((i - startIdx) % step === 0 || i === closed.length - 1 || i === splitIdx) {
      equityCurve.push({
        time: new Date(c.closeTime + 1).toISOString().slice(5, 16).replace('T', ' '),
        equity: Number(markEquity.toFixed(2)),
        drawdownPct: Number(ddPct.toFixed(2)),
        segment,
      });
    }
  }

  const finalEquity = cash;
  const totalReturnUsdt = finalEquity - config.virtualCapitalUsdt;
  const totalReturnPct =
    config.virtualCapitalUsdt > 0 ? (totalReturnUsdt / config.virtualCapitalUsdt) * 100 : 0;

  const inSampleReturnPct =
    config.virtualCapitalUsdt > 0
      ? ((inSampleEquityAtSplit - config.virtualCapitalUsdt) / config.virtualCapitalUsdt) * 100
      : 0;
  const outOfSampleReturnPct =
    inSampleEquityAtSplit > 0 ? ((finalEquity - inSampleEquityAtSplit) / inSampleEquityAtSplit) * 100 : 0;

  const winners = trades.filter((t) => t.net_pnl_usdt > 0);
  const losers = trades.filter((t) => t.net_pnl_usdt <= 0);
  const grossWin = winners.reduce((s, t) => s + t.net_pnl_usdt, 0);
  const grossLoss = Math.abs(losers.reduce((s, t) => s + t.net_pnl_usdt, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;
  const winRatePct = trades.length > 0 ? (winners.length / trades.length) * 100 : 0;
  const expectancyUsdt = trades.length > 0 ? totalReturnUsdt / trades.length : 0;

  return {
    backtest_id: `bt_${symbol}_${Date.now().toString(36)}`,
    symbol,
    timeframe: '30m',
    strategy_version: 'core3-v1',
    data_snapshot_id: dataSnapshotId,
    candles_evaluated: Math.max(0, closed.length - startIdx),
    in_sample_ratio: inSampleRatio,
    config,
    min_grade: minGrade,
    total_trades: trades.length,
    winning_trades: winners.length,
    losing_trades: losers.length,
    win_rate_pct: Number(winRatePct.toFixed(1)),
    total_return_usdt: Number(totalReturnUsdt.toFixed(2)),
    total_return_pct: Number(totalReturnPct.toFixed(2)),
    in_sample_return_pct: Number(inSampleReturnPct.toFixed(2)),
    out_of_sample_return_pct: Number(outOfSampleReturnPct.toFixed(2)),
    profit_factor: Number(profitFactor.toFixed(2)),
    max_drawdown_pct: Number(maxDrawdownPct.toFixed(2)),
    total_fees_usdt: Number(totalFees.toFixed(4)),
    total_slippage_usdt: Number(totalSlippage.toFixed(4)),
    expectancy_usdt: Number(expectancyUsdt.toFixed(2)),
    equity_curve: equityCurve,
    trades,
    ai_audit: 'PENDING',
    latest_audit_id: null,
    created_at: new Date().toISOString(),
  };
}
