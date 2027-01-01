import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  collection,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

const A = 'K10_7000001';
const B = 'K10_7000002';
const CODE_A = '482917';
const CODE_B = '305618';

// SECOND_FACTOR=1이면 2차 인증을 켠 학교의 규칙으로 같은 시험을 돌린다
const FACTOR = !!process.env.SECOND_FACTOR;
const RULES = readFileSync('firestore.rules', 'utf8').replace('needsSecondFactor() { return false; }', `needsSecondFactor() { return ${FACTOR}; }`);

let env: RulesTestEnvironment;

function google(uid: string, email: string): Firestore {
  return env
    .authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com', ...(FACTOR && { sign_in_second_factor: 'totp' }) } } as never)
    .firestore() as unknown as Firestore;
}
/** 교직원 구글 계정. enter로 신청하고 승인받아야 학교에 들어간다. */
const mail = (uid: string) => `${uid}@staff.kr`;
const staff = (uid: string) => google(uid, mail(uid));
/** 예전에 코드만으로 들어온 기기 */
function anon(uid: string): Firestore {
  return env
    .authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } })
    .firestore() as unknown as Firestore;
}
const seed = (path: string, data: object) => env.withSecurityRulesDisabled(async (c) => c.firestore().doc(path).set(data));

async function seedSchool(id: string, code: string, owner: string, subs: string[] = []) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc(`schools/${id}`).set({ name: id, status: 'approved', academicYear: 2026 });
    await db.doc(`schools/${id}/admin/roles`).set({
      ownerEmail: owner,
      ownerName: '대표',
      subAdmins: subs.map((email) => ({ email, name: '부관리자' })),
      subAdminEmails: subs,
    });
    await db.doc(`schools/${id}/private/code`).set({ code, academicYear: 2026 });
    await db.doc(`adminIndex/${owner}`).set({ schoolId: id, role: 'owner' });
  });
}

const application = (uid: string, code: string, extra: object = {}) => ({ code, email: mail(uid), name: '홍길*', room: '중학 2-1', status: 'waiting', appliedAt: serverTimestamp(), ...extra });
/** 코드로 신청하고(보안 규칙을 거침) 승인까지 마친다 */
async function enter(db: Firestore, school: string, uid: string, code: string) {
  await setDoc(doc(db, `schools/${school}/members/${uid}`), application(uid, code));
  await env.withSecurityRulesDisabled(async (c) => c.firestore().doc(`schools/${school}/members/${uid}`).update({ status: 'approved' }));
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: FACTOR ? 'demo-ieum-factor' : 'demo-ieum',
    firestore: { rules: RULES, host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
});

describe('학교 개설과 운영자', () => {
  const OP = 'operator@school.invalid';
  function open(db: Firestore, email: string, id = A, status = 'approved') {
    const [office, school] = id.split('_');
    const batch = writeBatch(db);
    batch.set(doc(db, `schools/${id}`), {
      neisOfficeCode: office,
      neisSchoolCode: school,
      name: '시험학교',
      officeName: '시험교육청',
      kind: '특수학교',
      address: '',
      status,
      academicYear: 2026,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, `schools/${id}/admin/roles`), {
      ownerEmail: email,
      ownerName: '대표교사',
      subAdmins: [],
      subAdminEmails: [],
    });
    batch.set(doc(db, `adminIndex/${email}`), { schoolId: id, role: 'owner' });
    if (status === 'approved') {
      batch.set(doc(db, `schools/${id}/private/code`), { code: CODE_A, academicYear: 2026, issuedAt: serverTimestamp() });
      batch.set(doc(db, `directory/${id}`), { name: '시험학교', officeName: '시험교육청' });
    }
    return batch.commit();
  }
  // 예전 방식으로 신청해 승인을 기다리는 학교
  const seedPending = () =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`schools/${A}`).set({ name: A, status: 'pending', academicYear: 2026 });
      await db.doc(`schools/${A}/admin/roles`).set({ ownerEmail: 'owner@school.kr', ownerName: '대표', subAdmins: [], subAdminEmails: [] });
      await db.doc('adminIndex/owner@school.kr').set({ schoolId: A, role: 'owner' });
    });

  it('운영자가 개설하면 바로 열리고 대표교사가 된다', async () => {
    const op = google('op', OP);
    await assertSucceeds(open(op, OP));
    await assertSucceeds(getDoc(doc(op, `schools/${A}/private/code`)));
    await assertSucceeds(enter(staff('d1'), A, 'd1', CODE_A));
  });

  it('운영자가 아니면 개설도 신청도 할 수 없다', async () => {
    for (const status of ['approved', 'pending']) {
      await assertFails(open(google('t1', 'owner@school.kr'), 'owner@school.kr', A, status));
      await assertFails(open(staff('d1'), 'owner@school.kr', A, status));
    }
    // 학교 문서 없이 관리자 자리만 만들 수도 없다
    await assertFails(setDoc(doc(google('t1', 'owner@school.kr'), 'adminIndex/owner@school.kr'), { schoolId: A, role: 'owner' }));
  });

  it('이미 있는 학교는 운영자도 다시 개설해 빼앗을 수 없다', async () => {
    await seedSchool(A, CODE_A, 'owner@school.kr');
    await assertFails(open(google('op', OP), OP));
  });

  it('이메일이 확인되지 않았거나 구글 로그인이 아니면 운영자가 아니다', async () => {
    await seedSchool(A, CODE_A, 'owner@school.kr');
    const as = (token: object) => env.authenticatedContext('x', token).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(as({ email: OP, email_verified: false, firebase: { sign_in_provider: 'google.com' } }), `schools/${A}/private/code`)));
    await assertFails(getDoc(doc(as({ email: OP, email_verified: true, firebase: { sign_in_provider: 'password' } }), `schools/${A}/private/code`)));
    await assertSucceeds(getDoc(doc(google('x', 'Operator@School.invalid'), `schools/${A}/private/code`)));
  });

  it('예전 operators 문서만으로는 운영자가 되지 않는다', async () => {
    await seedSchool(A, CODE_A, 'owner@school.kr');
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().doc('operators/old').set({ name: '운영자' }); });
    await assertFails(getDoc(doc(google('old', 'old@school.kr'), `schools/${A}/private/code`)));
  });

  it('남아 있던 신청은 운영자만 승인한다', async () => {
    await seedPending();
    const notOp = google('t1', 'owner@school.kr');
    await assertSucceeds(getDoc(doc(notOp, `schools/${A}`)));
    await assertFails(updateDoc(doc(notOp, `schools/${A}`), { status: 'approved' }));
    await assertFails(setDoc(doc(notOp, `schools/${A}/private/code`), { code: CODE_B }));
    await assertFails(getDoc(doc(notOp, `schools/${A}/private/code`)));
    const op = google('op', OP);
    const batch = writeBatch(op);
    batch.update(doc(op, `schools/${A}`), { status: 'approved' });
    batch.set(doc(op, `schools/${A}/private/code`), { code: CODE_A, academicYear: 2026 });
    batch.set(doc(op, `directory/${A}`), { name: '시험학교', officeName: '시험' });
    await assertSucceeds(batch.commit());
    // 승인 뒤 대표교사는 코드를 볼 수 있고, 상태를 바꿀 수는 없다
    await assertSucceeds(getDoc(doc(notOp, `schools/${A}/private/code`)));
    await assertFails(updateDoc(doc(notOp, `schools/${A}`), { status: 'rejected' }));
  });

  it('형식에 맞지 않는 코드는 발급할 수 없다', async () => {
    await seedSchool(A, CODE_A, 'owner@school.kr');
    const op = google('op', OP);
    await assertFails(updateDoc(doc(op, `schools/${A}/private/code`), { code: '12345A' }));
    await assertFails(updateDoc(doc(op, `schools/${A}/private/code`), { code: '48291733' }));
  });
});

describe('학교 현황', () => {
  const install = { name: '하늘학교', apiKey: 'AIzaTest-key_1', projectId: 'haneul-1', version: '1.3.0', opened: true, usedOn: '2026-12-29', checkedOn: '2026-12-30', registeredOn: '2026-12-30' };
  const operator = () => google('op', 'operator@school.invalid');
  const guest = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

  it('운영자만 등록하고 목록을 보고 지운다. 주소를 아는 사람은 한 건만 읽는다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await assertSucceeds(setDoc(doc(operator(), 'installs/haneul.pages.dev'), install));
    await assertSucceeds(setDoc(doc(operator(), 'installs/haneul.pages.dev'), { ...install, version: '1.4.0' }));
    await assertSucceeds(getDocs(collection(operator(), 'installs')));
    for (const db of [google('oa', 'owner@a.kr'), staff('x'), guest()]) {
      await assertSucceeds(getDoc(doc(db, 'installs/haneul.pages.dev')));
      await assertFails(getDocs(collection(db, 'installs')));
      await assertFails(setDoc(doc(db, 'installs/other.pages.dev'), install));
      await assertFails(updateDoc(doc(db, 'installs/haneul.pages.dev'), { apiKey: 'AIzaOther-key' }));
      await assertFails(deleteDoc(doc(db, 'installs/haneul.pages.dev')));
    }
    await assertFails(setDoc(doc(operator(), 'installs/haneul'), install));
    await assertFails(setDoc(doc(operator(), 'installs/haneul.pages.dev'), { ...install, email: 'a@a.kr' }));
    for (const bad of [{ version: 13 }, { version: {} }, { opened: '네' }, { usedOn: '어제' }, { projectId: 1 }]) await assertFails(setDoc(doc(operator(), 'installs/haneul.pages.dev'), { ...install, ...bad }));
    await assertSucceeds(updateDoc(doc(operator(), 'installs/haneul.pages.dev'), { usedOn: '' }));
    await assertSucceeds(deleteDoc(doc(operator(), 'installs/haneul.pages.dev')));
    // 지운 등록은 늦게 온 확인 결과로 되살아나지 않는다
    await assertFails(updateDoc(doc(operator(), 'installs/haneul.pages.dev'), { usedOn: '2026-12-30' }));
  });

  it('그 학교에 입장한 사람만 마지막으로 쓴 날짜를 적고, 이름은 고치지 못한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await env.withSecurityRulesDisabled((c) => c.firestore().doc(`directory/${A}`).set({ name: 'A', officeName: '교육청' }));
    const device = staff('d1'), at = (db: Firestore) => doc(db, `directory/${A}`);
    await assertFails(updateDoc(at(device), { usedOn: '2026-12-30' }));
    await enter(device, A, 'd1', CODE_A);
    for (const db of [device, google('oa', 'owner@a.kr'), google('sa', 'sub@a.kr')]) await assertSucceeds(updateDoc(at(db), { usedOn: '2026-12-30' }));
    await assertFails(updateDoc(at(device), { usedOn: '오늘' }));
    await assertFails(updateDoc(at(device), { usedOn: '2026-12-31', name: '바뀐 이름' }));
    await assertFails(updateDoc(at(google('ob', 'owner@b.kr')), { usedOn: '2026-12-31' }));
    await assertFails(setDoc(doc(device, `directory/${B}`), { usedOn: '2026-12-31' }));
  });
});

