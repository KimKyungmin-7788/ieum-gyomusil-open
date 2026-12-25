// 월별 수업 정리: 한 교과의 한 달을 달력으로 보며 교과서 차시를 합치고 나누고 빼고 넘긴다. 계산은 month.ts
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { nameFor } from './account';
import { at, type Patch, type View } from './board';
import { bookId, isTidy, itemsFor, leftOf, match, MAX_ITEMS, numText, planName, parseLines, placedOf, putBack, rebook, renumbered, save as saveMonth, textOf, toggle, untidy, type Book, type Draft, type Group, type Keep, type Proposal } from './month';
import { SEMESTERS, type Plan } from './plan';
import { addDays, dayInfo, newId, toDate, type Setup } from './setup';

interface P {
  v: View; setup: Setup;
  /** 지도서 자료의 단원을 더한 계획 */
  plans: Plan[];
  /** 교과마다 앱이 내놓은 구성 */
  tips: Map<string, Proposal>;
  /** 지도서 자료에 있는 단원 번호. 지워도 자료에서 다시 나오므로 지우기를 두지 않는다 */
  given: Set<string>; date: string; today: string; subjects: string[]; keep: Keep;
  setDate: (d: string) => void; seg: ReactNode;
  /** 수업 블록을 바꾼다 */
  put: (msg: string, patch: Patch) => void;
  /** 아래 알림을 닫는다(폰에서 차시 단추를 가린다) */
  hush: () => void;
  /** 단원을 고친 뒤 놓인 수업을 맞춘다. 단원은 되돌릴 수 없으므로 앞의 되돌리기도 비운다 */
  rewrite: (msg: string, patch: Patch) => void;
  updatePlan: (id: string, f: (p: Plan) => Plan) => void;
  undo?: () => void; openPlan: (id: string | null) => void; openLesson: (k: string) => void;
}
/** 아직 수업에 넣지 않은 구성. 다른 화면에 다녀와도 남도록 화면 밖에 둔다(새로 고치면 사라진다).
 * basis는 시작할 때의 시간과 배치다. 그사이 수업이 바뀌었으면 차시가 겹치거나 빠지므로 쓰지 않는다. */
const drafts = new Map<string, { basis: string; steps: Draft[] }>();
let lastSubject = '';
/** 월 보기를 이 교과로 연다 */
export const rememberSubject = (s: string) => { lastSubject = s; };

