import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Cpu, Wallet, X } from 'lucide-react';
import type { AiAuditRecord, SignalRecord } from '../../shared/types';
import {
  auditStateMeta,
  formatPrice,
  formatUsdt,
  formatUtcTime,
  gradeTextColor,
  statusMeta,
  verdictTextColor,
} from '../utils/format';

interface SignalDrawerProps {
  signal: SignalRecord | null;
  audits: AiAuditRecord[];
  onClose: () => void;
  onRunAudit: (signalId: string) => Promise<void>;
  onOpenPaper: (signalId: string) => Promise<void>;
  onSelectChartSymbol: (symbol: string) => void;
}

export function SignalDrawer({
  signal,
  audits,
  onClose,
  onRunAudit,
  onOpenPaper,
  onSelectChartSymbol,
}: SignalDrawerProps) {
  const [auditing, setAuditing] = useState(false);
  const [openingPaper, setOpeningPaper] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!signal) return null;

  const stMeta = statusMeta(signal.status);
  const aiMeta = auditStateMeta(signal.ai_audit, signal.latest_ai_verdict);
  const relatedAudits = audits.filter((a) => a.target_id === signal.signal_id);
  const latestAudit = relatedAudits[0] ?? null;

  const eventContract = {
    event: 'signal.created',
    signal_id: signal.signal_id,
    run_id: signal.run_id,
    symbol: signal.symbol,
    timeframe: signal.timeframe,
    candle_close_time: signal.candle_close_time,
    strategy_version: signal.strategy_version,
    data_snapshot_id: signal.data_snapshot_id,
    core: signal.core,
    support_count: signal.support_count,
    grade: signal.grade,
    status: signal.status,
    rejection_reasons: signal.rejection_reasons,
    ai_audit: signal.ai_audit,
  };

  const handleAudit = async () => {
    setActionMsg(null);
    setAuditing(true);
    try {
      await onRunAudit(signal.signal_id);
      setActionMsg({ type: 'ok', text: 'تم إلحاق تقرير التدقيق دون تعديل القرار الحتمي.' });
    } catch (err) {
      setActionMsg({ type: 'err', text: err instanceof Error ? err.message : 'تعذّر تنفيذ التدقيق' });
    } finally {
      setAuditing(false);
    }
  };

  const handlePaper = async () => {
    setActionMsg(null);
    setOpeningPaper(true);
    try {
      await onOpenPaper(signal.signal_id);
      setActionMsg({ type: 'ok', text: 'تم فتح مركز افتراضي (Paper Spot Long) بنجاح.' });
    } catch (err) {
      setActionMsg({ type: 'err', text: err instanceof Error ? err.message : 'تعذّر فتح المركز الافتراضي' });
    } finally {
      setOpeningPaper(false);
    }
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(eventContract, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const supportList = [
    signal.support_details.bos,
    signal.support_details.priceAction,
    signal.support_details.supportResistance,
    signal.support_details.chartPatterns,
    signal.support_details.rsiStochastic,
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-start" role="dialog" aria-modal="true" aria-label={`تفاصيل إشارة ${signal.symbol}`}>
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl h-full overflow-y-auto bg-white dark:bg-[#10161D] border-l border-slate-200 dark:border-slate-800 flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#10161D] border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                {signal.symbol}
              </h2>
              <span className={`text-sm font-mono ${gradeTextColor(signal.grade)}`} dir="ltr">
                {signal.grade}
              </span>
              <span className={`text-xs font-medium ${stMeta.colorClass}`}>{stMeta.label}</span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
              {signal.signal_id}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
            aria-label="إغلاق التفاصيل"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAudit}
              disabled={auditing}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{auditing ? 'جاري التدقيق...' : 'تشغيل تدقيق AI'}</span>
            </button>

            <button
              type="button"
              onClick={handlePaper}
              disabled={openingPaper || signal.status !== 'CONFIRMED'}
              title={signal.status !== 'CONFIRMED' ? 'لا يمكن فتح صفقة افتراضية إلا لإشارة مؤكدة' : 'فتح صفقة ورقية SPOT LONG بدون تنفيذ حقيقي'}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{openingPaper ? 'جاري الفتح...' : 'فتح صفقة افتراضية'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectChartSymbol(signal.symbol);
                onClose();
              }}
              className="px-3 py-2 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              عرض على الرسم
            </button>
          </div>

          {actionMsg && (
            <div
              className={`text-xs px-3 py-2 rounded-md border ${
                actionMsg.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {actionMsg.text}
            </div>
          )}

          {/* Core 3 Indicators (Deterministic) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                النواة الحتمية (Core 3)
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                يجب تحقق BUY للجميع
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {[signal.core_details.macd, signal.core_details.supertrend, signal.core_details.ema].map((ind) => (
                <div key={ind.key} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {ind.name}
                      {ind.isProvisionalParam && (
                        <span className="mr-2 text-[10px] text-amber-600 dark:text-amber-400">
                          مرجع أولي
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                      {ind.valueLabel}
                    </div>
                  </div>
                  <span className={`font-mono font-semibold shrink-0 ${verdictTextColor(ind.verdict)}`} dir="ltr">
                    {ind.verdict}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 5 Supporting Engines */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                المحركات الداعمة ({signal.support_count}/5)
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                RSI + Stochastic مدمج لمنع العد المزدوج
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {supportList.map((ind) => (
                <div key={ind.key} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="text-slate-800 dark:text-slate-200">{ind.name}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400" dir="ltr">
                      {ind.valueLabel}
                    </div>
                  </div>
                  <span className={`font-mono font-medium shrink-0 ${verdictTextColor(ind.verdict)}`} dir="ltr">
                    {ind.verdict}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Rejection Reasons if any */}
          {signal.rejection_reasons.length > 0 && (
            <section className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <h3 className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                أسباب الرفض أو الاستبعاد
              </h3>
              <ul className="space-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-400" dir="ltr">
                {signal.rejection_reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Data Integrity Validation */}
          <section className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              التحقق من سلامة البيانات
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">الشموع المغلقة</div>
                <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {signal.validation.closedCount} / {signal.validation.totalFetched}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">الفهرس المرجعي</div>
                <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  #{signal.validation.referenceIndex}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">انحراف الساعة</div>
                <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                  {signal.validation.clockSkewMs} ms
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">الفجوات / التكرار</div>
                <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {signal.validation.gapCount} / {signal.validation.duplicateCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">قفزات سعرية غير معتادة</div>
                <div className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {signal.validation.outlierJumpCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">إغلاق الشمعة</div>
                <div className="font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                  {formatUtcTime(signal.candle_close_time)}
                </div>
              </div>
            </div>
          </section>

          {/* Risk Sizing Preview */}
          {signal.risk_preview && (
            <section className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  معاينة محرك المخاطر (Spot Long)
                </h3>
                <span className={`text-[11px] font-medium ${signal.risk_preview.allowed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {signal.risk_preview.allowed ? 'ضمن الحدود' : 'مقيد بالحدود'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">الدخول التقديري</div>
                  <div className="font-mono tabular-nums">{formatPrice(signal.risk_preview.entryPrice)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">وقف الخسارة</div>
                  <div className="font-mono tabular-nums text-rose-600 dark:text-rose-400">{formatPrice(signal.risk_preview.stopLossPrice)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">الهدف</div>
                  <div className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatPrice(signal.risk_preview.takeProfitPrice)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">قيمة المركز</div>
                  <div className="font-mono tabular-nums">{formatUsdt(signal.risk_preview.notionalUsdt)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">المخاطرة / R:R</div>
                  <div className="font-mono tabular-nums">
                    {formatUsdt(signal.risk_preview.riskAmountUsdt)} · {signal.risk_preview.riskRewardRatio}×
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">رسوم + انزلاق تقديري</div>
                  <div className="font-mono tabular-nums">
                    {formatUsdt(signal.risk_preview.estimatedFeesUsdt + signal.risk_preview.estimatedSlippageUsdt)}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Isolated AI Audit Result */}
          <section className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                تقرير التدقيق المعزول (AI Audit)
              </h3>
              <span className={`text-xs font-medium ${aiMeta.colorClass}`}>{aiMeta.label}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              يُحفظ حكم التدقيق بشكل منفصل عن القرار الحتمي ولا يحوّل الرفض إلى قبول أو العكس.
            </p>
            {latestAudit ? (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131A] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-mono font-semibold" dir="ltr">
                    {latestAudit.ai_verdict === 'AI_AUDIT_PASS' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    {latestAudit.ai_verdict}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                    {latestAudit.ollama_policy_role} · {latestAudit.duration_ms}ms
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{latestAudit.summary}</p>
                {latestAudit.concerns.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">الملاحظات والتحذيرات:</div>
                    <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      {latestAudit.concerns.map((c, i) => (
                        <li key={i}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {latestAudit.evidence_fields.length > 0 && (
                  <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                    evidence_fields: {latestAudit.evidence_fields.join(', ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                لم يُنفَّذ تدقيق AI لهذه الإشارة بعد. اضغط «تشغيل تدقيق AI» لإنشاء مراجعة مستقلة.
              </div>
            )}
          </section>

          {/* Raw Event Contract JSON */}
          <section className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                عقد الحدث JSON (n8n Webhook)
              </h3>
              <button
                type="button"
                onClick={handleCopyJson}
                className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copied ? 'تم النسخ' : 'نسخ JSON'}</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="text-[11px] font-mono leading-relaxed overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3 text-slate-700 dark:text-slate-300"
            >
              {JSON.stringify(eventContract, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
