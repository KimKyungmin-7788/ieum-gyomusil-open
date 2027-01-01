import { PrivacyError } from '../components/PrivacyError';
import { hideName, privateIn } from '../lib/privacy';
import { useEffect, useState, type FormEvent } from 'react';
import { collection, doc, onSnapshot, orderBy, query, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconDoor, IconPlus, IconSchedule, IconTrash } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { DEFAULT_PERIODS, deleteRoom } from '../lib/rooms';
import type { Period, Room } from '../lib/types';

// 관리 화면: 하루 교시 설정
export function PeriodsSection({ schoolId, isOwner }: { schoolId: string; isOwner: boolean }) {
  const toast = useToast();
  const ref = doc(db, `schools/${schoolId}/config/periods`);
  const [saved, setSaved] = useState<Period[] | null>(null);
  const [rows, setRows] = useState<Period[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(ref, (s) => {
        const list = (s.data()?.periods as Period[] | undefined) ?? null;
        setIsDefault(!list);
        setSaved(list ?? DEFAULT_PERIODS);
        setRows(list ?? DEFAULT_PERIODS);
      }),
    [schoolId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const clean = rows.map((r) => ({ label: r.label.trim().slice(0, 10), start: r.start, end: r.end }));
  const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  const valid = clean.length >= 1 && clean.every((r) => r.label && HHMM.test(r.start) && HHMM.test(r.end) && r.start < r.end);
  const changed = isDefault || JSON.stringify(clean) !== JSON.stringify(saved);
  const set = (i: number, patch: Partial<Period>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await setDoc(ref, { periods: clean });
      toast('교시를 저장했습니다.');
    } catch {
      toast('저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead
        icon={<IconSchedule size={20} />}
        title="하루 교시"
        sub={isDefault ? '아직 정하지 않아 기본 교시를 씁니다. 학교 시정에 맞게 고친 뒤 저장해 주세요.' : '특별실 예약 표의 교시입니다.'}
      />
      {isOwner ? (
        <form className="stack" onSubmit={save} style={{ gap: 8 }}>
          {rows.map((r, i) => (
            <div key={i} className="period-row">
              <input className="input" aria-label={`${i + 1}번째 교시 이름`} value={r.label} maxLength={10} onChange={(e) => set(i, { label: e.target.value })} />
              <input className="input" inputMode="numeric" placeholder="09:00" maxLength={5} aria-label={`${r.label} 시작 시각`} value={r.start} onChange={(e) => set(i, { start: e.target.value })} />
              <span className="muted">~</span>
              <input className="input" inputMode="numeric" placeholder="09:40" maxLength={5} aria-label={`${r.label} 끝 시각`} value={r.end} onChange={(e) => set(i, { end: e.target.value })} />
              <button type="button" className="icon-btn" aria-label={`${r.label} 빼기`} onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length <= 1}>
                <IconTrash size={16} />
              </button>
            </div>
          ))}
          <div className="spread">
            <button
              type="button"
              className="btn-text"
              disabled={rows.length >= 12}
              onClick={() => setRows([...rows, { label: `${rows.length + 1}교시`, start: '', end: '' }])}
            >
              <IconPlus size={14} /> 교시 더하기
            </button>
            <button className="btn btn-primary" disabled={!changed || !valid || busy}>
              저장하기
            </button>
          </div>
          {!valid && <p className="field error">교시 이름과 시각(예: 09:00)을 모두 채우고, 끝 시각이 시작보다 늦게 해 주세요.</p>}
        </form>
      ) : (
        <ul className="list">
          {saved?.map((r) => (
            <li key={r.label}>
              <span className="title">{r.label}</span>
              <span className="muted">
                {r.start} ~ {r.end}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Draft = { id: string | null; name: string; managerName: string; pin: string };

// 관리 화면: 특별실 목록, 담당자, 담당자 PIN
export function RoomsSection({ schoolId, isOwner }: { schoolId: string; isOwner: boolean }) {
  const toast = useToast();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Room | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(query(collection(db, `schools/${schoolId}/rooms`), orderBy('order')), (s) =>
        setRooms(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Room, 'id'>) }))),
      ),
    [schoolId],
  );
  useEffect(() => {
    if (!isOwner) return;
    return onSnapshot(collection(db, `schools/${schoolId}/roomPins`), (s) =>
      setPins(Object.fromEntries(s.docs.map((d) => [d.id, String(d.data().pin ?? '')]))),
    );
  }, [schoolId, isOwner]);

  const draftOk = draft && draft.name.trim() && !privateIn(draft.name, draft.managerName) && /^[0-9]{4}$/.test(draft.pin);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || !draftOk || !rooms) return;
    setBusy(true);
    try {
      const id = draft.id ?? doc(collection(db, `schools/${schoolId}/rooms`)).id;
      const order = draft.id ? (rooms.find((r) => r.id === id)?.order ?? 0) : Math.max(-1, ...rooms.map((r) => r.order)) + 1;
      const b = writeBatch(db);
      b.set(doc(db, `schools/${schoolId}/rooms/${id}`), { name: draft.name.trim(), managerName: hideName(draft.managerName), order });
      b.set(doc(db, `schools/${schoolId}/roomPins/${id}`), { pin: draft.pin });
      await b.commit();
      toast(draft.id ? '특별실을 고쳤습니다.' : '특별실을 더했습니다.');
      setDraft(null);
    } catch {
      toast('저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function move(i: number, delta: number) {
    if (!rooms) return;
    const a = rooms[i];
    const c = rooms[i + delta];
    if (!a || !c) return;
    const b = writeBatch(db);
    b.update(doc(db, `schools/${schoolId}/rooms/${a.id}`), { order: c.order });
    b.update(doc(db, `schools/${schoolId}/rooms/${c.id}`), { order: a.order });
    await b.commit().catch(() => toast('순서를 바꾸지 못했습니다.'));
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await deleteRoom(schoolId, removing.id);
      toast(`${removing.name}을(를) 뺐습니다.`);
      setRemoving(null);
    } catch {
      toast('지우지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead
        icon={<IconDoor size={20} />}
        title="특별실"
        sub={isOwner ? '특별실은 누구나 특별실 화면에서 만들고, 만든 분이 담당자가 됩니다. 여기서는 순서를 바꾸고, 고치거나 지우고, PIN을 잊은 담당자에게 PIN을 알려 줍니다.' : '특별실과 담당자 목록입니다. 특별실은 특별실 화면에서 만듭니다.'}
      />
      {rooms?.length === 0 && <p className="empty">아직 등록된 특별실이 없습니다. 특별실 화면에서 만들 수 있습니다.</p>}
      {rooms && rooms.length > 0 && (
        <ul className="list">
          {rooms.map((r, i) => (
            <li key={r.id}>
              <div>
                <div className="title">{r.name}</div>
                <div className="muted">
                  담당 {r.managerName || '미정'}
                  {isOwner && ` · PIN ${pins[r.id] ?? '없음'}`}
                </div>
              </div>
              {isOwner && (
                <div className="row" style={{ gap: 4 }}>
                  <button className="icon-btn" aria-label={`${r.name} 위로`} disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button className="icon-btn" aria-label={`${r.name} 아래로`} disabled={i === rooms.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button className="btn btn-secondary" onClick={() => setDraft({ id: r.id, name: r.name, managerName: r.managerName, pin: pins[r.id] ?? '' })}>
                    고치기
                  </button>
                  <button className="icon-btn" aria-label={`${r.name} 빼기`} onClick={() => setRemoving(r)}>
                    <IconTrash size={16} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label="특별실" onClick={() => setDraft(null)}>
          <form className="card dialog stack" onSubmit={save} onClick={(e) => e.stopPropagation()}>
            <h2 className="card-title">{draft.id ? '특별실 고치기' : '특별실 더하기'}</h2>
            <div className="field">
              <label htmlFor="room-name">특별실 이름</label>
              <input id="room-name" className="input" maxLength={30} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="예: 음악실" autoFocus />
              <PrivacyError text={draft.name} />
            </div>
            <div className="field">
              <label htmlFor="room-manager">담당자</label>
              <input id="room-manager" className="input" maxLength={20} value={draft.managerName} onChange={(e) => setDraft({ ...draft, managerName: e.target.value })} placeholder="예: 김민" />
              <PrivacyError text={draft.managerName} />
              <span className="hint">이름 끝 글자는 가려서 저장합니다.</span>
            </div>
            <div className="field">
              <label htmlFor="room-pin">담당자 PIN (숫자 4자리)</label>
              <input
                id="room-pin"
                className="input"
                inputMode="numeric"
                maxLength={4}
                value={draft.pin}
                onChange={(e) => setDraft({ ...draft, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                placeholder="예: 4821"
              />
              <span className="hint">담당자에게만 알려 주세요. 다른 곳에 쓰는 비밀번호와 다르게 정해 주세요. 바꾸면 예전 PIN을 넣은 기기는 다시 넣어야 합니다.</span>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
                취소
              </button>
              <button className="btn btn-primary" disabled={!draftOk || busy}>
                저장하기
              </button>
            </div>
          </form>
        </div>
      )}
      {removing && (
        <ConfirmDialog title="이 특별실을 뺄까요?" confirmLabel="빼기" danger busy={busy} onConfirm={remove} onCancel={() => setRemoving(null)}>
          {removing.name}과(와) 고정 시간표가 지워집니다. 이미 있는 예약 기록은 남지만 화면에는 보이지 않습니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
