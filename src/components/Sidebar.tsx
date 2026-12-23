import React from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  GitCompareArrows,
  Globe,
  Layers,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Wallet,
  X,
} from 'lucide-react';

export type NavTab =
  | 'overview'
  | 'signals'
  | 'universe'
  | 'backtest'
  | 'paper'
  | 'parity'
  | 'audits'
  | 'architecture';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  desktopDensity: boolean;
  onToggleDensity: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingOutboxCount: number;
  confirmedCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'لوحة المسح', icon: Activity },
  { id: 'signals', label: 'سجل الإشارات', icon: Layers },
  { id: 'universe', label: 'نطاق الأزواج', icon: Globe },
  { id: 'backtest', label: 'الاختبار التاريخي', icon: BarChart3 },
  { id: 'paper', label: 'المحفظة الافتراضية', icon: Wallet },
  { id: 'parity', label: 'تحليل النظام والمقارنة', icon: GitCompareArrows },
  { id: 'audits', label: 'بوابة التدقيق AI', icon: Cpu },
  { id: 'architecture', label: 'عقود n8n والتطبيق', icon: Monitor },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  isDark,
  onToggleTheme,
  desktopDensity,
  onToggleDensity,
  mobileOpen,
  onCloseMobile,
  pendingOutboxCount,
  confirmedCount,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#10161D] border-l border-slate-200 dark:border-slate-800/80">
      <div>
        {/* Wordmark */}
        <div className="flex items-center justify-between px-5 py-5 border-b border-slate-200 dark:border-slate-800/80">
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">
              Phoenix Crypto AI
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              تحليل حتمي · <span dir="ltr" className="font-mono">core3-v1</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 py-4 space-y-1" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'signals' && confirmedCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {confirmedCount}
                  </span>
                )}
                {item.id === 'architecture' && pendingOutboxCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {pendingOutboxCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Guardrails & View Preferences */}
      <div className="px-4 py-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
        <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
              SPOT LONG ONLY · 1×
            </div>
            <div>مراجعة يدوية فقط دون تنفيذ أوامر أو رافعة مالية.</div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'نهاري' : 'ليلي'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleDensity}
            title="تبديل كثافة العرض بين وضع الويب ووضع سطح المكتب"
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{desktopDensity ? 'مكثّف' : 'مريح'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 z-30">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
