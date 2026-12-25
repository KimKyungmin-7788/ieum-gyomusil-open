// 학생 기록 한 건을 쓰는 칸: 수행 정도 누르기, 글, 자주 쓰는 문장, 사진과 파일. 쓰는 대로 이 기기에 저장된다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { saveFile } from './paper';
import { isEmptyRec, isPhoto, nameNow, readFile, takeFile, type FileRef, type Log, type NewFile, type Rec } from './records';
import type { Student } from './setup';
import { isLockOn } from './store';

const WAIT = 600;
interface P {
  rec: Rec; log: Log; students: Student[]; title: ReactNode; label: string;
  /** 처음 저장하기 직전에 부른다. 수업 블록의 번호를 정해 돌려준다. */
  block?: () => string;
  /** 함께 나온 학생을 고르는 기록 */
  many?: boolean; children?: ReactNode;
}

export function RecordCard({ rec, log, students, title, label, block, many, children }: P) {
  const [draft, setDraft] = useState(rec);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [st, setSt] = useState<'' | 'wait' | 'done'>(rec.edited ? 'done' : '');
  // pend: 아직 저장하지 않은 것. 저장이 실패하면 되돌려 두어 다음에 다시 쓴다.
  // flying: 저장하고 있는 것. 먼저 끝난 다른 저장이 화면의 글을 되돌리지 않게 한다.
  const flying = useRef<Partial<Rec>[]>([]);
  const cur = useRef(draft), timer = useRef(0), pend = useRef<Partial<Rec>>({}), adding = useRef(false);
  const latest = useRef(log); latest.current = log;
  const has = () => latest.current.recs.some((r) => r.id === cur.current.id);
  const put = async (add?: { ref: FileRef; data: NewFile[] }) => {
    clearTimeout(timer.current);
    const patch = pend.current;
    if (!cur.current.people.length) { if (!isEmptyRec(cur.current)) setMsg('함께 나온 학생을 골라야 저장돼요.'); return; }
    if (!add && !has() && isEmptyRec(cur.current)) { pend.current = {}; setSt(''); return; }
    pend.current = {}; flying.current.push(patch);
    const link = block && { blockId: block() };
    try { await latest.current.save(cur.current, (r) => ({ ...r, ...patch, ...link, ...(add && { files: [...r.files, add.ref] }) }), add?.data); }
    catch (e) { pend.current = { ...patch, ...pend.current }; throw e; }
    finally { flying.current = flying.current.filter((x) => x !== patch); }
    if (!Object.keys(pend.current).length) setSt('done');
  };
  const fail = (e: unknown) => setMsg(`저장하지 못했어요. ${(e as Error)?.message ?? e}`);
  const flush = () => { if (Object.keys(pend.current).length) put().catch(fail); };
  const change = (patch: Partial<Rec>, now = false) => {
    cur.current = { ...cur.current, ...patch }; pend.current = { ...pend.current, ...patch }; setDraft(cur.current); setMsg(''); setSt('wait');
    clearTimeout(timer.current);
    if (now) flush(); else timer.current = window.setTimeout(flush, WAIT);
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); flush();
      // 다 지운 기록은 쓰는 동안에는 두었다가 칸을 닫을 때 없앤다
      if (isEmptyRec(cur.current) && has() && !adding.current) latest.current.remove([cur.current.id]).catch(() => {});
    };
  }, []);
  // 저장된 기록을 바탕으로, 아직 저장하지 않은 것만 이 칸의 것을 쓴다
  useEffect(() => { cur.current = Object.assign({}, rec, ...flying.current, pend.current); setDraft(cur.current); }, [rec.edited, rec.date, rec.title]);

  const attach = async (list: FileList | File[]) => {
    const files = [...list];
    if (!files.length || adding.current) return;
    if (many && !cur.current.people.length) return setMsg('함께 나온 학생을 먼저 골라 주세요.');
    setBusy(true); adding.current = true;
    const bad: string[] = [];
    for (const f of files) try { await put(await takeFile(f)); } catch (e) { bad.push((e as Error)?.message ?? '넣지 못했어요.'); }
    adding.current = false; setMsg(bad.join('\n')); setBusy(false);
  };
  const drop = (f: FileRef) => { if (confirm(`${f.name}을(를) 지울까요? 되돌릴 수 없어요.`)) latest.current.save(cur.current, (r) => ({ ...r, files: r.files.filter((x) => x.id !== f.id) })).catch(fail); };
  const phrases = log.prefs.phrases, text = draft.text.trim();
  return (
    <section className="slog" aria-label={label}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); attach(e.dataTransfer.files); } }}>
      <div className="sec-head"><h3>{title}</h3>{children}</div>
      {many && (
        <div className="slog-marks" role="group" aria-label="함께 나온 학생">
          {students.map((s) => {
            const on = draft.people.some((p) => p.id === s.id);
            return <button key={s.id} aria-pressed={on} className={on ? 'on' : ''} onClick={() => { if (on && draft.people.length === 1 && !isEmptyRec(draft)) return setMsg('학생은 한 명 이상 있어야 해요.'); change({ people: on ? draft.people.filter((p) => p.id !== s.id) : [...draft.people, { id: s.id, name: s.name }] }, true); }}>{s.name || '이름 없음'}</button>;
          })}
        </div>
      )}
      {!many && (
        <div className="slog-marks" role="group" aria-label="수행 정도">
          {log.prefs.marks.map((m) => <button key={m.id} aria-pressed={draft.mark === m.id} className={draft.mark === m.id ? 'on' : ''} onClick={() => change({ mark: draft.mark === m.id ? undefined : m.id }, true)}>{m.name}</button>)}
        </div>
      )}
      <textarea className="mc-input ls-area" rows={2} aria-label={`${label} 글`} placeholder="본 것, 한 말, 도와준 방법" value={draft.text} onChange={(e) => change({ text: e.target.value })} onBlur={flush} />
      <Files files={draft.files} people={draft.people.map((p) => nameNow(p, students))} remove={drop} />
      <div className="ls-btns">
        <label className={`mc-btn tiny slog-file${busy ? ' off' : ''}`}>{busy ? '넣는 중…' : '사진·파일 넣기'}<input type="file" multiple disabled={busy} aria-label={`${label} 사진·파일 넣기`} onChange={(e) => { const l = [...e.target.files!]; e.target.value = ''; attach(l); }} /></label>
        <details className="slog-phrases">
          <summary className="mc-btn tiny">자주 쓰는 문장</summary>
          <div>
            {phrases.map((x) => (
              <span key={x}><button onClick={() => change({ text: [draft.text.trimEnd(), x].filter(Boolean).join('\n') }, true)}>{x}</button><button aria-label={`${x} 빼기`} onClick={() => log.setPrefs((p) => ({ ...p, phrases: p.phrases.filter((y) => y !== x) })).catch(fail)}>빼기</button></span>
            ))}
            {!phrases.length && <p className="mc-hint">글을 쓰고 아래 단추를 누르면 다음부터 눌러 넣을 수 있어요.</p>}
            <button className="mc-btn tiny" disabled={!text || phrases.includes(text)} onClick={() => log.setPrefs((p) => ({ ...p, phrases: [...p.phrases, text] })).catch(fail)}>지금 글을 문장으로 저장</button>
          </div>
        </details>
        {st && <span className="slog-saved" role="status">{st === 'wait' ? '저장 중' : '이 컴퓨터에 저장됨'}</span>}
      </div>
      {msg && <p className="mc-hint bad slog-msg" role="alert">{msg}</p>}
    </section>
  );
}