describe('개설 코드', () => {
  const day = 86_400_000;
  const code = (days: number, more = {}) => ({ school: '새학교', issuedAt: serverTimestamp(), expiresAt: new Date(Date.now() + days * day), ...more });
  const operator = () => google('op', 'operator@school.invalid');
  const guest = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

  it('운영자만 만들고, 목록을 보고, 지운다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await assertSucceeds(setDoc(doc(operator(), 'openCodes/ABCD2345'), code(30)));
    await assertSucceeds(getDocs(collection(operator(), 'openCodes')));
    for (const db of [google('oa', 'owner@a.kr'), staff('x'), guest()]) {
      await assertFails(setDoc(doc(db, 'openCodes/EFGH2345'), code(30)));
      await assertFails(getDocs(collection(db, 'openCodes')));
      await assertFails(deleteDoc(doc(db, 'openCodes/ABCD2345')));
    }
    await assertFails(updateDoc(doc(operator(), 'openCodes/ABCD2345'), { school: '다른학교' }));
    await assertSucceeds(deleteDoc(doc(operator(), 'openCodes/ABCD2345')));
  });

  it('로그인하지 않아도 맞는 코드만 열리고, 틀리거나 취소하거나 기간이 지나면 막힌다', async () => {
    await setDoc(doc(operator(), 'openCodes/ABCD2345'), code(30));
    expect((await getDoc(doc(guest(), 'openCodes/ABCD2345'))).get('school')).toBe('새학교');
    await assertFails(getDoc(doc(guest(), 'openCodes/ABCD2346')));
    await env.withSecurityRulesDisabled((c) => c.firestore().doc('openCodes/PAST2345').set({ school: '지난학교', expiresAt: new Date(Date.now() - 1000) }));
    await assertFails(getDoc(doc(guest(), 'openCodes/PAST2345')));
    await assertSucceeds(getDoc(doc(operator(), 'openCodes/PAST2345')));
    await deleteDoc(doc(operator(), 'openCodes/ABCD2345'));
    await assertFails(getDoc(doc(guest(), 'openCodes/ABCD2345')));
  });

  it('코드 모양, 기간, 칸이 맞아야 만들어진다', async () => {
    for (const id of ['ABCD234', 'abcd2345', 'ABCD0123', 'ABCDILO2']) await assertFails(setDoc(doc(operator(), `openCodes/${id}`), code(30)));
    for (const bad of [code(40), code(-1), code(30, { school: '' }), code(30, { mail: 'a@b.kr' })]) await assertFails(setDoc(doc(operator(), 'openCodes/ABCD2345'), bad));
  });
});

describe('교직원 계정', () => {
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
  });

  it('승인된 학교 목록은 누구나 볼 수 있다', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`directory/${A}`).set({ name: 'A' });
    });
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, `directory/${A}`)));
  });

  const mine = `schools/${A}/members/d1`;

  it('코드로 신청해도 승인 전에는 아무것도 못 읽고, 승인되면 읽는다', async () => {
    const db = staff('d1');
    await assertSucceeds(setDoc(doc(db, mine), application('d1', CODE_A)));
    await assertSucceeds(getDoc(doc(db, mine)));
    await assertFails(getDoc(doc(db, `schools/${A}`)));
    for (const c of ['events', 'weekly', 'visitors', 'config', 'rooms', 'timetables', 'members', 'devices', 'codeRequests']) await assertFails(getDocs(collection(db, `schools/${A}/${c}`)));
    await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), mine), { status: 'approved', approvedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(db, `schools/${A}`)));
    await assertSucceeds(getDocs(collection(db, `schools/${A}/events`)));
  });

  it('스스로 승인하거나 신청서를 고칠 수 없다', async () => {
    const db = staff('d1');
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { status: 'approved' })));
    await assertSucceeds(setDoc(doc(db, mine), application('d1', CODE_A)));
    await assertFails(updateDoc(doc(db, mine), { status: 'approved', approvedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, mine), { name: '다른*' }));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { status: 'approved' })));
  });

  it('틀린 코드, 남의 자리, 남의 이메일, 익명 로그인으로는 신청할 수 없다', async () => {
    const db = staff('d1');
    await assertFails(setDoc(doc(db, mine), application('d1', '482918')));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_B)));
    await assertFails(setDoc(doc(db, `schools/${B}/members/d1`), application('d1', CODE_A)));
    await assertFails(setDoc(doc(db, `schools/${A}/members/d2`), application('d1', CODE_A)));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { email: 'owner@a.kr' })));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { phone: '1' })));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { room: '010-1234-5678' })));
    await assertFails(setDoc(doc(db, mine), application('d1', CODE_A, { appliedAt: new Date(0) })));
    await assertFails(setDoc(doc(anon('d1'), mine), application('d1', CODE_A)));
  });

  it('이메일은 본인과 관리자만 보고, 승인은 관리자만 한다', async () => {
    await enter(staff('d1'), A, 'd1', CODE_A);
    await assertSucceeds(setDoc(doc(staff('d2'), `schools/${A}/members/d2`), application('d2', CODE_A)));
    await assertFails(getDoc(doc(staff('d1'), `schools/${A}/members/d2`)));
    await assertFails(getDocs(collection(staff('d1'), `schools/${A}/members`)));
    await assertFails(updateDoc(doc(staff('d1'), `schools/${A}/members/d2`), { status: 'approved', approvedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(staff('d1'), `schools/${A}/members/d2`)));
    await assertFails(getDocs(collection(google('ob', 'owner@b.kr'), `schools/${A}/members`)));
    const admin = google('oa', 'owner@a.kr');
    await assertSucceeds(getDocs(collection(admin, `schools/${A}/members`)));
    await assertFails(updateDoc(doc(admin, `schools/${A}/members/d2`), { status: 'approved', approvedAt: serverTimestamp(), email: 'x@other.kr' }));
    await assertSucceeds(updateDoc(doc(admin, `schools/${A}/members/d2`), { status: 'approved', approvedAt: serverTimestamp() }));
  });

  it('내보내면 바로 못 읽고, 신청은 본인이 취소한다', async () => {
    const db = staff('d1');
    await enter(db, A, 'd1', CODE_A);
    await assertSucceeds(deleteDoc(doc(google('sa', 'sub@a.kr'), mine)));
    await assertFails(getDoc(doc(db, `schools/${A}`)));
    await assertSucceeds(setDoc(doc(db, mine), application('d1', CODE_A)));
    await assertSucceeds(deleteDoc(doc(db, mine)));
  });

  it('코드를 재발급해도 승인받은 계정은 그대로 들어오고, 이전 코드로는 신청하지 못한다', async () => {
    await enter(staff('d1'), A, 'd1', CODE_A);
    await assertSucceeds(updateDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/private/code`), { code: '771204', academicYear: 2027 }));
    await assertSucceeds(getDoc(doc(staff('d1'), `schools/${A}`)));
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/members/d2`), application('d2', CODE_A)));
    await assertSucceeds(setDoc(doc(staff('d2'), `schools/${A}/members/d2`), application('d2', '771204')));
  });

  it('입장한 교직원도 학교 코드와 다른 학교 자료는 읽을 수 없다', async () => {
    const db = staff('d1');
    await enter(db, A, 'd1', CODE_A);
    await assertFails(getDoc(doc(db, `schools/${A}/private/code`)));
    await assertFails(getDoc(doc(db, `schools/${B}`)));
    for (const c of ['members', 'devices', 'codeRequests']) await assertFails(getDocs(collection(db, `schools/${B}/${c}`)));
    await assertFails(getDoc(doc(db, `schools/${B}/admin/roles`)));
    await assertFails(getDoc(doc(google('oa', 'owner@a.kr'), `schools/${B}`)));
  });

  it('예전에 코드로 들어온 기기는 코드를 바꿀 때까지만 쓰고, 새로 들어올 수는 없다', async () => {
    const old = { code: CODE_A, deviceName: '교무실 PC' };
    await assertFails(setDoc(doc(anon('o1'), `schools/${A}/devices/o1`), { ...old, enteredAt: serverTimestamp() }));
    for (const id of ['o1', 'o2']) await seed(`schools/${A}/devices/${id}`, old);
    const db = anon('o1');
    if (!FACTOR) {
      await assertSucceeds(getDoc(doc(db, `schools/${A}`)));
      await assertSucceeds(updateDoc(doc(db, `schools/${A}/devices/o1`), { realName: '김민' }));
      await assertFails(updateDoc(doc(db, `schools/${A}/devices/o1`), { realName: '' }));
      await assertFails(updateDoc(doc(db, `schools/${A}/devices/o1`), { code: '771204' }));
      await assertFails(updateDoc(doc(db, `schools/${A}/devices/o2`), { realName: '김민' }));
      await assertSucceeds(updateDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/private/code`), { code: '771204' }));
    }
    await assertFails(getDoc(doc(db, `schools/${A}`)));
  });

  it('2차 인증을 켠 학교에서는 마치지 않은 계정을 모두 막는다', async () => {
    const plain = (uid: string, email: string, extra = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com', ...extra } } as never).firestore() as unknown as Firestore;
    await enter(staff('d1'), A, 'd1', CODE_A);
    const check = FACTOR ? assertFails : assertSucceeds;
    for (const extra of [{}, { sign_in_second_factor: 'phone' }]) {
      await check(getDoc(doc(plain('d1', mail('d1'), extra), `schools/${A}`)));
      await check(getDocs(collection(plain('oa', 'owner@a.kr', extra), `schools/${A}/members`)));
      await check(getDoc(doc(plain('op', 'operator@school.invalid', extra), `schools/${A}/private/code`)));
    }
    await check(setDoc(doc(plain('d2', mail('d2')), `schools/${A}/members/d2`), application('d2', CODE_A)));
    await assertSucceeds(getDoc(doc(staff('d1'), `schools/${A}`)));
    // 내교실은 온라인교무실의 2차 인증과 상관없이 본인 것을 읽는다
    await assertSucceeds(getDocs(collection(plain('d1', mail('d1')), 'users/d1/plans')));
  });
});

describe('관리자 권한', () => {
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
  });

  it('부관리자는 코드를 볼 수 있지만 재발급과 기기 내보내기는 못 한다', async () => {
    const sub = google('sa', 'sub@a.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await assertSucceeds(getDoc(doc(sub, `schools/${A}/private/code`)));
    await assertFails(updateDoc(doc(sub, `schools/${A}/private/code`), { code: '771204' }));
    await seed(`schools/${A}/devices/o1`, { code: CODE_A, deviceName: 'PC' });
    await assertFails(deleteDoc(doc(sub, `schools/${A}/devices/o1`)));
    await assertSucceeds(deleteDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/devices/o1`)));
    await assertFails(updateDoc(doc(sub, `schools/${A}/admin/roles`), { ownerEmail: 'sub@a.kr' }));
  });

  it('대표교사는 부관리자를 지정하고 대표 권한을 넘길 수 있다', async () => {
    const owner = google('oa', 'owner@a.kr');
    const add = writeBatch(owner);
    add.update(doc(owner, `schools/${A}/admin/roles`), {
      subAdmins: [{ email: 'sub@a.kr', name: '부관리자' }, { email: 'new@a.kr', name: '새 교사' }],
      subAdminEmails: ['sub@a.kr', 'new@a.kr'],
    });
    add.set(doc(owner, 'adminIndex/new@a.kr'), { schoolId: A, role: 'sub' });
    await assertSucceeds(add.commit());

    const t = writeBatch(owner);
    t.update(doc(owner, `schools/${A}/admin/roles`), {
      ownerEmail: 'new@a.kr',
      ownerName: '새 교사',
      subAdmins: [{ email: 'sub@a.kr', name: '부관리자' }, { email: 'owner@a.kr', name: '대표' }],
      subAdminEmails: ['sub@a.kr', 'owner@a.kr'],
    });
    t.update(doc(owner, 'adminIndex/new@a.kr'), { role: 'owner' });
    t.set(doc(owner, 'adminIndex/owner@a.kr'), { schoolId: A, role: 'sub' });
    await assertSucceeds(t.commit());

    // 넘긴 뒤에는 이전 대표가 재발급할 수 없고 새 대표는 할 수 있다
    await assertFails(updateDoc(doc(owner, `schools/${A}/private/code`), { code: '771204' }));
    await assertSucceeds(updateDoc(doc(google('na', 'new@a.kr'), `schools/${A}/private/code`), { code: '771204' }));
  });

  it('다른 학교에 이미 등록된 이메일은 부관리자로 가져올 수 없다', async () => {
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await assertFails(setDoc(doc(google('oa', 'owner@a.kr'), 'adminIndex/owner@b.kr'), { schoolId: A, role: 'sub' }));
  });
});

