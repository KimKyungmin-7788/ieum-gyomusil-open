// 내교실 홈: 하루나 한 주의 수업 블록을 보고 옮기고 복사하고 지운다. 계산은 board.ts
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { nameFor } from './account';
import { apply, at, baseOf, canPush, copyOf, move, outdated, pull, push, settle, slotsOf, strays, undoOf, write as writeBlock, type Block, type Board, type Patch, type View } from './board';
import { loadLessons, type Index, type Standard } from './data';
import { hasMaterial, hasPlan, rowFor } from './lesson';
import { LessonPage } from './LessonPage';
import { needsBackup, type Log } from './records';
import { nextClassDay, termFor, weekOf } from './home';
import { MonthView, rememberSubject } from './MonthView';
import { lessonItems, lostIn, numText, propose, replan, stepsOf, unitsOf, withUnits, type Step } from './month';
import type { Plan } from './plan';
import { addDays, dayInfo, iso, newId, subjectsOf, toDate, type Setup } from './setup';

interface P {
  /** 교육과정 자료. 불러오지 못했으면 null */
  ix: Index | null;
  setup: Setup; plans: Plan[]; stdMap: Map<string, Standard>; board: Board; update: (f: (b: Board) => Board) => void;
  updatePlan: (id: string, f: (p: Plan) => Plan) => void;
  openPlan: (id: string | null) => void; go: (menu: string) => void;
  /** 학생 기록. 기기 잠금을 켜지 않았으면 null */
  log: Log | null;
}
type Hold = { mode: 'move'; from: string; block: Block } | { mode: 'copy'; block: Block };
type Mode = 'day' | 'week' | 'month';
interface Note { msg: string; pull?: { k: string; subject: string } }

const VIEW = 'myclass-home-view';
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const dow = (d: string) => '일월화수목금토'[toDate(d).getDay()];
const sameAs = (b: Block | null) => JSON.stringify(b && [b.id, b.s, b.t, b.l, b.u, b.n]);
const nameOf = (b: Block) => [b.s, b.t].filter(Boolean).join(' ');

