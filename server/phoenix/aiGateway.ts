import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type {
  AiAuditRecord,
  BacktestResult,
  LocalAiModelRole,
  SignalRecord,
} from '../../shared/types.ts';

/**
 * STRICTLY ISOLATED AI GATEWAY
 * -------------------------------------------------
 * Governance rules from Phoenix Crypto AI PDF (Pages 4-5):
 * 1. Receives ONLY pre-computed deterministic numeric JSON.
 * 2. Cannot compute indicators, cannot mutate strategy, cannot write to decision tables.
 * 3. Every cited field in `evidence_fields` is verified against the input payload.
 * 4. `AI_AUDIT_REJECT` is purely a warning for human review and NEVER alters `signal.status`.
 * 5. Missing API key or upstream failure cleanly returns `UNAVAILABLE` with real error details.
 */

const AuditResponseSchema = z.object({
  ai_verdict: z.enum(['AI_AUDIT_PASS', 'AI_AUDIT_REJECT', 'INSUFFICIENT_DATA']),
  summary: z.string().min(1),
  concerns: z.array(z.string()),
  evidence_fields: z.array(z.string()),
});

function collectPayloadKeys(obj: unknown, prefix = '', acc = new Set<string>()): Set<string> {
  if (obj === null || obj === undefined || typeof obj !== 'object') return acc;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    acc.add(path);
    acc.add(k);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      collectPayloadKeys(v, path, acc);
    }
  }
  return acc;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 8) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isAiGatewayConfigured(): boolean {
  return getGeminiClient() !== null;
}

function selectPolicyRole(targetType: 'SIGNAL' | 'BACKTEST' | 'STRATEGY', grade?: string): LocalAiModelRole {
  if (targetType === 'STRATEGY') return 'qwen2.5-coder:7b';
  if (targetType === 'BACKTEST') return 'deepseek-r1:7b';
  if (grade && grade.startsWith('A')) return 'deepseek-r1:7b';
  if (grade && grade.startsWith('B')) return 'deepseek-r1:7b';
  return 'qwen3:4b';
}