describe('코드 요청', () => {
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
  });

  function request(db: Firestore) {
    return setDoc(doc(db, `schools/${A}/codeRequests/r1`), {
      name: '홍길동',
      dept: '교무부',
      intro: '고등과정 2학년 담임입니다.',
      createdAt: serverTimestamp(),
      status: 'new',
      notified: false,
    });
  }

  it('입장 전 기기도 코드를 요청할 수 있다', async () => {
    await assertSucceeds(request(staff('d9')));
  });

  it('요청은 대표교사와 부관리자만 읽고, 입장한 교사는 못 읽는다', async () => {
    await request(staff('d9'));
    await assertSucceeds(getDocs(collection(google('oa', 'owner@a.kr'), `schools/${A}/codeRequests`)));
    await assertSucceeds(getDocs(collection(google('sa', 'sub@a.kr'), `schools/${A}/codeRequests`)));
    const dev = staff('d1');
    await enter(dev, A, 'd1', CODE_A);
    await assertFails(getDocs(collection(dev, `schools/${A}/codeRequests`)));
  });

  it('알림 발송 표시는 화면 쪽에서 바꿀 수 없다', async () => {
    await request(staff('d9'));
    await assertFails(updateDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/codeRequests/r1`), { notified: true }));
    await assertSucceeds(updateDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/codeRequests/r1`), { status: 'done' }));
  });
});

describe('월중행사', () => {
  function event(by: string, extra: Record<string, unknown> = {}) {
    return { date: '2026-12-09', content: '개학식(10:00~)', dept: '교무부', author: '김교사', createdBy: by, createdAt: serverTimestamp(), ...extra };
  }

  it('입장한 기기는 행사를 올리고 같은 학교 기기는 읽는다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/events/e1`), event('d1')));
    await assertSucceeds(getDocs(collection(staff('d2'), `schools/${A}/events`)));
  });

  it('다른 학교 기기와 입장하지 않은 기기는 읽지도 쓰지도 못한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('db'), B, 'db', CODE_B);
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/events/e1`), event('db')));
    await assertFails(getDocs(collection(staff('db'), `schools/${A}/events`)));
    await assertFails(setDoc(doc(staff('x'), `schools/${A}/events/e1`), event('x')));
  });

  it('작성자를 남의 기기로 쓰거나 잘못된 날짜·빈 내용은 막는다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    const db = staff('d1');
    await assertFails(setDoc(doc(db, `schools/${A}/events/e1`), event('d2')));
    await assertFails(setDoc(doc(db, `schools/${A}/events/e2`), event('d1', { date: '12월 9일' })));
    await assertFails(setDoc(doc(db, `schools/${A}/events/e3`), event('d1', { content: '' })));
    await assertFails(setDoc(doc(db, `schools/${A}/events/e4`), event('d1', { dept: '' })));
    await assertFails(setDoc(doc(db, `schools/${A}/events/e5`), event('d1', { author: '' })));
  });

  it('올린 기기와 관리자만 고치고 지운다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`adminIndex/sub@a.kr`).set({ schoolId: A, role: 'sub' });
    });
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await setDoc(doc(staff('d1'), `schools/${A}/events/e1`), event('d1'));
    const created = (await getDoc(doc(staff('d1'), `schools/${A}/events/e1`))).data()!.createdAt;
    const change = (by: string) => ({ ...event(by), content: '바뀐 내용', createdAt: created, updatedAt: serverTimestamp() });

    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/events/e1`), change('d1')));
    await assertFails(deleteDoc(doc(staff('d2'), `schools/${A}/events/e1`)));
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/events/e1`), change('d1')));
    await assertSucceeds(setDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}/events/e1`), change('d1')));
    await assertSucceeds(deleteDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/events/e1`)));
  });

  it('부서 목록: 대표교사는 고치고, 기기는 더하기만 한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    const path = `schools/${A}/config/departments`;
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), path), { names: ['교무부', '보건'] }));
    await assertSucceeds(setDoc(doc(staff('d1'), path), { names: ['교무부', '보건', '행정실'] }));
    await assertFails(setDoc(doc(staff('d1'), path), { names: ['교무부'] }));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), path), { names: ['교무부'] }));
    await assertFails(getDoc(doc(staff('x'), path)));
  });
});

describe('주간업무', () => {
  function item(by: string, extra: Record<string, unknown> = {}) {
    return { date: '2026-12-14', content: '주간업무협의회(09:30~)', dept: '교무부', note: '', author: '김교사', createdBy: by, createdAt: serverTimestamp(), ...extra };
  }

  it('같은 학교 기기는 올리고 읽고, 다른 학교와 입장 안 한 기기는 못 한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/weekly/w1`), item('d1', { note: '시청각실' })));
    await assertSucceeds(getDocs(collection(staff('d2'), `schools/${A}/weekly`)));
    await assertFails(getDocs(collection(staff('db'), `schools/${A}/weekly`)));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/weekly/w2`), item('db')));
    await assertFails(setDoc(doc(staff('x'), `schools/${A}/weekly/w3`), item('x')));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/weekly/w4`), item('d1', { note: 'ㄱ'.repeat(201) })));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/weekly/w5`), item('d1', { extra: 1 })));
  });

  it('같은 학교 누구나 고치고, 지우기는 올린 기기와 관리자만 한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    await setDoc(doc(staff('d1'), `schools/${A}/weekly/w1`), item('d1'));
    const created = (await getDoc(doc(staff('d1'), `schools/${A}/weekly/w1`))).data()!.createdAt;
    const change = { ...item('d1'), content: '바뀐 내용', createdAt: created, updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(staff('d2'), `schools/${A}/weekly/w1`), change));
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/weekly/w1`), { ...change, createdBy: 'd2' }));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/weekly/w1`), change));
    await assertFails(deleteDoc(doc(staff('d2'), `schools/${A}/weekly/w1`)));
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/weekly/w1`), change));
    await assertSucceeds(deleteDoc(doc(staff('d1'), `schools/${A}/weekly/w1`)));
    await setDoc(doc(staff('d1'), `schools/${A}/weekly/w1`), item('d1'));
    await assertSucceeds(deleteDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/weekly/w1`)));
  });

  it('공지사항은 입장한 누구나 적고 고치며, 다른 학교는 못 한다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    const path = `schools/${A}/weeklyNotes/2026-12-14`;
    await assertSucceeds(setDoc(doc(staff('d1'), path), { text: '방학 계획 제출', by: '김교사', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(staff('d2'), path), { text: '고친 공지', by: '박교사', updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(staff('d1'), path)));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/weeklyNotes/이번주`), { text: 'x', by: '', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(staff('db'), path), { text: 'x', by: '', updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(staff('db'), path)));
  });
});

