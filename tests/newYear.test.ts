// 새 학년도 시작: 준비한 것만 바뀌고, 하나라도 막히면 아무것도 바뀌지 않는다. 실제 보안 규칙을 거친다.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, type Firestore } from 'firebase/firestore';

const fire = vi.hoisted(() => ({ auth: { currentUser: { uid: 'oa' } }, db: null as unknown }));
vi.mock('../src/firebase', () => fire);
vi.mock('../src/lib/session', () => ({ useSession: () => ({}) }));
const { cleanUpYear, startNewYear } = await import('../src/lib/newYear');
const { nextYearOf } = await import('../src/lib/year');
const { updateStaff } = await import('../src/lib/staff');
const { saveTimetable } = await import('../src/lib/timetable');

const S = 'K10_7000009';
let env: RulesTestEnvironment;
const user = (uid: string, email: string) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore() as unknown as Firestore;
const person = (dept: string, name: string) => ({ id: name, dept, name, role: '', duty: '' });
const tt = (name: string, updatedBy: string) => ({ classes: [{ name, homeroom: '', cells: {} }], periods: [{ label: '1교시' }], updatedBy });
const seed = (path: string, data: object) => env.withSecurityRulesDisabled((c) => c.firestore().doc(`schools/${S}${path}`).set(data));
const read = async (path: string) => {
  let v: Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
  await env.withSecurityRulesDisabled(async (c) => void (v = (await c.firestore().doc(`schools/${S}${path}`).get()).data()));
  return v;
};
const list = async (path: string) => {
  let v: Record<string, any>[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  await env.withSecurityRulesDisabled(async (c) => void (v = (await c.firestore().collection(`schools/${S}/${path}`).get()).docs.map((d) => d.data())));
  return v;
};

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ieum-newyear', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed('', { name: '시험', status: 'approved', academicYear: 2026 });
  await seed('/admin/roles', { ownerEmail: 'owner@a.kr', ownerName: '대표', subAdmins: [], subAdminEmails: ['sub@a.kr'] });
  await seed('/private/code', { code: '482917', academicYear: 2026 });
  await seed('/config/departments', { names: ['교무부', '학생부'] });
  await seed('/config/staff', { items: [person('교무부', '올해')] });
  await seed('/config/students', { classes: [{ course: 'elem', name: '올해반', boys: 3, girls: 2 }], year: 2026, updatedBy: '대표', updatedAt: new Date() });
  await seed('/config/staffNext', { items: [person('교무부', '내년'), person('연구부', '새사람')] });
  for (const c of ['elem', 'middle', 'high', 'major']) {
    await seed(`/timetables/${c}`, tt('올해반', '올해교사'));
    await seed(`/timetablesNext/${c}`, tt('내년반', '준비교사'));
  }
  for (let i = 0; i < 6; i++) await seed(`/timetableHistory/h${i}`, { course: 'elem', classes: [], periods: [], savedAt: new Date(2026, 3, i + 1), savedBy: '', replacedBy: '가' });
  for (const d of ['d1', 'd2']) await seed(`/devices/${d}`, { code: '482917', deviceName: 'PC' });
  fire.db = user('oa', 'owner@a.kr');
});

it('1월 1일부터 시작할 때까지만 준비할 학년도가 있다', () => {
  expect(nextYearOf(2026, new Date(2026, 11, 31))).toBeNull();
  expect(nextYearOf(2026, new Date(2027, 0, 1))).toBe(2027);
  expect(nextYearOf(2026, new Date(2027, 3, 1))).toBe(2027);
  expect(nextYearOf(2027, new Date(2027, 1, 20))).toBeNull();
});

it('업무분장, 네 과정 시간표, 학교 코드, 학년도가 한꺼번에 바뀌고 준비 자료는 지워진다', async () => {
  const code = await startNewYear(S, 2027, '대표');
  expect(code).toMatch(/^\d{6}$/);
  expect((await read(''))!.academicYear).toBe(2027);
  expect(await read('/private/code')).toMatchObject({ code, academicYear: 2027 });
  expect((await read('/config/staff'))!.items.map((x: { name: string }) => x.name)).toEqual(['내*', '새사*']);
  expect((await read('/config/departments'))!.names).toEqual(['교무부', '학생부', '연구부']);
  expect(await read('/config/staffNext')).toBeUndefined();
  expect(await read('/config/students')).toBeUndefined();
  for (const c of ['elem', 'middle', 'high', 'major']) expect(await read(`/timetables/${c}`)).toMatchObject({ classes: [{ name: '내년반' }], periods: [{ label: '1교시' }], updatedBy: '준비교사' });
  expect(await list('timetablesNext')).toEqual([]);
  await cleanUpYear(S);
  const old = await list('timetableHistory');
  expect(old.filter((x) => x.course === 'elem')).toHaveLength(5);
  expect(old.filter((x) => x.classes[0]?.name === '올해반')).toHaveLength(4);
  expect(await list('devices')).toEqual([]);
});

