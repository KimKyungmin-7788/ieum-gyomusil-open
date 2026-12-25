// 월별 수업 정리: 차시 읽기, 시간에 맞추기, 넘기기, 블록으로 놓기, 진도 세기
import { describe, expect, it } from 'vitest';
import { apply, at, baseOf, merge, move, pull, push, settle, slotsOf, undoOf, type Board, type View } from '../src/myclass/board';
import { bookId, fit, hoursOf, leftOf, lostIn, itemsFor, lessonItems, match, numText, outOf, parseItems, parseLines, propose, putBack, rebook, renumbered, replan, restOf, save, startOf, stepsOf, toggle, unitsOf, untidy, withUnits, type Book, type Draft } from '../src/myclass/month';
import { initialPlan, newBlock, type Plan } from '../src/myclass/plan';
import { initialSetup, type Setup } from '../src/myclass/setup';

const NONE = () => false, TODAY = '2026-02-20', MAR = '2026-03', APR = '2026-04';
const DAILY = { '1-1': '국어', '2-2': '국어', '3-1': '국어', '4-2': '국어', '5-3': '국어' };
const setup = (cells: Record<string, string> = DAILY): Setup => ({ ...initialSetup(), timetable: { periods: 3, cells }, calendar: { year: 2026, terms: [{ start: '2026-03-03', end: '2026-04-30' }, { start: '2026-08-17', end: '2026-08-31' }], offs: [] } });
const book = (id: string, n: number, name = `${id}단원`): Book => ({ id, name, items: Array.from({ length: n }, (_, i) => `${id}${i + 1}`) });
const plan = (books: Book[], rows: [string, string, string][] = []): Plan => ({ ...initialPlan(), subject: '국어', createdAt: 1, books, blocks: { '1학기': rows.map(([m, unit, content]) => ({ ...newBlock(m), unit, content })), '2학기': [] } });
const view = (p: Plan, board: Board = {}, s = setup()): View => { const slots = slotsOf(s); return { board, slots, base: baseOf(slots, [p]) }; };
const openOf = (v: View, ym = MAR, today = TODAY, keep: (b: never) => boolean = NONE) => hoursOf(v, '국어', ym, today, keep as never).open;
const patchOf = (v: View, p: Plan, ym: string, g: Draft['g'], out: Draft['out'] = {}) => { const { all, open } = hoursOf(v, '국어', ym, TODAY, NONE); return save(v, p, ym, all, open, { g, out }); };
const put = (v: View, p: Plan, ym: string, g: Draft['g'], out?: Draft['out']): View => ({ ...v, board: apply(v.board, patchOf(v, p, ym, g, out)) });
const nOf = (v: View, ym = MAR) => openOf(v, ym).flatMap((k) => at(v, k)!.n ?? []);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('차시 목록 읽기', () => {
  it('번호를 떼고 묶인 차시는 풀어 센다', () => {
    expect(parseItems('1차시 인사하기\n2. 전화 받기\n\n3~4차시: 편지 쓰기\n5\t읽기\n- 정리하기\n10까지 세기\n1.5배 알기\n7차시')).toEqual(['인사하기', '전화 받기', '편지 쓰기', '편지 쓰기', '읽기', '정리하기', '10까지 세기', '1.5배 알기', '']);
    expect(parseItems('1~12차시 큰 묶음')).toHaveLength(12);
    expect(parseItems('제1차시 인사\n제2차시 전화')).toEqual(['인사', '전화']);
    expect(parseItems('1 인사하기\n2 전화')).toEqual(['인사하기', '전화']);
    expect(parseItems('3 더하기 2\n놀이')).toEqual(['3 더하기 2', '놀이']);
  });
  it('번호를 글로 쓴다', () => { expect([[3], [3, 4], [3, 5], [1, 2, 3]].map(numText)).toEqual(['3차시', '3~4차시', '3, 5차시', '1~3차시']); });
});