describe('특별실 예약', () => {
  // 한국 시각 기준 n일 뒤 'YYYY-MM-DD'
  function kstDate(n: number) {
    const d = new Date(Date.now() + 9 * 3600_000 + n * 86400_000);
    return d.toISOString().slice(0, 10);
  }
  // 한국 시각 기준 n일 뒤부터 처음 오는 월~금 요일 날짜와 요일 번호(월=1)
  function weekday(n: number) {
    for (let i = n; ; i++) {
      const d = new Date(Date.now() + 9 * 3600_000 + i * 86400_000);
      const w = d.getUTCDay();
      if (w >= 1 && w <= 5) return { date: d.toISOString().slice(0, 10), dow: w };
    }
  }
  function booking(by: string, date: string, period = 2, extra: Record<string, unknown> = {}) {
    return { roomId: 'music', date, period, text: '3-1반 미술', author: '김교사', createdBy: by, createdAt: serverTimestamp(), ...extra };
  }
  const path = (date: string, period = 2) => `schools/${A}/bookings/music_${date}_${period}`;

  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`schools/${A}/rooms/music`).set({ name: '음악실', managerName: '박담당', order: 0 });
      await db.doc(`schools/${A}/roomPins/music`).set({ pin: '1234' });
    });
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
  });

  it('같은 칸은 한 번만 예약된다', async () => {
    const day = kstDate(1);
    await assertSucceeds(setDoc(doc(staff('d1'), path(day)), booking('d1', day)));
    await assertFails(setDoc(doc(staff('d2'), path(day)), booking('d2', day)));
  });

  it('문서 이름이 실_날짜_교시와 다르거나 지난 날, 4주 넘는 날은 막는다', async () => {
    const day = kstDate(1);
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/bookings/아무거나`), booking('d1', day)));
    await assertFails(setDoc(doc(staff('d1'), path(kstDate(-1))), booking('d1', kstDate(-1))));
    await assertFails(setDoc(doc(staff('d1'), path(kstDate(29))), booking('d1', kstDate(29))));
    await assertSucceeds(setDoc(doc(staff('d1'), path(kstDate(27))), booking('d1', kstDate(27))));
    // 관리자는 4주 넘어도 된다
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), path(kstDate(40))), booking('oa', kstDate(40))));
  });

  it('없는 특별실, 빈 내용, 남의 기기 이름으로는 예약하지 못한다', async () => {
    const day = kstDate(1);
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/bookings/art_${day}_2`), booking('d1', day, 2, { roomId: 'art' })));
    await assertFails(setDoc(doc(staff('d1'), path(day)), booking('d1', day, 2, { text: '' })));
    await assertFails(setDoc(doc(staff('d1'), path(day)), booking('d2', day)));
    await assertFails(setDoc(doc(staff('x'), path(day)), booking('x', day)));
  });

  it('고정 칸은 예약할 수 없고, 담당자가 그날 비우면 예약할 수 있다', async () => {
    const { date, dow } = weekday(1);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`schools/${A}/rooms/music/fixed/current`).set({
        from: kstDate(-30), to: kstDate(60), cells: { [`${dow}-2`]: '2-1반 음악' }, off: {}, updatedBy: '박담당',
      });
    });
    await assertFails(setDoc(doc(staff('d1'), path(date)), booking('d1', date)));
    await assertSucceeds(setDoc(doc(staff('d1'), path(date, 3)), booking('d1', date, 3)));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`schools/${A}/rooms/music/fixed/current`).update({ off: { [date]: [2] } });
    });
    await assertSucceeds(setDoc(doc(staff('d1'), path(date)), booking('d1', date)));
  });

  it('PIN이 맞아야 담당자가 되고, 담당자만 고정 시간표를 올린다', async () => {
    const fixed = { from: kstDate(0), to: kstDate(90), cells: { '1-0': '1-1반 음악' }, off: {}, updatedBy: '박담당' };
    const d2 = staff('d2');
    await assertFails(setDoc(doc(d2, `schools/${A}/rooms/music/fixed/current`), fixed));
    await assertFails(setDoc(doc(d2, `schools/${A}/rooms/music/managers/d2`), { pin: '0000' }));
    await assertSucceeds(setDoc(doc(d2, `schools/${A}/rooms/music/managers/d2`), { pin: '1234' }));
    await assertSucceeds(setDoc(doc(d2, `schools/${A}/rooms/music/fixed/current`), fixed));
    // PIN은 일반 기기가 못 본다
    await assertFails(getDoc(doc(staff('d1'), `schools/${A}/roomPins/music`)));
    await assertSucceeds(getDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}/roomPins/music`)));
  });

  it('대표교사가 PIN을 바꾸면 예전 담당자 기기는 더 올리지 못한다', async () => {
    const fixed = { from: kstDate(0), to: kstDate(90), cells: {}, off: {}, updatedBy: '박담당' };
    const d2 = staff('d2');
    await setDoc(doc(d2, `schools/${A}/rooms/music/managers/d2`), { pin: '1234' });
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/roomPins/music`), { pin: '5678' }));
    await assertFails(setDoc(doc(d2, `schools/${A}/rooms/music/fixed/current`), fixed));
  });

  it('예약 취소는 예약한 기기, 관리자, 그 실 담당자만 한다', async () => {
    const day = kstDate(2);
    await setDoc(doc(staff('d1'), path(day)), booking('d1', day));
    await setDoc(doc(staff('d1'), path(day, 3)), booking('d1', day, 3));
    await setDoc(doc(staff('d1'), path(day, 4)), booking('d1', day, 4));
    await assertFails(deleteDoc(doc(staff('d2'), path(day))));
    await assertSucceeds(deleteDoc(doc(staff('d1'), path(day))));
    await assertSucceeds(deleteDoc(doc(google('sa', 'sub@a.kr'), path(day, 3))));
    await setDoc(doc(staff('d2'), `schools/${A}/rooms/music/managers/d2`), { pin: '1234' });
    await assertSucceeds(deleteDoc(doc(staff('d2'), path(day, 4))));
  });

  // 실, PIN, 만든 기기의 담당자 기록을 한 번에 쓴다
  function createRoom(db: ReturnType<typeof anon>, uid: string, r: string, pin: string, opts: { skipPin?: boolean; mgrPin?: string } = {}) {
    const batch = writeBatch(db);
    batch.set(doc(db, `schools/${A}/rooms/${r}`), { name: '미술실', managerName: '이교사', order: 1 });
    if (!opts.skipPin) batch.set(doc(db, `schools/${A}/roomPins/${r}`), { pin });
    batch.set(doc(db, `schools/${A}/rooms/${r}/managers/${uid}`), { pin: opts.mgrPin ?? pin });
    return batch.commit();
  }

  it('입장한 누구나 PIN과 함께 특별실을 만들고, 만든 기기가 담당자가 된다', async () => {
    await assertFails(createRoom(staff('x'), 'x', 'art', '4321'));
    await assertFails(createRoom(staff('d1'), 'd1', 'art', '4321', { skipPin: true }));
    await assertFails(createRoom(staff('d1'), 'd1', 'art', '4321', { mgrPin: '0000' }));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/rooms/art`), { name: '미술실', managerName: '', order: 1 }));
    await assertSucceeds(createRoom(staff('d1'), 'd1', 'art', '4321'));
    // 이미 있는 실의 PIN을 남이 새로 정해 담당자를 빼앗지 못한다
    await assertFails(createRoom(staff('d2'), 'd2', 'music', '9999'));
    const fixed = { from: kstDate(0), to: kstDate(90), cells: {}, off: {}, updatedBy: '이교사' };
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/rooms/art/fixed/current`), fixed));
  });

  it('담당자는 실 이름·PIN을 바꾸고 지울 수 있고, 다른 기기는 못 한다', async () => {
    await createRoom(staff('d1'), 'd1', 'art', '4321');
    const d1 = staff('d1');
    await assertFails(updateDoc(doc(staff('d2'), `schools/${A}/rooms/art`), { name: '미술실2' }));
    await assertSucceeds(updateDoc(doc(d1, `schools/${A}/rooms/art`), { name: '미술실2', managerName: '박교사' }));
    // PIN 바꾸기: 새 PIN과 자기 담당자 기록을 함께 고친다
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/roomPins/art`), { pin: '1111' }));
    const batch = writeBatch(d1);
    batch.set(doc(d1, `schools/${A}/roomPins/art`), { pin: '5555' });
    batch.set(doc(d1, `schools/${A}/rooms/art/managers/d1`), { pin: '5555' });
    await assertSucceeds(batch.commit());
    // 다른 기기도 PIN을 넣으면 담당자가 된다
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/rooms/art/managers/d2`), { pin: '4321' }));
    await assertSucceeds(setDoc(doc(staff('d2'), `schools/${A}/rooms/art/managers/d2`), { pin: '5555' }));
    await assertFails(deleteDoc(doc(staff('x'), `schools/${A}/rooms/art`)));
    // 실 지우기는 고정 시간표, 실, PIN을 한 번에 지운다
    const d2 = staff('d2');
    const del = writeBatch(d2);
    del.delete(doc(d2, `schools/${A}/rooms/art/fixed/current`));
    del.delete(doc(d2, `schools/${A}/rooms/art`));
    del.delete(doc(d2, `schools/${A}/roomPins/art`));
    await assertSucceeds(del.commit());
  });

  it('교시는 대표교사만 고치고, 대표교사는 실과 PIN을 고치고 지운다', async () => {
    const room = { name: '미술실', managerName: '', order: 1 };
    await assertFails(setDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}/rooms/art`), room));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/rooms/art`), room));
    await assertSucceeds(deleteDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/roomPins/music`)));
    const periods = { periods: [{ label: '1교시', start: '09:00', end: '09:40' }] };
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/config/periods`), periods));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/config/periods`), periods));
    await assertSucceeds(getDoc(doc(staff('d1'), `schools/${A}/config/periods`)));
    await assertFails(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/roomPins/art`), { pin: '12' }));
  });
});

