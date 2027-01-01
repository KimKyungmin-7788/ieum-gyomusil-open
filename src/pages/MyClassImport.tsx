// 내교실의 '가져오기' 버튼과 창: 전체시간표 → 내 시간표, NEIS → 내 학사일정. docs/MYCLASS-ACCOUNT-PLAN.md 16장
// 누를 때 한 번만 읽고, '이대로 바꾸기'를 눌러야 바뀐다. 별도 사이트에는 들어가지 않는다.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { savedAuthor } from '../lib/author';
import { hideName } from '../lib/privacy';
import { useSession } from '../lib/session';
import { COURSES, homeroomOf, lessonsByTeacher, loadTimetables, subjectsByCell, type CourseId } from '../lib/timetable';
import type { ImportProps } from '../myclass/App';
import { applyNeis, type NeisDay } from '../myclass/neis';
import { classDays, DAYS, type Term } from '../myclass/setup';

const MAX_PERIODS = 8;

function Dialog({ title, onClose, onApply, children }: { title: string; onClose: () => void; onApply?: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="modal-head"><h2 id="import-title">{title}</h2></div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">
          <button className="mc-btn ghost" onClick={onClose}>취소</button>
          <button className="mc-btn primary" disabled={!onApply} onClick={onApply}>이대로 바꾸기</button>
        </div>
      </div>
    </div>
  );
}

