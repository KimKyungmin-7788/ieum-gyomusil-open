// 수업 블록: 날짜와 교시로 된 칸마다 하나.
// 아직 손대지 않은 교과는 시간표와 연간계획에서 바로 계산한다. 한 번 손댄 교과는 그 학기의 배치를 모두 적어 두어,
// 연간계획을 나중에 고쳐도 '계획대로 다시 놓기'를 누르기 전에는 바뀌지 않는다.
import { monthsIn } from './home';
import type { Lesson } from './lesson';
import { partsOf, SEMESTERS, type Plan } from './plan';
import { addDays, classDays, newId, toDate, type Setup } from './setup';

/** s: 교과(없으면 교사가 직접 쓴 글), t: 내용, l: 기획과 자료, r: 나온 연간계획 행, m: 글을 고친 때, u·n: 교과서 단원과 차시 번호(month.ts). id는 옮겨도 따라가고, 복사하면 새로 생긴다. */
export interface Block { id: string; s?: string; t: string; l?: Lesson; r?: string; m?: number; u?: string; n?: number[] }
/** 계정에는 열흘 치씩 문서 하나로 둔다: '2026-10-2' */
export const partOf = (k: string) => `${k.slice(0, 7)}-${Math.min(3, Math.ceil(Number(k.slice(8, 10)) / 10))}`;
/** b가 없으면 시간표와 연간계획대로, null이면 공강. at은 고친 때(두 컴퓨터를 칸마다 합칠 때 쓴다) */
export interface Cell { at: number; b?: Block | null }
/** 'YYYY-MM-DD-교시' → 칸. 학기 끝을 넘어간 차시는 교시 자리에 'x번호'를 붙여 둔다. */
export type Board = Record<string, Cell>;
export type Patch = Record<string, Block | null | undefined>;
/** subject: 시간표에 적힌 교과 */
export interface Slot { k: string; d: string; p: number; term: number; subject: string }

export const dateOf = (k: string) => k.slice(0, 10);

/** 두 학기의 수업할 수 있는 칸 전부(시간 순서) */
export const slotsOf = (s: Setup): Slot[] => [0, 1].flatMap((term) => classDays(s.calendar, term).flatMap((d) => {
  const dow = toDate(d).getDay();
  return Array.from({ length: s.timetable.periods }, (_, i) => ({ k: `${d}-${i + 1}`, d, p: i + 1, term, subject: s.timetable.cells[`${dow}-${i + 1}`]?.trim() ?? '' }));
}));

/** 활동을 수업 시간 수에 맞춰 순서대로 나눈다. 활동이 많으면 묶고, 적으면 이어서 여러 시간 한다. */
export const spread = (items: string[], n: number): string[] => Array.from({ length: n }, (_, i) => (items.length > n
  ? items.slice(Math.floor((i * items.length) / n), Math.floor(((i + 1) * items.length) / n)).join(' · ')
  : items[Math.floor((i * items.length) / n)] ?? ''));

/** 연간계획대로 놓은 블록. 같은 교과의 계획이 여럿이면 먼저 만든 것을 쓴다. */
export const baseOf = (slots: Slot[], plans: Plan[]): Map<string, Block> => {
  const out = new Map<string, Block>();
  const order = [...plans].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  for (const x of slots) if (x.subject) out.set(x.k, { id: x.k, s: x.subject, t: '' });
  for (const subject of new Set(slots.map((x) => x.subject).filter(Boolean))) {
    const plan = order.find((p) => p.subject?.trim() === subject);
    if (!plan) continue;
    SEMESTERS.forEach((name, term) => {
      let rest = slots.filter((x) => x.term === term && x.subject === subject);
      // 같은 달을 여러 행에 나눠 썼으면 이어 붙인다
      const rows = new Map<string, { months: number[]; items: string[] }>();
      for (const b of plan.blocks[name]) {
        const months = monthsIn(b.month), key = months.join();
        const text = b.content.trim() ? b.content.split('\n').filter((l) => l.trim()).flatMap(partsOf) : b.unit.split('\n');
        const row = rows.get(key) ?? { months, items: [] };
        row.items.push(...text.map((l) => l.trim().replace(/^-/, '').trim()).filter(Boolean));
        rows.set(key, row);
      }
      for (const { months, items } of rows.values()) {
        const mine = rest.filter((x) => months.includes(Number(x.d.slice(5, 7))));
        rest = rest.filter((x) => !mine.includes(x));
        spread(items, mine.length).forEach((t, i) => out.set(mine[i].k, { id: mine[i].k, s: subject, t }));
      }
    });
  }
  return out;
};

