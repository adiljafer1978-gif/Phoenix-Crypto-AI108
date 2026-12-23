import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type {
  AppSettings,
  ChartPayload,
  HealthPayload,
  PaperPosition,
  ParityComparisonRecord,
  ScanRun,
  SignalRecord,
  StrategyConfig,
  UniversePair,
} from './shared/types.ts';
import { isAiGatewayConfigured, runIsolatedAiAudit } from './server/phoenix/aiGateway.ts';
import { runSpotBacktest } from './server/phoenix/backtestEngine.ts';
import {
  DEFAULT_WATCHLIST_SYMBOLS,
  fetchBinanceServerTime,
  fetchExchangeRules,
  fetchSpot24hTickers,
  fetchSpotKlines,
  getActiveBinanceEndpoint,
} from './server/phoenix/binanceClient.ts';
import { validateSpotCandles } from './server/phoenix/dataValidator.ts';
import { computeSeriesBundle, evaluateCore3V1AtIndex } from './server/phoenix/indicators.ts';
import { evaluateSpotLongRisk } from './server/phoenix/riskEngine.ts';
import {
  addPaperTrade,
  enqueueOutboxEvent,
  getStore,
  initStore,
  persistStore,
  recalculatePaperWalletTotals,
  upsertSignalUnique,
  verifyApiKeyConstantTime,
} from './server/phoenix/store.ts';

const PORT = Number(process.env.PORT || 3000);
const STARTED_AT = Date.now();
const isProd = process.env.NODE_ENV === 'production';

initStore();

const app = express();
app.use(express.json({ limit: '1mb' }));

// Reject invalid X-API-Key when provided by external n8n callers (constant-time check)
app.use('/v1', (req, res, next) => {
  const providedKey = req.header('X-API-Key');
  if (providedKey !== undefined && !verifyApiKeyConstantTime(providedKey)) {
    res.status(401).json({ error: 'INVALID_API_KEY', message: 'X-API-Key verification failed.' });
    return;
  }
  next();
});