const monthOf = (d: string, n: number) => { const [y, m] = d.split('-').map(Number), t = new Date(y, m - 1 + n, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };

export function MonthView({ v, setup, plans, tips, given, date, today, subjects, keep, setDate, seg, put, hush, rewrite, updatePlan, undo, openPlan, openLesson }: P) {
  const [subject, setSubject] = useState(() => (subjects.includes(lastSubject) ? lastSubject : subjects[0]));
  const [sel, setSel] = useState(-1);
  /** 고치고 있는 단원. 'new'는 새 단원 */
  const [edit, setEdit] = useState('');
  const [, redraw] = useState(0);
  const root = useRef<HTMLDivElement>(null), tools = useRef<HTMLDivElement>(null);
  const ym = date.slice(0, 7), month = Number(ym.slice(5));
  const plan = plans.find((p) => p.subject?.trim() === subject), books = plan?.books ?? [];
  const tip = tips.get(subject), all = tip?.all ?? [], open = tip?.open ?? [], done = tip?.done ?? {}, missing = tip?.missing ?? [];

  const id = nameFor(`${plan?.id}|${ym}`);
  const saved: Draft = tip?.draft ?? { books: [], g: [], out: {} };
  const basis = JSON.stringify([open, saved, books.map((b) => [...placedOf(v, b.id, open)])]), draft = drafts.get(id), stale = !!draft && draft.basis !== basis, steps = draft && !stale ? draft.steps : [];
  const d = steps[steps.length - 1] ?? saved;
  /** 이 교과의 수업이 있는 다음 달. 없으면 넘길 곳이 없다 */
  const nextMonth = Number(v.slots.find((x) => x.d.slice(0, 7) > ym && x.subject === subject)?.d.slice(5, 7) ?? 0);
  /** 차시를 다룬 뒤 키보드 초점을 그 자리의 차시로 돌려 준다 */
  const refocus = (i: number) => setTimeout(() => { if (document.activeElement === document.body) [...(root.current?.querySelectorAll<HTMLElement>('[data-i]') ?? [])].filter((e) => Number(e.dataset.i) <= i).pop()?.focus({ preventScroll: true }); });
  const change = (next: Draft) => { drafts.set(id, { basis, steps: [...steps, next] }); if (sel >= 0) refocus(sel); setSel(-1); redraw((n) => n + 1); };
  const drop = () => { drafts.delete(id); setSel(-1); redraw((n) => n + 1); };
  const back = () => { if (steps.length > 1) drafts.set(id, { basis, steps: steps.slice(0, -1) }); else drafts.delete(id); setSel(-1); redraw((n) => n + 1); };
  const go = (n: number) => { setSel(-1); setDate(`${monthOf(date, n)}-01`); };
  const pick = (s: string) => { lastSubject = s; setSubject(s); setSel(-1); setEdit(''); };

  const unitNames = plan ? [...new Set(SEMESTERS.flatMap((s) => plan.blocks[s].flatMap((r) => r.unit.split('\n').map((x) => x.trim()))))].filter(Boolean) : [];
  const bookOf = (u: string) => books.find((b) => b.id === u);
  const mine = books.filter((b) => d.books.includes(b.id));
  const used = d.g.filter(Boolean).length, over = d.g.length - open.length, kept = all.length - open.length;
  const total = mine.reduce((n, b) => n + b.items.length, 0), elsewhere = mine.reduce((n, b) => n + placedOf(v, b.id, all).size, 0);
  /** 아직 놓지 않은 차시. 이 달 첫 차시보다 앞의 것은 앞 수업에서 한 것(할 것)으로 본다 */
  const rest = plan ? leftOf(v, plan, d, open) : [], first = new Map(mine.map((b) => [b.id, Math.min(...(tip?.draft.g ?? []).flatMap((x) => (x?.u === b.id ? x.n : [])))]));
  const early = tip && !tip.tidy ? rest.filter((x) => x.n[0] < first.get(x.u)!) : [], left = rest.filter((x) => !early.includes(x));
  const outs = mine.flatMap((b) => (d.out[b.id] ?? []).map((n) => ({ u: b.id, n: [n] })));
  const one = (g: Group) => { const t = textOf(bookOf(g.u), g.n); return t || '활동을 적지 않은 차시'; };

  const splice = (i: number, count: number, ...add: Group[]) => { const g = [...d.g]; g.splice(i, count, ...add); return g; };
  const cur = sel >= 0 ? d.g[sel] : null, after = sel >= 0 ? d.g[sel + 1] : null;
  /** 빼기. 복사해 둔 같은 차시가 다른 칸에 있으면 뺀 차시로 적지 않는다 */
  const takeOut = () => {
    const g = splice(sel, 1), used = new Set([...g.flatMap((x) => (x?.u === cur!.u ? x.n : [])), ...placedOf(v, cur!.u, open)]);
    change({ ...d, g, out: { ...d.out, [cur!.u]: [...new Set([...(d.out[cur!.u] ?? []), ...cur!.n.filter((n) => !used.has(n))])].sort((a, b) => a - b) } });
  };
  const save = () => {
    // 여유 시간으로 남는 칸에 글이 있으면(연간계획의 활동 등) 비우기 전에 묻는다
    const wipe = open.filter((k, i) => !d.g[i] && at(v, k)!.t).length;
    if (wipe && !confirm(`여유 시간 ${wipe}칸에 있던 글을 비우고 넣을까요?`)) return;
    // 쓰지 않기로 한 단원은 지난 수업에도 적지 않는다
    const mineDone = Object.fromEntries(Object.entries(done).filter(([, x]) => d.books.includes(x.u)));
    const patch = saveMonth(v, plan!, ym, all, open, d, mineDone);
    // 지도서 자료에서 온 단원은 쓰기 시작할 때 계획에 적는다
    const used = new Set(d.books);
    updatePlan(plan!.id, (p) => (books.every((b) => !used.has(b.id) || p.books?.some((x) => x.id === b.id)) ? p : { ...p, books: books.filter((b) => used.has(b.id) || p.books?.some((x) => x.id === b.id)) }));
    drop(); put(`${month}월 ${subject} 수업에 넣었어요.`, patch);
  };
  const keepBook = (made: Book, to: Map<number, number>) => {
    const was = books.find((x) => x.id === made.id), b: Book = was && !unitNames.includes(made.name) && unitNames.includes(planName(was)) ? { ...made, as: planName(was) } : made, isNew = !was, gone = was?.items.map((_, i) => i + 1).filter((n) => !to.has(n)) ?? [];
    if (gone.length && !confirm(`${numText(gone)}를 목록에서 지울까요?\n\n앞으로 할 수업에서도 빠지고, 되돌릴 수 없어요.`)) return;
    updatePlan(plan!.id, (p) => ({ ...p, books: p.books?.some((x) => x.id === b.id) ? p.books.map((x) => (x.id === b.id ? b : x)) : [...(p.books ?? []), b] }));
    if (!isNew) { dropAll(); rewrite('단원을 고쳤어요.', rebook(v, b.id, b, to, today, keep)); }
    setEdit(''); setSel(-1);
  };
  /** 단원이 바뀌면 하던 구성의 번호가 맞지 않으므로 처음부터 다시 짠다 */
  const dropAll = () => { for (const p of [...drafts.keys()]) if (p.startsWith(nameFor(`${plan!.id}|`))) drafts.delete(p); };
  const removeBook = (b: Book) => {
    if (!confirm(`‘${b.name}’ 단원을 지울까요?\n\n이미 넣은 수업의 글은 남지만, 몇 차시인지는 보이지 않아요. 되돌릴 수 없어요.`)) return;
    updatePlan(plan!.id, (p) => ({ ...p, books: p.books?.filter((x) => x.id !== b.id) }));
    dropAll(); rewrite('단원을 지웠어요.', rebook(v, b.id, null, new Map(), today, keep));
    setEdit('');
  };
  useEffect(() => {
    if (edit) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).matches('input:not([type=checkbox]), textarea, select')) return;
      if (e.key === 'Escape' && sel >= 0) { refocus(sel); setSel(-1); }
      else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && (steps.length || undo)) { e.preventDefault(); if (steps.length) back(); else undo!(); }
    };
    const away = (e: MouseEvent) => { if (sel >= 0 && !(e.target as Element).closest('.bd-block, .bd-tools')) setSel(-1); };
    document.addEventListener('keydown', key); document.addEventListener('click', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', away); };
  });

  useLayoutEffect(() => {
    const el = root.current?.querySelector('.bd-block.sel'), t = tools.current;
    if (!el || !t || getComputedStyle(t).position === 'fixed') return;
    const r = el.getBoundingClientRect(), o = root.current!.getBoundingClientRect();
    t.style.left = `${Math.max(0, Math.min(r.left - o.left, o.width - t.offsetWidth))}px`;
    t.style.top = `${r.bottom - o.top + 6}px`;
  });

  // ── 달력 ──
  const weeks: string[][] = [];
  const day1 = `${ym}-01`, end = addDays(`${monthOf(date, 1)}-01`, -1);
  for (let m = addDays(day1, -((toDate(day1).getDay() + 6) % 7)); m <= end; m = addDays(m, 7)) {
    const w = Array.from({ length: 5 }, (_, i) => addDays(m, i));
    if (w.some((x) => x.startsWith(ym))) weeks.push(w);
  }
  const card = (k: string) => {
    const i = open.indexOf(k), where = <small>{Number(k.slice(8, 10))}일 {k.slice(11)}교시</small>;
    if (i < 0) {
      const b = at(v, k)!, known = b.n && bookOf(b.u ?? '');
      return <button key={k} className="bd-block mo-kept" onClick={() => openLesson(k)} aria-label={`${Number(k.slice(8, 10))}일 ${k.slice(11)}교시 ${b.t || subject} 수업 열기`}><em><b>{known ? numText(b.n!) : '그대로 둠'}</b>{where}</em><span>{b.t}</span></button>;
    }
    const g = d.g[i];
    if (!g) return <div key={k} className="bd-block free mo-free">{where}<span>여유 시간{at(v, k)!.t && ` (지금 ${at(v, k)!.t})`}</span></div>;
    return (
      <button key={k} className={`bd-block${g.n.length > 1 ? ' mo-two' : ''}${sel === i ? ' sel' : ''}`} data-i={i} aria-expanded={sel === i} onClick={(e) => { hush(); setSel(sel === i ? -1 : i); if (!e.detail) setTimeout(() => tools.current?.querySelector('button')?.focus()); }}>
        <em><b>{numText(g.n)}</b>{where}</em><span>{textOf(bookOf(g.u), g.n)}</span>
      </button>
    );
  };
  const isMine = (b: Book) => saved.books.includes(b.id) || d.books.includes(b.id);
  const bookRow = (b: Book) => <div key={b.id}><label><input type="checkbox" checked={d.books.includes(b.id)} disabled={!open.length} onChange={() => change(toggle(v, plan!, d, open, b.id, tip && !tip.tidy ? tip.draft.g : []))} />{b.name}<small>{b.items.length}차시</small></label><button className="link small" aria-label={`${b.name} 고치기`} onClick={() => setEdit(b.id)}>고치기</button></div>;
  const dayOf = (day: string) => all.filter((k) => k.startsWith(day));
  const offName = (day: string) => { const x = dayInfo(setup.calendar, day); return x.name || (x.kind === 'vacation' ? '방학' : ''); };

  const list = (title: string, gs: Group[], empty: string, all_: string) => (
    <section>
      <h2>{title}</h2>
      {gs.length ? (
        <ul className="mo-list">{gs.map((g) => <li key={g.u + g.n[0]}><div><small>{mine.length > 1 && `${bookOf(g.u)?.name} `}{numText(g.n)}</small>{one(g)}</div><button className="link small" aria-label={`${numText(g.n)} 되넣기`} onClick={() => change(putBack(plan!, d, g.u, g.n[0]))}>되넣기</button></li>)}</ul>
      ) : <p className="mc-hint">{empty}</p>}
      {gs.length > 1 && <button className="link small" onClick={() => change(gs.reduce((x, g) => putBack(plan!, x, g.u, g.n[0]), d))}>{all_}</button>}
    </section>
  );

  return (
    <div className="bd mo" ref={root}>
      <div className="cal-head">
        <div className="cal-head-main">
          <h1 className="cal-head-title"><small>{ym.slice(0, 4)}년</small>{month}월 수업 정리</h1>
          <div className="bd-nav">
            <button className="mc-btn tiny" onClick={() => go(-1)}>이전 달</button>
            <button className="mc-btn tiny" disabled={ym === today.slice(0, 7)} onClick={() => { setSel(-1); setDate(today); }}>이번 달</button>
            <button className="mc-btn tiny" onClick={() => go(1)}>다음 달</button>
            <button className="mc-btn tiny" disabled={!steps.length && !undo} onClick={() => (steps.length ? back() : undo!())}>되돌리기</button>
          </div>
        </div>
        {seg}
      </div>

      <div className="mo-subjects" role="group" aria-label="교과">
        {subjects.map((s) => <button key={s} className={s === subject ? 'on' : ''} aria-pressed={s === subject} onClick={() => pick(s)}>{s}{chip(tips.get(s))}</button>)}
      </div>

      {!plan ? (
        <section className="mc-section mc-empty"><p>{subject} 연간계획을 만들면 교과서 단원을 넣을 수 있어요.</p><button className="mc-btn primary" onClick={() => openPlan(null)}>계획 만들기</button></section>
      ) : edit || (!books.length && !missing.length) ? (
        <BookForm key={edit} book={bookOf(edit)} fresh={edit.startsWith('new:') ? edit.slice(4) : ''} names={unitNames.filter((x) => !books.some((b) => planName(b) === x))} idOf={(name) => bookId(plan, name)}
          save={keepBook} remove={given.has(edit) ? undefined : removeBook} close={books.length || missing.length ? () => setEdit('') : undefined} />
      ) : (
        <>
          {missing.length > 0 && open.length > 0 && (
            <section className="mo-tip">
              <h2>지도서 차시 수</h2>
              <p>{month}월에 {subject} 수업을 {all.length}시간 할 수 있어요. 지도서에 몇 차시로 되어 있는지 넣으면 몇 차시로 다시 짤지 제안해요.</p>
              {missing.map((n) => <CountForm key={n} name={n} save={(size) => keepBook({ id: bookId(plan, n), name: n, items: itemsFor(plan, n, size) }, new Map())} list={() => setEdit(`new:${n}`)} />)}
            </section>
          )}
          {tip && !tip.tidy && !missing.length && !steps.length && tip.to > 0 && (
            <section className="mo-tip">
              <h2>재구성 제안</h2>
              <p className="mo-big">교과서 {tip.from}차시 → <b>{tip.to}차시</b></p>
              <p>{month}월에 {subject} 수업을 {all.length}시간 할 수 있{open.length < all.length ? `고, 다시 짤 수 있는 수업은 내일부터 ${open.length}시간이에요` : '어요'}. {over > 0 ? '시간이 모자라 자리 없는 차시가 있어요.' : tip.from > tip.to ? '이웃한 차시를 합쳐 빠지는 내용 없이 줄였어요.' : tip.from < tip.to ? '시간이 남아 한 차시를 여러 시간 이어서 하도록 늘렸어요.' : '차시 수와 시간이 딱 맞아요.'}{tip.split && ` 단원 전체는 ${total}차시이고, 달마다 할 수 있는 시간에 맞춰 나눈 이번 달 몫이에요.`}{Object.keys(done).length > 0 && ` 지난 수업 ${Object.keys(done).length}시간은 앞 차시를 한 것으로 봤어요.`}</p>
              <div className="mo-acts"><button className="mc-btn primary" onClick={save}>제안대로 넣기</button><span className="mc-hint">바꾸려면 아래 차시를 누르세요.</span></div>
            </section>
          )}
          <section className="mo-sum">
            <div className="mo-books">
              <h2>이번 달 단원</h2>
              {books.filter(isMine).map(bookRow)}
              {books.some((b) => !isMine(b)) && <details><summary>다른 단원 {books.filter((b) => !isMine(b)).length}개</summary>{books.filter((b) => !isMine(b)).map(bookRow)}</details>}
              <button className="link small" onClick={() => setEdit('new')}>단원 넣기</button>
            </div>
            <dl>
              <div><dt>교과서</dt><dd>{total}차시</dd></div>
              {elsewhere > 0 && <div><dt>다른 달</dt><dd>{elsewhere}차시</dd></div>}
              <div><dt>가능한 수업</dt><dd>{all.length}시간</dd></div>
              <div><dt>지금 구성</dt><dd className={over > 0 ? 'over' : undefined} role="status">{over > 0 ? `${over}시간 넘침` : `${used + kept}시간`}</dd></div>
            </dl>
            <button className="mc-btn outline" disabled={!used || !open.length} onClick={() => change({ ...d, g: match(plan, d.g, open.length) })}>{kept ? '남은 ' : ''}{open.length}시간에 맞추기</button>
          </section>

          <div className="bd-grid">
            <div className="mo-scroll">
              <table className="mo-table">
                <thead><tr>{['월', '화', '수', '목', '금'].map((x) => <th key={x}>{x}</th>)}</tr></thead>
                <tbody>{weeks.map((w) => <tr key={w[0]}>{w.map((day) => {
                  const ks = day.startsWith(ym) ? dayOf(day) : [], off = !day.startsWith(ym) || dayInfo(setup.calendar, day).kind !== 'class';
                  return <td key={day} className={`${off ? 'off' : ''}${ks.length ? '' : ' none'}`}>{ks.length ? ks.map(card) : day.startsWith(ym) && <p>{Number(day.slice(8))}일 {off && offName(day)}</p>}</td>;
                })}</tr>)}</tbody>
              </table>
            </div>
            <aside className="bd-side">
              {over > 0 && <section><h2>자리 없는 차시</h2><p className="mc-hint">{d.g.slice(open.length).map((g) => g && `${mine.length > 1 ? `${bookOf(g.u)?.name} ` : ''}${numText(g.n)}`).filter(Boolean).join(', ')}</p><p className="mc-hint">그대로 넣으면 {nextMonth ? `${nextMonth}월로 넘어가요` : '수업하지 못한 차시로 남아요'}.</p></section>}
              {early.length > 0 && list('앞 차시', early, '', '모두 되넣기')}
              {list('뺀 차시', outs, '없음', '모두 되넣기')}
              {list(nextMonth ? `${nextMonth}월로 넘긴 차시` : '남은 차시', left, '없음', '모두 되넣기')}
              <section>
                <h2>수업에 넣기</h2>
                <p className="mc-hint">{!open.length ? '다시 짤 수 있는 수업이 없어요.' : '일·주 보기의 내일부터 수업이 이 구성으로 바뀌어요.'} 직접 고쳤거나 기획·자료·학생 기록이 있는 수업은 그대로 둬요.</p>
                <button className="mc-btn primary" disabled={!open.length || !d.books.length} onClick={save}>{month}월 수업에 넣기</button>
                {steps.length > 0 && <p className="mc-hint mo-unsaved">아직 넣지 않은 구성이에요. <button className="link small" onClick={drop}>구성 버리기</button></p>}
                {stale && <p className="mc-hint mo-unsaved">그사이 수업이 바뀌어 넣지 않은 구성을 처음부터 다시 열었어요.</p>}
                {!steps.length && open.length > 0 && isTidy(v, ym, subject) && <button className="link small" onClick={() => put(`${month}월 ${subject} 수업을 연간계획대로 되돌렸어요.`, untidy(v, ym, subject, open))}>연간계획대로 되돌리기</button>}
              </section>
            </aside>
          </div>
        </>
      )}

      {cur && plan && (
        <div className="bd-tools" role="toolbar" aria-label="차시 다루기" ref={tools}>
          {after?.u === cur.u && <button onClick={() => change({ ...d, g: splice(sel, 2, { u: cur.u, n: [...new Set([...cur.n, ...after.n])].sort((a, b) => a - b) }) })}>뒤와 합치기</button>}
          {cur.n.length > 1 && <button onClick={() => change({ ...d, g: splice(sel, 1, ...cur.n.map((n) => ({ u: cur.u, n: [n] }))) })}>나누기</button>}
          <button onClick={takeOut}>빼기</button>
          <button onClick={() => change({ ...d, g: d.g.filter((g, i) => i < sel || g?.u !== cur.u) })}>{nextMonth ? `여기부터 ${nextMonth}월로` : '여기부터 남기기'}</button>
        </div>
      )}
    </div>
  );
}