export interface View { board: Board; base: Map<string, Block>; slots: Slot[] }
/** 배치를 굳혔다는 표시가 놓이는 자리 */
const mark = (v: View, term: number, subject: string) => `${v.slots.find((x) => x.term === term)?.d.slice(0, 4)}-0${term ? 9 : 3}-01-s${subject}`;
/** 이 교과의 그 달을 교과서 차시로 정리했다는 표시(month.ts). 그 달에 새로 생긴 시간에 연간계획의 글을 끼워 넣지 않는다. */
export const tidyKey = (ym: string, subject: string) => `${ym}-01-t${subject}`;
/** 하지 않기로 한 교과서 차시를 적어 두는 자리. 배치와 함께 두어야 되돌리기와 두 컴퓨터 맞추기가 어긋나지 않는다. */
export const outKey = (v: View, book: string) => `${v.slots[0]?.d.slice(0, 4)}-03-01-o${book}`;
export const isOut = (k: string) => k[11] === 'o';
/** 학기 배치가 굳었는가 */
export const isSettled = (v: View, k: string, subject: string) => v.board[mark(v, termOf(v, k), subject)]?.b === null;
/** 계산으로만 있는 블록의 번호는 칸 이름이다. 다시 놓은 칸은 다시 놓은 때를 붙여, 옮겨 둔 옛 블록과 번호가 겹치지 않게 한다. */
const placeId = (board: Board, k: string) => (board[k] ? `${k}~${board[k].at}` : k);
const PLACE = /^(\d{4}-\d\d-\d\d-\d+)(~\d+)?$/;
const planned = (v: View, k: string): Block | null => {
  const b = v.base.get(k);
  if (!b) return null;
  // 굳힌 뒤에 새로 생긴 시간(시간표나 쉬는 날이 바뀐 것)은 교과만 둔다. 내용을 다시 나누면 이미 놓은 차시와 겹친다.
  const fixed = isSettled(v, k, b.s!) || v.board[tidyKey(k.slice(0, 7), b.s!)]?.b === null;
  return { ...b, id: placeId(v.board, k), ...(fixed && { t: '' }) };
};
/** 칸이 든 학기. 칸이 없어졌으면 그 뒤 첫 칸(없으면 마지막 칸)의 학기 */
const termOf = (v: View, k: string) => (v.slots.find((x) => x.d >= dateOf(k)) ?? v.slots[v.slots.length - 1])?.term ?? 0;
export const at = (v: View, k: string): Block | null => { const b = v.board[k]?.b; return b === undefined ? planned(v, k) : b; };
/** 자리에서 밀려난 블록을 둘 빈 자리 */
const aside = (board: Board, date: string, id: string) => { let k = `${date}-x${id}`; while (board[k]?.b) k += '_'; return k; };

/** 고친 때는 늘 앞보다 늦게 적는다(컴퓨터 시계가 어긋나도 방금 고친 것이 이긴다) */
export const apply = (board: Board, patch: Patch, now = Date.now()): Board => {
  const next = { ...board }, made = new Map<string, number>();
  for (const c of Object.values(board)) if (c.b?.m) made.set(c.b.id, Math.max(c.b.m, made.get(c.b.id) ?? 0));
  for (const [k, b] of Object.entries(patch)) {
    // 옛 글로 되돌린 것도 새로 고친 것이다. 그래야 합칠 때 되돌리기 전 글이 이기지 않는다.
    const m = b && made.get(b.id);
    next[k] = { at: Math.max(now, (board[k]?.at ?? 0) + 1), ...(b !== undefined && { b: b && m && m > (b.m ?? 0) ? { ...b, m: m + 1 } : b }) };
  }
  return next;
};
/** 되돌릴 때 넣을 값 */
export const undoOf = (board: Board, patch: Patch): Patch => Object.fromEntries(Object.keys(patch).map((k) => [k, board[k]?.b]));

/** 이 블록이 놓인 칸 */
export const find = (v: View, id: string) => Object.keys(v.board).find((k) => v.board[k].b?.id === id) ?? ((k) => (k && at(v, k)?.id === id ? k : ''))(id.match(PLACE)?.[1]);
/** 블록의 글을 바꾼다. 그사이 옮겨졌으면 옮겨진 칸에, 지워졌으면 자리 없는 수업으로 남긴다. */
export const write = (v: View, k: string, id: string, next: Block): Patch => {
  const now = find(v, id) || (at(v, k) ? aside(v.board, dateOf(k), next.id) : k);
  return { [now]: { ...next, m: Math.max(Date.now(), (at(v, now)?.m ?? 0) + 1) } };
};

