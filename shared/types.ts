export type IndicatorVerdict = 'BUY' | 'SELL' | 'NEUTRAL' | 'UNKNOWN';

export type SignalStatus = 'CONFIRMED' | 'REJECTED' | 'INSUFFICIENT_DATA';

export type AiAuditState = 'PENDING' | 'COMPLETED' | 'UNAVAILABLE';

export type AiVerdict = 'AI_AUDIT_PASS' | 'AI_AUDIT_REJECT' | 'INSUFFICIENT_DATA';

export type SignalGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D+' | 'D' | 'E+' | 'E' | 'F' | 'REJECTED';

export type RunStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED';

export type LocalAiModelRole = 'qwen3:4b' | 'qwen2.5-coder:7b' | 'deepseek-r1:7b';

export interface Candle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  quoteVolume: number;
  trades: number;
}

export interface DataValidationReport {
  symbol: string;
  timeframe: '30m';
  totalFetched: number;
  closedCount: number;
  formingDetected: boolean;
  referenceIndex: number;
  referenceCloseTime: string;
  binanceServerTime: string;
  clockSkewMs: number;
  gapCount: number;
  duplicateCount: number;
  invalidPriceCount: number;
  outlierJumpCount: number;
  outlierTimestamps: string[];
  valid: boolean;
  reasons: string[];
}

export interface IndicatorResult {
  name: string;
  key: string;
  verdict: IndicatorVerdict;
  valueLabel: string;
  details: Record<string, number | string | boolean | null>;
  isProvisionalParam?: boolean;
}

export interface CoreEvaluation {
  macd: IndicatorResult;
  supertrend: IndicatorResult;
  ema: IndicatorResult;
  allBuy: boolean;
}

export interface SupportEvaluation {
  bos: IndicatorResult;
  priceAction: IndicatorResult;
  supportResistance: IndicatorResult;
  chartPatterns: IndicatorResult;
  rsiStochastic: IndicatorResult; // Combined as single engine to prevent double-counting
  supportBuyCount: number;
  priceActionBonus: boolean;
}

export interface SignalRecord {
  signal_id: string; // UNIQUE: SYMBOL|30m|CLOSE_TIME_ISO|core3-v1
  run_id: string;
  symbol: string;
  timeframe: '30m';
  candle_close_time: string;
  strategy_version: string;
  data_snapshot_id: string;
  execution_mode: 'SPOT_LONG_ONLY';
  leverage: 1;
  price: number;
  core: {
    macd: IndicatorVerdict;
    supertrend: IndicatorVerdict;
    ema: IndicatorVerdict;
  };
  core_details: CoreEvaluation;
  support_details: SupportEvaluation;
  support_count: number;
  grade: SignalGrade;
  alert_eligible: boolean;
  status: SignalStatus;
  rejection_reasons: string[];
  ai_audit: AiAuditState;
  latest_audit_id: string | null;
  latest_ai_verdict: AiVerdict | null;
  validation: DataValidationReport;
  risk_preview: RiskSizingResult | null;
  data_source: 'BINANCE_SPOT_PUBLIC_LIVE';
  created_at: string;
}

export interface ScanExcludedPair {
  symbol: string;
  reasons: string[];
}

export interface ScanRun {
  run_id: string;
  status: RunStatus;
  strategy_version: string;
  timeframe: '30m';
  requested_symbols: string[];
  scanned_count: number;
  confirmed_count: number;
  rejected_count: number;
  insufficient_count: number;
  excluded_pairs: ScanExcludedPair[];
  signal_ids: string[];
  data_snapshot_id: string;
  clock_skew_ms: number;
  started_at: string;
  finished_at: string | null;
  error_message: string | null;
}

export interface AiAuditRecord {
  audit_id: string;
  target_type: 'SIGNAL' | 'BACKTEST' | 'STRATEGY';
  target_id: string;
  symbol: string | null;
  ollama_policy_role: LocalAiModelRole;
  runtime_engine: string;
  ai_verdict: AiVerdict;
  summary: string;
  concerns: string[];
  evidence_fields: string[];
  invalid_evidence_fields: string[];
  schema_valid: boolean;
  deterministic_status_unchanged: boolean;
  duration_ms: number;
  error_message: string | null;
  created_at: string;
}