/** 첨부 하나를 읽어 화면 주소로 만든다. 화면에서 사라지면 풀어 준다. 찾지 못하면 null */
export function useFile(id: string | undefined, type?: string) {
  const [url, setUrl] = useState<string | null>('');
  useEffect(() => {
    if (!id) return;
    let u = '', off = false;
    readFile(id, type).then((b) => { if (!off) { u = URL.createObjectURL(b); setUrl(u); } }, () => { if (!off) setUrl(null); });
    return () => { off = true; if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return url;
}
export function Thumb({ f, onClick, children }: { f: FileRef; onClick: () => void; children?: ReactNode }) {
  const url = useFile(f.thumb, 'image/jpeg');
  return (
    <button className={`slog-thumb${isPhoto(f) ? '' : ' doc'}`} aria-label={`${f.name} 열기`} onClick={onClick}>
      {isPhoto(f) ? url ? <img src={url} alt="" /> : url === null && <span>사진을 찾지 못함</span> : <b>{f.name.split('.').pop()!.slice(0, 5).toUpperCase()}</b>}
      {children ?? (!isPhoto(f) && <span>{f.name}</span>)}
    </button>
  );
}
/** people: 함께 나온 학생들의 이름 */
export function Files({ files, people, remove }: { files: FileRef[]; people: string[]; remove?: (f: FileRef) => void }) {
  const [open, setOpen] = useState<FileRef | null>(null);
  if (!files.length) return null;
  return (
    <div className="slog-files">
      {files.map((f) => <Thumb key={f.id} f={f} onClick={() => setOpen(f)} />)}
      {open && <Viewer f={open} people={people} close={() => setOpen(null)} remove={remove && (() => { remove(open); setOpen(null); })} />}
    </div>
  );
}
export function Viewer({ f, people, close, remove }: { f: FileRef; people: string[]; close: () => void; remove?: () => void }) {
  const url = useFile(isPhoto(f) ? f.id : undefined, 'image/jpeg');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.querySelector('button')?.focus();
    const key = (e: KeyboardEvent) => { 
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      const all = [...box.current!.querySelectorAll('button')], end = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === end) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0]).focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); back?.focus?.(); };
  }, []);
  // 올린 파일을 이 사이트 안에서 바로 열지 않고 내려받게만 한다
  const down = async () => {
    if (people.length > 1 && !confirm(`${people.join(', ')} 학생이 함께 나온 자료예요. 내려받을까요?`)) return;
    try { saveFile(await readFile(f.id), 'application/octet-stream', f.name); } catch (e) { alert((e as Error).message); }
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="modal slog-view" role="dialog" aria-modal="true" aria-label={f.name} ref={box}>
        <div className="modal-head"><h2>{f.name}</h2><button className="mc-btn tiny" onClick={close}>닫기</button></div>
        <div className="modal-body">{isPhoto(f) ? url ? <img src={url} alt={f.name} /> : url === null && <p>이 컴퓨터에서 사진을 찾지 못했어요.</p> : <p>{(f.size / 1024 / 1024).toFixed(1)}MB 파일이에요. 내려받아서 열어 주세요. 원본 그대로 담겨 있어서 동영상에는 찍은 곳 같은 정보가 들어 있을 수 있어요.</p>}
          {people.length > 1 && <p className="mc-hint">함께 나온 학생: {people.join(', ')}</p>}</div>
        <div className="modal-foot">{remove && <button className="mc-btn tiny danger" onClick={remove}>지우기</button>}<button className="mc-btn outline" onClick={down}>내려받기</button></div>
      </div>
    </div>
  );
}

/** 기록을 쓸 수 없을 때의 안내 */
export function NeedLock({ go }: { go: (menu: string) => void }) {
  if (isLockOn()) return <section className="mc-section mc-empty"><p>학생 기록을 여는 중이에요. 이 글이 계속 보이면 화면을 새로 고쳐 주세요.</p></section>;
  return (
    <section className="mc-section mc-empty">
      <p>학생 기록과 사진은 이 컴퓨터에만 암호화해서 저장해요. 먼저 기기 잠금을 켜 주세요.</p>
      <button className="mc-btn primary" onClick={() => go('class')}>우리반에서 잠금 켜기</button>
    </section>
  );
}
/** 브라우저가 자료 보관을 약속하지 않았을 때 알린다 */
export function KeepNote() {
  const [bad, setBad] = useState(false);
  useEffect(() => { navigator.storage?.persisted?.().then((x) => setBad(!x)); }, []);
  return bad ? <p className="mc-hint">저장 공간이 모자라면 브라우저가 기록을 지울 수 있어요. 작업 파일을 자주 내려받아 주세요.</p> : null;
}
