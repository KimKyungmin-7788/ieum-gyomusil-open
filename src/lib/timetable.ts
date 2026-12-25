// 전체시간표 자료. docs/TIMETABLE-PLAN.md
// 학급 시간표 하나만 저장하고, 교사별·교과(전담)별 보기는 여기서 계산한다.
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, getDocsFromServer, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch, type QuerySnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase';

export const COURSES = [
  { id: 'elem', label: '초' },
  { id: 'middle', label: '중' },
  { id: 'high', label: '고' },
  { id: 'major', label: '전공과' },
] as const;
export type CourseId = (typeof COURSES)[number]['id'];
export const courseLabel = (id: CourseId) => COURSES.find((c) => c.id === id)!.label;

export const DAYS = ['월', '화', '수', '목', '금'];
export const KEEP_HISTORY = 5;

export type TtCell = { s: string; t?: string }; // 과목, 가르치는 교사(없으면 담임)
export type TtClass = { name: string; homeroom: string; cells: Record<string, TtCell> }; // 칸 이름 '요일-교시'(1~5, 1~)
export type TtPeriod = { label: string; start?: string; end?: string };
export type Timetable = { classes: TtClass[]; periods: TtPeriod[]; updatedBy?: string };
export type TtHistory = { id: string; course: CourseId; classes: TtClass[]; periods: TtPeriod[]; savedAt: number; savedBy: string; replacedBy: string };

export const cellKey = (d: number, p: number) => `${d}-${p}`;
export const teacherOf = (c: TtClass, cell: TtCell) => cell.t || c.homeroom;

const readAll = (snap: QuerySnapshot) => {
  const out: Partial<Record<CourseId, Timetable>> = {};
  snap.forEach((d) => {
    const v = d.data();
    out[d.id as CourseId] = { classes: v.classes ?? [], periods: v.periods ?? [], updatedBy: v.updatedBy };
  });
  return out;
};

/** 한 번만 읽는다. 인터넷이 끊겨 있으면 '없음'으로 보이지 않게 오류를 낸다. */
export const loadTimetables = async (schoolId: string) => readAll(await getDocsFromServer(collection(db, `schools/${schoolId}/timetables`)));

export function useTimetables(schoolId: string) {
  const [data, setData] = useState<Partial<Record<CourseId, Timetable>> | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(collection(db, `schools/${schoolId}/timetables`), (snap) => setData(readAll(snap)));
  }, [schoolId]);
  return data;
}

export function useTtHistory(schoolId: string, course: CourseId) {
  const [list, setList] = useState<TtHistory[]>([]);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(query(collection(db, `schools/${schoolId}/timetableHistory`), where('course', '==', course)), (snap) =>
      setList(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data(), savedAt: d.data().savedAt?.toMillis?.() ?? Date.now() }) as TtHistory)
          .sort((a, b) => b.savedAt - a.savedAt),
      ),
    );
  }, [schoolId, course]);
  return list;
}

// 교시 수: 칸에 나오는 가장 큰 교시와 교시 설정 개수 중 큰 쪽
export function periodCount(tt: Timetable | undefined) {
  let n = tt?.periods.length ?? 0;
  for (const c of tt?.classes ?? []) for (const k of Object.keys(c.cells)) n = Math.max(n, Number(k.split('-')[1]));
  return n;
}

export function periodLabel(tt: Timetable | undefined, p: number) {
  return tt?.periods[p - 1]?.label || `${p}교시`;
}

export function periodTime(tt: Timetable | undefined, p: number) {
  const x = tt?.periods[p - 1];
  return x?.start && x?.end ? `${x.start}~${x.end}` : '';
}

