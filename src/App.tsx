import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, RefreshCw } from 'lucide-react';
import type {
  AiAuditRecord,
  AppSettings,
  BacktestResult,
  ChartPayload,
  GovernanceItem,
  HealthPayload,
  LocalAiModelRole,
  OutboxEvent,
  PaperWallet,
  ParityComparisonRecord,
  ScanRun,
  SignalRecord,
  UniversePair,
} from '../shared/types';
import { AiAuditView } from './components/AiAuditView';
import { ArchitectureView } from './components/ArchitectureView';
import { BacktestView } from './components/BacktestView';
import { MarketUniverseView } from './components/MarketUniverseView';
import { OverviewView } from './components/OverviewView';
import { PaperTradingView } from './components/PaperTradingView';
import { ParityAnalysisView } from './components/ParityAnalysisView';
import { Sidebar, type NavTab } from './components/Sidebar';
import { SignalDrawer } from './components/SignalDrawer';
import { SignalsView } from './components/SignalsView';
import { phoenixApi } from './utils/api';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'لوحة المسح الحتمي',
  signals: 'سجل الإشارات',
  universe: 'نطاق الأزواج والسيولة',
  backtest: 'الاختبار التاريخي',
  paper: 'المحفظة الافتراضية',
  parity: 'تحليل النظام والمقارنة',
  audits: 'بوابة التدقيق AI',
  architecture: 'عقود n8n وتطبيق سطح المكتب',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [isDark, setIsDark] = useState(true);
  const [desktopDensity, setDesktopDensity] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [runs, setRuns] = useState<ScanRun[]>([]);
  const [signals, setSignals] = useState<SignalRecord[]>([]);
  const [audits, setAudits] = useState<AiAuditRecord[]>([]);
  const [backtests, setBacktests] = useState<BacktestResult[]>([]);
  const [paper, setPaper] = useState<PaperWallet | null>(null);
  const [universe, setUniverse] = useState<UniversePair[]>([]);
  const [universeLoading, setUniverseLoading] = useState(false);
  const [parity, setParity] = useState<ParityComparisonRecord[]>([]);
  const [governance, setGovernance] = useState<GovernanceItem[]>([]);
  const [outbox, setOutbox] = useState<OutboxEvent[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [specs, setSpecs] = useState<Awaited<ReturnType<typeof phoenixApi.getSpecs>> | null>(null);

  const [activeSymbol, setActiveSymbol] = useState('BTCUSDT');
  const [chart, setChart] = useState<ChartPayload | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);

  const [inspectedSignalId, setInspectedSignalId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const autoScannedRef = useRef(false);

  // Sync Tailwind v4 class-based dark mode
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const loadCoreState = useCallback(async () => {
    const [h, r, s, a, b, p, par, ob, strat, sp] = await Promise.all([
      phoenixApi.getHealth(),
      phoenixApi.getRuns(),
      phoenixApi.getSignals(),
      phoenixApi.getAudits(),
      phoenixApi.getBacktests(),
      phoenixApi.getPaper(),
      phoenixApi.getParity(),
      phoenixApi.getOutbox(),
      phoenixApi.getStrategy(),
      phoenixApi.getSpecs(),
    ]);
    setHealth(h);
    setRuns(r);
    setSignals(s);
    setAudits(a);
    setBacktests(b);
    setPaper(p);
    setParity(par.comparisons);
    setGovernance(par.governance);
    setOutbox(ob);
    setSettings(strat.settings);
    setSpecs(sp);
    return { r, s };
  }, []);

  const loadChart = useCallback(async (symbol: string) => {
    setChartLoading(true);
    setChartError(null);
    try {
      const c = await phoenixApi.getChart(symbol);
      setChart(c);
    } catch (err) {
      setChartError(err instanceof Error ? err.message : 'تعذّر جلب الشموع');
    } finally {
      setChartLoading(false);
    }
  }, []);

  const loadUniverse = useCallback(async () => {
    setUniverseLoading(true);
    try {
      const list = await phoenixApi.getUniverse();
      setUniverse(list);
    } finally {
      setUniverseLoading(false);
    }
  }, []);

  const handleStartScan = useCallback(async () => {
    setBootError(null);
    try {
      const res = await phoenixApi.startScan();
      setActiveRunId(res.run_id);
      const r = await phoenixApi.getRuns();
      setRuns(r);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'تعذّر بدء دورة المسح');
    }
  }, []);

  // Initial load — triggers one live Binance Spot scan if no signals exist yet
  useEffect(() => {
    (async () => {
      try {
        const { r, s } = await loadCoreState();
        if (s.length === 0 && r.length === 0 && !autoScannedRef.current) {
          autoScannedRef.current = true;
          await handleStartScan();
        } else if (r[0] && (r[0].status === 'RUNNING' || r[0].status === 'QUEUED')) {
          setActiveRunId(r[0].run_id);
        }
      } catch (err) {
        setBootError(err instanceof Error ? err.message : 'تعذّر الاتصال بخادم Phoenix');
      }
    })();
  }, [loadCoreState, handleStartScan]);

  // Load chart whenever activeSymbol changes
  useEffect(() => {
    void loadChart(activeSymbol);
  }, [activeSymbol, loadChart]);

  // Load live liquidity universe when opening Universe tab
  useEffect(() => {
    if (activeTab === 'universe' && universe.length === 0) {
      void loadUniverse();
    }
  }, [activeTab, universe.length, loadUniverse]);

  // Poll active scan run smoothly until terminal state
  useEffect(() => {
    if (!activeRunId) return;
    const timer = setInterval(async () => {
      try {
        const { run } = await phoenixApi.getRun(activeRunId);
        const [allRuns, allSignals, ob] = await Promise.all([
          phoenixApi.getRuns(),
          phoenixApi.getSignals(),
          phoenixApi.getOutbox(),
        ]);
        setRuns(allRuns);
        setSignals(allSignals);
        setOutbox(ob);
        if (run.status === 'COMPLETED' || run.status === 'PARTIAL' || run.status === 'FAILED' || run.status === 'CANCELLED') {
          setActiveRunId(null);
          const h = await phoenixApi.getHealth();
          setHealth(h);
        }
      } catch {
        setActiveRunId(null);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRunId]);

  const latestRun = runs[0] ?? null;
  const isScanning = Boolean(latestRun && (latestRun.status === 'RUNNING' || latestRun.status === 'QUEUED'));
  const inspectedSignal = signals.find((s) => s.signal_id === inspectedSignalId) ?? null;
  const confirmedCount = signals.filter((s) => s.status === 'CONFIRMED').length;
  const pendingOutboxCount = outbox.filter((e) => e.status === 'PENDING_RETRY').length;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        desktopDensity={desktopDensity}
        onToggleDensity={() => setDesktopDensity((v) => !v)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        pendingOutboxCount={pendingOutboxCount}
        confirmedCount={confirmedCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0B1117]/90 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleStartScan}
            disabled={isScanning}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'جاري المسح...' : 'مسح 30m مباشر'}</span>
          </button>
        </header>

        {/* Main Viewport */}
        <main className={`flex-1 w-full max-w-[1440px] mx-auto ${desktopDensity ? 'p-3.5 sm:p-4' : 'p-4 sm:p-6'}`}>
          {bootError && (
            <div className="mb-4 px-4 py-2.5 rounded-md border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
              {bootError}
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              health={health}
              signals={signals}
              latestRun={latestRun}
              isScanning={isScanning}
              onStartScan={handleStartScan}
              chart={chart}
              chartLoading={chartLoading}
              chartError={chartError}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
              onInspectSignal={(sig) => setInspectedSignalId(sig.signal_id)}
              compact={desktopDensity}
            />
          )}

          {activeTab === 'signals' && (
            <SignalsView
              signals={signals}
              onInspectSignal={(sig) => setInspectedSignalId(sig.signal_id)}
              compact={desktopDensity}
            />
          )}

          {activeTab === 'universe' && (
            <MarketUniverseView
              pairs={universe}
              loading={universeLoading}
              onRefresh={loadUniverse}
              onSaveSelection={async (symbols) => {
                const updated = await phoenixApi.updateSettings({ selectedSymbols: symbols });
                setSettings(updated);
                await loadUniverse();
              }}
            />
          )}

          {activeTab === 'backtest' && (
            <BacktestView
              backtests={backtests}
              onRunBacktest={async (params) => {
                const res = await phoenixApi.runBacktest(params);
                const list = await phoenixApi.getBacktests();
                setBacktests(list);
                return res;
              }}
              onAuditBacktest={async (backtestId) => {
                await phoenixApi.runAudit({
                  target_type: 'BACKTEST',
                  target_id: backtestId,
                  role: 'deepseek-r1:7b',
                });
                const [a, b] = await Promise.all([phoenixApi.getAudits(), phoenixApi.getBacktests()]);
                setAudits(a);
                setBacktests(b);
                setActiveTab('audits');
              }}
            />
          )}

          {activeTab === 'paper' && (
            <PaperTradingView
              wallet={paper}
              onRefresh={async () => {
                setPaper(await phoenixApi.getPaper());
              }}
              onClosePosition={async (posId) => {
                setPaper(await phoenixApi.closePaperPosition(posId));
              }}
              onResetWallet={async () => {
                setPaper(await phoenixApi.resetPaperWallet());
              }}
            />
          )}

          {activeTab === 'parity' && (
            <ParityAnalysisView
              comparisons={parity}
              governance={governance}
              onSubmitCompare={async (payload) => {
                await phoenixApi.submitParityCompare(payload);
                const res = await phoenixApi.getParity();
                setParity(res.comparisons);
              }}
              onToggleGovernance={async (id, resolved, proofNote) => {
                await phoenixApi.updateGovernance(id, { resolved, proof_note: proofNote });
                const res = await phoenixApi.getParity();
                setGovernance(res.governance);
              }}
            />
          )}

          {activeTab === 'audits' && (
            <AiAuditView
              audits={audits}
              health={health}
              onAuditStrategy={async (role: LocalAiModelRole) => {
                await phoenixApi.runAudit({
                  target_type: 'STRATEGY',
                  target_id: 'core3-v1',
                  role,
                });
                setAudits(await phoenixApi.getAudits());
              }}
            />
          )}

          {activeTab === 'architecture' && (
            <ArchitectureView
              health={health}
              outbox={outbox}
              settings={settings}
              specs={specs}
              onRetryOutbox={async (eventId) => {
                await phoenixApi.retryOutbox(eventId);
                setOutbox(await phoenixApi.getOutbox());
              }}
              onSaveSettings={async (patch) => {
                setSettings(await phoenixApi.updateSettings(patch));
              }}
            />
          )}
        </main>
      </div>

      {/* Signal Inspector Drawer */}
      <SignalDrawer
        signal={inspectedSignal}
        audits={audits}
        onClose={() => setInspectedSignalId(null)}
        onRunAudit={async (signalId) => {
          await phoenixApi.runAudit({ target_type: 'SIGNAL', target_id: signalId });
          const [a, s, ob] = await Promise.all([
            phoenixApi.getAudits(),
            phoenixApi.getSignals(),
            phoenixApi.getOutbox(),
          ]);
          setAudits(a);
          setSignals(s);
          setOutbox(ob);
        }}
        onOpenPaper={async (signalId) => {
          const { wallet } = await phoenixApi.openPaperPosition(signalId);
          setPaper(wallet);
        }}
        onSelectChartSymbol={(sym) => {
          setActiveSymbol(sym);
          setActiveTab('overview');
        }}
      />
    </div>
  );
}
