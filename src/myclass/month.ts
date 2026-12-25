// 월별 수업 정리: 교과서 단원의 차시를 그 달에 할 수 있는 수업 시간에 맞춰 다시 짜기, 단원마다 몇 차시째인지 세기
import { apply, at, dateOf, isOut, isSettled, outKey, rebuild, spread, tidyKey, type Block, type Patch, type View } from './board';
import type { Index, Lesson, Unit } from './data';
import { monthsIn } from './home';
import { hasLine, partsOf, SEMESTERS, unitLabel, type Plan } from './plan';

/** 교과서 단원. items: 차시마다의 활동(모르면 빈 글). as: 이름을 고쳤을 때 연간계획에 적힌 이름 */
export interface Book { id: string; name: string; items: string[]; as?: string }
/** 연간계획의 단원 칸과 견줄 이름 */
export const planName = (b: Book) => b.as ?? b.name;
/** 이름에서 단원 번호를 만든다. 두 컴퓨터에서 같은 단원을 따로 넣어도 하나로 맞는다. */
export const bookId = (plan: Plan, name: string) => { const id = `n-${name}`; return plan.books?.some((b) => b.id === id) ? `${id}-${Math.random().toString(36).slice(2, 8)}` : id; };
/** 한 시간에 할 것. u: 단원, n: 교과서 차시 번호(1부터) */
export interface Group { u: string; n: number[] }
/** 저장하기 전의 구성. g의 차례대로 고칠 수 있는 시간에 놓인다. null은 여유 시간 */
export interface Draft { books: string[]; g: (Group | null)[]; out: Record<string, number[]> }
/** 그대로 둘 수업인가(지난 수업은 따로 본다) */
export type Keep = (b: Block) => boolean;

export const MAX_ITEMS = 100;

/** 붙여 넣은 차시 목록을 한 줄에 한 차시로 읽는다. 앞의 번호('1차시', '1.')는 떼고, '3~4차시'는 두 차시로 센다. no: 적혀 있던 번호 */
export const parseLines = (text: string): { no?: number; t: string }[] => {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  // '1 인사하기'처럼 번호만 있는 목록은 모든 줄이 차례대로일 때만 번호로 본다
  const plain = lines.length > 1 && lines.every((l, i) => l.match(/^(\d+)\s+\S/)?.[1] === String(i + 1));
  return lines.flatMap((line, i) => {
    if (plain) return [{ no: i + 1, t: line.replace(/^\d+\s+/, '') }];
    const m = line.match(/^제?\s*(\d{1,3})(?:\s*[~∼～–-]\s*(\d{1,3}))?(?:\s*차시\s*[.):]?|\s*[.):](?!\d)|\t)\s*(.*)$/);
    if (!m) return [{ t: line.replace(/^[-•·]\s*/, '') }];
    const from = Number(m[1]), size = m[2] ? Number(m[2]) - from + 1 : 1;
    return Array.from({ length: size > 1 && size <= MAX_ITEMS ? size : 1 }, (_, j) => ({ no: from + j, t: m[3].trim() }));
  }).slice(0, MAX_ITEMS);
};
export const parseItems = (text: string) => parseLines(text).map((x) => x.t);
/** 고친 목록의 차시마다 옛 차시 번호를 찾는다(옛 번호 → 새 번호). 번호와 글이 같은 것, 글이 같은 것, 번호나 자리가 같은 것 차례로 짝짓는다. */
export const renumbered = (old: string[], lines: { no?: number; t: string }[]): Map<number, number> => {
  const to = new Map<number, number>(), done = new Set<number>();
  const pair = (find: (x: { no?: number; t: string }, i: number) => number) => lines.forEach((x, i) => {
    const was = done.has(i) ? 0 : find(x, i);
    if (was > 0 && was <= old.length && !to.has(was)) { to.set(was, i + 1); done.add(i); }
  });
  pair((x) => (x.no && x.t && old[x.no - 1] === x.t ? x.no : 0));
  pair((x) => (x.t ? old.findIndex((o, j) => o === x.t && !to.has(j + 1)) + 1 : 0));
  pair((x, i) => x.no ?? i + 1);
  return to;
};

