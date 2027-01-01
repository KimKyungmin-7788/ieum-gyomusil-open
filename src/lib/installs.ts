// 학교 현황: 자기 서버에 설치한 다른 학교를 등록하고 상태를 확인한다. 이 프로그램을 나눠 주는 우리 사이트에서만 쓴다.
// 등록한 학교만 내교실 교육과정 자료를 받는다(plan-site/functions/api/subject.ts).
import { collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ymd } from './rooms';

export type Install = {
  host: string;
  name: string;
  apiKey: string;
  projectId: string;
  version: string;
  /** 학교를 개설했는지. 설치만 하고 개설하지 않았으면 false */
  opened: boolean;
  /** 교직원이 마지막으로 쓴 날짜. 1.2.0까지는 남기지 않아 비어 있다 */
  usedOn: string;
  /** 마지막으로 응답을 받은 날짜 */
  checkedOn: string;
  registeredOn: string;
};
type Answer = { ok: false } | { ok: true; version: string; apiKey: string; projectId: string; manager: string; name: string; usedOn: string };
export type State = 'active' | 'opened' | 'installed' | 'down';

/** 이 날수 안에 쓴 학교를 운영 중으로 본다 */
export const ACTIVE_DAYS = 30;
export const isActive = (usedOn: string | undefined, now = new Date()) => !!usedOn && usedOn >= ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ACTIVE_DAYS));
export const stateOf = (x: Pick<Install, 'opened' | 'usedOn'>, down: boolean, now = new Date()): State =>
  down ? 'down' : !x.opened ? 'installed' : isActive(x.usedOn, now) ? 'active' : 'opened';

/** 붙여 넣은 주소에서 사이트 이름만 남긴다: https://haneul.pages.dev/enter → haneul.pages.dev. 주소가 아니면 '' */
export function hostOf(text: string): string {
  const t = text.trim().toLowerCase();
  try {
    const { hostname } = new URL(/^https?:\/\//.test(t) ? t : `https://${t}`);
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(hostname) ? hostname : '';
  } catch {
    return '';
  }
}

/** 버전 숫자 비교: a가 b보다 낮으면 true */
export function isOlder(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = [0, 1, 2].find((n) => x[n] !== y[n]);
  return i !== undefined && x[i] < y[i];
}

export async function listInstalls(): Promise<Install[]> {
  const snap = await getDocs(collection(db, 'installs'));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Install, 'host'>), host: d.id })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/** 학교 사이트에 물어보고, 응답이 있으면 등록 정보에 적는다. 응답이 없으면 전에 적은 것을 그대로 둔다. */
export async function checkInstall(host: string, before?: Install): Promise<{ install: Install; manager: string } | null> {
  const r = await fetch(`/api/school-status?host=${encodeURIComponent(host)}`, { headers: { authorization: `Bearer ${await auth.currentUser!.getIdToken()}` } });
  if (!r.ok) throw new Error(`학교 현황 확인 실패 ${r.status}`);
  const a = (await r.json()) as Answer;
  if (!a.ok) return null;
  const today = ymd(new Date());
  const next = { name: (a.name || before?.name || host).slice(0, 80), apiKey: a.apiKey, projectId: a.projectId, version: a.version, opened: !!a.name, usedOn: a.usedOn, checkedOn: today, registeredOn: before?.registeredOn ?? today };
  const at = doc(db, `installs/${host}`);
  // 확인하는 사이에 등록을 지웠으면 updateDoc이 실패해 되살아나지 않는다
  if (!before) await setDoc(at, next);
  else if ((Object.keys(next) as (keyof typeof next)[]).some((k) => next[k] !== before[k])) await updateDoc(at, next);
  return { install: { ...next, host }, manager: a.manager };
}

export const removeInstall = (host: string) => deleteDoc(doc(db, `installs/${host}`));
