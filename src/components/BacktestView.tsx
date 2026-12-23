import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Cpu, Play } from 'lucide-react';
import type { BacktestResult } from '../../shared/types';
import { formatPrice, formatUsdt } from '../utils/format';

interface BacktestViewProps {
  backtests: BacktestResult[];
  onRunBacktest: (params: {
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
  }) => Promise<BacktestResult>;
  onAuditBacktest: (backtestId: string) => Promise<void>;
}

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'APTUSDT', 'XRPUSDT', 'LINKUSDT', 'AVAXUSDT', 'SUIUSDT'];

export function BacktestView({ backtests, onRunBacktest, onAuditBacktest }: BacktestViewProps) {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [minGrade, setMinGrade] = useState<'A' | 'B' | 'C' | 'D' | 'E'>('C');
  const [stopLossPct, setStopLossPct] = useState(2.5);
  const [takeProfitPct, setTakeProfitPct] = useState(5.0);
  const [trailingStopPct, setTrailingStopPct] = useState(1.5);
  const [feeRatePct, setFeeRatePct] = useState(0.1);
  const [slippagePct, setSlippagePct] = useState(0.05);
  const [emaRecency, setEmaRecency] = useState(5);
  const [capital, setCapital] = useState(10000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [running, setRunning] = useState(false);
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(backtests[0]?.backtest_id ?? null);

  const active = backtests.find((b) => b.backtest_id === selectedId) ?? backtests[0] ?? null;

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunning(true);
    try {
      const res = await onRunBacktest({
        symbol,
        min_grade: minGrade,
        in_sample_ratio: 0.7,
        stop_loss_pct: stopLossPct,
        take_profit_pct: takeProfitPct,
        trailing_stop_pct: trailingStopPct,
        fee_rate_pct: feeRatePct,
        slippage_pct: slippagePct,
        virtual_capital_usdt: capital,
        risk_per_trade_pct: riskPct,
        ema_crossover_recency: emaRecency,
      });
      setSelectedId(res.backtest_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تنفيذ الاختبار التاريخي');
    } finally {
      setRunning(false);
    }
  };

  const handleAudit = async (id: string) => {
    setAuditingId(id);
    setError(null);
    try {
      await onAuditBacktest(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تشغيل تدقيق AI');
    } finally {
      setAuditingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          الاختبار التاريخي القابل لإعادة الإنتاج (Out-of-Sample)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          ينفذ نفس قواعد <span className="font-mono" dir="ltr">core3-v1</span> ومحرك المخاطر <span className="font-mono" dir="ltr">SPOT LONG ONLY</span> على شموع مغلقة بدون تسرب مستقبلي، مع احتساب الرسوم والانزلاق.
        </p>
      </div>

      {/* Config Form */}
      <form
        onSubmit={handleRun}
        className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-5 space-y-4"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">الزوج</span>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
            >
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">أدنى تصنيف</span>
            <select
              value={minGrade}
              onChange={(e) => setMinGrade(e.target.value as 'A' | 'B' | 'C' | 'D' | 'E')}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
            >
              {(['A', 'B', 'C', 'D', 'E'] as const).map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">وقف الخسارة %</span>
            <input
              type="number"
              step="0.1"
              min="0.5"
              max="20"
              value={stopLossPct}
              onChange={(e) => setStopLossPct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">الهدف %</span>
            <input
              type="number"
              step="0.1"
              min="0.5"
              max="40"
              value={takeProfitPct}
              onChange={(e) => setTakeProfitPct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">الوقف المتحرك %</span>
            <input
              type="number"
              step="0.1"
              min="0"
              max="15"
              value={trailingStopPct}
              onChange={(e) => setTrailingStopPct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">نافذة تقاطع EMA</span>
            <input
              type="number"
              min="1"
              max="20"
              value={emaRecency}
              onChange={(e) => setEmaRecency(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">رأس المال الافتراضي</span>
            <input
              type="number"
              step="500"
              min="100"
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">المخاطرة / صفقة %</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="5"
              value={riskPct}
              onChange={(e) => setRiskPct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">الرسوم %</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="0.5"
              value={feeRatePct}
              onChange={(e) => setFeeRatePct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">الانزلاق %</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="0.5"
              value={slippagePct}
              onChange={(e) => setSlippagePct(Number(e.target.value))}
              dir="ltr"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
            />
          </label>

          <div className="col-span-2 flex items-end">
            <button
              type="submit"
              disabled={running}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{running ? 'جاري الاختبار...' : 'تشغيل الاختبار التاريخي'}</span>
            </button>
          </div>
        </div>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </form>

      {/* Active Result */}
      {active ? (
        <div className="space-y-5">
          {/* History switcher */}
          {backtests.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {backtests.slice(0, 8).map((b) => (
                <button
                  key={b.backtest_id}
                  type="button"
                  onClick={() => setSelectedId(b.backtest_id)}
                  className={`px-3 py-1.5 text-[11px] font-mono rounded-md border whitespace-nowrap cursor-pointer ${
                    active.backtest_id === b.backtest_id
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                  dir="ltr"
                >
                  {b.symbol} · {b.min_grade}+ ({b.total_return_pct >= 0 ? '+' : ''}{b.total_return_pct}%)
                </button>
              ))}
            </div>
          )}

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-6 border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#111820] divide-x divide-x-reverse divide-slate-200 dark:divide-slate-800">
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">العائد الصافي</div>
              <div className={`mt-1 text-base font-bold font-mono tabular-nums ${active.total_return_pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                {active.total_return_pct >= 0 ? '+' : ''}{active.total_return_pct}%
              </div>
              <div className="text-[10px] font-mono text-slate-500" dir="ltr">{formatUsdt(active.total_return_usdt)}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">داخل / خارج العينة</div>
              <div className="mt-1 text-xs font-mono tabular-nums" dir="ltr">
                IS: {active.in_sample_return_pct}%
              </div>
              <div className={`text-xs font-mono tabular-nums ${active.out_of_sample_return_pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                OOS: {active.out_of_sample_return_pct}%
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">الصفقات / النجاح</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums">{active.total_trades}</div>
              <div className="text-[10px] font-mono text-slate-500">Win: {active.win_rate_pct}%</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">معامل الربحية</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums">{active.profit_factor}</div>
              <div className="text-[10px] font-mono text-slate-500">Exp: {formatUsdt(active.expectancy_usdt)}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">أقصى تراجع</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400" dir="ltr">
                -{active.max_drawdown_pct}%
              </div>
              <div className="text-[10px] text-slate-500">{active.candles_evaluated} شمعة</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">رسوم + انزلاق</div>
              <div className="mt-1 text-sm font-semibold font-mono tabular-nums">
                {formatUsdt(active.total_fees_usdt + active.total_slippage_usdt)}
              </div>
              <div className="text-[10px] text-slate-500">مخصومة بالكامل</div>
            </div>
          </div>

          {/* Equity Curve */}
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                منحنى رأس المال — <span className="font-mono" dir="ltr">{active.symbol} ({active.data_snapshot_id})</span>
              </h3>
              <button
                type="button"
                onClick={() => handleAudit(active.backtest_id)}
                disabled={auditingId === active.backtest_id}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{auditingId === active.backtest_id ? 'جاري النقد...' : 'نقد AI للنتائج (deepseek-r1)'}</span>
              </button>
            </div>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={active.equity_curve} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="phxEq" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} minTickGap={40} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} domain={['auto', 'auto']} width={62} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#10161D',
                      borderColor: '#334155',
                      fontSize: '12px',
                      color: '#f1f5f9',
                    }}
                  />
                  <Area type="monotone" dataKey="equity" name="Equity (USDT)" stroke="#d97706" fill="url(#phxEq)" strokeWidth={1.8} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Backtest Trades */}
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              سجل الصفقات المحاكاة ({active.trades.length})
            </div>
            {active.trades.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                لم تتحقق شروط الدخول لجميع المحركات الأساسية ضمن هذه النافذة الزمنية وأدنى تصنيف مختار ({active.min_grade}). جرّب خفض التصنيف أو زيادة نافذة تقاطع EMA لإعادة الفحص.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                      <th className="py-2 px-3 text-right font-medium">القسم</th>
                      <th className="py-2 px-3 text-center font-medium">التصنيف</th>
                      <th className="py-2 px-3 text-left font-medium" dir="ltr">Entry</th>
                      <th className="py-2 px-3 text-left font-medium" dir="ltr">Exit</th>
                      <th className="py-2 px-3 text-right font-medium">سبب الخروج</th>
                      <th className="py-2 px-3 text-left font-medium" dir="ltr">Fees</th>
                      <th className="py-2 px-3 text-left font-medium" dir="ltr">Net PnL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {active.trades.map((t, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-500" dir="ltr">{t.segment}</td>
                        <td className="py-2 px-3 text-center font-mono" dir="ltr">{t.grade}</td>
                        <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(t.entry_price)}</td>
                        <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(t.exit_price)}</td>
                        <td className="py-2 px-3 text-[11px] font-mono" dir="ltr">{t.exit_reason}</td>
                        <td className="py-2 px-3 text-left font-mono tabular-nums text-slate-500" dir="ltr">{formatUsdt(t.fees_usdt)}</td>
                        <td className={`py-2 px-3 text-left font-mono tabular-nums font-medium ${t.net_pnl_usdt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                          {t.net_pnl_usdt >= 0 ? '+' : ''}{formatUsdt(t.net_pnl_usdt)} ({t.net_pnl_pct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          شغّل أول اختبار تاريخي على بيانات Binance Spot 30m الحقيقية لفحص الأداء داخل وخارج العينة.
        </div>
      )}
    </div>
  );
}
