import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { cutoffDate } from '../../server/cutoff';
import { carTail, hideMiddle, hideName, looksLikeName, privateIn, ROOM_ONLY } from './privacy';
import type { Checkin, Visitor, VisitSlot } from './types';

// 방문자 관리 (docs/VISITORS-PLAN.md)
export const PURPOSES = ['외부강사', '업무', '봉사', '기타'];
export const COURSES = ['초등', '중학', '고등', '전공과', '늘봄학교'];
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

// 학교 방문자 전체(최근 등록 순). 한 학교 규모라 한 번에 불러온다.
export function useVisitors(schoolId: string) {
  const [list, setList] = useState<Visitor[] | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/visitors`), orderBy('createdAt', 'desc')),
      (snap) => setList(snap.docs.map((d) => hideVisitor({ id: d.id, ...(d.data() as Omit<Visitor, 'id'>) }))),
      () => setList([]),
    );
  }, [schoolId]);
  return list;
}

// 업무분장 부서 이름 목록
export function useDeptNames(schoolId: string) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      doc(db, `schools/${schoolId}/config/departments`),
      (snap) => setNames((snap.data()?.names as string[] | undefined) ?? []),
      () => setNames([]),
    );
  }, [schoolId]);
  return names;
}

export type VisitorInput = Omit<Visitor, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;

// 화면 쪽 검사. 보안 규칙이 못 보는 요일 시간 형식도 여기서 본다. 문제가 없으면 빈 글자.
export function checkVisitor(v: VisitorInput): string {
  if (!v.name.trim()) return '방문자 이름을 적어 주세요.';
  if (!v.purpose.trim()) return '방문 목적을 골라 주세요.';
  if (!v.from) return v.kind === 'short' ? '방문일을 골라 주세요.' : '시작일을 골라 주세요.';
  if (v.kind === 'regular') {
    if (!v.to) return '종료일을 골라 주세요.';
    if (v.to < v.from) return '종료일이 시작일보다 앞섭니다.';
    if (v.slots.length === 0) return '오는 요일을 하나 이상 골라 주세요.';
    if (v.slots.some((s) => s.day < 1 || s.day > 5 || (s.time && !TIME_RE.test(s.time)))) return '요일별 시간을 확인해 주세요.';
  }
  if (v.time && !TIME_RE.test(v.time)) return '방문 시간을 확인해 주세요.';
  if (v.car?.trim() && !carTail(v.car)) return '차량번호는 뒤 4자리를 적어 주세요.';
  if (!v.author.trim()) return '등록하는 분의 교실명을 적어 주세요.';
  if (looksLikeName(v.author)) return ROOM_ONLY;
  return privateIn(v.name, v.org ?? '', v.purpose, v.dept ?? '', v.staff ?? '', v.spec ?? '', v.hours ?? '', v.note ?? '', v.author);
}

/** 이름 가운데와 담당자 끝 글자를 가리고, 차량번호는 뒤 4자리만 남긴다 */
export const hideVisitor = <T extends Partial<VisitorInput>>(v: T): T => ({
  ...v,
  ...(v.name && { name: hideMiddle(v.name) }),
  ...(v.staff && { staff: hideName(v.staff) }),
  ...(v.car && { car: carTail(v.car) }),
});

// 빈 칸은 저장하지 않는다(규칙의 글자 수 검사와 문서 크기를 줄인다).
function clean(v: VisitorInput) {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(hideVisitor(v))) {
    if (typeof val === 'string') {
      if (val.trim()) out[k] = val.trim();
    } else out[k] = val;
  }
  if (v.kind === 'short') {
    out.to = v.from;
    out.slots = [];
  } else {
    delete out.time;
  }
  return out;
}

export async function saveVisitor(schoolId: string, v: VisitorInput, existing?: Visitor) {
  const data = clean(v);
  if (existing) {
    await setDoc(doc(db, `schools/${schoolId}/visitors/${existing.id}`), {
      ...data,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(doc(collection(db, `schools/${schoolId}/visitors`)), {
      ...data,
      createdBy: auth.currentUser?.uid,
      createdAt: serverTimestamp(),
    });
  }
}

// 방문자와 그 입실 확인 기록을 한 묶음으로 지운다.
export async function deleteVisitor(schoolId: string, id: string) {
  const checkins = await getDocs(collection(db, `schools/${schoolId}/visitors/${id}/checkins`));
  const batch = writeBatch(db);
  checkins.forEach((c) => batch.delete(c.ref));
  batch.delete(doc(db, `schools/${schoolId}/visitors/${id}`));
  await batch.commit();
}

// 매일 지우는 작업이 없는 학교에서 관리자가 앱을 열 때 부른다. 끝난 지 1년이 지난 방문자를 지운다.
export async function deleteOldVisitors(schoolId: string) {
  const old = await getDocs(query(collection(db, `schools/${schoolId}/visitors`), where('to', '<', cutoffDate())));
  for (const v of old.docs) await deleteVisitor(schoolId, v.id);
}

export type VisitStatus = 'upcoming' | 'active' | 'ending' | 'ended';
export const STATUS_LABEL: Record<VisitStatus, string> = { upcoming: '예정', active: '진행 중', ending: '곧 끝남', ended: '끝남' };

// 오늘 기준 상태. 정기는 끝나기 30일 안이면 '곧 끝남'.
export function visitStatus(v: Pick<Visitor, 'kind' | 'from' | 'to'>, today: string): VisitStatus {
  if (v.to < today) return 'ended';
  if (v.from > today) return 'upcoming';
  if (v.kind === 'regular') {
    const days = (Date.parse(v.to) - Date.parse(today)) / 86400000;
    if (days <= 30) return 'ending';
  }
  return 'active';
}

// '월 09:00 · 수 10:00'
export function slotsLabel(slots: VisitSlot[]) {
  return [...slots]
    .sort((a, b) => a.day - b.day)
    .map((s) => `${WEEKDAYS[s.day]}${s.time ? ` ${s.time}` : ''}`)
    .join(' · ');
}

// '2026.3.2'
export function shortDate(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}.${m}.${d}`;
}