/** '3차시', '3~5차시', '3, 5차시' */
export const numText = (n: number[]) => `${n.length > 1 && n.every((x, i) => !i || x === n[i - 1] + 1) ? `${n[0]}~${n[n.length - 1]}` : n.join(', ')}차시`;
export const textOf = (book: Book | undefined, n: number[]) => [...new Set(n.map((x) => book?.items[x - 1]?.trim()).filter(Boolean))].join(' · ');

const nums = (book: Book) => book.items.map((_, i) => i + 1);
const inMonth = (k: string, ym: string) => k.startsWith(ym);

/** 이 교과의 그 달을 정리했는가 */
export const isTidy = (v: View, ym: string, subject: string) => v.board[tidyKey(ym, subject)]?.b === null;
/** 하지 않기로 한 차시 */
export const outOf = (v: View, u: string) => v.board[outKey(v, u)]?.b?.n ?? [];
const outCell = (v: View, u: string, n: number[]): Patch => ({ [outKey(v, u)]: n.length ? { id: `out-${u}`, t: '', u, n } : undefined });

/** 그 달에 이 교과를 하는 시간. open은 다시 짤 수 있는 시간(내일부터, 그대로 둘 수업은 뺀다).
 * 정리한 달에 따로 들어온 수업(당겨 온 다음 달 활동 등)도 그대로 둔다. */
export const hoursOf = (v: View, subject: string, ym: string, today: string, keep: Keep) => {
  const all = v.slots.filter((x) => inMonth(x.k, ym) && at(v, x.k)?.s === subject).map((x) => x.k), tidy = isTidy(v, ym, subject);
  return { all, open: all.filter((k) => { const b = at(v, k)!; return dateOf(k) > today && !keep(b) && !(tidy && b.t && !b.u); }) };
};

/** 이 학년도에 이미 다른 시간에 놓인 차시 번호. except에 든 칸은 보지 않는다. */
export const placedOf = (v: View, u: string, except: string[]) => {
  const skip = new Set(except), from = v.slots[0]?.d ?? '';
  return new Set(Object.entries(v.board).flatMap(([k, c]) => (c.b?.u === u && !isOut(k) && k >= from && !skip.has(k) ? c.b.n ?? [] : [])));
};
/** 이번에 놓을 수 있는 차시: 다른 시간에 놓이지 않았고 빼지도 않은 것 */
export const restOf = (v: View, book: Book, open: string[], out: number[]) => { const used = placedOf(v, book.id, open); return nums(book).filter((n) => !used.has(n) && !out.includes(n)); };

const singles = (u: string, n: number[]): Group[] => n.map((x) => ({ u, n: [x] }));
const booksIn = (plan: Plan, ids: string[]) => (plan.books ?? []).filter((b) => ids.includes(b.id));

/** 연간계획에서 이 단원을 적은 행. 그 달의 행을 먼저 본다. */
const rowOf = (plan: Plan, term: number, ym: string, name: string) => {
  const rows = plan.blocks[SEMESTERS[term]]?.filter((r) => hasLine(r.unit, name)) ?? [];
  return rows.find((r) => monthsIn(r.month).includes(Number(ym.slice(5)))) ?? rows[0];
};

