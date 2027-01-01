import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { parseYmd, ymd } from './rooms';

// 취합(구글시트 링크와 마감일)과 서식(드라이브 링크). 누구나 올리고, 올린 기기와 관리자만 고치고 지운다.
export type CollectDraft = { title: string; dept: string; due: string; target: string; url: string };
export type FormDraft = { title: string; dept: string; kind: string; url: string };
type Saved = { id: string; author: string; createdBy: string; createdAt?: Timestamp };
export type Collect = CollectDraft & Saved;
export type FormFile = FormDraft & Saved;
export const FORM_KINDS = ['한글 파일', '엑셀 파일', 'PDF 파일', '구글 문서', '구글 시트', '기타'];

/** 구글 문서도구와 드라이브 주소만 받는다. 보안 규칙(validGoogleUrl)과 같다. */
export const isGoogleUrl = (url: string) => /^https:\/\/(docs|drive)\.google\.com\/[!-~]+$/.test(url) && url.length <= 500;

const byCreated = (a: Saved, b: Saved) => (a.createdAt?.toMillis() ?? Infinity) - (b.createdAt?.toMillis() ?? Infinity);
const dayAfter = (day: string) => {
  const d = parseYmd(day);
  return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
};

/** open은 오늘부터 마감이 가까운 순, past는 최근에 끝난 순, soon은 오늘과 내일 마감. 읽지 못하면 'error'. */
export function useCollects(schoolId: string, when: 'open' | 'past' | 'soon', today: string) {
  const [list, setList] = useState<Collect[] | 'error' | null>(null);
  useEffect(() => {
    setList(null);
    if (!schoolId) return;
    const range = when === 'past' ? [where('due', '<', today)] : [where('due', '>=', today), ...(when === 'soon' ? [where('due', '<=', dayAfter(today))] : [])];
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/collects`), ...range, orderBy('due', when === 'past' ? 'desc' : 'asc')),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Collect, 'id'>) }));
        setList(rows.sort((a, b) => (when === 'past' ? b.due.localeCompare(a.due) : a.due.localeCompare(b.due)) || byCreated(a, b)));
      },
      () => setList('error'),
    );
  }, [schoolId, when, today]);
  return list;
}

/** 부서 순서(업무분장), 그 안에서 이름 순은 화면에서 맞춘다. */
export function useForms(schoolId: string) {
  const [list, setList] = useState<FormFile[] | 'error' | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      collection(db, `schools/${schoolId}/forms`),
      (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FormFile, 'id'>) }))),
      () => setList('error'),
    );
  }, [schoolId]);
  return list;
}

export function sortForms(list: FormFile[], depts: string[]) {
  const at = (dept: string) => (depts.includes(dept) ? depts.indexOf(dept) : depts.length);
  return [...list].sort((a, b) => at(a.dept) - at(b.dept) || a.dept.localeCompare(b.dept, 'ko') || a.title.localeCompare(b.title, 'ko'));
}

export function findForms(list: FormFile[], words: string) {
  const parts = words.trim().toLowerCase().split(/\s+/);
  return list.filter((f) => parts.every((p) => `${f.title} ${f.dept}`.toLowerCase().includes(p)));
}

/** 남은 날: 오늘, 내일, D-4, 마감 */
export function dueLabel(due: string, today: string) {
  const days = Math.round((parseYmd(due).getTime() - parseYmd(today).getTime()) / 86_400_000);
  return days < 0 ? '마감' : days === 0 ? '오늘' : days === 1 ? '내일' : `D-${days}`;
}

/** 1월 7일 (목). 올해가 아니면 해를 붙인다. */
export function dueDate(due: string, today: string) {
  const d = parseYmd(due);
  // 12월에 보는 1월처럼 가까운 날에는 해를 붙이지 않는다
  const far = Math.abs(d.getTime() - parseYmd(today).getTime()) > 180 * 86_400_000 && due.slice(0, 4) !== today.slice(0, 4);
  return `${far ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
}

export type LinkKind = 'collects' | 'forms';

export function saveLink(schoolId: string, kind: LinkKind, draft: CollectDraft | FormDraft, id: string | undefined, author: string) {
  const path = `schools/${schoolId}/${kind}`;
  if (id) return updateDoc(doc(db, `${path}/${id}`), { ...draft, updatedAt: serverTimestamp() });
  return setDoc(doc(collection(db, path)), { ...draft, author: author.slice(0, 20), createdBy: auth.currentUser?.uid, createdAt: serverTimestamp() });
}

export function deleteLink(schoolId: string, kind: LinkKind, id: string) {
  return deleteDoc(doc(db, `schools/${schoolId}/${kind}/${id}`));
}

// '제출함' 표시. 서버로 보내지 않고 이 기기에만 계정마다 따로 둔다.
const sentKey = (uid: string) => `ieum.sent.${uid}`;
const readSent = (uid: string): string[] => {
  try {
    const ids = JSON.parse(localStorage.getItem(sentKey(uid)) ?? '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

export function useSent(uid: string) {
  const [ids, setIds] = useState(() => readSent(uid));
  const toggle = (id: string) => {
    const now = readSent(uid);
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    localStorage.setItem(sentKey(uid), JSON.stringify(next));
    setIds(next);
  };
  return { sent: ids, toggle };
}

/** 나갈 때 부른다. 구글 계정(keep)의 표시만 남기고, 코드로 들어왔던 기기의 표시는 지운다. */
export function forgetSent(keep: string) {
  for (const k of Object.keys(localStorage)) if (k.startsWith(sentKey('')) && k !== sentKey(keep)) localStorage.removeItem(k);
}
