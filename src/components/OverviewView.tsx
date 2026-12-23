import React, { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { ChartPayload, HealthPayload, ScanRun, SignalRecord } from '../../shared/types';
import {
  auditStateMeta,
  formatPrice,
  formatUtcTime,
  gradeTextColor,
  statusMeta,
  verdictTextColor,
} from '../utils/format';
import { CandlestickChart } from './CandlestickChart';

interface OverviewViewProps {
  health: HealthPayload | null;
  signals: SignalRecord[];
  latestRun: ScanRun | null;
  isScanning: boolean;
  onStartScan: () => void;
  chart: ChartPayload | null;
  chartLoading: boolean;
  chartError: string | null;
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onInspectSignal: (signal: SignalRecord) => void;
  compact: boolean;
}

export function OverviewView({
  health,
  signals,
  latestRun,
  isScanning,
  onStartScan,
  chart,
  chartLoading,
  chartError,
  activeSymbol,
  onSelectSymbol,
  onInspectSignal,
  compact,
}: OverviewViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'CONFIRMED' | 'ALERT' | 'REJECTED'>('ALL');
  const [query, setQuery] = useState('');

  const confirmedCount = signals.filter((s) => s.status === 'CONFIRMED').length;
  const abCount = signals.filter((s) => s.status === 'CONFIRMED' && (s.grade.startsWith('A') || s.grade.startsWith('B'))).length;
  const alertEligibleCount = signals.filter((s) => s.alert_eligible).length;
  const pendingAiCount = signals.filter((s) => s.ai_audit === 'PENDING').length;

  const filtered = signals.filter((s) => {
    if (query && !s.symbol.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (filter === 'CONFIRMED') return s.status === 'CONFIRMED';
    if (filter === 'ALERT') return s.alert_eligible;
    if (filter === 'REJECTED') return s.status !== 'CONFIRMED';
    return true;
  });

  const cellPad = compact ? 'py-1.5 px-3' : 'py-2.5 px-3.5';

  return (
    <div className="space-y-6">
      {/* KPI Strip — Full Width, Hairline Separated (Zero card-in-card nesting) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#111820] divide-x divide-x-reverse divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">الأزواج المفحوصة</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {latestRun ? latestRun.scanned_count : signals.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            إطار 30m مغلق
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">إشارات مؤكدة</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {confirmedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            مؤهلة للتنبيه: {alertEligibleCount}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">تصنيف A / B</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {abCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            أولوية تدقيق AI
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">تدقيق AI معلق</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {pendingAiCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {health?.ai_gateway_configured ? 'البوابة جاهزة' : 'غير مهيأة'}
          </div>
        </div>

        <div className="p-4 col-span-2 lg:col-span-1 border-t lg:border-t-0 border-slate-200 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">مصدر البيانات</div>
          <div className="mt-1 text-sm font-semibold font-mono text-slate-900 dark:text-slate-100" dir="ltr">
            {health?.binance_reachable ? 'Binance Spot' : 'غير متصل'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400" dir="ltr">
            {health?.clock_skew_ms !== null && health?.clock_skew_ms !== undefined
              ? `Skew: ${health.clock_skew_ms}ms`
              : 'Clock sync —'}
          </div>
        </div>
      </div>

      {/* Live Scan Status Bar when active */}
      {latestRun && (latestRun.status === 'RUNNING' || latestRun.status === 'QUEUED') && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          <span>
            جاري تشغيل دورة المسح الحتمي <span className="font-mono" dir="ltr">{latestRun.run_id}</span> — تم فحص{' '}
            <span className="font-mono tabular-nums">{latestRun.scanned_count + latestRun.excluded_pairs.length}</span> من{' '}
            <span className="font-mono tabular-nums">{latestRun.requested_symbols.length}</span> زوجاً.
          </span>
          <span className="font-mono text-[11px]" dir="ltr">{latestRun.status}</span>
        </div>
      )}

      {/* Main Chart Viewport */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              مراقب الشموع والمؤشرات الحتمية — <span className="font-mono" dir="ltr">{activeSymbol}</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              تُحتسب القيم على آخر شمعة مغلقة حسب توقيت Binance فقط، مع فصل الشمعة قيد التكوين بصرياً.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'APTUSDT', 'BNBUSDT'].map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => onSelectSymbol(sym)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeSymbol === sym
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                dir="ltr"
              >
                {sym.replace('USDT', '')}
              </button>
            ))}
          </div>
        </div>

        <CandlestickChart chart={chart} loading={chartLoading} error={chartError} height={330} />
      </section>

      {/* High-Density Signals Table */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              نتائج آخر مسح ({filtered.length})
            </h2>
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0D131A]">
              {(
                [
                  { id: 'ALL', label: 'الكل' },
                  { id: 'CONFIRMED', label: 'مؤكدة' },
                  { id: 'ALERT', label: 'مؤهلة للتنبيه' },
                  { id: 'REJECTED', label: 'مرفوضة' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="بحث رمز..."
                className="w-36 pr-8 pl-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>
            <button
              type="button"
              onClick={onStartScan}
              disabled={isScanning}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? 'جاري المسح...' : 'تشغيل مسح 30m'}</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {signals.length === 0
                ? 'لا توجد نتائج مسح محفوظة بعد. شغّل أول مسح مباشر على شموع Binance Spot 30m.'
                : 'لا توجد إشارات مطابقة للفلتر الحالي.'}
            </p>
            {signals.length === 0 && (
              <button
                type="button"
                onClick={onStartScan}
                disabled={isScanning}
                className="px-4 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
              >
                تشغيل أول مسح مباشر
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D131A]">
                  <th className={`${cellPad} text-right font-medium`}>الزوج</th>
                  <th className={`${cellPad} text-left font-medium`} dir="ltr">Price</th>
                  <th className={`${cellPad} text-center font-medium`} dir="ltr">MACD</th>
                  <th className={`${cellPad} text-center font-medium`} dir="ltr">SuperTrend</th>
                  <th className={`${cellPad} text-center font-medium`} dir="ltr">EMA</th>
                  <th className={`${cellPad} text-center font-medium`}>الدعم</th>
                  <th className={`${cellPad} text-center font-medium`}>التصنيف</th>
                  <th className={`${cellPad} text-right font-medium`}>الحالة</th>
                  <th className={`${cellPad} text-right font-medium`}>تدقيق AI</th>
                  <th className={`${cellPad} text-left font-medium`} dir="ltr">Candle Close</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filtered.slice(0, 60).map((sig) => {
                  const st = statusMeta(sig.status);
                  const ai = auditStateMeta(sig.ai_audit, sig.latest_ai_verdict);
                  return (
                    <tr
                      key={sig.signal_id}
                      onClick={() => {
                        onSelectSymbol(sig.symbol);
                        onInspectSignal(sig);
                      }}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className={`${cellPad} font-mono font-semibold text-slate-900 dark:text-slate-100`} dir="ltr">
                        {sig.symbol}
                      </td>
                      <td className={`${cellPad} font-mono tabular-nums text-left text-slate-700 dark:text-slate-300`} dir="ltr">
                        {formatPrice(sig.price)}
                      </td>
                      <td className={`${cellPad} text-center font-mono ${verdictTextColor(sig.core.macd)}`} dir="ltr">
                        {sig.core.macd}
                      </td>
                      <td className={`${cellPad} text-center font-mono ${verdictTextColor(sig.core.supertrend)}`} dir="ltr">
                        {sig.core.supertrend}
                      </td>
                      <td className={`${cellPad} text-center font-mono ${verdictTextColor(sig.core.ema)}`} dir="ltr">
                        {sig.core.ema}
                      </td>
                      <td className={`${cellPad} text-center font-mono tabular-nums text-slate-700 dark:text-slate-300`}>
                        {sig.support_count}/5
                      </td>
                      <td className={`${cellPad} text-center font-mono ${gradeTextColor(sig.grade)}`} dir="ltr">
                        {sig.grade}
                      </td>
                      <td className={`${cellPad} font-medium ${st.colorClass}`}>
                        {st.label}
                      </td>
                      <td className={`${cellPad} text-[11px] ${ai.colorClass}`}>
                        {ai.label}
                      </td>
                      <td className={`${cellPad} text-left font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400`} dir="ltr">
                        {formatUtcTime(sig.candle_close_time).replace(' UTC', '')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
