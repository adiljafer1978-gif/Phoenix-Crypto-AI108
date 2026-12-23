import React, { useState } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import type { UniversePair } from '../../shared/types';
import { formatCompactUsdt, formatPrice } from '../utils/format';

interface MarketUniverseViewProps {
  pairs: UniversePair[];
  loading: boolean;
  onRefresh: () => void;
  onSaveSelection: (symbols: string[]) => Promise<void>;
}

export function MarketUniverseView({
  pairs,
  loading,
  onRefresh,
  onSaveSelection,
}: MarketUniverseViewProps) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(pairs.filter((p) => p.selectedForScan).map((p) => p.symbol))
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync if pairs loaded after mount
  React.useEffect(() => {
    if (pairs.length > 0 && selected.size === 0) {
      setSelected(new Set(pairs.filter((p) => p.selectedForScan).map((p) => p.symbol)));
    }
  }, [pairs, selected.size]);

  const toggle = (sym: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sym)) next.delete(sym);
      else if (next.size < 50) next.add(sym);
      return next;
    });
  };

  const eligibleCount = pairs.filter((p) => p.eligible).length;

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveSelection(Array.from(selected));
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            تدقيق السيولة ونطاق الأزواج ({selected.size} محدد · {eligibleCount} مؤهل)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تصفية أزواج Binance Spot حسب حجم التداول 24h والسبريد قبل إرسالها لدورة المسح <span className="font-mono" dir="ltr">POST /v1/scan</span>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث السيولة</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || selected.size === 0}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري الحفظ...' : savedNotice ? 'تم الحفظ' : 'حفظ القائمة'}</span>
          </button>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        {loading && pairs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">جاري جلب بيانات السيولة والسبريد من Binance Spot...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                  <th className="py-2.5 px-3 text-center font-medium w-12">مسح</th>
                  <th className="py-2.5 px-3 text-right font-medium">الزوج</th>
                  <th className="py-2.5 px-3 text-left font-medium" dir="ltr">Price</th>
                  <th className="py-2.5 px-3 text-left font-medium" dir="ltr">24h %</th>
                  <th className="py-2.5 px-3 text-left font-medium" dir="ltr">Quote Vol 24h</th>
                  <th className="py-2.5 px-3 text-left font-medium" dir="ltr">Spread %</th>
                  <th className="py-2.5 px-3 text-right font-medium">الأهلية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {pairs.map((p) => (
                  <tr
                    key={p.symbol}
                    onClick={() => toggle(p.symbol)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(p.symbol)}
                        onChange={() => toggle(p.symbol)}
                        className="accent-amber-600 cursor-pointer"
                        aria-label={`اختيار ${p.symbol}`}
                      />
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold" dir="ltr">{p.symbol}</td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatPrice(p.lastPrice)}</td>
                    <td className={`py-2 px-3 text-left font-mono tabular-nums ${p.priceChangePct24h >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                      {p.priceChangePct24h >= 0 ? '+' : ''}{p.priceChangePct24h.toFixed(2)}%
                    </td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{formatCompactUsdt(p.quoteVolume24h)}</td>
                    <td className="py-2 px-3 text-left font-mono tabular-nums" dir="ltr">{p.spreadPct.toFixed(3)}%</td>
                    <td className="py-2 px-3 text-[11px]">
                      {p.eligible ? (
                        <span className="text-emerald-600 dark:text-emerald-400">مؤهل</span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-mono" dir="ltr">
                          {p.exclusionReasons.join(' · ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
