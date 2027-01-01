// 지금 누른 칸에 넣을 재료를 보여 주는 오른쪽 상자
import { useState, type DragEvent } from 'react';
import { AiError, askOpenRouter, buildPrompt, findNames, getKey, parseLines } from '../ai';
import { unitsFor, type Achievement, type Index, type Standard, type Unit } from '../data';
import {
  EVAL_METHODS, addCode, addLine, colName, compose, draftPicks, hasLine, hasTopic, monthLabel, partsOf, regroup, removeLine, removeTopic,
  setPicks, unitLabel, unitsInBlock,
  type Block, type LineCol, type Plan, type Topic,
} from '../plan';
import type { Active, Drag } from './FormEditor';

interface P {
  ix: Index; plan: Plan; ach: Map<string, Achievement> | null; stdMap: Map<string, Standard>; units: Unit[]; block: Block;
  active: Active; setActive: (a: Active) => void; setBlock: (f: (b: Block) => Block) => void; setBlocks: (f: (b: Block[]) => Block[]) => void;
  topics: Record<string, Topic[]>; groups: number; setGroups: (n: number) => void; names: string[]; openAi: () => void; takeOut: (code: string) => void; start: (d: Drag) => (e: DragEvent) => void; end: () => void;
  rowTools: { first: boolean; last: boolean; up: () => void; down: () => void; add: () => void; del: () => void };
}

export function Panel(p: P) {
  const { block, active, rowTools: t } = p;
  return (
    <aside className="pane panel" aria-label="넣을 재료">
      <div className="panel-head">
        <span className="where">{monthLabel(block)}</span>
        <h2>{colName(active.col)}</h2>
      </div>
      <div className="panel-body" key={`${block.id}${active.col}`}>
        {active.col === 'month' && <p className="note">양식의 월 칸에 직접 써요. <b>6,7</b>처럼 묶거나 <b>3~4</b>, <b>여름방학</b>처럼 써도 됩니다.</p>}
        {active.col === 'standard' && <Standards {...p} />}
        {active.col === 'level' && <Levels {...p} />}
        {active.col === 'eval' && <Evals {...p} />}
        {active.col === 'unit' && <Units {...p} />}
        {active.col === 'content' && (p.ix.noLessons ? <OwnContents {...p} /> : <Contents {...p} />)}
      </div>
      <div className="row-tools">
        <span>이 행</span>
        <button className="mc-btn tiny" disabled={t.first} onClick={t.up}>↑ 위로</button>
        <button className="mc-btn tiny" disabled={t.last} onClick={t.down}>↓ 아래로</button>
        <button className="mc-btn tiny" onClick={t.add}>+ 아래에 행</button>
        <button className="mc-btn tiny danger" onClick={t.del}>지우기</button>
      </div>
    </aside>
  );
}

/** 누르면 넣고, 다시 누르면 빼는 줄. 교수 학습 내용은 묶인 줄 안의 활동도 찾아 뺀다 */
function LineItem({ p, col, line, note, source }: { p: P; col: LineCol; line: string; note?: string; source?: string }) {
  const [has, remove] = col === 'content' ? [hasTopic, removeTopic] : [hasLine, removeLine];
  const on = has(p.block[col], line);
  return (
    <button className={`item ${on ? 'on' : ''}`} aria-pressed={on} draggable onDragStart={p.start({ type: 'line', col, line })} onDragEnd={p.end}
      onClick={() => p.setBlock((b) => ({ ...b, [col]: on ? remove(b[col], line) : addLine(b[col], line) }))}>
      <span className="mark">{on ? '✓' : '+'}</span><span>{line.replace(/^-/, '')}{note && <small className="used"> {note}</small>}{source && <small className="src">{source}</small>}</span>
    </button>
  );
}

