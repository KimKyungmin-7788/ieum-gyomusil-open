// 개설 코드: 도입을 확인한 학교에 운영자가 하나씩 내주는 설치용 코드. 영문·숫자 8자리, 30일.
// 교직원이 입장할 때 쓰는 학교 코드(lib/code.ts)와 다르다. 이 프로그램을 나눠 주는 우리 사이트(serverJobs)에서만 쓴다.
import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { formatOpenCode, generateOpenCode } from './openCodeText';

export type OpenCode = { code: string; school: string; expiresAt: Timestamp };

const DAYS = 30;

/** 코드가 맞고 기간이 남았으면 학교 이름을 준다. 아니면 규칙이 막아 permission-denied가 난다. */
export async function checkOpenCode(code: string): Promise<string> {
  return (await getDoc(doc(db, `openCodes/${code}`))).get('school');
}

export async function listOpenCodes(): Promise<OpenCode[]> {
  const snap = await getDocs(query(collection(db, 'openCodes'), orderBy('issuedAt', 'desc')));
  return snap.docs.map((d) => ({ code: d.id, ...(d.data() as Omit<OpenCode, 'code'>) }));
}

export async function issueOpenCode(school: string) {
  await setDoc(doc(db, `openCodes/${generateOpenCode()}`), {
    school,
    issuedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + DAYS * 86_400_000),
  });
}

export const removeOpenCode = (code: string) => deleteDoc(doc(db, `openCodes/${code}`));

export const openCodeMail = ({ code, school, expiresAt }: OpenCode) =>
  `${school} 이음 교무실 개설 코드입니다.

개설 코드: ${formatOpenCode(code)}
사용 기한: ${expiresAt.toDate().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}

윈도우 PC에서 아래 주소를 열면 설치 도구를 내려받을 수 있습니다.
${window.location.origin}/lead#${code}

학교를 개설한 뒤 새로 생긴 학교 주소를 회신해 주세요.
주소를 등록해야 내교실에 교육과정 자료가 나옵니다.`;