it('준비하지 않은 것은 올해 것을 그대로 두고, 학급이 없는 준비 자료는 준비하지 않은 것으로 본다', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`schools/${S}/config/staffNext`).delete();
    await c.firestore().doc(`schools/${S}/timetablesNext/high`).delete();
  });
  await seed('/timetablesNext/major', { classes: [], periods: [{ label: '1교시' }], updatedBy: '가' });
  await startNewYear(S, 2027, '대표');
  expect((await read('/config/staff'))!.items[0].name).toBe('올해');
  expect((await read('/timetables/high'))!.classes[0].name).toBe('올해반');
  expect((await read('/timetables/major'))!.classes[0].name).toBe('올해반');
  expect((await read('/timetables/elem'))!.classes[0].name).toBe('내년반');
  expect(await list('timetablesNext')).toEqual([]);
});

const untouched = async () => {
  expect((await read(''))!.academicYear).toBe(2026);
  expect((await read('/private/code'))!.code).toBe('482917');
  expect((await read('/config/staff'))!.items[0].name).toBe('올해');
  expect((await read('/timetables/elem'))!.classes[0].name).toBe('올해반');
  expect((await read('/config/staffNext'))!.items).toHaveLength(2);
  expect((await read('/config/students'))!.classes).toHaveLength(1);
  expect(await list('timetablesNext')).toHaveLength(4);
  expect(await list('devices')).toHaveLength(2);
};

it('자료 하나가 규칙에 막히면 아무것도 바뀌지 않는다', async () => {
  await seed('/timetablesNext/major', { ...tt('내년반', '가'), classes: Array.from({ length: 41 }, (_, i) => ({ name: `${i}`, homeroom: '', cells: {} })) });
  await expect(startNewYear(S, 2027, '대표')).rejects.toThrow();
  await untouched();
});

it('부서가 60개를 넘으면 알리고 아무것도 바꾸지 않는다', async () => {
  await seed('/config/departments', { names: Array.from({ length: 60 }, (_, i) => `부서${i}`) });
  await expect(startNewYear(S, 2027, '대표')).rejects.toThrow('부서는 60개까지');
  await untouched();
});

it('부관리자는 시작할 수 없다', async () => {
  fire.db = user('sa', 'sub@a.kr');
  fire.auth.currentUser.uid = 'sa';
  await expect(startNewYear(S, 2027, '부관리자')).rejects.toThrow();
  fire.auth.currentUser.uid = 'oa';
  await untouched();
});

it('두 번 눌러도 두 해가 넘어가지 않고, 예전 코드 기기는 바로 막힌다', async () => {
  const device = env.authenticatedContext('d1', { firebase: { sign_in_provider: 'anonymous' } }).firestore() as unknown as Firestore;
  expect((await getDoc(doc(device, `schools/${S}/config/staff`))).exists()).toBe(true);
  await startNewYear(S, 2027, '대표');
  await expect(startNewYear(S, 2027, '대표')).rejects.toThrow('이미 시작');
  expect((await read(''))!.academicYear).toBe(2027);
  await expect(getDoc(doc(device, `schools/${S}/config/staff`))).rejects.toThrow();
});

it('새 학년도를 시작한 뒤에는 켜 둔 예전 화면이 준비 자료를 다시 만들지 못한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 1, 10) });
  try {
    const add = () => updateStaff(S, (now) => [...now, person('교무부', '늦게')], undefined, true);
    const copy = () => saveTimetable(S, 'elem', tt('늦은반', '').classes, '부관리자', undefined, [], 'timetablesNext');
    await add();
    await copy();
    expect((await read('/config/staffNext'))!.items).toHaveLength(3);
    await startNewYear(S, 2027, '대표');
    await expect(add()).rejects.toThrow('이미 시작했습니다');
    await expect(copy()).rejects.toThrow('이미 시작했습니다');
    expect(await read('/config/staffNext')).toBeUndefined();
    expect(await read('/timetablesNext/elem')).toBeUndefined();
    await updateStaff(S, (now) => [...now, person('교무부', '올해 고침')]);
    expect((await read('/config/staff'))!.items).toHaveLength(4);
  } finally {
    vi.useRealTimers();
  }
});
