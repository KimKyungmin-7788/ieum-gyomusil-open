import { Navigate, Route, Routes } from 'react-router-dom';
import { school as config } from './lib/school';
import { useSession } from './lib/session';
import { AdminPage } from './pages/AdminPage';
import { AppShell } from './pages/AppShell';
import { EnterPage } from './pages/EnterPage';
import { LeadPage } from './pages/LeadPage';
import { OperatorPage } from './pages/OperatorPage';
import { RepairGate } from './pages/RepairGate';
import { RequestCodePage } from './pages/RequestCodePage';
import { SecondFactorPage } from './pages/SecondFactorPage';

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
  if (access.kind === 'factor') return <SecondFactorPage user={access.user} />;
  return (
    <Routes>
      <Route path="/" element={<Navigate to={access.kind === 'admin' || access.kind === 'device' ? '/app' : '/enter'} replace />} />
      <Route path="/enter" element={<EnterPage />} />
      <Route path="/request-code" element={<RequestCodePage />} />
      {/* 설치 안내는 우리 사이트에만 있다. 이미 설치한 학교에서는 대표교사 로그인으로 간다 */}
      <Route path="/lead" element={config.serverJobs ? <LeadPage /> : <Navigate to="/admin" replace />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/operator" element={<OperatorPage />} />
      {/* 고장신고 외부업체 화면. 고장신고 메뉴와 함께 연다 */}
      <Route path="/repair/:schoolId" element={<RepairGate />} />
      <Route path="/app/*" element={<AppShell />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
