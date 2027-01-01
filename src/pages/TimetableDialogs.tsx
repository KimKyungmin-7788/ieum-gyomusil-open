import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconClose } from '../components/Icons';
import { useToast } from '../components/Toast';
import {
  courseLabel,
  periodCount,
  restoreTimetable,
  savePeriods,
  saveTimetable,
  useTtHistory,
  type CourseId,
  type Timetable,
  type TtHistory,
  type TtPeriod,
  type TtPlace,
} from '../lib/timetable';
import { hideAuthor } from '../lib/privacy';
import { readTimetableFile, type ParsedCourse } from '../lib/timetableImport';

type Tts = Partial<Record<CourseId, Timetable>>;

export function Dialog({ title, onClose, busy, children, foot, wide, className = '' }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode; foot: ReactNode; wide?: boolean; className?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [busy, onClose]);
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={title} onClick={() => !busy && onClose()}>
      <div className={`card dialog event-dialog tt-dialog${wide ? ' wide' : ''} ${className}`} onClick={(e) => e.stopPropagation()}>
        <div className="event-dialog-head">
          <h2 className="card-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기" disabled={busy}>
            <IconClose size={20} />
          </button>
        </div>
        <div className="event-dialog-body stack" style={{ gap: 10 }}>
          {children}
        </div>
        <div className="event-dialog-foot">{foot}</div>
      </div>
    </div>
  );
}

