// 학사일정 자료. 학년도마다 문서 하나(schools/{학교}/schedules/{학년도})에 일정을 모두 담는다. 고친 사람은 저장하지 않는다.
import { useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { addDays, holidaysOf } from '../myclass/setup';
import { COURSES, type CourseId } from './timetable';

/** c가 비어 있으면 모든 과정, h는 공휴일 */
export type ScheduleItem = { id: string; name: string; from: string; to: string; c: CourseId[]; h: boolean };
export type Draft = Omit<ScheduleItem, 'id'>;
/** kept: 나이스와 달라도 '그대로 두기'로 고른 것. 다음 비교 때 같은 답을 미리 골라 둔다. */
export type Schedule = { items: ScheduleItem[]; kept: string[] };
export type NeisDay = { date: string; name: string; kind: string };

const EMPTY: Schedule = { items: [], kept: [] };
const WD = '일월화수목금토';

export const yearOf = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 3 ? 1 : 0);
export const yearStart = (year: number) => `${year}-03-01`;
export const yearEnd = (year: number) => addDays(`${year + 1}-03-01`, -1);
export const weekdayOf = (date: string) => WD[new Date(`${date}T00:00`).getDay()];
/** 모든 과정을 고른 것은 빈 목록으로 적는다 */
export const courseList = (c: CourseId[], all: CourseId[] = COURSES.map((x) => x.id)) =>
  all.every((x) => c.includes(x)) ? [] : COURSES.map((x) => x.id).filter((x) => c.includes(x));
export const byDate = (a: Draft, b: Draft) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.name.localeCompare(b.name);

/** 기간의 모든 날이 공휴일인지. 직접 넣거나 엑셀로 올린 일정에 쓴다. */
export function isHoliday(from: string, to: string) {
  for (let d = from; d <= to; d = addDays(d, 1)) if (!holidaysOf(Number(d.slice(0, 4))).has(d)) return false;
  return true;
}

