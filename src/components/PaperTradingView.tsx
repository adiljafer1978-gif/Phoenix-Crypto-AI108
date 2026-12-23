import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { PaperWallet } from '../../shared/types';
import { formatPrice, formatUsdt, formatUtcTime } from '../utils/format';

interface PaperTradingViewProps {
  wallet: PaperWallet | null;
  onClosePosition: (positionId: string) => Promise<void>;
  onResetWallet: () => Promise<void>;
  onRefresh: () => void;
}

export function PaperTradingView({
  wallet,
  onClosePosition,
  onResetWallet,
  onRefresh,
}: PaperTradingViewProps) {
  const [closingId, setClosingId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  if (!wallet) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        جاري تحميل المحفظة الافتراضية...
      </div>
    );
  }

  const totalPnl = wallet.realized_pnl_usdt + wallet.unrealized_pnl_usdt;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            المحفظة الافتراضية (Paper Trading · SPOT LONG)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تستخدم نفس قواعد محرك المخاطر وقيود <span className="font-mono" dir="ltr">exchangeInfo</span> دون أي أوامر حقيقية أو رافعة مالية.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            تحديث الأسعار
          </button>
          <button
            type="button"
            onClick={async () => {
              setResetting(true);
              try {
                await onResetWallet();
              } finally {
                setResetting(false);
              }
            }}
            disabled={resetting}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة تعيين</span>
          </button>
        </div>
      </div>

      {/* Wallet KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#111820] divide-x divide-x-reverse divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">إجمالي حقوق الملكية</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums" dir="ltr">{formatUsdt(wallet.equity_usdt)}</div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">السيولة المتاحة (Spot)</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums" dir="ltr">{formatUsdt(wallet.cash_usdt)}</div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">الربح/الخسارة غير المحقق</div>
          <div className={`mt-1 text-lg font-bold font-mono tabular-nums ${wallet.unrealized_pnl_usdt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
            {formatUsdt(wallet.unrealized_pnl_usdt)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">صافي PnL التراكمي</div>
          <div className={`mt-1 text-lg font-bold font-mono tabular-nums ${totalPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
            {formatUsdt(totalPnl)}
          </div>
        </div>
        <div className="p-4 col-span-2 lg:col-span-1 border-t lg:border-t-0 border-slate-200 dark:border-slate-800">
          <div className="text-[11px] text-slate-500">المخاطرة المفتوحة</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums" dir="ltr">
            {wallet.open_risk_pct}%
          </div>
          <div className="text-[10px] font-mono text-slate-500" dir="ltr">{formatUsdt(wallet.open_risk_usdt)}</div>
        </div>
      </div>

      {/* Open Positions */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          المراكز الافتراضية المفتوحة ({wallet.positions.length})
        </div>
        {wallet.positions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد مراكز مفتوحة حالياً. يمكنك فتح مركز افتراضي من نافذة تفاصيل أي إشارة مؤكدة (<span className="font-mono" dir="ltr">CONFIRMED</span>).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                  <th className="py-2 px-3 text-right font-medium">الزوج</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Qty</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Entry</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Live</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">SL / TP</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Unrealized</th>
                  <th className="py-2 px-3 text-left font-medium">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {wallet.positions.map((pos) => (
                  <tr key={pos.position_id}>
                    <td className="py-2.5 px-3 font-mono font-semibold" dir="ltr">{pos.symbol}</td>
                    <td className="py-2.5 px-3 text-left font-mono tabular-nums" dir="ltr">{pos.quantity}</td>
                    <td className="py-2.5 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(pos.entry_price)}</td>
                    <td className="py-2.5 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(pos.current_price)}</td>
                    <td className="py-2.5 px-3 text-left font-mono tabular-nums text-[11px]" dir="ltr">
                      <span className="text-rose-500">{formatPrice(pos.stop_loss_price)}</span>
                      <span className="mx-1 text-slate-400">/</span>
                      <span className="text-emerald-500">{formatPrice(pos.take_profit_price)}</span>
                    </td>
                    <td className={`py-2.5 px-3 text-left font-mono tabular-nums font-medium ${pos.unrealized_pnl_usdt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                      {formatUsdt(pos.unrealized_pnl_usdt)} ({pos.unrealized_pnl_pct}%)
                    </td>
                    <td className="py-2.5 px-3 text-left">
                      <button
                        type="button"
                        disabled={closingId === pos.position_id}
                        onClick={async () => {
                          setClosingId(pos.position_id);
                          try {
                            await onClosePosition(pos.position_id);
                          } finally {
                            setClosingId(null);
                          }
                        }}
                        className="px-2.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {closingId === pos.position_id ? '...' : 'إغلاق افتراضي'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Closed Paper Trades */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          سجل الصفقات المغلقة ({wallet.trades.length})
        </div>
        {wallet.trades.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">لا توجد صفقات مغلقة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                  <th className="py-2 px-3 text-right font-medium">الزوج</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Entry</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Exit</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Fees</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Net PnL</th>
                  <th className="py-2 px-3 text-left font-medium" dir="ltr">Closed UTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {wallet.trades.map((t) => (
                  <tr key={t.trade_id}>
                    <td className="py-2 px-3 font-mono font-semibold" dir="ltr">{t.symbol}</td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(t.entry_price)}</td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(t.exit_price)}</td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums text-slate-500" dir="ltr">{formatUsdt(t.fees_usdt)}</td>
                    <td className={`py-2 px-3 text-left font-mono tabular-nums font-medium ${t.net_pnl_usdt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                      {formatUsdt(t.net_pnl_usdt)} ({t.net_pnl_pct}%)
                    </td>
                    <td className="py-2 px-3 text-left font-mono text-[11px] text-slate-500" dir="ltr">
                      {formatUtcTime(t.exit_time).replace(' UTC', '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
