import { useState } from 'react';

import { extractFieldErrors, validateLoginInputs } from '../utils/authUtils';

export default function LoginPage({
  onLogin,
  onNavigateRegister,
  initialUsername = '',
  noticeMessage = null,
  onClearNotice,
}) {
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setApiError(null);
    onClearNotice?.();

    const validation = validateLoginInputs({ username, password });
    if (validation) {
      setFieldErrors(validation);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await onLogin({ username: username.trim(), password });
    } catch (err) {
      setFieldErrors(extractFieldErrors(err));
      setApiError(err.message || 'Unable to sign in. Verify your credentials and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-80px)] max-w-md flex-col justify-center px-4 py-10 sm:px-6">
      <section
        className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
        aria-label="User login"
      >
        <div className="border-b border-slate-100 pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Dispatcher Authentication
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Sign in to WeatherRoute AI
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Access route planning, weather hazard scoring, departure optimization, and saved
            dispatch history.
          </p>
        </div>

        {noticeMessage && (
          <div
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            {noticeMessage}
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {apiError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-slate-700"
            >
              Username
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={isSubmitting}
              placeholder="Enter username"
              aria-invalid={Boolean(fieldErrors.username)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.username && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.username}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="Enter password"
              aria-invalid={Boolean(fieldErrors.password)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div className="border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
          Need a dispatcher account?{' '}
          <button
            type="button"
            onClick={onNavigateRegister}
            className="font-semibold text-blue-700 hover:text-blue-800 hover:underline"
          >
            Create an account
          </button>
        </div>
      </section>
    </main>
  );
}
