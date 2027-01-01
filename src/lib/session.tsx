// 지금 이 기기가 누구로, 어느 학교에 들어와 있는지 정리한다.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, myClassAuth } from '../firebase';
import { isPermissionDenied } from './format';
import { forgetSent } from './collects';
import { accountRef } from './members';
import { school as config } from './school';
import type { Roles, School } from './types';
import { forgetDeviceAuthor, saveAuthor, savedAuthor, savedRoom, saveRoom, setAuthorAccount } from './author';
import { looksLikeName } from './privacy';

const SCHOOL_KEY = 'ieum.schoolId';
const SCHOOL_NAME_KEY = 'ieum.schoolName';

export type Access =
  | { kind: 'loading' }
  | { kind: 'none'; user: User | null; isOperator: boolean; expired?: boolean }
  | { kind: 'applicant'; user: User; isOperator: boolean; schoolId: string; school: School }
  | { kind: 'admin'; user: User; isOperator: boolean; schoolId: string; school: School; role: 'owner' | 'sub' }
  /** 2차 인증을 켠 학교인데 아직 마치지 않은 구글 계정 */
  | { kind: 'factor'; user: User }
  /** 입장을 신청하고 승인을 기다리는 교직원 */
  | { kind: 'waiting'; user: User; schoolId: string }
  /** 입장한 교직원. 승인받은 구글 계정이거나, 예전에 코드만으로 들어온 익명 기기 */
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
      const deviceName = String(device.data().deviceName ?? '');
      if (!savedRoom() && !looksLikeName(deviceName)) saveRoom(deviceName);
      return {
        kind: 'device',
        user,
        schoolId: remembered.id,
        school: school.data() as School,
        deviceName,
      };
    } catch (e) {
      // 코드가 재발급되면 학교 정보를 읽을 수 없게 된다.
      if (isPermissionDenied(e)) return { kind: 'none', user, isOperator: false, expired: true };
      throw e;
    }
  }

  if (config.secondFactor && !(await user.getIdTokenResult()).signInSecondFactor) return { kind: 'factor', user };

  const email = user.email ?? '';
  const isOperator = email.toLowerCase() === config.operatorEmail;
  const indexSnap = await getDoc(doc(db, `adminIndex/${email}`));
  if (!indexSnap.exists()) {
    const remembered = rememberedSchool();
    const mine = remembered && !isOperator ? (await getDoc(accountRef(remembered.id, 'members', user.uid))).data() : undefined;
    if (!remembered || !mine) return { kind: 'none', user, isOperator };
    if (mine.status !== 'approved') return { kind: 'waiting', user, schoolId: remembered.id };
    if (!savedRoom()) saveRoom(String(mine.room));
    const school = (await getDoc(doc(db, `schools/${remembered.id}`))).data() as School;
    return { kind: 'device', user, schoolId: remembered.id, school, deviceName: String(mine.room) };
  }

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

  // 승인되면 기다리던 화면이 바로 열리고, 내보내면 열려 있던 화면이 바로 닫힌다.
  const watched = (access.kind === 'waiting' || access.kind === 'device') && !access.user.isAnonymous ? access : null;
  const [watchUid, watchSchool, watchKind] = [watched?.user.uid, watched?.schoolId, watched?.kind];
  useEffect(() => {
    if (!watchUid || !watchSchool) return;
    return onSnapshot(accountRef(watchSchool, 'members', watchUid), (s) => {
      if ((s.data()?.status === 'approved' ? 'device' : s.exists() ? 'waiting' : 'none') !== watchKind) void refresh();
    }, () => undefined);
  }, [watchUid, watchSchool, watchKind, refresh]);

  const leave = useCallback(async () => {
    const user = auth.currentUser;
    const remembered = rememberedSchool();
    if (user?.isAnonymous && remembered) {
      await deleteDoc(doc(db, `schools/${remembered.id}/devices/${user.uid}`)).catch(() => undefined);
    }
    forgetSent(user && !user.isAnonymous ? user.uid : '');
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
