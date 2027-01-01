// 교직원 계정과 외부업체 계정: 구글 계정으로 신청하고, 대표교사나 부관리자가 승인한다.
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from '../firebase';
import { hideName } from './privacy';

/** members는 교직원, repairers는 고장신고 외부업체 담당자 */
export type AccountKind = 'members' | 'repairers';
export type Account = { id: string; email: string; name: string; room?: string; status: 'waiting' | 'approved'; appliedAt?: Timestamp; approvedAt?: Timestamp };

export const accountRef = (schoolId: string, kind: AccountKind, uid: string) => doc(db, `schools/${schoolId}/${kind}/${uid}`);

/** 신청. 이름은 끝 글자를 가려 저장한다. 코드가 틀리면 보안 규칙이 막는다. */
export function apply(schoolId: string, kind: AccountKind, user: User, draft: { code: string; name: string; room?: string }) {
  return setDoc(accountRef(schoolId, kind, user.uid), { ...draft, name: hideName(draft.name), email: user.email, status: 'waiting', appliedAt: serverTimestamp() });
}
export const approve = (schoolId: string, kind: AccountKind, uid: string) =>
  updateDoc(accountRef(schoolId, kind, uid), { status: 'approved', approvedAt: serverTimestamp() });
/** 신청 취소, 거절, 내보내기 */
export const removeAccount = (schoolId: string, kind: AccountKind, uid: string) => deleteDoc(accountRef(schoolId, kind, uid));

/** 신청한 지 오래된 순. 대표교사와 부관리자만 읽는다. */
export function useAccounts(schoolId: string, kind: AccountKind) {
  const [list, setList] = useState<Account[] | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      collection(db, `schools/${schoolId}/${kind}`),
      (s) =>
        setList(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Account, 'id'>) }))
            .sort((a, b) => (a.appliedAt?.toMillis() ?? Infinity) - (b.appliedAt?.toMillis() ?? Infinity)),
        ),
      () => undefined,
    );
  }, [schoolId, kind]);
  return list;
}

/** 휴대전화를 잃어버린 사람의 2차 인증 등록을 서버에서 지운다 */
export const resetSecondFactor = (schoolId: string, kind: AccountKind, uid: string) => postReset('/api/reset-second-factor', { schoolId, kind, uid });
/** 대표교사나 부관리자의 등록을 지운다. 운영자만 쓴다. */
export const resetAdminFactor = (schoolId: string, email: string) => postReset('/api/reset-admin-factor', { schoolId, email });

async function postReset(path: string, body: object) {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await auth.currentUser!.getIdToken()}` },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(String(r.status));
}