// ── 연간계획의 단원과 지도서 차시 ──
const unitLines = (unit: string) => unit.split('\n').map((x) => x.trim()).filter(Boolean);
/** 연간계획에서 그 달에 하는 단원 이름 */
const namesIn = (plan: Plan, term: number, ym: string) => [...new Set((plan.blocks[SEMESTERS[term]] ?? []).filter((r) => monthsIn(r.month).includes(Number(ym.slice(5)))).flatMap((r) => unitLines(r.unit)))];
/** 연간계획에 적힌 단원 가운데 교육과정 자료에 있는 것 */
export const unitsOf = (plan: Plan, ix: Index): Unit[] => {
  const names = new Set(SEMESTERS.flatMap((s) => plan.blocks[s].flatMap((r) => unitLines(r.unit))));
  return ix.units.filter((u) => u.subject === plan.subject && u.school === plan.school && (!u.gradeBand || !plan.gradeBand || u.gradeBand === plan.gradeBand) && names.has(unitLabel(u)));
};
/** 지도서 자료의 차시를 하나씩 편다. '3~4차시'처럼 묶인 것은 두 차시로 센다. */
export const lessonItems = (u: Unit, lessons: Lesson[]): string[] => {
  const items = lessons.flatMap((l) => { const m = l.label?.match(/(\d+)\s*[~∼～–-]\s*(\d+)/), n = m ? Number(m[2]) - Number(m[1]) + 1 : 1; return Array<string>(n > 1 && n <= MAX_ITEMS ? n : 1).fill(l.topic?.trim() ?? ''); });
  return [...items, ...Array<string>(Math.max(0, (u.hours ?? 0) - items.length)).fill('')].slice(0, MAX_ITEMS);
};
/** 차시 수만 알 때: 연간계획의 교수 학습 내용을 차시에 차례대로 나눠 적는다. 한 행에 단원이 여럿이면 어느 단원 것인지 몰라 비워 둔다. */
export const itemsFor = (plan: Plan, name: string, n: number): string[] => {
  const rows = SEMESTERS.flatMap((s) => plan.blocks[s]).filter((r) => { const u = unitLines(r.unit); return u.length === 1 && u[0] === name; });
  const parts = rows.flatMap((r) => r.content.split('\n').filter((x) => x.trim()).flatMap(partsOf)).map((x) => x.replace(/^-/, '').trim()).filter(Boolean);
  return parts.length ? spread(parts, n) : Array<string>(n).fill('');
};
/** 교사가 넣은 단원에 지도서 자료로 아는 단원을 더하고, 연간계획의 차례대로 놓는다. 더한 것은 수업에 넣을 때 계획에 적는다. */
export const withUnits = (plan: Plan, known: { unit: Unit; items: string[] }[]): Plan => {
  const books = plan.books ?? [];
  const more = known.filter(({ unit, items }, i) => items.length && !books.some((b) => b.id === unit.unitId || planName(b) === unitLabel(unit)) && known.findIndex((x) => x.items.length && unitLabel(x.unit) === unitLabel(unit)) === i)
    .map(({ unit, items }): Book => ({ id: unit.unitId, name: unitLabel(unit), items: items.some(Boolean) ? items : itemsFor(plan, unitLabel(unit), items.length) }));
  const names = SEMESTERS.flatMap((s) => plan.blocks[s].flatMap((r) => unitLines(r.unit))), rank = (b: Book) => { const i = names.indexOf(planName(b)); return i < 0 ? names.length : i; };
  return { ...plan, books: [...books, ...more].sort((a, b) => rank(a) - rank(b)) };
};

/** 수업이 있는 달과 그 학기 */
const monthsOf = (v: View) => [...new Map(v.slots.map((x) => [x.k.slice(0, 7), x.term]))];
/** 그 달에 할 단원 이름: 연간계획의 그 달 것과, 앞서 정리한 달에서 다 못 하고 넘어온 것 */
const namesFor = (v: View, plan: Plan, ym: string) => [...new Set(monthsOf(v).filter(([m]) => m === ym || (m < ym && isTidy(v, m, plan.subject?.trim() ?? ''))).flatMap(([m, term]) => namesIn(plan, term, m)))];

/** 그 달을 열었을 때의 구성: 이미 정리한 달이면 놓인 대로, 아니면 앞에서 하다 만 단원과 이 달 단원의 남은 차시를 하나씩 */
export const startOf = (v: View, plan: Plan, ym: string, open: string[]): Draft => {
  const books = plan.books ?? [], known = new Map(books.map((b) => [b.id, b])), subject = plan.subject?.trim() ?? '';
  const out = Object.fromEntries(books.map((b) => [b.id, outOf(v, b.id)]));
  const g = open.map((k) => {
    const b = at(v, k)!, n = b.n?.filter((x) => x <= (known.get(b.u ?? '')?.items.length ?? 0)) ?? [];
    return n.length ? { u: b.u!, n } : null;
  });
  while (g.length && !g[g.length - 1]) g.pop();
  const here = new Set(v.slots.flatMap((x) => { const b = inMonth(x.k, ym) ? at(v, x.k) : null; return b?.s === subject && b.u ? [b.u] : []; }));
  // 정리하지 않은 달에 밀려 온 차시는 아직 할 것으로 보고 함께 다시 짠다
  if (!open.length || isTidy(v, ym, subject)) return { books: books.filter((b) => here.has(b.id)).map((b) => b.id), g, out };
  const ready = books.filter((b) => restOf(v, b, open, out[b.id]).length), names = namesFor(v, plan, ym);
  const due = ready.filter((b) => here.has(b.id) || placedOf(v, b.id, open).size > 0 || names.includes(planName(b)));
  const pick = due.length || names.length ? due : ready.slice(0, 1);
  return { books: pick.map((b) => b.id), g: pick.flatMap((b) => singles(b.id, restOf(v, b, open, out[b.id]))), out };
};