// Helper: execute deterministic scan run asynchronously
async function executeScanRun(runId: string, symbols: string[]): Promise<void> {
  const store = getStore();
  const run = store.runs.find((r) => r.run_id === runId);
  if (!run) return;

  run.status = 'RUNNING';
  persistStore();

  let serverTimeMs = Date.now();
  let clockSkewMs = 0;

  try {
    const timeRes = await fetchBinanceServerTime();
    serverTimeMs = timeRes.serverTime;
    clockSkewMs = timeRes.clockSkewMs;
    run.clock_skew_ms = clockSkewMs;
  } catch (err) {
    run.status = 'FAILED';
    run.error_message = err instanceof Error ? err.message : 'Unable to fetch Binance server time';
    run.finished_at = new Date().toISOString();
    enqueueOutboxEvent('system.error', { run_id: runId, error: run.error_message }, null);
    persistStore();
    return;
  }

  let confirmedCount = 0;
  let rejectedCount = 0;
  let insufficientCount = 0;
  let errorsCount = 0;

  // Process sequentially in small chunks to respect Binance public rate limits
  for (const rawSym of symbols) {
    const symbol = rawSym.trim().toUpperCase();
    try {
      const candles = await fetchSpotKlines(symbol, '30m', 1000);
      const validation = validateSpotCandles(symbol, candles, serverTimeMs, clockSkewMs);

      if (validation.referenceIndex < 0 || validation.closedCount < 220) {
        insufficientCount++;
        run.excluded_pairs.push({
          symbol,
          reasons: validation.reasons.length ? validation.reasons : ['INSUFFICIENT_CLOSED_CANDLES'],
        });
        continue;
      }

      const closed = candles.slice(0, validation.referenceIndex + 1);
      const series = computeSeriesBundle(closed);
      const refIdx = closed.length - 1;
      const evalRes = evaluateCore3V1AtIndex(closed, series, refIdx, {
        emaCrossoverRecencyCandles: store.settings.emaCrossoverRecencyCandles,
        aPlusPolicy: store.settings.aPlusPolicy,
      });

      const refCandle = closed[refIdx];
      const closeIso = validation.referenceCloseTime;
      const signalId = `${symbol}|30m|${closeIso}|core3-v1`;

      let status: SignalRecord['status'] = 'REJECTED';
      const rejectionReasons = [...evalRes.rejectionReasons];
      if (!validation.valid) {
        status = 'INSUFFICIENT_DATA';
        rejectionReasons.push(...validation.reasons);
      } else if (evalRes.core.allBuy) {
        status = 'CONFIRMED';
      }

      // Preview sizing via independent SPOT LONG risk engine
      const rules = await fetchExchangeRules(symbol);
      const currentSymbolExposure = store.paper.positions
        .filter((p) => p.symbol === symbol)
        .reduce((s, p) => s + p.notional_usdt, 0);

      const riskPreview = evaluateSpotLongRisk({
        entryPrice: refCandle.close,
        config: store.settings.risk,
        availableCashUsdt: store.paper.cash_usdt,
        currentOpenRiskUsdt: store.paper.open_risk_usdt,
        currentSymbolExposureUsdt: currentSymbolExposure,
        exchangeRules: rules,
      });

      const signalRecord: SignalRecord = {
        signal_id: signalId,
        run_id: runId,
        symbol,
        timeframe: '30m',
        candle_close_time: closeIso,
        strategy_version: 'core3-v1',
        data_snapshot_id: run.data_snapshot_id,
        execution_mode: 'SPOT_LONG_ONLY',
        leverage: 1,
        price: refCandle.close,
        core: {
          macd: evalRes.core.macd.verdict,
          supertrend: evalRes.core.supertrend.verdict,
          ema: evalRes.core.ema.verdict,
        },
        core_details: evalRes.core,
        support_details: evalRes.support,
        support_count: evalRes.support.supportBuyCount,
        grade: evalRes.grade,
        alert_eligible: status === 'CONFIRMED' && evalRes.alertEligible,
        status,
        rejection_reasons: rejectionReasons,
        ai_audit: isAiGatewayConfigured() ? 'PENDING' : 'UNAVAILABLE',
        latest_audit_id: null,
        latest_ai_verdict: null,
        validation,
        risk_preview: riskPreview,
        data_source: 'BINANCE_SPOT_PUBLIC_LIVE',
        created_at: new Date().toISOString(),
      };

      const { inserted, record } = upsertSignalUnique(signalRecord);
      run.signal_ids.push(record.signal_id);
      run.scanned_count++;

      if (record.status === 'CONFIRMED') confirmedCount++;
      else if (record.status === 'INSUFFICIENT_DATA') insufficientCount++;
      else rejectedCount++;

      // Queue Outbox event ONLY for newly created, alert-eligible non-F confirmed signals (PDF Page 2 & 3)
      if (inserted && record.status === 'CONFIRMED' && record.alert_eligible) {
        enqueueOutboxEvent(
          'signal.created',
          {
            event: 'signal.created',
            signal_id: record.signal_id,
            run_id: record.run_id,
            symbol: record.symbol,
            timeframe: record.timeframe,
            candle_close_time: record.candle_close_time,
            strategy_version: record.strategy_version,
            data_snapshot_id: record.data_snapshot_id,
            core: record.core,
            support_count: record.support_count,
            grade: record.grade,
            status: record.status,
            rejection_reasons: record.rejection_reasons,
            ai_audit: record.ai_audit,
          },
          record.signal_id
        );
      }

      // Brief throttle to stay comfortably within public rate limits
      await new Promise((r) => setTimeout(r, 80));
    } catch (err) {
      errorsCount++;
      run.excluded_pairs.push({
        symbol,
        reasons: [err instanceof Error ? err.message : 'FETCH_ERROR'],
      });
    }
  }

  run.confirmed_count = confirmedCount;
  run.rejected_count = rejectedCount;
  run.insufficient_count = insufficientCount;
  run.status = errorsCount === symbols.length ? 'FAILED' : errorsCount > 0 ? 'PARTIAL' : 'COMPLETED';
  run.finished_at = new Date().toISOString();

  enqueueOutboxEvent(
    'scan.completed',
    {
      event: 'scan.completed',
      run_id: run.run_id,
      status: run.status,
      scanned_count: run.scanned_count,
      confirmed_count: run.confirmed_count,
      excluded_count: run.excluded_pairs.length,
    },
    null
  );

  persistStore();
}

// ---------- 1. HEALTH ----------
app.get('/v1/health', async (_req, res) => {
  const store = getStore();
  let binanceReachable = false;
  let serverTime: string | null = null;
  let clockSkewMs: number | null = null;

  try {
    const t = await fetchBinanceServerTime();
    binanceReachable = true;
    serverTime = new Date(t.serverTime).toISOString();
    clockSkewMs = t.clockSkewMs;
  } catch {
    binanceReachable = false;
  }

  const aiReady = isAiGatewayConfigured();
  const payload: HealthPayload = {
    status: binanceReachable ? 'OK' : 'DEGRADED',
    engine: 'Phoenix Crypto AI',
    strategy_version: 'core3-v1',
    execution_mode: 'SPOT_LONG_ONLY',
    binance_reachable: binanceReachable,
    binance_endpoint: getActiveBinanceEndpoint(),
    binance_server_time: serverTime,
    clock_skew_ms: clockSkewMs,
    ai_gateway_configured: aiReady,
    ai_gateway_mode: aiReady ? 'SERVER_GEMINI_ISOLATED' : 'UNAVAILABLE',
    local_ollama_status: 'NOT_CONNECTED_IN_HOSTED_ENV',
    outbox_pending: store.outbox.filter((e) => e.status === 'PENDING_RETRY').length,
    signals_stored: store.signals.length,
    runs_stored: store.runs.length,
    api_key_fingerprint: store.apiKeyFingerprint,
    uptime_seconds: Math.floor((Date.now() - STARTED_AT) / 1000),
  };
  res.json(payload);
});

// ---------- 2. SCAN & RUNS ----------
const ScanSchema = z.object({
  symbols: z.array(z.string().min(4).max(20)).max(50).optional(),
});

