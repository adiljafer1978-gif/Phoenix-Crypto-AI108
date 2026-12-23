import React, { useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { SignalRecord } from '../../shared/types';
import {
  auditStateMeta,
  formatPrice,
  formatUtcTime,
  gradeTextColor,
  statusMeta,
  verdictTextColor,
} from '../utils/format';

interface SignalsViewProps {
  signals: SignalRecord[];
  onInspectSignal: (signal: SignalRecord) => void;
  compact: boolean;
}

export function SignalsView({ signals, onInspectSignal, compact }: SignalsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'REJECTED' | 'INSUFFICIENT_DATA'>('ALL');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F'>('ALL');
  const [search, setSearch] = useState('');

  const filtered = signals.filter((s) => {
    if (search && !s.symbol.toLowerCase().includes(search.trim().toLowerCase()) && !s.signal_id.toLowerCase().includes(search.trim().toLowerCase())) {
      return false;
    }
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (gradeFilter !== 'ALL' && !s.grade.startsWith(gradeFilter)) return false;
    return true;
  });

  const exportCsv = () => {
    const header = [
      'signal_id',
      'symbol',
      'timeframe',
      'candle_close_time',
      'price',
      'macd',
      'supertrend',
      'ema',
      'support_count',
      'grade',
      'status',
      'alert_eligible',
      'ai_audit',
      'latest_ai_verdict',
    ];
    const rows = filtered.map((s) =>
      [
        s.signal_id,
        s.symbol,
        s.timeframe,
        s.candle_close_time,
        s.price,
        s.core.macd,
        s.core.supertrend,
        s.core.ema,
        s.support_count,
        s.grade,
        s.status,
        s.alert_eligible,
        s.ai_audit,
        s.latest_ai_verdict ?? '',
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `phoenix_signals_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cellPad = compact ? 'py-1.5 px-3' : 'py-2.5 px-3.5';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            سجل الإشارات الحتمي ({filtered.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            قيد فريد <span className="font-mono" dir="ltr">UNIQUE(signal_id)</span> يمنع تكرار التنبيه لنفس العملة والشمعة وإصدار الاستراتيجية.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تصدير CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالرمز أو signal_id"
            className="w-56 pr-8 pl-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820]"
          />
        </div>

        <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#111820] border border-slate-200 dark:border-slate-800">
          {(['ALL', 'CONFIRMED', 'REJECTED', 'INSUFFICIENT_DATA'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {st === 'ALL' ? 'الكل' : st === 'CONFIRMED' ? 'مؤكدة' : st === 'REJECTED' ? 'مرفوضة' : 'ناقصة'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#111820] border border-slate-200 dark:border-slate-800" dir="ltr">
          {(['ALL', 'A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                gradeFilter === g
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد سجلات مطابقة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D131A]">
                  <th className={`${cellPad} text-right font-medium`}>الرمز</th>
                  <th className={`${cellPad} text-left font-medium`} dir="ltr">Price</th>
                  <th className={`${cellPad} text-center font-medium`} dir="ltr">Core 3</th>
                  <th className={`${cellPad} text-center font-medium`}>الدعم</th>
                  <th className={`${cellPad} text-center font-medium`}>التصنيف</th>
                  <th className={`${cellPad} text-right font-medium`}>التنبيه</th>
                  <th className={`${cellPad} text-right font-medium`}>الحالة</th>
                  <th className={`${cellPad} text-right font-medium`}>تدقيق AI</th>
                  <th className={`${cellPad} text-left font-medium`} dir="ltr">Close UTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filtered.map((sig) => {
                  const st = statusMeta(sig.status);
                  const ai = auditStateMeta(sig.ai_audit, sig.latest_ai_verdict);
                  return (
                    <tr
                      key={sig.signal_id}
                      onClick={() => onInspectSignal(sig)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className={`${cellPad} font-mono font-semibold text-slate-900 dark:text-slate-100`} dir="ltr">
                        {sig.symbol}
                      </td>
                      <td className={`${cellPad} text-left font-mono tabular-nums`} dir="ltr">
                        {formatPrice(sig.price)}
                      </td>
                      <td className={`${cellPad} text-center font-mono text-[11px] whitespace-nowrap`} dir="ltr">
                        <span className={verdictTextColor(sig.core.macd)}>M:{sig.core.macd[0]}</span>
                        <span className="mx-1 text-slate-400">·</span>
                        <span className={verdictTextColor(sig.core.supertrend)}>S:{sig.core.supertrend[0]}</span>
                        <span className="mx-1 text-slate-400">·</span>
                        <span className={verdictTextColor(sig.core.ema)}>E:{sig.core.ema[0]}</span>
                      </td>
                      <td className={`${cellPad} text-center font-mono tabular-nums`}>{sig.support_count}/5</td>
                      <td className={`${cellPad} text-center font-mono ${gradeTextColor(sig.grade)}`} dir="ltr">
                        {sig.grade}
                      </td>
                      <td className={`${cellPad} text-[11px] text-slate-600 dark:text-slate-400`}>
                        {sig.grade === 'F' ? 'تحليل فقط' : sig.alert_eligible ? 'مؤهل' : '—'}
                      </td>
                      <td className={`${cellPad} font-medium ${st.colorClass}`}>{st.label}</td>
                      <td className={`${cellPad} text-[11px] ${ai.colorClass}`}>{ai.label}</td>
                      <td className={`${cellPad} text-left font-mono tabular-nums text-[11px] text-slate-500`} dir="ltr">
                        {formatUtcTime(sig.candle_close_time).replace(' UTC', '')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
