// 기기 잠금: 여는 화면과 켜고 끄는 상자
import { useState, type FormEvent } from 'react';
import { setKey } from '../ai';
import { LogoMark } from '../Icons';
import { checkPassword, eraseAll, isLockOn, lockNow, setLock, unlock } from '../store';

const MIN = 6;
const why = (e: unknown) => String((e as Error)?.message ?? e);

export function LockScreen({ done }: { done: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await unlock(pw); done(); } catch (x) { setErr(why(x)); setPw(''); setBusy(false); }
  };
  const forgot = async () => {
    if (!confirm('비밀번호를 잊으면 잠긴 자료는 아무도 열 수 없어요.\n\n이 브라우저의 계획, 학생, 학생 기록과 사진, 학사일정, 시간표, 수업 블록, AI 키를 모두 지우고 처음부터 시작할까요? 되돌릴 수 없어요.\n(내 계정에 저장된 계획, 학급 설정, 수업 블록은 다시 로그인하면 돌아와요. 학생 정보와 학생 기록은 작업 파일이 있어야 되살릴 수 있어요.)')) return;
    try { await eraseAll(); setKey(''); location.reload(); } catch (x) { setErr(why(x)); }
  };
  return (
    <main className="lock-screen">
      <form className="lock-card" onSubmit={submit}>
        <span className="lock-logo"><LogoMark size={40} /></span>
        <h1>잠겨 있어요</h1>
        <label>기기 비밀번호<input className="mc-input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {err && <p className="mc-hint bad" role="alert">{err}</p>}
        <button className="mc-btn big primary" disabled={busy || !pw}>{busy ? '여는 중…' : '열기'}</button>
        <button type="button" className="link small" onClick={forgot}>비밀번호를 잊었어요</button>
      </form>
    </main>
  );
}

export function LockSection({ changed }: { changed: () => void }) {
  const on = isLockOn();
  const [old, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<{ ok?: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const apply = async (next: string | null, text: string) => {
    if (next !== null && next.length < MIN) return setMsg({ text: `비밀번호를 ${MIN}자 이상으로 정해 주세요.` });
    if (next !== null && next !== pw2) return setMsg({ text: '두 비밀번호가 서로 달라요.' });
    setBusy(true);
    try {
      if (on) await checkPassword(old);
      await setLock(next);
      setOld(''); setPw(''); setPw2(''); setMsg({ ok: true, text }); changed();
    } catch (e) { setMsg({ text: why(e) }); }
    setBusy(false);
  };
  return (
    <section className="mc-section">
      <div className="sec-head">
        <h2>기기 잠금 <small>{on ? '켜짐' : '꺼짐'}</small></h2>
        {on && <button className="mc-btn outline" onClick={lockNow}>지금 잠그기</button>}
      </div>
      <p className="mc-hint">{on
        ? '계획, 학생 정보, 학생 기록을 암호화해 저장하고 있어요. 창을 닫거나 새로 고치거나 15분 동안 쓰지 않으면 잠겨요.'
        : '함께 쓰는 컴퓨터라면 꼭 켜 주세요. 켜면 계획과 학생 정보가 암호화되고, 비밀번호를 넣어야 열려요. 학생 기록은 잠금을 켜야 쓸 수 있어요.'} 잠금은 이 컴퓨터에 있는 사본만 잠가요.</p>
      <div className="inline-fields">
        {on && <label>지금 비밀번호<input className="mc-input" type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>}
        <label>{on ? '새 비밀번호' : `비밀번호 (${MIN}자 이상)`}<input className="mc-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <label>한 번 더<input className="mc-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        <button className="mc-btn primary" disabled={busy || !pw || (on && !old)} onClick={() => apply(pw, on ? '비밀번호를 바꿨어요.' : '잠금을 켰어요. 비밀번호를 잊으면 열 수 없으니 작업 파일도 꼭 내려받아 두세요.')}>{on ? '바꾸기' : '잠금 켜기'}</button>
        {on && <button className="mc-btn ghost" disabled={busy || !old} onClick={() => apply(null, '잠금을 껐어요. 이제 암호화하지 않고 저장해요.')}>잠금 끄기</button>}
      </div>
      {msg && <p className={`mc-hint ${msg.ok ? 'good' : 'bad'}`} role="status">{msg.text}</p>}
    </section>
  );
}
