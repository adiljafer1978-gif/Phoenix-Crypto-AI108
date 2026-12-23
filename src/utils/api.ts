import type {
  AiAuditRecord,
  AppSettings,
  BacktestResult,
  ChartPayload,
  GovernanceItem,
  HealthPayload,
  LocalAiModelRole,
  OutboxEvent,
  PaperWallet,
  ParityComparisonRecord,
  ScanRun,
  SignalRecord,
  StrategyConfig,
  UniversePair,
} from '../../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (body as { message?: string; error?: string; reasons?: string[] }).message
      || (body as { reasons?: string[] }).reasons?.join('، ')
      || (body as { error?: string }).error
      || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return body as T;
}

export const phoenixApi = {
  getHealth: () => requestJson<HealthPayload>('/v1/health'),
  startScan: (symbols?: string[]) =>
    requestJson<{ run_id: string; status: string; data_snapshot_id: string; requested_count: number }>('/v1/scan', {
      method: 'POST',
      body: JSON.stringify({ symbols }),
    }),
  getRuns: () => requestJson<ScanRun[]>('/v1/runs'),
  getRun: (runId: string) => requestJson<{ run: ScanRun; signals: SignalRecord[] }>(`/v1/runs/${encodeURIComponent(runId)}`),
  getSignals: () => requestJson<SignalRecord[]>('/v1/signals'),
  getChart: (symbol: string) => requestJson<ChartPayload>(`/v1/chart/${encodeURIComponent(symbol)}`),
  runBacktest: (payload: {
    symbol: string;
    min_grade: 'A' | 'B' | 'C' | 'D' | 'E';
    in_sample_ratio: number;
    stop_loss_pct: number;
    take_profit_pct: number;
    trailing_stop_pct: number;
    fee_rate_pct: number;
    slippage_pct: number;
    virtual_capital_usdt: number;
    risk_per_trade_pct: number;
    ema_crossover_recency: number;
  }) =>
    requestJson<BacktestResult>('/v1/backtests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBacktests: () => requestJson<BacktestResult[]>('/v1/backtests'),
  runAudit: (payload: { target_type: 'SIGNAL' | 'BACKTEST' | 'STRATEGY'; target_id: string; role?: LocalAiModelRole }) =>
    requestJson<AiAuditRecord>('/v1/audits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAudits: () => requestJson<AiAuditRecord[]>('/v1/audits'),
  getPaper: () => requestJson<PaperWallet>('/v1/paper'),
  openPaperPosition: (signal_id: string) =>
    requestJson<{ position: unknown; wallet: PaperWallet }>('/v1/paper/open', {
      method: 'POST',
      body: JSON.stringify({ signal_id }),
    }),
  closePaperPosition: (positionId: string) =>
    requestJson<PaperWallet>(`/v1/paper/close/${encodeURIComponent(positionId)}`, { method: 'POST' }),
  resetPaperWallet: () => requestJson<PaperWallet>('/v1/paper/reset', { method: 'POST' }),
  getUniverse: () => requestJson<UniversePair[]>('/v1/universe'),
  getParity: () => requestJson<{ comparisons: ParityComparisonRecord[]; governance: GovernanceItem[] }>('/v1/parity'),
  submitParityCompare: (payload: {
    symbol: string;
    candle_close_time: string;
    legacy_n8n_grade: string;
    legacy_n8n_status: string;
    legacy_core: { macd: string; supertrend: string; ema: string };
    legacy_support_count: number;
    notes?: string;
  }) =>
    requestJson<ParityComparisonRecord>('/v1/parity/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateGovernance: (id: string, payload: { resolved?: boolean; proof_note?: string }) =>
    requestJson<GovernanceItem>(`/v1/governance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getOutbox: () => requestJson<OutboxEvent[]>('/v1/outbox'),
  retryOutbox: (eventId: string) =>
    requestJson<OutboxEvent>(`/v1/outbox/${encodeURIComponent(eventId)}/retry`, { method: 'POST' }),
  getStrategy: () => requestJson<{ strategy: StrategyConfig; settings: AppSettings }>('/v1/strategy'),
  updateSettings: (settings: Partial<AppSettings>) =>
    requestJson<AppSettings>('/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  getSpecs: () =>
    requestJson<{
      workflows: Array<{ code: string; name: string; trigger: string; steps: string }>;
      sample_event: Record<string, unknown>;
      desktop_tauri_spec: {
        framework: string;
        window: { title: string; width: number; height: number; minWidth: number; minHeight: number };
        local_binding: string;
        notes: string;
      };
    }>('/v1/specs/n8n'),
};
