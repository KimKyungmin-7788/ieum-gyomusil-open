import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import {
  IconCalendar,
  IconDoor,
  IconHome,
  IconMapPin,
  IconManual,
  IconCollect,
  IconRepair,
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
import { savedAuthor, savedRoom } from '../lib/author';
import { hideName } from '../lib/privacy';
import { useAccounts } from '../lib/members';
import { markUsed } from '../lib/usedOn';
import { deleteOldRepairs } from '../lib/repairs';
import { school as config } from '../lib/school';
import { useSession } from '../lib/session';
import { deleteOldVisitors } from '../lib/visitors';
import { EventsPage } from './EventsPage';
import { FloorsPage } from './FloorsPage';
import { HomePage } from './HomePage';
import { ManagePage } from './ManagePage';
import { ManualsPage } from './ManualsPage';
import { CollectPage } from './CollectPage';
import { RepairsPage } from './RepairsPage';
import { RoomsPage } from './RoomsPage';
import { SchedulePage } from './SchedulePage';
import { StaffPage } from './StaffPage';
import { StudentsPage } from './StudentsPage';
import { TimetablePage } from './TimetablePage';
import { VisitorsPage } from './VisitorsPage';
import { WeeklyPage } from './WeeklyPage';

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

const MENUS: { to: string; label: string; icon: IconType; title: string }[] = [
  { to: 'home', label: '홈', icon: IconHome, title: '홈' },
  { to: 'weekly', label: '주간업무', icon: IconWeekly, title: '주간업무' },
  { to: 'calendar', label: '월중행사', icon: IconCalendar, title: '월중행사' },
  { to: 'timetable', label: '시간표', icon: IconTimetable, title: '전체시간표' },
  { to: 'staff', label: '업무분장', icon: IconTeam, title: '업무분장과 교직원 명단' },
  { to: 'students', label: '학적현황', icon: IconRoster, title: '학적현황' },
  { to: 'rooms', label: '특별실', icon: IconDoor, title: '특별실' },
  { to: 'floors', label: '교실위치', icon: IconMapPin, title: '교실 위치' },
  { to: 'visitors', label: '방문자', icon: IconVisitor, title: '방문자' },
  { to: 'schedule', label: '학사일정', icon: IconSchedule, title: '학사일정' },
  { to: 'collect', label: '취합·서식', icon: IconCollect, title: '취합·서식' },
  { to: 'manuals', label: '매뉴얼', icon: IconManual, title: '매뉴얼' },
  { to: 'repairs', label: '고장신고', icon: IconRepair, title: '고장신고' },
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
          <Route path="staff" element={<StaffPage />} />
          <Route path="students" element={<StudentsPage />} />
          <Route path="collect" element={<CollectPage />} />
          <Route path="manuals" element={<ManualsPage />} />
          <Route path="repairs" element={<RepairsPage />} />
          <Route path="floors" element={<FloorsPage />} />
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
  const [needRoom, setNeedRoom] = useState(() => !savedRoom());
  const oldDevice = access.kind === 'device' && access.user.isAnonymous;
  const onLeave = () => (oldDevice ? setConfirmLeave(true) : leave());

  // 예전에 코드로 들어온 기기는 끝 글자를 가린 이름을 기기 기록에 적어 관리 화면 목록에 보이게 한다.
  const deviceUid = oldDevice ? access.user.uid : '';
  useEffect(() => {
    const name = hideName(savedAuthor());
    if (!deviceUid || !name) return;
    updateDoc(doc(db, `schools/${schoolId}/devices/${deviceUid}`), { realName: name }).catch(() => undefined);
  }, [deviceUid, schoolId]);

  useEffect(() => {
    if (schoolId) markUsed(schoolId).catch(() => undefined);
  }, [schoolId, location.pathname]);

  useEffect(() => {
    if (!isAdmin || !schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/codeRequests`), where('status', '==', 'new')),
      (snap) => setNewRequests(snap.size),
      () => setNewRequests(0),
    );
  }, [isAdmin, schoolId]);

  const members = useAccounts(isAdmin ? schoolId : '', 'members');
  const vendors = useAccounts(isAdmin ? schoolId : '', 'repairers');
  const waiting = [...(members ?? []), ...(vendors ?? [])].filter((x) => x.status === 'waiting').length;

  useEffect(() => {
    if (!isAdmin || !schoolId || config.serverJobs) return;
    deleteOldVisitors(schoolId).catch(() => undefined);
    deleteOldRepairs(schoolId).catch(() => undefined);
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
      {needRoom && <NameDialog onDone={() => setNeedRoom(false)} />}
      {confirmLeave && (
        <ConfirmDialog title="이 기기에서 나갈까요?" confirmLabel="나가기" danger onConfirm={() => leave()} onCancel={() => setConfirmLeave(false)}>
          나가면 구글 계정으로 로그인하고 학교 코드를 넣어 입장을 신청합니다. 대표교사나 부관리자가 승인할 때까지 온라인교무실을 볼 수 없습니다.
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
        <div className="sidenav-menu">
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
              {newRequests + waiting > 0 && <span className="badge" aria-label={`입장 신청 ${waiting}건, 코드 요청 ${newRequests}건`}>{newRequests + waiting}</span>}
            </NavLink>
          )}
        </div>
        <AccountMenu className="account-side" onLeave={onLeave} />
      </nav>
      <div className="main">
        <div className="topbar">
          {tabs}
          {/* 폰에서는 왼쪽 메뉴가 아래 막대가 되므로 계정 버튼을 위에 둔다 */}
          <AccountMenu className="account-top" onLeave={onLeave} />
        </div>
        {oldDevice && (
          <div className="old-entry" role="status">
            <span>학교 코드만으로 들어오는 방식은 곧 끝납니다.</span>
            <button className="btn btn-secondary" onClick={() => setConfirmLeave(true)}>
              계정 등록하기
            </button>
          </div>
        )}
        <section className="tab-panel" role="tabpanel">
          <Outlet />
        </section>
      </div>
      {dialogs}
    </div>
  );
}
