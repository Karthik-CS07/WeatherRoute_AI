import { useCallback, useEffect, useState } from 'react';

import Header from './components/Header';
import { useAuth } from './hooks/useAuth';
import { useBackendHealth } from './hooks/useBackendHealth';
import DashboardPage from './pages/DashboardPage';
import HistoryPage from './pages/HistoryPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import { normalizeAppPath } from './utils/authUtils';

function App() {
  const health = useBackendHealth();
  const auth = useAuth();
  const [currentPath, setCurrentPath] = useState(() =>
    normalizeAppPath(window.location.pathname)
  );
  const [registeredUsername, setRegisteredUsername] = useState('');
  const [loginNotice, setLoginNotice] = useState(null);

  const navigate = useCallback((targetPath, { replace = false } = {}) => {
    const normalized = normalizeAppPath(targetPath);
    if (window.location.pathname !== normalized) {
      if (replace) {
        window.history.replaceState({}, '', normalized);
      } else {
        window.history.pushState({}, '', normalized);
      }
    }
    setCurrentPath(normalized);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(normalizeAppPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Enforce protected routes and auth redirects cleanly.
  useEffect(() => {
    if (auth.status === 'unauthenticated') {
      if (currentPath !== '/login' && currentPath !== '/register') {
        navigate('/login', { replace: true });
      }
    } else if (auth.status === 'authenticated') {
      if (currentPath === '/login' || currentPath === '/register') {
        navigate('/', { replace: true });
      }
    }
  }, [auth.status, currentPath, navigate]);

  const handleLoginSuccess = async ({ username, password }) => {
    await auth.login({ username, password });
    setLoginNotice(null);
    setRegisteredUsername('');
    navigate('/');
  };

  const handleRegisterSuccess = async ({ username, email, password, confirmPassword }) => {
    const res = await auth.register({ username, email, password, confirmPassword });
    setRegisteredUsername(res?.user?.username || username);
    setLoginNotice(res?.message || 'Account registered successfully. Please sign in.');
    navigate('/login');
  };

  const handleLogout = async () => {
    await auth.logout();
    setLoginNotice('You have been signed out.');
    navigate('/login', { replace: true });
  };

  const displayedNotice = auth.authNotice || loginNotice;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Header
        connectionStatus={health.status}
        authStatus={auth.status}
        user={auth.user}
        currentPath={currentPath}
        onNavigate={(path) => {
          auth.clearAuthNotice();
          navigate(path);
        }}
        onLogout={handleLogout}
      />

      {auth.status === 'loading' ? (
        <main className="mx-auto flex min-h-[calc(100vh-88px)] max-w-md flex-col justify-center px-6 py-10">
          <div
            role="status"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-300"
          >
            <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
            <p className="font-semibold text-white">Verifying secure session...</p>
            <p className="mt-1 text-xs text-slate-400">
              Checking authenticated session with WeatherRoute AI backend.
            </p>
          </div>
        </main>
      ) : auth.status === 'unauthenticated' ? (
        currentPath === '/register' ? (
          <RegisterPage
            onRegister={handleRegisterSuccess}
            onNavigateLogin={() => navigate('/login')}
          />
        ) : (
          <LoginPage
            onLogin={handleLoginSuccess}
            onNavigateRegister={() => {
              setLoginNotice(null);
              auth.clearAuthNotice();
              navigate('/register');
            }}
            initialUsername={registeredUsername}
            noticeMessage={displayedNotice}
            onClearNotice={() => {
              setLoginNotice(null);
              auth.clearAuthNotice();
            }}
          />
        )
      ) : currentPath === '/history' ? (
        <HistoryPage
          user={auth.user}
          onBackToDashboard={() => navigate('/')}
        />
      ) : (
        <DashboardPage health={health} user={auth.user} onNavigateHistory={() => navigate('/history')} />
      )}
    </div>
  );
}

export default App;
