import { useState, type FormEvent } from 'react';
import { OPEN_CODE_LENGTH, formatOpenCode, normalizeOpenCode } from '../lib/openCodeText';

type Props = { initial?: string; error?: string; busy?: boolean; onSubmit: (code: string) => void };

// 개설 코드 입력. 소개 페이지의 창과 대표교사 페이지가 함께 쓴다.
export function OpenCodeForm({ initial = '', error, busy, onSubmit }: Props) {
  const [code, setCode] = useState(initial);
  const [short, setShort] = useState(false);
  const message = short ? '개설 코드 8자리를 모두 입력해 주세요.' : error;

  function submit(e: FormEvent) {
    e.preventDefault();
    setShort(code.length < OPEN_CODE_LENGTH);
    if (code.length === OPEN_CODE_LENGTH) onSubmit(code);
  }

  return (
    <form className="open-code" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="open-code">개설 코드</label>
        <input
          id="open-code"
          className="input"
          value={formatOpenCode(code)}
          placeholder="ABCD-2345"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={message ? 'true' : undefined}
          aria-describedby={message ? 'open-code-err' : undefined}
          onChange={(e) => {
            setCode(normalizeOpenCode(e.target.value));
            setShort(false);
          }}
        />
        {message && (
          <span id="open-code-err" className="error" role="alert">
            {message}
          </span>
        )}
      </div>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? '확인하는 중' : '확인하기'}
      </button>
    </form>
  );
}
