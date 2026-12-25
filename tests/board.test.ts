// 내교실 수업 블록: 연간계획으로 놓기, 옮기기, 밀기, 당기기, 굳히기, 합치기
import { describe, expect, it } from 'vitest';
import { apply, at, baseOf, copyOf, freeze, merge, move, pull, outdated, push, rebuild, write, replaceBoard, settle, slotsOf, spread, strays, undoOf, type Board, type View } from '../src/myclass/board';
import { initialPlan, newBlock, type Plan } from '../src/myclass/plan';
import { initialSetup, type Setup } from '../src/myclass/setup';

const setup = (cells: Record<string, string>, offs: Setup['calendar']['offs'] = [], periods = 2): Setup => ({
  ...initialSetup(), timetable: { periods, cells },
  calendar: { year: 2026, terms: [{ start: '2026-03-03', end: '2026-07-20' }, { start: '2026-10-12', end: '2026-10-30' }], offs },
});
const plan = (subject: string, rows: [string, string, string?][], createdAt = 1): Plan => ({
  ...initialPlan(), subject, createdAt, blocks: { '1학기': [], '2학기': rows.map(([m, content, unit = '']) => ({ ...newBlock(m), content, unit })) },
});
// 2학기 월요일은 10월 12·19·26일, 수요일은 14·21·28일. 국어는 월·수 1교시, 수학은 월요일 2교시
const CELLS = { '1-1': '국어', '3-1': '국어', '1-2': '수학' };
const KO = ['2026-10-12-1', '2026-10-14-1', '2026-10-19-1', '2026-10-21-1', '2026-10-26-1', '2026-10-28-1'];
const view = (board: Board = {}, s = setup(CELLS), plans = [plan('국어', [['10', '-가 · 나\n-다\n-라\n-마\n-바']])]): View => { const slots = slotsOf(s); return { board, slots, base: baseOf(slots, plans) }; };
const texts = (v: View) => KO.map((k) => at(v, k)?.t ?? '공강').join(' ');
const on = (v: View, patch: ReturnType<typeof move>): View => ({ ...v, board: apply(v.board, patch, 100) });

describe('연간계획으로 놓기', () => {
  it('활동을 시간 수에 맞춰 묶거나 잇는다', () => {
    expect(spread(['1', '2', '3', '4', '5'], 2)).toEqual(['1 · 2', '3 · 4 · 5']);
    expect(spread(['1', '2'], 5)).toEqual(['1', '1', '1', '2', '2']);
    expect(spread([], 2)).toEqual(['', '']);
    expect(spread(['1'], 0)).toEqual([]);
  });
  it('묶인 활동을 풀어 순서대로 놓고, 계획이 없는 교과는 이름만 놓는다', () => {
    const v = view();
    expect(texts(v)).toBe('가 나 다 라 마 바');
    expect(at(v, '2026-10-12-2')).toMatchObject({ s: '수학', t: '' });
    expect(at(v, '2026-10-13-1')).toBeNull();
  });
  it('같은 달을 두 행에 쓰면 잇고, 내용이 없으면 단원을 쓰고, 여러 계획이면 먼저 만든 것을 쓴다', () => {
    const p = plan('국어', [['10', '-가\n-나\n-다'], ['10월', '', '1. 단원']]);
    expect(texts(view({}, setup(CELLS), [plan('국어', [['10', '-나중']], 9), p]))).toBe('가 가 나 다 다 1. 단원');
  });
  it('묶은 달은 두 달의 시간에 이어서 놓는다', () => {
    const s = setup(CELLS); s.calendar.terms[1] = { start: '2026-10-26', end: '2026-11-04' };
    const v = view({}, s, [plan('국어', [['10,11', '-가\n-나\n-다\n-라']])]);
    expect(v.slots.filter((x) => x.term === 1 && x.subject === '국어').map((x) => at(v, x.k)!.t)).toEqual(['가', '나', '다', '라']);
  });
});

