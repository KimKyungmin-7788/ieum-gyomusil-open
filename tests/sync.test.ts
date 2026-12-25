// 내교실 맞추기: 서버 하나와 PC 두 대를 흉내 내어 어떤 상황에서도 쓴 글이 사라지지 않는지 본다.
import { beforeEach, describe, expect, it } from 'vitest';
import { apply, type Board } from '../src/myclass/board';
import { initialPlan, type Plan } from '../src/myclass/plan';
import { initialSetup, type Setup } from '../src/myclass/setup';
import type { Meta } from '../src/myclass/store';
import { SETUP, syncOnce, type Cloud, type CloudDoc, type Local } from '../src/myclass/sync';

let docs: Map<string, CloudDoc>;
let online: boolean;
/** 서버로 보낸 글 전부 */
let sent: string[];
const net = () => { if (!online) throw new Error('offline'); };
const cloud: Cloud = {
  async read() { net(); return new Map(docs); },
  async write(id, data, base) {
    net(); sent.push(data);
    if ((docs.get(id)?.rev ?? 0) !== base) return false;
    docs.set(id, { data, rev: base + 1 }); return true;
  },
  async remove(id, base) { net(); if (docs.has(id) && docs.get(id)!.rev !== base) return false; docs.delete(id); return true; },
  async clear() { docs.clear(); },
};

function pc() {
  const d = { plans: [] as Plan[], setup: initialSetup() as Setup, board: {} as Board, meta: new Map<string, Meta>(), copied: [] as string[] };
  const local: Local = {
    plans: () => d.plans,
    setup: () => d.setup,
    board: () => d.board,
    async putBoard(b) { d.board = b; },
    async putPlans(ps) { for (const p of ps) d.plans = [...d.plans.filter((x) => x.id !== p.id), p]; },
    async dropPlan(id) { d.plans = d.plans.filter((p) => p.id !== id); },
    async putSetup(s) { d.setup = s; },
    async putMeta() {}, async dropMeta() {},
    copied: (_, copy) => { d.copied.push(copy); },
  };
  return {
    d, local,
    /** 앱처럼 다시 맞출 것이 없을 때까지 돈다(useSync). 5번 안에 끝나지 않으면 맴도는 것이다. */
    async sync(full = true) {
      let r = await syncOnce(cloud, local, d.meta, full);
      for (let i = 0; r.again; i++) { if (i === 5) throw new Error('끝나지 않음'); r = await syncOnce(cloud, local, d.meta, true); }
      return r;
    },
    add(subject: string) { const p = { ...initialPlan(), subject }; d.plans = [...d.plans, p]; return p.id; },
    write(id: string, content: string) {
      d.plans = d.plans.map((p) => (p.id === id ? { ...p, updatedAt: Date.now(), blocks: { ...p.blocks, '1학기': p.blocks['1학기'].map((b, i) => (i ? b : { ...b, content })) } } : p));
    },
    text: (id: string) => d.plans.find((p) => p.id === id)?.blocks['1학기'][0].content,
    texts: () => d.plans.map((p) => p.blocks['1학기'][0].content).sort(),
    subjectAt(cell: string, v: string) { d.setup = { ...d.setup, updatedAt: Date.now(), timetable: { ...d.setup.timetable, cells: { ...d.setup.timetable.cells, [cell]: v } } }; },
    block(k: string, t: string | null, now = Date.now()) { d.board = apply(d.board, { [k]: t === null ? null : { id: t, s: '국어', t } }, now); },
    lesson: (k: string) => d.board[k]?.b?.t,
    student(name: string, note = '', level = '') { d.setup = { ...d.setup, updatedAt: Date.now(), students: [...d.setup.students, { id: name, name, level, levels: {}, note }] }; },
  };
}
let a: ReturnType<typeof pc>, b: ReturnType<typeof pc>, id: string;
beforeEach(async () => {
  docs = new Map(); online = true; sent = [];
  a = pc(); b = pc();
  id = a.add('국어'); a.write(id, '처음');
  await a.sync(); await b.sync();
});

