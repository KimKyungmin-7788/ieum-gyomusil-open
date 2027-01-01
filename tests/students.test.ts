// 학적현황: 시간표와 인원 합치기, 적은 칸 읽기, 동시에 고칠 때. 저장은 실제 보안 규칙을 거친다.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, type Firestore } from 'firebase/firestore';

const fire = vi.hoisted(() => ({ auth: {}, db: null as unknown }));
vi.mock('../src/firebase', () => fire);
const { readDrafts, saveStudents, studentRows, totalOf } = await import('../src/lib/students');

const S = 'K10_7000010';
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ieum-students', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`schools/${S}`).set({ name: '시험', status: 'approved', academicYear: 2026 });
    await c.firestore().doc(`schools/${S}/admin/roles`).set({ ownerEmail: 'owner@a.kr', ownerName: '대표', subAdmins: [], subAdminEmails: [] });
  });
  fire.db = env.authenticatedContext('oa', { email: 'owner@a.kr', email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore();
});

const cls = (name: string, homeroom = '') => ({ name, homeroom, cells: {} });
const draft = (name: string, boys: string, girls: string, added = false, course = 'elem' as const) => ({ key: `${name}${boys}`, course, name, homeroom: '', added, boys, girls });

it('시간표 순서대로 인원을 붙이고, 시간표에 없는 학급은 과정 끝에 둔다', () => {
  const rows = studentRows({ elem: { classes: [cls('1-1', '가'), cls('2-1', '나')], periods: [] } }, [
    { course: 'elem', name: '순회', boys: 1, girls: 0 },
    { course: 'elem', name: '2-1', boys: 3, girls: 2 },
    { course: 'major', name: '1-1', boys: 4, girls: 4 },
  ]);
  expect(rows.map((r) => [r.course, r.name, r.homeroom, r.added, r.boys])).toEqual([
    ['elem', '1-1', '가', false, null],
    ['elem', '2-1', '나', false, 3],
    ['elem', '순회', '', true, 1],
    ['major', '1-1', '', true, 4],
  ]);
  expect(totalOf(rows)).toEqual({ boys: 8, girls: 6, all: 14 });
});

it('빈 학급은 빼고, 한 칸만 적으면 나머지는 0명, 0명도 적은 것으로 본다', () => {
  expect(readDrafts([draft('1-1', '', ''), draft('2-1', '3', ''), draft('3-1', '0', '0'), draft('', '', '', true)])).toEqual([
    { course: 'elem', name: '2-1', boys: 3, girls: 0 },
    { course: 'elem', name: '3-1', boys: 0, girls: 0 },
  ]);
});

it('이름이 없거나 겹치거나 인원이 없는 추가 학급은 알린다', () => {
  expect(() => readDrafts([draft(' ', '1', '', true)])).toThrow('이름을 적어');
  expect(() => readDrafts([draft('1-1', '', ''), draft('1-1 ', '1', '', true)])).toThrow('두 번');
  expect(() => readDrafts([draft('순회', '', '', true)])).toThrow('인원을 적어');
});

it('그 사이 다른 사람이 저장했으면 덮어쓰지 않는다', async () => {
  const one = [{ course: 'elem' as const, name: '1-1', boys: 1, girls: 1 }];
  const read = async () => (await getDoc(doc(fire.db as Firestore, `schools/${S}/config/students`))).data()!;
  await saveStudents(S, 2026, one, '대표', 0);
  const first = (await read()).updatedAt.toMillis();
  await expect(saveStudents(S, 2026, [], '부관리자', 0)).rejects.toThrow('다른 사람이');
  expect((await read()).classes).toEqual(one);
  await saveStudents(S, 2026, [{ ...one[0], boys: 2 }], '부관리자', first);
  expect(await read()).toMatchObject({ classes: [{ boys: 2 }], updatedBy: '부관리자' });
});
