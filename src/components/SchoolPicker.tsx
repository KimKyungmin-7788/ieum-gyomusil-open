import { useEffect, useId, useRef, useState } from 'react';
import { collection, endAt, getDocs, limit, orderBy, query, startAt } from 'firebase/firestore';
import { db } from '../firebase';
import type { DirectoryEntry } from '../lib/types';

type Props = {
  value: DirectoryEntry | null;
  onChange: (v: DirectoryEntry | null) => void;
  error?: string;
  label?: string;
};

// 승인된 학교 목록에서 이름으로 고른다. 같은 이름은 교육청으로 구분한다.
export function SchoolPicker({ value, onChange, error, label = '학교 이름' }: Props) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? '');
  // 검색어는 한글 조합이 끝난 뒤에만 바꾼다. 사파리는 조합 중에 화면이 바뀌면 입력이 끊긴다.
  const [search, setSearch] = useState(value?.name ?? '');
  const composing = useRef(false);
  const [items, setItems] = useState<DirectoryEntry[]>([]);
  const [open, setOpen] = useState(false);

  // 목록에서 학교를 고르면 그 이름으로 칸을 채운다. 선택을 풀 때는 쓰던 글자를 그대로 둔다.
  useEffect(() => {
    if (value) {
      setText(value.name);
      setSearch(value.name);
    }
  }, [value]);

  // 이름으로 학교를 찾는다. 이름을 끝까지 바르게 썼고 그 이름의 학교가 하나뿐이면 목록을 누르지 않아도 바로 고른다.
  async function lookup(q: string) {
    const snap = await getDocs(
      query(collection(db, 'directory'), orderBy('name'), startAt(q), endAt(q + '\uf8ff'), limit(10)),
    );
    const found = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DirectoryEntry, 'id'>) }));
    const exact = found.filter((s) => s.name === q);
    if (exact.length === 1) {
      onChange(exact[0]);
      setOpen(false);
      return;
    }
    setItems(found);
    setOpen(true);
  }

  useEffect(() => {
    const q = search.trim();
    if (q.length < 1 || value?.name === q) {
      setItems([]);
      return;
    }
    const t = window.setTimeout(() => void lookup(q), 200);
    return () => window.clearTimeout(t);
  }, [search, value]);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="suggest">
        <input
          id={id}
          className="input"
          value={text}
          placeholder="예: 이음학교"
          autoComplete="off"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            if (!composing.current) setSearch(e.target.value);
            if (value) onChange(null);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            setSearch(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            // 학교를 아직 안 골랐을 때 엔터를 치면 입장하지 않고, 쓴 이름으로 바로 학교를 찾는다.
            if (e.key !== 'Enter' || value) return;
            const q = e.currentTarget.value.trim();
            if (!e.nativeEvent.isComposing) e.preventDefault();
            if (q) void lookup(q);
          }}
          onFocus={() => items.length > 0 && setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        />
        {open && search.trim() && !value && (
          <ul className="suggest-list" role="listbox">
            {items.length === 0 && <li className="muted" style={{ padding: 10 }}>등록된 학교가 없습니다.</li>}
            {items.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(s);
                    setOpen(false);
                  }}
                >
                  {s.name}
                  <small>{s.officeName}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {value?.officeName && <span className="hint">{value.officeName}</span>}
      {error && (
        <span id={`${id}-err`} className="error">
          {error}
        </span>
      )}
    </div>
  );
}
