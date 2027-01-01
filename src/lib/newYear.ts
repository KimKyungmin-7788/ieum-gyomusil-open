// 새 학년도 준비: 올해 업무분장·시간표와 따로 준비해 두었다가(config/staffNext, timetablesNext/{과정}) 대표교사가 한 번에 바꾼다.
import { useSearchParams } from 'react-router-dom';
import { collection, doc, getDocs, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { generateCode } from './code';
import { useSession } from './session';
import { MAX_DEPTS, type Staff } from './staff';
import { hideAuthor, hideName, hideTeachers } from './privacy';
import { COURSES, trimHistory, type Timetable } from './timetable';
import { nextYearOf } from './year';

/** 업무분장·시간표 화면에서 올해와 준비를 오간다. 주소 뒤에 ?next가 붙으면 준비 */
export function useNextYear() {
  const { access } = useSession();
  const [params, setParams] = useSearchParams();
  const year = access.kind === 'admin' || access.kind === 'device' ? nextYearOf(access.school.academicYear) : null;
  return { year, next: year !== null && params.has('next'), setNext: (on: boolean) => setParams(on ? { next: '' } : {}, { replace: true }) };
}

/** 입장 기록을 지운다. 코드가 바뀌면 기록이 남아도 규칙이 이미 막는다. */
export async function clearDevices(schoolId: string) {
  const devices = (await getDocs(collection(db, `schools/${schoolId}/devices`))).docs;
  for (let i = 0; i < devices.length; i += 400) {
    const b = writeBatch(db);
    devices.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
}

/** 준비한 업무분장·시간표, 학교 코드, 학년도를 한꺼번에 바꾸고 학적현황 인원을 비운다. 하나라도 실패하면 아무것도 바뀌지 않는다. 준비하지 않은 것은 올해 것을 그대로 둔다. */
export async function startNewYear(schoolId: string, year: number, by: string): Promise<string> {
  const at = (path: string) => doc(db, `schools/${schoolId}${path}`);
  const code = generateCode();
  await runTransaction(db, async (tx) => {
    const school = await tx.get(at(''));
    if (school.data()?.academicYear !== year - 1) throw new Error(`${year}학년도를 이미 시작했습니다. 새로 고쳐 주세요.`);
    const staffNext = await tx.get(at('/config/staffNext'));
    const names = ((await tx.get(at('/config/departments'))).data()?.names as string[] | undefined) ?? [];
    const tts = await Promise.all(COURSES.map(async ({ id }) => ({ id, now: await tx.get(at(`/timetables/${id}`)), next: await tx.get(at(`/timetablesNext/${id}`)) })));

    const items = ((staffNext.data()?.items as Staff[] | undefined) ?? []).map((x) => ({ ...x, name: hideName(x.name) }));
    if (items.length) {
      const merged = [...new Set([...names, ...items.map((x) => x.dept)])];
      if (merged.length > MAX_DEPTS) throw new Error(`부서는 ${MAX_DEPTS}개까지 넣을 수 있습니다. 관리 화면의 부서 목록에서 쓰지 않는 부서를 지워 주세요.`);
      tx.set(at('/config/staff'), { items, updatedAt: serverTimestamp() });
      if (merged.length > names.length) tx.set(at('/config/departments'), { names: merged });
    }
    if (staffNext.exists()) tx.delete(staffNext.ref);
    tx.delete(at('/config/students')); // 지난 학년도 인원이 올해 것처럼 보이지 않게 비운다

    for (const { id, now, next } of tts) {
      const a = now.data() as Timetable | undefined, b = next.data() as Timetable | undefined;
      if (b?.classes.length) {
        if (a?.classes.length)
          tx.set(doc(collection(db, `schools/${schoolId}/timetableHistory`)), { course: id, classes: hideTeachers([a.classes]).groups[0], periods: a.periods, savedAt: serverTimestamp(), savedBy: hideAuthor(a.updatedBy ?? '').slice(0, 20), replacedBy: by });
        tx.set(now.ref, { classes: hideTeachers([b.classes]).groups[0], periods: b.periods, updatedAt: serverTimestamp(), updatedBy: hideAuthor(b.updatedBy || by), updatedUid: auth.currentUser?.uid });
      }
      if (next.exists()) tx.delete(next.ref);
    }
    tx.update(at('/private/code'), { code, academicYear: year, issuedAt: serverTimestamp() });
    tx.update(at(''), { academicYear: year });
  });
  return code;
}

/** 시작한 뒤 정리: 예전 입장 기록과 오래된 시간표 사본을 지운다. 새 학년도는 이미 시작됐으므로 화면은 기다리지 않는다. */
export async function cleanUpYear(schoolId: string) {
  await clearDevices(schoolId);
  for (const { id } of COURSES) await trimHistory(schoolId, id);
}
