import { APP_INFO } from '../utils/constants';

const STATUS_BADGE_STYLES = {
  checking: {
    dot: 'bg-amber-400 animate-pulse',
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    label: 'Connecting...',
  },
  connected: {
    dot: 'bg-emerald-400',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    label: 'Backend Connected',
  },
  error: {
    dot: 'bg-rose-400',
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    label: 'Backend Disconnected',
  },
};

export default function Header({ connectionStatus }) {
  const badge = STATUS_BADGE_STYLES[connectionStatus] || STATUS_BADGE_STYLES.checking;

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sm font-bold text-sky-400 ring-1 ring-sky-500/30">
              WR
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">
                {APP_INFO.name}
              </h1>
              <p className="text-xs text-slate-400">{APP_INFO.tagline}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-300">
            {APP_INFO.phase}
          </span>
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${badge.badge}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
            <span>{badge.label}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