describe('계획', () => {
  it('다른 PC에서 이어지고, 바뀐 것이 없으면 다시 보내지 않는다', async () => {
    expect(b.text(id)).toBe('처음');
    const n = sent.length;
    await a.sync(); await b.sync(); await b.sync(false);
    expect(sent.length).toBe(n);
  });
  it('한쪽만 고치면 다른 쪽이 받는다', async () => {
    b.write(id, '나에서 고침'); await b.sync(false); await a.sync();
    expect(a.text(id)).toBe('나에서 고침');
    expect(a.d.plans).toHaveLength(1);
  });
  it('양쪽에서 고치면 둘 다 남는다', async () => {
    a.write(id, '가 글'); b.write(id, '나 글');
    await a.sync(false); await b.sync(false); await a.sync();
    expect(b.texts()).toEqual(['가 글', '나 글']);
    expect(a.texts()).toEqual(['가 글', '나 글']);
    expect(b.d.copied).toHaveLength(1);
  });
  it('양쪽에서 똑같이 고치면 하나로 둔다', async () => {
    a.write(id, '같은 글'); b.write(id, '같은 글');
    await a.sync(); await b.sync();
    expect(b.d.plans).toHaveLength(1);
  });
  it('보기 상태만 다른 것은 고친 것이 아니다', async () => {
    b.d.plans = b.d.plans.map((p) => ({ ...p, editing: true, semester: '2학기' as const }));
    a.write(id, '가 글'); await a.sync(); await b.sync();
    expect(b.texts()).toEqual(['가 글']);
    expect(b.d.plans[0].semester).toBe('2학기');
  });
  it('지운 계획은 다른 PC에서도 지워지고, 고친 쪽이 있으면 남는다', async () => {
    const id2 = a.add('수학'); await a.sync(); await b.sync();
    a.d.plans = []; b.write(id2, '고치는 중');
    await a.sync(false); await b.sync();
    expect(b.d.plans.map((p) => p.id)).toEqual([id2]);
    await a.sync();
    expect(a.text(id2)).toBe('고치는 중');
  });
  it('다른 PC에서 고친 계획을 모르고 지우면 되살아난다', async () => {
    b.write(id, '나 글'); await b.sync();
    a.d.plans = []; await a.sync(false);
    expect(a.text(id)).toBe('나 글');
  });
  it('인터넷이 끊기면 기기에 남고, 이어지면 보낸다', async () => {
    online = false; a.write(id, '끊긴 동안');
    await expect(a.sync(false)).rejects.toThrow();
    expect(a.text(id)).toBe('끊긴 동안');
    online = true; await a.sync(); await b.sync();
    expect(b.text(id)).toBe('끊긴 동안');
  });
  it('서버 내용을 받는 사이에 쓴 글을 덮지 않는다', async () => {
    b.write(id, '나 글'); await b.sync();
    const slow: Cloud = { ...cloud, async read() { const r = await cloud.read(); a.write(id, '받는 사이에 쓴 글'); return r; } };
    // 읽기가 끝난 뒤 바로 고친 상황
    const r = await syncOnce(slow, a.local, a.d.meta, true);
    expect(r.again).toBe(true);
    expect(a.text(id)).toBe('받는 사이에 쓴 글');
    await a.sync();
    expect(a.texts()).toEqual(['나 글', '받는 사이에 쓴 글']);
  });
  it('교과를 다시 고르는 중인 계획을 서버에서 지우지 않는다', async () => {
    a.d.plans = a.d.plans.map((p) => ({ ...p, subject: null })); await a.sync();
    expect(docs.has(id)).toBe(true);
  });
  it('기기 자료를 모두 지워도(잠금 비밀번호 분실) 계정에서 돌아온다', async () => {
    const fresh = pc(); await fresh.sync();
    expect(fresh.text(id)).toBe('처음');
    expect(docs.has(id)).toBe(true);
  });
  it('한쪽은 단원을 넣고 다른 쪽은 계획을 고쳐도 원래 계획에 단원이 남는다', async () => {
    const add = (x: ReturnType<typeof pc>, u: string) => { x.d.plans = x.d.plans.map((p) => (p.id === id ? { ...p, updatedAt: Date.now(), books: [...(p.books ?? []), { id: u, name: u, items: ['가'] }] } : p)); };
    a.write(id, '갑이 고침'); add(b, '을 단원'); await a.sync(); await b.sync(); await a.sync();
    for (const x of [a, b]) expect(x.d.plans.find((p) => p.id === id)!.books?.map((u) => u.id)).toEqual(['을 단원']);
    // 단원만 다르면 사본을 만들지 않고 모은다
    const n = b.d.copied.length + a.d.copied.length;
    add(a, '갑 둘째'); add(b, '을 둘째'); await a.sync(); await b.sync(); await a.sync();
    for (const x of [a, b]) expect(x.d.plans.find((p) => p.id === id)!.books?.map((u) => u.id).sort()).toEqual(['갑 둘째', '을 단원', '을 둘째']);
    expect(a.d.copied.length + b.d.copied.length).toBe(n);
  });
  it('계정 자료를 지우면 다른 PC의 사본도 지워진다', async () => {
    await cloud.clear(); await b.sync();
    expect(b.d.plans).toHaveLength(0);
  });
});

