import { Suspense, lazy, useCallback, useEffect, useState } from 'react';

import Header from './components/Header';
import { useAuth } from './hooks/useAuth';
import { useBackendHealth } from './hooks/useBackendHealth';
import { normalizeAppPath } from './utils/authUtils';
import { purgeAllWorkspaceBackups } from './utils/workspaceUtils';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));

function PageLoadingFallback({ label = 'Loading view...' }) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-80px)] max-w-md flex-col justify-center px-6 py-10">
      <div
        role="status"
        className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-xs"
      >
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
        <p className="font-semibold text-slate-900">{label}</p>
      </div>
    </main>
  );
}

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
    purgeAllWorkspaceBackups();
    await auth.logout();
    setLoginNotice('You have been signed out.');
    navigate('/login', { replace: true });
  };

  const displayedNotice = auth.authNotice || loginNotice;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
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
        <PageLoadingFallback label="Verifying active session..." />
      ) : (
        <Suspense fallback={<PageLoadingFallback label="Loading WeatherRoute AI module..." />}>
          {auth.status === 'unauthenticated' ? (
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
            <DashboardPage
              health={health}
              user={auth.user}
              onNavigateHistory={() => navigate('/history')}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}

export default App;