/** 빈 칸이면 옮기고, 블록이 있으면 서로 자리를 바꾼다 */
export const move = (v: View, from: string, to: string): Patch => ({ [from]: at(v, to), [to]: at(v, from) });
export const copyOf = (b: Block): Block => ({ ...b, id: newId() });

/** k 뒤로 같은 학기에서 그 교과가 이어지는 칸: 그 교과 블록이 있거나, 비어 있는 그 교과 시간 */
const chain = (v: View, k: string, subject: string) => {
  const term = termOf(v, k);
  return v.slots.filter((x) => {
    if (x.term !== term || x.k <= k) return false;
    const b = at(v, x.k);
    return b ? b.s === subject : x.subject === subject;
  }).map((x) => x.k);
};
/** 뒤에 밀어 넣을 그 교과 시간이 있는가 */
export const canPush = (v: View, k: string) => { const s = at(v, k)?.s; return !!s && (v.slots.some((x) => x.k === k) || chain(v, k, s).length > 0); };
/** 이 차시부터 같은 교과를 한 칸씩 민다. 빈 칸을 만나면 멈추고, 학기 끝을 넘으면 자리 없는 수업으로 남긴다. */
export const push = (v: View, k: string): Patch => {
  const out: Patch = { [k]: null };
  let carry = at(v, k);
  const next = chain(v, k, carry!.s!);
  for (const n of next) {
    const here = at(v, n);
    out[n] = carry; carry = here;
    if (!carry) return out;
  }
  const term = termOf(v, k);
  const end = v.slots.filter((x) => x.term === term).pop()!.d;
  out[aside(v.board, end, carry!.id)] = carry;
  return out;
};
/** 비운 칸 k를 뒤의 같은 교과 차시로 채운다 */
export const pull = (v: View, k: string, subject: string): Patch => {
  const out: Patch = {};
  let to = k;
  for (const n of chain(v, k, subject)) {
    const b = at(v, n);
    if (!b) continue;
    out[to] = b; out[n] = null; to = n;
  }
  return out;
};

/** 오늘 뒤에 있지만 수업할 수 없는 칸(새 공휴일, 줄인 교시, 학기 끝을 넘은 것)에 남은 블록 */
export const strays = (v: View, today: string) => {
  const open = new Set(v.slots.map((x) => x.k)), lately = addDays(today, -14);
  // 자리에서 밀려난 것(x)은 날짜가 막 지났어도 보여 준다
  return Object.keys(v.board).filter((k) => v.board[k].b && !isOut(k) && dateOf(k) >= (k[11] === 'x' ? lately : today) && !open.has(k)).sort();
};

/** 계산으로만 있던 칸을 적어 둔다. 고친 때를 가장 이르게 적어 교사가 고친 것에는 늘 진다. */
const fix = (v: View, want: (x: Slot) => boolean): Board => {
  const next = { ...v.board };
  for (const x of v.slots) if (want(x) && next[x.k]?.b === undefined) next[x.k] = { at: (next[x.k]?.at ?? 0) + 1, b: planned(v, x.k) };
  return next;
};
/** 옮긴 적 없이 예전 시간표 자리에 굳어 있는, 오늘 뒤의 수업 */
export const outdated = (v: View, today: string) => v.slots.filter((x) => { const b = v.board[x.k]?.b; return x.d > today && b?.s && b.id.match(PLACE)?.[1] === x.k && b.s !== x.subject; }).map((x) => x.k);
/** 지나간 날(from부터 today 전날까지)을 그때의 시간표와 계획대로 굳힌다 */
export const freeze = (v: View, from: string, today: string) => fix(v, (x) => x.d >= from && x.d < today);
/** patch가 건드리는 교과의 그 학기 배치를 굳힌다 */
export const settle = (v: View, patch: Patch): Board => {
  const keys = Object.keys(patch), subjects = new Set(keys.flatMap((k) => [at(v, k)?.s, patch[k]?.s]).filter(Boolean));
  const terms = new Set(v.slots.filter((x) => patch[x.k] !== undefined).map((x) => x.term));
  const next = fix(v, (x) => terms.has(x.term) && subjects.has(v.base.get(x.k)?.s));
  for (const t of terms) for (const s of subjects) { const m = mark(v, t, s!); if (next[m]?.b !== null) next[m] = { at: Math.max(Date.now(), (next[m]?.at ?? 0) + 1), b: null }; }
  return next;
};
/** 오늘 뒤의 수업을 지금 시간표와 연간계획대로 다시 놓는다. 직접 쓴 글과 keep이 고른 블록은 그대로 둔다. */
export const rebuild = (v: View, today: string, keep: (b: Block) => boolean = () => false): Patch => {
  // 옮겨 둔 채 남기는 블록의 처음 자리는 비워 둔다. 같은 차시가 두 번 나오지 않게 한다.
  const away = new Set(Object.entries(v.board).flatMap(([k, { b }]) => { const home = b?.s && keep(b) ? b.id.match(PLACE)?.[1] : undefined; return home && home !== k && v.base.get(home)?.t === b!.t ? [home] : []; }));
  return Object.fromEntries(Object.keys(v.board).filter((k) => {
    const b = v.board[k].b;
    return b !== undefined && k[11] !== 't' && (k[11] === 's' || dateOf(k) > today) && !(b && (!b.s || keep(b))) && !(b === null && away.has(k));
  }).map((k) => [k, away.has(k) ? null : undefined]));
};