describe('학급 설정과 학생', () => {
  it('시간표는 이어지고 학생 명단은 서버로 가지 않는다', async () => {
    a.student('홍길동', '그림 카드를 좋아함', '나'); a.subjectAt('1-1', '국어');
    await a.sync(); await b.sync();
    expect(b.d.setup.timetable.cells['1-1']).toBe('국어');
    expect(b.d.setup.students).toHaveLength(0);
    expect(sent.join()).not.toMatch(/홍길동|길동|그림 카드|students/);
  });
  it('다른 PC의 시간표를 받아도 이 PC의 학생은 남고, 없어진 수준은 아래 단계로 옮긴다', async () => {
    b.student('김하늘', '', '마');
    a.d.setup = { ...a.d.setup, updatedAt: 1, levelDefs: a.d.setup.levelDefs.slice(0, 3) };
    await a.sync(); await b.sync();
    expect(b.d.setup.students.map((s) => [s.name, s.level])).toEqual([['김하늘', '다']]);
  });
  it('양쪽에서 고치면 덮지 않고 묻는다', async () => {
    a.subjectAt('1-1', '국어'); await a.sync();
    b.subjectAt('1-1', '수학');
    const r = await b.sync();
    expect(r.clash).not.toBeNull();
    expect(b.d.setup.timetable.cells['1-1']).toBe('수학');
    expect(docs.get(SETUP)!.data).toContain('국어');
  });
  it('계획에 학생 이름이 있으면 보내지 않고, 이름이 아니라고 하면 보낸다', async () => {
    a.student('홍길동'); a.write(id, '길동이와 책 읽기');
    const n = sent.length, r = await a.sync();
    expect(r.blocked[id]).toEqual(['길동']);
    expect(sent.length).toBe(n);
    a.d.meta.set(id, { ...a.d.meta.get(id)!, ok: ['길동'] });
    expect((await a.sync()).blocked).toEqual({});
    await b.sync();
    expect(b.text(id)).toBe('길동이와 책 읽기');
  });
});