/** 시간 수에 맞춘다. 차례를 지키며 이웃한 차시를 합치고, 단원이 여럿이면 차시 수에 비례해 시간을 나눈다. 다른 단원끼리는 합치지 않는다. */
export const fit = (plan: Plan, g: Draft['g'], hours: number): Group[] => {
  const parts = booksIn(plan, g.flatMap((x) => (x ? [x.u] : []))).map((b) => ({ u: b.id, n: [...new Set(g.flatMap((x) => (x?.u === b.id ? x.n : [])))].sort((x, y) => x - y), h: 1 }));
  for (let left = hours - parts.length; left > 0; left--) {
    const next = parts.filter((p) => p.h < p.n.length).sort((x, y) => y.n.length / y.h - x.n.length / x.h)[0];
    if (!next) break;
    next.h++;
  }
  return parts.flatMap(({ u, n, h }) => Array.from({ length: h }, (_, i) => ({ u, n: n.slice(Math.floor((i * n.length) / h), Math.floor(((i + 1) * n.length) / h)) })));
};

/** 시간 수에 꼭 맞춘다: 차시가 많으면 합치고, 적으면 한 차시를 여러 시간 이어서 한다 */
export const match = (plan: Plan, g: Draft['g'], hours: number): Group[] => { const x = fit(plan, g, hours); return x.length && x.length < hours ? Array.from({ length: hours }, (_, i) => x[Math.floor((i * x.length) / hours)]) : x; };

/** 앱이 먼저 내놓는 구성. done: 지난 수업에서 한 것으로 본 차시, split: 다른 달과 나눈 단원이 있는가, from: 이 달에 할 교과서 차시 수, to: 다시 짠 수업 수, missing: 차시 수를 모르는 단원 */
export interface Proposal { draft: Draft; done: Record<string, Group>; split: boolean; from: number; to: number; missing: string[]; all: string[]; open: string[]; tidy: boolean }
/** 그 달의 재구성을 제안한다. 단원이 여러 달에 걸치면 달마다 할 수 있는 시간에 비례해 차시를 나눈다. */
export const propose = (v: View, plan: Plan, ym: string, today: string, keep: Keep): Proposal => {
  const subject = plan.subject?.trim() ?? '', { all, open } = hoursOf(v, subject, ym, today, keep), draft = startOf(v, plan, ym, open), tidy = isTidy(v, ym, subject);
  const books = plan.books ?? [], missing = tidy ? [] : namesFor(v, plan, ym).filter((n) => !books.some((b) => planName(b) === n));
  if (tidy || !open.length) return { draft, done: {}, split: false, from: draft.g.length, to: draft.g.length, missing, all, open, tidy };
  /** 아직 단원을 적지 않은 수업 시간. 다시 짜지 않을 앞으로의 수업은 뺀다 */
  const freeIn = (m: string) => (isTidy(v, m, subject) ? [] : v.slots.filter((x) => inMonth(x.k, m)).map((x) => x.k).filter((k) => { const b = at(v, k); return b?.s === subject && (!b.u || open.includes(k)) && (dateOf(k) <= today || !keep(b)); }));
  const months = monthsOf(v).map(([m, term]) => ({ m, names: namesIn(plan, term, m), free: freeIn(m) }));
  /** 한 달에 단원이 여럿이면 시간을 고르게 나눈 제 몫 */
  const share = (x: (typeof months)[number], name: string) => { const i = x.names.indexOf(name), n = x.names.length; return i < 0 ? [] : x.free.slice(Math.floor((i * x.free.length) / n), Math.floor(((i + 1) * x.free.length) / n)); };
  const done: Record<string, Group> = {}, g: Group[] = [], past = (k: string) => dateOf(k) <= today;
  let split = false;
  for (const b of booksIn(plan, draft.books)) {
    const rest = restOf(v, b, open, draft.out[b.id]), size = (test: (m: string) => boolean) => months.filter((x) => test(x.m)).flatMap((x) => share(x, planName(b)));
    const before = size((m) => m < ym), after = size((m) => m > ym).length, here = Math.max(1, size((m) => m === ym).length), sum = before.length + here + after;
    split ||= before.length + after > 0;
    const a = Math.min(rest.length - 1, Math.floor((rest.length * before.length) / sum)), z = after ? Math.max(a + 1, Math.floor((rest.length * (before.length + here)) / sum)) : rest.length;
    match(plan, singles(b.id, rest.slice(0, a)), before.length).forEach((x, i) => { if (past(before[i])) done[before[i]] = x; });
    g.push(...singles(b.id, rest.slice(a, z)));
  }
  const gone = months.find((x) => x.m === ym)?.free.filter(past) ?? [], cells = match(plan, g, gone.length + open.length);
  cells.slice(0, gone.length).forEach((x, i) => { done[gone[i]] = x; });
  // 단원 수보다 시간이 적으면 넘친 것은 자리 없는 차시로 보인다
  const mine = cells.slice(gone.length), put = mine.slice(0, open.length), from = new Set(put.flatMap((x) => x.n.map((n) => `${x.u} ${n}`))).size;
  return { draft: { ...draft, g: mine }, done, split, from, to: put.length, missing, all, open, tidy };
};