// ── 합치기 ──
const text = (c: Cell) => JSON.stringify(c.b === undefined ? null : [c.b && [c.b.id, c.b.s ?? '', c.b.t, c.b.l ?? 0, c.b.r ?? 0, c.b.m ?? 0, c.b.u ?? '', c.b.n ?? 0]]);
/** 블록이 그쪽에 있는가. 번호가 칸 이름 그대로인 블록은 적어 두지 않았어도 제자리에 있는 것이다. */
const lives = (b: Board, ids: Set<string>, id: string) => { const k = id.match(PLACE)?.[1]; return ids.has(id) || (!!k && b[k]?.b === undefined && placeId(b, k) === id); };
const idsOf = (b: Board) => new Set(Object.values(b).flatMap((c) => c.b?.id ?? []));
/** 칸마다 나중에 고친 쪽을 쓴다. 때가 같으면 어느 컴퓨터에서나 같은 쪽을 고르도록 글자로 정한다.
 * 양쪽에서 옮긴 블록이 두 칸에 남으면 나중 것만 두고, 양쪽에 다 있던 블록이 밀려나 사라지면 되살린다. */
export const merge = (a: Board, b: Board): Board => {
  const out = { ...a };
  for (const [k, y] of Object.entries(b)) { const x = out[k]; if (!x || y.at > x.at || (y.at === x.at && text(y) > text(x))) out[k] = y; }
  const home = new Map<string, string>(), emptied = new Set<string>();
  for (const k of Object.keys(out).sort()) {
    const id = out[k].b?.id;
    if (!id) continue;
    const other = home.get(id);
    if (!other) { home.set(id, k); continue; }
    const lose = out[k].at > out[other].at ? other : k;
    home.set(id, lose === k ? other : k); emptied.add(lose);
    out[lose] = { at: out[lose].at + 1, b: null };
  }
  const ia = idsOf(a), ib = idsOf(b), io = idsOf(out);
  for (const id of [...new Set([...ia, ...ib])].sort()) {
    if (lives(out, io, id) || !lives(a, ia, id) || !lives(b, ib, id)) continue;
    const spots = [a, b].flatMap((x) => Object.keys(x).filter((k) => x[k].b?.id === id)).sort();
    const from = [a, b].flatMap((x) => spots.map((k) => x[k])).filter((c) => c?.b?.id === id).sort((x, y) => y.at - x.at || (text(x) < text(y) ? 1 : -1))[0];
    const back = [...emptied].find((k) => spots.includes(k)) ?? aside(out, dateOf(spots[0]), id);
    emptied.delete(back);
    out[back] = { at: Math.max(from.at, out[back]?.at ?? 0) + 1, b: from.b };
  }
  // 한쪽이 옮기고 다른 쪽이 글을 고쳤으면 자리는 자리대로, 글은 나중에 고친 글로 둔다
  const latest = new Map<string, Block>();
  for (const c of [...Object.values(a), ...Object.values(b)]) if (c.b?.m && !((latest.get(c.b.id)?.m ?? 0) >= c.b.m)) latest.set(c.b.id, c.b);
  for (const [k, c] of Object.entries(out)) { const n = c.b && latest.get(c.b.id); if (n && n.m! > (c.b!.m ?? 0)) out[k] = { at: c.at + 1, b: n }; }
  return out;
};
/** 작업 파일로 바꿀 때: 있던 칸은 모두 지금 고친 것으로 적어 계정의 옛 내용이 되살아나지 않게 한다 */
export const replaceBoard = (old: Board, next: Board): Board =>
  apply(old, Object.fromEntries([...Object.keys(old), ...Object.keys(next)].map((k) => [k, next[k]?.b])));
