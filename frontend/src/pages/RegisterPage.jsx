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
    <main className="mx-auto flex min-h-[calc(100vh-80px)] max-w-md flex-col justify-center px-4 py-10 sm:px-6">
      <section
        className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
        aria-label="User registration"
      >
        <div className="border-b border-slate-100 pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Account Registration
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Create WeatherRoute AI Account
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Register an operational account to access route analysis and persist dispatch
            history.
          </p>
        </div>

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
              htmlFor="register-username"
              className="block text-xs font-medium text-slate-700"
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
              aria-invalid={Boolean(fieldErrors.username)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.username && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.username}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-xs font-medium text-slate-700"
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
              placeholder="alex@company.com"
              aria-invalid={Boolean(fieldErrors.email)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-medium text-slate-700"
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
              placeholder="Minimum 8 characters"
              aria-invalid={Boolean(fieldErrors.password)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.password}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-xs font-medium text-slate-700"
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
              placeholder="Re-enter password"
              aria-invalid={Boolean(fieldErrors.confirm_password)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {fieldErrors.confirm_password && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.confirm_password}</p>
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
            <span>{isSubmitting ? 'Creating Account...' : 'Create Account'}</span>
          </button>
        </form>

        <div className="border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
          Already have an account?{' '}
          <button
            type="button"
            onClick={onNavigateLogin}
            className="font-semibold text-blue-700 hover:text-blue-800 hover:underline"
          >
            Sign in
          </button>
        </div>
      </section>
    </main>
  );
}