describe('블록 다루기', () => {
  it('빈 칸으로 옮기고, 블록이 있으면 자리를 바꾸고, 되돌린다', () => {
    const v = view(), empty = '2026-10-13-1';
    const p = move(v, KO[0], empty), a = on(v, p);
    expect([at(a, KO[0]), at(a, empty)?.t]).toEqual([null, '가']);
    const b = on(v, move(v, KO[0], '2026-10-12-2'));
    expect([at(b, KO[0])?.s, at(b, '2026-10-12-2')?.t]).toEqual(['수학', '가']);
    const back = { ...a, board: apply(a.board, undoOf(v.board, p), 100) };
    expect(texts(back)).toBe(texts(v));
    expect(at(back, empty)).toBeNull();
  });
  it('옮긴 블록은 번호가 그대로이고 복사본은 새 번호다', () => {
    const v = view(), a = on(v, move(v, KO[0], '2026-10-13-1'));
    expect(at(a, '2026-10-13-1')!.id).toBe(at(v, KO[0])!.id);
    expect(copyOf(at(v, KO[0])!).id).not.toBe(at(v, KO[0])!.id);
  });
  it('밀면 끝 차시가 자리 없는 수업으로 남고 하나도 사라지지 않는다', () => {
    const v = view(), a = on(v, push(v, KO[1]));
    expect(texts(a)).toBe('가 공강 나 다 라 마');
    expect(strays(a, '2026-10-14').map((k) => a.board[k].b!.t)).toEqual(['바']);
    // 두 번 밀어도 앞에 남긴 것을 덮지 않는다
    const b = on(a, push(a, KO[2]));
    expect(texts(b)).toBe('가 공강 공강 나 다 라');
    expect(strays(b, '2026-10-14').map((k) => b.board[k].b!.t).sort()).toEqual(['마', '바']);
  });
  it('밀다가 빈 칸을 만나면 거기서 멈춘다', () => {
    const v = on(view(), { [KO[3]]: null });
    expect(texts(on(v, push(v, KO[1])))).toBe('가 공강 나 다 마 바');
  });
  it('지운 자리를 뒤 차시로 당긴다', () => {
    const v = on(view(), { [KO[1]]: null });
    expect(texts(on(v, pull(v, KO[1], '국어')))).toBe('가 다 라 마 바 공강');
  });
  it('옮겨 온 다른 교과 시간도 순서에 넣고, 다른 교과 블록은 건드리지 않는다', () => {
    let v = view(); v = on(v, move(v, KO[0], '2026-10-12-2'));
    const a = on(v, push(v, '2026-10-12-2'));
    expect(at(a, KO[0])?.s).toBe('수학');
    expect(at(a, KO[1])?.t).toBe('가');
  });
});

describe('바뀐 시간표와 학사일정', () => {
  it('손대지 않은 칸은 새 시간표를 따르고, 손댄 칸은 그대로다', () => {
    const v = on(view(), { [KO[0]]: { id: 'a', t: '협의회' } });
    const w = view(v.board, setup({ '1-1': '과학', '3-1': '과학' }));
    expect(at(w, KO[0])?.t).toBe('협의회');
    expect(at(w, KO[1])?.s).toBe('과학');
  });
  it('수업 없는 날이 된 칸의 블록은 자리 없는 수업으로 알린다', () => {
    const v = on(view(), { [KO[2]]: { id: 'a', s: '국어', t: '중요한 수업' } });
    const w = view(v.board, setup(CELLS, [{ id: 'o', from: '2026-10-19', to: '2026-10-19', name: '재량휴업일' }]));
    expect(strays(w, '2026-10-14')).toEqual([KO[2]]);
    expect(strays(w, '2026-10-20')).toEqual([]);
  });
  it('굳힌 지난 칸은 시간표를 바꿔도 그대로이고, 교사가 고친 것을 덮지 않는다', () => {
    const v = on(view(), { [KO[1]]: { id: 'a', s: '국어', t: '고친 것' } });
    const board = freeze(v, '2026-10-12', '2026-10-19');
    const w = view(board, setup({ '2-1': '과학' }), []);
    expect(texts(w)).toBe('가 고친 것 공강 공강 공강 공강');
    expect(at(w, '2026-10-13-1')).toBeNull();
  });
});

describe('연간계획을 고쳤을 때', () => {
  const NEXT = [plan('국어', [['10', '-새1\n-새2\n-새3\n-새4\n-새5\n-새6']]), plan('수학', [['10', '-덧셈']])];
  const touch = (v: View, patch: ReturnType<typeof move>): View => ({ ...v, board: apply(settle(v, patch), patch, 100) });
  it('손대지 않은 교과는 새 계획을 따르고, 한 번 옮긴 교과는 그대로다', () => {
    const v = view(), w = view(touch(v, move(v, KO[0], '2026-10-13-1')).board, setup(CELLS), NEXT);
    expect(texts(w)).toBe('공강 나 다 라 마 바');
    expect(at(w, '2026-10-12-2')?.t).toBe('덧셈');
  });
  it('다시 놓기는 오늘 뒤만 새 계획으로 바꾸고, 직접 쓴 글과 고른 블록은 남긴다', () => {
    let v = view(); v = touch(v, move(v, KO[0], '2026-10-13-1'));
    v = touch(v, { [KO[3]]: { id: 'm', t: '협의회' } }); v = touch(v, { [KO[4]]: { id: 'keep', s: '국어', t: '기획함' } });
    const w = view(v.board, setup(CELLS), NEXT);
    const r = { ...w, board: apply(w.board, rebuild(w, '2026-10-14', (b) => b.id === 'keep'), 200) };
    expect(texts(r)).toBe('공강 나 새3 협의회 기획함 새6');
    // 다시 놓은 뒤에 또 옮겨도 그때 배치로 굳는다
    const again = touch(r, move(r, KO[2], '2026-10-20-1'));
    expect(texts(view(again.board, setup(CELLS), [])).split(' ').pop()).toBe('새6');
  });
});

