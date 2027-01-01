import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { nameFor } from './account';
import { baseOf, freeze, slotsOf, type Board } from './board';
import { loadAchievements, loadIndex, putLessons, type Achievement, type Index, type SubjectData } from './data';
import { initialPlan, type Plan } from './plan';
import { classLabel, iso, type Setup } from './setup';
import { deletePlan, hasLock, isLockOn, loadBoard, loadPlans, loadSetup, lockNow, putBoard, putPlan, putSetup } from './store';
import { HomePage } from './HomePage';
import { RecordsPage } from './RecordsPage';
import { sweepPics, useRecords } from './records';
import { StepSubject } from './steps/StepSubject';
import { FormEditor } from './steps/FormEditor';
import { PlanList } from './steps/PlanList';
import { ClassPage } from './setup/ClassPage';
import { CalendarPage } from './setup/CalendarPage';
import { TimetablePage } from './setup/TimetablePage';
import { BackupPage } from './setup/BackupPage';
import { LockScreen } from './setup/Lock';
import { IconCalendar, IconDownload, IconHome, IconLock, IconRecord, IconRoster, IconSchedule, IconTimetable, LogoMark } from './Icons';
import { BOARD, SETUP, type Cloud } from './sync';
import { useSync } from './useSync';
import './styles.css';

/** 왼쪽 메뉴 */
const MENUS = [
  { id: 'home', label: '홈', icon: IconHome },
  { id: 'plan', label: '연간계획', icon: IconCalendar },
  { id: 'record', label: '학생기록', icon: IconRecord },
  { id: 'class', label: '우리반', icon: IconRoster },
  { id: 'schedule', label: '학사일정', icon: IconSchedule },
  { id: 'timetable', label: '시간표', icon: IconTimetable },
  { id: 'backup', label: '작업파일', icon: IconDownload },
];

/** 별도 사이트는 연간계획 도구로만 쓴다. 우리반·학사일정·시간표 연동은 이음교무실의 내교실에만 있다. */
const PLAN_ONLY = ['plan', 'backup'];

/** 마지막에 열어 둔 계획 */
const CUR = 'annual-plan-current';
/** 지난 수업을 굳힌 마지막 날 */
const SEEN = 'myclass-board-seen';
/** 이만큼 쓰지 않으면 잠근다 */
const IDLE = 15 * 60 * 1000;

/** 이음교무실 안에서 열 때 받는 것: 온라인교무실/내교실 탭과 계정 버튼, 계정 저장소, 학교 자료 가져오기 버튼. 별도 사이트에는 없다.
 * door는 교과 양식을 열기 전에 로그인을 확인하고 그 교과의 자료를 받는 문이다. 자료를 plan-data에서 바로 읽는 시험 모드에는 없다. */
interface Host { contact?: string; tabs?: ReactNode; side?: ReactNode; top?: ReactNode; cloud?: Cloud; imports?: { Timetable: ComponentType<ImportProps>; Calendar: ComponentType<ImportProps> }; door?: ComponentType<DoorProps> }
export interface ImportProps { setup: Setup; update: (f: (s: Setup) => Setup) => void }
export interface DoorProps { subject: string; done: (d: SubjectData) => void }
const SYNC_LABEL = { saving: '저장 중', cloud: '계정에 저장됨', local: '이 컴퓨터에만 저장됨' };

