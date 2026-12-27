import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import {
  IconCalendar,
  IconDoor,
  IconHome,
  IconMapPin,
  IconRoster,
  IconWeekly,
  IconSchedule,
  IconSettings,
  IconTeam,
  IconTimetable,
  IconVisitor,
  LogoMark,
} from '../components/Icons';
import { AccountMenu } from '../components/AccountMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NameDialog } from '../components/NameDialog';
import { savedAuthor } from '../lib/author';
import { school as config } from '../lib/school';
import { useSession } from '../lib/session';
import { deleteOldVisitors } from '../lib/visitors';
import { EventsPage } from './EventsPage';
import { FloorsPage } from './FloorsPage';
import { HomePage } from './HomePage';
import { ManagePage } from './ManagePage';
import { RoomsPage } from './RoomsPage';
import { SchedulePage } from './SchedulePage';
import { TimetablePage } from './TimetablePage';
import { VisitorsPage } from './VisitorsPage';
import { WeeklyPage } from './WeeklyPage';
import { Soon } from './Soon';

// 내교실(연간계획). 탭을 눌렀을 때만 내려받는다. 새 배포 뒤 예전 화면을 열어 둔 창은 파일을 못 찾으므로 새로 고치라고 알린다.
const MyClass = lazy(() => import('./MyClassGate').catch(() => ({ default: MyClassMissing })));

function MyClassMissing({ tabs }: { tabs: ReactNode }) {
  return (
    <div className="shell shell-bare">
      <div className="shell-main">
        <div className="topbar">{tabs}</div>
        <section className="tab-panel" role="tabpanel">
          <div className="soon">
            <p>내교실을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.</p>
          </div>
        </section>
      </div>
    </div>
  );
}

type IconType = ComponentType<{ size?: number }>;

const MENUS: { to: string; label: string; icon: IconType; title: string; stage: string }[] = [
  { to: 'home', label: '홈', icon: IconHome, title: '홈', stage: '' },
  { to: 'weekly', label: '주간업무', icon: IconWeekly, title: '주간업무', stage: '' },
  { to: 'calendar', label: '월중행사', icon: IconCalendar, title: '월중행사', stage: '3단계' },
  { to: 'timetable', label: '시간표', icon: IconTimetable, title: '전체시간표', stage: '' },
  { to: 'staff', label: '업무분장', icon: IconTeam, title: '업무분장과 교직원 명단', stage: '2단계' },
  { to: 'students', label: '학적현황', icon: IconRoster, title: '학적현황', stage: '다음 단계' },
  { to: 'rooms', label: '특별실', icon: IconDoor, title: '특별실', stage: '' },
  { to: 'floors', label: '교실위치', icon: IconMapPin, title: '교실 위치', stage: '' },
  { to: 'visitors', label: '방문자', icon: IconVisitor, title: '방문자', stage: '' },
  { to: 'schedule', label: '학사일정', icon: IconSchedule, title: '학사일정', stage: '' },
];

