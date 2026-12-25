import { Navigate, Route, Routes } from 'react-router-dom';
import { useSession } from './lib/session';
import { AdminPage } from './pages/AdminPage';
import { AppShell } from './pages/AppShell';
import { EnterPage } from './pages/EnterPage';
import { OperatorPage } from './pages/OperatorPage';
import { RequestCodePage } from './pages/RequestCodePage';

export function App() {
  const { access } = useSession();
  if (access.kind === 'loading') {
    return (
      <main className="center-page">
        <p className="muted" role="status">
          불러오는 중입니다.
        </p>
      </main>
    );
  }
  return (
    <Routes>
      <Route path="/" element={<Navigate to={access.kind === 'admin' || access.kind === 'device' ? '/app' : '/enter'} replace />} />
      <Route path="/enter" element={<EnterPage />} />
      <Route path="/request-code" element={<RequestCodePage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/operator" element={<OperatorPage />} />
      <Route path="/app/*" element={<AppShell />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
