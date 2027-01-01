import { useState, type FormEvent } from 'react';
import type { MultiFactorResolver } from 'firebase/auth';
import { factorError, finishSignIn } from '../lib/secondFactor';

/** 인증 앱의 6자리 숫자 칸 */
export function FactorInput({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string }) {
  return (
    <div className="field">
      <label htmlFor="factor-code">인증 앱 숫자</label>
      <input
        id="factor-code"
        className="input"
        value={value}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="6자리 숫자"
        autoFocus
        aria-invalid={error ? 'true' : undefined}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** 구글 로그인 다음에 묻는 2차 인증 */
export function SecondFactorCode({ resolver, onCancel }: { resolver: MultiFactorResolver; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await finishSignIn(resolver, code);
    } catch (err) {
      setError(factorError(err));
      setCode('');
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <FactorInput value={code} onChange={setCode} error={error} />
      <button className="btn btn-primary btn-block" disabled={busy || code.length !== 6}>
        {busy ? '확인하는 중' : '확인하기'}
      </button>
      <button type="button" className="btn-text" onClick={onCancel}>
        다른 계정으로 로그인하기
      </button>
    </form>
  );
}
