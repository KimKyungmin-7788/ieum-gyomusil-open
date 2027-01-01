import { useState, type FormEvent } from 'react';
import { saveRoom } from '../lib/author';
import { looksLikeName, privateIn, ROOM_ONLY } from '../lib/privacy';

// 교실명이 기억되지 않은 기기에서 처음 들어올 때 받는다.
export function NameDialog({ onDone }: { onDone: () => void }) {
  const [room, setRoom] = useState('');
  const error = looksLikeName(room) ? ROOM_ONLY : privateIn(room);
  const ready = !!room.trim() && !error;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    saveRoom(room);
    onDone();
  }

  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label="교실명 입력">
      <form className="card dialog stack" onSubmit={submit}>
        <div>
          <h2 className="card-title">교실명 입력</h2>
          <p className="muted">월중행사와 예약에 이름 대신 표시됩니다. 이 기기에 기억되어 다음부터는 묻지 않습니다.</p>
        </div>
        <div className="field">
          <label htmlFor="my-room">교실명</label>
          <input id="my-room" className="input" value={room} maxLength={20} onChange={(e) => setRoom(e.target.value)} placeholder="예: 중학 2-1, 3층 교무실" autoFocus required />
          {error && (
            <span className="error" role="alert">
              {error}
            </span>
          )}
        </div>
        <button className="btn btn-primary btn-block" disabled={!ready}>
          저장하기
        </button>
      </form>
    </div>
  );
}
