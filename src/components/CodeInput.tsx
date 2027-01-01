import { Fragment, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { CODE_LENGTH, normalizeCodeText } from '../lib/code';

type Props = { value: string; onChange: (v: string) => void; invalid?: boolean; describedBy?: string; label?: string };

// 한 칸씩 나뉜 6자리 숫자 코드 입력칸(000-000). 붙여넣기를 하면 칸이 한 번에 채워진다.
export function CodeInput({ value, onChange, invalid, describedBy, label = '학교 코드' }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const chars = Array.from({ length: CODE_LENGTH }, (_, i) => value[i] ?? '');

  function setAt(i: number, ch: string) {
    const next = chars.slice();
    next[i] = ch;
    onChange(next.join('').slice(0, CODE_LENGTH));
  }

  function handleInput(i: number, raw: string) {
    const cleaned = normalizeCodeText(raw);
    if (!cleaned) return;
    if (cleaned.length > 1) {
      fill(i, cleaned);
      return;
    }
    setAt(i, cleaned);
    refs.current[Math.min(i + 1, CODE_LENGTH - 1)]?.focus();
  }

  function fill(start: number, text: string) {
    const next = chars.slice();
    let i = start;
    for (const ch of text) {
      if (i >= CODE_LENGTH) break;
      next[i++] = ch;
    }
    onChange(next.join(''));
    refs.current[Math.min(i, CODE_LENGTH - 1)]?.focus();
  }

  function handleKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !chars[i] && i > 0) {
      e.preventDefault();
      setAt(i - 1, '');
      refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus();
  }

  function handlePaste(i: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    fill(i, normalizeCodeText(e.clipboardData.getData('text')));
  }

  return (
    <div className="code-boxes" data-invalid={invalid ? 'true' : undefined} role="group" aria-label={`${label} 6자리`}>
      {chars.map((ch, i) => (
        <Fragment key={i}>
        {i === 3 && <span className="code-dash" aria-hidden="true">-</span>}
        <input
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={ch}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          spellCheck={false}
          maxLength={CODE_LENGTH}
          aria-label={`${i + 1}번째 숫자`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => (e.target.value === '' ? setAt(i, '') : handleInput(i, e.target.value.replace(ch, '') || e.target.value))}
          onBeforeInput={(e) => {
            // 이미 있는 숫자와 같은 숫자를 치면 값이 그대로라 onChange가 오지 않는다. 다음 칸으로만 넘긴다.
            if (!ch || (e as unknown as { data: string }).data !== ch) return;
            e.preventDefault();
            refs.current[Math.min(i + 1, CODE_LENGTH - 1)]?.focus();
          }}
          onKeyDown={(e) => handleKey(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
        />
        </Fragment>
      ))}
    </div>
  );
}
