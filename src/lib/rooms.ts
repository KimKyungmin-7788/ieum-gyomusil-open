import { hideAuthor, hideName } from './privacy';
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { Booking, FixedSchedule, Period, Room } from './types';

// 교시를 아직 정하지 않은 학교의 기본 교시
export const DEFAULT_PERIODS: Period[] = [
  { label: '1교시', start: '09:00', end: '09:40' },
  { label: '2교시', start: '09:50', end: '10:30' },
  { label: '3교시', start: '10:40', end: '11:20' },
  { label: '4교시', start: '11:30', end: '12:10' },
  { label: '5교시', start: '13:00', end: '13:40' },
  { label: '6교시', start: '13:50', end: '14:30' },
  { label: '7교시', start: '14:40', end: '15:20' },
  { label: '방과후', start: '15:30', end: '16:30' },
];

// ── 특별실 자료 불러오기 ──

export function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseYmd(s: string) {
  return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
}

/** 이번 주 월~금 날짜. 토·일이면 다음 주 */
export function schoolWeek(base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const dow = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() + (dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow));
  return Array.from({ length: 5 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

export function useRooms(schoolId: string) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/rooms`), orderBy('order')),
      (s) => setRooms(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Room, 'id'>), managerName: hideName(d.data().managerName ?? '') }))),
      () => setRooms([]),
    );
  }, [schoolId]);
  return rooms;
}

export function usePeriods(schoolId: string) {
  const [periods, setPeriods] = useState<Period[]>(DEFAULT_PERIODS);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      doc(db, `schools/${schoolId}/config/periods`),
      (s) => setPeriods((s.data()?.periods as Period[] | undefined) ?? DEFAULT_PERIODS),
      () => setPeriods(DEFAULT_PERIODS),
    );
  }, [schoolId]);
  return periods;
}

/** 실마다 고정 시간표 */
export function useFixed(schoolId: string, roomIds: string[]) {
  const [fixed, setFixed] = useState<Record<string, FixedSchedule>>({});
  const key = roomIds.join(',');
  useEffect(() => {
    if (!schoolId || !key) return;
    const offs = key.split(',').map((id) =>
      onSnapshot(
        doc(db, `schools/${schoolId}/rooms/${id}/fixed/current`),
        (s) =>
          setFixed((f) => {
            const next = { ...f };
            if (s.exists()) next[id] = s.data() as FixedSchedule;
            else delete next[id];
            return next;
          }),
        () => undefined,
      ),
    );
    return () => offs.forEach((off) => off());
  }, [schoolId, key]);
  return fixed;
}

/** from~to 날짜의 모든 예약 */
export function useBookings(schoolId: string, from: string, to: string) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/bookings`), where('date', '>=', from), where('date', '<=', to), orderBy('date')),
      (s) => setBookings(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Booking, 'id'>), author: hideAuthor(d.data().author) }))),
      () => setBookings([]),
    );
  }, [schoolId, from, to]);
  return bookings;
}

export type CellState = { kind: 'free' } | { kind: 'fixed'; text: string } | { kind: 'booked'; booking: Booking };

/** 한 칸의 상태: 예약 > 고정(그날 비우지 않았으면) > 빈칸 */
export function cellState(roomId: string, date: string, period: number, fixed: FixedSchedule | undefined, bookings: Booking[]): CellState {
  const b = bookings.find((x) => x.roomId === roomId && x.date === date && x.period === period);
  if (b) return { kind: 'booked', booking: b };
  if (fixed && date >= fixed.from && date <= fixed.to) {
    const text = fixed.cells[`${parseYmd(date).getDay()}-${period}`];
    if (text && !(fixed.off[date] ?? []).includes(period)) return { kind: 'fixed', text };
  }
  return { kind: 'free' };
}

// ── 특별실 만들기·고치기·지우기와 담당자 ──

const myUid = () => auth.currentUser?.uid ?? '';

/** 특별실을 만들고, 만든 기기를 그 PIN의 담당자로 기록한다. */
export async function createRoom(schoolId: string, name: string, managerName: string, pin: string, order: number) {
  const id = doc(collection(db, `schools/${schoolId}/rooms`)).id;
  const b = writeBatch(db);
  b.set(doc(db, `schools/${schoolId}/rooms/${id}`), { name, managerName: hideName(managerName), order });
  b.set(doc(db, `schools/${schoolId}/roomPins/${id}`), { pin });
  b.set(doc(db, `schools/${schoolId}/rooms/${id}/managers/${myUid()}`), { pin });
  await b.commit();
}

/** 이름·담당자를 고치고, PIN을 새로 적었으면 바꾼다(이 기기도 새 PIN의 담당자로). */
export async function updateRoom(schoolId: string, room: Room, name: string, managerName: string, pin: string) {
  const b = writeBatch(db);
  b.set(doc(db, `schools/${schoolId}/rooms/${room.id}`), { name, managerName: hideName(managerName), order: room.order });
  if (pin) {
    b.set(doc(db, `schools/${schoolId}/roomPins/${room.id}`), { pin });
    b.set(doc(db, `schools/${schoolId}/rooms/${room.id}/managers/${myUid()}`), { pin });
  }
  await b.commit();
}

/** 실, 고정 시간표, PIN을 지운다. 예약 기록은 남지만 화면에는 보이지 않는다. */
export async function deleteRoom(schoolId: string, roomId: string) {
  const b = writeBatch(db);
  b.delete(doc(db, `schools/${schoolId}/rooms/${roomId}/fixed/current`));
  b.delete(doc(db, `schools/${schoolId}/rooms/${roomId}`));
  b.delete(doc(db, `schools/${schoolId}/roomPins/${roomId}`));
  await b.commit();
}

/** 이 기기가 그 실 PIN을 넣었는지. PIN이 바뀌었으면 실제 쓰기에서 막힌다. */
export function useIsManager(schoolId: string, roomId: string) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const uid = myUid();
    if (!uid) return;
    return onSnapshot(
      doc(db, `schools/${schoolId}/rooms/${roomId}/managers/${uid}`),
      (s) => setOk(s.exists()),
      () => setOk(false),
    );
  }, [schoolId, roomId]);
  return ok;
}

/** 담당자 PIN 넣기. 틀리면 보안 규칙에서 막혀 예외가 난다. */
export function enterManagerPin(schoolId: string, roomId: string, pin: string) {
  return setDoc(doc(db, `schools/${schoolId}/rooms/${roomId}/managers/${myUid()}`), { pin });
}