/** 단원을 넣거나 뺀다. tip: 앱의 제안. 그 단원의 몫이 있으면 그대로 되넣는다 */
export const toggle = (v: View, plan: Plan, d: Draft, open: string[], id: string, tip: Draft['g'] = []): Draft => {
  if (d.books.includes(id)) return { ...d, books: d.books.filter((x) => x !== id), g: d.g.filter((x) => x?.u !== id) };
  const book = plan.books!.find((b) => b.id === id)!;
  const mine = tip.filter((x) => x?.u === id);
  return { ...d, books: [...d.books, id], g: [...d.g, ...(mine.length ? mine : singles(id, restOf(v, book, open, d.out[id] ?? [])))] };
};
/** 뺀 차시나 넘긴 차시를 제 차례에 되넣는다 */
export const putBack = (plan: Plan, d: Draft, u: string, n: number): Draft => {
  const order = (plan.books ?? []).map((b) => b.id), rank = (x: Group) => order.indexOf(x.u) * 1000 + x.n[0], mine = { u, n: [n] };
  const at = d.g.findIndex((x) => x && rank(x) > rank(mine)), g = [...d.g];
  if (at < 0) { while (g.length && !g[g.length - 1]) g.pop(); g.push(mine); } else g.splice(at, 0, mine);
  return { ...d, g, out: { ...d.out, [u]: (d.out[u] ?? []).filter((x) => x !== n) } };
};
/** 고른 단원에서 아직 놓지 않은 차시: 다음 달로 넘어간다 */
export const leftOf = (v: View, plan: Plan, d: Draft, open: string[]): Group[] => booksIn(plan, d.books).flatMap((b) => {
  const here = new Set(d.g.flatMap((x) => (x?.u === b.id ? x.n : [])));
  return singles(b.id, restOf(v, b, open, d.out[b.id] ?? []).filter((n) => !here.has(n)));
});

