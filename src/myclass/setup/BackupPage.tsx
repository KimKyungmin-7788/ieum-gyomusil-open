import { useState } from 'react';
import { decryptFull, decryptWork, encryptFull, encryptWork, isFull, type Work } from '../backup';
import type { Board } from '../board';
import type { Plan } from '../plan';
import { saveFile } from '../paper';
import { fileIds, picsOf, readFile, replaceRecords, type Log } from '../records';
import { classLabel, type Setup } from '../setup';
import { isLockOn, keepOnlyStudents, replaceAll } from '../store';
import type { Cloud } from '../sync';
import { flushSync } from '../useSync';

interface P { plans: Plan[]; setup: Setup; board: Board; planOnly: boolean; cloud?: Cloud; log: Log | null }
const when = (t: number) => (t ? new Date(t).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '없음');
const latest = (plans: Plan[], setup: Setup, board: Board = {}) => Math.max(setup.updatedAt, ...plans.map((p) => p.updatedAt), ...Object.values(board).map((c) => c.at));

export function BackupPage({ plans, setup, board, planOnly, cloud, log }: P) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [inPw, setInPw] = useState('');
  const [msg, setMsg] = useState<{ at: 'out' | 'in' | 'del'; text: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const exportFile = async () => {
    const min = log?.recs.length ? 6 : 4;
    if (!planOnly && isLockOn() && !log) return setMsg({ at: 'out', text: '학생 기록을 아직 열지 못했어요. 화면을 새로 고친 뒤 다시 해 주세요.' });
    if (pw.length < min) return setMsg({ at: 'out', text: `비밀번호를 ${min}자 이상으로 정해 주세요.` });
    if (pw !== pw2) return setMsg({ at: 'out', text: '두 비밀번호가 서로 달라요.' });
    setBusy(true);
    const work: Work = { plans, setup, ...(!planOnly && { board }), exportedAt: Date.now() }, name = `연간계획_${classLabel(setup).replace(/\s+/g, '') || '작업'}_${new Date().toLocaleDateString('sv')}.plan`;
    let lost: string[] = [];
    try {
      const pics = planOnly ? [] : await picsOf(board), recs = log?.recs ?? [], at = Date.now();
      if (recs.length || pics.length) {
        // 하나를 찾지 못한다고 백업 전체가 막히지 않게 한다
        const have = new Set(await fileIds());
        lost = recs.flatMap((r) => r.files.filter((f) => !have.has(f.id)).map((f) => f.name));
        saveFile(await encryptFull({ ...work, ...(recs.length && { records: { recs, prefs: { ...log!.prefs, backupAt: at } } }) }, [...pics, ...recs.flatMap((r) => r.files.flatMap((f) => (f.thumb ? [f.id, f.thumb] : [f.id])))].filter((id) => have.has(id)), readFile, pw), 'application/octet-stream', name);
        if (recs.length) await log!.setPrefs((p) => ({ ...p, backupAt: at }));
      } else saveFile(await encryptWork(work, pw), 'application/json', name);
    } catch (e) { setBusy(false); return setMsg({ at: 'out', text: `작업 파일을 만들지 못했어요. ${(e as Error).message}` }); }
    setBusy(false); setPw(''); setPw2('');
    setMsg({ at: 'out', ok: true, text: '작업 파일을 내려받았어요. 비밀번호를 잊으면 열 수 없으니 꼭 기억해 주세요.' + (lost.length ? ` 이 컴퓨터에서 찾지 못한 첨부 ${lost.length}개는 빠졌어요: ${lost.join(', ')}` : '') });
  };

  const importFile = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const full = await isFull(file) ? await decryptFull(file, inPw) : null, w = full ? full.work : await decryptWork(await file.text(), inPw);
      if (w.records && !planOnly && !log) throw new Error('학생 기록이 든 파일이에요. 먼저 우리반에서 기기 잠금을 켜 주세요.');
      // 바꾸기 전에 첨부까지 끝까지 읽히는지 본다
      if (full && !planOnly) for await (const _ of full.files()) void _;
      const recs = !planOnly && log ? (w.records ? `\n\n이 컴퓨터의 학생 기록 ${log.recs.length}개도 파일의 학생 기록 ${w.records.recs.length}개로 바뀌어요.` : log.recs.length ? `\n\n이 파일에는 학생 기록이 없어서, 이 컴퓨터의 학생 기록 ${log.recs.length}개는 그대로 두어요.` : '') : '';
      // 별도 사이트는 학생 정보를 들이지 않고, 학급 설정이 없는 파일이면 있던 설정을 지우지 않는다
      const next = planOnly || !w.setup.updatedAt ? setup : w.setup;
      const mine = latest(plans, setup, board), theirs = latest(w.plans, w.setup, w.board);
      const warn = mine > theirs ? `\n\n주의: 이 컴퓨터의 자료(${when(mine)})가 파일(${when(theirs)})보다 최근이에요.` : '';
      const both = cloud ? '\n\n내 계정에 저장된 것도 함께 바뀌어요.' : '';
      if (confirm(next === setup
        ? `이 컴퓨터의 계획 ${plans.length}개를 지우고, 파일의 계획 ${w.plans.length}개로 바꿀까요?${both}${warn}`
        : `이 컴퓨터의 계획 ${plans.length}개와 학급 설정을 지우고, 파일의 계획 ${w.plans.length}개와 학생 ${w.setup.students.length}명으로 바꿀까요?${recs}${both}${warn}`)) {
        if (full && !planOnly) await replaceRecords(w.records, full.files());
        await replaceAll(w.plans, next, planOnly ? {} : w.board ?? board).catch(() => { throw new Error('가져오기가 끝나지 않았어요. 같은 파일로 다시 가져와 주세요.'); });
        location.reload();
      }
    } catch (e) {
      setMsg({ at: 'in', text: String((e as Error).message ?? e) });
    }
    setBusy(false);
  };
  const clearAccount = async () => {
    if (!confirm('내 계정과 이 컴퓨터에 있는 계획, 학급 설정, 학사일정, 시간표, 수업 블록을 모두 지울까요? 되돌릴 수 없어요.\n\n학생 정보와 학생 기록은 이 컴퓨터에 그대로 남아요. 다른 컴퓨터의 사본은 다음에 내교실을 열 때 지워져요.')) return;
    setBusy(true);
    // 보내던 것이 지운 뒤에 다시 올라가지 않게 먼저 다 보낸다
    try { await flushSync(); await cloud!.clear(); await log?.detach(board); await keepOnlyStudents(); location.reload(); } catch { setMsg({ at: 'del', text: '지우지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.' }); setBusy(false); }
  };
  const note = (at: 'out' | 'in' | 'del') => msg?.at === at && <p className={`mc-hint ${msg.ok ? 'good' : 'bad'}`} role="status">{msg.text}</p>;

  return (
    <main className="mc-main step setup">
      <h1>작업 파일</h1>
      <p className="lead">{cloud ? '계획과 학급 설정은 내 계정으로 이어져요. 학생 정보와 학생 기록까지 다른 컴퓨터로 옮기려면 작업 파일로 내보내고, 그 컴퓨터에서 가져와요.' : '다른 컴퓨터에서 이어 쓰려면 작업 파일로 내보내고, 그 컴퓨터에서 가져와요.'} 파일은 비밀번호로 잠겨 있어요.</p>

      <section className="mc-section">
        <h2>내보내기</h2>
        <p className="mc-hint">계획 {plans.length}개{(!planOnly || setup.updatedAt > 0) && `, 학생 ${setup.students.length}명, 학사일정, 시간표${planOnly ? '' : ', 수업 블록'}`}{log?.recs.length ? `, 학생 기록 ${log.recs.length}개와 첨부` : ''}가 파일 하나에 들어가요. 마지막으로 고친 때: {when(latest(plans, setup, board))}</p>
        <div className="inline-fields">
          <label>비밀번호<input className="mc-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label>비밀번호 한 번 더<input className="mc-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          <button className="mc-btn primary" disabled={busy} onClick={exportFile}>작업 파일 내려받기</button>
        </div>
        {note('out')}
      </section>

      <section className="mc-section">
        <h2>가져오기</h2>
        <p className="mc-hint">{planOnly ? '가져오면 이 컴퓨터에 있던 계획이 파일의 계획으로 모두 바뀌어요. 학생 정보와 시간표는 가져오지 않아요.' : '가져오면 이 컴퓨터에 있던 계획과 학급 설정이 파일의 내용으로 모두 바뀌어요.'}</p>
        <div className="inline-fields">
          <label>작업 파일<input className="mc-input" type="file" accept=".plan,application/json" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setMsg(null); }} /></label>
          <label>비밀번호<input className="mc-input" type="password" autoComplete="off" value={inPw} onChange={(e) => setInPw(e.target.value)} /></label>
          <button className="mc-btn outline" disabled={busy || !file || !inPw} onClick={importFile}>가져오기</button>
        </div>
        {note('in')}
      </section>

      {cloud && (
        <section className="mc-section">
          <h2>계정 자료 지우기</h2>
          <p className="mc-hint">내 계정에 저장된 계획, 학급 설정, 학사일정, 시간표, 수업 블록을 모두 지워요. 학생 정보와 학생 기록은 이 컴퓨터에 남아요.</p>
          <button className="mc-btn outline" disabled={busy} onClick={clearAccount}>계정 자료 지우기</button>
          {note('del')}
        </section>
      )}
    </main>
  );
}
