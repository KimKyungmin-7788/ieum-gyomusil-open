import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconClose } from '../components/Icons';
import { PrivacyError } from '../components/PrivacyError';
import { useToast } from '../components/Toast';
import { savedAuthor } from '../lib/author';
import { hideName, privateIn } from '../lib/privacy';
import { createRoom, deleteRoom, updateRoom } from '../lib/rooms';
import type { Room } from '../lib/types';

type Props = {
  schoolId: string;
  room?: Room; // 있으면 고치기
  nextOrder: number;
  defaultName: string;
  onClose: () => void;
  onDeleted?: () => void;
};

// 특별실 만들기·고치기 창. 만든 사람이 담당자가 되고 PIN을 직접 정한다.
export function RoomForm({ schoolId, room, nextOrder, defaultName, onClose, onDeleted }: Props) {
  const toast = useToast();
  const [name, setName] = useState(room?.name ?? '');
  const [manager, setManager] = useState(hideName(room ? room.managerName : savedAuthor() || defaultName));
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const pinOk = room ? pin === '' || /^[0-9]{4}$/.test(pin) : /^[0-9]{4}$/.test(pin);
  const ready = name.trim() && manager.trim() && pinOk && !privateIn(name, manager);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (room) await updateRoom(schoolId, room, name.trim(), manager.trim(), pin);
      else await createRoom(schoolId, name.trim(), manager.trim(), pin, nextOrder);
      toast(room ? '특별실을 고쳤습니다.' : '특별실을 만들었습니다. 이 기기가 담당자가 되었습니다.');
      onClose();
    } catch {
      toast(room ? '고치지 못했습니다. PIN이 바뀌었다면 담당자 PIN을 다시 넣어 주세요.' : '만들지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  }

  async function remove() {
    if (!room) return;
    setBusy(true);
    try {
      await deleteRoom(schoolId, room.id);
      toast('특별실을 지웠습니다.');
      onDeleted?.();
    } catch {
      toast('지우지 못했습니다.');
      setBusy(false);
      setRemoving(false);
    }
  }

  const title = room ? '특별실 고치기' : '특별실 만들기';
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <form className="card dialog stack" onSubmit={save} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <h2 className="card-title" style={{ margin: 0 }}>
            {title}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose size={20} />
          </button>
        </div>
        <div className="field">
          <label htmlFor="rf-name">특별실 이름</label>
          <input id="rf-name" className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 음악실" autoFocus />
          <PrivacyError text={name} />
        </div>
        <div className="field">
          <label htmlFor="rf-manager">담당자</label>
          <input id="rf-manager" className="input" maxLength={20} value={manager} onChange={(e) => setManager(e.target.value)} placeholder="예: 김민" />
          <PrivacyError text={manager} />
          <span className="hint">이름 끝 글자는 가려서 저장합니다.</span>
        </div>
        <div className="field">
          <label htmlFor="rf-pin">{room ? '새 담당자 PIN (바꿀 때만, 숫자 4자리)' : '담당자 PIN (숫자 4자리)'}</label>
          <input
            id="rf-pin"
            className="input"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder={room ? '비워 두면 그대로' : '예: 4821'}
          />
          <span className="hint">
            {room
              ? '바꾸면 예전 PIN을 넣은 다른 기기는 새 PIN을 다시 넣어야 합니다.'
              : '이 기기는 바로 담당자가 됩니다. 다른 기기에서는 이 PIN을 넣으면 담당자 일을 할 수 있습니다. 잊으면 대표교사에게 물어보세요.'}
          </span>
        </div>
        <div className="row" style={{ justifyContent: room ? 'space-between' : 'flex-end' }}>
          {room && (
            <button type="button" className="btn btn-danger" onClick={() => setRemoving(true)} disabled={busy}>
              특별실 지우기
            </button>
          )}
          <button className="btn btn-primary" disabled={!ready || busy}>
            {room ? '저장하기' : '만들기'}
          </button>
        </div>
      </form>
      {removing && room && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog title="이 특별실을 지울까요?" confirmLabel="지우기" cancelLabel="그대로 두기" danger busy={busy} onConfirm={remove} onCancel={() => setRemoving(false)}>
            '{room.name}' 특별실과 고정 시간표가 지워집니다. 이미 있는 예약 기록은 화면에서 보이지 않게 됩니다.
          </ConfirmDialog>
        </div>
      )}
    </div>
  );
}
