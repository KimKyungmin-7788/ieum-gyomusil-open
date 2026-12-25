// 수업 하나: 수업 내용, 수업 기획, 수업 자료. 쓰는 대로 저장된다.
import { useEffect, useRef, useState } from 'react';
import { AiError, askOpenRouter, findNames, getKey } from './ai';
import { at, dateOf, find, type Block, type View } from './board';
import type { Standard } from './data';
import { dateText, FIELDS, fillLesson, lessonPaper, lessonPrompt, parseLesson, rowFor, rowsNear, tidy, type Around, type Lesson } from './lesson';
import { MaterialTab } from './MaterialTab';
import { numText } from './month';
import type { Plan } from './plan';
import { classLabel, newId, type Setup } from './setup';
import { AiSettings } from './steps/AiSettings';
import { NeedLock, RecordCard } from './RecordCard';
import type { Log, Rec } from './records';

export interface LessonProps {
  view: View; id: string; setup: Setup; plans: Plan[]; stdMap: Map<string, Standard>;
  save: (id: string, k: string, next: Block) => void;
  log: Log | null; go: (menu: string) => void;
  open: (k: string) => void; close: () => void; openPlan: (id: string | null) => void;
}
const TABS = [['content', '수업 내용'], ['plan', '수업 기획'], ['material', '수업 자료'], ['record', '학생 기록']] as const;
type Tab = (typeof TABS)[number][0];
const WAIT = 600;