describe('시간에 맞추기', () => {
  const p = plan([book('가', 30)]), v = view(p), open = openOf(v);
  it('2026년 3월 국어는 21시간이고, 30차시를 빠짐없이 차례대로 21시간에 넣는다', () => {
    expect(open).toHaveLength(21);
    const d = startOf(v, p, MAR, open), g = fit(p, d.g, 21);
    expect(d.g).toHaveLength(30);
    expect(g).toHaveLength(21);
    expect(g.flatMap((x) => x.n)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(Math.max(...g.map((x) => x.n.length))).toBe(2);
  });
  it('차시가 적으면 하나씩 두고, 단원이 둘이면 비례해 나누며 섞지 않는다', () => {
    expect(fit(p, startOf(v, p, MAR, open).g.slice(0, 5), 21)).toHaveLength(5);
    const two = plan([book('가', 20), book('나', 10)]), w = view(two), g = fit(two, toggle(w, two, startOf(w, two, MAR, open), open, '나').g, 12);
    expect([g.filter((x) => x.u === '가').length, g.filter((x) => x.u === '나').length]).toEqual([8, 4]);
    expect(g.filter((x) => x.u === '나').flatMap((x) => x.n)).toHaveLength(10);
  });
  it('시간이 단원 수보다 적거나 없어도 멈추지 않는다', () => {
    const two = plan([book('가', 3), book('나', 3)]);
    expect(fit(two, [{ u: '가', n: [1] }, { u: '나', n: [1] }], 0)).toHaveLength(2);
    expect(fit(two, [], 5)).toEqual([]);
  });
});

describe('놓기와 넘기기', () => {
  const p = plan([book('가', 30)], [['3', '가단원', '-옛 활동'], ['4', '다른 단원', '-사월 활동']]);
  it('놓은 뒤 다시 열면 같은 구성이고, 다른 달은 연간계획 그대로다', () => {
    const v = view(p), g = fit(p, startOf(v, p, MAR, openOf(v)).g, 21), w = put(v, p, MAR, g);
    expect(startOf(w, p, MAR, openOf(w)).g).toEqual(g);
    expect(at(w, '2026-03-05-2')).toMatchObject({ s: '국어', u: '가', n: g[2].n, r: p.blocks['1학기'][0].id });
    expect(at(w, '2026-04-01-1')!.t).toBe('사월 활동');
    expect(leftOf(w, p, startOf(w, p, MAR, openOf(w)), openOf(w))).toEqual([]);
  });
  it('자리가 모자라 놓지 못한 차시는 다음 달의 첫 구성이 된다', () => {
    const v = view(p), w = put(v, p, MAR, startOf(v, p, MAR, openOf(v)).g as never), april = startOf(w, p, APR, openOf(w, APR));
    expect(april.g.flatMap((x) => x!.n)).toEqual([22, 23, 24, 25, 26, 27, 28, 29, 30]);
  });
  it('뺀 차시는 다음 달에 나오지 않고, 되돌리면 뺀 표시도 함께 돌아온다', () => {
    const q = plan([book('가', 5)]), v = view(q), g = startOf(v, q, MAR, openOf(v)).g.filter((x) => x!.n[0] !== 3), patch = patchOf(v, q, MAR, g, { 가: [3] }), w = { ...v, board: apply(v.board, patch) };
    const d = startOf(w, q, MAR, openOf(w));
    expect(d.out).toEqual({ 가: [3] });
    expect(startOf(w, q, APR, openOf(w, APR)).g).toEqual([]);
    const back = putBack(q, d, '가', 3);
    expect(back.g.flatMap((x) => x!.n)).toEqual([1, 2, 3, 4, 5]);
    expect(back.out['가']).toEqual([]);
    expect(outOf({ ...w, board: apply(w.board, undoOf(v.board, patch)) }, '가')).toEqual([]);
  });
  it('지난 수업과 그대로 둘 수업은 건드리지 않고, 거기 놓인 차시는 다시 놓지 않는다', () => {
    const v = view(p), w = put(v, p, MAR, fit(p, startOf(v, p, MAR, openOf(v)).g, 21));
    const kept = at(w, '2026-03-12-2')!, keep = (b: { id: string }) => b.id === kept.id, open = openOf(w, MAR, '2026-03-10', keep as never);
    expect(open[0]).toBe('2026-03-11-1');
    expect(open).not.toContain('2026-03-12-2');
    const used = [...restOf(w, p.books![0], open, [])];
    for (const n of [1, 2, ...kept.n!]) expect(used).not.toContain(n);
    const patch = save(w, p, MAR, hoursOf(w, '국어', MAR, '2026-03-10', keep as never).all, open, { g: [], out: {} });
    expect(patch['2026-03-12-2']).toBeUndefined();
    expect(patch[open[0]]).toEqual({ id: open[0], s: '국어', t: '' });
  });
  it('지운 칸(공강)과 다른 글이 든 칸은 수업 시간으로 세지 않는다', () => {
    const v = view(p, apply({}, { '2026-03-03-2': null, '2026-03-04-1': { id: 'x', t: '협의회' } }));
    expect(openOf(v)).toHaveLength(19);
  });
  it('앞에서 하다 만 단원은 그 달 이름이 없어도 이어서 나온다', () => {
    const q = plan([book('가', 30), book('나', 5)], [['3', '가단원', ''], ['4', '나단원', '']]), v = view(q), w = put(v, q, MAR, startOf(v, q, MAR, openOf(v)).g), d = startOf(w, q, APR, openOf(w, APR));
    expect(d.books).toEqual(['가', '나']);
    expect(d.g[0]).toEqual({ u: '가', n: [22] });
  });
  it('시간표가 바뀌어 다시 놓으면 정리한 차례를 새 시간에 놓는다', () => {
    const v = view(p), g = fit(p, startOf(v, p, MAR, openOf(v)).g, 21), w = put(v, p, MAR, g);
    const moved = view(p, w.board, setup({ '1-3': '국어', '2-3': '국어', '3-3': '국어', '4-3': '국어', '5-1': '국어' }));
    const next = { ...moved, board: apply(moved.board, replan(moved, [p], TODAY, NONE)) };
    expect(openOf(next).map((k) => at(next, k)!.n)).toEqual(g.map((x) => x.n));
    expect(at(next, '2026-03-03-2')).toBeNull();
  });
});

describe('단원 고치기', () => {
  const items = ['A', 'B', 'C', 'D', 'E'], edit = (text: string) => { const l = parseLines(text); return { items: l.map((x) => x.t), to: [...renumbered(items, l)].sort() }; };
  it('지우거나 끼운 줄을 알아보고 번호를 짝짓는다', () => {
    expect(edit('1차시 A\n3차시 C\n4차시 D\n5차시 E').to).toEqual([[1, 1], [3, 2], [4, 3], [5, 4]]);
    expect(edit('1차시 A\n새 활동\n2차시 B\n3차시 C\n4차시 D\n5차시 E').to).toEqual([[1, 1], [2, 3], [3, 4], [4, 5], [5, 6]]);
    expect(edit('1차시 A\n2차시 고친 글\n3차시 C\n4차시 D\n5차시 E').to).toEqual([[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]);
    expect(edit('E\nA').to).toEqual([[1, 2], [5, 1]]);
    expect([...renumbered(['', '', ''], [{ no: 1, t: '인사' }, { t: '' }, { t: '' }])]).toEqual([[1, 1], [2, 2], [3, 3]]);
  });
  it('놓인 수업과 뺀 차시가 새 번호를 따라가고, 지난 수업은 글을 두며, 빠지는 차시가 없다', () => {
    const p = plan([{ ...book('가', 5), items }]), v = view(p), w = put(v, p, MAR, [1, 2, 3, 5].map((n) => ({ u: '가', n: [n] })), { 가: [4] });
    const { items: next, to } = edit('1차시 A\n3차시 C\n4차시 D\n5차시 E'), b = { ...p.books![0], items: next };
    const x = { ...w, board: apply(w.board, rebook(w, '가', b, new Map(to), '2026-03-04', NONE)) };
    expect(outOf(x, '가').map((n) => next[n - 1])).toEqual(['D']);
    expect(at(x, '2026-03-04-1')).toMatchObject({ t: 'B' });
    expect(at(x, '2026-03-04-1')!.n).toBeUndefined();
    expect(at(x, '2026-03-05-2')).toMatchObject({ t: 'C', n: [2] });
    expect(at(x, '2026-03-06-3')).toMatchObject({ t: 'E', n: [4] });
    expect(restOf(x, b, [], outOf(x, '가'))).toEqual([]);
  });
  it('단원을 지우면 글은 남고, 다시 놓으면 연간계획으로 돌아간다', () => {
    const p = plan([book('가', 30)], [['3', '가단원', '-옛 활동']]), v = view(p), w = put(v, p, MAR, fit(p, startOf(v, p, MAR, openOf(v)).g, 21)), q = { ...p, books: [] };
    const x = { ...w, board: apply(w.board, rebook(w, '가', null, new Map(), TODAY, NONE)) };
    expect(at(x, '2026-03-03-2')!.t).toBe('가1');
    const y = { ...x, board: apply(x.board, replan(x, [q], TODAY, NONE)) };
    expect(openOf(y).every((k) => at(y, k)!.t === '옛 활동')).toBe(true);
    // 다른 컴퓨터에서 단원만 먼저 지워졌을 때
    const z = { ...w, board: apply(w.board, replan(w, [q], TODAY, NONE)) };
    expect(openOf(z).every((k) => at(z, k)!.t === '옛 활동')).toBe(true);
  });
});

describe('정리한 달과 다른 작업', () => {
  const rows: [string, string, string][] = [['3', '가단원', '-옛 활동'], ['4', '사월 단원', '-사1\n-사2\n-사3']], p = plan([book('가', 30)], rows), v = view(p);
  const w = put(v, p, MAR, fit(p, startOf(v, p, MAR, openOf(v)).g, 21));
  const doing = (x: View, patch: ReturnType<typeof push>): View => ({ ...x, board: apply(settle(x, patch), patch) });
  it('민 뒤에 다시 놓아도 4월 활동이 지워지지 않고 차시가 빠지지 않는다', () => {
    const x = doing(w, push(w, '2026-03-10-2')), y = { ...x, board: apply(x.board, replan(x, [p], TODAY, NONE)) };
    expect(nOf(y)).toEqual(upTo(30));
    expect(openOf(y, APR).map((k) => at(y, k)!.t)).toEqual(openOf(v, APR).map((k) => at(v, k)!.t));
  });
  it('시간표가 줄면 합쳐서 모두 놓는다', () => {
    const x = view(p, w.board, setup({ '1-1': '국어', '2-2': '국어' })), y = { ...x, board: apply(x.board, replan(x, [p], TODAY, NONE)) };
    expect(nOf(y)).toEqual(upTo(30));
  });
  it('놓을 시간이 없는 차시는 있던 자리에 두거나 수를 알린다', () => {
    let x = w;
    for (const k of ['2026-03-10-2', '2026-03-11-1', '2026-03-12-2']) x = doing(x, push(x, k));
    const late = replan(x, [p], '2026-04-01', NONE), y = { ...x, board: apply(x.board, late) };
    expect(lostIn(x, late)).toBe(0);
    expect(new Set([...nOf(y), ...nOf(y, APR), ...(at(y, '2026-04-01-1')!.n ?? [])])).toEqual(new Set(nOf(x).concat(nOf(x, APR))));
    const none = view(p, w.board, setup({})), gone = replan(none, [p], TODAY, NONE);
    expect(lostIn(none, gone)).toBe(30);
  });
  it('다음 학년도에는 단원을 처음부터 다시 놓을 수 있다', () => {
    const s = setup(), y27 = { ...s, calendar: { ...s.calendar, year: 2027, terms: [{ start: '2027-03-02', end: '2027-04-30' }, { start: '2027-08-16', end: '2027-08-31' }] } } as Setup, x = view(p, w.board, y27);
    expect(startOf(x, p, '2027-03', openOf(x, '2027-03')).g).toHaveLength(30);
  });
  it('다른 교과와 자리를 바꾼 뒤 되돌려도 그 교과의 글이 들어오지 않는다', () => {
    const math = { ...plan([], [['3', '수', '-수학삼월']]), subject: '수학' }, s = setup({ ...DAILY, '1-2': '수학' }), slots = slotsOf(s), x: View = { board: w.board, slots, base: baseOf(slots, [p, math]) };
    const m = doing(x, move(x, '2026-03-09-1', '2026-03-09-2')), z = { ...m, board: apply(m.board, untidy(m, MAR, '국어', openOf(m))) };
    expect(at(z, '2026-03-09-2')).toMatchObject({ s: '국어', t: '' });
  });
  it('새로 생긴 수업 시간에 연간계획의 글이 끼어들지 않는다', () => {
    const off = { ...setup(), calendar: { ...setup().calendar, offs: [{ id: 'o', from: '2026-03-12', to: '2026-03-12', name: '재량' }] } }, a = view(p, {}, off), b = view(p, put(a, p, MAR, fit(p, startOf(a, p, MAR, openOf(a)).g, 20)).board);
    expect(at(b, '2026-03-12-2')).toMatchObject({ s: '국어', t: '' });
  });
  it('당겨 온 4월 활동은 다시 짜도 남는다', () => {
    const a = doing(w, { '2026-03-03-2': null }), x = doing(a, pull(a, '2026-03-03-2', '국어'));
    expect(at(x, '2026-03-31-2')!.t).toBe('사1');
    expect(openOf(x)).not.toContain('2026-03-31-2');
    const y = put(x, p, MAR, fit(p, startOf(x, p, MAR, openOf(x)).g, openOf(x).length));
    expect(at(y, '2026-03-31-2')!.t).toBe('사1');
  });
  it('오늘 수업의 글은 남고, 정리한 달을 연간계획대로 되돌린다', () => {
    const h = hoursOf(v, '국어', MAR, '2026-03-10', NONE), x = { ...v, board: apply(v.board, save(v, p, MAR, h.all, h.open, { g: [{ u: '가', n: [1] }], out: {} })) };
    expect(at(x, '2026-03-10-2')!.t).toBe('옛 활동');
    const back = { ...w, board: apply(w.board, untidy(w, MAR, '국어', openOf(w))) };
    expect(openOf(back).map((k) => at(back, k)!.t)).toEqual(openOf(v).map((k) => at(v, k)!.t));
    const s = doing(w, push(w, '2026-03-10-2')), sb = { ...s, board: apply(s.board, untidy(s, MAR, '국어', openOf(s))) };
    expect(at(sb, '2026-03-04-1')!.t).toBe('옛 활동');
  });
  it('지난 달은 놓인 단원으로 요약하고, 두 컴퓨터의 배치는 어느 쪽에서 합쳐도 같다', () => {
    expect(startOf(w, p, MAR, openOf(w, MAR, '2026-04-01')).books).toEqual(['가']);
    const a = apply(v.board, patchOf(v, p, MAR, fit(p, startOf(v, p, MAR, openOf(v)).g, 21)), 1000), b = apply(v.board, patchOf(v, p, MAR, [{ u: '가', n: [1] }], { 가: [2] }), 2000);
    expect(merge(a, b)).toEqual(merge(b, a));
    expect(outOf({ ...v, board: merge(a, b) }, '가')).toEqual([2]);
  });
});

describe('진도 세기', () => {
  it('정리한 단원은 재구성한 시간 수로, 옮기거나 지우면 따라 센다', () => {
    const p = plan([book('가', 30)]), v = view(p), w = put(v, p, MAR, fit(p, startOf(v, p, MAR, openOf(v)).g, 21)), s = stepsOf(w, [p]);
    expect(s.get('2026-03-11-1')).toMatchObject({ unit: '가단원', i: 7, total: 21 });
    const patch = { '2026-03-03-2': null }, x = { ...w, board: apply(settle(w, patch), patch) };
    expect(stepsOf(x, [p]).get('2026-03-11-1')).toMatchObject({ i: 6, total: 20 });
    const swap = { ...w, board: apply(w.board, move(w, '2026-03-03-2', '2026-03-04-1')) };
    expect(stepsOf(swap, [p]).get('2026-03-03-2')!.i).toBe(1);
  });
  it('정리하지 않은 교과는 연간계획의 행으로 센다', () => {
    const p = plan([], [['3', '1. 봄', '-가\n-나'], ['4', '2. 꽃', '-다']]), s = stepsOf(view(p), [p]);
    expect(s.get('2026-03-03-2')).toMatchObject({ unit: '1. 봄', i: 1, total: 21 });
    expect(s.get('2026-04-01-1')).toMatchObject({ unit: '2. 꽃', i: 1 });
  });
});

describe('재구성 제안', () => {
  const name = '가단원', of = (p: Plan, ym: string, today = TODAY) => propose(view(p), p, ym, today, NONE);
  it('30차시 단원을 3월 21시간에 21차시로 제안하고, 그대로 넣으면 진도가 21차시가 된다', () => {
    const p = plan([book('가', 30)], [['3', name, '']]), v = view(p), x = of(p, MAR);
    expect([x.from, x.to, x.missing]).toEqual([30, 21, []]);
    expect(x.draft.g.flatMap((g) => g!.n)).toEqual(upTo(30));
    const w = { ...v, board: apply(v.board, save(v, p, MAR, x.all, x.open, x.draft, x.done)) };
    expect(stepsOf(w, [p]).get(x.open[20])).toMatchObject({ unit: name, i: 21, total: 21 });
    expect(propose(w, p, MAR, TODAY, NONE)).toMatchObject({ tidy: true, to: 21 });
  });
  it('시간이 남으면 한 차시를 이어서 하게 늘린다', () => {
    const p = plan([book('가', 10)], [['3', name, '']]), x = of(p, MAR);
    expect([x.from, x.to]).toEqual([10, 21]);
    expect([...new Set(x.draft.g.flatMap((g) => g!.n))]).toEqual(upTo(10));
    expect(match(p, [], 5)).toEqual([]);
  });
  it('두 달에 걸친 단원은 달마다 나누고, 두 달을 차례로 넣으면 빠지는 차시가 없다', () => {
    const p = plan([book('가', 60)], [['3,4', name, '']]), v = view(p), m = of(p, MAR), a = of(p, APR);
    expect(m.from + a.from).toBe(60);
    const w = { ...v, board: apply(v.board, save(v, p, MAR, m.all, m.open, m.draft, m.done)) }, x = propose(w, p, APR, TODAY, NONE);
    expect([...nOf(w), ...x.draft.g.flatMap((g) => g!.n)]).toEqual(upTo(60));
  });
  it('달 중간이면 지난 수업은 앞 차시를 한 것으로 본다', () => {
    const p = plan([book('가', 30)], [['3', name, '-옛 활동']]), v = view(p), x = of(p, MAR, '2026-03-16'), gone = Object.keys(x.done);
    expect(gone.length + x.to).toBe(21);
    expect([...new Set([...Object.values(x.done), ...x.draft.g].flatMap((g) => g!.n))].sort((a, b) => a - b)).toEqual(upTo(30));
    const w = { ...v, board: apply(v.board, save(v, p, MAR, x.all, x.open, x.draft, x.done)) };
    expect(at(w, gone[0])!.t).toBe(at(v, gone[0])!.t);
    expect(stepsOf(w, [p]).get(x.open[0])).toMatchObject({ i: gone.length + 1, total: 21 });
  });
  it('한 달에 단원이 둘이면 모두 담고, 차시 수를 모르는 단원은 알려 준다', () => {
    const rows: [string, string, string][] = [['3', '가단원\n나단원', '']], x = of(plan([book('가', 20), book('나', 10)], rows), MAR);
    expect([x.from, x.to]).toEqual([30, 21]);
    expect(of(plan([], rows), MAR)).toMatchObject({ to: 0, missing: ['가단원', '나단원'] });
  });
  it('자료의 차시를 세어 단원을 채우고, 교사가 넣은 것은 그대로 둔다', () => {
    const unit = { unitId: 'x1', school: 'middle' as const, subject: '국어', grade: 1, gradeBand: null, volume: null, unitNumber: null, title: name, kind: null };
    const lesson = (label: string, topic: string) => ({ lessonId: label, label, topic, content: [], source: { sourceId: '', pdfPage: null } });
    expect(lessonItems(unit, [lesson('1차시', '인사'), lesson('2~3차시', '전화')])).toEqual(['인사', '전화', '전화']);
    expect(lessonItems({ ...unit, hours: 4 }, [])).toHaveLength(4);
    const p = { ...plan([], [['3', name, '-인사 · 전화']]), school: 'middle' as const };
    expect(unitsOf(p, { units: [unit, { ...unit, unitId: 'x2', title: '딴 단원' }] } as never)).toEqual([unit]);
    expect(withUnits(p, [{ unit, items: ['', ''] }]).books).toEqual([{ id: 'x1', name, items: ['인사', '전화'] }]);
    expect(withUnits({ ...p, books: [book('가', 2)] }, [{ unit, items: ['', '', ''] }]).books).toEqual([book('가', 2)]);
    expect(itemsFor(p, '없는 단원', 2)).toEqual(['', '']);
  });
  const put2 = (v: View, p: Plan, ym: string, today = TODAY): View => { const x = propose(v, p, ym, today, NONE); return { ...v, board: apply(v.board, save(v, p, ym, x.all, x.open, x.draft, x.done)) }; };
  it('정리한 달에서 못 놓은 단원은 다음 달에 나온다', () => {
    const p = plan([book('가', 20), book('다', 5)], [['3', '가단원\n나단원', ''], ['4', '다단원', '']]), w = put2(view(p), p, MAR);
    expect(propose(w, p, APR, TODAY, NONE).missing).toEqual(['나단원']);
    const q = { ...p, books: [...p.books!, book('나', 10)] };
    expect(propose({ ...view(q), board: w.board }, q, APR, TODAY, NONE)).toMatchObject({ from: 15, to: 22, missing: [] });
  });
  it('정리한 달의 수업을 밀어도 다음 달 제안에 밀린 차시와 그 달 단원이 모두 있다', () => {
    const p = plan([book('가', 30), book('나', 20)], [['3', name, ''], ['4', '나단원', '-사월 활동']]);
    let w = put2(view(p), p, MAR); const q = push(w, '2026-03-10-2'); w = { ...w, board: apply(settle(w, q), q) };
    const x = propose(w, p, APR, TODAY, NONE);
    expect([...nOf(w), ...x.draft.g.filter((g) => g!.u === '가').flatMap((g) => g!.n)].filter((n, i, a) => a.indexOf(n) === i)).toEqual(upTo(30));
    expect(x.draft.g.filter((g) => g!.u === '나').flatMap((g) => g!.n)).toEqual(upTo(20));
  });
  it('활동을 모르는 차시는 그 칸에 있던 글을 남긴다', () => {
    const blank = { ...book('가', 10), items: Array<string>(10).fill('') }, p = plan([blank], [['3', '가단원\n다른 단원', '-인사하기 · 편지']]), v = view(p), x = propose(v, p, MAR, TODAY, NONE);
    const w = put2(v, p, MAR);
    expect(x.open.map((k) => at(w, k)!.t)).toEqual(x.open.map((k) => at(v, k)!.t));
  });
  it('1학기와 2학기에 걸친 단원은 두 학기의 시간으로 나눈다', () => {
    const s = initialPlan(), p: Plan = { ...plan([book('가', 30)], [['4', name, '']]), blocks: { ...s.blocks, '1학기': [{ ...newBlock('4'), unit: name }], '2학기': [{ ...newBlock('8,9'), unit: name }] } };
    expect(of(p, APR).from + of(p, '2026-08').from).toBe(30);
    expect(of(p, APR).split).toBe(true);
  });
  it('시간이 단원 수보다 적으면 놓을 수 있는 만큼만 센다', () => {
    const p = plan([book('가', 10), book('나', 10)], [['4', '가단원\n나단원', '']]), s = setup({ '2-1': '국어' }); s.calendar.terms[0].start = '2026-04-28';
    expect(propose(view(p, {}, s), p, APR, TODAY, NONE)).toMatchObject({ to: 1 });
  });
  it('하던 차시를 이어서 하는 달도 교과서 차시를 0으로 세지 않는다', () => {
    const p = plan([book('가', 2)], [['3', name, '']]);
    expect(of(p, MAR, '2026-03-26')).toMatchObject({ from: 1 });
  });
  it('껐다 켠 단원은 제안의 몫으로 돌아온다', () => {
    const p = plan([book('가', 30)], [['3', name, '']]), v = view(p), x = of(p, MAR, '2026-03-16'), off = toggle(v, p, x.draft, x.open, '가');
    expect(toggle(v, p, off, x.open, '가', x.draft.g).g).toEqual(x.draft.g);
  });
  it('이름을 고쳐도 연간계획의 단원과 이어지고, 같은 이름은 같은 번호를 받는다', () => {
    const p = plan([{ ...book('가', 30), name: '고친 이름', as: name }], [['3', name, '']]);
    expect(of(p, MAR)).toMatchObject({ from: 30, to: 21, missing: [] });
    expect(bookId(plan([]), name)).toBe(bookId(plan([]), name));
  });
  it('늘려 놓은 달은 시간이 줄어도 빈칸 없이 다시 놓는다', () => {
    const p = plan([book('가', 10)], [['3', name, '-옛']]), w = put2(view(p), p, MAR), s = setup(); s.calendar.offs = [{ id: 'o', from: '2026-03-31', to: '2026-03-31', name: '재량' }] as never;
    const v = view(p, w.board, s), y = { ...v, board: apply(v.board, replan(v, [p], TODAY, NONE)) };
    expect(openOf(y)).toHaveLength(20);
    expect(openOf(y).every((k) => at(y, k)!.n?.length)).toBe(true);
  });
});
