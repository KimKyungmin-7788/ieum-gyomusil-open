import { useMemo, useState, type ReactNode } from 'react';
import { IconExport, IconTimetable } from '../components/Icons';
import { useToast } from '../components/Toast';
import { savedAuthor } from '../lib/author';
import { useSession } from '../lib/session';
import {
  COURSES,
  DAYS,
  cellKey,
  courseLabel,
  homeroomOf,
  lessonsByTeacher,
  periodCount,
  periodLabel,
  periodTime,
  specialists,
  useTimetables,
  type CourseId,
  type Timetable,
} from '../lib/timetable';
import { downloadTemplate, downloadThreeKinds } from '../lib/timetableExcel';
import { TtHistoryDialog, TtPeriodsDialog, TtUpload } from './TimetableDialogs';

type View = 'all' | 'class' | 'teacher' | 'subject';
const VIEWS: [View, string][] = [
  ['all', '전체'],
  ['class', '학급별'],
  ['teacher', '교사별'],
  ['subject', '교과별'],
];

// 전체시간표: 과정(초·중·고·전공과)마다 학급 시간표 하나를 올리고, 네 가지로 본다. docs/TIMETABLE-PLAN.md
export function TimetablePage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const adminName = access.kind === 'admin' ? (access.user.displayName ?? '') : '';
  const by = (savedAuthor() || adminName || '이름 없음').slice(0, 20);
  const toast = useToast();
  const tts = useTimetables(schoolId);
  const [course, setCourse] = useState<CourseId>('elem');
  const [view, setView] = useState<View>('all');
  const [dialog, setDialog] = useState<'periods' | 'history' | null>(null);
  const [busy, setBusy] = useState(false);
  const tt = tts?.[course];
  const teachers = useMemo(() => (tts ? lessonsByTeacher(tts) : new Map()), [tts]);
  const any = !!tts && COURSES.some((c) => tts[c.id]?.classes.length);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      toast(e instanceof Error ? e.message : '엑셀 파일을 만들지 못했습니다.');
    }
    setBusy(false);
  }

  return (
    <div className="stack tt-page" style={{ gap: 16 }}>
      <div className="spread tt-head">
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            전체시간표
          </h1>
          <p className="muted">과정마다 학급 시간표 하나를 올리면 교사별·교과별 시간표가 자동으로 만들어집니다.</p>
        </div>
        <div className="row tt-tools">
          {tts && <TtUpload schoolId={schoolId} tts={tts} by={by} />}
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !tts} onClick={() => run(() => downloadTemplate(tts ?? {}))}>
            양식 내려받기
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy || !any}
            onClick={() => run(() => downloadThreeKinds(tts ?? {}, new Date().getFullYear()))}
          >
            <IconExport size={15} /> 3종 시트 내려받기
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!any} onClick={() => window.print()}>
            인쇄
          </button>
        </div>
      </div>

      <div className="vp-tabs" role="tablist" aria-label="과정">
        {COURSES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={course === c.id}
            className={course === c.id ? 'on' : ''}
            onClick={() => setCourse(c.id)}
          >
            {c.label}
            {tts?.[c.id]?.classes.length ? <small className="tt-count">{tts[c.id]!.classes.length}</small> : null}
          </button>
        ))}
      </div>

      {tts === null && <p className="muted">시간표를 불러오고 있습니다.</p>}

      {tts && !tt?.classes.length && view !== 'teacher' && (
        <div className="soon">
          <div className="soon-icon">
            <IconTimetable size={30} />
          </div>
          <h2>{courseLabel(course)} 시간표가 아직 없습니다</h2>
          <p>'양식 내려받기'로 통일 양식을 받아 채운 뒤 '엑셀 올리기'로 올리면 바로 들어갑니다. 한 과정만 올려도 됩니다.</p>
        </div>
      )}

      {tts && (
        <div className="spread tt-bar">
          <div className="vg-modes" role="radiogroup" aria-label="보기">
            {VIEWS.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="row tt-sub">
            {tt?.updatedBy && <span className="muted tt-updated">마지막으로 바꾼 사람: {tt.updatedBy}</span>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog('periods')}>
              교시 설정
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog('history')}>
              되돌리기
            </button>
          </div>
        </div>
      )}

      {tt && tt.classes.length > 0 && view === 'all' && <AllView tt={tt} />}
      {tt && tt.classes.length > 0 && view === 'class' && <ClassView tt={tt} />}
      {tts && view === 'teacher' && <TeacherView tts={tts} teachers={teachers} course={course} />}
      {tt && tt.classes.length > 0 && view === 'subject' && <SubjectView tt={tt} />}

      {dialog === 'periods' && <TtPeriodsDialog schoolId={schoolId} course={course} tt={tt} by={by} onClose={() => setDialog(null)} />}
      {dialog === 'history' && <TtHistoryDialog schoolId={schoolId} course={course} tt={tt} by={by} onClose={() => setDialog(null)} />}
    </div>
  );
}