// 그날 오는지와 그날 시각. 단기는 방문일, 정기는 기간 안이고 그 요일이 있을 때.
export function visitOn(v: Visitor, date: string): { time: string } | null {
  if (v.kind === 'short') return v.from === date ? { time: v.time ?? '' } : null;
  if (date < v.from || date > v.to) return null;
  const [y, m, d] = date.split('-').map(Number);
  const slot = v.slots.find((s) => s.day === new Date(y, m - 1, d).getDay());
  return slot ? { time: slot.time } : null;
}

export type Visit = { v: Visitor; date: string; time: string };

// 여러 날의 방문을 날짜별로 펼친다. 시각이 빠른 순, 시각이 없으면 뒤로.
export function visitsByDate(list: Visitor[], dates: string[]) {
  return dates.map((date) => ({
    date,
    visits: list
      .flatMap((v) => {
        const hit = visitOn(v, date);
        return hit ? [{ v, date, time: hit.time }] : [];
      })
      .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.v.name.localeCompare(b.v.name)),
  }));
}

// 방문자들의 입실 확인. { 방문자 ID: { 날짜: 기록 } }
export function useCheckins(schoolId: string, visitorIds: string[]) {
  const key = [...visitorIds].sort().join(',');
  const [map, setMap] = useState<Record<string, Record<string, Checkin>>>({});
  useEffect(() => {
    if (!schoolId || !key) return;
    const offs = key.split(',').map((id) =>
      onSnapshot(
        collection(db, `schools/${schoolId}/visitors/${id}/checkins`),
        (snap) =>
          setMap((m) => ({ ...m, [id]: Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as Checkin])) })),
        () => undefined,
      ),
    );
    return () => offs.forEach((off) => off());
  }, [schoolId, key]);
  return map;
}

export function checkIn(schoolId: string, visitorId: string, date: string, by: string) {
  return setDoc(doc(db, `schools/${schoolId}/visitors/${visitorId}/checkins/${date}`), {
    at: serverTimestamp(),
    by: by.slice(0, 20),
    byUid: auth.currentUser?.uid,
  });
}

export function undoCheckIn(schoolId: string, visitorId: string, date: string) {
  return deleteDoc(doc(db, `schools/${schoolId}/visitors/${visitorId}/checkins/${date}`));
}

// 그 달의 모든 날짜 'YYYY-MM-DD'
export function monthDates(month: string) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export type Tally = [string, number][];
const tally = (keys: string[]): Tally =>
  Object.entries(keys.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);

// 한 달 통계. 정기 방문은 그 달에 실제로 오는 날마다 센다.
export function monthStats(list: Visitor[], month: string, today: string) {
  const visits = visitsByDate(list, monthDates(month)).flatMap((g) => g.visits);
  const people = new Map<string, { v: Visitor; count: number }>();
  for (const x of visits) people.set(x.v.id, { v: x.v, count: (people.get(x.v.id)?.count ?? 0) + 1 });
  const instructors = list
    .filter((v) => v.purpose === '외부강사' && (people.has(v.id) || (v.from <= `${month}-31` && v.to >= `${month}-01`)))
    .map((v) => ({ v, count: people.get(v.id)?.count ?? 0, status: visitStatus(v, today) }))
    .sort((a, b) => a.v.name.localeCompare(b.v.name));
  return {
    visits,
    people: people.size,
    todayCount: visitsByDate(list, [today])[0].visits.length,
    activeInstructors: list.filter((v) => v.purpose === '외부강사' && ['active', 'ending'].includes(visitStatus(v, today))).length,
    ending: list.filter((v) => visitStatus(v, today) === 'ending'),
    byPurpose: tally(visits.map((x) => x.v.purpose)),
    byDept: tally(visits.map((x) => x.v.dept || '부서 없음')),
    byCourse: tally(visits.map((x) => x.v.course || '과정 없음')),
    instructors,
  };
}
export type MonthStats = ReturnType<typeof monthStats>;

// 예전 시트에서 옮겨 온 방문자를 한꺼번에 저장한다(묶음마다 400건).
export async function importVisitors(schoolId: string, inputs: VisitorInput[]) {
  for (let i = 0; i < inputs.length; i += 400) {
    const batch = writeBatch(db);
    for (const v of inputs.slice(i, i + 400)) {
      batch.set(doc(collection(db, `schools/${schoolId}/visitors`)), {
        ...clean(v),
        createdBy: auth.currentUser?.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}
