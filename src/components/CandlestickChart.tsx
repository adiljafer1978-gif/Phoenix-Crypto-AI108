import React, { useMemo, useState } from 'react';
import type { ChartPayload } from '../../shared/types';
import { formatPrice } from '../utils/format';

interface CandlestickChartProps {
  chart: ChartPayload | null;
  loading: boolean;
  error: string | null;
  height?: number;
}

export function CandlestickChart({ chart, loading, error, height = 340 }: CandlestickChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showEmas, setShowEmas] = useState(true);
  const [showSt, setShowSt] = useState(true);

  const dims = useMemo(() => {
    const width = 920;
    const padLeft = 10;
    const padRight = 72;
    const padTop = 16;
    const padBottom = 18;
    const mainHeight = Math.round(height * 0.7);
    const macdTop = mainHeight + 18;
    const macdHeight = height - macdTop - padBottom;
    return { width, padLeft, padRight, padTop, mainHeight, macdTop, macdHeight, plotW: width - padLeft - padRight };
  }, [height]);

  const seriesStats = useMemo(() => {
    if (!chart || chart.candles.length === 0) return null;
    const list = chart.candles;
    let minP = Infinity;
    let maxP = -Infinity;
    let maxAbsHist = 1e-12;

    for (const c of list) {
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (showSt && c.supertrend !== null) {
        if (c.supertrend < minP) minP = c.supertrend;
        if (c.supertrend > maxP) maxP = c.supertrend;
      }
      if (c.macdHist !== null && Math.abs(c.macdHist) > maxAbsHist) {
        maxAbsHist = Math.abs(c.macdHist);
      }
    }

    const span = Math.max(maxP - minP, maxP * 0.005);
    minP -= span * 0.06;
    maxP += span * 0.06;
    return { minP, maxP, span: maxP - minP, maxAbsHist };
  }, [chart, showSt]);

  if (loading) {
    return (
      <div
        className="w-full flex items-center justify-center border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/50 dark:bg-[#0D131A] text-xs text-slate-500 dark:text-slate-400"
        style={{ height }}
      >
        جاري جلب شموع Binance Spot 30m وحساب EMA و SuperTrend و MACD...
      </div>
    );
  }

  if (error || !chart || !seriesStats || chart.candles.length === 0) {
    return (
      <div
        className="w-full flex items-center justify-center border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/50 dark:bg-[#0D131A] text-xs text-rose-600 dark:text-rose-400 px-4 text-center"
        style={{ height }}
      >
        {error ? `تعذّر تحميل الرسم البياني: ${error}` : 'اختر زوجاً من الجدول لعرض الشموع والمؤشرات الحتمية.'}
      </div>
    );
  }

  const list = chart.candles;
  const xAt = (i: number) => dims.padLeft + ((i + 0.5) / list.length) * dims.plotW;
  const yAt = (price: number) => dims.padTop + ((seriesStats.maxP - price) / seriesStats.span) * (dims.mainHeight - dims.padTop);
  const candleW = Math.max(2, (dims.plotW / list.length) * 0.68);

  const buildLinePath = (getter: (c: ChartPayload['candles'][number]) => number | null) => {
    let d = '';
    let penDown = false;
    for (let i = 0; i < list.length; i++) {
      const val = getter(list[i]);
      if (val === null) {
        penDown = false;
        continue;
      }
      const x = xAt(i).toFixed(1);
      const y = yAt(val).toFixed(1);
      d += penDown ? ` L ${x} ${y}` : ` M ${x} ${y}`;
      penDown = true;
    }
    return d;
  };

  // SuperTrend split segments by UP/DOWN
  const stUpSegments: string[] = [];
  const stDownSegments: string[] = [];
  let curSeg = '';
  let curDir: 'UP' | 'DOWN' | null = null;
  for (let i = 0; i < list.length; i++) {
    const val = list[i].supertrend;
    const dir = list[i].supertrendDir;
    if (val === null || dir === null) {
      if (curSeg && curDir === 'UP') stUpSegments.push(curSeg);
      if (curSeg && curDir === 'DOWN') stDownSegments.push(curSeg);
      curSeg = '';
      curDir = null;
      continue;
    }
    const pt = `${xAt(i).toFixed(1)} ${yAt(val).toFixed(1)}`;
    if (dir !== curDir) {
      if (curSeg && curDir === 'UP') stUpSegments.push(curSeg);
      if (curSeg && curDir === 'DOWN') stDownSegments.push(curSeg);
      curSeg = `M ${pt}`;
      curDir = dir;
    } else {
      curSeg += ` L ${pt}`;
    }
  }
  if (curSeg && curDir === 'UP') stUpSegments.push(curSeg);
  if (curSeg && curDir === 'DOWN') stDownSegments.push(curSeg);

  const macdZeroY = dims.macdTop + dims.macdHeight / 2;
  const activeIdx = hoverIdx !== null ? hoverIdx : Math.min(chart.referenceIndex, list.length - 1);
  const active = list[activeIdx];
  const priceTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => seriesStats.maxP - t * seriesStats.span);

  return (
    <div className="space-y-2">
      {/* Inline Legend & Toggles (zero pills, clean controls) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400" dir="ltr">
          <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">{chart.symbol} · 30m</span>
          <span className="font-mono tabular-nums">O {formatPrice(active.open)}</span>
          <span className="font-mono tabular-nums">H {formatPrice(active.high)}</span>
          <span className="font-mono tabular-nums">L {formatPrice(active.low)}</span>
          <span className={`font-mono tabular-nums font-medium ${active.close >= active.open ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            C {formatPrice(active.close)}
          </span>
          <span className="font-mono tabular-nums text-slate-500">
            {active.timeLabel} UTC {active.isForming ? '(قيد التكوين)' : activeIdx === chart.referenceIndex ? '(الشمعة المرجعية)' : ''}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <button
            type="button"
            onClick={() => setShowEmas((v) => !v)}
            className={`cursor-pointer transition-opacity whitespace-nowrap ${showEmas ? 'opacity-100 text-slate-900 dark:text-slate-100 font-medium' : 'opacity-45 text-slate-500'}`}
          >
            EMA 9/21/50
          </button>
          <button
            type="button"
            onClick={() => setShowSt((v) => !v)}
            className={`cursor-pointer transition-opacity whitespace-nowrap ${showSt ? 'opacity-100 text-slate-900 dark:text-slate-100 font-medium' : 'opacity-45 text-slate-500'}`}
          >
            SuperTrend
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131A]" dir="ltr">
        <svg
          viewBox={`0 0 ${dims.width} ${height}`}
          className="w-full h-auto block select-none"
          style={{ minWidth: 620 }}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * dims.width;
            const i = Math.round(((relX - dims.padLeft) / dims.plotW) * list.length - 0.5);
            if (i >= 0 && i < list.length) setHoverIdx(i);
          }}
        >
          {/* Price Gridlines */}
          {priceTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={idx}>
                <line
                  x1={dims.padLeft}
                  x2={dims.width - dims.padRight}
                  y1={y}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800/80"
                  strokeWidth="1"
                  strokeDasharray={idx === 0 || idx === 4 ? undefined : '2 3'}
                />
                <text
                  x={dims.width - dims.padRight + 6}
                  y={y + 3.5}
                  className="fill-slate-500 dark:fill-slate-400 font-mono"
                  fontSize="10"
                >
                  {formatPrice(tick)}
                </text>
              </g>
            );
          })}

          {/* Vertical Reference Marker for Last Closed Candle (index 998 rule) */}
          {chart.referenceIndex >= 0 && chart.referenceIndex < list.length && (
            <line
              x1={xAt(chart.referenceIndex)}
              x2={xAt(chart.referenceIndex)}
              y1={dims.padTop}
              y2={dims.macdTop + dims.macdHeight}
              stroke="#d97706"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.7"
            />
          )}

          {/* Hover Crosshair */}
          {hoverIdx !== null && (
            <line
              x1={xAt(hoverIdx)}
              x2={xAt(hoverIdx)}
              y1={dims.padTop}
              y2={dims.macdTop + dims.macdHeight}
              className="stroke-slate-400/50"
              strokeWidth="1"
            />
          )}

          {/* Candlesticks */}
          {list.map((c, i) => {
            const x = xAt(i);
            const isBull = c.close >= c.open;
            const color = c.isForming ? '#94a3b8' : isBull ? '#10b981' : '#ef4444';
            const bodyTop = yAt(Math.max(c.open, c.close));
            const bodyBottom = yAt(Math.min(c.open, c.close));
            const bodyH = Math.max(1.2, bodyBottom - bodyTop);
            return (
              <g key={c.openTime} opacity={c.isForming ? 0.55 : 0.95}>
                <line x1={x} x2={x} y1={yAt(c.high)} y2={yAt(c.low)} stroke={color} strokeWidth="1" />
                <rect x={x - candleW / 2} y={bodyTop} width={candleW} height={bodyH} fill={color} rx="0.5" />
              </g>
            );
          })}

          {/* EMA 9 / 21 / 50 */}
          {showEmas && (
            <>
              <path d={buildLinePath((c) => c.ema9)} fill="none" stroke="#f59e0b" strokeWidth="1.25" />
              <path d={buildLinePath((c) => c.ema21)} fill="none" stroke="#38bdf8" strokeWidth="1.25" />
              <path d={buildLinePath((c) => c.ema50)} fill="none" stroke="#a855f7" strokeWidth="1.2" opacity="0.85" />
            </>
          )}

          {/* SuperTrend Line */}
          {showSt && (
            <>
              {stUpSegments.map((d, i) => (
                <path key={`u${i}`} d={d} fill="none" stroke="#10b981" strokeWidth="1.5" strokeDasharray="4 2" />
              ))}
              {stDownSegments.map((d, i) => (
                <path key={`d${i}`} d={d} fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 2" />
              ))}
            </>
          )}

          {/* MACD Sub-pane Separator & Label */}
          <line
            x1={dims.padLeft}
            x2={dims.width - dims.padRight}
            y1={dims.macdTop - 4}
            y2={dims.macdTop - 4}
            className="stroke-slate-200 dark:stroke-slate-800"
            strokeWidth="1"
          />
          <text
            x={dims.padLeft + 4}
            y={dims.macdTop + 9}
            className="fill-slate-500 dark:fill-slate-400 font-mono"
            fontSize="9.5"
          >
            MACD Histogram (120/180/40)
          </text>
          <line
            x1={dims.padLeft}
            x2={dims.width - dims.padRight}
            y1={macdZeroY}
            y2={macdZeroY}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />

          {/* MACD Histogram Bars */}
          {list.map((c, i) => {
            if (c.macdHist === null) return null;
            const x = xAt(i);
            const norm = c.macdHist / seriesStats.maxAbsHist;
            const barH = Math.max(1, Math.abs(norm) * (dims.macdHeight * 0.44));
            const y = c.macdHist >= 0 ? macdZeroY - barH : macdZeroY;
            return (
              <rect
                key={`mh${c.openTime}`}
                x={x - candleW / 2}
                y={y}
                width={candleW}
                height={barH}
                fill={c.macdHist >= 0 ? '#10b981' : '#ef4444'}
                opacity="0.72"
              />
            );
          })}
        </svg>
      </div>

      {/* Indicator Color Key */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
        <span><span className="inline-block w-2.5 h-0.5 bg-amber-500 align-middle mr-1" />EMA 9</span>
        <span><span className="inline-block w-2.5 h-0.5 bg-sky-400 align-middle mr-1" />EMA 21</span>
        <span><span className="inline-block w-2.5 h-0.5 bg-purple-500 align-middle mr-1" />EMA 50</span>
        <span><span className="inline-block w-2.5 h-0.5 bg-emerald-500 align-middle mr-1" />SuperTrend UP</span>
        <span><span className="inline-block w-2.5 h-0.5 bg-rose-500 align-middle mr-1" />SuperTrend DOWN</span>
        <span><span className="inline-block w-2.5 h-0.5 bg-amber-600 align-middle mr-1" />Ref Candle (998)</span>
      </div>
    </div>
  );
}