export function AppShell() {
  const { access } = useSession();
  if (access.kind === 'loading') return null;
  if (access.kind !== 'admin' && access.kind !== 'device') return <Navigate to="/enter" replace />;

  return (
    <Routes>
      <Route element={<Frame />}>
        <Route index element={<Navigate to="office/home" replace />} />
        <Route path="office">
          <Route index element={<Navigate to="home" replace />} />
          <Route path="home" element={<HomePage />} />
          <Route path="weekly" element={<WeeklyPage />} />
          <Route path="calendar" element={<EventsPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="visitors" element={<VisitorsPage />} />
          <Route path="timetable" element={<TimetablePage />} />
          <Route path="schedule" element={<SchedulePage />} />
          <Route path="floors" element={<FloorsPage />} />
          {MENUS.filter((m) => !['weekly', 'calendar', 'home', 'rooms', 'visitors', 'timetable', 'floors', 'schedule'].includes(m.to)).map((m) => (
            <Route key={m.to} path={m.to} element={<Soon title={m.title} stage={m.stage} />} />
          ))}
          <Route path="manage" element={access.kind === 'admin' ? <ManagePage /> : <Navigate to="../home" replace />} />
        </Route>
        <Route path="myclass" element={null} />
        <Route path="*" element={<Navigate to="/app/office/home" replace />} />
      </Route>
    </Routes>
  );
}

function Frame() {
  const { access, leave } = useSession();
  const location = useLocation();
  const inMyClass = location.pathname.startsWith('/app/myclass');
  const isAdmin = access.kind === 'admin';
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const [newRequests, setNewRequests] = useState(0);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [needName, setNeedName] = useState(() => !savedAuthor());
  const onLeave = () => (access.kind === 'device' ? setConfirmLeave(true) : leave());

  // 코드로 들어온 기기는 실명을 기기 기록에 적어 관리 화면 목록에 보이게 한다.
  const deviceUid = access.kind === 'device' ? access.user.uid : '';
  useEffect(() => {
    const name = savedAuthor();
    if (!deviceUid || needName || !name) return;
    updateDoc(doc(db, `schools/${schoolId}/devices/${deviceUid}`), { realName: name }).catch(() => undefined);
  }, [deviceUid, schoolId, needName]);

  useEffect(() => {
    if (!isAdmin || !schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/codeRequests`), where('status', '==', 'new')),
      (snap) => setNewRequests(snap.size),
      () => setNewRequests(0),
    );
  }, [isAdmin, schoolId]);

  useEffect(() => {
    if (isAdmin && schoolId && !config.serverJobs) deleteOldVisitors(schoolId).catch(() => undefined);
  }, [isAdmin, schoolId]);

  const tabs = (
    <div className="tabs" role="tablist" aria-label="공간">
      <NavLink to="/app/office/home" className={`tab${!inMyClass ? ' active' : ''}`} role="tab" aria-selected={!inMyClass}>
        온라인교무실
      </NavLink>
      <NavLink to="/app/myclass" className={`tab${inMyClass ? ' active' : ''}`} role="tab" aria-selected={inMyClass}>
        내교실
      </NavLink>
    </div>
  );
  const dialogs = (
    <>
      {needName && (
        <NameDialog
          suggestion={access.kind === 'admin' ? (access.user.displayName ?? '') : ''}
          onDone={() => setNeedName(false)}
        />
      )}
      {confirmLeave && (
        <ConfirmDialog title="이 기기에서 나갈까요?" confirmLabel="나가기" danger onConfirm={() => leave()} onCancel={() => setConfirmLeave(false)}>
          나가면 자동 입장이 풀리고, 다음에 들어올 때 학교 코드를 다시 입력해야 합니다.
        </ConfirmDialog>
      )}
    </>
  );

  if (inMyClass) {
    return (
      <>
        <Suspense fallback={null}>
          <MyClass
            tabs={tabs}
            officeAccount={<AccountMenu className="account-top" onLeave={onLeave} />}
          />
        </Suspense>
        {dialogs}
      </>
    );
  }

  return (
    <div className="shell">
      <nav className="sidenav" aria-label="주 메뉴">
        <Link to="/app/office/home" className="sidenav-logo" aria-label="홈으로">
          <LogoMark size={34} />
        </Link>
        {MENUS.map((m) => (
          <NavLink key={m.to} to={`/app/office/${m.to}`} className={({ isActive }) => `navitem${isActive ? ' active' : ''}`}>
            <m.icon size={22} />
            {m.label}
          </NavLink>
        ))}
        {isAdmin && (
          <NavLink to="/app/office/manage" className={({ isActive }) => `navitem${isActive ? ' active' : ''}`}>
            <IconSettings size={22} />
            관리
            {newRequests > 0 && <span className="badge" aria-label={`새 코드 요청 ${newRequests}건`}>{newRequests}</span>}
          </NavLink>
        )}
        <AccountMenu className="account-side" onLeave={onLeave} />
      </nav>
      <div className="main">
        <div className="topbar">
          {tabs}
          {/* 폰에서는 왼쪽 메뉴가 아래 막대가 되므로 계정 버튼을 위에 둔다 */}
          <AccountMenu className="account-top" onLeave={onLeave} />
        </div>
        <section className="tab-panel" role="tabpanel">
          <Outlet />
        </section>
      </div>
      {dialogs}
    </div>
  );
}
