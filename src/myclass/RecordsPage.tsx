// 학생 기록: 학생마다 누가기록과 포트폴리오를 모아 보고 내보낸다
import { useEffect, useMemo, useState } from 'react';
import type { Board } from './board';
import { termFor } from './home';
import { paperHwpx } from './hwpx';
import { paperHtml, saveFile } from './paper';
import { Files, KeepNote, NeedLock, RecordCard, Thumb, Viewer } from './RecordCard';
import { isPhoto, KINDS, markName, nameNow, pick, readFile, recordsPaper, recordsText, spotsOf, type FileRef, type Log, type Rec } from './records';
import { classLabel, iso, newId, toDate, type Setup } from './setup';

const HWPX = 'application/hwp+zip';
const dayName = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${'일월화수목금토'[toDate(d).getDay()]})`;

export function RecordsPage({ setup, board, log, go }: { setup: Setup; board: Board; log: Log | null; go: (menu: string) => void }) {
  const today = iso(new Date()), term = termFor(setup.calendar, today), t = setup.calendar.terms[Math.max(0, term)];
  const [who, setWho] = useState('');
  const [subject, setSubject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tab, setTab] = useState<'list' | 'port'>('list');
  const [edit, setEdit] = useState('');
  const [fresh, setFresh] = useState<Rec | null>(null);
  const [open, setOpen] = useState<{ f: FileRef; people: string[] } | null>(null);
  const [msg, setMsg] = useState('');
  const [photos, setPhotos] = useState<{ url: string; text: string }[]>([]);
  const spots = useMemo(() => spotsOf(board), [board]);
  useEffect(() => { if (!photos.length) return; const done = () => { photos.forEach((p) => URL.revokeObjectURL(p.url)); setPhotos([]); }; window.addEventListener('afterprint', done, { once: true }); requestAnimationFrame(() => requestAnimationFrame(() => window.print())); return () => window.removeEventListener('afterprint', done); }, [photos]);

  if (!log) return <main className="mc-main step setup"><h1>학생 기록</h1><NeedLock go={go} /></main>;
  // 우리반에서 지운 학생도 기록이 남아 있으면 보인다
  const people = [...setup.students.map((s) => ({ id: s.id, name: s.name || '이름 없음', gone: false }))];
  for (const p of log.recs.flatMap((r) => r.people)) if (!people.some((x) => x.id === p.id)) people.push({ id: p.id, name: p.name || '이름 없음', gone: true });
  const me = people.find((p) => p.id === who) ?? people[0];
  if (!me) return <main className="mc-main step setup"><h1>학생 기록</h1><section className="mc-section mc-empty"><p>우리반에 학생을 넣으면 기록을 쓸 수 있어요.</p><button className="mc-btn primary" onClick={() => go('class')}>학생 넣기</button></section></main>;

  const all = pick(log.recs, spots, { student: me.id, subject: '', from: '', to: '' }), subjects = [...new Set(all.map((x) => x.rec.subject).filter(Boolean) as string[])];
  const list = pick(log.recs, spots, { student: me.id, subject, from, to });
  const files = list.flatMap(({ rec, date }) => rec.files.map((f) => ({ f, rec, date }))).reverse();
  const names = (r: Rec) => r.people.map((p) => nameNow(p, setup.students));
  const counts = log.prefs.marks.map((m) => [m.name, list.filter((x) => x.rec.mark === m.id).length] as const).filter(([, n]) => n);
  const span = (a: string, b: string) => { setFrom(a); setTo(b); };
  const alone = () => { const n = list.filter((x) => x.rec.people.length > 1).length; return !n || confirm(`다른 학생이 함께 있는 기록이 ${n}개 있어요. 그대로 내보낼까요?`); };
  const copy = () => alone() && navigator.clipboard.writeText(recordsText(me.name, list, log.prefs.marks)).then(() => setMsg('기록을 복사했어요.'), () => setMsg('복사하지 못했어요.'));
  const paper = () => recordsPaper(me.name, classLabel(setup), list, log.prefs.marks);
  const printPhotos = async () => {
    const pics = files.filter((x) => isPhoto(x.f)), shared = pics.filter((x) => x.rec.people.length > 1).length;
    if (shared && !confirm(`다른 학생이 함께 나온 사진이 ${shared}장 있어요. 그대로 인쇄할까요?`)) return;
    try { setPhotos(await Promise.all(pics.map(async ({ f, rec, date }) => ({ url: URL.createObjectURL(await readFile(f.id, 'image/jpeg')), text: [dayName(date), rec.subject, rec.title].filter(Boolean).join(' ') })))); } catch (e) { setMsg((e as Error).message); }
  };
  const start = () => { const s = setup.students.find((x) => x.id === me.id); setFresh({ id: newId(), made: Date.now(), edited: 0, date: today, title: KINDS[0], people: [{ id: me.id, name: s?.name ?? me.name }], text: '', files: [] }); setTab('list'); };
  const written = fresh && log.recs.find((r) => r.id === fresh.id);
  /** 수업과 관계없는 기록의 날짜와 종류 */
  const patch = (r: Rec, x: Partial<Rec>) => { if (fresh?.id === r.id) setFresh({ ...fresh, ...x }); if (log.recs.some((y) => y.id === r.id)) log.save(r, (y) => ({ ...y, ...x })).catch((e) => setMsg(e.message)); };
  const free = (r: Rec) => (
    <span className="slog-when">
      <input type="date" className="mc-input" aria-label="기록 날짜" value={r.date} onChange={(e) => e.target.value && patch(r, { date: e.target.value })} />
      <select aria-label="기록 종류" value={r.title} onChange={(e) => patch(r, { title: e.target.value })}>{KINDS.map((x) => <option key={x}>{x}</option>)}</select>
    </span>
  );

  return (
    <>
      <main className="mc-main wide bd-main">
        <div className="ls">
          <div className="cal-head">
            <div className="cal-head-main"><h1 className="cal-head-title">학생 기록</h1><div className="bd-nav"><button className="mc-btn tiny" onClick={start}>기록 쓰기</button></div></div>
            <div className="seg" role="group" aria-label="보기">
              <button className={tab === 'list' ? 'on' : ''} aria-pressed={tab === 'list'} onClick={() => setTab('list')}>누가기록</button>
              <button className={tab === 'port' ? 'on' : ''} aria-pressed={tab === 'port'} onClick={() => setTab('port')}>포트폴리오</button>
            </div>
          </div>
          <div className="slog-page">
            <div className="slog-people" role="group" aria-label="학생">
              {people.map((p) => <button key={p.id} className={p.id === me.id ? 'on' : ''} aria-pressed={p.id === me.id} onClick={() => { setWho(p.id); setEdit(''); setFresh(null); setSubject(''); setMsg(''); }}>{p.name}<small>{p.gone ? '지운 학생 ' : ''}{log.recs.filter((r) => r.people.some((x) => x.id === p.id)).length}</small></button>)}
            </div>
            <div>
              <div className="slog-filter">
                <label>교과<select value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">전체</option>{subjects.map((s) => <option key={s}>{s}</option>)}<option value="-">생활·상담</option></select></label>
                <label>시작<input type="date" className="mc-input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                <label>끝<input type="date" className="mc-input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
                <button className="mc-btn tiny" onClick={() => span(`${today.slice(0, 7)}-01`, today)}>이번 달</button>
                <button className="mc-btn tiny" onClick={() => span(t.start, t.end)}>이번 학기</button>
                <button className="mc-btn tiny" onClick={() => span('', '')}>전체 기간</button>
              </div>
              <div className="slog-sum">
                <span>{tab === 'list' ? `기록 ${list.length}개` : `첨부 ${files.length}개`}{tab === 'list' && counts.map(([n, c]) => ` · ${n} ${c}`).join('')}</span>
                <div className="ls-btns">
                  {tab === 'list' ? <>
                    <button className="mc-btn tiny" disabled={!list.length} onClick={copy}>글 복사</button>
                    <button className="mc-btn tiny" disabled={!list.length} onClick={() => alone() && saveFile(paperHwpx(`${me.name} 누가기록`, paper()) as Uint8Array<ArrayBuffer>, HWPX, `${me.name} 누가기록.hwpx`)}>한글 파일</button>
                    <button className="mc-btn tiny" disabled={!list.length} onClick={() => alone() && window.print()}>인쇄</button>
                  </> : <button className="mc-btn tiny" disabled={!files.some((x) => isPhoto(x.f))} onClick={printPhotos}>사진 인쇄</button>}
                </div>
              </div>
              {msg && <p className="mc-hint" role="status">{msg}</p>}
              {tab === 'list' && fresh && (
                <RecordCard key={fresh.id} rec={{ ...fresh, ...written }} log={log} students={setup.students} label="새 기록" title={free(written ?? fresh)}><button className="mc-btn tiny" onClick={() => setFresh(null)}>쓰기 마침</button></RecordCard>
              )}
              {tab === 'list' && [...list].reverse().filter((x) => x.rec.id !== fresh?.id).map(({ rec, date, k }) => {
                const head = <><b>{dayName(date)}{k && /-\d+$/.test(k.slice(10)) && ` ${k.slice(11)}교시`}</b> {[rec.subject, rec.title].filter(Boolean).join(' ')}</>;
                if (edit === rec.id) return <RecordCard key={rec.id} rec={rec} log={log} students={setup.students} label={`${dayName(date)} 기록`} many={rec.group} title={rec.subject ? head : free(rec)}><button className="mc-btn tiny" onClick={() => setEdit('')}>쓰기 마침</button></RecordCard>;
                return (
                  <article key={rec.id} className="slog">
                    <div className="sec-head"><h3>{head}</h3><div className="ls-btns"><button className="mc-btn tiny" onClick={() => setEdit(rec.id)}>고치기</button><button className="mc-btn tiny danger" onClick={() => { if (confirm(`${rec.people.length > 1 ? `${names(rec).join(', ')} 학생이 함께 있는 기록이에요. ` : ''}이 기록${rec.files.length ? `과 첨부 ${rec.files.length}개` : ''}를 지울까요? 되돌릴 수 없어요.`)) log.remove([rec.id]).catch((e) => setMsg(e.message)); }}>지우기</button></div></div>
                    {(rec.mark || rec.people.length > 1) && <p className="slog-tag">{[markName(rec, log.prefs.marks), rec.people.length > 1 && `함께: ${names(rec).join(', ')}`].filter(Boolean).join(' · ')}</p>}
                    {rec.text && <p className="slog-text">{rec.text}</p>}
                    <Files files={rec.files} people={names(rec)} />
                  </article>
                );
              })}
              {tab === 'list' && !list.length && !fresh && <section className="mc-section mc-empty"><p>{all.length ? '고른 교과와 기간에 기록이 없어요.' : '아직 기록이 없어요. 홈에서 수업을 열고 ‘학생 기록’에 쓰면 여기에 모여요.'}</p></section>}
              {tab === 'port' && (files.length ? (
                <div className="slog-port">{files.map(({ f, rec, date }) => <Thumb key={f.id} f={f} onClick={() => setOpen({ f, people: names(rec) })}><span><b>{dayName(date)}</b> {isPhoto(f) ? [rec.subject, rec.title].filter(Boolean).join(' ') : f.name}{rec.people.length > 1 && ' (함께)'}</span></Thumb>)}</div>
              ) : <section className="mc-section mc-empty"><p>기록에 넣은 사진과 파일이 여기에 모여요.</p></section>)}
              <KeepNote />
            </div>
          </div>
        </div>
        {open && <Viewer {...open} close={() => setOpen(null)} />}
      </main>
      <div className="print-only">
        {photos.length ? <div className="slog-print"><h1>{me.name} 포트폴리오</h1>{photos.map((p) => <figure key={p.url}><img src={p.url} alt="" /><figcaption>{p.text}</figcaption></figure>)}</div>
          : <div dangerouslySetInnerHTML={{ __html: tab === 'list' ? paperHtml(paper()) : '' }} />}
      </div>
    </>
  );
}
