import { useRef, useState } from 'react';
import { CalHead } from '../components/CalHead';
import { IconPlus, IconRefresh } from '../components/Icons';
import { useToast } from '../components/Toast';
import { compareSchedule, fetchNeis, updateSchedule, useSchedule, weekdayOf, yearOf, type Diff, type ScheduleItem } from '../lib/schedule';
import { downloadScheduleForm, readScheduleFile } from '../lib/scheduleExcel';
import { useSession } from '../lib/session';
import { COURSES, courseLabel, type CourseId } from '../lib/timetable';
import { COURSE_NAMES, CompareDialog, ItemDialog } from './ScheduleDialogs';

// 8월은 2학기에 넣는다. 개학이 8월이고 내교실 연간계획도 2학기를 8·9월부터 센다.
const TERMS = [
  { name: '1학기', months: [3, 4, 5, 6, 7] },
  { name: '2학기', months: [8, 9, 10, 11, 12, 1, 2] },
];
const pad = (n: number) => String(n).padStart(2, '0');
const dayNo = (d: string) => Number(d.slice(8));
const short = (d: string) => `${Number(d.slice(5, 7))}.${dayNo(d)}`;

/** month: 이 일정을 보여 주는 달. 지난달에 시작한 일정은 끝나는 날만 적는다. */
function when(x: ScheduleItem, month: string) {
  if (x.from.slice(0, 7) < month) return x.to.slice(0, 7) > month ? '한 달 내내' : `~${dayNo(x.to)}일 (${weekdayOf(x.to)})`;
  if (x.from === x.to) return `${dayNo(x.from)}일 (${weekdayOf(x.from)})`;
  return x.to.slice(0, 7) === month ? `${dayNo(x.from)}~${dayNo(x.to)}일` : `${short(x.from)}~${short(x.to)}`;
}

// 학사일정: 한 학년도를 달마다 한 칸으로 보여 준다. 고치는 사람은 대표교사와 부관리자.
export function SchedulePage() {
  const { access } = useSession();
  const inSchool = access.kind === 'admin' || access.kind === 'device';
  const schoolId = inSchool ? access.schoolId : '';
  const school = inSchool ? access.school : null;
  const isAdmin = access.kind === 'admin';
  const toast = useToast();
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const [year, setYear] = useState(yearOf(today));
  const [course, setCourse] = useState<CourseId | null>(null);
  const [editing, setEditing] = useState<ScheduleItem | 'new' | null>(null);
  const [compare, setCompare] = useState<{ source: '나이스' | '엑셀'; diffs: Diff[]; problems: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const state = useSchedule(schoolId, year);
  const data = state === 'fail' ? null : state;
  const items = (data?.items ?? []).filter((x) => !course || !x.c.length || x.c.includes(course));

  async function run(job: () => Promise<void>, fail: string) {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : fail);
    }
    setBusy(false);
  }

  const fromNeis = () =>
    run(async () => {
      if (!data || !school) return;
      const theirs = await fetchNeis(school.neisOfficeCode, school.neisSchoolCode, year);
      if (!theirs.length) return toast(`나이스에 ${year}학년도 일정이 아직 없습니다.`);
      const diffs = compareSchedule(data.items, theirs);
      if (!diffs.length) return toast('나이스와 모두 같습니다.');
      setCompare({ source: '나이스', diffs, problems: [] });
    }, '나이스에서 불러오지 못했습니다. 잠시 뒤 다시 해 주세요.');

  const fromExcel = (file?: File) =>
    run(async () => {
      if (!data || !file) return;
      const { items: theirs, problems } = await readScheduleFile(file, year);
      if (!theirs.length && !problems.length) return toast('파일에 일정이 없습니다.');
      const diffs = compareSchedule(data.items, theirs);
      if (!diffs.length && !problems.length) return toast('지금 일정과 모두 같습니다.');
      setCompare({ source: '엑셀', diffs, problems });
    }, '파일을 읽지 못했습니다.');

  return (
    <div className="stack" style={{ gap: 16 }}>
      <CalHead
        small={`${year}.3~${year + 1}.2`}
        title={`${year}학년도 학사일정`}
        unit="학년도"
        now="올해"
        onMove={(d) => setYear(year + d)}
        onToday={() => setYear(yearOf(today))}
      >
        {isAdmin && (
          <>
            <button type="button" className="btn btn-secondary" disabled={busy || !data} onClick={() => fileRef.current?.click()}>
              엑셀 올리기
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx"
              hidden
              onChange={(e) => {
                fromExcel(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button type="button" className="btn btn-secondary" disabled={!data} onClick={() => setEditing('new')}>
              <IconPlus size={18} /> 일정 추가
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || !data} onClick={fromNeis}>
              <IconRefresh size={18} /> 나이스에서 불러오기
            </button>
          </>
        )}
      </CalHead>

      <div className="sc-bar">
        <div className="seg" role="group" aria-label="과정">
          {[null, ...COURSES.map((c) => c.id)].map((id) => (
            <button key={id ?? 'all'} type="button" className={course === id ? 'on' : ''} aria-pressed={course === id} onClick={() => setCourse(id)}>
              {id ? COURSE_NAMES[id] : '전체'}
            </button>
          ))}
        </div>
        {isAdmin && (
          <button
            type="button"
            className="btn-text"
            disabled={busy || !data}
            onClick={() => run(() => downloadScheduleForm(data!.items, year), '엑셀 파일을 만들지 못했습니다.')}
          >
            엑셀 양식 내려받기
          </button>
        )}
      </div>

      {state === null && <p className="muted">학사일정을 불러오고 있습니다.</p>}
      {state === 'fail' && <p className="muted">학사일정을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {data && !data.items.length && <p className="muted">{year}학년도 일정이 아직 없습니다.</p>}

      {data && (
        <div className="sc-year">
          {TERMS.map(({ name, months }) => (
            <section key={name} className="sc-term">
              <h2>
                {name}
                <small>
                  {months[0]}~{months[months.length - 1]}월
                </small>
              </h2>
              <div className="sc-months">
                {months.map((m) => {
                  const month = `${m < 3 ? year + 1 : year}-${pad(m)}`;
                  const list = items.filter((x) => x.from.slice(0, 7) <= month && month <= x.to.slice(0, 7));
                  return (
                    <section key={m} className={`sc-month${month === today.slice(0, 7) ? ' now' : ''}`}>
                      <h3>
                        {m}월{m === 1 && <small>{year + 1}년</small>}
                      </h3>
                      <ul>
                        {list.map((x) => {
                          const cls = `sc-item${x.h ? ' hol' : x.to < today ? ' past' : ''}`;
                          const body = (
                            <>
                              <span className="sc-date">{when(x, month)}</span>
                              <span className="sc-name">
                                {x.name}
                                {x.c.length > 0 && <small>{x.c.map(courseLabel).join('·')}</small>}
                              </span>
                            </>
                          );
                          return (
                            <li key={x.id}>
                              {isAdmin ? (
                                <button type="button" className={cls} onClick={() => setEditing(x)}>
                                  {body}
                                </button>
                              ) : (
                                <div className={cls}>{body}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {editing && <ItemDialog schoolId={schoolId} year={year} item={editing === 'new' ? undefined : editing} today={today} onClose={() => setEditing(null)} />}
      {compare && data && (
        <CompareDialog
          {...compare}
          kept={data.kept}
          onSave={(change) => updateSchedule(schoolId, year, change)}
          onClose={() => setCompare(null)}
        />
      )}
    </div>
  );
}