export async function runIsolatedAiAudit(params: {
  targetType: 'SIGNAL' | 'BACKTEST' | 'STRATEGY';
  targetId: string;
  signal?: SignalRecord;
  backtest?: BacktestResult;
  requestedRole?: LocalAiModelRole;
}): Promise<AiAuditRecord> {
  const start = Date.now();
  const grade = params.signal?.grade;
  const role = params.requestedRole ?? selectPolicyRole(params.targetType, grade);
  const symbol = params.signal?.symbol ?? params.backtest?.symbol ?? null;

  const ai = getGeminiClient();
  if (!ai) {
    return {
      audit_id: `aud_${Date.now().toString(36)}`,
      target_type: params.targetType,
      target_id: params.targetId,
      symbol,
      ollama_policy_role: role,
      runtime_engine: 'UNAVAILABLE',
      ai_verdict: 'INSUFFICIENT_DATA',
      summary: 'بوابة الذكاء الاصطناعي غير مهيأة بمفتاح GEMINI_API_KEY في الخادم.',
      concerns: ['AI_GATEWAY_KEY_NOT_CONFIGURED'],
      evidence_fields: [],
      invalid_evidence_fields: [],
      schema_valid: false,
      deterministic_status_unchanged: true,
      duration_ms: Date.now() - start,
      error_message: 'GEMINI_API_KEY is missing in server environment.',
      created_at: new Date().toISOString(),
    };
  }

  // Build strict read-only numeric snapshot payload
  const payload =
    params.targetType === 'SIGNAL' && params.signal
      ? {
          signal_id: params.signal.signal_id,
          symbol: params.signal.symbol,
          timeframe: params.signal.timeframe,
          candle_close_time: params.signal.candle_close_time,
          strategy_version: params.signal.strategy_version,
          execution_mode: params.signal.execution_mode,
          price: params.signal.price,
          status: params.signal.status,
          grade: params.signal.grade,
          support_count: params.signal.support_count,
          core: params.signal.core,
          macd_details: params.signal.core_details.macd.details,
          supertrend_details: params.signal.core_details.supertrend.details,
          ema_details: params.signal.core_details.ema.details,
          support_verdicts: {
            bos: params.signal.support_details.bos.verdict,
            price_action: params.signal.support_details.priceAction.verdict,
            support_resistance: params.signal.support_details.supportResistance.verdict,
            chart_patterns: params.signal.support_details.chartPatterns.verdict,
            rsi_stochastic: params.signal.support_details.rsiStochastic.verdict,
          },
          validation: {
            closedCount: params.signal.validation.closedCount,
            formingDetected: params.signal.validation.formingDetected,
            gapCount: params.signal.validation.gapCount,
            duplicateCount: params.signal.validation.duplicateCount,
            outlierJumpCount: params.signal.validation.outlierJumpCount,
            clockSkewMs: params.signal.validation.clockSkewMs,
            valid: params.signal.validation.valid,
          },
          rejection_reasons: params.signal.rejection_reasons,
          risk_preview: params.signal.risk_preview
            ? {
                allowed: params.signal.risk_preview.allowed,
                notionalUsdt: params.signal.risk_preview.notionalUsdt,
                riskAmountUsdt: params.signal.risk_preview.riskAmountUsdt,
                exposurePct: params.signal.risk_preview.exposurePct,
                riskRewardRatio: params.signal.risk_preview.riskRewardRatio,
                reasons: params.signal.risk_preview.reasons,
              }
            : null,
        }
      : params.targetType === 'BACKTEST' && params.backtest
        ? {
            backtest_id: params.backtest.backtest_id,
            symbol: params.backtest.symbol,
            timeframe: params.backtest.timeframe,
            strategy_version: params.backtest.strategy_version,
            candles_evaluated: params.backtest.candles_evaluated,
            min_grade: params.backtest.min_grade,
            total_trades: params.backtest.total_trades,
            win_rate_pct: params.backtest.win_rate_pct,
            total_return_pct: params.backtest.total_return_pct,
            in_sample_return_pct: params.backtest.in_sample_return_pct,
            out_of_sample_return_pct: params.backtest.out_of_sample_return_pct,
            profit_factor: params.backtest.profit_factor,
            max_drawdown_pct: params.backtest.max_drawdown_pct,
            total_fees_usdt: params.backtest.total_fees_usdt,
            total_slippage_usdt: params.backtest.total_slippage_usdt,
            expectancy_usdt: params.backtest.expectancy_usdt,
          }
        : {
            strategy_version: 'core3-v1',
            timeframe: '30m',
            execution_mode: 'SPOT_LONG_ONLY',
            macd: '120/180/40 HISTOGRAM (provisional)',
            supertrend: 'ATR 30 mult 4 Wilder RMA HL2',
            ema: '9/21/50 HL2 + recent crossover',
            support_engines: 5,
            rsi_stochastic_combined: true,
          };

  const validKeys = collectPayloadKeys(payload);

  const systemInstruction = `You are the isolated AI Audit Reviewer for Phoenix Crypto AI (Spot Long Only).
Your assigned policy role corresponds to Local-AI model "${role}":
- qwen3:4b: triage, verify data hygiene, concise review summary.
- qwen2.5-coder:7b: verify rule/logic consistency and parameter proofs.
- deepseek-r1:7b: independent critical review for contradictions, overfitting, outlier risk, and fee/slippage drag.

STRICT GOVERNANCE RULES:
1. You DO NOT calculate indicators, profits, or alter trading rules.
2. Only cite exact field names present in the provided JSON payload inside "evidence_fields" (e.g., "validation.outlierJumpCount", "macd_details.histogram", "out_of_sample_return_pct"). Never invent field names.
3. "AI_AUDIT_REJECT" flags a warning for human review only; it does NOT change the deterministic engine decision.
4. "AI_AUDIT_PASS" means no major contradiction found; it is NOT a buy recommendation or financial guarantee.
5. Write "summary" and "concerns" in clear, objective Arabic.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Audit this deterministic Phoenix JSON snapshot:\n${JSON.stringify(payload, null, 2)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            ai_verdict: {
              type: 'string',
              enum: ['AI_AUDIT_PASS', 'AI_AUDIT_REJECT', 'INSUFFICIENT_DATA'],
            },
            summary: { type: 'string' },
            concerns: {
              type: 'array',
              items: { type: 'string' },
            },
            evidence_fields: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['ai_verdict', 'summary', 'concerns', 'evidence_fields'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const parsedJson = JSON.parse(rawText);
    const validated = AuditResponseSchema.safeParse(parsedJson);

    if (!validated.success) {
      return {
        audit_id: `aud_${Date.now().toString(36)}`,
        target_type: params.targetType,
        target_id: params.targetId,
        symbol,
        ollama_policy_role: role,
        runtime_engine: 'gemini-helium (AI Gateway)',
        ai_verdict: 'INSUFFICIENT_DATA',
        summary: 'تم رفض تقرير التدقيق لأن مخرجات JSON لم تطابق المخطط المطلوب.',
        concerns: ['AI_JSON_SCHEMA_VALIDATION_FAILED'],
        evidence_fields: [],
        invalid_evidence_fields: [],
        schema_valid: false,
        deterministic_status_unchanged: true,
        duration_ms: Date.now() - start,
        error_message: validated.error.message,
        created_at: new Date().toISOString(),
      };
    }

    // Strict PDF rule: every cited field MUST exist in input payload!
    const validEvidence: string[] = [];
    const invalidEvidence: string[] = [];
    for (const f of validated.data.evidence_fields) {
      if (validKeys.has(f)) {
        validEvidence.push(f);
      } else {
        invalidEvidence.push(f);
      }
    }

    const schemaValid = invalidEvidence.length === 0;
    return {
      audit_id: `aud_${Date.now().toString(36)}`,
      target_type: params.targetType,
      target_id: params.targetId,
      symbol,
      ollama_policy_role: role,
      runtime_engine: 'gemini-helium (AI Gateway)',
      ai_verdict: schemaValid ? validated.data.ai_verdict : 'INSUFFICIENT_DATA',
      summary: schemaValid
        ? validated.data.summary
        : `${validated.data.summary} (تحذير: تم استبعاد حقول استدلال غير موجودة في المدخلات).`,
      concerns: schemaValid
        ? validated.data.concerns
        : [...validated.data.concerns, `HALLUCINATED_EVIDENCE_FIELDS: ${invalidEvidence.join(', ')}`],
      evidence_fields: validEvidence,
      invalid_evidence_fields: invalidEvidence,
      schema_valid: schemaValid,
      deterministic_status_unchanged: true,
      duration_ms: Date.now() - start,
      error_message: null,
      created_at: new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      audit_id: `aud_${Date.now().toString(36)}`,
      target_type: params.targetType,
      target_id: params.targetId,
      symbol,
      ollama_policy_role: role,
      runtime_engine: 'gemini-helium (AI Gateway)',
      ai_verdict: 'INSUFFICIENT_DATA',
      summary: 'تعذّر إتمام التدقيق عبر بوابة الذكاء الاصطناعي. يبقى القرار الحتمي دون تغيير.',
      concerns: ['AI_GATEWAY_REQUEST_FAILED'],
      evidence_fields: [],
      invalid_evidence_fields: [],
      schema_valid: false,
      deterministic_status_unchanged: true,
      duration_ms: Date.now() - start,
      error_message: msg,
      created_at: new Date().toISOString(),
    };
  }
}
