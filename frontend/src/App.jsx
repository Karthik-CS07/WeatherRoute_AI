import Header from './components/Header';
import DashboardPage from './pages/DashboardPage';
import { useBackendHealth } from './hooks/useBackendHealth';

function App() {
  const health = useBackendHealth();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Header connectionStatus={health.status} />
      <DashboardPage health={health} />
    </div>
  );
}

export default App;
