import { useEffect, useState } from 'react';
import { collection, deleteDoc, deleteField, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { cutoffDate } from '../../server/cutoff';
import { generateCode } from './code';
import { ymd } from './rooms';

// 고장신고. 신고는 교직원 누구나, 상태와 처리 결과는 외부업체 담당자와 관리자가 적는다.
export const REPAIR_KINDS = ['컴퓨터', '프린터', '전자칠판', '기타'];
export const REPAIR_STATUS = { new: '접수', doing: '처리 중', done: '완료' } as const;
export type RepairStatus = keyof typeof REPAIR_STATUS;
export type RepairDraft = { place: string; kind: string; symptom: string };
export type Repair = RepairDraft & {
  id: string;
  status: RepairStatus;
  result?: string;
  /** 완료한 날(YYYY-MM-DD). 1년 뒤 지울 때 쓴다. */
  doneOn?: string;
  author: string;
  createdBy: string;
  createdAt?: Timestamp;
};

const path = (schoolId: string) => `schools/${schoolId}/repairs`;

/** 최근 신고 순. 읽지 못하면 'error'. */
export function useRepairs(schoolId: string) {
  const [list, setList] = useState<Repair[] | 'error' | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      query(collection(db, path(schoolId)), orderBy('createdAt', 'desc')),
      (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Repair, 'id'>) }))),
      () => setList('error'),
    );
  }, [schoolId]);
  return list;
}

/** 처리할 것은 접수가 먼저, 완료는 최근에 끝낸 것이 먼저 */
export function splitRepairs(list: Repair[]) {
  return {
    open: [...list.filter((r) => r.status === 'new'), ...list.filter((r) => r.status === 'doing')],
    done: list.filter((r) => r.status === 'done').sort((a, b) => (b.doneOn ?? '').localeCompare(a.doneOn ?? '')),
  };
}

/** '오늘 09:12', '어제 15:20', '3월 8일', 다른 해면 '2025년 3월 8일' */
export function reportedAt(at: Date, now = new Date()) {
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (ymd(at) === ymd(now)) return `오늘 ${time}`;
  if (ymd(at) === ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return `어제 ${time}`;
  return `${at.getFullYear() === now.getFullYear() ? '' : `${at.getFullYear()}년 `}${at.getMonth() + 1}월 ${at.getDate()}일`;
}

export function addRepair(schoolId: string, draft: RepairDraft, author: string) {
  return setDoc(doc(collection(db, path(schoolId))), {
    ...draft,
    status: 'new',
    author: author.slice(0, 20),
    createdBy: auth.currentUser?.uid,
    createdAt: serverTimestamp(),
  });
}

export function editRepair(schoolId: string, id: string, draft: RepairDraft) {
  return updateDoc(doc(db, `${path(schoolId)}/${id}`), { ...draft, updatedAt: serverTimestamp() });
}

export function handleRepair(schoolId: string, repair: Repair, status: RepairStatus, result: string) {
  return updateDoc(doc(db, `${path(schoolId)}/${repair.id}`), {
    status,
    result: result || deleteField(),
    doneOn: status === 'done' ? (repair.doneOn ?? ymd(new Date())) : deleteField(),
    updatedAt: serverTimestamp(),
  });
}

export function deleteRepair(schoolId: string, id: string) {
  return deleteDoc(doc(db, `${path(schoolId)}/${id}`));
}

// 매일 지우는 작업이 없는 학교에서 관리자가 앱을 열 때 부른다. 완료한 지 1년이 지난 신고를 지운다.
export async function deleteOldRepairs(schoolId: string) {
  const old = await getDocs(query(collection(db, path(schoolId)), where('doneOn', '<', cutoffDate())));
  await Promise.all(old.docs.map((d) => deleteDoc(d.ref)));
}

/** 새 업체 코드를 만든다. 이미 승인한 담당자는 그대로 들어온다. */
export const issueRepairCode = (schoolId: string) =>
  setDoc(doc(db, `schools/${schoolId}/private/repairCode`), { code: generateCode(), issuedAt: serverTimestamp() });
