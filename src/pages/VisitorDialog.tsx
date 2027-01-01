import { useEffect, useState, type FormEvent } from 'react';
import { auth } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconClose } from '../components/Icons';
import { PrivacyError } from '../components/PrivacyError';
import { useToast } from '../components/Toast';
import { savedRoom, saveRoom } from '../lib/author';
import { hideAuthor, hideMiddle } from '../lib/privacy';
import { ymd } from '../lib/rooms';
import { checkVisitor, COURSES, deleteVisitor, hideVisitor, PURPOSES, saveVisitor, WEEKDAYS, type VisitorInput } from '../lib/visitors';
import type { Visitor, VisitSlot } from '../lib/types';

type Props = {
  schoolId: string;
  visitor?: Visitor; // 있으면 고치기(권한이 없으면 보기만)
  depts: string[];
  isAdmin: boolean;
  onClose: () => void;
};

const DIRECT = '직접 입력';

// 방문자 등록·고치기 창
export function VisitorDialog({ schoolId, visitor, depts, isAdmin, onClose }: Props) {
  const v = visitor && hideVisitor(visitor);
  const toast = useToast();
  const canEdit = !v || isAdmin || v.createdBy === auth.currentUser?.uid;
  const presetPurpose = !v || PURPOSES.includes(v.purpose);
  const [kind, setKind] = useState<'short' | 'regular'>(v?.kind ?? 'short');
  const [name, setName] = useState(v?.name ?? '');
  const [org, setOrg] = useState(v?.org ?? '');
  const [car, setCar] = useState(v?.car ?? '');
  const [purposeSel, setPurposeSel] = useState(v ? (presetPurpose ? v.purpose : DIRECT) : '');
  const [purposeText, setPurposeText] = useState(v && !presetPurpose ? v.purpose : '');
  const [course, setCourse] = useState(v?.course ?? '');
  const [dept, setDept] = useState(v?.dept ?? '');
  const [staff, setStaff] = useState(v?.staff ?? '');
  const [from, setFrom] = useState(v?.from ?? ymd(new Date()));
  const [to, setTo] = useState(v?.kind === 'regular' ? v.to : '');
  const [time, setTime] = useState(v?.time ?? '');
  const [slots, setSlots] = useState<VisitSlot[]>(v?.slots ?? []);
  const [spec, setSpec] = useState(v?.spec ?? '');
  const [hours, setHours] = useState(v?.hours ?? '');
  const [note, setNote] = useState(v?.note ?? '');
  const [author, setAuthor] = useState(v ? hideAuthor(v.author) : savedRoom());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const purpose = purposeSel === DIRECT ? purposeText : purposeSel;
  const isInstructor = purpose === '외부강사';

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (confirmDelete) setConfirmDelete(false);
      else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [busy, confirmDelete, onClose]);

  function toggleDay(day: number) {
    setError('');
    setSlots((list) =>
      list.some((s) => s.day === day)
        ? list.filter((s) => s.day !== day)
        : [...list, { day, time: list[0]?.time ?? '09:00' }].sort((a, b) => a.day - b.day),
    );
  }
  const setSlotTime = (day: number, t: string) => setSlots((list) => list.map((s) => (s.day === day ? { ...s, time: t } : s)));
  const applyFirstTime = () => setSlots((list) => list.map((s) => ({ ...s, time: list[0].time })));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !canEdit) return;
    const input: VisitorInput = {
      kind, name, org, car, purpose, course, dept, staff, from,
      to: kind === 'short' ? from : to,
      time: kind === 'short' ? time : '',
      slots: kind === 'regular' ? slots : [],
      spec: isInstructor ? spec : '',
      hours: isInstructor ? hours : '',
      note, author,
    };
    const problem = checkVisitor(input);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await saveVisitor(schoolId, input, v);
      if (!v) saveRoom(author);
      toast(v ? '방문자 정보를 고쳤습니다.' : `${hideMiddle(name)} 님을 등록했습니다.`);
      onClose();
    } catch {
      setError('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  }

  async function remove() {
    if (!v) return;
    setBusy(true);
    try {
      await deleteVisitor(schoolId, v.id);
      toast('방문자를 지웠습니다.');
      onClose();
    } catch {
      toast('지우지 못했습니다.');
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const title = !v ? '방문자 등록' : canEdit ? '방문자 고치기' : '방문자 정보';

  return (
    <>
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <form className="card dialog event-dialog visitor-dialog" onClick={(e) => e.stopPropagation()} onSubmit={save} onChange={() => setError('')} noValidate>
        <div className="event-dialog-head">
          <h2 className="card-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose size={20} />
          </button>
        </div>
        <fieldset className="vd-fieldset" disabled={!canEdit || busy}>
        <div className="event-dialog-body stack vd-body">
          {!canEdit && <p className="muted vd-note">등록한 기기와 관리자만 고칠 수 있습니다.</p>}

          <div className="vd-kind" role="radiogroup" aria-label="방문 유형">
            {(['short', 'regular'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                {k === 'short' ? '단기 방문' : '정기 방문'}
                <small>{k === 'short' ? '하루만 와요' : '기간 동안 요일마다 와요'}</small>
              </button>
            ))}
          </div>

          <div className="vd-two">
            <div className="field">
              <label htmlFor="vd-name">방문자 이름</label>
              <input id="vd-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
              <PrivacyError text={name} />
              <span className="hint">가운데 글자는 가려서 저장합니다.</span>
            </div>
            <div className="field">
              <label htmlFor="vd-org">소속·기관</label>
              <input id="vd-org" className="input" value={org} maxLength={50} onChange={(e) => setOrg(e.target.value)} />
              <PrivacyError text={org} />
            </div>
          </div>

          <div className="vd-two">
            <div className="field">
              <label htmlFor="vd-purpose">방문 목적</label>
              <select id="vd-purpose" className="select" value={purposeSel} onChange={(e) => setPurposeSel(e.target.value)}>
                <option value="">고르기</option>
                {[...PURPOSES, DIRECT].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              {purposeSel === DIRECT && (
                <input className="input" aria-label="방문 목적 직접 입력" value={purposeText} maxLength={20} onChange={(e) => setPurposeText(e.target.value)} />
              )}
              <PrivacyError text={purposeText} />
            </div>
            <div className="field">
              <label htmlFor="vd-course">방문 과정</label>
              <select id="vd-course" className="select" value={course} onChange={(e) => setCourse(e.target.value)}>
                <option value="">없음</option>
                {COURSES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {isInstructor && (
            <div className="vd-two">
              <div className="field">
                <label htmlFor="vd-spec">교육 내용</label>
                <input id="vd-spec" className="input" value={spec} maxLength={100} onChange={(e) => setSpec(e.target.value)} placeholder="예: 난타, 원예 치료" />
                <PrivacyError text={spec} />
              </div>
              <div className="field">
                <label htmlFor="vd-hours">시수</label>
                <input id="vd-hours" className="input" value={hours} maxLength={10} onChange={(e) => setHours(e.target.value)} placeholder="예: 2" />
              </div>
            </div>
          )}

          <div className="vd-two">
            <div className="field">
              <label htmlFor="vd-dept">담당 부서</label>
              <input id="vd-dept" className="input" list="vd-dept-list" value={dept} maxLength={30} onChange={(e) => setDept(e.target.value)} placeholder="고르거나 직접 쓰기" />
              <datalist id="vd-dept-list">
                {depts.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="vd-staff">담당자</label>
              <input id="vd-staff" className="input" value={staff} maxLength={20} onChange={(e) => setStaff(e.target.value)} />
              <span className="hint">끝 글자는 가려서 저장합니다.</span>
            </div>
          </div>

          {kind === 'short' ? (
            <div className="vd-two">
              <div className="field">
                <label htmlFor="vd-date">방문일</label>
                <input id="vd-date" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="vd-time">방문 시간</label>
                <input id="vd-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            </div>
          ) : (
            <>
              <div className="vd-two">
                <div className="field">
                  <label htmlFor="vd-from">시작일</label>
                  <input id="vd-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="vd-to">종료일</label>
                  <input id="vd-to" type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
                </div>
              </div>
              <div className="field">
                <span className="vd-label" id="vd-days-label">오는 요일과 시간</span>
                <div className="vd-days" role="group" aria-labelledby="vd-days-label">
                  {[1, 2, 3, 4, 5].map((d) => (
                    <button key={d} type="button" aria-pressed={slots.some((s) => s.day === d)} className={slots.some((s) => s.day === d) ? 'on' : ''} onClick={() => toggleDay(d)}>
                      {WEEKDAYS[d]}
                    </button>
                  ))}
                </div>
                {slots.length > 0 && (
                  <div className="vd-slots">
                    {slots.map((s) => (
                      <label key={s.day} className="vd-slot">
                        <span>{WEEKDAYS[s.day]}요일</span>
                        <input type="time" className="input" value={s.time} onChange={(e) => setSlotTime(s.day, e.target.value)} />
                      </label>
                    ))}
                    {slots.length > 1 && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={applyFirstTime}>
                        첫 시간을 모두에 적용
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          <div className="vd-two">
            <div className="field">
              <label htmlFor="vd-car">차량번호 뒤 4자리</label>
              <input id="vd-car" className="input" value={car} maxLength={30} onChange={(e) => setCar(e.target.value)} placeholder="예: 3456" />
            </div>
            <div className="field">
              <label htmlFor="vd-author">등록한 교실</label>
              <input id="vd-author" className="input" value={author} maxLength={20} onChange={(e) => setAuthor(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="vd-note">비고</label>
            <input id="vd-note" className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            <PrivacyError text={note} />
          </div>

        </div>
        </fieldset>
        {error && (
          <p className="error vd-error" role="alert">
            {error}
          </p>
        )}
        <div className="event-dialog-foot">
          {v && canEdit && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
              지우기
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            {canEdit ? '취소' : '닫기'}
          </button>
          {canEdit && (
            <button type="submit" className="btn btn-primary event-save" disabled={busy}>
              {v ? '저장하기' : '등록하기'}
            </button>
          )}
        </div>
      </form>
    </div>
    {confirmDelete && v && (
      <ConfirmDialog title="이 방문자를 지울까요?" confirmLabel="지우기" cancelLabel="그대로 두기" danger busy={busy} onConfirm={remove} onCancel={() => setConfirmDelete(false)}>
        {v.name} 님의 방문 정보와 입실 확인 기록이 함께 지워지고, 되돌릴 수 없습니다.
      </ConfirmDialog>
    )}
    </>
  );
}
