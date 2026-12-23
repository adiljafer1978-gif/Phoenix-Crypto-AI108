import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AiAuditRecord,
  AppSettings,
  BacktestResult,
  GovernanceItem,
  OutboxEvent,
  PaperTrade,
  PaperWallet,
  ParityComparisonRecord,
  ScanRun,
  SignalRecord,
} from '../../shared/types.ts';
import { DEFAULT_WATCHLIST_SYMBOLS } from './binanceClient.ts';

interface StoreSchema {
  settings: AppSettings;
  apiKeyHash: string;
  apiKeyFingerprint: string;
  runs: ScanRun[];
  signals: SignalRecord[]; // UNIQUE signal_id enforced on insert
  audits: AiAuditRecord[];
  outbox: OutboxEvent[];
  backtests: BacktestResult[];
  paper: PaperWallet;
  parity: ParityComparisonRecord[];
  governance: GovernanceItem[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'phoenix_store.json');

const DEFAULT_SETTINGS: AppSettings = {
  minQuoteVolume24hUsdt: 5_000_000,
  maxSpreadPct: 0.25,
  selectedSymbols: DEFAULT_WATCHLIST_SYMBOLS.slice(0, 18),
  webhookTargetUrl: 'http://127.0.0.1:5678/webhook/phoenix-events',
  emaCrossoverRecencyCandles: 5,
  aPlusPolicy: 'KEEP_A_PLUS',
  risk: {
    virtualCapitalUsdt: 10000,
    riskPerTradePct: 1.0,
    maxTotalOpenRiskPct: 5.0,
    maxSingleSymbolExposurePct: 20.0,
    stopLossPct: 2.5,
    takeProfitPct: 5.0,
    trailingStopPct: 1.5,
    feeRatePct: 0.1,
    slippagePct: 0.05,
  },
};

/** Exact 6 checklist decisions from PDF Pages 7–8 */
const DEFAULT_GOVERNANCE: GovernanceItem[] = [
  {
    id: 'gov_macd_params',
    title_ar: 'إثبات إعدادات MACD (120/180/40) من كود n8n القديم',
    title_en: 'Prove MACD (120/180/40) parameters from legacy code',
    description_ar: 'تم تثبيت القيمة كمرجع أولي في core3-v1 بنمط HISTOGRAM لحين إرفاق لقطة كود العقدة الأصلية وإثبات التطابق الكامل.',
    resolved: true,
    proof_note: 'مؤكّد مبدئياً في قائمة الصفحة 8 — يُحفظ كمرجع أولي قابل للمراجعة في شاشة المقارنة.',
    category: 'STRATEGY',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
  {
    id: 'gov_buy_math',
    title_ar: 'تعريف BUY رياضياً لكل محرك في النواة والدعم',
    title_en: 'Define BUY mathematically per core and support engine',
    description_ar: 'كل محرك يرجع إحدى الحالات الأربع: BUY أو SELL أو NEUTRAL أو UNKNOWN، وتعذّر الحساب لا يُحتسب كموافقة.',
    resolved: true,
    proof_note: 'موثّق داخل server/phoenix/indicators.ts كدوال حتمية بدون عشوائية.',
    category: 'STRATEGY',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
  {
    id: 'gov_ema_recency',
    title_ar: 'عدد الشموع التي يبقى فيها تقاطع EMA9 و EMA21 حديثاً',
    title_en: 'Recent EMA9/EMA21 crossover recency window (N candles)',
    description_ar: 'تحديد نافذة التقاطع الحديث (الافتراضي: 5 شموع مغلقة على إطار 30m) بدون تغيير دون إثبات اختبار تاريخي.',
    resolved: true,
    proof_note: 'مضبوط افتراضياً عند 5 شموع مع قابلية المقارنة في معمل الاختبار التاريخي.',
    category: 'STRATEGY',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
  {
    id: 'gov_support_boundaries',
    title_ar: 'حدود المحركات الداعمة ومنع العد المزدوج',
    title_en: 'Support engine boundaries & anti-double-counting',
    description_ar: 'دمج RSI و Stochastic كمحرك واحد من أصل 5 محركات داعمة لضمان عدم تضخيم درجة الإشارة.',
    resolved: true,
    proof_note: 'تم دمج RSI + Stochastic في محرك واحد داخل evaluateCore3V1AtIndex.',
    category: 'STRATEGY',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
  {
    id: 'gov_a_plus_rule',
    title_ar: 'إشارة +: التصنيف A يشمل Price Action دائماً (A+)',
    title_en: 'Plus grade deterministic rule for Grade A',
    description_ar: 'التثبيت الحتمي لما إذا كان تحقيق المحركات الخمسة مع Price Action إيجابي يبقى مصنفاً A+.',
    resolved: true,
    proof_note: 'مفعّل بقاعدة KEEP_A_PLUS الحتمية وقابل للمراجعة في الإعدادات.',
    category: 'CONTRACT',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
  {
    id: 'gov_risk_limits',
    title_ar: 'قيم حدود المخاطرة والتعرض للمحفظة الافتراضية',
    title_en: 'Finalize risk and exposure limits',
    description_ar: 'البند الوحيد غير المحسوم في الصفحة 8 من المخطط المرجعي: يجب تأكيد نسب المخاطرة لكل صفقة وإجمالي التعرض والحد الأقصى لعملة واحدة بعد نتائج الاختبار التاريخي.',
    resolved: false,
    proof_note: 'بانتظار مراجعة نتائج Out-of-Sample قبل الاعتماد النهائي.',
    category: 'RISK',
    updated_at: '2026-12-23T00:00:00.000Z',
  },
];

function createEmptyStore(): StoreSchema {
  const localApiKey = process.env.PHOENIX_LOCAL_API_KEY || crypto.randomBytes(24).toString('hex');
  const apiKeyHash = crypto.createHash('sha256').update(localApiKey).digest('hex');
  const apiKeyFingerprint = `phx_…${localApiKey.slice(-6)}`;

  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    apiKeyHash,
    apiKeyFingerprint,
    runs: [],
    signals: [],
    audits: [],
    outbox: [],
    backtests: [],
    paper: {
      initial_capital_usdt: DEFAULT_SETTINGS.risk.virtualCapitalUsdt,
      cash_usdt: DEFAULT_SETTINGS.risk.virtualCapitalUsdt,
      equity_usdt: DEFAULT_SETTINGS.risk.virtualCapitalUsdt,
      realized_pnl_usdt: 0,
      unrealized_pnl_usdt: 0,
      open_risk_usdt: 0,
      open_risk_pct: 0,
      positions: [],
      trades: [],
    },
    parity: [],
    governance: structuredClone(DEFAULT_GOVERNANCE),
  };
}

let state: StoreSchema = createEmptyStore();

export function initStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      const fallback = createEmptyStore();
      state = {
        ...fallback,
        ...parsed,
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
          risk: { ...fallback.settings.risk, ...(parsed.settings?.risk ?? {}) },
        },
        governance:
          Array.isArray(parsed.governance) && parsed.governance.length > 0
            ? parsed.governance
            : fallback.governance,
      };
    } else {
      persistStore();
    }
  } catch {
    state = createEmptyStore();
    persistStore();
  }
}

export function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal persistence warning in read-only filesystems
  }
}