export interface ExchangeSymbolRules {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  minQty: number;
  stepSize: number;
  tickSize: number;
  minNotional: number;
}

export interface RiskConfig {
  virtualCapitalUsdt: number;
  riskPerTradePct: number;
  maxTotalOpenRiskPct: number;
  maxSingleSymbolExposurePct: number;
  stopLossPct: number;
  takeProfitPct: number;
  trailingStopPct: number;
  feeRatePct: number;
  slippagePct: number;
}

export interface RiskSizingResult {
  allowed: boolean;
  reasons: string[];
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  quantity: number;
  notionalUsdt: number;
  riskAmountUsdt: number;
  estimatedFeesUsdt: number;
  estimatedSlippageUsdt: number;
  exposurePct: number;
  riskRewardRatio: number;
  exchangeRules: ExchangeSymbolRules | null;
}

export interface PaperPosition {
  position_id: string;
  signal_id: string;
  symbol: string;
  side: 'SPOT_LONG';
  leverage: 1;
  entry_time: string;
  entry_price: number;
  current_price: number;
  quantity: number;
  notional_usdt: number;
  stop_loss_price: number;
  take_profit_price: number;
  trailing_stop_pct: number;
  highest_price_seen: number;
  entry_fee_usdt: number;
  unrealized_pnl_usdt: number;
  unrealized_pnl_pct: number;
  status: 'OPEN';
}

export interface PaperTrade {
  trade_id: string;
  position_id: string;
  signal_id: string;
  symbol: string;
  side: 'SPOT_LONG';
  entry_time: string;
  exit_time: string;
  entry_price: number;
  exit_price: number;
  quantity: number;
  notional_usdt: number;
  exit_reason: 'MANUAL_CLOSE' | 'STOP_LOSS' | 'TAKE_PROFIT' | 'TRAILING_STOP';
  fees_usdt: number;
  slippage_usdt: number;
  net_pnl_usdt: number;
  net_pnl_pct: number;
}

export interface PaperWallet {
  initial_capital_usdt: number;
  cash_usdt: number;
  equity_usdt: number;
  realized_pnl_usdt: number;
  unrealized_pnl_usdt: number;
  open_risk_usdt: number;
  open_risk_pct: number;
  positions: PaperPosition[];
  trades: PaperTrade[];
}

export interface BacktestTrade {
  symbol: string;
  entry_time: string;
  exit_time: string;
  entry_price: number;
  exit_price: number;
  grade: SignalGrade;
  support_count: number;
  quantity: number;
  notional_usdt: number;
  exit_reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'TRAILING_STOP' | 'END_OF_SERIES';
  fees_usdt: number;
  slippage_usdt: number;
  net_pnl_usdt: number;
  net_pnl_pct: number;
  segment: 'IN_SAMPLE' | 'OUT_OF_SAMPLE';
}

export interface BacktestResult {
  backtest_id: string;
  symbol: string;
  timeframe: '30m';
  strategy_version: string;
  data_snapshot_id: string;
  candles_evaluated: number;
  in_sample_ratio: number;
  config: RiskConfig;
  min_grade: 'A' | 'B' | 'C' | 'D' | 'E';
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate_pct: number;
  total_return_usdt: number;
  total_return_pct: number;
  in_sample_return_pct: number;
  out_of_sample_return_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  total_fees_usdt: number;
  total_slippage_usdt: number;
  expectancy_usdt: number;
  equity_curve: Array<{ time: string; equity: number; drawdownPct: number; segment: 'IN_SAMPLE' | 'OUT_OF_SAMPLE' }>;
  trades: BacktestTrade[];
  ai_audit: AiAuditState;
  latest_audit_id: string | null;
  created_at: string;
}

