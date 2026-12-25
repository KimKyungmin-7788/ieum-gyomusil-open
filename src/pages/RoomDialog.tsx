import { useEffect, useRef, useState, type FormEvent } from 'react';
import { arrayRemove, arrayUnion, deleteDoc, doc, FieldPath, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconChevronLeft, IconChevronRight, IconClose } from '../components/Icons';
import { useToast } from '../components/Toast';
import { saveAuthor, savedAuthor } from '../lib/author';
import { cellState, enterManagerPin, parseYmd, schoolWeek, useBookings, useIsManager, ymd } from '../lib/rooms';
import { downloadTemplate, readTemplate } from '../lib/roomsExcel';
import type { Booking, FixedSchedule, Period, Room } from '../lib/types';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const BOOK_DAYS = 28; // 일반 교직원은 4주 앞까지

type Props = {
  schoolId: string;
  room: Room;
  periods: Period[];
  fixed: FixedSchedule | undefined;
  isAdmin: boolean;
  isOwner: boolean;
  adminName: string;
  onEdit: () => void;
  onClose: () => void;
};

// 방 모달: 날짜를 고르면 그날 교시 표가 나오고, 빈 교시에 예약한다.
export function RoomDialog({ schoolId, room, periods, fixed, isAdmin, isOwner, adminName, onEdit, onClose }: Props) {
  const toast = useToast();
  const todayKey = ymd(new Date());
  const [date, setDate] = useState(() => {
    const t = new Date();
    return t.getDay() === 0 || t.getDay() === 6 ? ymd(schoolWeek()[0]) : todayKey;
  });
  const week = schoolWeek(parseYmd(date)).map(ymd);
  const bookings = useBookings(schoolId, week[0], week[4]);
  const [writing, setWriting] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [author, setAuthor] = useState(() => savedAuthor() || adminName);
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState<Booking | null>(null);
  const myUid = auth.currentUser?.uid;
  const isManager = useIsManager(schoolId, room.id);
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState('');

  // 담당자 일: 서식 내려받기·올리기, 이 날 고정 비우기
  const canManage = isManager || isAdmin;
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ from: string; to: string; cells: Record<string, string> } | null>(null);
  const fixedRef = doc(db, `schools/${schoolId}/rooms/${room.id}/fixed/current`);
  const fixedTextAt = (pi: number) =>
    fixed && date >= fixed.from && date <= fixed.to ? fixed.cells[`${parseYmd(date).getDay()}-${pi}`] : undefined;

  // Esc: 위에 뜬 창(취소 확인, 미리 보기)부터 닫고, 없으면 방 모달을 닫는다.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (cancel) setCancel(null);
      else if (preview) setPreview(null);
      else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [busy, cancel, preview, onClose]);

  async function download() {
    try {
      await downloadTemplate(room.name, periods, fixed);
    } catch {
      toast('서식을 만들지 못했습니다.');
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    try {
      setPreview(await readTemplate(file, periods));
    } catch (err) {
      toast(err instanceof Error ? err.message : '파일을 읽지 못했습니다.');
    }
    if (fileRef.current) fileRef.current.value = '';
  }

  async function saveFixed() {
    if (!preview) return;
    setBusy(true);
    try {
      await setDoc(fixedRef, { ...preview, off: {}, updatedBy: (author || room.managerName || '담당자').slice(0, 20) });
      toast('고정 시간표를 저장했습니다.');
      setPreview(null);
    } catch {
      toast('저장하지 못했습니다. 담당자 PIN을 다시 넣어 보세요.');
    }
    setBusy(false);
  }

  async function setOff(pi: number, off: boolean) {
    setBusy(true);
    try {
      await updateDoc(fixedRef, new FieldPath('off', date), off ? arrayUnion(pi) : arrayRemove(pi));
      toast(off ? `${periods[pi].label} 고정 수업을 이 날만 비웠습니다.` : '고정 수업을 되돌렸습니다.');
    } catch {
      toast('바꾸지 못했습니다.');
    }
    setBusy(false);
  }

  async function submitPin(e: FormEvent) {
    e.preventDefault();
    if (!/^[0-9]{4}$/.test(pin) || busy) return;
    setBusy(true);
    try {
      await enterManagerPin(schoolId, room.id, pin);
      toast('담당자로 확인되었습니다.');
      setPinOpen(false);
      setPin('');
    } catch {
      toast('PIN이 맞지 않습니다.');
    }
    setBusy(false);
  }

  const limit = new Date();
  limit.setDate(limit.getDate() + BOOK_DAYS);
  const limitKey = ymd(limit);
  const bookable = date >= todayKey && (isAdmin || date <= limitKey);
  const d = parseYmd(date);

  function moveWeek(n: number) {
    const x = parseYmd(week[0]);
    x.setDate(x.getDate() + n * 7);
    setDate(ymd(x));
    setWriting(null);
  }

  async function book(e: FormEvent) {
    e.preventDefault();
    if (writing === null || !text.trim() || !author.trim() || busy) return;
    setBusy(true);
    try {
      await setDoc(doc(db, `schools/${schoolId}/bookings/${room.id}_${date}_${writing}`), {
        roomId: room.id,
        date,
        period: writing,
        text: text.trim(),
        author: author.trim(),
        createdBy: myUid,
        createdAt: serverTimestamp(),
      });
      saveAuthor(author.trim());
      toast(`${periods[writing].label} 예약을 마쳤습니다.`);
      setWriting(null);
      setText('');
    } catch {
      // 문서 이름이 같으면 고치기로 처리되어 규칙에서 막힌다: 그 사이 다른 사람이 먼저 예약한 경우
      toast('예약하지 못했습니다. 그 사이 다른 분이 예약했거나 예약할 수 없는 칸입니다.');
    }
    setBusy(false);
  }

  async function removeBooking() {
    if (!cancel) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, `schools/${schoolId}/bookings/${cancel.id}`));
      toast('예약을 취소했습니다.');
    } catch {
      toast('취소하지 못했습니다.');
    }
    setBusy(false);
    setCancel(null);
  }

  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={`${room.name} 예약`} onClick={onClose}>
      <div className="card dialog room-dialog stack" onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {room.name}
            </h2>
            <p className="muted" style={{ fontSize: 13 }}>
              담당 {room.managerName || '미정'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose size={20} />
          </button>
        </div>

        <div className="rd-week">
          <button type="button" className="icon-btn" onClick={() => moveWeek(-1)} aria-label="이전 주">
            <IconChevronLeft size={18} />
          </button>
          {week.map((k) => {
            const x = parseYmd(k);
            return (
              <button
                key={k}
                type="button"
                className={`rd-day${k === date ? ' on' : ''}${k === todayKey ? ' today' : ''}`}
                onClick={() => {
                  setDate(k);
                  setWriting(null);
                }}
                aria-pressed={k === date}
              >
                <span>{DAYS[x.getDay()]}</span>
                <strong>{x.getDate()}</strong>
              </button>
            );
          })}
          <button type="button" className="icon-btn" onClick={() => moveWeek(1)} aria-label="다음 주">
            <IconChevronRight size={18} />
          </button>
        </div>
        <div className="spread" style={{ alignItems: 'center' }}>
          <strong style={{ fontSize: 14 }}>
            {d.getMonth() + 1}월 {d.getDate()}일 ({DAYS[d.getDay()]})
          </strong>
          <input
            type="date"
            className="input rd-date"
            value={date}
            aria-label="날짜 고르기"
            onChange={(e) => {
              if (!e.target.value) return;
              const x = parseYmd(e.target.value);
              setDate(x.getDay() === 0 || x.getDay() === 6 ? ymd(schoolWeek(x)[0]) : e.target.value);
              setWriting(null);
            }}
          />
        </div>
        {!bookable && (
          <p className="rd-note">{date < todayKey ? '지난 날짜는 보기만 할 수 있습니다.' : '예약은 오늘부터 4주 앞까지 할 수 있습니다.'}</p>
        )}

        <ul className="rd-list">
          {periods.map((p, pi) => {
            const c = cellState(room.id, date, pi, fixed, bookings);
            const mine = c.kind === 'booked' && (isAdmin || isManager || c.booking.createdBy === myUid);
            return (
              <li key={pi} className={`rd-row ${c.kind}`}>
                <div className="rd-period">
                  <strong>{p.label}</strong>
                  <span>
                    {p.start}~{p.end}
                  </span>
                </div>
                {writing === pi ? (
                  <form className="rd-form" onSubmit={book}>
                    <input
                      className="input"
                      autoFocus
                      value={text}
                      maxLength={40}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="학급·용도 (예: 3-1반 미술)"
                      aria-label="학급·용도"
                      required
                    />
                    {!savedAuthor() && !adminName && (
                      <input
                        className="input rd-author"
                        value={author}
                        maxLength={20}
                        onChange={(e) => setAuthor(e.target.value)}
                        placeholder="실명"
                        aria-label="예약자 실명"
                        required
                      />
                    )}
                    <button className="btn btn-primary btn-sm" disabled={busy || !text.trim() || !author.trim()}>
                      예약하기
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWriting(null)}>
                      그만두기
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="rd-content">
                      {c.kind === 'booked' && (
                        <>
                          <strong>{c.booking.author}</strong> · {c.booking.text}
                        </>
                      )}
                      {c.kind === 'fixed' && (
                        <>
                          <span className="rd-tag">고정</span> {c.text}
                        </>
                      )}
                      {c.kind === 'free' &&
                        (fixedTextAt(pi) ? (
                          <>
                            <span className="rd-tag off">고정 비움</span> <span className="muted">{fixedTextAt(pi)}</span>
                          </>
                        ) : (
                          <span className="muted">비어 있음</span>
                        ))}
                    </div>
                    {c.kind === 'free' && bookable && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setWriting(pi);
                          setText('');
                        }}
                      >
                        예약하기
                      </button>
                    )}
                    {canManage && date >= todayKey && c.kind === 'fixed' && (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setOff(pi, true)}>
                        이 날 비우기
                      </button>
                    )}
                    {canManage && date >= todayKey && c.kind === 'free' && fixedTextAt(pi) && (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOff(pi, false)}>
                        되돌리기
                      </button>
                    )}
                    {mine && date >= todayKey && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCancel(c.booking)}>
                        취소
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>

        <div className="rd-manager">
          {isManager || isOwner ? (
            <>
              <span className="muted">{isManager ? '이 기기는 이 실의 담당자입니다.' : '대표교사로 들어와 있습니다.'}</span>
              <div className="rd-manager-btns">
                <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
                  서식 내려받기
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                  시간표 올리기
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onEdit}>
                  특별실 고치기
                </button>
                <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
              </div>
            </>
          ) : pinOpen ? (
            <form className="rd-pin" onSubmit={submitPin}>
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="담당자 PIN 4자리"
                aria-label="담당자 PIN"
              />
              <button className="btn btn-primary btn-sm" disabled={busy || pin.length !== 4}>
                확인
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPinOpen(false)}>
                그만두기
              </button>
            </form>
          ) : (
            <button type="button" className="btn-text" onClick={() => setPinOpen(true)}>
              담당자이신가요? PIN 넣기
            </button>
          )}
        </div>
      </div>

      {preview && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label="고정 시간표 미리 보기" onClick={(e) => { e.stopPropagation(); setPreview(null); }}>
          <div className="card dialog room-dialog stack" onClick={(e) => e.stopPropagation()}>
            <h2 className="card-title" style={{ margin: 0 }}>
              {room.name} 고정 시간표 미리 보기
            </h2>
            <p className="muted" style={{ fontSize: 13 }}>
              적용 기간 {preview.from} ~ {preview.to} · 고정 칸 {Object.keys(preview.cells).length}개. 저장하면 지금 고정 시간표와 '이 날 비우기' 기록이 이것으로 바뀝니다.
            </p>
            <div className="fx-table">
              <strong />
              {['월', '화', '수', '목', '금'].map((d) => (
                <strong key={d}>{d}</strong>
              ))}
              {periods.map((p, pi) => (
                <FxRow key={pi} label={p.label} cells={[1, 2, 3, 4, 5].map((d) => preview.cells[`${d}-${pi}`] ?? '')} />
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)} disabled={busy}>
                그만두기
              </button>
              <button type="button" className="btn btn-primary" onClick={saveFixed} disabled={busy}>
                저장하기
              </button>
            </div>
          </div>
        </div>
      )}

      {cancel && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="예약 취소하기"
            confirmLabel="예약 취소하기"
            cancelLabel="그대로 두기"
            danger
            busy={busy}
            onConfirm={removeBooking}
            onCancel={() => setCancel(null)}
          >
            {room.name} {d.getMonth() + 1}월 {d.getDate()}일 {periods[cancel.period]?.label} 예약({cancel.author} · {cancel.text})을 취소할까요?
          </ConfirmDialog>
        </div>
      )}
    </div>
  );
}

function FxRow({ label, cells }: { label: string; cells: string[] }) {
  return (
    <>
      <strong>{label}</strong>
      {cells.map((c, i) => (
        <span key={i} className={c ? 'on' : ''} title={c || undefined}>
          {c}
        </span>
      ))}
    </>
  );
}