describe('방문자 관리', () => {
  function visitor(by: string, extra: Record<string, unknown> = {}) {
    return {
      kind: 'regular', name: '홍길동', car: '12가 3456', org: '시험문화재단', purpose: '외부강사', course: '고등',
      dept: '교무부', staff: '김교사', from: '2026-03-02', to: '2026-12-31',
      slots: [{ day: 1, time: '09:00' }, { day: 3, time: '10:00' }], spec: '난타', hours: '2',
      note: '', author: '김교사', createdBy: by, createdAt: serverTimestamp(), ...extra,
    };
  }
  const shortVisit = (by: string, extra: Record<string, unknown> = {}) =>
    visitor(by, { kind: 'short', from: '2026-12-10', to: '2026-12-10', slots: [], time: '14:00', purpose: '업무', ...extra });
  const checkin = (by: string) => ({ at: serverTimestamp(), by: '박교사', byUid: by });

  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`adminIndex/sub@a.kr`).set({ schoolId: A, role: 'sub' });
    });
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  }

  it('입장한 기기는 단기·정기 방문자를 등록하고, 같은 학교 기기는 차량번호까지 읽는다', async () => {
    await setup();
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), visitor('d1')));
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/visitors/v2`), shortVisit('d1')));
    const snap = await assertSucceeds(getDoc(doc(staff('d2'), `schools/${A}/visitors/v1`)));
    expect(snap.data()!.car).toBe('12가 3456');
  });

  it('다른 학교 기기와 입장하지 않은 기기는 읽지도 쓰지도 못한다', async () => {
    await setup();
    await setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), visitor('d1'));
    await assertFails(getDoc(doc(staff('db'), `schools/${A}/visitors/v1`)));
    await assertFails(getDocs(collection(staff('x'), `schools/${A}/visitors`)));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/visitors/v2`), visitor('db')));
  });

  it('형식이 틀리거나 남의 기기 이름, 연락처 칸은 막는다', async () => {
    await setup();
    const db = staff('d1');
    const bad: Record<string, unknown>[] = [
      { createdBy: 'd2' },
      { name: '' },
      { kind: 'daily' },
      { from: '3월 2일' },
      { from: '2026-12-31', to: '2026-03-02' },
      { contact: '010-0000-0000' },
      { slots: [1, 2, 3, 4, 5, 6, 7, 8] },
      { note: 'ㄱ'.repeat(201) },
    ];
    for (const [i, extra] of bad.entries()) {
      await assertFails(setDoc(doc(db, `schools/${A}/visitors/b${i}`), visitor(extra.createdBy === 'd2' ? 'd2' : 'd1', extra)));
    }
    // 단기는 하루짜리이고 요일 시간이 없다
    await assertFails(setDoc(doc(db, `schools/${A}/visitors/s1`), shortVisit('d1', { to: '2026-12-11' })));
    await assertFails(setDoc(doc(db, `schools/${A}/visitors/s2`), shortVisit('d1', { slots: [{ day: 1, time: '09:00' }] })));
  });

  it('등록한 기기와 대표교사·부관리자만 고치고 지운다', async () => {
    await setup();
    await setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), visitor('d1'));
    const created = (await getDoc(doc(staff('d1'), `schools/${A}/visitors/v1`))).data()!.createdAt;
    const change = { ...visitor('d1'), org: '바뀐 기관', createdAt: created, updatedAt: serverTimestamp() };

    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/visitors/v1`), change));
    await assertFails(deleteDoc(doc(staff('d2'), `schools/${A}/visitors/v1`)));
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), change));
    await assertSucceeds(setDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}/visitors/v1`), change));
    // 등록자를 바꾸는 고치기는 막는다
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), { ...change, createdBy: 'd2' }));
    await assertSucceeds(deleteDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/visitors/v1`)));
  });

  it('입실 확인은 입장한 누구나 누르고 되돌리며, 누른 사람이 남는다', async () => {
    await setup();
    await setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), visitor('d1'));
    const path = `schools/${A}/visitors/v1/checkins/2026-12-09`;
    // 남의 기기 이름, 날짜가 아닌 문서 이름, 없는 방문자는 막는다
    await assertFails(setDoc(doc(staff('d2'), path), checkin('d1')));
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/visitors/v1/checkins/today`), checkin('d2')));
    await assertFails(setDoc(doc(staff('d2'), `schools/${A}/visitors/none/checkins/2026-12-09`), checkin('d2')));
    await assertFails(setDoc(doc(staff('db'), path), checkin('db')));

    await assertSucceeds(setDoc(doc(staff('d2'), path), checkin('d2')));
    await assertSucceeds(getDoc(doc(staff('d1'), path)));
    await assertFails(setDoc(doc(staff('d1'), path), checkin('d1'))); // 덮어쓰기는 안 됨
    await assertSucceeds(deleteDoc(doc(staff('d1'), path)));
  });

  it('방문자를 지우면서 입실 확인 기록도 함께 지울 수 있다', async () => {
    await setup();
    await setDoc(doc(staff('d1'), `schools/${A}/visitors/v1`), visitor('d1'));
    await setDoc(doc(staff('d2'), `schools/${A}/visitors/v1/checkins/2026-12-09`), checkin('d2'));
    const db = staff('d1');
    const batch = writeBatch(db);
    batch.delete(doc(db, `schools/${A}/visitors/v1/checkins/2026-12-09`));
    batch.delete(doc(db, `schools/${A}/visitors/v1`));
    await assertSucceeds(batch.commit());
  });
});

describe('고장신고', () => {
  const repair = (by: string, extra: Record<string, unknown> = {}) => ({
    place: '과학실', kind: '컴퓨터', symptom: '켜지지 않습니다.', status: 'new', author: '김교사', createdBy: by, createdAt: serverTimestamp(), ...extra,
  });
  const path = `schools/${A}/repairs/r1`;
  const at = { updatedAt: serverTimestamp() };

  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    await assertSucceeds(setDoc(doc(staff('d1'), path), repair('d1')));
  }

  it('같은 학교에서만 함께 보고, 관리자도 신고한다', async () => {
    await setup();
    await assertSucceeds(getDocs(collection(staff('d2'), `schools/${A}/repairs`)));
    await assertFails(getDocs(collection(staff('db'), `schools/${A}/repairs`)));
    await assertFails(getDoc(doc(staff('x'), path)));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/repairs/r2`), repair('db')));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/repairs/r2`), repair('oa')));
  });

  it('남의 이름, 처리된 상태, 모르는 기기와 칸으로는 신고하지 못한다', async () => {
    await setup();
    const bad = [{ createdBy: 'd2' }, { status: 'doing' }, { status: 'done', doneOn: '2026-12-01' }, { result: '고침' }, { kind: '자동차' }, { place: '' }, { symptom: 'ㄱ'.repeat(301) }, { photo: 'x' }];
    for (const [i, extra] of bad.entries()) await assertFails(setDoc(doc(staff('d1'), `schools/${A}/repairs/b${i}`), repair('d1', extra)));
  });

  it('신고한 기기는 접수 상태일 때만 내용을 고치고 취소하며, 상태는 못 바꾼다', async () => {
    await setup();
    await assertSucceeds(updateDoc(doc(staff('d1'), path), { place: '도서실', ...at }));
    await assertFails(updateDoc(doc(staff('d2'), path), { place: '체육관', ...at }));
    await assertFails(deleteDoc(doc(staff('d2'), path)));
    await assertFails(updateDoc(doc(staff('d1'), path), { status: 'doing', ...at }));
    await assertFails(updateDoc(doc(staff('d1'), path), { author: '박교사', ...at }));
    await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), path), { status: 'doing', result: '부품 신청', ...at }));
    await assertFails(updateDoc(doc(staff('d1'), path), { place: '체육관', ...at }));
    await assertFails(deleteDoc(doc(staff('d1'), path)));
  });

  it('접수 상태의 자기 신고는 취소할 수 있다', async () => {
    await setup();
    await assertSucceeds(deleteDoc(doc(staff('d1'), path)));
  });

  it('관리자는 상태를 바꾸고 지우지만 신고 내용은 못 고친다. 완료에는 날짜가 있어야 한다', async () => {
    await setup();
    const admin = google('oa', 'owner@a.kr');
    await assertFails(updateDoc(doc(admin, path), { symptom: '바꾼 글', ...at }));
    await assertFails(updateDoc(doc(admin, path), { status: 'done', result: '고침', ...at }));
    await assertFails(updateDoc(doc(admin, path), { status: 'done', doneOn: '2026-12-24', ...at }));
    await assertFails(updateDoc(doc(admin, path), { doneOn: '2026-12-24', ...at }));
    await assertSucceeds(updateDoc(doc(admin, path), { status: 'done', result: '고침', doneOn: '2026-12-24', ...at }));
    await assertFails(updateDoc(doc(admin, path), { status: 'doing', ...at }));
    await assertFails(deleteDoc(doc(google('ob', 'owner@b.kr'), path)));
    await assertSucceeds(deleteDoc(doc(admin, path)));
  });

  const apply = (uid: string, code: string, extra: object = {}) => ({ code, email: mail(uid), name: '김수*', status: 'waiting', appliedAt: serverTimestamp(), ...extra });

  it('업체 코드는 대표교사만 만들고, 코드가 맞아야 신청한다', async () => {
    await setup();
    const code = `schools/${A}/private/repairCode`, mine = `schools/${A}/repairers/v`;
    const ask = (c: string, extra = {}) => setDoc(doc(staff('v'), mine), apply('v', c, extra));
    await assertFails(ask('111111')); // 코드를 만들기 전
    await assertFails(setDoc(doc(google('sa', 'sub@a.kr'), code), { code: '111111', issuedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(staff('d1'), code), { code: '111111', issuedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), code), { code: '111111', issuedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(google('sa', 'sub@a.kr'), code)));
    await assertFails(getDoc(doc(staff('d1'), code)));
    await assertFails(ask('222222'));
    await assertFails(ask(CODE_A)); // 학교 코드로는 신청하지 못한다
    await assertFails(ask('111111', { phone: '010' }));
    await assertFails(ask('111111', { status: 'approved' }));
    await assertFails(setDoc(doc(staff('w'), mine), apply('v', '111111')));
    await assertFails(setDoc(doc(anon('v'), mine), apply('v', '111111')));
    await assertFails(setDoc(doc(staff('v'), `schools/${A}/members/v`), application('v', '111111')));
    await assertSucceeds(ask('111111'));
    await assertFails(getDoc(doc(staff('v'), code)));
    await assertFails(updateDoc(doc(staff('v'), mine), { status: 'approved', approvedAt: serverTimestamp() }));
  });

  it('승인받은 업체는 고장신고만 보고 처리 결과만 적으며, 내보내면 바로 막힌다', async () => {
    await setup();
    const owner = google('oa', 'owner@a.kr'), v = staff('v'), mine = `schools/${A}/repairers/v`;
    await assertSucceeds(setDoc(doc(owner, `schools/${A}/private/repairCode`), { code: '111111', issuedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(v, mine), apply('v', '111111')));
    await assertFails(getDocs(collection(v, `schools/${A}/repairs`)));
    await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), mine), { status: 'approved', approvedAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(v, `schools/${A}/repairs`)));
    await assertSucceeds(updateDoc(doc(v, path), { status: 'done', result: '전원부 교체', doneOn: '2026-12-24', ...at }));
    await assertFails(updateDoc(doc(v, path), { symptom: '바꾼 글', ...at }));
    await assertFails(deleteDoc(doc(v, path)));
    await assertFails(setDoc(doc(v, `schools/${A}/repairs/r9`), repair('v')));
    for (const c of ['manuals', 'manuals/m/parts', 'collects', 'forms', 'visitors', 'weekly', 'events', 'timetables', 'timetablesNext', 'schedules', 'devices', 'members', 'repairers', 'config', 'rooms', 'codeRequests', 'floors', 'weeklyNotes', 'timetableHistory', 'admin', 'private'])
      await assertFails(getDocs(collection(v, `schools/${A}/${c}`)));
    await assertFails(getDoc(doc(v, `schools/${A}`)));
    await assertFails(getDoc(doc(v, `schools/${A}/config/staff`)));
    await assertFails(getDocs(collection(v, `schools/${B}/repairs`)));
    await assertSucceeds(deleteDoc(doc(owner, mine)));
    await assertFails(getDocs(collection(v, `schools/${A}/repairs`)));
    await assertFails(updateDoc(doc(v, path), { result: '다시', ...at }));
  });
});

