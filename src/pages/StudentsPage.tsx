import { useState, type CSSProperties } from 'react';
import { IconClose, IconPlus } from '../components/Icons';
import { useToast } from '../components/Toast';
import { authorLabel } from '../lib/author';
import { useSession } from '../lib/session';
import { readDrafts, saveStudents, studentRows, totalOf, useStudents, type StudentDraft, type StudentRow } from '../lib/students';
import { COURSES, useTimetables, type CourseId } from '../lib/timetable';
import { COURSE_NAMES } from './ScheduleDialogs';

// 학적현황: 학급별 인원수. 모두 보고, 고치는 사람은 대표교사와 부관리자. 학생 이름은 받지 않는다.
export function StudentsPage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const isAdmin = access.kind === 'admin';
  const data = useStudents(schoolId);
  const tts = useTimetables(schoolId);
  const [editing, setEditing] = useState<{ rows: StudentRow[]; before: number } | null>(null);

  const saved = data && typeof data === 'object' ? data : null;
  const rows = tts && data && data !== 'fail' ? studentRows(tts, saved?.classes ?? []) : null;
  const missing = rows?.filter((r) => r.boys === null).length ?? 0;
  const entered = !!rows && missing < rows.length;
  const date = saved && new Date(saved.updatedAt);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="cal-head">
        <h1 className="cal-head-title">
          <small>
            {!rows ? '\u00a0' : !entered ? '인원 입력 전' : `${date!.getMonth() + 1}월 ${date!.getDate()}일 ${saved!.updatedBy} 고침${missing ? ` · 입력 안 한 학급 ${missing}개` : ''}`}
          </small>
          <span>학적현황</span>
        </h1>
        {isAdmin && !editing && (
          <button type="button" className="btn btn-primary" disabled={!rows} onClick={() => setEditing({ rows: rows!, before: saved?.updatedAt ?? 0 })}>
            {entered ? '인원 고치기' : '인원 입력'}
          </button>
        )}
      </div>
      {data === 'fail' && <p className="muted">학적현황을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {!rows && data !== 'fail' && <p className="muted">학적현황을 불러오고 있습니다.</p>}
      {editing && access.kind === 'admin' ? (
        <Editor schoolId={schoolId} year={access.school.academicYear} by={authorLabel()} {...editing} onClose={() => setEditing(null)} />
      ) : (
        rows && (rows.length ? <View rows={rows} /> : <p className="muted">시간표에 학급이 아직 없습니다.</p>)
      )}
    </div>
  );
}

function View({ rows }: { rows: StudentRow[] }) {
  const courses = COURSES.map(({ id }) => ({ id, list: rows.filter((r) => r.course === id) })).filter((c) => c.list.length);
  const count = (list: StudentRow[]) => (list.some((r) => r.boys !== null) ? `${totalOf(list).all}명` : '-');
  return (
    <>
      <dl className="st-sum" style={{ '--n': courses.length } as CSSProperties}>
        {[{ name: '전체', list: rows }, ...courses.map((c) => ({ name: COURSE_NAMES[c.id], list: c.list }))].map(({ name, list }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {count(list)}
              <small>{list.length}학급</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className="st-grid">
        {courses.map(({ id, list }) => {
          const sum = totalOf(list);
          return (
            <section key={id} className="st-course">
              <h2>{COURSE_NAMES[id]}</h2>
              <table>
                <colgroup>
                  <col className="c" />
                  <col />
                  <col className="n" />
                  <col className="n" />
                  <col className="n" />
                </colgroup>
                <Head />
                <tbody>
                  {list.map((r) => (
                    <tr key={r.name}>
                      <th scope="row">{r.name}</th>
                      <td title={r.homeroom}>{r.homeroom || '-'}</td>
                      <td>{r.boys ?? '-'}</td>
                      <td>{r.girls ?? '-'}</td>
                      <td>{r.boys === null ? '-' : totalOf([r]).all}</td>
                    </tr>
                  ))}
                </tbody>
                {list.some((r) => r.boys !== null) && (
                  <tfoot>
                    <tr>
                      <th scope="row">계</th>
                      <td />
                      <td>{sum.boys}</td>
                      <td>{sum.girls}</td>
                      <td>{sum.all}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Head({ edit }: { edit?: boolean }) {
  return (
    <thead>
      <tr>
        <th scope="col">학급</th>
        <th scope="col">담임</th>
        <th scope="col">남</th>
        <th scope="col">여</th>
        <th scope="col">계</th>
        {edit && <th aria-label="지우기" />}
      </tr>
    </thead>
  );
}

type EditorProps = { schoolId: string; year: number; by: string; rows: StudentRow[]; before: number; onClose: () => void };

function Editor({ schoolId, year, by, rows: start, before, onClose }: EditorProps) {
  const toast = useToast();
  const [rows, setRows] = useState<StudentDraft[]>(() => start.map((r, i) => ({ ...r, key: `r${i}`, boys: r.boys === null ? '' : String(r.boys), girls: r.girls === null ? '' : String(r.girls) })));
  const [busy, setBusy] = useState(false);
  const set = (key: string, change: Partial<StudentDraft>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const add = (course: CourseId) => setRows((l) => [...l, { key: crypto.randomUUID(), course, name: '', homeroom: '', added: true, boys: '', girls: '' }]);

  async function save() {
    setBusy(true);
    try {
      await saveStudents(schoolId, year, readDrafts(rows), by, before);
      toast('인원을 저장했습니다.');
      onClose();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '저장하지 못했습니다. 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  return (
    <form
      className="st-edit stack"
      style={{ gap: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="st-grid">
        {COURSES.map(({ id }) => (
          <section key={id} className="st-course">
            <h2>{COURSE_NAMES[id]}</h2>
            <table>
              <colgroup>
                <col className="c" />
                <col />
                <col className="n" />
                <col className="n" />
                <col className="t" />
                <col className="x" />
              </colgroup>
              <Head edit />
              <tbody>
                {rows
                  .filter((r) => r.course === id)
                  .map((r) => {
                    const label = `${COURSE_NAMES[id]} ${r.name || '새 학급'}`;
                    return (
                      <tr key={r.key}>
                        <th scope="row">{r.added ? <input className="input" aria-label={`${COURSE_NAMES[id]} 추가한 학급 이름`} maxLength={20} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} /> : r.name}</th>
                        <td title={r.homeroom}>{r.homeroom || '-'}</td>
                        {(['boys', 'girls'] as const).map((k) => (
                          <td key={k}>
                            <input
                              className="input num"
                              inputMode="numeric"
                              aria-label={`${label} ${k === 'boys' ? '남' : '여'}`}
                              value={r[k]}
                              onChange={(e) => set(r.key, { [k]: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                            />
                          </td>
                        ))}
                        <td className="sum">{r.boys || r.girls ? Number(r.boys) + Number(r.girls) : '-'}</td>
                        <td>
                          {r.added && (
                            <button type="button" className="icon-btn" aria-label={`${label} 지우기`} onClick={() => setRows((l) => l.filter((x) => x !== r))}>
                              <IconClose size={18} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            <button type="button" className="btn-text st-add" onClick={() => add(id)}>
              <IconPlus size={16} /> 학급 추가
            </button>
          </section>
        ))}
      </div>
      <div className="st-foot">
        <span className="hint">학생 이름은 적지 마세요. 학급과 담임은 시간표에서 가져옵니다.</span>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
          그만두기
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? '저장하는 중' : '저장하기'}
        </button>
      </div>
    </form>
  );
}
