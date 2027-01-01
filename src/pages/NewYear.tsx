import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { IconSchedule } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { authorLabel } from '../lib/author';
import { inviteText } from '../lib/invite';
import { formatCode } from '../lib/code';
import { cleanUpYear, startNewYear } from '../lib/newYear';
import { useSession } from '../lib/session';
import { byDept, useStaff, type Staff } from '../lib/staff';
import { totalOf, useStudents } from '../lib/students';
import { nextYearOf } from '../lib/year';
import { downloadStaffForm } from '../lib/staffExcel';
import { COURSES, useTimetables, type CourseId, type Timetable } from '../lib/timetable';
import { COURSE_NAMES } from './ScheduleDialogs';
import { Dialog } from './TimetableDialogs';

type Tts = Partial<Record<CourseId, Timetable>>;
const size = (tts: Tts, id: CourseId) => tts[id]?.classes.length ?? 0;

// 관리 화면의 새 학년도 준비 칸. 1월 1일부터 대표교사가 새 학년도를 시작할 때까지 보인다.
export function NewYearSection() {
  const { access } = useSession();
  const [started, setStarted] = useState<{ code: string; year: number } | null>(null);
  if (access.kind !== 'admin') return null;
  const year = nextYearOf(access.school.academicYear);
  return (
    <>
      {year && <Ready schoolId={access.schoolId} year={year} isOwner={access.role === 'owner'} onStarted={(code) => setStarted({ code, year })} />}
      {started && <NewCode {...started} schoolName={access.school.name} onClose={() => setStarted(null)} />}
    </>
  );
}

function Ready({ schoolId, year, isOwner, onStarted }: { schoolId: string; year: number; isOwner: boolean; onStarted: (code: string) => void }) {
  const { items: staff, depts } = useStaff(schoolId);
  const { items: staffNext } = useStaff(schoolId, true);
  const tts = useTimetables(schoolId);
  const ttsNext = useTimetables(schoolId, 'timetablesNext');
  const [asking, setAsking] = useState(false);
  const loaded = staff && staff !== 'fail' && staffNext && staffNext !== 'fail' && tts && ttsNext ? { staff, staffNext, tts, ttsNext } : null;
  const failed = staff === 'fail' || staffNext === 'fail';

  return (
    <section className="section stack">
      <SectionHead icon={<IconSchedule size={20} />} title={`${year}학년도 준비`} sub="시작하기 전까지는 올해 업무분장과 시간표가 그대로 보입니다." />
      {!loaded && <p className="muted">{failed ? '준비 상태를 불러오지 못했습니다. 새로 고쳐 주세요.' : '준비 상태를 불러오고 있습니다.'}</p>}
      {loaded && (
        <ul className="ny-list">
          <li>
            <strong>업무분장</strong>
            <span className="ny-parts">{loaded.staffNext.length ? `${loaded.staffNext.length}명` : <span className="no">없음</span>}</span>
            <Link className="btn btn-secondary btn-sm" to="/app/office/staff?next" aria-label={`${year}학년도 업무분장 열기`}>
              열기
            </Link>
          </li>
          <li>
            <strong>시간표</strong>
            <span className="ny-parts">
              {COURSES.map(({ id, label }) =>
                size(loaded.ttsNext, id) ? (
                  <span key={id}>
                    {label} {size(loaded.ttsNext, id)}학급
                  </span>
                ) : (
                  size(loaded.tts, id) > 0 && (
                    <span key={id} className="no">
                      {label} 없음
                    </span>
                  )
                ),
              )}
              {!COURSES.some(({ id }) => size(loaded.ttsNext, id) || size(loaded.tts, id)) && <span className="no">없음</span>}
            </span>
            <Link className="btn btn-secondary btn-sm" to="/app/office/timetable?next" aria-label={`${year}학년도 시간표 열기`}>
              열기
            </Link>
          </li>
          <li>
            <strong>학교 코드</strong>
            <span className="ny-parts">시작할 때 새로 발급</span>
          </li>
        </ul>
      )}
      <div className="ny-foot">
        <span className="muted">대표교사만 시작할 수 있습니다.</span>
        {isOwner && (
          <button type="button" className="btn btn-primary" disabled={!loaded} onClick={() => setAsking(true)}>
            {year}학년도 시작
          </button>
        )}
      </div>
      {asking && loaded && <StartDialog schoolId={schoolId} year={year} depts={depts} {...loaded} onStarted={onStarted} onClose={() => setAsking(false)} />}
    </section>
  );
}

type StartProps = { schoolId: string; year: number; staff: Staff[]; staffNext: Staff[]; depts: string[]; tts: Tts; ttsNext: Tts; onStarted: (code: string) => void; onClose: () => void };

