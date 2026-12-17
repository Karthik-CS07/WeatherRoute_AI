import { useState } from 'react';

import { extractFieldErrors, validateRegisterInputs } from '../utils/authUtils';

export default function RegisterPage({ onRegister, onNavigateLogin }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setApiError(null);

    const validation = validateRegisterInputs({
      username,
      email,
      password,
      confirmPassword,
    });
    if (validation) {
      setFieldErrors(validation);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await onRegister({
        username: username.trim(),
        email: email.trim(),
        password,
        confirmPassword,
      });
    } catch (err) {
      setFieldErrors(extractFieldErrors(err));
      setApiError(err.message || 'Unable to register account. Please review the form.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-88px)] max-w-md flex-col justify-center px-6 py-10">
      <section
        className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl sm:p-8"
        aria-label="User registration"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Account Registration
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white">Create WeatherRoute AI Account</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Register to access route risk intelligence and automatically persist your route,
            recommendation, and simulation history.
          </p>
        </div>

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
              htmlFor="register-username"
              className="block text-xs font-medium text-slate-300"
            >
              Username
            </label>
            <input
              id="register-username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={isSubmitting}
              placeholder="e.g. dispatcher_alex"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.username && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.username}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-xs font-medium text-slate-300"
            >
              Email Address
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              placeholder="alex@example.com"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-medium text-slate-300"
            >
              Password
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="Minimum 8 characters, avoid common passwords"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.password}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-xs font-medium text-slate-300"
            >
              Confirm Password
            </label>
            <input
              id="register-confirm-password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="Re-enter your password"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.confirm_password && (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.confirm_password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-4 text-center text-xs text-slate-400">
          Already have an account?{' '}
          <button
            type="button"
            onClick={onNavigateLogin}
            className="font-semibold text-sky-400 hover:text-sky-300"
          >
            Sign in
          </button>
        </div>
      </section>
    </main>
  );
}