/** 나이스가 과정마다 하루씩 주는 일정을 기간 한 줄로 묶는다 */
export function groupNeis(byCourse: Partial<Record<CourseId, NeisDay[]>>): Draft[] {
  const all = COURSES.map((x) => x.id).filter((id) => byCourse[id]?.length);
  const days = new Map<string, { date: string; name: string; h: boolean; c: CourseId[] }>();
  for (const id of all)
    for (const d of byCourse[id]!) {
      const key = `${d.date} ${d.name}`;
      const x = days.get(key) ?? { date: d.date, name: d.name.slice(0, 60), h: d.kind === '공휴일', c: [] };
      if (!x.c.includes(id)) x.c.push(id);
      days.set(key, x);
    }
  const out: Draft[] = [];
  const last = new Map<string, Draft>();
  // 방학은 주말과 공휴일을 빼고 넣는 학교도 있어, 그 사이는 이어진 것으로 본다
  const closed = (date: string) => '일토'.includes(weekdayOf(date)) || isHoliday(date, date);
  for (const d of [...days.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const c = courseList(d.c, all);
    const key = `${d.name}|${c}|${d.h}`;
    const run = last.get(key);
    let next = run ? addDays(run.to, 1) : '';
    if (run && /방학$/.test(d.name)) while (next < d.date && closed(next)) next = addDays(next, 1);
    if (run && next === d.date) run.to = d.date;
    else {
      const item = { name: d.name, from: d.date, to: d.date, c, h: d.h };
      out.push(item);
      last.set(key, item);
    }
  }
  return out.sort(byDate);
}

export type Diff = { key: string; kind: 'changed' | 'added' | 'missing'; mine?: ScheduleItem; theirs?: Draft };

const plain = (s: string) => s.replace(/\s/g, '');
const same = (a: Draft, b: Draft) => plain(a.name) === plain(b.name) && a.from === b.from && a.to === b.to && String(a.c) === String(b.c);
const sig = (x?: Draft) => (x ? `${plain(x.name)}|${x.from}|${x.to}|${x.c}` : '');
const gap = (a: Draft, b: Draft) => Math.abs(Date.parse(a.from) - Date.parse(b.from)) / 86400000;
const alike = (a: Draft, b: Draft) => {
  const x = plain(a.name), y = plain(b.name);
  return a.from <= b.to && b.from <= a.to && ((a.h && b.h) || x.includes(y) || y.includes(x));
};

/** 지금 일정과 새 자료를 견줘 다른 것만 돌려준다. 이름이 같고 한 달 안이거나, 날이 겹치고 이름이 닮았으면 같은 일정이 바뀐 것으로 본다. */
export function compareSchedule(mine: ScheduleItem[], theirs: Draft[]): Diff[] {
  const rest = [...theirs];
  const left = mine.filter((m) => {
    const i = rest.findIndex((t) => same(m, t));
    if (i >= 0) rest.splice(i, 1);
    return i < 0;
  });
  const pairs: { m: ScheduleItem; t: Draft; d: number }[] = [];
  for (const m of left)
    for (const t of rest) {
      const d = gap(m, t);
      if (plain(m.name) === plain(t.name) && d <= 31) pairs.push({ m, t, d });
      else if (alike(m, t)) pairs.push({ m, t, d: 100 + d });
    }
  pairs.sort((a, b) => a.d - b.d);
  const out: Diff[] = [];
  const used = new Set<Draft>();
  for (const { m, t } of pairs) {
    if (used.has(m) || used.has(t)) continue;
    used.add(m).add(t);
    out.push({ key: '', kind: 'changed', mine: m, theirs: t });
  }
  for (const t of rest) if (!used.has(t)) out.push({ key: '', kind: 'added', theirs: t });
  for (const m of left) if (!used.has(m)) out.push({ key: '', kind: 'missing', mine: m });
  return out
    .map((d) => ({ ...d, key: `${sig(d.mine)}>${sig(d.theirs)}` }))
    // 반영할 것을 먼저, 새 자료에 없는 것은 뒤에
    .sort((a, b) => Number(a.kind === 'missing') - Number(b.kind === 'missing') || byDate((a.mine ?? a.theirs)!, (b.mine ?? b.theirs)!));
}

export const newItem = (d: Draft): ScheduleItem => ({ id: crypto.randomUUID().slice(0, 8), ...d });

/** 고른 것만 지금 일정에 넣는다 */
export function applyDiffs(items: ScheduleItem[], picked: Diff[]): ScheduleItem[] {
  let out = [...items];
  for (const { mine, theirs } of picked) {
    if (!mine) out.push(newItem(theirs!));
    else if (!theirs) out = out.filter((x) => x.id !== mine.id);
    else out = out.map((x) => (x.id === mine.id ? { id: x.id, ...theirs } : x));
  }
  return out;
}

/** 한 주(일~토)에 걸친 일정을 줄 맞춰 놓는다. 여러 날 이어지는 띠가 칸마다 같은 높이에 오게 한다. */
export function weekLanes(items: ScheduleItem[], week: string[]): (ScheduleItem | null)[][] {
  const lanes: ScheduleItem[][] = [];
  const inWeek = items.filter((x) => x.from <= week[6] && x.to >= week[0]).sort((a, b) => a.from.localeCompare(b.from) || b.to.localeCompare(a.to));
  for (const x of inWeek) {
    const lane = lanes.find((l) => l[l.length - 1].to < x.from);
    if (lane) lane.push(x);
    else lanes.push([x]);
  }
  return week.map((d) => {
    const cells = lanes.map((l) => l.find((x) => x.from <= d && d <= x.to) ?? null);
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells;
  });
}

const path = (schoolId: string, year: number) => doc(db, `schools/${schoolId}/schedules/${year}`);
const read = (v?: { items?: ScheduleItem[]; kept?: string[] }): Schedule => ({ items: v?.items ?? [], kept: v?.kept ?? [] });

/** 불러오는 중이면 null, 읽지 못했으면 'fail' */
export function useSchedule(schoolId: string, year: number) {
  const [state, setState] = useState<{ year: number; value: Schedule | 'fail' } | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      path(schoolId, year),
      (s) => setState({ year, value: s.exists() ? read(s.data()) : EMPTY }),
      () => setState({ year, value: 'fail' }),
    );
  }, [schoolId, year]);
  return state?.year === year ? state.value : null;
}

/** 서버의 최신 자료를 읽어 고친다. 두 사람이 함께 고쳐도 서로의 일정이 지워지지 않는다. */
export const updateSchedule = (schoolId: string, year: number, change: (now: Schedule) => Schedule) =>
  runTransaction(db, async (tx) => {
    const next = change(read((await tx.get(path(schoolId, year))).data()));
    tx.set(path(schoolId, year), { items: next.items.sort(byDate), kept: next.kept, updatedAt: serverTimestamp() });
  });

/** 나이스에서 한 학년도를 과정마다 불러온다 */
export async function fetchNeis(office: string, school: string, year: number): Promise<Draft[]> {
  const NAMES: Record<CourseId, string> = { elem: '초등학교', middle: '중학교', high: '고등학교', major: '전공과' };
  const got = await Promise.all(
    COURSES.map(async ({ id }) => {
      const r = await fetch(`/api/school-year?${new URLSearchParams({ office, school, year: String(year), course: NAMES[id] })}`);
      if (!r.ok) throw new Error(String(r.status));
      return [id, ((await r.json()) as { days: NeisDay[] }).days] as const;
    }),
  );
  return groupNeis(Object.fromEntries(got));
}