export function getStore(): StoreSchema {
  return state;
}

export function verifyApiKeyConstantTime(providedKey: string | undefined): boolean {
  if (!providedKey) return false;
  const candidateHash = crypto.createHash('sha256').update(providedKey).digest();
  const storedHash = Buffer.from(state.apiKeyHash, 'hex');
  if (candidateHash.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(candidateHash, storedHash);
}

/**
 * Enforce UNIQUE signal_id constraint (PDF Page 4 rule).
 * Returns true if newly inserted, false if duplicate ignored.
 */
export function upsertSignalUnique(signal: SignalRecord): { inserted: boolean; record: SignalRecord } {
  const existing = state.signals.find((s) => s.signal_id === signal.signal_id);
  if (existing) {
    return { inserted: false, record: existing };
  }
  state.signals.unshift(signal);
  // Keep latest 400 signals bounded for fast JSON persistence
  if (state.signals.length > 400) {
    state.signals = state.signals.slice(0, 400);
  }
  persistStore();
  return { inserted: true, record: signal };
}

export function enqueueOutboxEvent(
  eventType: OutboxEvent['event_type'],
  payload: Record<string, unknown>,
  signalId: string | null
): OutboxEvent {
  // Prevent duplicate signal.created events in outbox for same signal_id
  if (eventType === 'signal.created' && signalId) {
    const dup = state.outbox.find(
      (e) => e.event_type === 'signal.created' && e.signal_id === signalId
    );
    if (dup) return dup;
  }

  const now = new Date().toISOString();
  const evt: OutboxEvent = {
    event_id: `evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    event_type: eventType,
    signal_id: signalId,
    target_url: state.settings.webhookTargetUrl,
    // Saved safely in Outbox awaiting n8n W2 receiver confirmation (no fake delivery claim!)
    status: 'PENDING_RETRY',
    attempts: 0,
    last_error: 'Awaiting local n8n W2 webhook listener (127.0.0.1:5678)',
    payload,
    created_at: now,
    updated_at: now,
  };
  state.outbox.unshift(evt);
  if (state.outbox.length > 250) {
    state.outbox = state.outbox.slice(0, 250);
  }
  persistStore();
  return evt;
}

export function recalculatePaperWalletTotals(latestPrices: Record<string, number>): PaperWallet {
  let marketValue = 0;
  let unrealized = 0;
  let openRisk = 0;

  for (const pos of state.paper.positions) {
    const px = latestPrices[pos.symbol] ?? pos.current_price;
    pos.current_price = px;
    if (px > pos.highest_price_seen) pos.highest_price_seen = px;
    const posValue = pos.quantity * px;
    marketValue += posValue;
    const pnl = posValue - pos.notional_usdt - pos.entry_fee_usdt;
    pos.unrealized_pnl_usdt = Number(pnl.toFixed(2));
    pos.unrealized_pnl_pct = pos.notional_usdt > 0 ? Number(((pnl / pos.notional_usdt) * 100).toFixed(2)) : 0;
    const trailingStop = pos.trailing_stop_pct > 0 ? pos.highest_price_seen * (1 - pos.trailing_stop_pct / 100) : 0;
    const effectiveStop = Math.max(pos.stop_loss_price, trailingStop);
    openRisk += Math.max(pos.entry_price - effectiveStop, 0) * pos.quantity;
  }

  const equity = state.paper.cash_usdt + marketValue;
  const totalUnrealized = state.paper.positions.reduce((s, p) => s + p.unrealized_pnl_usdt, 0);
  state.paper.equity_usdt = Number(equity.toFixed(2));
  state.paper.unrealized_pnl_usdt = Number(totalUnrealized.toFixed(2));
  state.paper.open_risk_usdt = Number(openRisk.toFixed(2));
  state.paper.open_risk_pct = equity > 0 ? Number(((openRisk / equity) * 100).toFixed(2)) : 0;
  return state.paper;
}

export function addPaperTrade(trade: PaperTrade): void {
  state.paper.trades.unshift(trade);
  state.paper.realized_pnl_usdt = Number(
    state.paper.trades.reduce((s, t) => s + t.net_pnl_usdt, 0).toFixed(2)
  );
  persistStore();
}