// 시간표를 바꾼다. 지금 것이 있으면 사본으로 남기고, 사본은 과정마다 최근 5개만 둔다.
export async function saveTimetable(schoolId: string, course: CourseId, classes: TtClass[], by: string, current?: Timetable, periods?: TtPeriod[]) {
  const batch = writeBatch(db);
  if (current && current.classes.length > 0) {
    batch.set(doc(collection(db, `schools/${schoolId}/timetableHistory`)), {
      course,
      classes: current.classes,
      periods: current.periods,
      savedAt: serverTimestamp(),
      savedBy: (current.updatedBy ?? '').slice(0, 20),
      replacedBy: by,
    });
  }
  batch.set(doc(db, `schools/${schoolId}/timetables/${course}`), {
    classes,
    periods: periods ?? current?.periods ?? [],
    updatedAt: serverTimestamp(),
    updatedBy: by,
    updatedUid: auth.currentUser?.uid,
  });
  await batch.commit();
  const old = (await getDocs(query(collection(db, `schools/${schoolId}/timetableHistory`), where('course', '==', course)))).docs
    .sort((a, b) => (b.data().savedAt?.toMillis?.() ?? 0) - (a.data().savedAt?.toMillis?.() ?? 0))
    .slice(KEEP_HISTORY);
  await Promise.all(old.map((d) => deleteDoc(d.ref)));
}

export async function restoreTimetable(schoolId: string, h: TtHistory, by: string, current?: Timetable) {
  await saveTimetable(schoolId, h.course, h.classes, by, current, h.periods);
  await deleteDoc(doc(db, `schools/${schoolId}/timetableHistory/${h.id}`));
}

export async function savePeriods(schoolId: string, course: CourseId, periods: TtPeriod[], by: string, current?: Timetable) {
  await setDoc(doc(db, `schools/${schoolId}/timetables/${course}`), {
    classes: current?.classes ?? [],
    periods,
    updatedAt: serverTimestamp(),
    updatedBy: by,
    updatedUid: auth.currentUser?.uid,
  });
}

// 교사 한 명의 수업
export type Lesson = { course: CourseId; cls: TtClass; d: number; p: number; s: string };

export function lessonsByTeacher(tts: Partial<Record<CourseId, Timetable>>) {
  const map = new Map<string, Lesson[]>();
  for (const { id } of COURSES) {
    for (const cls of tts[id]?.classes ?? []) {
      for (const [k, cell] of Object.entries(cls.cells)) {
        const name = teacherOf(cls, cell);
        if (!name) continue;
        const [d, p] = k.split('-').map(Number);
        if (!map.has(name)) map.set(name, []);
        map.get(name)!.push({ course: id, cls, d, p, s: cell.s });
      }
    }
  }
  return map;
}

/** 교사 한 명의 칸마다 가르치는 과목. 같은 시간에 과목이 둘이면 둘 다 담는다. */
export function subjectsByCell(lessons: Lesson[]) {
  const map = new Map<string, string[]>();
  for (const { d, p, s } of lessons) {
    const k = cellKey(d, p), list = map.get(k) ?? [], name = s.trim();
    if (name && !list.includes(name)) map.set(k, [...list, name]);
  }
  return map;
}

// 그 교사가 담임인 학급
export function homeroomOf(tts: Partial<Record<CourseId, Timetable>>, name: string) {
  for (const { id } of COURSES) {
    const c = tts[id]?.classes.find((x) => x.homeroom === name);
    if (c) return { course: id, cls: c };
  }
  return null;
}

// 교과전담: 그 과정에 수업이 있으면서 그 과정 어느 반의 담임도 아닌 교사
export function specialists(tt: Timetable | undefined) {
  const homerooms = new Set((tt?.classes ?? []).map((c) => c.homeroom).filter(Boolean));
  const map = new Map<string, { cls: TtClass; d: number; p: number; s: string }[]>();
  for (const cls of tt?.classes ?? []) {
    for (const [k, cell] of Object.entries(cls.cells)) {
      const name = teacherOf(cls, cell);
      if (!name || homerooms.has(name)) continue;
      const [d, p] = k.split('-').map(Number);
      if (!map.has(name)) map.set(name, []);
      map.get(name)!.push({ cls, d, p, s: cell.s });
    }
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
}

// 담임 수업만(전담 교사가 들어가는 칸을 뺀 것). 3종 시트의 '담임' 시트용
export function homeroomCells(cls: TtClass) {
  return Object.fromEntries(Object.entries(cls.cells).filter(([, c]) => !c.t || c.t === cls.homeroom));
}
