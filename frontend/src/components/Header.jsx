import { APP_INFO } from '../utils/constants';

const STATUS_BADGE_STYLES = {
  checking: {
    dot: 'bg-amber-500',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
    label: 'Checking API',
  },
  connected: {
    dot: 'bg-emerald-600',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    label: 'System Online',
  },
  error: {
    dot: 'bg-red-600',
    badge: 'border-red-200 bg-red-50 text-red-800',
    label: 'Backend Offline',
  },
};

export default function Header({
  connectionStatus,
  authStatus,
  user,
  currentPath,
  onNavigate,
  onLogout,
}) {
  const badge = STATUS_BADGE_STYLES[connectionStatus] || STATUS_BADGE_STYLES.checking;
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate?.(isAuthenticated ? '/' : '/login')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-700 text-xs font-bold tracking-wide text-white hover:bg-blue-800"
              aria-label="WeatherRoute AI home"
            >
              WR
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                  {APP_INFO.name}
                </h1>
                <span className="hidden rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block">
                  {APP_INFO.phase}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500">{APP_INFO.tagline}</p>
            </div>
          </div>

          <div
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium lg:hidden ${badge.badge}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} aria-hidden="true" />
            <span>{badge.label}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
          {isAuthenticated ? (
            <nav className="flex flex-wrap items-center gap-2" aria-label="Main navigation">
              <button
                type="button"
                onClick={() => onNavigate?.('/')}
                aria-current={currentPath === '/' ? 'page' : undefined}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  currentPath === '/'
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Route Planner
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('/history')}
                aria-current={currentPath === '/history' ? 'page' : undefined}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  currentPath === '/history'
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Dispatch History
              </button>
              <span className="h-4 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                {user.username}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
              >
                Sign Out
              </button>
            </nav>
          ) : authStatus === 'unauthenticated' ? (
            <nav className="flex flex-wrap items-center gap-2" aria-label="Authentication navigation">
              <button
                type="button"
                onClick={() => onNavigate?.('/login')}
                aria-current={currentPath === '/login' ? 'page' : undefined}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  currentPath === '/login'
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('/register')}
                aria-current={currentPath === '/register' ? 'page' : undefined}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  currentPath === '/register'
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Create Account
              </button>
            </nav>
          ) : null}

          <div
            className={`hidden items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium lg:inline-flex ${badge.badge}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} aria-hidden="true" />
            <span>{badge.label}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