export interface OutboxEvent {
  event_id: string;
  event_type: 'signal.created' | 'audit.completed' | 'scan.completed' | 'system.error';
  signal_id: string | null;
  target_url: string;
  status: 'DELIVERED' | 'PENDING_RETRY' | 'FAILED';
  attempts: number;
  last_error: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ParityComparisonRecord {
  comparison_id: string;
  symbol: string;
  timeframe: '30m';
  candle_close_time: string;
  legacy_n8n_grade: string;
  legacy_n8n_status: string;
  legacy_core: { macd: string; supertrend: string; ema: string };
  legacy_support_count: number;
  phoenix_grade: string;
  phoenix_status: string;
  phoenix_core: { macd: string; supertrend: string; ema: string };
  phoenix_support_count: number;
  matched: boolean;
  discrepancies: string[];
  notes: string;
  created_at: string;
}

export interface GovernanceItem {
  id: string;
  title_ar: string;
  title_en: string;
  description_ar: string;
  resolved: boolean;
  proof_note: string;
  category: 'STRATEGY' | 'RISK' | 'CONTRACT';
  updated_at: string;
}

export interface UniversePair {
  symbol: string;
  lastPrice: number;
  priceChangePct24h: number;
  quoteVolume24h: number;
  bidPrice: number;
  askPrice: number;
  spreadPct: number;
  eligible: boolean;
  exclusionReasons: string[];
  selectedForScan: boolean;
}

export interface ChartPayload {
  symbol: string;
  timeframe: '30m';
  candles: Array<{
    openTime: number;
    closeTime: number;
    timeLabel: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    isForming: boolean;
    ema9: number | null;
    ema21: number | null;
    ema50: number | null;
    supertrend: number | null;
    supertrendDir: 'UP' | 'DOWN' | null;
    macdHist: number | null;
    macdLine: number | null;
    macdSignal: number | null;
  }>;
  referenceIndex: number;
  signal: SignalRecord | null;
}

export interface StrategyConfig {
  version: 'core3-v1';
  timeframe: '30m';
  executionMode: 'SPOT_LONG_ONLY';
  leverage: 1;
  macd: { fast: 120; slow: 180; signal: 40; source: 'close'; mode: 'HISTOGRAM'; proofStatus: 'INITIAL_REF_PENDING_CODE_PROOF' };
  supertrend: { atrPeriod: 30; multiplier: 4; maType: 'WILDER_RMA'; source: 'HL2' };
  ema: { fast: 9; mid: 21; slow: 50; source: 'HL2'; crossoverRecencyCandles: number };
  grading: {
    supportEngines: ['BOS', 'PRICE_ACTION', 'SUPPORT_RESISTANCE', 'CHART_PATTERNS', 'RSI_STOCHASTIC'];
    antiDoubleCountEnforced: true;
    fTriggersAlert: false;
    aPlusRule: 'KEEP_A_PLUS';
  };
}

export interface HealthPayload {
  status: 'OK' | 'DEGRADED';
  engine: 'Phoenix Crypto AI';
  strategy_version: 'core3-v1';
  execution_mode: 'SPOT_LONG_ONLY';
  binance_reachable: boolean;
  binance_endpoint: string;
  binance_server_time: string | null;
  clock_skew_ms: number | null;
  ai_gateway_configured: boolean;
  ai_gateway_mode: 'SERVER_GEMINI_ISOLATED' | 'UNAVAILABLE';
  local_ollama_status: 'NOT_CONNECTED_IN_HOSTED_ENV';
  outbox_pending: number;
  signals_stored: number;
  runs_stored: number;
  api_key_fingerprint: string;
  uptime_seconds: number;
}

export interface AppSettings {
  minQuoteVolume24hUsdt: number;
  maxSpreadPct: number;
  selectedSymbols: string[];
  webhookTargetUrl: string;
  emaCrossoverRecencyCandles: number;
  aPlusPolicy: 'KEEP_A_PLUS' | 'CAP_AT_A';
  risk: RiskConfig;
}
