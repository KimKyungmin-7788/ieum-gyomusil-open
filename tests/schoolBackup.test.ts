// 학교 자료 백업: 지운 것이 그대로 돌아오고, 있는 것은 덮어쓰지 않는다. 실제 보안 규칙을 거친다.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';

const fire = vi.hoisted(() => ({ auth: { currentUser: { uid: 'oa' } }, db: null as unknown }));
vi.mock('../src/firebase', () => fire);
const { checkBackup, compareBackup, daysSince, openBackup, readSchool, restoreRows, sealBackup } = await import('../src/lib/schoolBackup');

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const S = 'K10_7000010';
let env: RulesTestEnvironment;
const admin = async <T,>(job: (at: (path: string) => any, col: (path: string) => any) => Promise<T>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  let out: T;
  await env.withSecurityRulesDisabled(async (c) => void (out = await job((p) => c.firestore().doc(`schools/${S}/${p}`), (p) => c.firestore().collection(`schools/${S}/${p}`))));
  return out!;
};
const seed = (path: string, data: Body) => admin((at) => at(path).set(data));
const read = (path: string) => admin(async (at) => (await at(path).get()).data() as Body | undefined);
const drop = (path: string) => admin((at) => at(path).delete());
const pick = (b: Parameters<typeof compareBackup>[0], now: Body, year = 2026) => compareBackup(b, now, year);
const take = async (year = 2026) => ({ schoolId: S, year, savedOn: '2026-12-31', docs: await readSchool(S) });
const T = new Date('2026-12-01T00:00:00Z');
const mine = { author: '김교사', createdBy: 'd1', createdAt: T };
const URL_ = 'https://docs.google.com/spreadsheets/d/a';
const FULL: Record<string, Body> = {
  'events/e1': { date: '2027-01-20', content: '졸업식 연습', dept: '교무부', ...mine },
  'weekly/w1': { date: '2027-01-04', content: '학급 정리', dept: '학생부', note: '금요일까지', ...mine, updatedAt: T },
  'weeklyNotes/2027-01-04': { text: '공지', by: '김교사', updatedAt: T },
  'schedules/2026': { items: [{ id: 's1', name: '개학식', from: '2027-02-01', to: '2027-02-01', c: [], h: false }, { id: 's2', name: '졸업식', from: '2027-02-10', to: '2027-02-10', c: ['high'], h: false }], kept: ['x'], updatedAt: T },
  'timetables/middle': { classes: [{ name: '1-1', homeroom: '가', cells: { '1-1': { s: '국어' } } }, { name: '1-2', homeroom: '나', cells: {} }], periods: [{ label: '1교시' }], updatedAt: T, updatedBy: '김교사', updatedUid: 'd1' },
  'rooms/r1': { name: '체육관', managerName: '김교사', order: 0 },
  'rooms/r1/fixed/current': { from: '2026-12-01', to: '2027-02-28', cells: { '1-0': '1-1 체육' }, off: { '2026-12-07': [0] }, updatedBy: '김교사' },
  'floors/f1': { name: '1층', order: 0, image: 'data:image/png;base64,AAAA', updatedBy: '김교사', updatedAt: T },
  'collects/c1': { title: '연수 시간', dept: '연구부', due: '2027-01-10', target: '전체', url: URL_, ...mine },
  'forms/f1': { title: '결보강 신청서', dept: '교무부', kind: '한글 파일', url: URL_, ...mine },
  'manuals/m1': { title: '안전사고 처리', dept: '학생부', url: '', pages: 2, parts: 2, ...mine, updatedAt: T },
  'manuals/m1/parts/0': { pages: [{ n: 1, t: '첫 쪽' }] },
  'manuals/m1/parts/1': { pages: [{ n: 2, t: '둘째 쪽' }] },
  'config/staff': { items: [{ id: 'a', dept: '교무부', name: '홍길동', role: '부장', duty: '총괄' }, { id: 'b', dept: '연구부', name: '이몽룡', role: '', duty: '' }], updatedAt: T },
  'config/students': { classes: [{ course: 'middle', name: '1-1', boys: 3, girls: 2 }], year: 2026, updatedBy: '대표', updatedAt: T },
  'config/departments': { names: ['교무부', '연구부'] },
  'config/periods': { periods: [{ label: '1교시', start: '09:00', end: '09:40' }] },
};
const SECRET: Record<string, Body> = {
  'visitors/v1': { name: '방문자비밀', createdBy: 'd1' },
  'repairs/p1': { symptom: '고장비밀' },
  'roomPins/r1': { pin: '9731' },
  'bookings/r1_2027-01-04_0': { text: '예약비밀', author: '김교사' },
  'devices/d1': { code: '482917', deviceName: '기기비밀' },
};

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ieum-backup', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  fire.db = env.authenticatedContext('oa', { email: 'owner@a.kr', email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore() as unknown as Firestore;
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled((c) => c.firestore().doc(`schools/${S}`).set({ name: '시험', status: 'approved', academicYear: 2026 }));
  await seed('admin/roles', { ownerEmail: 'owner@a.kr', ownerName: '대표', subAdmins: [], subAdminEmails: [] });
  await seed('private/code', { code: '482917' });
  for (const [p, d] of Object.entries({ ...FULL, ...SECRET })) await seed(p, d);
});