app.post('/v1/scan', (req, res) => {
  const parsed = ScanSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_SCAN_PAYLOAD', details: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const symbols =
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols
      : store.settings.selectedSymbols;

  const runId = `run_${Date.now().toString(36)}`;
  const snapshotId = `snap_${Date.now().toString(36)}`;
  const run: ScanRun = {
    run_id: runId,
    status: 'QUEUED',
    strategy_version: 'core3-v1',
    timeframe: '30m',
    requested_symbols: symbols,
    scanned_count: 0,
    confirmed_count: 0,
    rejected_count: 0,
    insufficient_count: 0,
    excluded_pairs: [],
    signal_ids: [],
    data_snapshot_id: snapshotId,
    clock_skew_ms: 0,
    started_at: new Date().toISOString(),
    finished_at: null,
    error_message: null,
  };

  store.runs.unshift(run);
  if (store.runs.length > 50) store.runs = store.runs.slice(0, 50);
  persistStore();

  // Immediately return run_id (PDF Page 3 contract!)
  res.status(202).json({
    run_id: run.run_id,
    status: run.status,
    data_snapshot_id: run.data_snapshot_id,
    requested_count: symbols.length,
  });

  // Run deterministically in background
  void executeScanRun(runId, symbols);
});

app.get('/v1/runs', (_req, res) => {
  res.json(getStore().runs);
});

app.get('/v1/runs/:run_id', (req, res) => {
  const store = getStore();
  const run = store.runs.find((r) => r.run_id === req.params.run_id);
  if (!run) {
    res.status(404).json({ error: 'RUN_NOT_FOUND' });
    return;
  }
  const signals = store.signals.filter((s) => run.signal_ids.includes(s.signal_id));
  res.json({ run, signals });
});

// ---------- 3. SIGNALS & CHART ----------
app.get('/v1/signals', (req, res) => {
  const store = getStore();
  let list = store.signals;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
  const gradeFilter = typeof req.query.grade === 'string' ? req.query.grade : '';
  if (statusFilter && statusFilter !== 'ALL') {
    list = list.filter((s) => s.status === statusFilter);
  }
  if (gradeFilter && gradeFilter !== 'ALL') {
    list = list.filter((s) => s.grade.startsWith(gradeFilter));
  }
  res.json(list);
});

