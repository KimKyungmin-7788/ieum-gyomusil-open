import { useEffect, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, serverTimestamp, writeBatch, type Timestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { NUMBERS } from './privacy';
import type { ManualPage } from './manualFind';

// 매뉴얼. 파일은 올리지 않고 글만 저장한다. 문서 하나에 1MB까지라 글은 manuals/{id}/parts/0, 1, 2 … 에 나눠 담는다.
// 대표교사와 부관리자만 넣고 고치고 지운다.
export type ManualDraft = { title: string; dept: string; url: string };
export type Manual = ManualDraft & { id: string; pages: number; parts: number; author: string; createdBy: string; createdAt?: Timestamp; updatedAt?: Timestamp };

export const MAX_PARTS = 10;
const PART_BYTES = 600_000;
export const MAX_BYTES = 4_000_000; // 한 번에 보낼 수 있는 양(10MB) 안쪽
const bytes = (s: string) => new TextEncoder().encode(s).length;
export const sizeOf = (pages: ManualPage[]) => pages.reduce((sum, p) => sum + bytes(p.t), 0);

export function toParts(pages: ManualPage[]): ManualPage[][] {
  const out: ManualPage[][] = [[]];
  let size = 0;
  for (const p of pages) {
    const n = bytes(p.t);
    if (out[out.length - 1].length && size + n > PART_BYTES) {
      out.push([]);
      size = 0;
    }
    out[out.length - 1].push(p);
    size += n;
  }
  return out;
}

export function useManuals(schoolId: string) {
  const [list, setList] = useState<Manual[] | 'error' | null>(null);
  useEffect(() => {
    setList(null);
    if (!schoolId) return;
    return onSnapshot(
      collection(db, `schools/${schoolId}/manuals`),
      (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Manual, 'id'>) }))),
      () => setList('error'),
    );
  }, [schoolId]);
  return list;
}

/** 부서 순서(업무분장), 그 안에서 이름 순 */
export function sortManuals(list: Manual[], depts: string[]) {
  const at = (dept: string) => (depts.includes(dept) ? depts.indexOf(dept) : depts.length);
  return [...list].sort((a, b) => at(a.dept) - at(b.dept) || a.dept.localeCompare(b.dept, 'ko') || a.title.localeCompare(b.title, 'ko'));
}

// 글은 찾거나 펼칠 때만 읽고, 고치기 전까지는 다시 읽지 않는다(무료 한도를 아끼려고)
const cache = new Map<string, { at: number; pages: Promise<ManualPage[]> }>();
export function loadPages(schoolId: string, m: Manual): Promise<ManualPage[]> {
  const key = `${schoolId}/${m.id}`, at = m.updatedAt?.toMillis() ?? 0;
  const had = cache.get(key);
  if (had && had.at === at) return had.pages;
  const pages = getDocs(collection(db, `schools/${schoolId}/manuals/${m.id}/parts`)).then((snap) => {
    const all = snap.docs.flatMap((d) => d.data().pages as ManualPage[]);
    if (all.length !== m.pages) throw new Error('매뉴얼 글이 모자람');
    return all;
  });
  cache.set(key, { at, pages });
  pages.catch(() => cache.delete(key));
  return pages;
}

/** pages를 주지 않으면 이름, 부서, 링크만 고친다 */
export async function saveManual(schoolId: string, draft: ManualDraft, pages: ManualPage[] | undefined, old: Manual | undefined, author: string) {
  const col = collection(db, `schools/${schoolId}/manuals`);
  const ref = old ? doc(col, old.id) : doc(col);
  const parts = pages && toParts(pages);
  const batch = writeBatch(db);
  const body = { ...draft, ...(pages && parts ? { pages: pages.length, parts: parts.length } : {}), updatedAt: serverTimestamp() };
  if (old) batch.update(ref, body);
  else batch.set(ref, { ...body, author: author.slice(0, 20), createdBy: auth.currentUser?.uid, createdAt: serverTimestamp() });
  parts?.forEach((p, i) => batch.set(doc(db, `${ref.path}/parts/${i}`), { pages: p }));
  if (parts && old) for (let i = parts.length; i < old.parts; i++) batch.delete(doc(db, `${ref.path}/parts/${i}`));
  await batch.commit();
}

export async function deleteManual(schoolId: string, m: Manual) {
  const path = `schools/${schoolId}/manuals/${m.id}`;
  const batch = writeBatch(db);
  for (let i = 0; i < m.parts; i++) batch.delete(doc(db, `${path}/parts/${i}`));
  batch.delete(doc(db, path));
  await batch.commit();
}

/** 개인정보로 보이는 글이 있는 쪽. 이름은 가려낼 수 없어 사람이 확인해야 한다. */
export function findPrivate(pages: ManualPage[]): { n: number; kinds: string[] }[] {
  return pages.flatMap((p) => {
    const kinds = NUMBERS.filter(([, re]) => re.test(p.t)).map(([k]) => k);
    return kinds.length ? [{ n: p.n, kinds }] : [];
  });
}