/** 구성을 수업 블록으로 바꾼다. 블록 번호는 그 칸의 것을 그대로 쓴다. 시간보다 많은 것은 놓지 않는다(다음 달에 남는다). */
const layOut = (v: View, plan: Plan, ym: string, open: string[], g: Draft['g']): Patch => Object.fromEntries(open.map((k, i) => {
  const was = at(v, k)!, x = g[i], book = x && plan.books?.find((b) => b.id === x.u);
  if (!x || !book) return [k, { id: was.id, s: was.s, t: '' }];
  const r = rowOf(plan, v.slots.find((s) => s.k === k)!.term, ym, planName(book))?.id;
  // 활동을 모르는 차시는 그 칸에 있던 글을 남긴다
  const old = !was.u || (was.u === x.u && was.n?.join() === x.n.join()) ? was.t : '';
  return [k, { id: was.id, s: was.s, t: textOf(book, x.n) || old, u: x.u, n: x.n, ...(r && { r }) }];
}));
/** 한 달의 구성을 수업에 넣는다: 수업 블록, 뺀 차시, 정리한 달 표시 */
export const save = (v: View, plan: Plan, ym: string, all: string[], open: string[], d: Pick<Draft, 'g' | 'out'>, done: Record<string, Group> = {}): Patch => {
  const patch = layOut(v, plan, ym, open, d.g);
  // 지난 수업은 글을 두고 몇 차시였는지만 적는다. 되넣은 차시는 이번 달 것이다.
  for (const [k, x] of Object.entries(done)) { const n = x.n.filter((y) => !d.g.some((z) => z?.u === x.u && z.n.includes(y))); if (n.length) patch[k] = { ...at(v, k)!, u: x.u, n }; }
  // 다시 짜지 않는 칸 가운데 계산으로만 있던 것은 지금 글을 적어 둔다
  for (const k of all) if (!patch[k] && v.board[k]?.b === undefined) patch[k] = at(v, k);
  for (const [u, n] of Object.entries(d.out)) if (n.join() !== outOf(v, u).join()) Object.assign(patch, outCell(v, u, n));
  patch[tidyKey(ym, plan.subject!.trim())] = null;
  return patch;
};
/** 정리한 달을 연간계획대로 되돌린다 */
export const untidy = (v: View, ym: string, subject: string, open: string[]): Patch => ({
  ...Object.fromEntries(open.map((k) => {
    // 다른 교과와 자리를 바꾼 칸에는 그 교과의 글이 들어가지 않게 비운다
    const b = v.base.get(k), mine = b?.s === subject;
    return [k, mine && !isSettled(v, k, subject) ? undefined : { id: at(v, k)!.id, s: subject, t: mine ? b.t : '' }];
  })),
  [tidyKey(ym, subject)]: undefined,
});

/** 단원을 고치거나(to: 옛 번호 → 새 번호) 지웠을 때(book이 null) 놓인 수업과 뺀 차시의 번호를 맞춘다.
 * 앞으로 할 수업은 글도 바꾸고, 지난 수업과 그대로 둘 수업은 번호만 바꾼다. 단원을 지우면 글은 모두 남기고, 정리한 달에서 다시 짤 수 있게 단원(u)도 남긴다. */
export const rebook = (v: View, u: string, book: Book | null, to: Map<number, number>, today: string, keep: Keep): Patch => {
  const patch: Patch = {};
  for (const [k, { b }] of Object.entries(v.board)) {
    if (b?.u !== u) continue;
    const n = (b.n ?? []).flatMap((x) => to.get(x) ?? []).sort((x, y) => x - y);
    if (isOut(k)) { Object.assign(patch, outCell(v, u, n)); continue; }
    const mine = !!book && dateOf(k) > today && !keep(b), { u: _, n: __, ...rest } = b;
    const next: Block = { ...rest, ...(mine && { t: textOf(book, n) }), ...(n.length ? { u, n } : !book && { u }) };
    if (JSON.stringify([next.t, next.n]) !== JSON.stringify([b.t, b.n])) patch[k] = next;
  }
  if (!book) {
    // 정리한 단원이 하나도 남지 않은 달은 정리하지 않은 달로 돌린다
    const next = { ...v, board: apply(v.board, patch) };
    for (const k of Object.keys(v.board)) if (k[11] === 't' && v.board[k].b === null && !hasUnits(next, k.slice(0, 7), k.slice(12), (x) => x !== u)) patch[k] = undefined;
  }
  return patch;
};
const hasUnits = (v: View, ym: string, subject: string, ok: (u: string) => boolean) => Object.entries(v.board).some(([k, { b }]) => inMonth(k, ym) && !isOut(k) && b?.s === subject && !!b.u && ok(b.u));