export default function App({ contact, tabs, side, top, cloud, imports, door: Door }: Host) {
  const [ix, setIx] = useState<Index | null>(null);
  const [ach, setAch] = useState<Map<string, Achievement> | null>(null);
  const [err, setErr] = useState('');
  const [dbErr, setDbErr] = useState('');
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [curId, setCurId] = useState(() => localStorage.getItem(nameFor(CUR)));
  const [saved, setSaved] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockOn, setLockOn] = useState(false);
  const planOnly = !tabs;
  const [menuId, setMenuId] = useState(planOnly ? 'plan' : 'home');
  const [copies, setCopies] = useState(0);
  const sync = useSync({
    cloud, plans, setup, board, setPlans, setSetup, setBoard,
    // 쓰던 계획이 새 계획으로 옮겨졌으면 그쪽을 이어서 연다
    copied: (id, copy) => { setCopies((n) => n + 1); setCurId((c) => (c === id ? copy : c)); },
  });
  const log = useRecords(!!cloud && lockOn, (e) => console.error('학생 기록을 열지 못함', e));
  const menu = MENUS.find((m) => m.id === menuId)!;
  const plan = plans?.find((p) => p.id === curId) ?? null;

  const load = () => {
    setLocked(false); setLockOn(isLockOn());
    loadPlans().then(setPlans).catch((e) => setDbErr(String(e?.message ?? e)));
    loadSetup().then(setSetup).catch((e) => setDbErr(String(e?.message ?? e)));
    loadBoard().then(setBoard).catch((e) => setDbErr(String(e?.message ?? e)));
  };
  useEffect(() => {
    loadIndex().then(setIx).catch((e) => setErr(String(e.message ?? e)));
    if (Door) setAch(new Map());
    else loadAchievements().then(setAch).catch(() => setAch(new Map()));
    hasLock().then((l) => (l ? setLocked(true) : load())).catch((e) => setDbErr(String(e?.message ?? e)));
    navigator.storage?.persist?.();
  }, []);
  useEffect(() => {
    if (!lockOn) return;
    // 다른 창에서 쓰고 있으면 이 창 때문에 잠기지 않게, 마지막으로 쓴 때를 창끼리 나눈다
    const at = nameFor('last-used'), used = () => Number(localStorage.getItem(at));
    const touch = () => { if (Date.now() - used() > 5000) localStorage.setItem(at, String(Date.now())); };
    touch();
    const check = () => { if (Date.now() - used() > IDLE) lockNow(); };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    events.forEach((n) => window.addEventListener(n, touch));
    document.addEventListener('visibilitychange', check);
    const t = setInterval(check, 30_000);
    return () => { events.forEach((n) => window.removeEventListener(n, touch)); document.removeEventListener('visibilitychange', check); clearInterval(t); };
  }, [lockOn]);
  useEffect(() => { if (curId) localStorage.setItem(nameFor(CUR), curId); else localStorage.removeItem(nameFor(CUR)); }, [curId]);
  useEffect(() => {
    if (!plan) return;
    let t = 0;
    putPlan(plan).then(() => { setSaved(true); t = window.setTimeout(() => setSaved(false), 1200); }, (e) => setDbErr(String(e?.message ?? e)));
    return () => clearTimeout(t);
  }, [plan]);
  // updatedAt이 0이면 아직 손대지 않은 기본값이라 저장하지 않는다
  useEffect(() => {
    if (!setup?.updatedAt) return;
    let t = 0;
    putSetup(setup).then(() => { setSaved(true); t = window.setTimeout(() => setSaved(false), 1200); }, (e) => setDbErr(String(e?.message ?? e)));
    return () => clearTimeout(t);
  }, [setup]);
  const readBoard = useRef<Board | null>(null);
  useEffect(() => {
    // 처음 읽은 것은 다시 저장하지 않는다
    if (!board || !readBoard.current) { readBoard.current = board; return; }
    if (readBoard.current === board) return;
    readBoard.current = board;
    putBoard(board).catch((e) => setDbErr(String(e?.message ?? e)));
  }, [board]);
  // 날이 바뀌면(창을 켜 둔 채 자정을 넘겨도) 지난 수업을 그때의 시간표와 계획대로 굳힌다. 처음에는 계정과 맞춘 뒤에 한다.
  const [today, setToday] = useState(() => iso(new Date()));
  useEffect(() => {
    const look = () => setToday(iso(new Date())), t = setInterval(look, 60_000);
    window.addEventListener('focus', look); document.addEventListener('visibilitychange', look);
    return () => { clearInterval(t); window.removeEventListener('focus', look); document.removeEventListener('visibilitychange', look); };
  }, []);
  const swept = useRef(false);
  // 다른 컴퓨터에서 복사한 수업이 같은 그림을 쓸 수 있으므로 계정과 맞춘 뒤에 정리한다
  useEffect(() => { if (cloud && board && sync.state === 'cloud' && !swept.current) { swept.current = true; sweepPics(board).catch(() => {}); } }, [board, sync.state]);
  const settledOnce = useRef(false);
  useEffect(() => {
    if (!cloud || !plans || !setup || !board || (sync.state === 'saving' && !settledOnce.current)) return;
    settledOnce.current = true;
    const from = localStorage.getItem(nameFor(SEEN)) ?? today;
    if (from < today) {
      const slots = slotsOf(setup);
      if (slots.some((x) => x.subject)) setBoard(freeze({ board, slots, base: baseOf(slots, plans) }, from, today));
    }
    localStorage.setItem(nameFor(SEEN), today);
  }, [sync.state, today]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [curId, plan?.editing, menuId]);
  useEffect(() => { document.querySelector('.plan-tabs>.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [curId, plan?.subject, menuId]);
  const updateSetup = (f: (s: Setup) => Setup) => setSetup((s) => s && { ...f(s), updatedAt: Date.now() });

  const update = (f: (p: Plan) => Plan) => setPlans((ps) => ps && ps.map((p) => (p.id === curId ? { ...f(p), updatedAt: Date.now() } : p)));
  const stdMap = useMemo(() => new Map(ix?.standards.map((s) => [s.code, s]) ?? []), [ix]);
  /** 문을 지나 받은 교과 자료를 더한다 */
  const addSubject = ({ achievements, lessons, ...d }: SubjectData) => {
    putLessons(lessons);
    setAch((m) => new Map([...(m ?? []), ...achievements.map((a) => [a.code, a] as const)]));
    setIx((x) => x && { ...x, standards: [...x.standards, ...d.standards], units: [...new Map([...x.units, ...d.units].map((u) => [u.unitId, u])).values()], links: [...x.links, ...d.links] });
  };
  // 열 순서와 학급은 학교 양식이므로 가장 최근 계획에서 물려받는다
  const create = () => {
    const last = [...plans!].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const p = { ...initialPlan(), createdAt: Date.now(), ...(last && { columns: last.columns, hidden: last.hidden, classLabel: last.classLabel }), ...(classLabel(setup!) && { classLabel: classLabel(setup!) }) };
    setPlans([...plans!, p]); setCurId(p.id);
  };
  /** 열어 두지 않은 계획을 고친다(월별 수업 정리의 교과서 단원) */
  const updatePlan = (id: string, f: (p: Plan) => Plan) => {
    const next = { ...f(plans!.find((p) => p.id === id)!), updatedAt: Date.now() };
    setPlans((ps) => ps && ps.map((p) => (p.id === id ? next : p)));
    putPlan(next).catch((e) => setDbErr(String(e?.message ?? e)));
  };
  const drop = (id: string) => { setPlans((ps) => ps && ps.filter((p) => p.id !== id)); deletePlan(id).catch((e) => setDbErr(String(e?.message ?? e))); };
  const remove = (id: string) => {
    const p = plans!.find((x) => x.id === id)!;
    if (confirm(`${p.subject} 계획을 지울까요? 되돌릴 수 없어요.`)) drop(id);
  };
  /** 목록으로 돌아간다. 교과를 고르지 않은 새 계획은 남기지 않는다. */
  const toList = () => { if (plan && !plan.subject) drop(plan.id); setCurId(null); };
  const openTab = (id: string | null) => { if (id !== curId) toList(); setMenuId('plan'); setCurId(id); };

  // 상단 탭: 만든 교과들. 맨 앞은 별도 사이트면 계획 목록, 이음교무실이면 공간 탭(온라인교무실·내교실)이다.
  const made = (plans ?? []).filter((p) => p.subject).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const onPlan = menuId === 'plan' && plan?.subject ? plan.id : null;
  const tab = (id: string | null, label: string) => (
    <button key={id} className={`tab${onPlan === id ? ' active' : ''}`} aria-current={onPlan === id ? 'page' : undefined} onClick={() => openTab(id)}>{label}</button>
  );
  const tabName = (p: Plan) => {
    if (made.filter((x) => x.subject === p.subject).length < 2) return p.subject!;
    return `${p.subject} (${ix?.schools.find((s) => s.id === p.school)?.label[0]} ${p.gradeBand}${p.classLabel && ` · ${p.classLabel}`})`;
  };
  /** 이름까지 같은 계획이 여럿이면 번호로 가른다 */
  const fullName = (p: Plan) => {
    const same = made.filter((x) => tabName(x) === tabName(p));
    return tabName(p) + (same.length > 1 ? ` ${same.indexOf(p) + 1}` : '');
  };
  const topTabs = (
    <div className={`tabs plan-tabs${onPlan ? ' on-plan' : ''}`}>
      {/* 교과를 열어 둔 채 내교실 탭을 누르면 계획 목록으로 돌아간다 */}
      {tabs ? <div className="host-tabs" onClick={(e) => { if (onPlan && (e.target as Element).closest('.tab.active')) openTab(null); }}>{tabs}</div> : tab(null, '연간교육계획 도우미')}
      {made.map((p) => tab(p.id, fullName(p)))}
    </div>
  );
  const docName = (id: string) => {
    if (id.startsWith(BOARD)) {
      const [, m, n] = id.slice(BOARD.length).split('-').map(Number);
      return `${m}월 ${['', '1~10일', '11~20일', '21일부터'][n]} 수업`;
    }
    const p = made.find((x) => x.id === id);
    return p ? `${fullName(p)} 계획` : '학급 설정';
  };
  /** 저장 표시. 계정 저장소가 있으면 계정까지 갔는지 보인다. */
  const saveMark = (id: string) => {
    if (!cloud) return <span className={`save ${saved ? 'on' : ''}`} aria-live="polite">{saved ? '저장됨' : '자동 저장'}</span>;
    const st = sync.blocked[id] || sync.big.includes(id) || (id === SETUP && sync.clash) ? 'local' : sync.state;
    return <span className={`save ${st === 'cloud' ? 'on' : ''}`} aria-live="polite">{SYNC_LABEL[st]}</span>;
  };
  /** 메뉴를 열기 전 화면(잠금, 불러오는 중, 오류). 이음교무실 안에서는 온라인교무실로 돌아갈 탭을 남긴다. */
  const bare = (x: ReactNode) => (tabs
    ? <div className="mc shell shell-bare"><div className="shell-main"><div className="topbar">{topTabs}{top}</div><section className="tab-panel app">{x}</section></div></div>
    : <div className="mc">{x}</div>);

  if (dbErr) return bare(<div className="fatal">계획을 이 브라우저에 저장하지 못했어요. 사생활 보호 창이면 일반 창에서 열어 주세요.<br /><small>{dbErr}</small></div>);
  if (locked) return bare(<LockScreen done={load} />);
  if ((!ix && !err) || !plans || !setup || !board) return bare(<div className="loading">교육과정 데이터를 불러오는 중…</div>);

  return (
    <div className="mc shell">
      <nav className="sidenav" aria-label="주 메뉴">
        <span className="sidenav-logo"><LogoMark size={34} /></span>
        {MENUS.filter((m) => !planOnly || PLAN_ONLY.includes(m.id)).map((m) => (
          <button key={m.id} className={`navitem${m.id === menuId ? ' active' : ''}`} aria-current={m.id === menuId ? 'page' : undefined} onClick={() => setMenuId(m.id)}>
            <m.icon size={22} />
            {m.label}
          </button>
        ))}
        {lockOn && <button className="navitem" onClick={lockNow}><IconLock size={22} />잠그기</button>}
        {side}
      </nav>
      <div className="shell-main">
        <div className="topbar">
          {topTabs}
          {menu.id === 'home' && <div className="topbar-right">{saveMark([...Object.keys(sync.blocked), ...sync.big].find((id) => id.startsWith(BOARD)) ?? BOARD)}</div>}
          {['class', 'schedule', 'timetable'].includes(menu.id) && (
            <div className="topbar-right">{saveMark(SETUP)}</div>
          )}
          {menu.id === 'plan' && plan && ix && (
            <div className="topbar-right">
              {plan.editing && (
                <span className="ctx">
                  {ix.schools.find((s) => s.id === plan.school)?.label} {plan.gradeBand}학년군 {plan.subject}{' '}
                  <button className="link small" onClick={() => update((p) => ({ ...p, editing: false }))}>교과 바꾸기</button>
                </span>
              )}
              {saveMark(plan.id)}
              <button className="pill" onClick={toList}>계획 목록</button>
            </div>
          )}
          {top}
        </div>
        <section className="tab-panel app">
          {sync.clash && (
            <div className="sync-note" role="alert">
              <b>학급 설정 고르기</b>
              <span>다른 컴퓨터에서도 학급·학사일정·시간표를 고쳤어요. 어느 쪽을 쓸지 골라 주세요. 고르지 않은 쪽은 사라져요.</span>
              <button className="mc-btn tiny" onClick={() => sync.choose('mine')}>이 컴퓨터 것</button>
              <button className="mc-btn tiny" onClick={() => sync.choose('theirs')}>계정에 있는 것</button>
            </div>
          )}
          {copies > 0 && (
            <div className="sync-note" role="status">
              <span>다른 컴퓨터에서도 고친 계획이라 둘 다 남겼어요.</span>
              <button className="mc-btn tiny" onClick={() => setCopies(0)}>닫기</button>
            </div>
          )}
          {Object.entries(sync.blocked).filter(([id], i, all) => !id.startsWith(BOARD) || all.findIndex(([x]) => x.startsWith(BOARD)) === i).map(([id, names]) => (
            <div key={id} className="sync-note" role="status">
              <span>{docName(id)}: 학생 이름이 있어 계정에 저장하지 않았어요: {names.join(', ')}</span>
              <button className="mc-btn tiny" onClick={() => sync.allow(id)}>이름 아님</button>
            </div>
          ))}
          {sync.big.map((id) => <div key={id} className="sync-note" role="status"><span>{docName(id)}: 글이 너무 많아 계정에 저장하지 못했어요. 이 컴퓨터에는 남아 있어요.</span></div>)}
          {/* 홈의 단원과 차시는 계획을 만든 교과의 자료를 받아야 나온다. 받지 못해도 홈은 그대로 쓴다 */}
          {Door && ix && menu.id === 'home' && <div hidden>{[...new Set(made.map((p) => p.subject!))].filter((s) => !ix.standards.some((x) => x.subject === s)).map((s) => <Door key={s} subject={s} done={addSubject} />)}</div>}
          {menu.id === 'home'
            ? <HomePage ix={ix} setup={setup} plans={made} stdMap={stdMap} board={board} update={(f) => setBoard((b) => b && f(b))} updatePlan={updatePlan} openPlan={openTab} go={setMenuId} log={log} />
            : menu.id === 'record' ? <RecordsPage setup={setup} board={board} log={log} go={setMenuId} />
            : menu.id === 'class' ? <ClassPage setup={setup} update={updateSetup} log={log} lockChanged={() => setLockOn(isLockOn())} />
            : menu.id === 'schedule' ? <CalendarPage setup={setup} update={updateSetup} importer={imports && <imports.Calendar setup={setup} update={updateSetup} />} />
            : menu.id === 'timetable' ? <TimetablePage setup={setup} update={updateSetup} importer={imports && <imports.Timetable setup={setup} update={updateSetup} />} suggestions={[...new Set([...plans.map((p) => p.subject ?? ''), ...(ix?.subjects ?? []).map((s) => s.subject), '창의적 체험활동'])].filter(Boolean)} />
            : menu.id === 'backup' ? <BackupPage plans={plans.filter((p) => p.subject)} setup={setup} board={board} planOnly={planOnly} cloud={cloud} log={log} />
            : !ix // 자료가 없어도 나머지 메뉴는 쓸 수 있다
              ? <div className="fatal">교육과정 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.<br /><small>{err}</small></div>
            : !plan
              ? <PlanList ix={ix} plans={plans.filter((p) => p.subject)} open={setCurId} create={create} remove={remove} foot={planOnly} contact={contact} />
              : plan.editing && Door && !ix.standards.some((s) => s.subject === plan.subject)
                ? <Door key={plan.subject} subject={plan.subject!} done={addSubject} />
              : plan.editing
                ? <FormEditor key={plan.id} ix={ix} plan={plan} update={update} ach={ach} stdMap={stdMap} names={setup.students.map((s) => s.name)} />
                : <StepSubject ix={ix} plan={plan} update={update} />}
        </section>
      </div>
    </div>
  );
}