/** 교과 단추에 붙는 제안: 30→21, 정리한 달은 21차시 */
const chip = (t?: Proposal) => (!t || !t.open.length ? null : t.tidy ? <small>{t.to}차시</small> : t.to && !t.missing.length ? <small>{t.from}→{t.to}</small> : null);

/** 지도서의 차시 수 하나만 묻는다 */
function CountForm({ name, save, list }: { name: string; save: (n: number) => void; list: () => void }) {
  const [n, setN] = useState(''), size = Math.min(MAX_ITEMS, Number(n) || 0);
  return (
    <form className="mo-ask" onSubmit={(e) => { e.preventDefault(); if (size) save(size); }}>
      <label><b>{name}</b><input inputMode="numeric" maxLength={3} value={n} placeholder="30" onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} />차시</label>
      <button className="mc-btn primary" disabled={!size}>제안 받기</button>
      <button type="button" className="link small" onClick={list}>차시 목록 넣기</button>
    </form>
  );
}

/** 단원 하나의 이름과 차시 목록 */
function BookForm({ book, fresh, names, idOf, save, remove, close }: { book?: Book; fresh: string; names: string[]; idOf: (name: string) => string; save: (b: Book, to: Map<number, number>) => void; remove?: (b: Book) => void; close?: () => void }) {
  const [name, setName] = useState(book?.name ?? fresh);
  const [text, setText] = useState(() => (book?.items.some(Boolean) ? book.items.map((x, i) => `${i + 1}차시 ${x}`).join('\n') : ''));
  const [count, setCount] = useState(book ? String(book.items.length) : '');
  const lines = parseLines(text), items = lines.map((x) => x.t), size = Math.min(MAX_ITEMS, Math.max(items.length, Number(count) || 0));
  return (
    <section className="mc-section mo-form">
      <h2>{book ? '단원 고치기' : '교과서 단원 넣기'}</h2>
      <label>단원 이름<input value={name} maxLength={80} list="mo-units" placeholder="예: 1. 단원 이름" onChange={(e) => setName(e.target.value)} /></label>
      <datalist id="mo-units">{names.map((x) => <option key={x} value={x} />)}</datalist>
      <label>차시 목록<textarea rows={10} value={text} maxLength={8000} placeholder={'한 줄에 한 차시씩 붙여 넣어요.\n1차시 활동 이름\n2~3차시 활동 이름'} onChange={(e) => {
        // 차시 수를 따로 크게 적어 두었으면 줄이지 않는다
        const n = parseLines(e.target.value).length, own = Number(count) > lines.length;
        setText(e.target.value); setCount(own ? String(Math.max(Number(count), n)) : n ? String(n) : '');
      }} /></label>
      <label className="mo-count">전체 차시 수<input inputMode="numeric" value={count} maxLength={3} placeholder="30" onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} /></label>
      <p className="mc-hint">활동 이름을 모르면 차시 수만 적어도 돼요. ‘2~3차시’처럼 묶인 줄은 두 차시로 세요. 한 단원은 {MAX_ITEMS}차시까지예요.</p>
      <div className="mo-acts">
        <button className="mc-btn primary" disabled={!name.trim() || !size} onClick={() => { const all = Array.from({ length: size }, (_, i) => lines[i] ?? { t: '' }); save({ id: book?.id ?? idOf(name.trim()), name: name.trim(), items: all.map((x) => x.t) }, renumbered(book?.items ?? [], all)); }}>{size ? `${size}차시 저장` : '저장'}</button>
        {close && <button className="mc-btn outline" onClick={close}>그만두기</button>}
        {book && remove && <button className="link small" onClick={() => remove(book)}>단원 지우기</button>}
      </div>
    </section>
  );
}
