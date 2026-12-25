import type { Timestamp } from 'firebase/firestore';

export type SchoolStatus = 'pending' | 'approved' | 'rejected';

export type School = {
  neisOfficeCode: string;
  neisSchoolCode: string;
  name: string;
  officeName: string;
  kind: string;
  address: string;
  status: SchoolStatus;
  academicYear: number;
  createdAt?: Timestamp;
};

export type Roles = {
  ownerEmail: string;
  ownerName: string;
  subAdmins: { email: string; name: string }[];
  subAdminEmails: string[];
};

export type DirectoryEntry = { id: string; name: string; officeName: string };

export type Device = { id: string; code: string; deviceName: string; realName?: string; enteredAt?: Timestamp };

export type CodeRequest = {
  id: string;
  name: string;
  dept: string;
  intro: string;
  status: 'new' | 'done';
  createdAt?: Timestamp;
};

export type NeisSchool = {
  officeCode: string;
  officeName: string;
  schoolCode: string;
  name: string;
  kind: string;
  address: string;
};

export type SchoolEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  content: string;
  dept: string;
  author: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

// 주간업무: 월중행사와 같은 모양에 비고가 더 있다. 월중행사 달력에는 나오지 않는다.
export type WeeklyItem = SchoolEvent & { note?: string };

// 특별실 예약 (docs/ROOMS-PLAN.md)
export type Period = { label: string; start: string; end: string };
export type Room = { id: string; name: string; managerName: string; order: number };
/** cells: '요일-교시'(월=1 … 금=5, 교시는 0부터) → 내용, off: 날짜 → 그날 비운 교시들 */
export type FixedSchedule = { from: string; to: string; cells: Record<string, string>; off: Record<string, number[]>; updatedBy: string };
export type Booking = { id: string; roomId: string; date: string; period: number; text: string; author: string; createdBy: string; createdAt?: Timestamp };

// 방문자 (docs/VISITORS-PLAN.md). 요일은 월=1 … 금=5, 시각은 'HH:MM'.
export type VisitSlot = { day: number; time: string };
export type Visitor = {
  id: string;
  kind: 'short' | 'regular';
  name: string;
  car?: string;
  org?: string;
  purpose: string;
  course?: string;
  dept?: string;
  staff?: string;
  from: string;
  to: string;
  time?: string;
  slots: VisitSlot[];
  spec?: string;
  hours?: string;
  note?: string;
  author: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};
export type Checkin = { at?: Timestamp; by: string; byUid: string };

// 교실 위치: 층마다 평면도 그림 한 장. image는 data URL(앱이 줄여서 1MB 안쪽으로 저장)
export type FloorPlan = { id: string; name: string; order: number; image: string; updatedBy?: string; updatedAt?: Timestamp };
