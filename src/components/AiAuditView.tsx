import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, ShieldCheck } from 'lucide-react';
import type { AiAuditRecord, HealthPayload, LocalAiModelRole } from '../../shared/types';
import { formatUtcTime } from '../utils/format';

interface AiAuditViewProps {
  audits: AiAuditRecord[];
  health: HealthPayload | null;
  onAuditStrategy: (role: LocalAiModelRole) => Promise<void>;
}

const OLLAMA_POLICY_MODELS: Array<{
  model: LocalAiModelRole;
  task: string;
  when: string;
}> = [
  {
    model: 'qwen3:4b',
    task: 'تصنيف الطلب، فحص نظافة البيانات، وتلخيص التقرير',
    when: 'مع كل تدقيق أولي للإشارات',
  },
  {
    model: 'qwen2.5-coder:7b',
    task: 'فحص منطق القواعد والكود واختبارات الحساب الحتمي',
    when: 'عند مراجعة استراتيجية أو تعديلها',
  },
  {
    model: 'deepseek-r1:7b',
    task: 'نقد مستقل: تناقضات، إفراط في الملاءمة، مخاطر الرسوم والانزلاق',
    when: 'إشارات A و B ونتائج الاختبار التاريخي',
  },
];

export function AiAuditView({ audits, health, onAuditStrategy }: AiAuditViewProps) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRunStrategyAudit = async () => {
    setError(null);
    setRunning(true);
    try {
      await onAuditStrategy('qwen2.5-coder:7b');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تنفيذ تدقيق الاستراتيجية');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            بوابة التدقيق المعزولة (AI Gateway)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            الذكاء الاصطناعي يشرح ويعترض فقط؛ لا يحسب مؤشراً ولا يكتب على جداول القرار الحتمية ولا يحوّل رفضاً إلى قبول.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunStrategyAudit}
          disabled={running}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white cursor-pointer"
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>{running ? 'جاري الفحص...' : 'تدقيق قواعد core3-v1'}</span>
        </button>
      </div>

      {error && (
        <div className="text-xs px-3 py-2 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* Runtime Separation Notice */}
      <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              وضع التشغيل الفعلي لبوابة التدقيق
            </div>
            <div className="text-slate-600 dark:text-slate-400 mt-0.5">
              في هذه البيئة المستضافة تعمل البوابة عبر الخادم الخلفي فقط ({health?.ai_gateway_configured ? 'مفعّلة بمخطط JSON صارم' : 'غير مفعّلة — تعود بحالة UNAVAILABLE'}). عند التشغيل المحلي على جهازك ترتبط بـ <span className="font-mono" dir="ltr">Ollama / C:\AI\Local-AI</span> للقراءة فقط.
            </div>
          </div>
        </div>
        <div className="text-[11px] font-mono text-slate-500" dir="ltr">
          {health?.ai_gateway_mode ?? 'UNAVAILABLE'}
        </div>
      </div>

      {/* Ollama 3-Model Routing Policy */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          سياسة النماذج المتتابعة (طلب واحد في الذاكرة في كل مرة)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                <th className="py-2 px-4 text-left font-medium" dir="ltr">Policy Role</th>
                <th className="py-2 px-4 text-right font-medium">المهمة المحددة</th>
                <th className="py-2 px-4 text-right font-medium">متى يعمل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {OLLAMA_POLICY_MODELS.map((m) => (
                <tr key={m.model}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                    {m.model}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{m.task}</td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">{m.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit History */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          سجل تقارير التدقيق ({audits.length})
        </div>
        {audits.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            لا توجد تقارير تدقيق بعد. يمكنك تشغيل تدقيق على أي إشارة من جدول الإشارات، أو على نتائج الاختبار التاريخي، أو على قواعد core3-v1 أعلاه.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {audits.map((a) => (
              <div key={a.audit_id} className="p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono" dir="ltr">
                    {a.ai_verdict === 'AI_AUDIT_PASS' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    <span className="font-semibold">{a.ai_verdict}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{a.target_type}</span>
                    {a.symbol && <span className="text-slate-500">({a.symbol})</span>}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                    {a.ollama_policy_role} · {a.duration_ms}ms · {formatUtcTime(a.created_at)}
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{a.summary}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span>صلاحية المخطط: {a.schema_valid ? 'مطابق' : 'مرفوض'}</span>
                  <span>القرار الحتمي: {a.deterministic_status_unchanged ? 'لم يتغير' : '—'}</span>
                  {a.evidence_fields.length > 0 && (
                    <span className="font-mono" dir="ltr">evidence: {a.evidence_fields.join(', ')}</span>
                  )}
                </div>
                {a.concerns.length > 0 && (
                  <ul className="text-[11px] text-amber-700 dark:text-amber-400 space-y-0.5 pt-1">
                    {a.concerns.map((c, idx) => (
                      <li key={idx}>• {c}</li>
                    ))}
                  </ul>
                )}
                {a.error_message && (
                  <div className="text-[11px] font-mono text-rose-500" dir="ltr">
                    {a.error_message}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
