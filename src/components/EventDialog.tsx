import { useState, type FormEvent } from 'react';
import { addDoc, arrayUnion, collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { IconChevronRight, IconClose } from './Icons';
import { useToast } from './Toast';
import type { WeeklyItem } from '../lib/types';
import { savedRoom, saveRoom } from '../lib/author';
import { hideAuthor, looksLikeName, privateIn, ROOM_ONLY } from '../lib/privacy';
import { PrivacyError } from './PrivacyError';

const DEPT_KEY = 'ieum.lastDept';

type Props = {
  schoolId: string;
  date: string;
  event?: WeeklyItem; // 있으면 수정
  depts: string[];
  onClose: () => void;
  weekly?: boolean; // 주간업무로 저장한다(월중행사 달력에는 나오지 않는다). 비고 칸이 더 있다.
  canDelete?: boolean; // 지우기 단추를 보일지(주간업무는 누구나 고치지만 지우기는 올린 기기와 관리자만)
};

// 월중행사·주간업무 입력·수정 창
export function EventDialog({ schoolId, date: initialDate, event, depts, onClose, weekly = false, canDelete = true }: Props) {
  const name = weekly ? '주간업무' : '월중행사';
  const col = weekly ? 'weekly' : 'events';
  const toast = useToast();
  const [date, setDate] = useState(event?.date ?? initialDate);
  const [content, setContent] = useState(event?.content ?? '');
  const [dept, setDept] = useState(event?.dept ?? localStorage.getItem(DEPT_KEY) ?? '');
  const [author, setAuthor] = useState(event ? hideAuthor(event.author) : savedRoom());
  const [note, setNote] = useState(event?.note ?? '');
  const [deptOpen, setDeptOpen] = useState(false);
  const [deptTyped, setDeptTyped] = useState(false); // 직접 치는 중이면 목록을 걸러 보여 준다
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const deptQuery = dept.trim();
  const deptOptions = deptTyped ? depts.filter((d) => d !== deptQuery && d.includes(deptQuery)) : depts;
  const authorError = looksLikeName(author) ? ROOM_ONLY : privateIn(author);
  const ready = date && content.trim() && deptQuery && author.trim() && !authorError && !privateIn(content, note, deptQuery);
  const rememberedAuthor = !event && !!savedRoom();

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    const data = { date, content: content.trim(), dept: deptQuery, author: author.trim(), ...(weekly ? { note: note.trim() } : {}) };
    try {
      if (event) {
        await setDoc(doc(db, `schools/${schoolId}/${col}/${event.id}`), {
          ...data,
          createdBy: event.createdBy,
          createdAt: event.createdAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, `schools/${schoolId}/${col}`), {
          ...data,
          createdBy: auth.currentUser?.uid,
          createdAt: serverTimestamp(),
        });
      }
      // 직접 쓴 새 부서는 다음부터 목록에 나오게 더한다.
      if (!depts.includes(deptQuery)) {
        await setDoc(doc(db, `schools/${schoolId}/config/departments`), { names: arrayUnion(deptQuery) }, { merge: true }).catch(
          () => undefined,
        );
      }
      localStorage.setItem(DEPT_KEY, deptQuery);
      if (!event) saveRoom(data.author);
      toast(event ? `${name}를 고쳤습니다.` : `${name}를 저장했습니다.`);
      onClose();
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  }

  async function remove() {
    if (!event) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, `schools/${schoolId}/${col}/${event.id}`));
      toast(`${name}를 지웠습니다.`);
      onClose();
    } catch {
      toast('지우지 못했습니다.');
      setBusy(false);
    }
  }

  const title = event ? `${name} 수정하기` : `${name} 입력하기`;

  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <form className="card dialog event-dialog" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="event-dialog-head">
          <h2 className="card-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose size={20} />
          </button>
        </div>
        <div className="event-dialog-body stack">
          <div className="field">
            <label htmlFor="ev-dept">주관 부서</label>
            <div className="suggest combo">
              <input
                id="ev-dept"
                className="input"
                value={dept}
                maxLength={30}
                autoComplete="off"
                role="combobox"
                aria-expanded={deptOpen}
                aria-controls="ev-dept-list"
                onChange={(e) => {
                  setDept(e.target.value);
                  setDeptTyped(true);
                  setDeptOpen(true);
                }}
                onClick={() => {
                  setDeptTyped(false);
                  setDeptOpen(true);
                }}
                onBlur={() => setTimeout(() => setDeptOpen(false), 150)}
                placeholder="목록에서 고르거나 직접 쓰기"
                required
              />
              <button
                type="button"
                className="combo-toggle"
                aria-label="부서 목록 펼치기"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setDeptTyped(false);
                  setDeptOpen((o) => !o);
                  document.getElementById('ev-dept')?.focus();
                }}
              >
                <IconChevronRight size={20} />
              </button>
              {deptOpen && (
                <div className="suggest-list" id="ev-dept-list" role="listbox">
                  {deptOptions.map((d) => (
                    <button
                      type="button"
                      key={d}
                      role="option"
                      aria-selected={d === deptQuery}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setDept(d);
                        setDeptOpen(false);
                      }}
                    >
                      {d}
                    </button>
                  ))}
                  {deptOptions.length === 0 && (
                    <p className="combo-empty">
                      {depts.length === 0
                        ? '등록된 부서가 없습니다. 부서 이름을 직접 써 주세요. 대표교사가 관리 화면에서 부서 목록을 등록하면 여기서 고를 수 있습니다.'
                        : '목록에 없는 부서입니다. 이대로 저장하면 목록에 더해집니다.'}
                    </p>
                  )}
                </div>
              )}
            </div>
            <PrivacyError text={dept} />
          </div>
          <div className="field">
            <label htmlFor="ev-date">날짜</label>
            <input id="ev-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="ev-content">일정 내용</label>
            <input
              id="ev-content"
              className="input"
              value={content}
              maxLength={300}
              onChange={(e) => setContent(e.target.value)}
              placeholder="예: 개학식(10:00~, 해송관, 전교생)"
              required
              autoFocus={!event}
            />
            <PrivacyError text={content} />
            <span className="hint">
              시간과 장소, 대상은 괄호 안에 함께 적어 주세요. 학생 이름과 연락처는 적지 않습니다.{weekly && ' 여기서 넣은 일은 월중행사 달력에는 나오지 않습니다.'}
            </span>
          </div>
          {weekly && (
            <div className="field">
              <label htmlFor="ev-note">비고 (선택)</label>
              <input id="ev-note" className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
              <PrivacyError text={note} />
            </div>
          )}
          <div className="field">
            <label htmlFor="ev-author">작성자 (교실명)</label>
            <input
              id="ev-author"
              className="input"
              value={author}
              maxLength={20}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="예: 중학 2-1, 3층 교무실"
              required
            />
            {authorError ? (
              <span className="error" role="alert">
                {authorError}
              </span>
            ) : (
              <span className="hint">
                {rememberedAuthor ? '이 기기에 기억된 교실명입니다. 다른 교실이면 고쳐 주세요.' : '이름 대신 교실명을 적습니다. 다음부터 자동으로 채워집니다.'}
              </span>
            )}
          </div>
        </div>
        <div className="event-dialog-foot">
          {event && canDelete && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
              지우기
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="submit" className="btn btn-primary event-save" disabled={!ready || busy}>
            저장하기
          </button>
        </div>
        {confirmDelete && (
          <div className="event-confirm" role="alertdialog" aria-label="행사 지우기 확인">
            <p>이 {name}를 지울까요? 지우면 되돌릴 수 없습니다.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>
                취소
              </button>
              <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
                지우기
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

// 고칠 수 없는 행사를 눌렀을 때 보여 주는 창
export function EventDetail({
  event,
  color,
  onClose,
  weekly = false,
}: {
  event: WeeklyItem;
  color: { strong: string; soft: string };
  onClose: () => void;
  weekly?: boolean;
}) {
  const [y, m, d] = event.date.split('-').map(Number);
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={weekly ? '주간업무' : '월중행사'} onClick={onClose}>
      <div className="card dialog stack" onClick={(e) => e.stopPropagation()}>
        <div className="event-dialog-head" style={{ padding: 0, border: 'none' }}>
          <span className="chip" style={{ background: color.soft, color: color.strong }}>
            {event.dept}
          </span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose size={20} />
          </button>
        </div>
        <p className="muted">
          {y}년 {m}월 {d}일
        </p>
        <p style={{ fontSize: 17, whiteSpace: 'pre-wrap' }}>{event.content}</p>
        {event.note && <p className="muted">비고 {event.note}</p>}
        {event.author && <p className="muted">작성자 {hideAuthor(event.author)}</p>}
        <p className="muted">이 {weekly ? '주간업무' : '행사'}는 올린 기기와 관리자만 고칠 수 있습니다.</p>
      </div>
    </div>
  );
}