describe('취합·서식', () => {
  const sheet = 'https://docs.google.com/spreadsheets/d/abc/edit?gid=0#gid=0';
  const at = { updatedAt: serverTimestamp() };
  const base = { title: '교원 연수 이수 시간', dept: '연구부', url: sheet, author: '김교사' };
  const collect = (by: string, extra: Record<string, unknown> = {}) => ({ ...base, due: '2027-01-07', target: '전체 교직원', createdBy: by, createdAt: serverTimestamp(), ...extra });
  const form = (by: string, extra: Record<string, unknown> = {}) => ({ ...base, kind: '한글 파일', url: 'https://drive.google.com/file/d/abc/view', createdBy: by, createdAt: serverTimestamp(), ...extra });
  const kinds = [['collects', collect], ['forms', form]] as const;

  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    for (const [c, make] of kinds) await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/${c}/x`), make('d1')));
  }

  it('같은 학교 교직원만 보고 올린다', async () => {
    await setup();
    for (const [c, make] of kinds) {
      const path = `schools/${A}/${c}`;
      await assertSucceeds(getDocs(collection(staff('d2'), path)));
      await assertFails(getDocs(collection(staff('db'), path)));
      await assertFails(getDoc(doc(staff('x'), `${path}/x`)));
      await assertFails(setDoc(doc(staff('db'), `${path}/y`), make('db')));
      await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `${path}/y`), make('oa')));
    }
  });

  it('올린 기기와 관리자만 고치고 지우며, 올린 사람은 바꾸지 못한다', async () => {
    await setup();
    for (const [c] of kinds) {
      const path = `schools/${A}/${c}/x`;
      await assertFails(updateDoc(doc(staff('d2'), path), { title: '남이 고침', ...at }));
      await assertFails(deleteDoc(doc(staff('d2'), path)));
      await assertSucceeds(updateDoc(doc(staff('d1'), path), { title: '내가 고침', ...at }));
      await assertFails(updateDoc(doc(staff('d1'), path), { title: '시각 없음', updatedAt: new Date(0) }));
      await assertFails(updateDoc(doc(staff('d1'), path), { author: '박교사', ...at }));
      await assertFails(updateDoc(doc(staff('d1'), path), { createdBy: 'd2', ...at }));
      await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), path), { title: '관리자가 고침', ...at }));
      await assertFails(updateDoc(doc(google('sa', 'sub@a.kr'), path), { url: 'https://evil.example/', ...at }));
      await assertFails(deleteDoc(doc(google('ob', 'owner@b.kr'), path)));
      await assertSucceeds(deleteDoc(doc(staff('d1'), path)));
    }
  });

  it('구글 문서도구와 드라이브가 아닌 주소, 모르는 칸은 받지 않는다', async () => {
    await setup();
    const urls = ['http://docs.google.com/a', 'https://docs.google.com.evil.kr/a', 'https://evil.kr/https://docs.google.com/a', 'https://docsxgoogle.com/a', 'https://docs.google.com@b.kr/a', 'javascript:alert(1)', 'https://docs.google.com/a b', `https://docs.google.com/${'a'.repeat(500)}`, ''];
    const shared = [...urls.map((url) => ({ url })), { createdBy: 'd2' }, { title: '' }, { title: 'ㄱ'.repeat(61) }, { dept: '' }, { author: '' }, { memo: 'x' }, { updatedAt: serverTimestamp() }];
    for (const extra of [...shared, { due: '1월 7일' }, { target: '' }]) await assertFails(setDoc(doc(staff('d1'), `schools/${A}/collects/b`), collect('d1', extra)));
    for (const extra of [...shared, { kind: '사진' }]) await assertFails(setDoc(doc(staff('d1'), `schools/${A}/forms/b`), form('d1', extra)));
  });
});

describe('매뉴얼', () => {
  const manual = (by: string, extra: Record<string, unknown> = {}) => ({ title: '안전사고 처리', dept: '학생부', url: '', pages: 2, parts: 1, author: '김교사', createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra });
  const text = { pages: [{ n: 1, t: '첫 쪽' }, { n: 2, t: '둘째 쪽' }] };
  const path = `schools/${A}/manuals/m`;
  const owner = () => google('oa', 'owner@a.kr'), sub = () => google('sa', 'sub@a.kr');
  const put = (db: ReturnType<typeof anon>, by: string, at = path, body = manual(by)) => {
    const b = writeBatch(db);
    b.set(doc(db, at), body);
    b.set(doc(db, `${at}/parts/0`), text);
    return b.commit();
  };

  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
    await assertSucceeds(put(sub(), 'sa'));
  }

  it('같은 학교 교직원은 보기만 하고, 넣기·고치기·지우기는 관리자만 한다', async () => {
    await setup();
    for (const at of [`schools/${A}/manuals`, `${path}/parts`]) {
      await assertSucceeds(getDocs(collection(staff('d1'), at)));
      await assertSucceeds(getDocs(collection(owner(), at)));
      for (const db of [staff('db'), staff('x'), google('ob', 'owner@b.kr')]) await assertFails(getDocs(collection(db, at)));
    }
    await assertFails(put(staff('d1'), 'd1', `schools/${A}/manuals/y`));
    await assertFails(updateDoc(doc(staff('d1'), path), { title: '고침', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(staff('d1'), `${path}/parts/0`), text));
    for (const at of [path, `${path}/parts/0`]) {
      await assertFails(deleteDoc(doc(staff('d1'), at)));
      await assertFails(deleteDoc(doc(google('ob', 'owner@b.kr'), at)));
    }
    await assertSucceeds(updateDoc(doc(owner(), path), { title: '고침', url: 'https://drive.google.com/file/d/a/view', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner(), path), { title: '고침', author: '다른 사람', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner(), path), { title: '시각 없음' , updatedAt: new Date(0) }));
    await assertSucceeds(deleteDoc(doc(owner(), `${path}/parts/0`)));
    await assertSucceeds(deleteDoc(doc(owner(), path)));
  });

  it('다른 사이트 주소, 모르는 칸, 범위를 벗어난 값은 받지 않는다', async () => {
    await setup();
    for (const extra of [{ url: 'https://evil.kr/a' }, { url: null }, { title: '' }, { title: 'ㄱ'.repeat(61) }, { dept: '' }, { pages: 0 }, { pages: 501 }, { pages: '2' }, { parts: 11 }, { author: '' }, { createdBy: 'd1' }, { memo: 'x' }])
      await assertFails(setDoc(doc(owner(), `schools/${A}/manuals/b`), manual('oa', extra)));
    for (const [n, body] of [['10', text], ['a', text], ['1', { pages: [] }], ['1', { pages: '글' }], ['1', { ...text, memo: 'x' }]] as const) await assertFails(setDoc(doc(owner(), `${path}/parts/${n}`), body));
  });
});

describe('전체시간표', () => {
  const tt = (by: string, extra: Record<string, unknown> = {}) => ({
    classes: [{ name: '1-1', homeroom: '교사B', cells: { '1-1': { s: '국어' }, '1-2': { s: '체육', t: '최혁주' } } }],
    periods: [{ label: '1교시', start: '09:00', end: '09:40' }],
    updatedAt: serverTimestamp(), updatedBy: '김교사', updatedUid: by, ...extra,
  });
  const hist = (extra: Record<string, unknown> = {}) => ({
    course: 'middle', classes: [], periods: [], savedAt: serverTimestamp(), savedBy: '김교사', replacedBy: '박교사', ...extra,
  });

  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr');
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('d2'), A, 'd2', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  }

  it('입장한 누구나 시간표를 올리고 남이 올린 것도 바꾸며, 같은 학교만 읽는다', async () => {
    await setup();
    await assertSucceeds(setDoc(doc(staff('d1'), `schools/${A}/timetables/middle`), tt('d1')));
    await assertSucceeds(setDoc(doc(staff('d2'), `schools/${A}/timetables/middle`), tt('d2')));
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/timetables/elem`), tt('oa')));
    await assertSucceeds(getDoc(doc(staff('d1'), `schools/${A}/timetables/middle`)));
    await assertFails(getDoc(doc(staff('db'), `schools/${A}/timetables/middle`)));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/timetables/middle`), tt('db')));
    await assertFails(deleteDoc(doc(staff('d1'), `schools/${A}/timetables/middle`)));
  });

  it('없는 과정, 남의 기기 이름, 모르는 칸, 너무 많은 학급은 막는다', async () => {
    await setup();
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetables/kinder`), tt('d1')));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetables/middle`), tt('d2')));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetables/middle`), tt('d1', { secret: 1 })));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetables/middle`), tt('d1', { updatedBy: '' })));
    const many = Array.from({ length: 41 }, (_, i) => ({ name: `${i}`, homeroom: '', cells: {} }));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetables/middle`), tt('d1', { classes: many })));
  });

  it('바꾸기 직전 사본은 남기고 지울 수 있지만 고칠 수는 없다', async () => {
    await setup();
    const path = `schools/${A}/timetableHistory/h1`;
    await assertSucceeds(setDoc(doc(staff('d1'), path), hist()));
    await assertFails(setDoc(doc(staff('d1'), `schools/${A}/timetableHistory/h2`), hist({ course: 'kinder' })));
    await assertFails(setDoc(doc(staff('db'), `schools/${A}/timetableHistory/h3`), hist()));
    await assertFails(updateDoc(doc(staff('d1'), path), { savedBy: '누군가' }));
    await assertSucceeds(getDoc(doc(staff('d2'), path)));
    await assertSucceeds(deleteDoc(doc(staff('d2'), path)));
  });
});

describe('학교 색', () => {
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
  });

  it('대표교사와 부관리자는 정해진 색으로 바꿀 수 있다', async () => {
    await assertSucceeds(updateDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}`), { theme: 'forest' }));
    await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}`), { theme: 'sunset' }));
  });

  it('목록에 없는 색이나 다른 칸을 함께 바꾸는 것은 막힌다', async () => {
    const owner = google('oa', 'owner@a.kr');
    await assertFails(updateDoc(doc(owner, `schools/${A}`), { theme: 'black' }));
    await assertFails(updateDoc(doc(owner, `schools/${A}`), { theme: 'teal', name: '바뀐 이름' }));
    await assertFails(updateDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}`), { theme: 'teal', status: 'pending' }));
  });

  it('입장한 기기와 다른 학교 관리자는 색을 바꿀 수 없다', async () => {
    const dev = staff('d1');
    await enter(dev, A, 'd1', CODE_A);
    await assertFails(updateDoc(doc(dev, `schools/${A}`), { theme: 'violet' }));
    await assertFails(updateDoc(doc(google('ob', 'owner@b.kr'), `schools/${A}`), { theme: 'violet' }));
  });
});

