// 학적현황: 학급별 남녀 인원수만 저장한다(config/students). 학생 이름은 받지 않는다. 학급과 담임은 시간표에서 가져온다.
import { looksLikeName, privateIn } from './privacy';
import { useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { COURSES, type CourseId, type Timetable } from './timetable';

export type ClassCount = { course: CourseId; name: string; boys: number; girls: number };
export type Students = { classes: ClassCount[]; year: number; updatedBy: string; updatedAt: number };
/** 화면 한 줄. added는 시간표에 없어 직접 넣은 학급, 인원을 넣기 전이면 boys와 girls가 null */
export type StudentRow = { course: CourseId; name: string; homeroom: string; added: boolean; boys: number | null; girls: number | null };
/** 고치는 중인 한 줄. 칸에 적은 글자 그대로 */
export type StudentDraft = { key: string; course: CourseId; name: string; homeroom: string; added: boolean; boys: string; girls: string };

const ref = (schoolId: string) => doc(db, `schools/${schoolId}/config/students`);

/** 불러오는 중이면 null, 읽지 못했으면 'fail', 아직 넣지 않았으면 'none' */
export function useStudents(schoolId: string) {
  const [data, setData] = useState<Students | 'none' | 'fail' | null>(null);
  useEffect(() => {
    setData(null);
    if (!schoolId) return;
    return onSnapshot(
      ref(schoolId),
      (s) => {
        const v = s.data({ serverTimestamps: 'estimate' });
        setData(v ? { classes: v.classes, year: v.year, updatedBy: v.updatedBy, updatedAt: v.updatedAt.toMillis() } : 'none');
      },
      () => setData('fail'),
    );
  }, [schoolId]);
  return data;
}

/** 시간표의 학급에 인원을 붙이고, 시간표에 없는 학급은 그 과정 끝에 둔다. */
export const studentRows = (tts: Partial<Record<CourseId, Timetable>>, counts: ClassCount[]): StudentRow[] =>
  COURSES.flatMap(({ id }) => {
    const mine = counts.filter((c) => c.course === id);
    const classes = tts[id]?.classes ?? [];
    return [
      ...classes.map((c) => {
        const n = mine.find((x) => x.name === c.name);
        return { course: id, name: c.name, homeroom: c.homeroom, added: false, boys: n?.boys ?? null, girls: n?.girls ?? null };
      }),
      ...mine.filter((x) => !classes.some((c) => c.name === x.name)).map((x) => ({ ...x, homeroom: '', added: true })),
    ];
  });

export const totalOf = (rows: { boys: number | null; girls: number | null }[]) => {
  const boys = rows.reduce((a, r) => a + (r.boys ?? 0), 0);
  const girls = rows.reduce((a, r) => a + (r.girls ?? 0), 0);
  return { boys, girls, all: boys + girls };
};

/** 적은 것을 저장할 모양으로. 두 칸 모두 빈 학급은 넣지 않은 것으로 두고, 한 칸만 비면 0명으로 본다. */
export function readDrafts(rows: StudentDraft[]): ClassCount[] {
  const out: ClassCount[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    const blank = !r.boys && !r.girls;
    if (r.added && !name && blank) continue;
    if (!name) throw new Error('추가한 학급의 이름을 적어 주세요.');
    if (r.added && (looksLikeName(name) || privateIn(name))) throw new Error('학생 이름은 적을 수 없습니다. 학급 이름만 적어 주세요.');
    if (rows.some((x) => x !== r && x.course === r.course && x.name.trim() === name)) throw new Error(`${name} 학급이 두 번 있습니다.`);
    if (r.added && blank) throw new Error(`${name} 학급의 인원을 적어 주세요.`);
    if (!blank) out.push({ course: r.course, name, boys: Number(r.boys), girls: Number(r.girls) });
  }
  return out;
}

/** before는 고치기 시작할 때 본 저장 시각(없었으면 0). 그 사이 다른 사람이 저장했으면 덮어쓰지 않는다. */
export const saveStudents = (schoolId: string, year: number, classes: ClassCount[], by: string, before: number) =>
  runTransaction(db, async (tx) => {
    const now = await tx.get(ref(schoolId));
    if ((now.data()?.updatedAt?.toMillis() ?? 0) !== before) throw new Error('그 사이 다른 사람이 인원을 고쳤습니다. 그만두기를 누르고 다시 고쳐 주세요.');
    tx.set(ref(schoolId), { classes, year, updatedBy: by, updatedAt: serverTimestamp() });
  });
