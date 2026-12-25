import { useState, type FormEvent } from 'react';
import { saveAuthor } from '../lib/author';

// 실명이 기억되지 않은 기기에서 처음 들어올 때 받는다.
export function NameDialog({ suggestion, onDone }: { suggestion: string; onDone: () => void }) {
  const [name, setName] = useState(suggestion);
  const trimmed = name.trim();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed) return;
    saveAuthor(trimmed);
    onDone();
  }

  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label="실명 입력">
      <form className="card dialog stack" onSubmit={submit}>
        <div>
          <h2 className="card-title">실명을 입력해 주세요</h2>
          <p className="muted">월중행사를 올릴 때 작성자로 표시됩니다. 이 기기에 기억되어 다음부터는 묻지 않습니다.</p>
        </div>
        <div className="field">
          <label htmlFor="real-name">실명</label>
          <input
            id="real-name"
            className="input"
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 김민"
            autoFocus
            required
          />
        </div>
        <button className="btn btn-primary btn-block" disabled={!trimmed}>
          저장하기
        </button>
      </form>
    </div>
  );
}
