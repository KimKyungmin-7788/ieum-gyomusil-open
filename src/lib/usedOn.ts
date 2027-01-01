// 학교가 앱을 마지막으로 쓴 날짜. 공개 목록(directory)에 날짜 하나만 남긴다. 운영자 화면의 학교 현황이 읽는다.
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { ymd } from './rooms';

let marked = '';

/** 그날 처음 열었을 때만 적는다. 화면을 며칠 켜 둔 기기도 날이 바뀌면 다시 적는다. */
export async function markUsed(schoolId: string) {
  const today = ymd(new Date());
  if (marked === schoolId + today) return;
  marked = schoolId + today;
  const at = doc(db, `directory/${schoolId}`);
  const now = await getDoc(at);
  if (now.exists() && now.data().usedOn !== today) await updateDoc(at, { usedOn: today });
}
