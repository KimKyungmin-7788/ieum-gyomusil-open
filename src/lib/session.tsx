// 지금 이 기기가 누구로, 어느 학교에 들어와 있는지 정리한다.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { deleteDoc, doc, getDoc } from 'firebase/firestore';
import { auth, db, myClassAuth } from '../firebase';
import { isPermissionDenied } from './format';
import { school as config } from './school';
import type { Roles, School } from './types';
import { forgetDeviceAuthor, saveAuthor, savedAuthor, setAuthorAccount } from './author';

const SCHOOL_KEY = 'ieum.schoolId';
const SCHOOL_NAME_KEY = 'ieum.schoolName';

export type Access =
  | { kind: 'loading' }
  | { kind: 'none'; user: User | null; isOperator: boolean; expired?: boolean }
  | { kind: 'applicant'; user: User; isOperator: boolean; schoolId: string; school: School }
  | { kind: 'admin'; user: User; isOperator: boolean; schoolId: string; school: School; role: 'owner' | 'sub' }
  | { kind: 'device'; user: User; schoolId: string; school: School; deviceName: string };

type SessionValue = { access: Access; refresh: () => Promise<void>; leave: () => Promise<void> };

const SessionContext = createContext<SessionValue | null>(null);

export function rememberSchool(id: string, name: string) {
  localStorage.setItem(SCHOOL_KEY, id);
  localStorage.setItem(SCHOOL_NAME_KEY, name);
}

export function rememberedSchool(): { id: string; name: string } | null {
  const id = localStorage.getItem(SCHOOL_KEY);
  const name = localStorage.getItem(SCHOOL_NAME_KEY);
  return id && name ? { id, name } : null;
}

async function resolve(user: User | null): Promise<Access> {
  setAuthorAccount(user && !user.isAnonymous ? user.uid : null);
  if (!user) return { kind: 'none', user: null, isOperator: false };

  if (user.isAnonymous) {
    const remembered = rememberedSchool();
    if (!remembered) return { kind: 'none', user, isOperator: false };
    try {
      const device = await getDoc(doc(db, `schools/${remembered.id}/devices/${user.uid}`));
      if (!device.exists()) return { kind: 'none', user, isOperator: false, expired: true };
      const school = await getDoc(doc(db, `schools/${remembered.id}`));
      return {
        kind: 'device',
        user,
        schoolId: remembered.id,
        school: school.data() as School,
        deviceName: String(device.data().deviceName ?? ''),
      };
    } catch (e) {
      // 코드가 재발급되면 학교 정보를 읽을 수 없게 된다.
      if (isPermissionDenied(e)) return { kind: 'none', user, isOperator: false, expired: true };
      throw e;
    }
  }

  const email = user.email ?? '';
  const isOperator = email.toLowerCase() === config.operatorEmail;
  const indexSnap = await getDoc(doc(db, `adminIndex/${email}`));
  if (!indexSnap.exists()) return { kind: 'none', user, isOperator };

  const schoolId = String(indexSnap.data().schoolId);
  const school = (await getDoc(doc(db, `schools/${schoolId}`))).data() as School;
  if (school.status !== 'approved') return { kind: 'applicant', user, isOperator, schoolId, school };

  const roles = (await getDoc(doc(db, `schools/${schoolId}/admin/roles`))).data() as Roles;
  // 개설하거나 부관리자로 등록할 때 적은 이름이 있으면 새 기기에서도 실명을 묻지 않는다.
  const known = roles.ownerEmail === email ? roles.ownerName : roles.subAdmins.find((s) => s.email === email)?.name;
  if (known && !savedAuthor()) saveAuthor(known.trim().slice(0, 20));
  if (roles.ownerEmail === email) return { kind: 'admin', user, isOperator, schoolId, school, role: 'owner' };
  if (roles.subAdminEmails.includes(email)) return { kind: 'admin', user, isOperator, schoolId, school, role: 'sub' };
  return { kind: 'none', user, isOperator };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<Access>({ kind: 'loading' });

  const refresh = useCallback(async () => {
    setAccess(await resolve(auth.currentUser));
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        // 온라인교무실에서 나가면 다음 사람에게 내교실이 열려 있지 않게 모든 탭에서 함께 닫는다.
        if (!user) signOut(myClassAuth);
        setAccess(await resolve(user));
      }),
    [],
  );

  const leave = useCallback(async () => {
    const user = auth.currentUser;
    const remembered = rememberedSchool();
    if (user?.isAnonymous && remembered) {
      await deleteDoc(doc(db, `schools/${remembered.id}/devices/${user.uid}`)).catch(() => undefined);
    }
    forgetDeviceAuthor(); // 코드로 다음에 들어오는 사람에게 실명을 다시 묻는다
    await signOut(auth);
  }, []);

  return <SessionContext.Provider value={{ access, refresh, leave }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('SessionProvider 밖에서 쓸 수 없습니다.');
  return v;
}
