import React, { useState } from 'react';
import { CheckSquare, GitCompareArrows, Square } from 'lucide-react';
import type { GovernanceItem, ParityComparisonRecord } from '../../shared/types';
import { formatUtcTime } from '../utils/format';

interface ParityAnalysisViewProps {
  comparisons: ParityComparisonRecord[];
  governance: GovernanceItem[];
  onSubmitCompare: (payload: {
    symbol: string;
    candle_close_time: string;
    legacy_n8n_grade: string;
    legacy_n8n_status: string;
    legacy_core: { macd: string; supertrend: string; ema: string };
    legacy_support_count: number;
    notes?: string;
  }) => Promise<void>;
  onToggleGovernance: (id: string, resolved: boolean, proofNote?: string) => Promise<void>;
}

export function ParityAnalysisView({
  comparisons,
  governance,
  onSubmitCompare,
  onToggleGovernance,
}: ParityAnalysisViewProps) {
  const [symbol, setSymbol] = useState('APTUSDT');
  const [closeTime, setCloseTime] = useState('2026-12-23T07:00:00.000Z');
  const [legacyGrade, setLegacyGrade] = useState('B+');
  const [legacyStatus, setLegacyStatus] = useState('CONFIRMED');
  const [legacyMacd, setLegacyMacd] = useState('BUY');
  const [legacySt, setLegacySt] = useState('BUY');
  const [legacyEma, setLegacyEma] = useState('BUY');
  const [legacySupport, setLegacySupport] = useState(4);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitCompare({
        symbol,
        candle_close_time: closeTime,
        legacy_n8n_grade: legacyGrade,
        legacy_n8n_status: legacyStatus,
        legacy_core: { macd: legacyMacd, supertrend: legacySt, ema: legacyEma },
        legacy_support_count: legacySupport,
        notes,
      });
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تنفيذ المقارنة');
    } finally {
      setSubmitting(false);
    }
  };

  const resolvedCount = governance.filter((g) => g.resolved).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          تحليل النظام الحالي ومقارن التطابق (Legacy n8n vs Phoenix)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          لا يعاد إنشاء Binance Workflow الحالي ولا تُغيّر الاستراتيجية أو قيم المؤشرات دون إثبات رقمي على نفس الشموع المغلقة.
        </p>
      </div>

      {/* Architectural Analysis Summary */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          تشخيص المعمارية قبل أي تغيير
        </h3>
        <div className="grid md:grid-cols-3 gap-4 text-xs leading-relaxed">
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-slate-100">1. ما يبقى كما هو (لا يُعاد بناؤه)</div>
            <p className="text-slate-600 dark:text-slate-400">
              مسار Binance الحالي في n8n لا يُعدَّل أثناء مرحلة المقارنة، ويبقى مجلد <span className="font-mono" dir="ltr">C:\AI\Local-AI</span> للقراءة فقط.
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-slate-100">2. انتقال الحساب الحتمي إلى Phoenix</div>
            <p className="text-slate-600 dark:text-slate-400">
              كل حسابات المؤشرات والاختبار التاريخي وإدارة المخاطر تمر عبر <span className="font-mono" dir="ltr">core3-v1</span> داخل Phoenix، ويتحول n8n إلى 5 مسارات تشغيل خفيفة فقط (<span className="font-mono" dir="ltr">W1–W5</span>).
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-slate-100">3. حظر التعديلات غير المثبتة</div>
            <p className="text-slate-600 dark:text-slate-400">
              أخطاء النظام القديم لا تُنقل لمجرد تحقيق التطابق، وأي فرق بين المخرجين يُفسَّر ويوثّق قبل أي اعتماد للاستبدال.
            </p>
          </div>
        </div>
      </section>

      {/* PDF Pages 7-8 Governance Checklist */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            قائمة القرارات قبل اعتماد core3-v1 ({resolvedCount}/{governance.length} محسومة)
          </h3>
          <span className="text-[11px] text-slate-500">المصدر: الصفحتان 7–8 من التصميم المرجعي</span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {governance.map((item) => (
            <div key={item.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onToggleGovernance(item.id, !item.resolved)}
                  className="mt-0.5 text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer shrink-0"
                  aria-label={item.resolved ? 'تحديد كبند مفتوح' : 'تحديد كمحسوم'}
                >
                  {item.resolved ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Square className="w-4 h-4 text-amber-500" />
                  )}
                </button>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.title_ar}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.description_ar}
                  </p>
                  {item.proof_note && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ملاحظة الإثبات: {item.proof_note}
                    </div>
                  )}
                </div>
              </div>
              <span
                className={`text-[11px] font-medium shrink-0 ${
                  item.resolved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {item.resolved ? 'محسوم' : 'بانتظار الإثبات'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Live Side-by-Side Parity Comparator Form */}
      <form
        onSubmit={handleCompare}
        className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <GitCompareArrows className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>مقارنة مخرج n8n القديم مع Phoenix على نفس الشمعة المغلقة</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">الرمز</span>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-[11px] text-slate-500">وقت إغلاق الشمعة (UTC ISO)</span>
            <input
              type="text"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">تصنيف n8n</span>
            <input
              type="text"
              value={legacyGrade}
              onChange={(e) => setLegacyGrade(e.target.value)}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">MACD (n8n)</span>
            <select value={legacyMacd} onChange={(e) => setLegacyMacd(e.target.value)} dir="ltr" className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono">
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
              <option value="NEUTRAL">NEUTRAL</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">SuperTrend (n8n)</span>
            <select value={legacySt} onChange={(e) => setLegacySt(e.target.value)} dir="ltr" className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono">
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
              <option value="NEUTRAL">NEUTRAL</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">EMA (n8n)</span>
            <select value={legacyEma} onChange={(e) => setLegacyEma(e.target.value)} dir="ltr" className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono">
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
              <option value="NEUTRAL">NEUTRAL</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">عدد الداعمة (n8n)</span>
            <input type="number" min="0" max="5" value={legacySupport} onChange={(e) => setLegacySupport(Number(e.target.value))} dir="ltr" className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select value={legacyStatus} onChange={(e) => setLegacyStatus(e.target.value)} dir="ltr" className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono">
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظة تفسيرية عن مصدر العينة..."
            className="flex-1 min-w-52 px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A]"
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white cursor-pointer"
          >
            {submitting ? 'جاري الفحص...' : 'تشغيل المقارنة'}
          </button>
        </div>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </form>

      {/* Comparisons Log */}
      <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          سجل فروقات التطابق ({comparisons.length})
        </div>
        {comparisons.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            أدخل عينة مرجعية من مخرجات n8n أعلاه لقياس التطابق مع Phoenix على نفس الشمعة المغلقة.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {comparisons.map((c) => (
              <div key={c.comparison_id} className="p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 font-mono" dir="ltr">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{c.symbol}</span>
                    <span className="text-slate-500">{formatUtcTime(c.candle_close_time)}</span>
                  </div>
                  <span className={`font-medium ${c.matched ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {c.matched ? 'تطابق كامل' : `${c.discrepancies.length} فروقات موثقة`}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 text-[11px] font-mono" dir="ltr">
                  <div>
                    <span className="text-slate-500">n8n Legacy: </span>
                    {c.legacy_n8n_status} · {c.legacy_n8n_grade} · sup:{c.legacy_support_count} (M:{c.legacy_core.macd}/S:{c.legacy_core.supertrend}/E:{c.legacy_core.ema})
                  </div>
                  <div>
                    <span className="text-slate-500">Phoenix core3-v1: </span>
                    {c.phoenix_status} · {c.phoenix_grade} · sup:{c.phoenix_support_count} (M:{c.phoenix_core.macd}/S:{c.phoenix_core.supertrend}/E:{c.phoenix_core.ema})
                  </div>
                </div>
                {c.discrepancies.length > 0 && (
                  <div className="text-[11px] font-mono text-rose-600 dark:text-rose-400" dir="ltr">
                    {c.discrepancies.join(' | ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