/** 계획대로 다시 놓기. 정리해 둔 달은 차시의 차례를 지켜 지금 시간표의 시간에 다시 놓는다. 시간이 줄었으면 합쳐서 빠지는 차시가 없게 한다. */
export const replan = (v: View, plans: Plan[], today: string, keep: Keep): Patch => {
  const patch = rebuild(v, today, keep);
  for (const plan of plans) {
    const subject = plan.subject?.trim() ?? '', known = new Set((plan.books ?? []).map((b) => b.id));
    if (plans.find((p) => p.subject?.trim() === subject) !== plan) continue;
    const runs = new Map<string, (Group & { k: string })[]>(), slot = new Map(v.slots.map((x) => [x.k, x.subject]));
    /** 돌려놓을 시간이 없으면 있던 자리에 둔다 */
    const stay = (k: string) => { if (slot.get(k) === subject) delete patch[k]; };
    let ym = '';
    for (const k of Object.keys(v.board).sort()) {
      const b = v.board[k].b, month = k.slice(0, 7);
      if (month !== ym && isTidy(v, month, subject)) { ym = month; runs.set(ym, []); }
      // 밀려서 정리하지 않은 다음 달로 넘어간 차시는 앞 달로 돌려놓는다
      if (b?.s === subject && b.u && known.has(b.u) && b.n?.length && !isOut(k) && dateOf(k) > today && !keep(b)) { if (ym) runs.get(ym)!.push({ k, u: b.u, n: b.n }); else stay(k); }
    }
    for (const month of [...runs.keys()]) if (!hasUnits(v, month, subject, (u) => known.has(u))) { patch[tidyKey(month, subject)] = undefined; runs.delete(month); }
    const next: View = { ...v, board: apply(v.board, patch) };
    for (const [month, g] of runs) {
      const { open } = hoursOf(next, subject, month, today, keep);
      if (!open.length) { g.forEach((x) => stay(x.k)); continue; }
      Object.assign(patch, layOut(next, plan, month, open, g.length > open.length ? match(plan, g, open.length) : g.map(({ u, n }) => ({ u, n }))));
    }
  }
  return patch;
};

/** 다시 놓으면서 놓을 시간이 없어 빠지는 차시 수 */
export const lostIn = (v: View, patch: Patch): number => {
  const next = { ...v, board: apply(v.board, patch) }, units = new Set(Object.values(v.board).flatMap((c) => c.b?.u ?? []));
  return [...units].reduce((sum, u) => { const now = placedOf(next, u, []); return sum + [...placedOf(v, u, [])].filter((n) => !now.has(n)).length; }, 0);
};

/** 단원 안에서 몇 번째 수업인지. key: 같은 단원끼리 묶는 이름 */
export interface Step { key: string; subject: string; unit: string; i: number; total: number }
/** 놓인 수업을 단원마다 센다. 정리하지 않은 교과는 연간계획의 행을 단원으로 본다. */
export const stepsOf = (v: View, plans: Plan[]): Map<string, Step> => {
  const out = new Map<string, Step>(), groups = new Map<string, Step[]>();
  const ready = new Map(plans.map((p) => [p, SEMESTERS.map((s) => p.blocks[s].map((r) => ({ r, months: monthsIn(r.month), has: new Set([...r.content.split('\n'), ...r.unit.split('\n')].flatMap(partsOf)) })))]));
  for (const { k, term } of v.slots) {
    const b = at(v, k), plan = b?.s ? plans.find((p) => p.subject?.trim() === b.s) : undefined;
    if (!b || !plan) continue;
    const book = plan.books?.find((x) => x.id === b.u);
    let key = book?.id, unit = book?.name;
    if (!book) {
      // lesson.ts의 rowFor와 같은 차례로 찾는다. 학기 전체를 세므로 행마다 글을 한 번만 나눠 둔다.
      const rows = ready.get(plan)![term], near = rows.filter((x) => x.months.includes(Number(k.slice(5, 7)))), parts = partsOf(b.t).filter((x) => x !== '-');
      const mine = (x: (typeof rows)[number]) => parts.some((p) => x.has.has(p));
      const row = rows.find((x) => b.r && x.r.id === b.r) ?? near.find(mine) ?? rows.find(mine);
      key = row?.r.id; unit = row?.r.unit.split('\n').filter((l) => l.trim()).join(', ');
    }
    if (!key || !unit) continue;
    const list = groups.get(key) ?? [], step = { key, subject: b.s!, unit, i: list.length + 1, total: 0 };
    list.push(step); groups.set(key, list); out.set(k, step);
  }
  for (const list of groups.values()) for (const x of list) x.total = list.length;
  return out;
};