describe('점검에서 나온 경우', () => {
  const P = [plan('국어', [['10', '-가\n-나\n-다\n-라\n-마\n-바']]), plan('수학', [['10', '-일\n-이\n-삼']])];
  const touch = (v: View, patch: ReturnType<typeof move>, now = 100): View => ({ ...v, board: apply(settle(v, patch), patch, now) });
  const ids = (b: Board) => Object.values(b).flatMap((c) => c.b?.id ?? []);
  it('앞으로 옮겨 둔 블록이 있는 채로 다시 놓고 또 옮겨도 번호가 겹치지 않는다', () => {
    let v = view({}, undefined, P); v = touch(v, move(v, KO[5], '2026-10-13-1'));
    v = touch(v, rebuild(v, '2026-10-13'), 200); v = touch(v, move(v, KO[2], '2026-10-20-1'), 300);
    expect(new Set(ids(v.board)).size).toBe(ids(v.board).length);
    expect(at({ ...v, board: merge(v.board, v.board) }, '2026-10-13-1')?.t).toBe('바');
  });
  it('자리 없는 수업이 있는 곳으로 또 밀려도 덮지 않는다', () => {
    let v = view({}, undefined, P); v = touch(v, push(v, KO[0]));
    const x = strays(v, '2026-10-14')[0];
    v = touch(v, move(v, KO[1], x)); v = touch(v, move(v, KO[1], KO[5]));
    v = touch(v, push(v, KO[4]));
    expect(Object.values(v.board).flatMap((c) => (c.b?.s === '국어' ? c.b.t : [])).sort()).toEqual(['가', '나', '다', '라', '마', '바']);
  });
  it('굳힌 뒤 시간표를 바꾸면 같은 차시가 두 번 나오지 않고, 예전 자리의 수업을 센다', () => {
    let v = view({}, undefined, P); v = touch(v, move(v, KO[5], '2026-10-29-1'));
    const w = view(v.board, setup({ '1-1': '수학', '3-1': '국어', '1-2': '국어' }), P);
    const shown = w.slots.map((x) => at(w, x.k)).filter((b) => b?.s === '국어' && b.t).map((b) => b!.t);
    expect(new Set(shown).size).toBe(shown.length);
    expect(outdated(w, '2026-10-11')).toEqual([KO[0], KO[2], KO[4]]);
  });
  it('쉬는 날이 된 칸의 수업을 다음 그 교과 시간부터 밀어 넣는다', () => {
    let v = view({}, undefined, P); v = touch(v, move(v, KO[5], '2026-10-29-1'));
    const w = view(v.board, setup(CELLS, [{ id: 'o', from: '2026-10-19', to: '2026-10-19', name: '재량휴업일' }]), P);
    const r = touch(w, push(w, KO[2]));
    expect([KO[3], KO[4], KO[5]].map((k) => at(r, k)?.t)).toEqual(['다', '라', '마']);
    expect(strays(r, '2026-10-14')).toEqual([]);
  });
  it('한쪽에서 옮기고 다른 쪽에서 글을 고치면 옮긴 자리에 고친 글이 있다', () => {
    const base = touch(view({}, undefined, P), {}).board, v = view(base, undefined, P);
    const a = touch(v, move(v, KO[0], '2026-10-13-1'), 300), b = touch(v, { [KO[0]]: { ...at(v, KO[0])!, t: '고친 글', m: 200 } }, 200);
    for (const m of [merge(a.board, b.board), merge(b.board, a.board)]) {
      expect(at({ ...v, board: m }, '2026-10-13-1')?.t).toBe('고친 글');
      expect(ids(m).filter((x) => x === KO[0])).toHaveLength(1);
    }
  });
  it('기획을 쓴 적 없는 수업에 한쪽이 기획을 쓰고 다른 쪽이 옮겨도 기획이 옮긴 자리에 남는다', () => {
    const v = view({}, undefined, P), id = at(v, KO[1])!.id, plan1 = { ...at(v, KO[1])!, l: { goal: '목표' } };
    for (const [ta, tb] of [[200, 300], [300, 200]]) {
      const a = touch(v, write(v, KO[1], id, plan1), ta);
      for (const p of [move(v, KO[1], '2026-10-13-1'), push(v, KO[1])]) {
        const b = touch(v, p, tb);
        for (const m of [merge(a.board, b.board), merge(b.board, a.board)]) expect(Object.values(m).filter((c) => c.b?.l?.goal === '목표')).toHaveLength(1);
      }
    }
  });
  it('기획이 있는 수업을 옮긴 뒤 다시 놓아도 같은 차시가 두 번 나오지 않는다', () => {
    let v = view({}, undefined, P); v = touch(v, write(v, KO[3], KO[3], { ...at(v, KO[3])!, l: { goal: '목표' } })); v = touch(v, move(v, KO[3], '2026-10-29-1'), 200);
    v = touch(v, rebuild(v, '2026-10-13', (b) => !!b.l), 300);
    expect(v.slots.filter((x) => at(v, x.k)?.t === '라').map((x) => x.k)).toEqual(['2026-10-29-1']);
  });
  it('마구 옮기고 밀고 합쳐도 사라지거나 두 벌이 되는 블록이 없고 두 컴퓨터가 같아진다', () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (let run = 0; run < 150; run++) {
      let a = view({}, undefined, P), b = a, now = 1000;
      const some = a.slots.filter((x) => x.term === 1 && x.p < 3).map((x) => x.k);
      for (let round = 0; round < 3; round++) {
        const step = (v: View) => { const k = some[rnd(some.length)], b0 = at(v, k); now += 1 + rnd(3); return touch(v, b0?.s && !rnd(3) ? push(v, k) : move(v, k, some[rnd(some.length)]), now); };
        for (let i = 0; i < 2; i++) { a = step(a); if (rnd(2)) b = step(b); }
        const m = merge(a.board, b.board), n = merge(b.board, a.board);
        expect(n).toEqual(m);
        a = { ...a, board: m }; b = { ...b, board: merge(m, b.board) };
        expect(b.board).toEqual(m);
        const all = [...new Set([...Object.keys(m), ...a.slots.filter((x) => x.term === 1).map((x) => x.k)])].flatMap((k) => { const x = at(a, k); return x?.s && k >= '2026-10' ? [`${x.s}${x.t}`] : []; });
        expect(all.sort(), `${run}-${round}`).toEqual(['국어가', '국어나', '국어다', '국어라', '국어마', '국어바', '수학삼', '수학이', '수학일']);
      }
    }
  });
});