describe('교실 위치', () => {
  const IMG = 'data:image/webp;base64,AAAA';
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
  });

  it('대표교사와 부관리자는 평면도를 올리고 고치고 지운다', async () => {
    const owner = google('oa', 'owner@a.kr');
    await assertSucceeds(setDoc(doc(owner, `schools/${A}/floors/f1`), { name: '본관 1층', order: 0, image: IMG, updatedBy: '대표' }));
    await assertSucceeds(updateDoc(doc(google('sa', 'sub@a.kr'), `schools/${A}/floors/f1`), { order: 3 }));
    await assertSucceeds(deleteDoc(doc(owner, `schools/${A}/floors/f1`)));
  });

  it('입장한 교직원 기기도 올리고 고치고 지우며, 다른 학교와 입장 안 한 기기는 못 한다', async () => {
    await assertSucceeds(setDoc(doc(google('oa', 'owner@a.kr'), `schools/${A}/floors/f1`), { name: '본관 1층', order: 0, image: IMG }));
    const dev = staff('d1');
    await enter(dev, A, 'd1', CODE_A);
    await assertSucceeds(getDoc(doc(dev, `schools/${A}/floors/f1`)));
    await assertSucceeds(setDoc(doc(dev, `schools/${A}/floors/f2`), { name: '2층', order: 1, image: IMG, updatedBy: '교사' }));
    await assertSucceeds(updateDoc(doc(dev, `schools/${A}/floors/f1`), { name: '본관 1층(새)' }));
    await assertSucceeds(deleteDoc(doc(dev, `schools/${A}/floors/f2`)));
    await assertFails(setDoc(doc(staff('x9'), `schools/${A}/floors/f3`), { name: '3층', order: 2, image: IMG }));
    const devB = staff('d2');
    await enter(devB, B, 'd2', CODE_B);
    await assertFails(setDoc(doc(devB, `schools/${A}/floors/f3`), { name: '3층', order: 2, image: IMG }));
    await assertFails(getDoc(doc(google('ob', 'owner@b.kr'), `schools/${A}/floors/f1`)));
  });

  it('그림이 아닌 값, 너무 큰 그림, 모르는 칸은 막는다', async () => {
    const owner = google('oa', 'owner@a.kr');
    await assertFails(setDoc(doc(owner, `schools/${A}/floors/f1`), { name: '1층', order: 0, image: 'https://example.com/a.png' }));
    await assertFails(setDoc(doc(owner, `schools/${A}/floors/f1`), { name: '1층', order: 0, image: 'data:image/png;base64,' + 'A'.repeat(1000001) }));
    await assertFails(setDoc(doc(owner, `schools/${A}/floors/f1`), { name: '1층', order: 0, image: IMG, memo: 'x' }));
  });
});

describe('내교실', () => {
  const save = (rev: number, more = {}) => ({ data: '{"subject":"국어"}', rev, updatedAt: serverTimestamp(), ...more });
  const PATHS = ['users/me/plans/p1', 'users/me/settings/setup', 'users/me/board/2026-10-2'];

  it('구글로 로그인한 본인만 읽고 쓴다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    const dev = staff('d1');
    await enter(dev, A, 'd1', CODE_A);
    const me = google('me', 'me@a.kr');
    const others = [
      google('other', 'other@a.kr'),
      google('oa', 'owner@a.kr'),
      google('sa', 'sub@a.kr'),
      google('op', 'operator@school.invalid'),
      dev,
      env.unauthenticatedContext().firestore() as unknown as Firestore,
    ];
    for (const path of PATHS) {
      await assertSucceeds(setDoc(doc(me, path), save(1)));
      await assertSucceeds(getDoc(doc(me, path)));
      for (const db of others) {
        await assertFails(getDoc(doc(db, path)));
        await assertFails(setDoc(doc(db, path), save(2)));
        await assertFails(deleteDoc(doc(db, path)));
      }
    }
    for (const list of ['users/me/plans', 'users/me/board']) {
      await assertSucceeds(getDocs(collection(me, list)));
      for (const db of others) await assertFails(getDocs(collection(db, list)));
    }
    for (const path of PATHS) await assertSucceeds(deleteDoc(doc(me, path)));
  });

  it('학교 코드로 들어온 기기(익명)는 자기 아이디 칸도 쓰지 못한다', async () => {
    await assertFails(setDoc(doc(anon('d1'), 'users/d1/plans/p1'), save(1)));
  });

  it('번호가 하나씩 늘 때만 저장된다', async () => {
    const me = google('me', 'me@a.kr');
    const p = doc(me, PATHS[0]);
    await assertFails(setDoc(p, save(2)));
    await assertSucceeds(setDoc(p, save(1)));
    await assertFails(setDoc(p, save(1)));
    await assertFails(setDoc(p, save(3)));
    await assertSucceeds(setDoc(p, save(2)));
  });

  it('모르는 칸, 너무 긴 글, 정하지 않은 자리는 본인도 막힌다', async () => {
    const me = google('me', 'me@a.kr');
    await assertFails(setDoc(doc(me, PATHS[0]), save(1, { students: ['가'] })));
    await assertFails(setDoc(doc(me, PATHS[0]), save(1, { data: 'a'.repeat(300001) })));
    await assertFails(setDoc(doc(me, PATHS[0]), save(1, { data: { subject: '국어' } })));
    await assertFails(setDoc(doc(me, PATHS[0]), save(1, { updatedAt: new Date(0) })));
    await assertFails(setDoc(doc(me, 'users/me/board/students'), save(1)));
    await assertFails(setDoc(doc(me, 'users/me'), save(1)));
    await assertFails(setDoc(doc(me, 'users/me/settings/students'), save(1)));
    await assertFails(setDoc(doc(me, 'users/me/students/s1'), save(1)));
  });
});

describe('업무분장', () => {
  const list = (extra: object = {}) => ({ items: [{ id: 'a', dept: '교무부', name: '홍길동', role: '부장', duty: '교육과정' }], updatedAt: serverTimestamp(), ...extra });
  const at = (db: Firestore) => doc(db, `schools/${A}/config/staff`);
  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  }

  it('대표교사와 부관리자만 고치고, 입장한 교직원은 보기만 한다', async () => {
    await setup();
    await assertSucceeds(setDoc(at(google('oa', 'owner@a.kr')), list()));
    await assertSucceeds(setDoc(at(google('sa', 'sub@a.kr')), list()));
    await assertSucceeds(getDoc(at(staff('d1'))));
    await assertFails(setDoc(at(staff('d1')), list()));
    await assertFails(deleteDoc(at(google('oa', 'owner@a.kr'))));
  });

  it('다른 학교와 입장하지 않은 사람은 명단을 볼 수 없다', async () => {
    await setup();
    await assertSucceeds(setDoc(at(google('oa', 'owner@a.kr')), list()));
    for (const db of [staff('db'), staff('nobody'), google('ob', 'owner@b.kr'), google('x', 'x@a.kr')]) {
      await assertFails(getDoc(at(db)));
      await assertFails(setDoc(at(db), list()));
    }
  });

  it('모르는 칸과 너무 긴 명단은 막는다', async () => {
    await setup();
    const me = google('oa', 'owner@a.kr');
    await assertFails(setDoc(at(me), list({ updatedBy: '누군가' })));
    await assertFails(setDoc(at(me), list({ items: 'x' })));
    await assertFails(setDoc(at(me), list({ items: Array.from({ length: 401 }, (_, i) => ({ id: `${i}` })) })));
  });
});

describe('학사일정', () => {
  const plan = (extra: object = {}) => ({ items: [{ id: 'a', name: '체육대회', from: '2026-05-14', to: '2026-05-14', c: [], h: false }], kept: [], updatedAt: serverTimestamp(), ...extra });
  const at = (db: Firestore, year = '2026', school = A) => doc(db, `schools/${school}/schedules/${year}`);
  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  }

  it('대표교사와 부관리자만 고치고, 입장한 교직원은 보기만 한다', async () => {
    await setup();
    await assertSucceeds(setDoc(at(google('oa', 'owner@a.kr')), plan()));
    await assertSucceeds(setDoc(at(google('sa', 'sub@a.kr')), plan()));
    await assertSucceeds(getDoc(at(staff('d1'))));
    await assertFails(setDoc(at(staff('d1')), plan()));
    await assertFails(setDoc(at(google('x', 'x@a.kr')), plan()));
    await assertFails(deleteDoc(at(google('oa', 'owner@a.kr'))));
  });

  it('다른 학교 것은 보지도 고치지도 못한다', async () => {
    await setup();
    await assertSucceeds(setDoc(at(google('oa', 'owner@a.kr')), plan()));
    await assertFails(getDoc(at(staff('db'))));
    await assertFails(getDoc(at(google('ob', 'owner@b.kr'))));
    await assertFails(setDoc(at(google('ob', 'owner@b.kr')), plan()));
  });

  it('학년도가 아닌 이름, 모르는 칸(고친 사람 이름 등), 너무 많은 일정은 막는다', async () => {
    await setup();
    const me = google('oa', 'owner@a.kr');
    await assertFails(setDoc(at(me, 'next'), plan()));
    await assertFails(setDoc(at(me), plan({ updatedBy: '누군가' })));
    await assertFails(setDoc(at(me), plan({ items: 'x' })));
    await assertFails(setDoc(at(me), plan({ items: Array.from({ length: 401 }, (_, i) => ({ id: `${i}` })) })));
    await assertFails(setDoc(at(me), { items: [], kept: [] }));
  });
});