// 월~금 x 교시 표 하나
function Grid({ tt, n, render, title }: { tt: Timetable | undefined; n: number; render: (d: number, p: number) => ReactNode; title?: ReactNode }) {
  return (
    <div className="tt-grid-wrap">
      {title && <div className="tt-grid-title">{title}</div>}
      <table className="tt-grid">
        <thead>
          <tr>
            <th />
            {DAYS.map((d) => (
              <th key={d}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: n }, (_, i) => (
            <tr key={i}>
              <th>
                {periodLabel(tt, i + 1)}
                {periodTime(tt, i + 1) && <small>{periodTime(tt, i + 1)}</small>}
              </th>
              {DAYS.map((_, d) => (
                <td key={d}>{render(d + 1, i + 1)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 칸 글씨: 교과별 보기와 같이 작은 글씨(교사·반)를 위에, 과목을 아래에
function Subject({ s, t }: { s: string; t?: string }) {
  return (
    <>
      {t && <span className="tt-t">{t}</span>}
      <span className="tt-s">{s}</span>
    </>
  );
}

// 전체: 한 과정 모든 학급을 한 표로(줄: 학급, 칸: 요일 x 교시)
function AllView({ tt }: { tt: Timetable }) {
  const n = periodCount(tt);
  return (
    <div className="tt-all-wrap">
      <table className="tt-all">
        <thead>
          <tr>
            <th rowSpan={2} className="tt-all-cls">
              학급
            </th>
            {DAYS.map((d) => (
              <th key={d} colSpan={n} className="tt-day">
                {d}
              </th>
            ))}
          </tr>
          <tr>
            {DAYS.map((d) =>
              Array.from({ length: n }, (_, p) => (
                <th key={`${d}${p}`} className={p === 0 ? 'tt-day' : ''}>
                  {p + 1}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {tt.classes.map((c) => (
            <tr key={c.name}>
              <th className="tt-all-cls">
                {c.name}
                {c.homeroom && <small>{c.homeroom}</small>}
              </th>
              {DAYS.map((_, d) =>
                Array.from({ length: n }, (_, p) => {
                  const cell = c.cells[cellKey(d + 1, p + 1)];
                  return (
                    <td key={`${d}${p}`} className={`${p === 0 ? 'tt-day' : ''}${cell?.t ? ' other' : ''}`}>
                      {cell && <Subject s={cell.s} t={cell.t} />}
                    </td>
                  );
                }),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 학급별: 그 과정의 모든 학급 표를 나란히(교과별 보기와 같은 모양)
function ClassView({ tt }: { tt: Timetable }) {
  const n = periodCount(tt);
  return (
    <div className="tt-cards">
      {tt.classes.map((c) => (
        <Grid
          key={c.name}
          tt={tt}
          n={n}
          title={
            <>
              <strong>{c.name}</strong> {c.homeroom && <span>담임 {c.homeroom}</span>}{' '}
              <span className="muted">주 {Object.keys(c.cells).length}시간</span>
            </>
          }
          render={(d, p) => {
            const cell = c.cells[cellKey(d, p)];
            return cell ? <Subject s={cell.s} t={cell.t} /> : null;
          }}
        />
      ))}
    </div>
  );
}

type Lessons = Map<string, { course: CourseId; cls: { name: string }; d: number; p: number; s: string }[]>;

// 교사별: 그 과정에서 수업하는 모든 교사 표를 나란히. 그 과정 담임(학급 순서) 먼저, 나머지는 가나다순.
// 한 교사의 표에는 다른 과정 수업도 함께 보인다.
function TeacherView({ tts, teachers, course }: { tts: Partial<Record<CourseId, Timetable>>; teachers: Lessons; course: CourseId }) {
  const classes = tts[course]?.classes ?? [];
  const homerooms = classes.map((c) => c.homeroom).filter((x): x is string => !!x);
  const names = [...teachers.keys()]
    .filter((x) => teachers.get(x)!.some((l) => l.course === course))
    .sort((a, b) => {
      const ha = homerooms.indexOf(a), hb = homerooms.indexOf(b);
      if (ha >= 0 || hb >= 0) return (ha < 0 ? 999 : ha) - (hb < 0 ? 999 : hb);
      return a.localeCompare(b, 'ko');
    });
  if (names.length === 0) return <p className="muted">이 과정에 올린 시간표가 없어 교사 목록이 비어 있습니다.</p>;
  let clash = false;
  const cards = names.map((who) => {
    const list = teachers.get(who) ?? [];
    const home = homeroomOf(tts, who);
    const courses = [...new Set(list.map((x) => x.course))];
    const n = Math.max(...courses.map((c) => periodCount(tts[c])), 1);
    if (list.some((x, i) => list.findIndex((y) => y.d === x.d && y.p === x.p) !== i)) clash = true;
    return (
      <Grid
        key={who}
        tt={courses.length === 1 ? tts[courses[0]] : undefined}
        n={n}
        title={
          <>
            <strong>{who}</strong>
            {home && (
              <span>
                {courseLabel(home.course)} {home.cls.name} 담임
              </span>
            )}
            <span className="muted">주 {list.length}시간</span>
          </>
        }
        render={(d, p) =>
          list
            .filter((x) => x.d === d && x.p === p)
            .map((x, i) => (
              <div key={i} className={i > 0 ? 'tt-clash' : ''}>
                <span className="tt-t">
                  {courses.length > 1 ? `${courseLabel(x.course)} ` : ''}
                  {x.cls.name}
                </span>
                <span className="tt-s">{x.s}</span>
              </div>
            ))
        }
      />
    );
  });
  return (
    <div className="stack" style={{ gap: 12 }}>
      {clash && <p className="tt-warn">같은 시간에 수업이 둘 이상 잡힌 칸이 있습니다(붉은 줄). 시간표를 확인해 주세요.</p>}
      <div className="tt-cards">{cards}</div>
    </div>
  );
}

// 교과별: 교과전담 교사마다 표를 나란히
function SubjectView({ tt }: { tt: Timetable }) {
  const list = specialists(tt);
  const n = periodCount(tt);
  if (list.length === 0) return <p className="muted">이 과정에는 담임이 아닌 선생님의 수업이 없습니다.</p>;
  return (
    <div className="tt-cards">
      {list.map(([name, lessons]) => (
        <Grid
          key={name}
          tt={tt}
          n={n}
          title={
            <>
              <strong>{name}</strong> <span className="muted">주 {lessons.length}시간</span>
            </>
          }
          render={(d, p) =>
            lessons
              .filter((x) => x.d === d && x.p === p)
              .map((x, i) => (
                <div key={i} className={i > 0 ? 'tt-clash' : ''}>
                  <span className="tt-t">{x.cls.name}</span>
                  <span className="tt-s">{x.s}</span>
                </div>
              ))
          }
        />
      ))}
    </div>
  );
}