export function LessonPage(p: LessonProps) {
  const { view, setup, plans, stdMap } = p;
  const k = find(view, p.id), stored = k ? at(view, k) : null;
  const [tab, setTab] = useState<Tab>('content');
  const [draft, setDraft] = useState<Block>(stored ?? { id: p.id, t: '' });
  const spot = useRef(k); if (k) spot.current = k;
  // 쓰는 동안에는 이 화면의 글이 먼저다. 잠깐 멈추거나 화면을 떠날 때 저장한다.
  const cur = useRef(draft), wait = useRef(0);
  const show = (b: Block) => { cur.current = b; setDraft(b); };
  const live = useRef(p); live.current = p;
  const flush = () => {
    if (!wait.current) return;
    clearTimeout(wait.current); wait.current = 0;
    live.current.save(cur.current.id, spot.current, cur.current);
  };
  const change = (f: (b: Block) => Block) => {
    clearTimeout(wait.current);
    wait.current = window.setTimeout(flush, WAIT);
    // 글을 고쳐도 단원을 잃지 않게, 나온 연간계획 행을 적어 둔다
    const was = cur.current, r = was.r ?? rowOf(was)?.id;
    show({ ...(r && { r }), ...f(was) });
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);
  // 다른 컴퓨터에서 고친 것은 이 화면에서 쓰고 있지 않을 때만 받는다
  const storedText = JSON.stringify(stored);
  useEffect(() => { if (stored && !wait.current) show(stored); }, [storedText]);

  const b = draft, date = dateOf(spot.current), slot = view.slots.find((x) => x.d === date), term = slot?.term ?? setup.calendar.terms.findIndex((t) => t.start <= date && date <= t.end);
  const plan = plans.find((x) => x.subject?.trim() === b.s), rowOf = (x: Block) => rowFor(plan, term, date, x);
  const row = rowOf(b), book = plan?.books?.find((x) => x.id === b.u), unit = book?.name ?? row?.unit ?? '';
  const standards = (row?.codes ?? []).map((c) => `[${c}] ${stdMap.get(c)?.statement ?? ''}`.trim());
  const setLesson = (f: (l: Lesson) => Lesson) => change((x) => { const { l, ...rest } = x, next = tidy(f(l ?? {})); return next ? { ...rest, l: next } : rest; });
  const mine = view.slots.filter((x) => x.term === term && at(view, x.k)?.s === b.s), here = mine.findIndex((x) => x.k === spot.current);
  const go = (n: number) => { const x = mine[here + n]; if (x) { flush(); p.open(x.k); } };
  const parts = () => lessonPaper(b, spot.current, { klass: classLabel(setup), unit, standards, labels: setup.levelDefs.map((d) => d.label) });
  const { course, grade } = setup.klass, names = setup.students.map((x) => x.name);
  const around: Around = { subject: b.s!, grade: [course, grade && `${grade}학년`].filter(Boolean).join(' '), text: b.t, unit, standards, levels: setup.levelDefs, rowLevels: row?.levels ?? [] };

  return (
    <>
    <main className="mc-main wide bd-main">
      <div className="ls" onBlur={flush}>
        {!k && <p className="mc-hint bad" role="alert">다른 컴퓨터에서 이 수업을 지웠어요. 여기에서 고치면 자리 없는 수업으로 다시 생겨요.</p>}
        <div className="cal-head">
          <div className="cal-head-main">
            <h1 className="cal-head-title"><small>{dateText(spot.current)}</small>{b.s}</h1>
            <div className="bd-nav">
              <button className="mc-btn tiny" onClick={() => { flush(); p.close(); }}>돌아가기</button>
              <button className="mc-btn tiny" disabled={here < 1} onClick={() => go(-1)}>앞 차시</button>
              <button className="mc-btn tiny" disabled={here < 0 || here >= mine.length - 1} onClick={() => go(1)}>뒤 차시</button>
            </div>
          </div>
          <div className="seg" role="group" aria-label="수업 창">
            {TABS.map(([id, name]) => <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}
          </div>
        </div>

        {tab === 'content' && (
          <div className="ls-two">
            <section className="mc-section">
              <h2>차시 내용</h2>
              <Area label="차시 내용" value={b.t} max={300} placeholder="이 시간에 할 활동" onChange={(t) => change((x) => ({ ...x, t }))} />
              {book && <p className="mc-hint">{book.name}, 교과서 {numText(b.n!)}</p>}
              <h2>앞뒤 차시</h2>
              <ol className="ls-near">
                {mine.slice(Math.max(0, here - 2), here + 3).map((x) => (
                  <li key={x.k} aria-current={x.k === spot.current ? 'true' : undefined}>
                    <small>{dateText(x.k)}</small>
                    {x.k === spot.current ? <b>{b.t || '내용 없음'}</b> : <button className="link" onClick={() => { flush(); p.open(x.k); }}>{at(view, x.k)!.t || '내용 없음'}</button>}
                  </li>
                ))}
              </ol>
            </section>
            <section className="mc-section">
              <div className="sec-head"><h2>연간계획</h2><button className="link small" onClick={() => { flush(); p.openPlan(plan?.id ?? null); }}>{plan ? '연간계획 열기' : '계획 만들기'}</button></div>
              {row ? (
                <dl className="ls-dl">
                  <dt>단원</dt><dd>{row.unit || '적지 않음'}</dd>
                  <dt>성취기준</dt><dd>{standards.join('\n') || '고르지 않음'}</dd>
                  <dt>성취수준</dt><dd>{row.levels.filter((l) => l.text.trim()).map((l) => <span key={l.label}><b>{l.label}</b> {l.text}</span>)}{row.levels.every((l) => !l.text.trim()) && '적지 않음'}</dd>
                  <dt>평가 방법</dt><dd>{row.eval || '적지 않음'}</dd>
                </dl>
              ) : rowsNear(plan, term, date).length ? (
                <>
                  <p className="mc-hint">차시 내용이 연간계획과 달라 단원을 찾지 못했어요. 골라 주면 기억해요.</p>
                  <ul className="ls-rows">{rowsNear(plan, term, date).map((r) => <li key={r.id}><button className="mc-btn tiny" onClick={() => change((x) => ({ ...x, r: r.id }))}>{r.unit.split('\n')[0] || r.content.split('\n')[0]}</button></li>)}</ul>
                </>
              ) : <p className="mc-hint">{plan ? `${Number(date.slice(5, 7))}월 계획이 비어 있어요.` : `${b.s} 연간계획이 없어요.`}</p>}
            </section>
          </div>
        )}
        <div hidden={tab !== 'plan'}><PlanTab b={b} setLesson={setLesson} around={around} names={names} /></div>
        {tab === 'record' && <RecordTab {...p} b={b} date={date} k={spot.current} block={() => {
          // 기록이 가리킬 수업을 적어 둔다. 적어 두지 않은 수업은 연간계획을 고치면 바뀐다.
          flush();
          if (!Object.values(live.current.view.board).some((c) => c.b?.id === cur.current.id)) live.current.save(cur.current.id, spot.current, cur.current);
          return cur.current.id;
        }} />}
        {tab === 'material' && <MaterialTab b={b} date={date} around={around} names={names} setLesson={setLesson} parts={parts} />}
      </div>
    </main>
    </>
  );
}

function RecordTab({ log, go, setup, b, date, k, block }: LessonProps & { b: Block; date: string; k: string; block: () => string }) {
  /** 아직 쓰지 않은 칸의 번호. 화면을 다시 그려도 그대로다. */
  const ids = useRef(new Map<string, string>());
  const [more, setMore] = useState<string[]>([]);
  if (!log) return <NeedLock go={go} />;
  if (!setup.students.length) return <section className="mc-section mc-empty"><p>우리반에 학생을 넣으면 여기에서 기록할 수 있어요.</p><button className="mc-btn primary" onClick={() => go('class')}>학생 넣기</button></section>;
  const mine = log.recs.filter((r) => r.blockId === b.id && r.subject === b.s);
  const blank = (key: string, people: Rec['people']): Rec => {
    if (!ids.current.has(key)) ids.current.set(key, newId());
    return { id: ids.current.get(key)!, made: Date.now(), edited: 0, date, k, subject: b.s, title: b.t, people, text: '', files: [] };
  };
  const shared = mine.filter((r) => r.people.length > 1 || r.group), drafts = more.filter((x) => !mine.some((r) => r.id === ids.current.get(x)));
  return (
    <>
      <p className="mc-hint slog-lead">이 컴퓨터에만 암호화해서 저장해요. 계정이나 AI로 보내지 않아요.</p>
      <div className="slog-grid">
        {setup.students.map((s) => {
          const rec = mine.find((r) => !r.group && r.people.length === 1 && r.people[0].id === s.id) ?? blank(s.id, [{ id: s.id, name: s.name }]);
          return <RecordCard key={s.id} rec={rec} log={log} students={setup.students} label={s.name || '이름 없음'} title={<>{s.name || '이름 없음'}<small>{s.levels[b.s ?? ''] || s.level}</small></>} block={block} />;
        })}
      </div>
      <div className="sec-head slog-shared"><h2>함께한 기록</h2><button className="mc-btn tiny" disabled={drafts.length > 0} onClick={() => setMore([...more, newId()])}>기록 더하기</button></div>
      <p className="mc-hint">여러 학생이 함께 나온 사진이나 모둠 활동을 한 번에 기록해요.</p>
      {[...shared.map((r) => [r.id, r] as const), ...drafts.map((x) => { const r = { ...blank(x, []), group: true }; return [r.id, r] as const; })].map(([key, r]) => (
        <RecordCard key={key} rec={r} log={log} students={setup.students} label="함께한 기록" title="함께한 학생" many block={block}>
          <button className="mc-btn tiny danger" onClick={() => {
            if (!mine.includes(r)) return setMore([]);
            if (confirm(`이 기록${r.files.length ? `과 첨부 ${r.files.length}개` : ''}를 지울까요? 되돌릴 수 없어요.`)) log.remove([r.id]).catch((e) => alert(e.message));
          }}>지우기</button>
        </RecordCard>
      ))}
    </>
  );
}

/** 글 길이에 맞춰 늘어나는 칸 */
export function Area({ label, value, max, placeholder, rows = 2, onChange }: { label: string; value: string; max?: number; placeholder?: string; rows?: number; onChange: (v: string) => void }) {
  return <textarea className="mc-input ls-area" aria-label={label} rows={rows} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export type SetLesson = (f: (l: Lesson) => Lesson) => void;

function PlanTab({ b, setLesson, around, names }: { b: Block; setLesson: SetLesson; around: Around; names: string[] }) {
  const l = b.l ?? {}, labels = around.levels.map((d) => d.label);
  return (
    <div className="ls-two">
      <div>
        <section className="mc-section ls-fields">
          <h2>수업 흐름</h2>
          {FIELDS.map(([f, name, hint]) => (
            <label key={f}>{name}<Area label={name} value={l[f] ?? ''} max={1500} placeholder={hint} rows={f === 'main' ? 5 : 2} onChange={(v) => setLesson((x) => ({ ...x, [f]: v }))} /></label>
          ))}
        </section>
        <section className="mc-section ls-fields">
          <h2>수준별 활동</h2>
          {around.levels.map((d) => (
            <label key={d.label}><span><b>{d.label}</b> <small>{d.desc}</small></span><Area label={`${d.label} 수준 활동`} value={l.levels?.[d.label] ?? ''} max={600} onChange={(v) => setLesson((x) => ({ ...x, levels: { ...x.levels, [d.label]: v } }))} /></label>
          ))}
        </section>
      </div>
      <AiBox title="AI 초안" prompt={lessonPrompt(around)} names={names} note="빈 칸만 채워요. 이미 쓴 글은 바꾸지 않아요."
        take={(text) => { const d = parseLesson(text, labels); if (!d) return '답에서 [학습 목표] 같은 제목을 찾지 못했어요. 답을 처음부터 끝까지 붙여 넣어 주세요.'; let full = false; setLesson((x) => { const next = fillLesson(x, d); full = JSON.stringify(tidy(next)) === JSON.stringify(tidy(x)); return full ? x : next; }); return full ? '답은 읽었지만 빈 칸이 없어서 넣지 않았어요.' : ''; }} />
    </div>
  );
}

/** AI로 쓰기: 연결한 키로 부르거나, 요청 문장을 복사해 다른 AI에 넣고 답을 붙여 넣는다. take는 잘못된 답이면 까닭을 돌려준다. */
export function AiBox({ title, prompt, names, note, take }: { title: string; prompt: string; names: string[]; note: string; take: (text: string) => string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [setting, setSetting] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const found = findNames(prompt, names), key = getKey();
  const put = (text: string) => {
    const bad = take(text);
    setMsg(bad ? { bad: true, text: bad } : { text: '초안을 넣었어요. 우리 반에 맞게 고쳐 주세요.' });
    if (!bad) setPaste(null);
  };
  const run = async () => {
    setBusy(true); setMsg(null);
    try { const { text } = await askOpenRouter(prompt, names); if (alive.current) put(text); } catch (e) { if (alive.current) setMsg({ bad: true, text: e instanceof AiError ? e.message : String(e) }); }
    if (alive.current) setBusy(false);
  };
  const copy = async () => {
    const ok = await navigator.clipboard.writeText(prompt).then(() => true, () => false);
    setMsg(ok ? { text: '복사했어요. 쓰는 AI에 붙여 넣고, 받은 답을 아래에 붙여 넣으세요.' } : { bad: true, text: '복사하지 못했어요. 아래 요청 문장을 직접 복사해 주세요.' });
    setPaste((v) => v ?? '');
  };
  return (
    <section className="mc-section ls-ai">
      <div className="sec-head"><h2>{title}</h2><button className="link small" onClick={() => setSetting(true)}>{key ? 'AI 연결됨' : 'AI 연결하기'}</button></div>
      <p className="mc-hint">{note}</p>
      <div className="ls-btns">
        {key && <button className="mc-btn primary" disabled={busy || !!found.length} onClick={run}>{busy ? 'AI가 쓰는 중…' : 'AI로 쓰기'}</button>}
        <button className={`mc-btn ${key ? 'ghost' : 'outline'}`} disabled={!!found.length} onClick={copy}>요청 문장 복사</button>
      </div>
      {found.length > 0 && <p className="mc-hint bad" role="alert">우리반 학생 이름과 같은 말({found.join(', ')})이 있어 보내지 않아요. 차시 내용이나 연간계획, 수준 설명에서 지워 주세요.</p>}
      {msg && <p className={`mc-hint ${msg.bad ? 'bad' : 'good'}`} role="status">{msg.text}</p>}
      {paste !== null && (
        <>
          <Area label="AI의 답" value={paste} rows={5} placeholder="AI의 답을 여기에 붙여 넣으세요" onChange={setPaste} />
          <button className="mc-btn outline" disabled={!paste.trim()} onClick={() => put(paste)}>답 넣기</button>
        </>
      )}
      <details><summary>요청 문장 보기</summary><pre>{prompt}</pre></details>
      {setting && <AiSettings close={() => setSetting(false)} />}
    </section>
  );
}
