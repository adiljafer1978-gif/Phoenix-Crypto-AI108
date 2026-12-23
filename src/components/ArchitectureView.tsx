import React, { useState } from 'react';
import { Copy, RefreshCw, Save } from 'lucide-react';
import type { AppSettings, HealthPayload, OutboxEvent } from '../../shared/types';
import { formatUtcTime } from '../utils/format';

interface ArchitectureViewProps {
  health: HealthPayload | null;
  outbox: OutboxEvent[];
  settings: AppSettings | null;
  specs: {
    workflows: Array<{ code: string; name: string; trigger: string; steps: string }>;
    sample_event: Record<string, unknown>;
    desktop_tauri_spec: {
      framework: string;
      window: { title: string; width: number; height: number; minWidth: number; minHeight: number };
      local_binding: string;
      notes: string;
    };
  } | null;
  onRetryOutbox: (eventId: string) => Promise<void>;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const API_ENDPOINTS = [
  { direction: 'n8n → Phoenix', endpoint: 'POST /v1/scan', purpose: 'بدء دورة مسح 30m وإعادة run_id فوراً' },
  { direction: 'n8n → Phoenix', endpoint: 'GET /v1/runs/{run_id}', purpose: 'حالة الدورة والنتائج والأزواج المستبعدة' },
  { direction: 'n8n → Phoenix', endpoint: 'POST /v1/backtests', purpose: 'تشغيل اختبار تاريخي قابل لإعادة الإنتاج' },
  { direction: 'n8n → Phoenix', endpoint: 'POST /v1/audits', purpose: 'طلب تدقيق AI معزول لإشارة أو اختبار' },
  { direction: 'n8n → Phoenix', endpoint: 'GET /v1/health', purpose: 'فحص صحة Binance والساعة والبوابة والـ Outbox' },
  { direction: 'Phoenix → n8n', endpoint: 'POST /webhook/phoenix-events', purpose: 'تسليم إشارة جديدة أو تدقيق مكتمل أو خطأ' },
];

const FAILURE_MATRIX = [
  { case: 'فجوة أو شمعة تالفة', behavior: 'إعادة الجلب من REST، واستبعاد العملة إن بقي الخلل' },
  { case: 'توقف Ollama / AI Gateway', behavior: 'الإشارة الحتمية تصدر طبيعياً مع ai_audit: UNAVAILABLE' },
  { case: 'توقف n8n', behavior: 'يحفظ Phoenix الأحداث في Outbox ويعيد إرسالها عند العودة' },
  { case: 'توقف Phoenix', behavior: 'يرسل n8n W4 تنبيهاً فقط، ولا يوجد أي حساب بديل داخل W4' },
  { case: 'تجاوز حدود Binance (429)', behavior: 'تهدئة تلقائية وفق Retry-After دون إغراق الخادم' },
];

export function ArchitectureView({
  health,
  outbox,
  settings,
  specs,
  onRetryOutbox,
  onSaveSettings,
}: ArchitectureViewProps) {
  const [webhookUrl, setWebhookUrl] = useState(settings?.webhookTargetUrl ?? 'http://127.0.0.1:5678/webhook/phoenix-events');
  const [emaRecency, setEmaRecency] = useState(settings?.emaCrossoverRecencyCandles ?? 5);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await onSaveSettings({
      webhookTargetUrl: webhookUrl,
      emaCrossoverRecencyCandles: emaRecency,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleCopyContract = async () => {
    if (!specs) return;
    await navigator.clipboard.writeText(JSON.stringify(specs, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            عقود ربط n8n وبنية تطبيق سطح المكتب (Web & Desktop)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            لا يتصل n8n بقاعدة البيانات أو Ollama مباشرة؛ كل تبادل يمر عبر Phoenix REST API مع مفتاح محلي في الترويسة <span className="font-mono" dir="ltr">X-API-Key</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopyContract}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>{copied ? 'تم نسخ المواصفة' : 'نسخ مواصفة W1–W5'}</span>
        </button>
      </div>

      {/* API Contracts Table */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold">عقود REST API و Webhook</h3>
          <span className="text-[11px] font-mono text-slate-500" dir="ltr">
            Key Fingerprint: {health?.api_key_fingerprint ?? '—'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                <th className="py-2 px-4 text-left font-medium" dir="ltr">Direction</th>
                <th className="py-2 px-4 text-left font-medium" dir="ltr">Endpoint</th>
                <th className="py-2 px-4 text-right font-medium">الغرض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {API_ENDPOINTS.map((row) => (
                <tr key={row.endpoint}>
                  <td className="py-2 px-4 font-mono text-[11px] text-slate-500" dir="ltr">{row.direction}</td>
                  <td className="py-2 px-4 font-mono font-semibold text-amber-700 dark:text-amber-400" dir="ltr">{row.endpoint}</td>
                  <td className="py-2 px-4 text-slate-700 dark:text-slate-300">{row.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* n8n W1-W5 Thin Orchestration Layer */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          مسارات n8n الخفيفة (W1 – W5) دون إعادة بناء Workflow الحالي
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0D131A]">
                <th className="py-2 px-4 text-center font-medium w-16">المسار</th>
                <th className="py-2 px-4 text-right font-medium">الاسم</th>
                <th className="py-2 px-4 text-right font-medium">المشغّل</th>
                <th className="py-2 px-4 text-right font-medium">الخطوات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(specs?.workflows ?? []).map((w) => (
                <tr key={w.code}>
                  <td className="py-2.5 px-4 text-center font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">{w.code}</td>
                  <td className="py-2.5 px-4 font-medium">{w.name}</td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">{w.trigger}</td>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{w.steps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Outbox Queue & Settings */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            صندوق الأحداث (Outbox · {outbox.length})
          </div>
          {outbox.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              تُحفظ هنا كل أحداث signal.created و audit.completed قبل إرسالها إلى n8n W2 لمنع الفقدان.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-72 overflow-y-auto">
              {outbox.slice(0, 20).map((evt) => (
                <div key={evt.event_id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono font-semibold" dir="ltr">
                      {evt.event_type} · <span className="text-amber-600 dark:text-amber-400">{evt.status}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate" dir="ltr">
                      {evt.signal_id ?? evt.event_id}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      محاولات: {evt.attempts} · {formatUtcTime(evt.updated_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={retryingId === evt.event_id}
                    onClick={async () => {
                      setRetryingId(evt.event_id);
                      try {
                        await onRetryOutbox(evt.event_id);
                      } finally {
                        setRetryingId(null);
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${retryingId === evt.event_id ? 'animate-spin' : ''}`} />
                    <span>إعادة</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Runtime Config & Desktop Packaging Info */}
        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-4 space-y-4">
          <h3 className="text-sm font-semibold">إعدادات الربط المحلي وحزمة Desktop</h3>
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">عنوان n8n W2 Webhook المحلي</span>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">نافذة تقاطع EMA9/EMA21 الحديث (عدد الشموع — يوثق في المقارنة)</span>
              <input
                type="number"
                min="1"
                max="30"
                value={emaRecency}
                onChange={(e) => setEmaRecency(Number(e.target.value))}
                dir="ltr"
                className="w-28 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saved ? 'تم الحفظ' : 'حفظ الإعدادات'}</span>
            </button>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 text-xs space-y-1 text-slate-600 dark:text-slate-400">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              تغليف سطح المكتب ({specs?.desktop_tauri_spec.framework ?? 'Tauri v2'})
            </div>
            <div>
              تعمل نفس واجهة Web React/Vite داخل نافذة سطح مكتب مستقلة (1440×900) مرتبطة بـ <span className="font-mono" dir="ltr">127.0.0.1</span> دون أي مفاتيح تداول أو نقاط تنفيذ أوامر.
            </div>
          </div>
        </section>
      </div>

      {/* Failure Handling Matrix */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          مصفوفة الأمان ومعالجة الأعطال (عند الشك لا تصدر إشارة)
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {FAILURE_MATRIX.map((row) => (
            <div key={row.case} className="px-4 py-2.5 grid sm:grid-cols-3 gap-2 text-xs">
              <div className="font-medium text-slate-900 dark:text-slate-100">{row.case}</div>
              <div className="sm:col-span-2 text-slate-600 dark:text-slate-400">{row.behavior}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
