import { API_BASE_URL } from '../services/api';

const STATUS_CARD_META = {
  checking: {
    accent: 'border-amber-200 bg-white',
    pill: 'border-amber-200 bg-amber-50 text-amber-800',
    title: 'Verifying API Connection',
  },
  connected: {
    accent: 'border-slate-200 bg-white',
    pill: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    title: 'API Service Online',
  },
  error: {
    accent: 'border-red-200 bg-white',
    pill: 'border-red-200 bg-red-50 text-red-800',
    title: 'API Service Unreachable',
  },
};

export default function ConnectionStatusCard({
  status,
  message,
  error,
  lastChecked,
  onRefresh,
}) {
  const meta = STATUS_CARD_META[status] || STATUS_CARD_META.checking;
  const isChecking = status === 'checking';

  return (
    <section
      className={`rounded-lg border p-5 shadow-xs transition-colors ${meta.accent}`}
      aria-label="Backend connection status"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${meta.pill}`}>
              GET /api/health/
            </span>
            <h2 className="text-sm font-semibold text-slate-900">{meta.title}</h2>
          </div>

          <p className="text-xs text-slate-600">{message}</p>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-[11px] text-slate-500">
            <span>
              Base URL: <code className="font-mono text-slate-700">{API_BASE_URL}</code>
            </span>
            {lastChecked && <span>Last checked: {lastChecked}</span>}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isChecking}
          className="inline-flex shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isChecking ? 'Checking...' : 'Re-check Connection'}
        </button>
      </div>
    </section>
  );
}