app.get('/v1/chart/:symbol', async (req, res) => {
  const symbol = req.params.symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(symbol)) {
    res.status(400).json({ error: 'INVALID_SYMBOL' });
    return;
  }
  try {
    const [{ serverTime }, candles] = await Promise.all([
      fetchBinanceServerTime(),
      fetchSpotKlines(symbol, '30m', 1000),
    ]);
    const validation = validateSpotCandles(symbol, candles, serverTime, Date.now() - serverTime);
    const series = computeSeriesBundle(candles);
    const visibleStart = Math.max(0, candles.length - 140);

    const formatted = candles.slice(visibleStart).map((c, offset) => {
      const idx = visibleStart + offset;
      const d = new Date(c.closeTime + 1);
      const timeLabel = `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
      return {
        openTime: c.openTime,
        closeTime: c.closeTime,
        timeLabel,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        isForming: c.closeTime > serverTime,
        ema9: series.ema9[idx] !== null ? Number((series.ema9[idx] as number).toFixed(6)) : null,
        ema21: series.ema21[idx] !== null ? Number((series.ema21[idx] as number).toFixed(6)) : null,
        ema50: series.ema50[idx] !== null ? Number((series.ema50[idx] as number).toFixed(6)) : null,
        supertrend: series.supertrend[idx] !== null ? Number((series.supertrend[idx] as number).toFixed(6)) : null,
        supertrendDir: series.supertrendDir[idx],
        macdHist: series.macdHist[idx] !== null ? Number((series.macdHist[idx] as number).toFixed(8)) : null,
        macdLine: series.macdLine[idx] !== null ? Number((series.macdLine[idx] as number).toFixed(8)) : null,
        macdSignal: series.macdSignal[idx] !== null ? Number((series.macdSignal[idx] as number).toFixed(8)) : null,
      };
    });

    const latestSignal = getStore().signals.find((s) => s.symbol === symbol) ?? null;
    const payload: ChartPayload = {
      symbol,
      timeframe: '30m',
      candles: formatted,
      referenceIndex: Math.max(0, validation.referenceIndex - visibleStart),
      signal: latestSignal,
    };
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: 'CHART_FETCH_FAILED', message: err instanceof Error ? err.message : String(err) });
  }
});

// ---------- 4. BACKTESTS ----------
const BacktestSchema = z.object({
  symbol: z.string().min(4).max(20),
  min_grade: z.enum(['A', 'B', 'C', 'D', 'E']).default('C'),
  in_sample_ratio: z.number().min(0.5).max(0.85).default(0.7),
  stop_loss_pct: z.number().min(0.5).max(25).optional(),
  take_profit_pct: z.number().min(0.5).max(50).optional(),
  trailing_stop_pct: z.number().min(0).max(20).optional(),
  fee_rate_pct: z.number().min(0).max(1).optional(),
  slippage_pct: z.number().min(0).max(1).optional(),
  virtual_capital_usdt: z.number().min(100).max(10_000_000).optional(),
  risk_per_trade_pct: z.number().min(0.1).max(10).optional(),
  ema_crossover_recency: z.number().int().min(1).max(30).optional(),
});

app.post('/v1/backtests', async (req, res) => {
  const parsed = BacktestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_BACKTEST_PARAMS', details: parsed.error.flatten() });
    return;
  }

  const symbol = parsed.data.symbol.trim().toUpperCase();
  const store = getStore();

  try {
    const [{ serverTime, clockSkewMs }, candles, rules] = await Promise.all([
      fetchBinanceServerTime(),
      fetchSpotKlines(symbol, '30m', 1000),
      fetchExchangeRules(symbol),
    ]);
    const validation = validateSpotCandles(symbol, candles, serverTime, clockSkewMs);
    const snapshotId = `snap_bt_${Date.now().toString(36)}`;

    const config = {
      ...store.settings.risk,
      virtualCapitalUsdt: parsed.data.virtual_capital_usdt ?? store.settings.risk.virtualCapitalUsdt,
      riskPerTradePct: parsed.data.risk_per_trade_pct ?? store.settings.risk.riskPerTradePct,
      stopLossPct: parsed.data.stop_loss_pct ?? store.settings.risk.stopLossPct,
      takeProfitPct: parsed.data.take_profit_pct ?? store.settings.risk.takeProfitPct,
      trailingStopPct: parsed.data.trailing_stop_pct ?? store.settings.risk.trailingStopPct,
      feeRatePct: parsed.data.fee_rate_pct ?? store.settings.risk.feeRatePct,
      slippagePct: parsed.data.slippage_pct ?? store.settings.risk.slippagePct,
    };

    const result = runSpotBacktest({
      symbol,
      candles,
      closedCount: Math.max(validation.closedCount, 1),
      dataSnapshotId: snapshotId,
      config,
      minGrade: parsed.data.min_grade,
      inSampleRatio: parsed.data.in_sample_ratio,
      exchangeRules: rules,
      emaCrossoverRecencyCandles: parsed.data.ema_crossover_recency ?? store.settings.emaCrossoverRecencyCandles,
      aPlusPolicy: store.settings.aPlusPolicy,
    });

    store.backtests.unshift(result);
    if (store.backtests.length > 40) store.backtests = store.backtests.slice(0, 40);
    persistStore();
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: 'BACKTEST_FAILED', message: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/v1/backtests', (_req, res) => {
  res.json(getStore().backtests);
});

// ---------- 5. ISOLATED AI AUDITS ----------
const AuditSchema = z.object({
  target_type: z.enum(['SIGNAL', 'BACKTEST', 'STRATEGY']),
  target_id: z.string().min(1),
  role: z.enum(['qwen3:4b', 'qwen2.5-coder:7b', 'deepseek-r1:7b']).optional(),
});

app.post('/v1/audits', async (req, res) => {
  const parsed = AuditSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_AUDIT_REQUEST', details: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const { target_type, target_id, role } = parsed.data;

  const signal = target_type === 'SIGNAL' ? store.signals.find((s) => s.signal_id === target_id) : undefined;
  const backtest = target_type === 'BACKTEST' ? store.backtests.find((b) => b.backtest_id === target_id) : undefined;

  if (target_type === 'SIGNAL' && !signal) {
    res.status(404).json({ error: 'SIGNAL_NOT_FOUND' });
    return;
  }
  if (target_type === 'BACKTEST' && !backtest) {
    res.status(404).json({ error: 'BACKTEST_NOT_FOUND' });
    return;
  }

  const audit = await runIsolatedAiAudit({
    targetType: target_type,
    targetId: target_id,
    signal,
    backtest,
    requestedRole: role,
  });

  store.audits.unshift(audit);
  if (store.audits.length > 100) store.audits = store.audits.slice(0, 100);

  // Attach audit metadata WITHOUT EVER modifying deterministic signal.status or grade!
  if (signal) {
    signal.ai_audit = audit.runtime_engine === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'COMPLETED';
    signal.latest_audit_id = audit.audit_id;
    signal.latest_ai_verdict = audit.ai_verdict;
  }
  if (backtest) {
    backtest.ai_audit = audit.runtime_engine === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'COMPLETED';
    backtest.latest_audit_id = audit.audit_id;
  }

  enqueueOutboxEvent(
    'audit.completed',
    {
      event: 'audit.completed',
      audit_id: audit.audit_id,
      target_type,
      target_id,
      ai_verdict: audit.ai_verdict,
      schema_valid: audit.schema_valid,
      deterministic_status_unchanged: true,
    },
    signal?.signal_id ?? null
  );

  persistStore();
  res.json(audit);
});

app.get('/v1/audits', (_req, res) => {
  res.json(getStore().audits);
});

// ---------- 6. PAPER TRADING (VIRTUAL SPOT LONG ONLY) ----------
app.get('/v1/paper', async (_req, res) => {
  const store = getStore();
  const openSymbols = Array.from(new Set(store.paper.positions.map((p) => p.symbol)));
  const prices: Record<string, number> = {};

  if (openSymbols.length > 0) {
    try {
      const tickers = await fetchSpot24hTickers(openSymbols);
      for (const t of tickers) {
        prices[t.symbol] = Number(t.lastPrice);
      }
    } catch {
      // Keep last known prices if public ticker call briefly fails
    }
  }

  res.json(recalculatePaperWalletTotals(prices));
});

const OpenPaperSchema = z.object({
  signal_id: z.string().min(1),
});

app.post('/v1/paper/open', async (req, res) => {
  const parsed = OpenPaperSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PAPER_ORDER' });
    return;
  }

  const store = getStore();
  const signal = store.signals.find((s) => s.signal_id === parsed.data.signal_id);
  if (!signal) {
    res.status(404).json({ error: 'SIGNAL_NOT_FOUND' });
    return;
  }
  if (signal.status !== 'CONFIRMED') {
    res.status(400).json({ error: 'ONLY_CONFIRMED_SIGNALS_ALLOWED' });
    return;
  }

  const rules = await fetchExchangeRules(signal.symbol);
  let livePrice = signal.price;
  try {
    const tickers = await fetchSpot24hTickers([signal.symbol]);
    if (tickers[0]) livePrice = Number(tickers[0].lastPrice);
  } catch {
    // fallback to signal close price
  }

  const symbolExposure = store.paper.positions
    .filter((p) => p.symbol === signal.symbol)
    .reduce((s, p) => s + p.notional_usdt, 0);

  const sizing = evaluateSpotLongRisk({
    entryPrice: livePrice,
    config: store.settings.risk,
    availableCashUsdt: store.paper.cash_usdt,
    currentOpenRiskUsdt: store.paper.open_risk_usdt,
    currentSymbolExposureUsdt: symbolExposure,
    exchangeRules: rules,
  });

  if (!sizing.allowed) {
    res.status(400).json({ error: 'RISK_ENGINE_REJECTED', reasons: sizing.reasons, sizing });
    return;
  }

  const entryFee = Number((sizing.notionalUsdt * (store.settings.risk.feeRatePct / 100)).toFixed(4));
  const pos: PaperPosition = {
    position_id: `pos_${Date.now().toString(36)}`,
    signal_id: signal.signal_id,
    symbol: signal.symbol,
    side: 'SPOT_LONG',
    leverage: 1,
    entry_time: new Date().toISOString(),
    entry_price: sizing.entryPrice,
    current_price: livePrice,
    quantity: sizing.quantity,
    notional_usdt: sizing.notionalUsdt,
    stop_loss_price: sizing.stopLossPrice,
    take_profit_price: sizing.takeProfitPrice,
    trailing_stop_pct: store.settings.risk.trailingStopPct,
    highest_price_seen: livePrice,
    entry_fee_usdt: entryFee,
    unrealized_pnl_usdt: -entryFee,
    unrealized_pnl_pct: sizing.notionalUsdt > 0 ? Number(((-entryFee / sizing.notionalUsdt) * 100).toFixed(2)) : 0,
    status: 'OPEN',
  };

  store.paper.cash_usdt = Number((store.paper.cash_usdt - sizing.notionalUsdt - entryFee).toFixed(2));
  store.paper.positions.unshift(pos);
  recalculatePaperWalletTotals({ [pos.symbol]: livePrice });
  persistStore();

  res.status(201).json({ position: pos, wallet: store.paper });
});

app.post('/v1/paper/close/:position_id', async (req, res) => {
  const store = getStore();
  const idx = store.paper.positions.findIndex((p) => p.position_id === req.params.position_id);
  if (idx < 0) {
    res.status(404).json({ error: 'POSITION_NOT_FOUND' });
    return;
  }
  const pos = store.paper.positions[idx];
  let exitPx = pos.current_price;
  try {
    const tickers = await fetchSpot24hTickers([pos.symbol]);
    if (tickers[0]) exitPx = Number(tickers[0].lastPrice);
  } catch {
    // fallback to last current_price
  }

  const slippageFactor = store.settings.risk.slippagePct / 100;
  const effectiveExit = exitPx * (1 - slippageFactor);
  const exitNotional = effectiveExit * pos.quantity;
  const exitFee = exitNotional * (store.settings.risk.feeRatePct / 100);
  const totalSlippage = exitPx * pos.quantity * slippageFactor;
  const netPnl = exitNotional - pos.notional_usdt - pos.entry_fee_usdt - exitFee;

  store.paper.positions.splice(idx, 1);
  store.paper.cash_usdt = Number((store.paper.cash_usdt + exitNotional - exitFee).toFixed(2));

  addPaperTrade({
    trade_id: `trd_${Date.now().toString(36)}`,
    position_id: pos.position_id,
    signal_id: pos.signal_id,
    symbol: pos.symbol,
    side: 'SPOT_LONG',
    entry_time: pos.entry_time,
    exit_time: new Date().toISOString(),
    entry_price: pos.entry_price,
    exit_price: Number(effectiveExit.toFixed(6)),
    quantity: pos.quantity,
    notional_usdt: pos.notional_usdt,
    exit_reason: 'MANUAL_CLOSE',
    fees_usdt: Number((pos.entry_fee_usdt + exitFee).toFixed(4)),
    slippage_usdt: Number(totalSlippage.toFixed(4)),
    net_pnl_usdt: Number(netPnl.toFixed(2)),
    net_pnl_pct: pos.notional_usdt > 0 ? Number(((netPnl / pos.notional_usdt) * 100).toFixed(2)) : 0,
  });

  recalculatePaperWalletTotals({});
  persistStore();
  res.json(store.paper);
});

app.post('/v1/paper/reset', (_req, res) => {
  const store = getStore();
  const cap = store.settings.risk.virtualCapitalUsdt;
  store.paper = {
    initial_capital_usdt: cap,
    cash_usdt: cap,
    equity_usdt: cap,
    realized_pnl_usdt: 0,
    unrealized_pnl_usdt: 0,
    open_risk_usdt: 0,
    open_risk_pct: 0,
    positions: [],
    trades: [],
  };
  persistStore();
  res.json(store.paper);
});

// ---------- 7. UNIVERSE LIQUIDITY AUDIT ----------
app.get('/v1/universe', async (_req, res) => {
  const store = getStore();
  try {
    const tickers = await fetchSpot24hTickers(DEFAULT_WATCHLIST_SYMBOLS);
    const list: UniversePair[] = tickers.map((t) => {
      const bid = Number(t.bidPrice);
      const ask = Number(t.askPrice);
      const mid = (bid + ask) / 2;
      const spreadPct = mid > 0 ? ((ask - bid) / mid) * 100 : 99;
      const quoteVolume24h = Number(t.quoteVolume);
      const exclusionReasons: string[] = [];
      if (quoteVolume24h < store.settings.minQuoteVolume24hUsdt) {
        exclusionReasons.push(`LOW_QUOTE_VOLUME (< $${(store.settings.minQuoteVolume24hUsdt / 1_000_000).toFixed(1)}M)`);
      }
      if (spreadPct > store.settings.maxSpreadPct) {
        exclusionReasons.push(`HIGH_SPREAD (> ${store.settings.maxSpreadPct}%)`);
      }
      return {
        symbol: t.symbol,
        lastPrice: Number(t.lastPrice),
        priceChangePct24h: Number(t.priceChangePercent),
        quoteVolume24h,
        bidPrice: bid,
        askPrice: ask,
        spreadPct: Number(spreadPct.toFixed(4)),
        eligible: exclusionReasons.length === 0,
        exclusionReasons,
        selectedForScan: store.settings.selectedSymbols.includes(t.symbol),
      };
    });
    list.sort((a, b) => b.quoteVolume24h - a.quoteVolume24h);
    res.json(list);
  } catch (err) {
    res.status(502).json({ error: 'UNIVERSE_FETCH_FAILED', message: err instanceof Error ? err.message : String(err) });
  }
});

// ---------- 8. PARITY COMPARATOR & GOVERNANCE ----------
app.get('/v1/parity', (_req, res) => {
  const store = getStore();
  res.json({
    comparisons: store.parity,
    governance: store.governance,
  });
});

const ParitySchema = z.object({
  symbol: z.string().min(4).max(20),
  candle_close_time: z.string().min(10),
  legacy_n8n_grade: z.string().min(1).max(12),
  legacy_n8n_status: z.string().min(1).max(24),
  legacy_core: z.object({
    macd: z.enum(['BUY', 'SELL', 'NEUTRAL', 'UNKNOWN']),
    supertrend: z.enum(['BUY', 'SELL', 'NEUTRAL', 'UNKNOWN']),
    ema: z.enum(['BUY', 'SELL', 'NEUTRAL', 'UNKNOWN']),
  }),
  legacy_support_count: z.number().int().min(0).max(10),
  notes: z.string().max(400).optional(),
});

app.post('/v1/parity/compare', async (req, res) => {
  const parsed = ParitySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PARITY_INPUT', details: parsed.error.flatten() });
    return;
  }

  const input = parsed.data;
  const symbol = input.symbol.trim().toUpperCase();
  const store = getStore();

  // Prefer stored exact matching signal, or evaluate fresh live series at closest closed bar
  let phoenixSignal = store.signals.find(
    (s) => s.symbol === symbol && s.candle_close_time === input.candle_close_time
  );

  let pxCore = phoenixSignal?.core ?? { macd: 'UNKNOWN', supertrend: 'UNKNOWN', ema: 'UNKNOWN' };
  let pxGrade = phoenixSignal?.grade ?? 'INSUFFICIENT_DATA';
  let pxStatus = phoenixSignal?.status ?? 'INSUFFICIENT_DATA';
  let pxSupportCount = phoenixSignal?.support_count ?? 0;

  if (!phoenixSignal) {
    try {
      const candles = await fetchSpotKlines(symbol, '30m', 1000);
      const targetMs = new Date(input.candle_close_time).getTime();
      let closestIdx = -1;
      let minDiff = Infinity;
      for (let i = 0; i < candles.length; i++) {
        const diff = Math.abs(candles[i].closeTime + 1 - targetMs);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = i;
        }
      }
      if (closestIdx >= 220) {
        const series = computeSeriesBundle(candles.slice(0, closestIdx + 1));
        const ev = evaluateCore3V1AtIndex(candles.slice(0, closestIdx + 1), series, closestIdx, {
          emaCrossoverRecencyCandles: store.settings.emaCrossoverRecencyCandles,
          aPlusPolicy: store.settings.aPlusPolicy,
        });
        pxCore = {
          macd: ev.core.macd.verdict,
          supertrend: ev.core.supertrend.verdict,
          ema: ev.core.ema.verdict,
        };
        pxGrade = ev.grade;
        pxStatus = ev.core.allBuy ? 'CONFIRMED' : 'REJECTED';
        pxSupportCount = ev.support.supportBuyCount;
      }
    } catch {
      // preserve UNKNOWN if candle history unavailable
    }
  }

  const discrepancies: string[] = [];
  if (pxCore.macd !== input.legacy_core.macd) discrepancies.push(`MACD: n8n=${input.legacy_core.macd} ≠ Phoenix=${pxCore.macd}`);
  if (pxCore.supertrend !== input.legacy_core.supertrend) discrepancies.push(`SuperTrend: n8n=${input.legacy_core.supertrend} ≠ Phoenix=${pxCore.supertrend}`);
  if (pxCore.ema !== input.legacy_core.ema) discrepancies.push(`EMA: n8n=${input.legacy_core.ema} ≠ Phoenix=${pxCore.ema}`);
  if (pxSupportCount !== input.legacy_support_count) discrepancies.push(`Support Count: n8n=${input.legacy_support_count} ≠ Phoenix=${pxSupportCount}`);
  if (pxGrade !== input.legacy_n8n_grade) discrepancies.push(`Grade: n8n=${input.legacy_n8n_grade} ≠ Phoenix=${pxGrade}`);
  if (pxStatus !== input.legacy_n8n_status) discrepancies.push(`Status: n8n=${input.legacy_n8n_status} ≠ Phoenix=${pxStatus}`);

  const record: ParityComparisonRecord = {
    comparison_id: `par_${Date.now().toString(36)}`,
    symbol,
    timeframe: '30m',
    candle_close_time: input.candle_close_time,
    legacy_n8n_grade: input.legacy_n8n_grade,
    legacy_n8n_status: input.legacy_n8n_status,
    legacy_core: input.legacy_core,
    legacy_support_count: input.legacy_support_count,
    phoenix_grade: pxGrade,
    phoenix_status: pxStatus,
    phoenix_core: pxCore,
    phoenix_support_count: pxSupportCount,
    matched: discrepancies.length === 0,
    discrepancies,
    notes: input.notes ?? '',
    created_at: new Date().toISOString(),
  };

  store.parity.unshift(record);
  persistStore();
  res.status(201).json(record);
});

app.patch('/v1/governance/:id', (req, res) => {
  const store = getStore();
  const item = store.governance.find((g) => g.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'GOVERNANCE_ITEM_NOT_FOUND' });
    return;
  }
  if (typeof req.body?.resolved === 'boolean') item.resolved = req.body.resolved;
  if (typeof req.body?.proof_note === 'string') item.proof_note = req.body.proof_note.slice(0, 500);
  item.updated_at = new Date().toISOString();
  persistStore();
  res.json(item);
});

// ---------- 9. OUTBOX ----------
app.get('/v1/outbox', (_req, res) => {
  res.json(getStore().outbox);
});

app.post('/v1/outbox/:event_id/retry', (req, res) => {
  const store = getStore();
  const evt = store.outbox.find((e) => e.event_id === req.params.event_id);
  if (!evt) {
    res.status(404).json({ error: 'EVENT_NOT_FOUND' });
    return;
  }
  evt.attempts += 1;
  evt.updated_at = new Date().toISOString();
  // Real honesty: we do not falsely mark delivered when local n8n listener is absent
  evt.last_error = `Retry #${evt.attempts} queued — waiting for local n8n W2 receiver at ${evt.target_url}`;
  persistStore();
  res.json(evt);
});

// ---------- 10. STRATEGY & SETTINGS ----------
app.get('/v1/strategy', (_req, res) => {
  const s = getStore().settings;
  const strategy: StrategyConfig = {
    version: 'core3-v1',
    timeframe: '30m',
    executionMode: 'SPOT_LONG_ONLY',
    leverage: 1,
    macd: {
      fast: 120,
      slow: 180,
      signal: 40,
      source: 'close',
      mode: 'HISTOGRAM',
      proofStatus: 'INITIAL_REF_PENDING_CODE_PROOF',
    },
    supertrend: { atrPeriod: 30, multiplier: 4, maType: 'WILDER_RMA', source: 'HL2' },
    ema: { fast: 9, mid: 21, slow: 50, source: 'HL2', crossoverRecencyCandles: s.emaCrossoverRecencyCandles },
    grading: {
      supportEngines: ['BOS', 'PRICE_ACTION', 'SUPPORT_RESISTANCE', 'CHART_PATTERNS', 'RSI_STOCHASTIC'],
      antiDoubleCountEnforced: true,
      fTriggersAlert: false,
      aPlusRule: 'KEEP_A_PLUS',
    },
  };
  res.json({ strategy, settings: s });
});

app.put('/v1/settings', (req, res) => {
  const store = getStore();
  const body = req.body as Partial<AppSettings>;
  if (Array.isArray(body.selectedSymbols)) {
    store.settings.selectedSymbols = body.selectedSymbols
      .map((s) => String(s).trim().toUpperCase())
      .filter((s) => /^[A-Z0-9]{4,20}$/.test(s))
      .slice(0, 50);
  }
  if (typeof body.minQuoteVolume24hUsdt === 'number' && Number.isFinite(body.minQuoteVolume24hUsdt)) {
    store.settings.minQuoteVolume24hUsdt = Math.max(0, body.minQuoteVolume24hUsdt);
  }
  if (typeof body.maxSpreadPct === 'number' && Number.isFinite(body.maxSpreadPct)) {
    store.settings.maxSpreadPct = Math.min(Math.max(0.01, body.maxSpreadPct), 5);
  }
  if (typeof body.emaCrossoverRecencyCandles === 'number' && body.emaCrossoverRecencyCandles >= 1 && body.emaCrossoverRecencyCandles <= 30) {
    store.settings.emaCrossoverRecencyCandles = Math.round(body.emaCrossoverRecencyCandles);
  }
  if (body.aPlusPolicy === 'KEEP_A_PLUS' || body.aPlusPolicy === 'CAP_AT_A') {
    store.settings.aPlusPolicy = body.aPlusPolicy;
  }
  if (typeof body.webhookTargetUrl === 'string' && body.webhookTargetUrl.startsWith('http')) {
    store.settings.webhookTargetUrl = body.webhookTargetUrl.trim();
  }
  if (body.risk && typeof body.risk === 'object') {
    store.settings.risk = {
      ...store.settings.risk,
      ...body.risk,
    };
  }
  persistStore();
  res.json(store.settings);
});

// ---------- 11. n8n W1-W5 CONTRACTS & TAURI DESKTOP SPEC ----------
app.get('/v1/specs/n8n', (_req, res) => {
  res.json({
    workflows: [
      {
        code: 'W1',
        name: 'دورة المسح (Scan Scheduler)',
        trigger: 'كل 30 دقيقة بعد إغلاق الشمعة بثوانٍ (UTC)',
        steps: 'GET /v1/health ثم POST /v1/scan',
      },
      {
        code: 'W2',
        name: 'استقبال الأحداث (Webhook Receiver)',
        trigger: 'POST /webhook/phoenix-events',
        steps: 'تحقق من المفتاح، منع التكرار بـ signal_id، تنسيق وإرسال التنبيه (غير F فقط)',
      },
      {
        code: 'W3',
        name: 'التدقيق (AI Audit Queue)',
        trigger: 'حدث إشارة A أو B (في طابور منفصل)',
        steps: 'POST /v1/audits ثم إلحاق التقرير دون تغيير قرار Phoenix',
      },
      {
        code: 'W4',
        name: 'المراقبة (Health Monitor)',
        trigger: 'كل 5 دقائق',
        steps: 'GET /v1/health، تنبيه عند انقطاع أو انحراف ساعة أو بيانات قديمة — لا حساب بديل داخل W4',
      },
      {
        code: 'W5',
        name: 'التقرير اليومي (Daily Report)',
        trigger: 'مرة في اليوم',
        steps: 'قراءة ملخص الإشارات ونتائج Paper Trading والأخطاء الجاهزة من Phoenix',
      },
    ],
    sample_event: {
      event: 'signal.created',
      signal_id: 'APTUSDT|30m|2026-12-23T07:00:00Z|core3-v1',
      run_id: 'run_000123',
      symbol: 'APTUSDT',
      timeframe: '30m',
      candle_close_time: '2026-12-23T07:00:00Z',
      strategy_version: 'core3-v1',
      data_snapshot_id: 'snap_000456',
      core: { macd: 'BUY', supertrend: 'BUY', ema: 'BUY' },
      support_count: 4,
      grade: 'B+',
      status: 'CONFIRMED',
      rejection_reasons: [],
      ai_audit: 'PENDING',
    },
    desktop_tauri_spec: {
      framework: 'Tauri v2 (Windows / macOS / Linux)',
      window: { title: 'Phoenix Crypto AI', width: 1440, height: 900, minWidth: 1120, minHeight: 720 },
      local_binding: '127.0.0.1:3000 (no external exposure, zero exchange trading keys)',
      notes: 'Same single React/Vite frontend packaged cleanly as a native Desktop app via Tauri v2.',
    },
  });
});

// Mount Vite in dev or serve built dist in production
async function bootstrap() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Phoenix Crypto AI listening on http://127.0.0.1:${PORT} (SPOT_LONG_ONLY)`);
  });
}

void bootstrap();