describe('새 학년도 준비', () => {
  const list = (extra: object = {}) => ({ items: [{ id: 'a', dept: '교무부', name: '홍길동', role: '', duty: '' }], updatedAt: serverTimestamp(), ...extra });
  const tt = (by: string, extra: object = {}) => ({ classes: [{ name: '1-1', homeroom: '교사B', cells: {} }], periods: [], updatedAt: serverTimestamp(), updatedBy: '김교사', updatedUid: by, ...extra });
  const staffAt = (db: Firestore) => doc(db, `schools/${A}/config/staffNext`);
  const ttAt = (db: Firestore, course = 'middle') => doc(db, `schools/${A}/timetablesNext/${course}`);
  const owner = () => google('oa', 'owner@a.kr');
  const sub = () => google('sa', 'sub@a.kr');
  async function setup() {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  }

  it('준비 업무분장은 대표교사와 부관리자만 보고 고친다', async () => {
    await setup();
    await assertSucceeds(setDoc(staffAt(owner()), list()));
    await assertSucceeds(setDoc(staffAt(sub()), list()));
    await assertSucceeds(getDoc(staffAt(sub())));
    for (const db of [staff('d1'), staff('db'), staff('nobody'), google('ob', 'owner@b.kr')]) {
      await assertFails(getDoc(staffAt(db)));
      await assertFails(setDoc(staffAt(db), list()));
      await assertFails(deleteDoc(staffAt(db)));
    }
    await assertFails(setDoc(staffAt(owner()), list({ updatedBy: '누군가' })));
    await assertFails(deleteDoc(staffAt(sub())));
    await assertSucceeds(deleteDoc(staffAt(owner())));
  });

  it('준비 시간표는 같은 학교 누구나 보고 올리고, 대표교사만 지운다', async () => {
    await setup();
    await assertSucceeds(setDoc(ttAt(staff('d1')), tt('d1')));
    await assertSucceeds(getDoc(ttAt(staff('d1'))));
    await assertFails(getDoc(ttAt(staff('db'))));
    await assertFails(setDoc(ttAt(staff('db')), tt('db')));
    await assertFails(setDoc(ttAt(staff('d1'), 'kinder'), tt('d1')));
    await assertFails(setDoc(ttAt(staff('d1')), tt('d1', { secret: 1 })));
    await assertFails(deleteDoc(ttAt(staff('d1'))));
    await assertFails(deleteDoc(ttAt(sub())));
    await assertSucceeds(deleteDoc(ttAt(owner())));
  });
});

describe('학적현황', () => {
  const at = (db: Firestore) => doc(db, `schools/${A}/config/students`);
  const data = (extra: object = {}) => ({ classes: [{ course: 'middle', name: '1-1', boys: 4, girls: 2 }], year: 2026, updatedBy: '김교사', updatedAt: serverTimestamp(), ...extra });
  const owner = () => google('oa', 'owner@a.kr');
  const sub = () => google('sa', 'sub@a.kr');
  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await env.withSecurityRulesDisabled((c) => c.firestore().doc(`schools/${A}`).update({ academicYear: 2026 }));
    await enter(staff('d1'), A, 'd1', CODE_A);
    await enter(staff('db'), B, 'db', CODE_B);
  });

  it('같은 학교 교직원 모두가 보고, 대표교사와 부관리자만 고친다', async () => {
    await assertSucceeds(setDoc(at(owner()), data()));
    await assertSucceeds(setDoc(at(sub()), data()));
    await assertSucceeds(getDoc(at(staff('d1'))));
    await assertFails(setDoc(at(staff('d1')), data()));
    for (const db of [staff('db'), staff('nobody'), google('ob', 'owner@b.kr')]) {
      await assertFails(getDoc(at(db)));
      await assertFails(setDoc(at(db), data()));
    }
  });

  it('지난 학년도 값, 정하지 않은 칸, 너무 많은 학급은 저장하지 못한다', async () => {
    await assertFails(setDoc(at(owner()), data({ year: 2025 })));
    await assertFails(setDoc(at(owner()), data({ names: ['가'] })));
    await assertFails(setDoc(at(owner()), data({ updatedBy: '' })));
    await assertFails(setDoc(at(owner()), data({ classes: Array.from({ length: 161 }, () => ({})) })));
  });

  it('대표교사만 지운다', async () => {
    await assertSucceeds(setDoc(at(owner()), data()));
    await assertFails(deleteDoc(at(staff('d1'))));
    await assertFails(deleteDoc(at(sub())));
    await assertSucceeds(deleteDoc(at(owner())));
  });
});

describe('학교 자료 백업 날짜', () => {
  it('대표교사만 날짜를 적고, 관리자만 본다', async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await seedSchool(B, CODE_B, 'owner@b.kr');
    await enter(staff('d1'), A, 'd1', CODE_A);
    const at = (db: Firestore) => doc(db, `schools/${A}/config/backup`);
    const owner = google('oa', 'owner@a.kr');
    await assertSucceeds(setDoc(at(owner), { on: '2026-12-31' }));
    await assertSucceeds(setDoc(at(owner), { on: '2027-01-07' }));
    await assertFails(setDoc(at(owner), { on: '어제' }));
    await assertFails(setDoc(at(owner), { on: '2027-01-07', by: '대표' }));
    await assertFails(deleteDoc(at(owner)));
    await assertSucceeds(getDoc(at(google('sa', 'sub@a.kr'))));
    for (const db of [google('sa', 'sub@a.kr'), staff('d1'), google('ob', 'owner@b.kr')]) await assertFails(setDoc(at(db), { on: '2027-01-08' }));
    for (const db of [staff('d1'), staff('nobody'), google('ob', 'owner@b.kr')]) await assertFails(getDoc(at(db)));
  });
});

describe('개인정보 번호 막기와 예전 이름 가리기', () => {
  const BAD = ['문의 010-1234-5678', '01012345678', '첫 줄\n010 1234 5678\n끝', '120304-3123456', '생년 1203043123456 확인'];
  const GOOD = ['교무실로 문의', '02-123-4567', '2026-12-10 10:00~11:00', '예산 1010000000원'];
  const ev = (content: string) => ({ date: '2026-12-09', content, dept: '교무부', author: '중학 2-1', createdBy: 'd1', createdAt: serverTimestamp() });
  const bk = (text: string, author = '중학 2-1') => ({ roomId: 'music', date: '2026-12-10', period: 1, text, author, createdBy: 'd1', createdAt: serverTimestamp() });

  beforeEach(async () => {
    await seedSchool(A, CODE_A, 'owner@a.kr', ['sub@a.kr']);
    await enter(staff('d1'), A, 'd1', CODE_A);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`schools/${A}/rooms/music`).set({ name: '음악실', managerName: '김민*', order: 0 });
    });
  });

  it('주민등록번호와 휴대전화 번호가 든 글은 저장되지 않는다', async () => {
    const db = staff('d1');
    for (const [i, t] of BAD.entries()) {
      await assertFails(setDoc(doc(db, `schools/${A}/events/b${i}`), ev(t)));
      await assertFails(setDoc(doc(db, `schools/${A}/weeklyNotes/2026-12-07`), { text: t, by: '중학 2-1', updatedAt: serverTimestamp() }));
    }
    for (const [i, t] of GOOD.entries()) {
      await assertSucceeds(setDoc(doc(db, `schools/${A}/events/g${i}`), ev(t)));
      await assertSucceeds(setDoc(doc(db, `schools/${A}/weeklyNotes/2026-12-07`), { text: t, by: '중학 2-1', updatedAt: serverTimestamp() }));
    }
  });

  it('예약자와 입실 확인자 이름은 대표교사만, 그 칸만 고친다', async () => {
    const id = 'music_2026-12-10_1';
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`schools/${A}/bookings/${id}`).set(bk('3-1반 미술', '김보라'));
      await ctx.firestore().doc(`schools/${A}/visitors/v1/checkins/2026-12-09`).set({ by: '김보라', uid: 'd1' });
    });
    const owner = google('oa', 'owner@a.kr');
    for (const [path, key] of [[`schools/${A}/bookings/${id}`, 'author'], [`schools/${A}/visitors/v1/checkins/2026-12-09`, 'by']]) {
      await assertFails(updateDoc(doc(staff('d1'), path), { [key]: '김보*' }));
      await assertFails(updateDoc(doc(google('sa', 'sub@a.kr'), path), { [key]: '김보*' }));
      await assertFails(updateDoc(doc(owner, path), { [key]: '김보*', createdBy: 'oa' }));
      await assertFails(updateDoc(doc(owner, path), { [key]: '01012345678' }));
      await assertSucceeds(updateDoc(doc(owner, path), { [key]: '김보*' }));
    }
  });

  it('이전 시간표는 대표교사만 이름을 가린다', async () => {
    const path = `schools/${A}/timetableHistory/h1`;
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(path).set({ course: 'middle', classes: [{ name: '1-1', homeroom: '김보라', cells: {} }], savedBy: '김보라', replacedBy: '이하늘' });
    });
    const change = { classes: [{ name: '1-1', homeroom: '김보*', cells: {} }], savedBy: '김보*', replacedBy: '이하*' };
    await assertFails(updateDoc(doc(staff('d1'), path), change));
    await assertFails(updateDoc(doc(google('oa', 'owner@a.kr'), path), { ...change, course: 'high' }));
    await assertFails(updateDoc(doc(google('oa', 'owner@a.kr'), path), { ...change, classes: [] }));
    await assertSucceeds(updateDoc(doc(google('oa', 'owner@a.kr'), path), change));
  });
});
