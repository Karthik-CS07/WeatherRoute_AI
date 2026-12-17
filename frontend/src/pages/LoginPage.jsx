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
      setApiError(err.message || 'Unable to sign in. Check your credentials and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-88px)] max-w-md flex-col justify-center px-6 py-10">
      <section
        className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl sm:p-8"
        aria-label="User login"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Protected Dispatcher Access
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white">Sign in to WeatherRoute AI</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Access route planning, weather risk intelligence, What-If simulations, and your
            personal saved history.
          </p>
        </div>

        {noticeMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
          >
            {noticeMessage}
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            {apiError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-slate-300"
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
              placeholder="Enter your username"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.username && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.username}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-300"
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
              placeholder="Enter your password"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-4 text-center text-xs text-slate-400">
          Need a dispatcher account?{' '}
          <button
            type="button"
            onClick={onNavigateRegister}
            className="font-semibold text-sky-400 hover:text-sky-300"
          >
            Create an account
          </button>
        </div>
      </section>
    </main>
  );
}