export function TimetableImport(props: ImportProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="mc-btn outline" onClick={() => setOpen(true)}>전체시간표에서 가져오기</button>
      {open && <TimetableDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function TimetableDialog({ setup, update, close }: ImportProps & { close: () => void }) {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const [tts, setTts] = useState<Awaited<ReturnType<typeof loadTimetables>> | null>(null);
  const [err, setErr] = useState(false);
  const [who, setWho] = useState('');
  /** 학교 시간표의 과목 → 내 시간표에 넣을 이름 */
  const [names, setNames] = useState<Record<string, string>>({});
  /** 한 시간에 과목이 둘일 때 고른 과목 */
  const [picks, setPicks] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    loadTimetables(schoolId).then((t) => {
      if (!live) return;
      setTts(t);
      const me = hideName(savedAuthor());
      if (lessonsByTeacher(t).has(me)) setWho(me);
    }, () => live && setErr(true));
    return () => { live = false; };
  }, [schoolId]);

  const teachers = useMemo(() => lessonsByTeacher(tts ?? {}), [tts]);
  /** 담임은 맡은 학급의 과정에, 나머지는 처음 수업이 나오는 과정에 넣는다 */
  const groups = useMemo(() => {
    const out = new Map<CourseId, string[]>();
    for (const [name, lessons] of teachers) {
      const c = homeroomOf(tts!, name)?.course ?? lessons[0].course;
      out.set(c, [...(out.get(c) ?? []), name]);
    }
    return out;
  }, [teachers, tts]);

  const all = subjectsByCell(teachers.get(who) ?? []);
  const found = new Map([...all].filter(([k]) => Number(k.split('-')[1]) <= MAX_PERIODS));
  const subjects = [...new Set([...found.values()].flat())];
  const cells: Record<string, string> = {};
  for (const [k, list] of found) {
    const name = (names[picks[k] ?? list[0]] ?? picks[k] ?? list[0]).trim();
    if (name) cells[k] = name;
  }
  const periods = Math.max(setup.timetable.periods, ...[...found.keys()].map((k) => Number(k.split('-')[1])));
  const apply = () => { update((s) => ({ ...s, timetable: { periods, cells } })); close(); };

  return (
    <Dialog title="시간표 가져오기" onClose={close} onApply={Object.keys(cells).length ? apply : undefined}>
      {err ? <p className="mc-hint bad" role="alert">전체시간표를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>
        : !tts ? <p className="mc-hint">전체시간표를 불러오는 중…</p>
        : !teachers.size ? <p className="mc-hint">온라인교무실에 전체시간표가 아직 없어요.</p>
        : (
          <>
            <div className="inline-fields">
              <label>교사
                <select value={who} onChange={(e) => { setWho(e.target.value); setNames({}); setPicks({}); }}>
                  <option value="" disabled>이름 고르기</option>
                  {COURSES.filter((c) => groups.has(c.id)).map((c) => (
                    <optgroup key={c.id} label={c.label}>
                      {groups.get(c.id)!.sort((a, b) => a.localeCompare(b, 'ko')).map((n) => <option key={n} value={n}>{n}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
            </div>
            {who && (
              <>
                <h3>교과 이름</h3>
                <p className="mc-hint">연간계획의 교과 이름과 같게 고쳐 주세요. 비워 두면 그 과목은 넣지 않아요.</p>
                <div className="import-names">
                  {subjects.map((s) => (
                    <label key={s}><span>{s}</span>
                      <input className="mc-input" list="subjects" value={names[s] ?? s} onChange={(e) => setNames({ ...names, [s]: e.target.value })} />
                    </label>
                  ))}
                </div>
                <h3>미리 보기</h3>
                <div className="scroll-x">
                  <table className="grid tt import-tt">
                    <thead><tr><th />{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
                    <tbody>
                      {Array.from({ length: periods }, (_, p) => (
                        <tr key={p}>
                          <th>{p + 1}교시</th>
                          {DAYS.map((d, i) => {
                            const k = `${i + 1}-${p + 1}`, list = found.get(k) ?? [];
                            return (
                              <td key={d}>
                                {list.length > 1
                                  ? <select aria-label={`${d}요일 ${p + 1}교시 과목 고르기`} value={picks[k] ?? list[0]} onChange={(e) => setPicks({ ...picks, [k]: e.target.value })}>
                                      {list.map((s) => <option key={s} value={s}>{names[s] ?? s}</option>)}
                                    </select>
                                  : cells[k]}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {[...found.values()].some((l) => l.length > 1) && <p className="mc-hint">같은 시간에 과목이 둘인 칸은 하나를 골라 주세요.</p>}
                {all.size > found.size && <p className="mc-hint bad">{MAX_PERIODS}교시가 넘는 수업 {all.size - found.size}개는 가져오지 않아요.</p>}
                {Object.values(setup.timetable.cells).some((c) => c.trim()) && <p className="mc-hint bad">지금 적은 시간표가 모두 바뀌어요.</p>}
              </>
            )}
          </>
        )}
    </Dialog>
  );
}

/** 우리반 과정 → NEIS 과정 */
const NEIS_COURSE: Record<string, string> = { 초등: '초등학교', 중학: '중학교', 고등: '고등학교', 전공과: '전공과' };
const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const range = (t: Term) => `${short(t.start)}~${short(t.end)}`;

export function CalendarImport(props: ImportProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="mc-btn outline" onClick={() => setOpen(true)}>NEIS에서 가져오기</button>
      {open && <CalendarDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function CalendarDialog({ setup, update, close }: ImportProps & { close: () => void }) {
  const { access } = useSession();
  const school = access.kind === 'admin' || access.kind === 'device' ? access.school : null;
  const cal = setup.calendar;
  const [course, setCourse] = useState(NEIS_COURSE[setup.klass.course] ?? '');
  const [days, setDays] = useState<NeisDay[] | null>(null);
  const [err, setErr] = useState(false);
  const office = school?.neisOfficeCode ?? '', code = school?.neisSchoolCode ?? '';

  useEffect(() => {
    if (!course) return;
    let live = true;
    setDays(null); setErr(false);
    fetch(`/api/school-year?${new URLSearchParams({ office, school: code, year: String(cal.year), course })}`)
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return ((await r.json()) as { days: NeisDay[] }).days; })
      .then((d) => live && setDays(d), () => live && setErr(true));
    return () => { live = false; };
  }, [office, code, cal.year, course]);

  const next = useMemo(() => (days?.length ? applyNeis(cal, days) : null), [cal, days]);
  const apply = () => { update((s) => ({ ...s, calendar: applyNeis(s.calendar, days!).calendar })); close(); };
  const count = (c: typeof cal) => classDays(c, 0).length + classDays(c, 1).length;

  return (
    <Dialog title="학사일정 가져오기" onClose={close} onApply={next ? apply : undefined}>
      <div className="inline-fields">
        <label>과정
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="" disabled>과정 고르기</option>
            {Object.values(NEIS_COURSE).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      {!course ? null
        : err ? <p className="mc-hint bad" role="alert">NEIS 학사일정을 불러오지 못했어요. 잠시 뒤 다시 해 주세요.</p>
        : !days ? <p className="mc-hint">NEIS 학사일정을 불러오는 중…</p>
        : !next ? <p className="mc-hint">NEIS에 {cal.year}학년도 일정이 아직 없어요.</p>
        : (
          <>
            <h3>{cal.year}학년도 학기</h3>
            {next.termsFound
              ? (
                <table className="grid">
                  <thead><tr><th /><th>지금</th><th>바꾼 뒤</th></tr></thead>
                  <tbody>
                    {[0, 1].map((i) => <tr key={i}><th>{i + 1}학기</th><td>{range(cal.terms[i])}</td><td><b>{range(next.calendar.terms[i])}</b></td></tr>)}
                    <tr><th>연간 수업일</th><td>{count(cal)}일</td><td><b>{count(next.calendar)}일</b></td></tr>
                  </tbody>
                </table>
              )
              : <p className="mc-hint bad">방학 날짜를 찾지 못해 학기는 그대로 두었어요.</p>}
            <h3>더할 수업 없는 날</h3>
            {next.added.length
              ? <ul className="import-offs">{next.added.map((o) => <li key={o.id}><b>{o.from === o.to ? short(o.from) : `${short(o.from)}~${short(o.to)}`}</b> {o.name}</li>)}</ul>
              : <p className="mc-hint">새로 더할 날이 없어요.</p>}
            {cal.offs.length > 0 && <p className="mc-hint">이미 넣은 수업 없는 날은 그대로 남아요.</p>}
          </>
        )}
    </Dialog>
  );
}