describe('수업 블록', () => {
  const X = '2026-10-14-1', Y = '2026-10-15-1', Z = '2026-11-02-1';
  it('열흘 치씩 저장되고 다른 PC에서 이어지며, 바뀐 것이 없으면 다시 보내지 않는다', async () => {
    a.block(X, '가'); a.block(Z, '나'); await a.sync(false); await b.sync();
    expect([b.lesson(X), b.lesson(Z)]).toEqual(['가', '나']);
    expect([...docs.keys()].filter((k) => k.startsWith('board:'))).toEqual(['board:2026-10-2', 'board:2026-11-1']);
    const n = sent.length;
    await a.sync(); await b.sync(); await b.sync(false);
    expect(sent.length).toBe(n);
    // 한 곳만 고치면 그 문서만 보낸다
    a.block(Z, '다'); await a.sync(false);
    expect(sent.length).toBe(n + 1);
  });
  it('양쪽에서 다른 칸을 고치면 모두 남고, 같은 칸은 나중 것이 남는다', async () => {
    a.block(X, '처음', 100); await a.sync(); await b.sync();
    a.block(X, '가', 200); a.block(Y, '가만', 200); b.block(X, '나', 300); b.block('2026-10-16-1', '나만', 300);
    await a.sync(false); await b.sync(false); await a.sync();
    for (const pc of [a, b]) expect([pc.lesson(X), pc.lesson(Y), pc.lesson('2026-10-16-1')]).toEqual(['나', '가만', '나만']);
    expect(a.d.plans).toHaveLength(1);
  });
  it('한쪽에서 비운 칸이 다른 쪽의 옛 내용으로 되살아나지 않는다', async () => {
    a.block(X, '가', 100); await a.sync(); await b.sync();
    a.block(X, null, 200); await a.sync(false); b.block(Y, '나', 300); await b.sync(false); await a.sync();
    for (const pc of [a, b]) expect(pc.d.board[X].b).toBeNull();
  });
  it('인터넷이 끊긴 동안 고친 것도, 받는 사이에 고친 것도 남는다', async () => {
    online = false; a.block(X, '끊긴 동안'); await expect(a.sync(false)).rejects.toThrow();
    online = true; b.block(Y, '나'); await b.sync();
    const slow: Cloud = { ...cloud, async read() { const r = await cloud.read(); a.block(Z, '받는 사이'); return r; } };
    await syncOnce(slow, a.local, a.d.meta, true); await a.sync(); await b.sync();
    for (const pc of [a, b]) expect([pc.lesson(X), pc.lesson(Y), pc.lesson(Z)]).toEqual(['끊긴 동안', '나', '받는 사이']);
  });
  it('같은 블록을 양쪽에서 다른 칸으로 옮겨도 하나만 남고, 밀려난 블록은 사라지지 않는다', async () => {
    const put = (p: typeof a, patch: Parameters<typeof apply>[1], now: number) => { p.d.board = apply(p.d.board, patch, now); };
    const x = { id: 'x', s: '국어', t: '가' }, y = { id: 'y', s: '수학', t: '나' }, W = '2026-11-20-2';
    put(a, { [X]: x, [Y]: y }, 100); await a.sync(); await b.sync();
    put(a, { [X]: y, [Y]: x }, 200); put(b, { [X]: null, [W]: x }, 300);
    await a.sync(false); await b.sync(false); await a.sync(); await b.sync();
    for (const p of [a, b]) {
      expect(Object.values(p.d.board).flatMap((c) => c.b?.id ?? []).sort()).toEqual(['x', 'y']);
      expect(p.lesson(W)).toBe('가');
    }
    expect(a.d.board).toEqual(b.d.board);
  });
  it('학생 이름이 있으면 보내지 않고, 다른 PC에서 고친 것은 그래도 받는다', async () => {
    a.student('홍길동'); a.block(X, '길동이 상담'); b.block(Y, '나'); await b.sync();
    const r = await a.sync();
    expect(r.blocked['board:2026-10-2']).toEqual(['길동']);
    expect(sent.join()).not.toContain('길동');
    expect(a.lesson(Y)).toBe('나');
    a.d.meta.set('board:2026-10-2', { ...a.d.meta.get('board:2026-10-2') ?? { id: 'board:2026-10-2', rev: 0, hash: '' }, ok: ['길동'] });
    expect((await a.sync()).blocked).toEqual({});
  });
  it('계정 자료를 지우면 다른 PC의 블록도 지워지고, 계획으로 오해하지 않는다', async () => {
    a.block(X, '가'); await a.sync(); await b.sync();
    await cloud.clear(); await b.sync();
    expect(b.d.board).toEqual({});
    expect(b.d.plans).toHaveLength(0);
    expect(docs.size).toBe(0);
  });
});
