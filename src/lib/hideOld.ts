// 예전에 실명으로 저장한 자료를 가린다. 관리 화면에서 대표교사가 확인하고 누를 때만 바꾼다.
import { collection, deleteField, doc, getDocsFromServer, serverTimestamp, updateDoc, type DocumentData, type DocumentReference } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { authorLabel } from './author';
import { hideAuthor, hideName, hideTeachers, privateIn } from './privacy';
import { hideVisitor } from './visitors';

export type OldFix = { ref: DocumentReference; group: string; change: DocumentData };
/** 글 안에 전화번호나 학생 이름이 있어 사람이 고쳐야 하는 것 */
export type OldText = { group: string; date: string; title: string };

const text = (v: unknown) => JSON.stringify(v);

export async function findOld(schoolId: string): Promise<{ fixes: OldFix[]; texts: OldText[] }> {
  const read = async (path: string) => (await getDocsFromServer(collection(db, `schools/${schoolId}/${path}`))).docs;
  const [events, weekly, notes, bookings, visitors, rooms, floors, now, next, history] = await Promise.all(
    ['events', 'weekly', 'weeklyNotes', 'bookings', 'visitors', 'rooms', 'floors', 'timetables', 'timetablesNext', 'timetableHistory'].map(read),
  );
  const at = { updatedAt: serverTimestamp() };
  const fixes: OldFix[] = [];
  const texts: OldText[] = [];
  const add = (group: string, ref: DocumentReference, old: DocumentData, change: DocumentData, stamp: DocumentData = {}) => {
    const diff = Object.fromEntries(Object.entries(change).filter(([k, v]) => text(old[k]) !== text(v)));
    if (Object.keys(diff).length) fixes.push({ group, ref, change: { ...diff, ...stamp } });
  };
  /** 글을 사람이 고쳐야 하면 true. 보안 규칙이 그 문서의 저장을 막으므로 이름도 글을 고친 뒤에 가린다. */
  const blocked = (group: string, date: string, title: string, ...parts: (string | undefined)[]) => {
    const bad = !!privateIn(...parts.map((x) => x ?? ''));
    if (bad) texts.push({ group, date, title });
    return bad;
  };

  for (const [group, docs] of [['월중행사', events], ['주간업무', weekly]] as const)
    for (const d of docs) {
      const v = d.data();
      if (!blocked(group, v.date, v.content, v.content, v.note, v.dept)) add(group, d.ref, v, { author: hideAuthor(v.author) }, at);
    }
  for (const d of notes) {
    const v = d.data();
    if (!blocked('주간 공지사항', d.id, v.text, v.text)) add('주간 공지사항', d.ref, v, { by: hideAuthor(v.by ?? '') }, at);
  }
  for (const d of bookings) {
    const v = d.data();
    if (!blocked('특별실 예약', v.date, v.text, v.text)) add('특별실 예약', d.ref, v, { author: hideAuthor(v.author) });
  }
  for (const d of visitors) {
    const v = d.data();
    if (blocked('방문자', v.from, hideVisitor({ name: v.name as string }).name, v.org, v.purpose, v.spec, v.note)) continue;
    const { name, staff, car } = hideVisitor({ name: v.name as string, staff: v.staff as string | undefined, car: v.car as string | undefined });
    add('방문자', d.ref, v, { name, ...(v.staff && { staff }), ...(v.car && car !== v.car && { car: car || deleteField() }), author: hideAuthor(v.author) }, at);
  }
  // 입실 확인한 사람. 방문자마다 아래에 들어 있다
  const checkins = (await Promise.all(visitors.map((v) => read(`visitors/${v.id}/checkins`)))).flat();
  for (const d of checkins) add('입실 확인', d.ref, d.data(), { by: hideAuthor(d.data().by) });
  for (const d of rooms) add('특별실', d.ref, d.data(), { managerName: hideName(d.data().managerName ?? '') });
  const fixed = (await Promise.all(rooms.map((r) => read(`rooms/${r.id}/fixed`)))).flat();
  for (const d of fixed) add('고정 시간표', d.ref, d.data(), { updatedBy: hideAuthor(d.data().updatedBy ?? '') });
  for (const d of floors) add('교실 위치', d.ref, d.data(), { updatedBy: hideAuthor(d.data().updatedBy ?? '') });
  for (const docs of [now, next]) {
    const { groups } = hideTeachers(docs.map((d) => d.data().classes ?? []));
    docs.forEach((d, i) => add('시간표', d.ref, d.data(), { classes: groups[i], updatedBy: hideAuthor(d.data().updatedBy || authorLabel()) }, { ...at, updatedUid: auth.currentUser?.uid }));
  }
  for (const d of history) {
    const v = d.data();
    add('이전 시간표', d.ref, v, { classes: hideTeachers([v.classes]).groups[0], savedBy: hideAuthor(v.savedBy ?? ''), replacedBy: hideAuthor(v.replacedBy) });
  }
  return { fixes, texts };
}

/** 하나씩 저장한다. 한 건이 막혀도 나머지는 가리고, 막힌 것이 있으면 몇 건인지 알린다. */
export async function hideOld(fixes: OldFix[]) {
  let failed = 0;
  for (let i = 0; i < fixes.length; i += 20) {
    const done = await Promise.allSettled(fixes.slice(i, i + 20).map((f) => updateDoc(f.ref, f.change)));
    failed += done.filter((r) => r.status === 'rejected').length;
  }
  return failed;
}