describe('두 컴퓨터 합치기', () => {
  const b = (t: string) => ({ id: t, t });
  it('다른 칸은 모두 남고, 같은 칸은 나중에 고친 쪽이며, 순서와 관계없이 같다', () => {
    const x: Board = { a: { at: 5, b: b('가') }, c: { at: 9, b: null } }, y: Board = { b: { at: 6, b: b('나') }, c: { at: 8, b: b('다') } };
    expect(merge(x, y)).toEqual({ a: x.a, b: y.b, c: x.c });
    expect(merge(y, x)).toEqual(merge(x, y));
  });
  it('굳힌 것은 교사가 고친 것에 진다', () => {
    expect(merge({ a: { at: 100, b: b('고침') } }, { a: { at: 1, b: b('굳힘') } }).a.b!.t).toBe('고침');
  });
  it('시계가 늦은 컴퓨터에서 고쳐도 방금 고친 것이 이긴다', () => {
    const old: Board = { a: { at: 1000, b: b('앞') } };
    expect(merge(old, apply(old, { a: b('뒤') }, 10)).a.b!.t).toBe('뒤');
  });
  it('되돌려 계획대로가 된 칸이 다른 컴퓨터의 옛 내용으로 되살아나지 않는다', () => {
    const one = apply({}, { a: b('가') }, 10);
    expect(merge(one, apply(one, undoOf({}, { a: null }), 20)).a.b).toBeUndefined();
  });
  it('작업 파일로 바꾸면 파일에 없던 칸은 계획대로가 된다', () => {
    const old: Board = { a: { at: 5, b: b('앞') }, c: { at: 5, b: null } }, next = replaceBoard(old, { a: { at: 1, b: b('파일') } });
    expect([next.a.b!.t, next.c.b]).toEqual(['파일', undefined]);
    expect(merge(old, next)).toEqual(next);
  });
});
