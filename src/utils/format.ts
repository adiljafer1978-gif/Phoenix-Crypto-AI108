import type { AiAuditState, AiVerdict, IndicatorVerdict, SignalGrade, SignalStatus } from '../../shared/types';

export function formatPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1000) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  return n.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

export function formatUsdt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCompactUsdt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function formatUtcTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

export function verdictTextColor(v: IndicatorVerdict | string): string {
  if (v === 'BUY') return 'text-emerald-600 dark:text-emerald-400';
  if (v === 'SELL') return 'text-rose-600 dark:text-rose-400';
  if (v === 'NEUTRAL') return 'text-amber-600 dark:text-amber-400';
  return 'text-slate-500 dark:text-slate-400';
}

export function statusMeta(s: SignalStatus): { label: string; colorClass: string } {
  switch (s) {
    case 'CONFIRMED':
      return { label: 'مؤكدة', colorClass: 'text-emerald-600 dark:text-emerald-400' };
    case 'REJECTED':
      return { label: 'مرفوضة', colorClass: 'text-rose-600 dark:text-rose-400' };
    case 'INSUFFICIENT_DATA':
      return { label: 'بيانات ناقصة', colorClass: 'text-slate-500 dark:text-slate-400' };
  }
}

export function gradeTextColor(g: SignalGrade): string {
  if (g.startsWith('A')) return 'text-emerald-600 dark:text-emerald-400 font-semibold';
  if (g.startsWith('B')) return 'text-teal-600 dark:text-teal-400 font-semibold';
  if (g.startsWith('C')) return 'text-amber-600 dark:text-amber-400 font-semibold';
  if (g.startsWith('D') || g.startsWith('E')) return 'text-slate-600 dark:text-slate-300 font-medium';
  if (g === 'F') return 'text-slate-500 dark:text-slate-400';
  return 'text-rose-600 dark:text-rose-400';
}

export function auditStateMeta(state: AiAuditState, verdict?: AiVerdict | null): { label: string; colorClass: string } {
  if (state === 'COMPLETED' && verdict) {
    if (verdict === 'AI_AUDIT_PASS') {
      return { label: 'اجتاز التدقيق', colorClass: 'text-emerald-600 dark:text-emerald-400' };
    }
    if (verdict === 'AI_AUDIT_REJECT') {
      return { label: 'تحذير تدقيق', colorClass: 'text-rose-600 dark:text-rose-400' };
    }
    return { label: 'بيانات غير كافية', colorClass: 'text-amber-600 dark:text-amber-400' };
  }
  if (state === 'UNAVAILABLE') {
    return { label: 'غير متاح', colorClass: 'text-slate-500 dark:text-slate-400' };
  }
  return { label: 'بانتظار التدقيق', colorClass: 'text-amber-600 dark:text-amber-400' };
}