const PHONE = '(max-width: 767px)';
const usePhone = () => {
  const [on, set] = useState(() => matchMedia(PHONE).matches);
  useEffect(() => { const m = matchMedia(PHONE), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return on;
};

/** 연간계획에 적힌 단원의 지도서 차시. 자료에 차시가 있을 때만 나온다 */
const useUnits = (ix: Index | null, plans: Plan[]) => {
  const [items, setItems] = useState<Record<string, string[]>>({});
  const units = useMemo(() => new Map((ix ? plans : []).map((p) => [p.id, unitsOf(p, ix!)])), [ix, plans]);
  const need = [...new Map([...units.values()].flat().map((u) => [u.unitId, u])).values()];
  useEffect(() => {
    for (const u of need) if (!items[u.unitId]) (ix!.noLessons ? Promise.resolve([]) : loadLessons(u.unitId).catch(() => [])).then((l) => setItems((o) => ({ ...o, [u.unitId]: lessonItems(u, l) })));
  }, [need.map((u) => u.unitId).join()]);
  return useMemo(() => plans.map((p) => withUnits(p, (units.get(p.id) ?? []).map((unit) => ({ unit, items: items[unit.unitId] ?? [] })))), [plans, units, items]);
};

export function HomePage({ ix, setup, plans, stdMap, board, update, updatePlan, openPlan, go, log }: P) {
  const today = iso(new Date());
  const [mode, setMode] = useState<Mode>(() => (['week', 'month'] as const).find((m) => m === localStorage.getItem(nameFor(VIEW))) ?? 'day');
  const [date, setDate] = useState(today);
  const [sel, setSel] = useState('');
  const [edit, setEdit] = useState('');
  const [hold, setHold] = useState<Hold | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [past, setPast] = useState<{ back: Patch; wrote: Record<string, string> }[]>([]);
  const [over, setOver] = useState('');
  const [days, setDays] = useState<Record<string, boolean>>({});
  /** 열어 둔 수업의 블록 번호 */
  const [lesson, setLesson] = useState('');
  const drag = useRef('');
  /** 다른 차시로 넘어갈 때만 새 화면으로 연다(저장하며 번호가 바뀌어도 쓰던 화면을 둔다) */
  const lessonKey = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const phone = usePhone();

  const slots = useMemo(() => slotsOf(setup), [setup.calendar, setup.timetable]);
  const base = useMemo(() => baseOf(slots, plans), [slots, plans]);
  const open = useMemo(() => new Set(slots.map((x) => x.k)), [slots]);
  const v: View = { board, base, slots };
  const steps = useMemo(() => stepsOf({ board, base, slots }, plans), [board, base, slots, plans]);
  const cal = setup.calendar, term = termFor(cal, today), left = strays(v, today), stale = outdated(v, today).length;
  const week = weekOf(date), periods = Array.from({ length: setup.timetable.periods }, (_, i) => i + 1);

  const logged = useMemo(() => { const m = new Map<string, number>(); for (const r of log?.recs ?? []) if (r.blockId) m.set(r.blockId, (m.get(r.blockId) ?? 0) + 1); return m; }, [log?.recs]);
  /** 월별 수업 정리에서 그대로 둘 수업 */
  const fixed = (b: Block) => !!b.l || !!b.m || logged.has(b.id);
  const given = useMemo(() => new Set(ix?.units.map((u) => u.unitId)), [ix]);
  const full = useUnits(ix, plans), ym = date.slice(0, 7);
  /** 이 달의 교과마다 몇 차시를 몇 차시로 다시 짜면 좋을지 */
  const tips = useMemo(() => new Map(subjectsOf(setup).flatMap((s) => { const p = full.find((x) => x.subject?.trim() === s); return p ? [[s, propose({ board, base, slots }, p, ym, today, fixed)] as const] : []; })), [full, board, base, slots, ym, today, logged, setup]);
  /** 학생 기록이 있는 수업을 지우거나 덮기 전에 묻는다 */
  const sure = (b: Block | null, what: string) => { const n = b ? logged.get(b.id) : 0; return !n || confirm(`이 수업에 학생 기록이 ${n}개 있어요. ${what}까요?\n\n기록은 지워지지 않고 ‘학생 기록’에 쓴 날짜로 남아요.`); };

  const planOf = (s: string) => plans.find((p) => p.subject?.trim() === s);

  // ── 하는 일 ──
  /** 단추 줄이나 쓰는 칸이 사라져 초점을 잃었으면 그 칸으로 돌려 준다(키보드로 쓰는 사람) */
  const refocus = (k: string) => setTimeout(() => { if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>(`[data-k="${k}"] button`)?.focus({ preventScroll: true }); });
  /** whole: 한 달이나 학기를 통째로 다시 놓을 때. 손대지 않은 다른 달은 연간계획을 계속 따르도록 굳히지 않는다. */
  const act = (msg: string, patch: Patch, more?: Note['pull'], whole = false) => {
    const settled = whole ? board : settle(v, patch);
    const next = apply(settled, patch), keys = Object.keys(patch);
    setPast((h) => [...h.slice(-29), { back: undoOf(settled, patch), wrote: Object.fromEntries(keys.map((k) => [k, sameAs(at({ ...v, board: next }, k))])) }]);
    update(() => next);
    setSel(''); setNote({ msg, pull: more }); refocus(more?.k ?? keys.filter((k) => patch[k]).pop() ?? keys[0]);
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast(past.slice(0, -1)); setSel(''); setHold(null);
    // 그사이 다른 컴퓨터에서 바뀐 칸이 있으면 그쪽 작업을 지우게 되므로 되돌리지 않는다
    if (Object.entries(last.wrote).some(([k, x]) => sameAs(at(v, k)) !== x)) return setNote({ msg: '다른 컴퓨터에서 바뀐 칸이라 되돌리지 않았어요.' });
    update((b) => apply(b, last.back));
    setNote({ msg: '되돌렸어요.' }); refocus(Object.keys(last.wrote)[0]);
  };
  const reset = () => {
    const patch = replan(v, plans, today, (b) => !!b.l || logged.has(b.id));
    const lost = lostIn(v, patch);
    if (!Object.keys(patch).length) return setNote({ msg: '이미 연간계획대로 놓여 있어요.' });
    if (confirm('내일부터의 수업을 지금 시간표와 연간계획대로 다시 놓을까요?\n\n옮기거나 고친 수업은 처음 자리로 돌아가요. 월 보기에서 정리한 차시는 차례대로 다시 놓아요. 직접 쓴 글과 기획·자료·학생 기록이 있는 수업은 그대로 남아요.')) act(lost ? `다시 놓았어요. 차시 ${lost}개는 시간이 없어 놓지 못했으니 월 보기에서 넣어 주세요.` : '연간계획대로 다시 놓았어요.', patch, undefined, true);
  };
  const openLesson = (k: string) => { setLesson(at(v, k)!.id); setSel(''); setNote(null); };
  const saveLesson = (id: string, k: string, next: Block) => {
    update((old) => { const w = { ...v, board: old }, patch = writeBlock(w, k, id, next); return apply(settle(w, patch), patch); });
    setPast([]);
  };
  const doMove = (from: string, to: string) => { if (from !== to) act(at(v, to) ? '두 수업의 자리를 바꿨어요.' : '수업을 옮겼어요.', move(v, from, to)); };
  const paste = (k: string, b: Block) => sure(at(v, k), '덮을') && act('붙여 넣었어요.', { [k]: copyOf(b) });
  const take = (how: Hold['mode'], k: string) => { const block = at(v, k)!; setHold(how === 'move' ? { mode: how, from: k, block } : { mode: how, block }); setSel(''); setNote(null); };
  const remove = (k: string) => { const b = at(v, k)!; if (sure(b, '지울')) act('지웠어요.', { [k]: null }, b.s && open.has(k) ? { k, subject: b.s } : undefined); };
  const write = (k: string) => { setEdit(k); setSel(''); };
  const keep = (k: string, value: string) => {
    if (edit !== k) return;
    setEdit(''); refocus(k);
    const t = value.trim(), old = at(v, k);
    if (t === (old?.t ?? '')) return;
    act(t || old?.s ? '글을 적었어요.' : '지웠어요.', { [k]: old?.s || t ? { ...(old ?? { id: newId() }), t, ...(old?.s && !old.r && { r: rowFor(planOf(old.s), slots.find((x) => x.k === k)?.term ?? -1, k, old)?.id }), m: Math.max(Date.now(), (old?.m ?? 0) + 1) } : null });
  };
  const tap = (k: string) => {
    if (hold?.mode === 'move') {
      setHold(null);
      if (at(v, hold.from)?.id === hold.block.id) doMove(hold.from, k); else setNote({ msg: '옮기려던 수업의 자리가 바뀌었어요. 다시 골라 주세요.' });
    }
    else if (hold) { if (open.has(k)) paste(k, hold.block); }
    else if (!at(v, k)) write(k);
    else { setSel(sel === k ? '' : k); setNote(null); }
  };
  const show = (m: Mode) => {
    // 다른 달을 보다가 주나 일로 가면 그 달의 첫 수업일을 연다
    if (mode === 'month' && m !== 'month') setDate(date.slice(0, 7) === today.slice(0, 7) ? today : slots.find((x) => x.d.startsWith(date.slice(0, 7)))?.d ?? date);
    setMode(m); setSel(''); setHold(null); setNote(null); localStorage.setItem(nameFor(VIEW), m);
  };
  const step = (n: number) => {
    let d = addDays(date, mode === 'week' ? 7 * n : n);
    while (mode === 'day' && toDate(d).getDay() % 6 === 0) d = addDays(d, n);
    setDate(d); setSel('');
  };

  // ── 단추 줄 자리, 알림, 키보드 ──
  useLayoutEffect(() => {
    const el = root.current?.querySelector('.bd-block.sel'), t = tools.current;
    if (!el || !t || phone) return;
    const r = el.getBoundingClientRect(), o = root.current!.getBoundingClientRect();
    t.style.left = `${Math.max(0, Math.min(r.left - o.left, o.width - t.offsetWidth))}px`;
    t.style.top = `${r.bottom - o.top + 6}px`;
  });
  useEffect(() => { if (sel) tools.current?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 10_000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (lesson || mode === 'month') return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).matches('input, textarea, select')) return;
      const m = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (e.key === 'Escape') { setSel(''); setHold(null); }
      else if (m && !e.shiftKey && k === 'z' && past.length) { e.preventDefault(); undo(); }
      else if (sel && m && k === 'c') { e.preventDefault(); take('copy', sel); }
      else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); remove(sel); }
    };
    const away = (e: MouseEvent) => { if (sel && !(e.target as Element).closest('.bd-block, .bd-tools')) setSel(''); };
    document.addEventListener('keydown', key); document.addEventListener('click', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', away); };
  });

  // ── 끌어 옮기기: Option(윈도우는 Ctrl)을 누른 채 놓으면 복사한다 ──
  const drop = (e: DragEvent, k: string) => {
    e.preventDefault();
    const from = drag.current; drag.current = ''; setOver(''); setHold(null);
    if (!from || from === k) return;
    if (e.altKey || e.ctrlKey) paste(k, at(v, from)!); else doMove(from, k);
  };

  if (!slots.some((x) => x.subject) && !subjectsOf(setup).length) {
    return (
      <main className="mc-main step setup">
        <h1>홈</h1>
        <section className="mc-section mc-empty">
          <p>시간표를 넣으면 날마다 할 수업이 나와요.</p>
          <button className="mc-btn primary" onClick={() => go('timetable')}>시간표 넣기</button>
        </section>
      </main>
    );
  }

  if (lesson) return <LessonPage key={lessonKey.current} view={v} id={lesson} setup={setup} plans={plans} stdMap={stdMap} save={saveLesson} log={log} go={go} open={(k) => { lessonKey.current++; openLesson(k); }} close={() => setLesson('')} openPlan={openPlan} />;

  const cell = (k: string) => {
    const b = at(v, k), step = steps.get(k), where = `${md(k)} ${open.has(k) ? `${k.slice(11)}교시` : '자리 없음'}`;
    if (edit === k) return <div className="bd-cell"><Writer value={b?.t ?? ''} label={`${where} 내용 쓰기`} done={(t) => keep(k, t)} cancel={() => { setEdit(''); refocus(k); }} /></div>;
    return (
      <div className={`bd-cell${over === k ? ' over' : ''}`} data-k={k}
        onDragOver={(e) => { if (!drag.current || !open.has(k)) return; e.preventDefault(); e.dataTransfer.dropEffect = e.altKey || e.ctrlKey ? 'copy' : 'move'; if (over !== k) setOver(k); }}
        onDrop={(e) => drop(e, k)}>
        {b ? (
          <button className={`bd-block${b.s ? '' : ' memo'}${sel === k ? ' sel' : ''}`} aria-label={`${where} ${nameOf(b)}${step ? `, ${step.unit} ${step.total}차시 가운데 ${step.i}번째` : ''}`} aria-expanded={sel === k} draggable
            onClick={(e) => { tap(k); if (!e.detail) setTimeout(() => tools.current?.querySelector('button')?.focus()); }}
            onDoubleClick={() => { if (b.s && !hold) openLesson(k); }}
            onDragStart={(e) => { drag.current = k; e.dataTransfer.setData('text/plain', nameOf(b)); e.dataTransfer.effectAllowed = 'copyMove'; setSel(''); setNote(null); }}
            onDragEnd={() => { drag.current = ''; setOver(''); }}>
            {b.s && <em>{step && <b className="bd-prog">{step.i}/{step.total}차시</b>}{b.s}{hasPlan(b) && <i>기획</i>}{hasMaterial(b) && <i>자료</i>}{logged.has(b.id) && <i>기록</i>}</em>}
            <span>{b.t || (b.n && `교과서 ${numText(b.n)}`)}</span>
          </button>
        ) : <button className="bd-block free" aria-label={`${where} 공강`} onClick={() => tap(k)}>{hold ? (hold.mode === 'move' ? '여기로' : '붙여넣기') : '공강'}</button>}
      </div>
    );
  };
  const rows = (d: string) => periods.map((p) => <div key={p} className="bd-row"><span>{p}교시</span>{cell(`${d}-${p}`)}</div>);
  /** 수업이 없는 날에 보일 글 */
  const offName = (d: string) => { const x = dayInfo(cal, d); return x.name || (x.kind === 'weekend' ? '주말' : x.kind === 'vacation' ? '방학' : '수업 없음'); };
  const isOpen = (d: string) => dayInfo(cal, d).kind === 'class';
  const next = nextClassDay(cal, date);

  const selected = sel ? at(v, sel) : null;
  const now = mode === 'day' ? date === today : week.includes(today) || week[4] === addDays(today, -1) || week[4] === addDays(today, -2);
  const future = slots.filter((x) => x.d >= today && x.term === term);

  const seg = (
    <div className="seg" role="group" aria-label="보기">
      {([['day', '일'], ['week', '주'], ['month', '월']] as const).map(([m, name]) => <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => show(m)}>{name}</button>)}
    </div>
  );
  /** 보이는 날들에 하는 단원과 그 가운데 몇 차시인지 */
  const runs = [...(mode === 'day' ? [date] : week).flatMap((d) => periods.flatMap((p) => steps.get(`${d}-${p}`) ?? [])).reduce((m, x) => m.set(x.key, [...(m.get(x.key) ?? []), x]), new Map<string, Step[]>()).values()];
  const strip = runs.length > 0 && (
    <section className="bd-units" aria-label={mode === 'day' ? '오늘 하는 단원' : '이번 주 단원'}>
      {runs.map((xs) => { const { key, subject, unit, total } = xs[0], a = xs[0].i, z = xs[xs.length - 1].i; return (
        <div key={key}>
          <small>{subject}</small><b title={unit}>{unit}</b>
          <div className="bd-bar" aria-hidden="true"><i style={{ width: `${((a - 1) / total) * 100}%` }} /><i style={{ width: `${((z - a + 1) / total) * 100}%` }} /></div>
          <p><span>{mode === 'day' ? '' : '이번 주 '}{a === z ? a : `${a}~${z}`}차시</span><span>전체 {total}차시</span></p>
        </div>
      ); })}
    </section>
  );

  const wants = [...tips].filter(([, t]) => !t.tidy && !t.missing.length && t.open.length > 0 && t.to > 0 && t.from !== t.to), asks = [...tips].filter(([, t]) => t.open.length > 0 && t.missing.length > 0);
  const advice = (wants.length > 0 || asks.length > 0) && (
    <section className="bd-ask">
      <h2>{Number(ym.slice(5))}월 재구성 제안</h2>
      <p>{wants.map(([s, t]) => <span key={s}><b>{s}</b> {t.from} → {t.to}차시</span>)}{asks.length > 0 && <span>{asks.map(([s]) => s).join(', ')}: 지도서 차시 수가 필요해요</span>}</p>
      <button className="mc-btn outline" onClick={() => { rememberSubject((wants[0] ?? asks[0])[0]); show('month'); }}>제안 보기</button>
    </section>
  );

  return (
    <main className="mc-main wide bd-main">
      {mode === 'month' ? (
        <MonthView v={v} setup={setup} plans={full} tips={tips} given={given} date={date} today={today} subjects={subjectsOf(setup)} seg={seg} setDate={setDate}
          keep={fixed} put={(msg, patch) => act(msg, patch, undefined, true)} hush={() => setNote(null)}
          rewrite={(msg, patch) => { update((b) => apply(b, patch)); setPast([]); setNote({ msg }); }} updatePlan={updatePlan}
          undo={past.length ? undo : undefined} openPlan={openPlan} openLesson={openLesson} />
      ) : <div className={`bd${hold ? ' holding' : ''}`} ref={root}>
        <div className="cal-head">
          <div className="cal-head-main">
            <h1 className="cal-head-title"><small>{(mode === 'day' ? date : week[0]).slice(0, 4)}년</small>{mode === 'day'
              ? `${md(date)} ${dow(date)}요일`
              : `${md(week[0])} ~ ${week[0].slice(5, 7) === week[4].slice(5, 7) ? `${Number(week[4].slice(8))}일` : md(week[4])}`}</h1>
            <div className="bd-nav">
              <button className="mc-btn tiny" onClick={() => step(-1)}>{mode === 'day' ? '이전 날' : '이전 주'}</button>
              <button className="mc-btn tiny" disabled={now} onClick={() => { setDate(today); setSel(''); }}>오늘</button>
              <button className="mc-btn tiny" onClick={() => step(1)}>{mode === 'day' ? '다음 날' : '다음 주'}</button>
              <button className="mc-btn tiny" disabled={!past.length} onClick={undo}>되돌리기</button>
            </div>
          </div>
          {seg}
        </div>

        {!phone && strip}
        <div className="bd-grid">
          <div>
            {mode === 'day' ? (isOpen(date) ? <div className="bd-days">{rows(date)}</div> : (
              <section className="mc-section mc-empty">
                <p>{dayInfo(cal, date).term < 0
                  ? `지금은 학기 중이 아니에요. ${next ? `다음 수업일은 ${md(next)}이에요.` : '새 학년도 학기를 넣어 주세요.'}`
                  : `수업이 없는 날이에요 (${offName(date)}). ${next ? `다음 수업일은 ${md(next)}이에요.` : ''}`}</p>
                {dayInfo(cal, date).term < 0 && <button className="mc-btn outline" onClick={() => go('schedule')}>학사일정 보기</button>}
              </section>
            )) : phone ? week.map((d) => (
              <details key={d} className={`bd-day${d === today ? ' today' : ''}`} open={days[d] ?? d === today} onToggle={(e) => { const on = e.currentTarget.open; setDays((x) => (x[d] === on ? x : { ...x, [d]: on })); }}>
                <summary>{dow(d)} {Number(d.slice(8))}<small>{isOpen(d) ? `수업 ${periods.filter((p) => at(v, `${d}-${p}`)?.s).length}시간` : offName(d)}</small></summary>
                {isOpen(d) && rows(d)}
              </details>
            )) : (
              <table className="bd-week">
                <thead><tr><th aria-label="교시" />{week.map((d) => (
                  <th key={d} className={d === today ? 'today' : dayInfo(cal, d).kind === 'holiday' ? 'red' : undefined} aria-current={d === today ? 'date' : undefined}>{dow(d)} {Number(d.slice(8))}</th>
                ))}</tr></thead>
                <tbody>
                  {periods.map((p) => (
                    <tr key={p}>
                      <th>{p}</th>
                      {week.map((d) => (isOpen(d)
                        ? <td key={d} className={d === today ? 'today' : undefined}>{cell(`${d}-${p}`)}</td>
                        : p === 1 && <td key={d} className="off" rowSpan={periods.length}>{offName(d)}</td>))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {phone && strip}
          </div>

          <aside className="bd-side">
            {advice}
            {log && needsBackup(log) && (
              <section>
                <h2>기록 백업</h2>
                <p className="mc-hint">학생 기록은 이 컴퓨터에만 있어요. 마지막으로 작업 파일을 받은 지 7일이 넘었어요.</p>
                <button className="mc-btn outline" onClick={() => go('backup')}>작업 파일 받기</button>
              </section>
            )}
            {stale > 0 && (
              <section>
                <h2>바뀐 시간표</h2>
                <p className="mc-hint">수업 {stale}시간이 예전 시간표 자리에 놓여 있어요. 옮기거나 새 시간표대로 다시 놓아 주세요.</p>
                <button className="mc-btn outline" onClick={reset}>계획대로 다시 놓기</button>
              </section>
            )}
            {left.length > 0 && (
              <section>
                <h2>자리 없는 수업</h2>
                <p className="mc-hint">쉬는 날이 되었거나 학기 끝을 넘은 수업이에요. 옮기거나 지워 주세요.</p>
                {left.map((k) => <div key={k}>{cell(k)}</div>)}
              </section>
            )}
            <section>
              <h2>남은 진도</h2>
              {term >= 0 ? (
                <ul>
                  {subjectsOf(setup).map((s) => {
                    const n = future.filter((x) => at(v, x.k)?.s === s).length;
                    const extra = left.filter((k) => board[k].b!.s === s).length;
                    const free = future.filter((x) => x.subject === s && !at(v, x.k)).length;
                    return (
                      <li key={s}>
                        <div>{s}<small>남은 수업 {n}시간</small></div>
                        <span className={extra ? 'over' : undefined}>{extra ? `${extra}차시 넘침` : free ? `${free}시간 여유` : planOf(s) ? '딱 맞음' : <button className="link small" onClick={() => openPlan(null)}>계획 만들기</button>}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mc-hint">남은 학기가 없어요.</p>}
              {term >= 0 && <p className="mc-hint">{term + 1}학기 {md(cal.terms[term].start)} ~ {md(cal.terms[term].end)}. <button className="link small" onClick={() => go('schedule')}>학사일정 고치기</button><button className="link small" onClick={reset}>계획대로 다시 놓기</button></p>}
            </section>
          </aside>
        </div>

        {selected && (
          <div className="bd-tools" role="toolbar" aria-label="수업 다루기" ref={tools}>
            {selected.s && <button onClick={() => openLesson(sel)}>수업 열기</button>}
            <button onClick={() => take('move', sel)}>옮기기</button>
            <button onClick={() => take('copy', sel)}>복사</button>
            <button onClick={() => write(sel)}>글 고치기</button>
            {canPush(v, sel) && <button onClick={() => act('뒤 차시를 한 칸씩 밀었어요.', push(v, sel))}>뒤로 밀기</button>}
            <button onClick={() => remove(sel)}>삭제</button>
          </div>
        )}
      </div>}
      {hold ? (
        <div className="bd-note" role="status"><span>{hold.mode === 'move' ? '옮길 칸을 누르세요' : '붙여 넣을 칸을 누르세요'}: {nameOf(hold.block)}</span><button onClick={() => { setHold(null); setNote(null); }}>{hold.mode === 'move' ? '그만두기' : '끝내기'}</button></div>
      ) : note && (
        <div className="bd-note" role="status">
          <span>{note.msg}</span>
          {note.pull && <button onClick={() => act('뒤 차시를 한 칸씩 당겼어요.', pull(v, note.pull!.k, note.pull!.subject))}>뒤 차시 당기기</button>}
          {note.msg !== '되돌렸어요.' && past.length > 0 && <button onClick={undo}>되돌리기</button>}
        </div>
      )}
    </main>
  );
}

/** 칸 안에서 바로 쓰기. Enter나 다른 곳을 누르면 저장, Esc는 그만두기, Shift+Enter는 줄 바꿈 */
function Writer({ value, label, done, cancel }: { value: string; label: string; done: (t: string) => void; cancel: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current!.focus(); ref.current!.select(); }, []);
  return (
    <textarea ref={ref} className="bd-write" aria-label={label} defaultValue={value} maxLength={300} onBlur={(e) => done(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') cancel();
      }} />
  );
}