function Standards(p: P) {
  const { ix, plan, ach, block } = p;
  const [q, setQ] = useState('');
  const [band, setBand] = useState(`${plan.school}|${plan.gradeBand}`);
  const [open, setOpen] = useState('');
  // 학생 수준에 따라 다른 학년군 성취기준으로 바꿔 쓸 수 있게 같은 교과의 다른 학년군도 연다
  const same = ix.standards.filter((s) => s.subject === plan.subject);
  const bands = [...new Set(same.map((s) => `${s.school}|${s.gradeBand}`))];
  const list = same.filter((s) => `${s.school}|${s.gradeBand}` === band && (s.code + s.statement + (s.area ?? '')).includes(q.trim()));
  const where = (code: string) => Object.values(plan.blocks).flat().filter((b) => b.id !== block.id && b.codes.includes(code)).map(monthLabel).join(', ');
  return (
    <>
      {block.codes.length > 0 && <p className="note tip">다 골랐으면 아래 <b>초안 만들기</b>를 누르세요. {ix.noLessons ? '성취수준·평가방법이' : '성취수준·평가방법·교수 학습 내용이'} 채워져요.</p>}
      <input id="std-q" className="mc-input" placeholder="낱말이나 코드로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      {bands.length > 1 && (
        <select aria-label="학년군" value={band} onChange={(e) => setBand(e.target.value)}>
          {bands.map((b) => { const [s, g] = b.split('|'); return <option key={b} value={b}>{ix.schools.find((x) => x.id === s)?.label} {g}학년군</option>; })}
        </select>
      )}
      {list.map((s, i) => {
        const on = block.codes.includes(s.code), w = where(s.code), a = ach?.get(s.code);
        return (
          <div key={s.code}>
            {s.area && s.area !== list[i - 1]?.area && <h3>{s.area}</h3>}
            <button className={`item ${on ? 'on' : ''}`} aria-pressed={on} draggable onDragStart={p.start({ type: 'std', code: s.code })} onDragEnd={p.end}
              onClick={() => (on ? p.takeOut(s.code) : p.setBlock((b) => addCode(ix, b, s.code)))}>
              <span className="mark">{on ? '✓' : '+'}</span>
              <span><b>{s.code}</b>{w && <small className="used"> {w}에 있음</small>}<br />{s.statement}</span>
            </button>
            {a?.commentary && <button className="link small more" onClick={() => setOpen(open === s.code ? '' : s.code)}>{open === s.code ? '해설 접기' : '해설·고려사항'}</button>}
            {open === s.code && a && <div className="detail"><p>{a.commentary}</p>{a.considerations.length > 0 && <ul>{a.considerations.map((c, k) => <li key={k}>{c}</li>)}</ul>}</div>}
          </div>
        );
      })}
      {list.length === 0 && <p className="note">찾는 성취기준이 없어요.</p>}
    </>
  );
}

const slotKind = (i: number, n: number) => (i === n - 1 ? 'end' : i === 0 ? 'front' : 'mid');

