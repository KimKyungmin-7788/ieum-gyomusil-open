// 업무분장과 교직원 명단: 자료 모양, 새 엑셀과 비교, 저장. 학교마다 문서 하나(schools/{학교}/config/staff).
import { useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { hideName } from './privacy';
import { checkPreparing } from './year';

export type StaffDraft = { dept: string; name: string; role: string; duty: string };
export type Staff = StaffDraft & { id: string };
export type StaffDiff = { key: string; kind: 'added' | 'changed' | 'missing'; mine?: Staff; theirs?: StaffDraft };
export const MAX_STAFF = 400;
export const MAX_DEPTS = 60;

export const sameStaff = (a: StaffDraft, b: StaffDraft) => a.dept === b.dept && a.name === b.name && a.role === b.role && a.duty === b.duty;

/** 가린 이름은 겹칠 수 있어 모두 같은 줄부터 맞춘다. 그다음 같은 부서의 같은 이름끼리 맞추고, 남은 사람은 이름이 한 명씩일 때만 부서를 옮긴 것으로 본다. */
export function compareStaff(mine: Staff[], theirs: StaffDraft[]): StaffDiff[] {
  const left = mine.map((x) => ({ ...x, name: hideName(x.name) }));
  const take = (x?: Staff) => (x ? left.splice(left.indexOf(x), 1)[0] : undefined);
  const pairs = theirs.map((t) => ({ t, m: take(left.find((x) => sameStaff(x, t))) }));
  for (const p of pairs) p.m ??= take(left.find((x) => x.dept === p.t.dept && x.name === p.t.name));
  for (const p of pairs) {
    if (p.m || pairs.filter((x) => !x.m && x.t.name === p.t.name).length > 1) continue;
    const found = left.filter((x) => x.name === p.t.name);
    if (found.length === 1) p.m = take(found[0]);
  }
  return [
    ...pairs.flatMap(({ t, m }, i): StaffDiff[] => (!m ? [{ key: `+${i}`, kind: 'added', theirs: t }] : sameStaff(m, t) ? [] : [{ key: m.id, kind: 'changed', mine: m, theirs: t }])),
    ...left.map((m): StaffDiff => ({ key: m.id, kind: 'missing', mine: m })),
  ];
}

export const newStaff = (d: StaffDraft): Staff => ({ id: crypto.randomUUID().slice(0, 8), ...d });

export function applyStaff(items: Staff[], picked: StaffDiff[]): Staff[] {
  let out = [...items];
  for (const { mine, theirs } of picked) {
    if (!mine) out.push(newStaff(theirs!));
    else if (!theirs) out = out.filter((x) => x.id !== mine.id);
    else out = out.map((x) => (x.id === mine.id ? { id: x.id, ...theirs } : x));
  }
  return out;
}

/** 부서 목록 순서대로 묶는다. 목록에 없는 부서는 뒤에 */
export function byDept(items: Staff[], names: string[]): { dept: string; list: Staff[] }[] {
  const depts = [...new Set([...names, ...items.map((x) => x.dept)])];
  return depts.map((dept) => ({ dept, list: items.filter((x) => x.dept === dept) }));
}

const staffRef = (schoolId: string, next = false) => doc(db, `schools/${schoolId}/config/${next ? 'staffNext' : 'staff'}`);
const deptRef = (schoolId: string) => doc(db, `schools/${schoolId}/config/departments`);

/** 불러오는 중이면 null, 읽지 못했으면 'fail'. next면 새 학년도 준비 명단(대표교사와 부관리자만 읽는다) */
export function useStaff(schoolId: string, next = false) {
  const [items, setItems] = useState<Staff[] | 'fail' | null>(null);
  const [depts, setDepts] = useState<string[]>([]);
  useEffect(() => {
    setItems(null);
    if (!schoolId) return;
    const a = onSnapshot(staffRef(schoolId, next), (s) => setItems((s.data()?.items as Staff[] | undefined) ?? []), () => setItems('fail'));
    const b = onSnapshot(deptRef(schoolId), (s) => setDepts((s.data()?.names as string[] | undefined) ?? []), () => setDepts([]));
    return () => {
      a();
      b();
    };
  }, [schoolId, next]);
  return { items, depts };
}

/** 최신 명단을 읽어 고치고, 이름을 가려 저장한다. 명단에 새로 나온 부서를 부서 목록에 더한다. depts를 주면 부서 목록도 고친다(대표교사만).
 * next면 새 학년도 준비 명단만 고친다. 부서 목록은 올해 월중행사도 쓰므로 새 학년도를 시작할 때 더한다. */
export const updateStaff = (schoolId: string, change: (now: Staff[]) => Staff[], depts: (now: string[]) => string[] = (x) => x, next = false) =>
  runTransaction(db, async (tx) => {
    if (next) checkPreparing((await tx.get(doc(db, `schools/${schoolId}`))).data()?.academicYear);
    const now = ((await tx.get(staffRef(schoolId, next))).data()?.items as Staff[] | undefined) ?? [];
    const names = next ? [...new Set(now.map((x) => x.dept))] : (((await tx.get(deptRef(schoolId))).data()?.names as string[] | undefined) ?? []);
    const items = change(now).map((x) => ({ ...x, name: hideName(x.name) }));
    const nextNames = [...new Set([...depts(names), ...items.map((x) => x.dept)])];
    if (items.length > MAX_STAFF) throw new Error(`교직원은 ${MAX_STAFF}명까지 넣을 수 있습니다.`);
    if (nextNames.length > MAX_DEPTS) throw new Error(`부서는 ${MAX_DEPTS}개까지 넣을 수 있습니다.`);
    tx.set(staffRef(schoolId, next), { items, updatedAt: serverTimestamp() });
    if (!next && nextNames.join('\n') !== names.join('\n')) tx.set(deptRef(schoolId), { names: nextNames });
  });