// 엑셀 올리기: 파일을 고르면 과정별 미리 보기, '이대로 바꾸기'를 눌러야 저장한다. 새 학년도 준비면 교시는 올해(base) 것을 잇는다.
export function TtUpload({ schoolId, tts, base, by, place }: { schoolId: string; tts: Tts; base: Tts; by: string; place: TtPlace }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedCourse[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      setParsed(await readTimetableFile(file));
    } catch (e) {
      toast(e instanceof Error ? e.message : '파일을 읽지 못했습니다.');
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function save() {
    if (!parsed) return;
    setBusy(true);
    try {
      for (const p of parsed) await saveTimetable(schoolId, p.course, p.classes, by, tts[p.course], (tts[p.course] ?? base[p.course])?.periods, place);
      toast(`${parsed.map((p) => courseLabel(p.course)).join('·')} 시간표를 바꿨습니다.`);
      setParsed(null);
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
        엑셀 올리기
      </button>
      <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {parsed && (
        <Dialog
          title="시간표 올리기"
          wide
          busy={busy}
          onClose={() => setParsed(null)}
          foot={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setParsed(null)} disabled={busy}>
                그만두기
              </button>
              <button type="button" className="btn btn-primary event-save" onClick={save} disabled={busy}>
                {busy ? '바꾸는 중' : '이대로 바꾸기'}
              </button>
            </>
          }
        >
          <p className="muted">파일에 있는 과정만 바뀝니다. {place === 'timetables' ? "바꾸기 전 시간표는 '되돌리기'에 남습니다." : '준비한 시간표는 바꾸기 전 것이 남지 않습니다.'} 선생님 이름은 끝 글자를 가려 저장합니다.</p>
          {parsed.map((p) => {
            const teachers = new Set(p.classes.flatMap((c) => [c.homeroom, ...Object.values(c.cells).map((x) => x.t ?? '')]).filter(Boolean));
            const before = tts[p.course]?.classes.length ?? 0;
            return (
              <section key={p.course} className="tt-preview">
                <h3>
                  {courseLabel(p.course)} <span className="muted">학급 {p.classes.length}개 · 수업 {p.lessons}칸 · 선생님 {teachers.size}명</span>
                </h3>
                <p className="tt-preview-classes">
                  {p.classes.map((c) => (
                    <span key={c.name}>
                      {c.name}
                      {c.homeroom && <small> {c.homeroom}</small>}
                    </span>
                  ))}
                </p>
                {before > 0 && <p className="muted">지금 있는 {courseLabel(p.course)} 시간표(학급 {before}개)를 이것으로 바꿉니다.</p>}
                {p.problems.length > 0 && (
                  <ul className="tt-problems">
                    {p.problems.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </Dialog>
      )}
    </>
  );
}

// 교시 설정: 과정마다 교시 이름과 시각
export function TtPeriodsDialog({ schoolId, place, course, tt, by, onClose }: { schoolId: string; place: TtPlace; course: CourseId; tt?: Timetable; by: string; onClose: () => void }) {
  const toast = useToast();
  const n = Math.max(periodCount(tt), 1);
  const [rows, setRows] = useState<TtPeriod[]>(() => Array.from({ length: n }, (_, i) => ({ label: tt?.periods[i]?.label || `${i + 1}교시`, start: tt?.periods[i]?.start ?? '', end: tt?.periods[i]?.end ?? '' })));
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: keyof TtPeriod, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  async function save() {
    if (rows.some((r) => !r.label.trim() || r.label.length > 10)) return toast('교시 이름은 1~10자로 적어 주세요.');
    if (rows.some((r) => (r.start && r.end && r.start >= r.end) || (!!r.start !== !!r.end))) return toast('시작과 끝을 모두 적고, 끝이 시작보다 늦게 해 주세요.');
    setBusy(true);
    try {
      await savePeriods(schoolId, course, rows.map((r) => ({ label: r.label.trim(), ...(r.start ? { start: r.start, end: r.end } : {}) })), by, tt, place);
      toast('교시를 저장했습니다.');
      onClose();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '저장하지 못했습니다.');
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`${courseLabel(course)} 교시 설정`}
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            취소하기
          </button>
          <button type="button" className="btn btn-primary event-save" onClick={save} disabled={busy}>
            저장하기
          </button>
        </>
      }
    >
      <p className="muted">시각은 비워 두어도 됩니다. 비우면 교시 이름만 보입니다.</p>
      <div className="tt-periods">
        {rows.map((r, i) => (
          <div key={i} className="tt-period-row">
            <input aria-label={`${i + 1}번째 교시 이름`} value={r.label} maxLength={10} onChange={(e) => set(i, 'label', e.target.value)} />
            <input type="time" aria-label={`${r.label} 시작`} value={r.start} onChange={(e) => set(i, 'start', e.target.value)} />
            <span className="muted">~</span>
            <input type="time" aria-label={`${r.label} 끝`} value={r.end} onChange={(e) => set(i, 'end', e.target.value)} />
            {i === rows.length - 1 && rows.length > 1 && i + 1 > periodCount({ classes: tt?.classes ?? [], periods: [] }) && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows((x) => x.slice(0, -1))}>
                빼기
              </button>
            )}
          </div>
        ))}
      </div>
      {rows.length < 12 && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setRows((x) => [...x, { label: `${x.length + 1}교시`, start: '', end: '' }])}>
          교시 더하기
        </button>
      )}
    </Dialog>
  );
}

// 되돌리기: 바꾸기 직전 사본 최근 5개
export function TtHistoryDialog({ schoolId, course, tt, by, onClose }: { schoolId: string; course: CourseId; tt?: Timetable; by: string; onClose: () => void }) {
  const toast = useToast();
  const list = useTtHistory(schoolId, course);
  const [pick, setPick] = useState<TtHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  async function restore() {
    if (!pick) return;
    setBusy(true);
    try {
      await restoreTimetable(schoolId, pick, by, tt);
      toast('그 시간표로 되돌렸습니다.');
      onClose();
    } catch {
      toast('되돌리지 못했습니다.');
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        title={`${courseLabel(course)} 시간표 되돌리기`}
        onClose={onClose}
        busy={busy}
        foot={
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            닫기
          </button>
        }
      >
        <p className="muted">시간표를 바꿀 때마다 바꾸기 전 것을 최근 5개까지 남깁니다. 되돌려도 지금 시간표가 다시 여기 남습니다.</p>
        {list.length === 0 && <p className="home-card-empty">남아 있는 이전 시간표가 없습니다.</p>}
        <ul className="tt-history">
          {list.map((h) => (
            <li key={h.id}>
              <div>
                <strong>{when(h.savedAt)}</strong>에 {hideAuthor(h.replacedBy)}에서 바꾸기 전 시간표
                <div className="muted">
                  학급 {h.classes.length}개{h.savedBy ? ` · 처음 올린 곳 ${hideAuthor(h.savedBy)}` : ''}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPick(h)}>
                이것으로 되돌리기
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
      {pick && (
        <ConfirmDialog title="이 시간표로 되돌릴까요?" confirmLabel="되돌리기" busy={busy} onConfirm={restore} onCancel={() => setPick(null)}>
          지금 {courseLabel(course)} 시간표가 {when(pick.savedAt)} 것으로 바뀌고, 지금 것은 되돌리기 목록에 남습니다.
        </ConfirmDialog>
      )}
    </>
  );
}