function StartDialog({ schoolId, year, staff, staffNext, depts, tts, ttsNext, onStarted, onClose }: StartProps) {
  const toast = useToast();
  const { access, refresh } = useSession();
  const students = useStudents(schoolId);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState<{ devices: number; code: string } | null>(null);
  useEffect(() => {
    Promise.all([getDocs(collection(db, `schools/${schoolId}/devices`)), getDoc(doc(db, `schools/${schoolId}/private/code`))])
      .then(([devices, code]) => setNow({ devices: devices.size, code: String(code.data()?.code ?? '') }))
      .catch(() => {
        toast('학교 코드와 기기 목록을 불러오지 못했습니다.');
        onClose();
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const courses = COURSES.filter(({ id }) => size(tts, id) || size(ttsNext, id));
  const count = (n: number, unit: string) => (n ? `${n}${unit}` : '없음');
  const after = (next: number, before: number, unit: string) => (next ? `${next}${unit}` : <span className="no">{before ? '준비 안 됨, 올해 것 유지' : '준비 안 됨'}</span>);

  async function start() {
    setBusy(true);
    try {
      const code = await startNewYear(schoolId, year, authorLabel());
      cleanUpYear(schoolId).catch(() => undefined);
      await refresh().catch(() => undefined);
      onStarted(code);
      onClose();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '시작하지 못했습니다. 바뀐 것은 없습니다. 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`${year}학년도 시작`}
      className="ny-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            취소하기
          </button>
          <button type="button" className="btn btn-primary" onClick={start} disabled={busy || !now}>
            {busy ? '바꾸는 중' : '시작하기'}
          </button>
        </>
      }
    >
      <ul className="ny-notes">
        <li>승인받은 교직원 계정은 그대로 들어옵니다. 학교를 옮긴 교직원은 관리 화면에서 내보내 주세요.</li>
        {!!now?.devices && <li>예전에 코드만으로 입장한 기기 {now.devices}대는 모두 나갑니다.</li>}
        {staff.length > 0 && staffNext.length > 0 && (
          <li>
            올해 업무분장은 사라집니다.{' '}
            <button
              type="button"
              className="btn-text"
              onClick={() => downloadStaffForm(byDept(staff, depts).flatMap((g) => g.list), `${year - 1}학년도_업무분장.xlsx`).catch(() => toast('엑셀 파일을 만들지 못했습니다.'))}
            >
              올해 업무분장 엑셀로 받기
            </button>
          </li>
        )}
        {courses.some(({ id }) => size(tts, id) && size(ttsNext, id)) && <li>올해 시간표는 시간표 화면의 '되돌리기'에 남습니다.</li>}
      </ul>
      <table className="sc-diff">
        <thead>
          <tr>
            <th>구분</th>
            <th>지금</th>
            <th>시작한 뒤</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="sc-kind">업무분장</td>
            <td data-t="지금">{count(staff.length, '명')}</td>
            <td data-t="시작한 뒤">{after(staffNext.length, staff.length, '명')}</td>
          </tr>
          {courses.map(({ id }) => (
            <tr key={id}>
              <td className="sc-kind">{COURSE_NAMES[id]} 시간표</td>
              <td data-t="지금">{count(size(tts, id), '학급')}</td>
              <td data-t="시작한 뒤">{after(size(ttsNext, id), size(tts, id), '학급')}</td>
            </tr>
          ))}
          {students && typeof students === 'object' && (
            <tr>
              <td className="sc-kind">학적현황 인원</td>
              <td data-t="지금">{totalOf(students.classes).all}명</td>
              <td data-t="시작한 뒤">빈칸</td>
            </tr>
          )}
          <tr>
            <td className="sc-kind">학교 코드</td>
            <td data-t="지금">{now ? formatCode(now.code) : '···-···'}</td>
            <td data-t="시작한 뒤">새로 발급</td>
          </tr>
        </tbody>
      </table>
    </Dialog>
  );
}

function NewCode({ schoolName, code, year, onClose }: { schoolName: string; code: string; year: number; onClose: () => void }) {
  const toast = useToast();
  return (
    <Dialog
      title="새 학교 코드"
      className="ny-dialog"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteText(schoolName, code));
              toast('안내문을 복사했습니다.');
            }}
          >
            안내문 복사하기
          </button>
        </>
      }
    >
      <div className="ny-code">
        <div className="code-view">{formatCode(code)}</div>
        <p className="muted">{year}학년도 코드</p>
        <p>
          접속 링크와 새 코드가 든 안내문을 교직원에게 전해 주세요.
          <br />
          관리 화면에서도 언제든 볼 수 있습니다.
        </p>
      </div>
    </Dialog>
  );
}