/** 성취수준 풀: 성취기준 → 가·나·다 → 문장 조각. 앞 조각부터 차례로 구절을 고르고, 마지막 조각에서 '선택'을 눌러야 표에 들어간다. */
function Levels({ block, active, setActive, ach, stdMap, setBlock }: P) {
  const [edit, setEdit] = useState({ code: block.codes.find((c) => ach?.get(c)?.pool.slots.length) ?? '', slot: 0 });
  const [drafts, setDrafts] = useState<Record<string, number[]>>({}); // 아직 '선택'하지 않은 조합
  const [picked, setPicked] = useState(''); // 완성된 문장에서 골라 둔 것
  const put = (lv: number, f: (l: Block['levels'][number]) => Block['levels'][number]) => setBlock((b) => ({ ...b, levels: b.levels.map((l, i) => (i === lv ? f(l) : l)) }));
  const dropDraft = (key: string) => setDrafts(({ [key]: _, ...rest }) => rest);
  const cur = block.levels[active.lv];
  if (!block.codes.length) return <p className="note">이 행에 성취기준을 먼저 넣으면, 평가 자료의 성취수준 풀(pool)이 여기에 나와요. 칸에 직접 써도 됩니다.</p>;
  return (
    <>
      {cur.text.trim() && !/다[.\s]*$/.test(cur.text) && <p className="note warn">{cur.label} 성취수준은 ‘~다’로 끝내 주세요.</p>}
      <h3>성취기준별 성취수준 기술을 위한 풀(pool)</h3>
      <p className="note">앞 조각부터 차례로 구절을 고르고, 마지막 조각에서 <b>선택</b>을 누르면 표에 들어가요.</p>
      {block.codes.map((code) => {
        const a = ach?.get(code), n = a?.pool.slots.length ?? 0;
        return (
          <section key={code} className="tree">
            <div className="tree-root" title={stdMap.get(code)?.statement}><b>{code}</b> {stdMap.get(code)?.statement}</div>
            {!a || !n ? <p className="note">평가 자료에 풀(pool)이 없는 성취기준이에요. 칸에 직접 써 주세요.</p> : (
              <ul>
                {block.levels.map((l, lv) => {
                  const phrase = (picks: number[], si: number) => a.pool.slots[si].phrases[picks[si]] ?? a.pool.slots[si].head;
                  const savedOf = (i: number) => block.levels[i].picks[code] ?? draftPicks(a, i);
                  const inCell = (i: number) => hasLine(block.levels[i].text, compose(a, savedOf(i)));
                  const key = `${code}|${lv}`, saved = savedOf(lv), picks = drafts[key] ?? saved;
                  const on = inCell(lv) && compose(a, picks) === compose(a, saved);
                  const here = active.lv === lv && edit.code === code, slot = here ? a.pool.slots[edit.slot] : undefined;
                  const choose = () => { put(lv, (x) => setPicks(x, code, a, picks)); dropDraft(key); setEdit({ code, slot: -1 }); };
                  const last = edit.slot === n - 1, next = () => setEdit({ code, slot: edit.slot + 1 });
                  return (
                    <li key={lv} className={`branch ${on ? 'in' : ''}`}>
                      <span className={`lv-tag lv${lv}`}>{l.label || lv + 1}</span>
                      <div className="pieces">
                        {a.pool.slots.map((s, si) => {
                          const open = here && edit.slot === si;
                          return (
                            <button key={si} className={`piece ${slotKind(si, n)} ${open ? 'open' : ''}`} aria-expanded={open} aria-label={`${l.label}: ${phrase(picks, si)} (바꾸기)`} title={`성취기준: ${s.head}`}
                              onClick={() => { setActive({ ...active, lv }); setEdit({ code, slot: open ? -1 : si }); }}>{phrase(picks, si)}</button>
                          );
                        })}
                      </div>
                      {on
                        ? <button className="put" aria-label={`${l.label} 문장 빼기`} onClick={() => put(lv, (x) => ({ ...x, text: removeLine(x.text, compose(a, saved)) }))}>빼기</button>
                        : !slot && <button className="put" aria-label={`${l.label} 문장 고르기`} onClick={() => { setActive({ ...active, lv }); setEdit({ code, slot: 0 }); }}>고르기</button>}
                      {slot && (
                        <div className={`options ${slotKind(edit.slot, n)}`}>
                          <div className="options-head">{n > 1 && <b>{edit.slot + 1}/{n} </b>}‘{slot.head}’ 자리에 쓸 구절</div>
                          <div role="radiogroup" aria-label={`${l.label}: ‘${slot.head}’ 자리에 쓸 구절`}>
                            {[slot.head, ...slot.phrases].map((ph, k, all) => {
                              if (all.indexOf(ph) !== k) return null;
                              const sel = phrase(picks, edit.slot) === ph;
                              return (
                                <button key={k} className={`option ${sel ? 'on' : ''}`} role="radio" aria-checked={sel}
                                  onClick={() => { setDrafts((d) => ({ ...d, [key]: picks.map((v, i) => (i === edit.slot ? k - 1 : v)) })); if (!last) next(); }}>
                                  <span>{ph}{k === 0 && <small> 성취기준 그대로</small>}</span>
                                  {block.levels.map((o, i) => i !== lv && inCell(i) && phrase(savedOf(i), edit.slot) === ph && <span key={i} className={`lv-tag lv${i}`} title={`${o.label}에서 쓰고 있어요`}>{o.label}</span>)}
                                </button>
                              );
                            })}
                          </div>
                          <div className="options-foot">
                            <button className="mc-btn ghost" onClick={() => { dropDraft(key); setEdit({ code, slot: -1 }); }}>취소</button>
                            {last
                              ? <button className="mc-btn primary" disabled={on} onClick={choose}>{on ? '표에 들어 있음' : '선택'}</button>
                              : <button className="mc-btn primary" onClick={next}>다음 조각 →</button>}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {a && a.pool.sentences.length > 0 && (
              <details className="sent">
                <summary>완성된 문장에서 {cur.label} 고르기 ({a.pool.sentences.length})</summary>
                <div className="options end">
                  {a.pool.sentences.map((s, i) => (
                    <button key={i} className={`option ${picked === s ? 'on' : ''}`} aria-pressed={picked === s} onClick={() => setPicked(s)}>
                      <span>{s}</span>{hasLine(cur.text, s) && <span className={`lv-tag lv${active.lv}`}>{cur.label}</span>}
                    </button>
                  ))}
                  {a.pool.sentences.includes(picked) && (
                    <div className="options-foot">
                      {hasLine(cur.text, picked)
                        ? <button className="mc-btn ghost" onClick={() => put(active.lv, (l) => ({ ...l, text: removeLine(l.text, picked) }))}>빼기</button>
                        : <button className="mc-btn primary" onClick={() => put(active.lv, (l) => ({ ...l, text: addLine(l.text, picked) }))}>{cur.label}에 선택</button>}
                    </div>
                  )}
                </div>
              </details>
            )}
          </section>
        );
      })}
    </>
  );
}

function Evals(p: P) {
  const v = p.block.eval;
  return (
    <>
      {EVAL_METHODS.map((m) => <LineItem key={m} p={p} col="eval" line={`-${m}`} />)}
      {v.trim() && <button className="mc-btn outline full" onClick={() => p.setBlocks((bs) => bs.map((b) => (b.eval.trim() ? b : { ...b, eval: v })))}>이 학기의 빈 평가방법 칸에도 넣기</button>}
    </>
  );
}

function Units(p: P) {
  const linked = [...new Set(p.block.codes.flatMap((c) => unitsFor(p.ix, c).map((x) => unitLabel(x.unit))))];
  const mine = p.units.filter((u) => u.school === p.plan.school && (!u.gradeBand || u.gradeBand === p.plan.gradeBand));
  const others = [...new Set(mine.map(unitLabel))].filter((l) => !linked.includes(l));
  return (
    <>
      {linked.length > 0
        ? <><h3>이 행의 성취기준과 이어진 단원</h3>{linked.map((l) => <LineItem key={l} p={p} col="unit" line={l} />)}</>
        : <p className="note">성취기준을 넣으면 이어진 단원이 먼저 나와요.</p>}
      {others.length > 0 && <details className="sent" open={!linked.length}><summary>이 교과의 {linked.length ? '다른 ' : ''}단원 ({others.length})</summary>{others.map((l) => <LineItem key={l} p={p} col="unit" line={l} />)}</details>}
    </>
  );
}

/** 차시 활동 자료가 없을 때: 교사가 쓴 활동을 다듬거나, 단원과 성취기준으로 AI 초안을 받는다 */
function OwnContents(p: P) {
  const own = p.block.content.split('\n').filter((l) => l.trim()).flatMap(partsOf);
  if (!p.block.codes.length && !p.block.unit.trim() && !own.length) return <p className="note">이 행에 성취기준이나 단원을 먼저 넣어 주세요. 칸에 직접 써도 됩니다.</p>;
  return (
    <>
      <p className="note">칸에 직접 쓰거나, 단원과 성취기준으로 AI 초안을 받아 고쳐 쓰세요. AI가 쓴 글은 지도서와 견주어 확인해 주세요.</p>
      <div className="regroup">
        <p>몇 줄로 쓸까요?</p>
        <div className="mc-seg">{[3, 4, 5, 6].map((k) => <button key={k} className={p.groups === k ? 'on' : ''} onClick={() => p.setGroups(k)}>{k}줄</button>)}</div>
      </div>
      <AiRewrite p={p} topics={own} units={p.block.unit.split('\n').map((x) => x.trim()).filter(Boolean)} keep={[]} draft />
      <p className="note">AI에 보내는 글: 교과, 단원, 성취기준, 이 칸에 쓴 글. <b>학생 이름은 쓰지 마세요.</b></p>
    </>
  );
}

function Contents(p: P) {
  const here = unitsInBlock(p.units, p.block);
  const where = (line: string) => Object.values(p.plan.blocks).flat().filter((b) => b.id !== p.block.id && hasTopic(b.content, line)).map(monthLabel).join(', ');
  if (!here.length) return <p className="note">이 행에 단원을 먼저 넣으면, 지도서의 차시 활동이 여기에 나와요. 칸에 직접 써도 됩니다.</p>;
  const order = here.flatMap((u) => p.topics[u.unitId]?.map((t) => t.line) ?? []);
  const known = new Set(order);
  const cellLines = p.block.content.split('\n').filter((l) => l.trim() && partsOf(l).every((x) => known.has(x)));
  const picked = cellLines.flatMap(partsOf).length;
  const group = (k: number) => { p.setGroups(k); p.setBlock((b) => ({ ...b, content: regroup(b.content, order, k) })); };
  return (
    <>
      <div className="regroup">
        {picked < 2
          ? <p className="note">활동을 여러 개 고르면 원하는 줄 수로 묶을 수 있어요.</p>
          : <>
            <p>고른 활동 <b>{picked}개</b>를 몇 줄로 묶을까요?</p>
            <div className="mc-seg">
              {[3, 4, 5, 6].map((k) => (
                <button key={k} className={cellLines.length === Math.min(k, picked) && p.groups === k ? 'on' : ''} disabled={k > picked} onClick={() => group(k)}>{k}줄</button>
              ))}
              <button className={cellLines.length === picked ? 'on' : ''} onClick={() => p.setBlock((b) => ({ ...b, content: regroup(b.content, order, picked) }))}>풀기</button>
            </div>
            <small>차시 순서대로 고르게 나눠 한 줄에 ‘ · ’로 이어요. 초안도 이 줄 수로 만들어요.</small>
          </>}
      </div>
      {picked >= 2 && <AiRewrite p={p} topics={cellLines.flatMap(partsOf)} units={here.map(unitLabel)} keep={p.block.content.split('\n').filter((l) => l.trim() && !cellLines.includes(l))} />}
      {here.map((u) => (
        <div key={u.unitId}>
          <h3>{unitLabel(u)}</h3>
          {p.topics[u.unitId]?.map((t) => { const w = where(t.line); return <LineItem key={t.line} p={p} col="content" line={t.line} note={w && `${w}에 있음`} source={t.source} />; })}
        </div>
      ))}
    </>
  );
}

/** 고른 활동을 AI가 자연스러운 문장 n줄로 다시 쓴다. 키가 없으면 요청 문장을 복사해 자기 AI에 붙여 넣는다. */
function AiRewrite({ p, topics, units, keep, draft }: { p: P; topics: string[]; units: string[]; keep: string[]; draft?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [out, setOut] = useState<string[] | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const n = draft ? p.groups : Math.min(p.groups, topics.length);
  const school = p.ix.schools.find((x) => x.id === p.plan.school)?.label ?? '';
  const prompt = buildPrompt({
    subject: p.plan.subject ?? '', level: `${school} ${p.plan.gradeBand ?? ''}학년군`.trim(), units, topics, lines: n,
    standards: p.block.codes.map((c) => `[${c}] ${p.stdMap.get(c)?.statement ?? ''}`),
  });
  // 학생 이름과 같은 낱말(가을, 하늘 등)이면 교사가 확인하고 보낼 수 있다. 글이 바뀌면 다시 묻는다.
  const [okFor, setOkFor] = useState('');
  const found = okFor === prompt ? [] : findNames(prompt, p.names);
  const names = okFor === prompt ? [] : p.names;
  const run = async () => {
    setBusy(true); setErr(''); setOut(null);
    try { setOut(parseLines((await askOpenRouter(prompt, names)).text)); } catch (e) { setErr(e instanceof AiError ? e.message : String(e)); }
    setBusy(false);
  };
  const copy = async () => {
    // 클립보드 권한이 없으면 요청 문장을 글상자로 보여 주어 직접 복사하게 한다
    const ok = await navigator.clipboard.writeText(prompt).then(() => true, () => false);
    setCopied(ok); setPaste((v) => v ?? '');
  };
  const put = (ls: string[]) => { p.setBlock((b) => ({ ...b, content: [...ls, ...keep].join('\n') })); setOut(null); setPaste(null); };
  return (
    <div className="ai">
      <div className="ai-head"><b>{topics.length ? 'AI로 자연스럽게 다시 쓰기' : 'AI로 초안 쓰기'}</b><button className="link small" onClick={p.openAi}>{getKey() ? 'AI 연결됨' : 'AI 연결하기'}</button></div>
      <p className="note">{topics.length ? `${draft ? '쓴' : '고른'} 활동 ${topics.length}개를 문장 ${n}줄로 다시 써요.` : `단원과 성취기준에 맞는 활동을 ${n}줄로 써요.`} 줄 수는 위에서 바꿔요.</p>
      <div className="ai-btns">
        {getKey() && <button className="mc-btn primary" disabled={busy || !!found.length} onClick={run}>{busy ? 'AI가 쓰는 중…' : out ? '다시 쓰기' : `AI로 ${n}줄 쓰기`}</button>}
        <button className={`mc-btn ${getKey() ? 'ghost' : 'outline'}`} disabled={!!found.length} onClick={copy}>{copied ? '복사했어요' : '요청 문장 복사'}</button>
      </div>
      {found.length > 0 && (
        <div className="note warn" role="alert">
          우리반 학생 이름과 같은 말(<b>{found.join(', ')}</b>)이 있어 보내기를 막았어요. 이름이면 칸에서 지워 주세요.{' '}
          <button className="link small" onClick={() => setOkFor(prompt)}>이름이 아니라 낱말이에요</button>
        </div>
      )}
      {err && <p className="note warn">{err}</p>}
      {out && (
        <div className="ai-out">
          {out.length !== n && <p className="note warn">{n}줄을 부탁했는데 {out.length}줄이 왔어요. 그대로 넣거나 다시 쓰기를 눌러 주세요.</p>}
          <ul>{out.map((l, i) => <li key={i}>{l.replace(/^-/, '')}</li>)}</ul>
          <div className="ai-btns"><button className="mc-btn ghost" onClick={() => setOut(null)}>취소</button><button className="mc-btn primary" onClick={() => put(out)}>표에 넣기</button></div>
        </div>
      )}
      {paste !== null && (
        <div className="ai-out">
          <p className="note">챗GPT·클로드·제미나이 등 쓰는 AI 창에 <b>붙여 넣고(Ctrl+V)</b>, 받은 답을 아래에 붙여 넣으세요.</p>
          {!copied && <textarea className="mc-input" readOnly rows={4} value={prompt} />}
          <textarea className="mc-input" rows={5} placeholder="AI가 준 답을 여기에 붙여 넣기" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="ai-btns">
            <button className="mc-btn ghost" onClick={() => { setPaste(null); setCopied(false); }}>닫기</button>
            <button className="mc-btn primary" disabled={!parseLines(paste).length} onClick={() => put(parseLines(paste))}>표에 넣기</button>
          </div>
        </div>
      )}
    </div>
  );
}