describe('학교 자료 백업', () => {
  it('정한 자료만 담고 방문자, 고장신고, PIN, 예약, 코드, 기기 번호는 담지 않는다', async () => {
    const b = await take();
    expect(Object.keys(b.docs).sort()).toEqual(Object.keys(FULL).sort());
    const all = JSON.stringify(b);
    for (const x of ['방문자비밀', '고장비밀', '9731', '예약비밀', '기기비밀', '482917', 'createdBy', 'updatedUid', 'createdAt']) expect(all).not.toContain(x);
  });

  it('맞는 비밀번호로만 열리고, 다른 파일과 다른 학교 파일은 까닭을 알린다', async () => {
    const b = await take();
    const file = await sealBackup(b, '백업비밀번호1');
    expect(await openBackup(file, '백업비밀번호1', S)).toEqual(b);
    expect(new TextDecoder().decode(await file.arrayBuffer())).not.toContain('홍길동');
    await expect(openBackup(file, '틀린비밀번호', S)).rejects.toThrow('비밀번호가 맞지 않거나');
    await expect(openBackup(file.slice(0, file.size - 5), '백업비밀번호1', S)).rejects.toThrow('손상');
    await expect(openBackup(new Blob(['그냥 글']), '백업비밀번호1', S)).rejects.toThrow('백업 파일이 아닙니다');
    await expect(openBackup(file, '백업비밀번호1', 'K10_1')).rejects.toThrow('다른 학교');
  });

  it('바뀐 것이 없으면 되살릴 것도 없다', async () => {
    const b = await take();
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 0 });
  });

  it('지운 것이 모두 그대로 돌아온다', async () => {
    const b = await openBackup(await sealBackup(await take(), 'password1'), 'password1', S);
    for (const p of ['events/e1', 'weekly/w1', 'weeklyNotes/2027-01-04', 'rooms/r1/fixed/current', 'rooms/r1', 'floors/f1', 'collects/c1', 'forms/f1', 'manuals/m1/parts/0', 'manuals/m1/parts/1', 'manuals/m1', 'config/students', 'config/periods']) await drop(p);
    await seed('schedules/2026', { ...FULL['schedules/2026'], items: FULL['schedules/2026'].items.slice(0, 1) });
    await seed('timetables/middle', { ...FULL['timetables/middle'], classes: FULL['timetables/middle'].classes.slice(1) });
    await seed('config/staff', { items: FULL['config/staff'].items.slice(1), updatedAt: T });
    await seed('config/departments', { names: ['연구부'] });
    const { lost, changed } = pick(b, await readSchool(S));
    expect(changed).toBe(0);
    expect(lost.map((r) => `${r.group}: ${r.title}`)).toEqual(['월중행사: 졸업식 연습', '주간업무: 공지사항: 공지', '주간업무: 학급 정리', '학사일정: 졸업식', '시간표: 중 1-1', '업무분장: 교무부 홍길*', '학적현황: 중 1-1, 남 3명 여 2명', '부서 목록: 교무부', '특별실: 체육관', '하루 교시: 하루 교시', '교실 위치: 1층', '취합·서식: 서식: 결보강 신청서', '취합·서식: 연수 시간', '매뉴얼: 안전사고 처리, 2쪽']);
    await restoreRows(S, b, lost, '대표');
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 0 });
    expect(await read('events/e1')).toMatchObject({ content: '졸업식 연습', author: '김교사', createdBy: 'oa' });
    expect(await read('rooms/r1/fixed/current')).toEqual(FULL['rooms/r1/fixed/current']);
    expect(await read('manuals/m1/parts/1')).toEqual(FULL['manuals/m1/parts/1']);
    expect((await read('config/staff'))!.items.map((x: Body) => x.name)).toEqual(['홍길*', '이몽*']);
    expect((await read('schedules/2026'))!.kept).toEqual(['x']);
    expect((await read('timetables/middle'))!.classes.map((x: Body) => x.name)).toEqual(['1-1', '1-2']);
  });

  it('고친 것은 수만 세고, 고른 것만 넣으며, 그사이 다시 생긴 것은 덮어쓰지 않는다', async () => {
    const b = await take();
    await seed('collects/c1', { ...FULL['collects/c1'], title: '고친 제목' });
    await seed('config/staff', { items: [{ ...FULL['config/staff'].items[0], role: '고친 직위' }], updatedAt: T });
    await drop('events/e1');
    await drop('weekly/w1');
    const { lost, changed } = pick(b, await readSchool(S));
    expect(changed).toBe(2);
    expect(lost.map((r) => r.title)).toEqual(['졸업식 연습', '학급 정리', '연구부 이몽*']);
    await seed('events/e1', { ...FULL['events/e1'], content: '다시 넣은 행사' });
    await seed('config/staff', { items: [{ ...FULL['config/staff'].items[0], role: '고친 직위' }, { id: 'c', dept: '학생부', name: '성춘향', role: '', duty: '' }], updatedAt: T });
    expect(await restoreRows(S, b, [lost[0], lost[2]], '대표')).toBe(1);
    expect((await read('events/e1'))!.content).toBe('다시 넣은 행사');
    expect(await read('weekly/w1')).toBeUndefined();
    expect((await read('collects/c1'))!.title).toBe('고친 제목');
    expect((await read('config/staff'))!.items.map((x: Body) => `${x.name} ${x.role}`)).toEqual(['홍길* 고친 직위', '이몽* ', '성춘* ']);
  });

  it('지우고 똑같이 다시 넣은 것은 잃은 것으로 보지 않는다', async () => {
    const b = await take();
    await drop('events/e1');
    await seed('events/e9', { ...FULL['events/e1'], author: '이교사', createdBy: 'd2' });
    await seed('schedules/2026', { ...FULL['schedules/2026'], items: FULL['schedules/2026'].items.map((x: Body) => ({ ...x, id: `새${x.id}` })) });
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 0 });
  });

  it('매뉴얼은 글만 바뀌어도 고친 것 하나로 센다', async () => {
    const b = await take();
    await seed('manuals/m1/parts/0', { pages: [{ n: 1, t: '고친 글' }] });
    await seed('manuals/m1/parts/1', { pages: [{ n: 2, t: '이것도 고침' }] });
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 1 });
    await seed('manuals/m1', { ...FULL['manuals/m1'], title: '새 이름' });
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 1 });
  });

  it('다른 주에 같은 글의 공지가 있어도 지운 공지를 찾는다', async () => {
    await seed('weeklyNotes/2027-01-11', FULL['weeklyNotes/2027-01-04']);
    const b = await take();
    await drop('weeklyNotes/2027-01-04');
    expect(pick(b, await readSchool(S)).lost.map((r) => r.key)).toEqual(['weeklyNotes/2027-01-04']);
  });

  it('빈 글로 지운 주간 공지도 되살린다', async () => {
    const b = await take();
    await seed('weeklyNotes/2027-01-04', { text: '', by: '이교사', updatedAt: T });
    const { lost, changed } = pick(b, await readSchool(S));
    expect([lost.map((r) => r.title), changed]).toEqual([['공지사항: 공지'], 0]);
    expect(await restoreRows(S, b, lost, '대표')).toBe(1);
    expect(await read('weeklyNotes/2027-01-04')).toMatchObject({ text: '공지', by: '김교사' });
  });

  it('특별실 순서 번호가 겹치면 맨 뒤로 보낸다', async () => {
    const b = await take();
    await drop('rooms/r1/fixed/current');
    await drop('rooms/r1');
    await seed('rooms/r2', { name: '새 방', managerName: '', order: 0 });
    await restoreRows(S, b, pick(b, await readSchool(S)).lost, '대표');
    expect((await read('rooms/r1'))!.order).toBe(1);
  });

  it('목록을 고르는 사이 새 학년도가 시작되면 지난 명단을 섞지 않는다', async () => {
    const b = await take();
    await seed('config/staff', { items: [], updatedAt: T });
    const { lost, year } = await checkBackup(S, b);
    expect([lost.map((r) => r.group), year]).toEqual([['업무분장', '업무분장'], 2026]);
    await env.withSecurityRulesDisabled((c) => c.firestore().doc(`schools/${S}`).update({ academicYear: 2027 }));
    await expect(restoreRows(S, b, lost, '대표')).rejects.toThrow('새 학년도가 시작되어');
    expect((await read('config/staff'))!.items).toEqual([]);
    expect((await checkBackup(S, b)).lost).toEqual([]);
  });

  it('지난 학년도 백업은 업무분장, 시간표, 학적현황을 되살리지 않는다', async () => {
    const b = await take(2025);
    for (const p of ['config/staff', 'config/students', 'timetables/middle', 'events/e1']) await drop(p);
    expect(pick(b, await readSchool(S)).lost.map((r) => r.group)).toEqual(['월중행사']);
  });

  it('한도를 넘으면 까닭을 알리고 그대로 둔다', async () => {
    const b = await take();
    const names = Array.from({ length: 60 }, (_, i) => `부서${i}`);
    await seed('config/departments', { names });
    await expect(restoreRows(S, b, pick(b, await readSchool(S)).lost, '대표')).rejects.toThrow('60건까지');
    expect((await read('config/departments'))!.names).toEqual(names);
  });

  it('많은 자료와 큰 평면도도 나눠 넣는다', async () => {
    const docs: Record<string, Body> = {};
    for (let i = 0; i < 260; i++) docs[`events/m${i}`] = { date: '2027-01-20', content: `행사 ${i}`, dept: '교무부', author: '김교사' };
    for (let i = 0; i < 12; i++) docs[`floors/m${i}`] = { name: `${i}층`, order: i, image: `data:image/png;base64,${'A'.repeat(950_000)}`, updatedBy: '' };
    const b = { schoolId: S, year: 2026, savedOn: '2026-12-31', docs };
    const { lost } = pick(b, await readSchool(S));
    expect(lost).toHaveLength(272);
    await restoreRows(S, b, lost, '대표');
    expect(pick(b, await readSchool(S))).toEqual({ lost: [], changed: 0 });
  }, 40_000);

  it('지난 날수를 센다', () => {
    expect(daysSince('2026-11-27', '2026-12-31')).toBe(34);
    expect(daysSince('2026-12-31', '2026-12-31')).toBe(0);
  });
});
