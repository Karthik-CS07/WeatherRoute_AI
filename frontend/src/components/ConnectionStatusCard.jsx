import { API_BASE_URL } from '../services/api';

const STATUS_CARD_META = {
  checking: {
    accent: 'border-amber-500/30 bg-amber-500/5',
    pill: 'bg-amber-500/15 text-amber-300',
    title: 'Verifying API Connection',
  },
  connected: {
    accent: 'border-emerald-500/30 bg-emerald-500/5',
    pill: 'bg-emerald-500/15 text-emerald-300',
    title: 'API Service Online',
  },
  error: {
    accent: 'border-rose-500/30 bg-rose-500/5',
    pill: 'bg-rose-500/15 text-rose-300',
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
      className={`rounded-xl border p-6 transition-colors ${meta.accent}`}
      aria-label="Backend connection status"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${meta.pill}`}>
              GET /api/health/
            </span>
            <h2 className="text-base font-semibold text-white">{meta.title}</h2>
          </div>

          <p className="text-sm text-slate-300">{message}</p>

          {error && (
            <p className="rounded-lg border border-rose-500/20 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-xs text-slate-400">
            <span>
              Base URL: <code className="text-slate-200">{API_BASE_URL}</code>
            </span>
            {lastChecked && <span>Last checked: {lastChecked}</span>}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isChecking}
          className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isChecking ? 'Checking...' : 'Re-check Connection'}
        </button>
      </div>
    </section>
  );
}
