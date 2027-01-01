// 학교 자료 백업: 대표교사가 온라인교무실 자료를 비밀번호로 잠근 파일 하나로 받고, 지워진 것만 골라 되살린다.
// 담지 않는 것: 방문자, 고장신고, 특별실 예약과 PIN, 새 학년도 준비 자료, 시간표의 이전 사본, 학교 코드, 교직원 계정, 내교실. 만든 기기 번호와 시각도 뺀다.
import { useEffect, useState } from 'react';
import { collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { keyOf } from '../myclass/backup';
import { ymd } from './rooms';
import { byDate } from './schedule';
import { hideAuthor, hideName, hideTeachers, privateIn } from './privacy';
import type { Staff } from './staff';
import { courseLabel, type CourseId } from './timetable';

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** 학교 아래 자리(events/abc) → 내용 */
export type Docs = Record<string, Body>;
export type SchoolBackup = { schoolId: string; year: number; savedOn: string; docs: Docs };
/** 되살릴 수 있는 한 건. docs는 통째로 넣을 문서들, item은 한 문서 안의 목록에 더할 한 줄 */
export type LostRow = { key: string; group: string; date: string; title: string; docs?: string[]; item?: { path: string; value: unknown } };

const COLLECTIONS = ['events', 'weekly', 'weeklyNotes', 'schedules', 'timetables', 'rooms', 'floors', 'collects', 'forms', 'manuals'];
const CONFIGS = ['config/staff', 'config/students', 'config/departments', 'config/periods'];
const GROUPS = ['월중행사', '주간업무', '학사일정', '시간표', '업무분장', '학적현황', '부서 목록', '특별실', '하루 교시', '교실 위치', '취합·서식', '매뉴얼'];
const HIDDEN = ['createdBy', 'createdAt', 'updatedAt', 'updatedUid'];
export const LATE_DAYS = 30;

/** 한 문서에 여러 줄이 든 자료. 문서는 지워지지 않으므로 줄마다 견준다. yearly는 같은 학년도 백업일 때만 되살린다. */
type ListSpec = { group: string; field: string; max: number; yearly: boolean; id: (x: any) => string; title: (x: any, path: string) => string; date?: (x: any) => string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const course = (path: string) => courseLabel(path.split('/')[1] as CourseId);
const listOf = (path: string): ListSpec | undefined => {
  if (path === 'config/staff') return { group: '업무분장', field: 'items', max: 400, yearly: true, id: (x) => x.id, title: (x) => `${x.dept} ${x.name}` };
  if (path === 'config/students') return { group: '학적현황', field: 'classes', max: 160, yearly: true, id: (x) => `${x.course} ${x.name}`, title: (x) => `${courseLabel(x.course)} ${x.name}, 남 ${x.boys}명 여 ${x.girls}명` };
  if (path === 'config/departments') return { group: '부서 목록', field: 'names', max: 60, yearly: false, id: (x) => x, title: (x) => x };
  if (path.startsWith('schedules/')) return { group: '학사일정', field: 'items', max: 400, yearly: false, id: (x) => x.id, title: (x) => x.name, date: (x) => x.from };
  if (path.startsWith('timetables/')) return { group: '시간표', field: 'classes', max: 40, yearly: true, id: (x) => x.name, title: (x) => `${course(path)} ${x.name}` };
};

const strip = (d: Body): Body => Object.fromEntries(Object.entries(d).filter(([k]) => !HIDDEN.includes(k)));
/** 칸 순서와 상관없이 같은 내용이면 같은 글자가 된다 */
const text = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** 같은 내용인지 볼 때는 누가 올렸는지와 순서를 빼고 본다 */
const bare = (path: string, d: Body) => path.split('/')[0] + text({ ...d, author: undefined, updatedBy: undefined, order: undefined });
/** 주간 공지는 지우면 빈 글로 남는다 */
const gone = (path: string, d?: Body) => !d || (path.startsWith('weeklyNotes/') && !d.text);
const textsOf = (docs: Docs, manual: string) => text(Object.entries(docs).filter(([p]) => p.startsWith(`${manual}/parts/`)).sort(([a], [z]) => (a < z ? -1 : 1)));
const noId = (x: unknown) => text(x && typeof x === 'object' ? { ...x, id: undefined } : x);

/** 예전에 실명으로 저장했거나 백업한 이름도 가려서 다룬다 */
const hidePeople = (docs: Docs): Docs => {
  const tts = Object.keys(docs).filter((p) => p.startsWith('timetables/'));
  const { groups } = hideTeachers(tts.map((p) => docs[p].classes ?? []));
  return Object.fromEntries(
    Object.entries(docs).map(([path, d]) => {
      const next = { ...d };
      for (const k of ['author', 'updatedBy', 'by']) if (typeof next[k] === 'string') next[k] = hideAuthor(next[k]);
      if (path === 'config/staff') next.items = next.items.map((x: Staff) => ({ ...x, name: hideName(x.name) }));
      if (/^rooms\/[^/]+$/.test(path)) next.managerName = hideName(next.managerName ?? '');
      if (tts.includes(path)) next.classes = groups[tts.indexOf(path)];
      return [path, next];
    }),
  );
};

/** 서버에서 바로 읽는다. 인터넷이 끊겨 있으면 빈 백업을 만들지 않고 오류를 낸다. */
export async function readSchool(schoolId: string): Promise<Docs> {
  const base = `schools/${schoolId}`;
  const out: Docs = {};
  await Promise.all([
    ...COLLECTIONS.map(async (c) => (await getDocsFromServer(collection(db, `${base}/${c}`))).forEach((d) => void (out[`${c}/${d.id}`] = strip(d.data())))),
    ...CONFIGS.map(async (path) => {
      const d = (await getDocFromServer(doc(db, `${base}/${path}`))).data();
      if (d) out[path] = strip(d);
    }),
  ]);
  await Promise.all(
    Object.keys(out).filter((p) => p.startsWith('rooms/')).map(async (room) => {
      const d = (await getDocFromServer(doc(db, `${base}/${room}/fixed/current`))).data();
      if (d) out[`${room}/fixed/current`] = strip(d);
    }),
  );
  // 매뉴얼의 글은 아래에 나눠 담겨 있다
  await Promise.all(
    Object.keys(out).filter((p) => /^manuals\/[^/]+$/.test(p)).map(async (m) =>
      (await getDocsFromServer(collection(db, `${base}/${m}/parts`))).forEach((d) => void (out[`${m}/parts/${d.id}`] = d.data())),
    ),
  );
  return hidePeople(out);
}

const single = (path: string, d: Body): Pick<LostRow, 'group' | 'date' | 'title'> => {
  const c = path.split('/')[0];
  if (c === 'events') return { group: '월중행사', date: d.date, title: d.content };
  if (c === 'weekly') return { group: '주간업무', date: d.date, title: d.content };
  if (c === 'weeklyNotes') return { group: '주간업무', date: path.split('/')[1], title: `공지사항: ${d.text}` };
  if (c === 'rooms') return { group: '특별실', date: '', title: d.name };
  if (c === 'floors') return { group: '교실 위치', date: '', title: d.name };
  if (c === 'collects') return { group: '취합·서식', date: d.due, title: d.title };
  if (c === 'forms') return { group: '취합·서식', date: '', title: `서식: ${d.title}` };
  if (c === 'manuals') return { group: '매뉴얼', date: '', title: `${d.title}, ${d.pages}쪽` };
  return { group: '하루 교시', date: '', title: '하루 교시' };
};

/** 백업에는 있고 지금은 없는 것(lost)과, 둘 다 있지만 내용이 다른 것의 수(changed). 지우고 똑같이 다시 넣은 것은 있는 것으로 본다. */
export function compareBackup(b: SchoolBackup, now: Docs, year: number): { lost: LostRow[]; changed: number } {
  const lost: LostRow[] = [];
  let changed = 0;
  // 주간 공지는 주마다, 특별실은 고정 시간표가 딸려 있어 내용이 같아도 같은 것으로 보지 않는다
  const same = new Set(Object.entries(now).filter(([p]) => !/^(weeklyNotes|rooms)\//.test(p)).map(([p, d]) => bare(p, d)));
  for (const [path, d] of Object.entries(b.docs)) {
    const spec = listOf(path);
    if (spec) {
      if (spec.yearly && b.year !== year) continue;
      const mine: unknown[] = now[path]?.[spec.field] ?? [];
      const ids = new Map(mine.map((x) => [spec.id(x), noId(x)]));
      const bodies = new Set(ids.values());
      for (const x of d[spec.field] ?? []) {
        const id = spec.id(x);
        if (bodies.has(noId(x))) continue;
        if (ids.has(id)) changed += 1;
        else lost.push({ key: `${path}#${id}`, group: spec.group, date: spec.date?.(x) ?? '', title: spec.title(x, path), item: { path, value: x } });
      }
    } else if (path.endsWith('/fixed/current')) {
      const room = path.slice(0, path.indexOf('/fixed'));
      if (!now[room]) continue; // 특별실을 되살릴 때 함께 넣는다
      if (!now[path]) lost.push({ key: path, group: '특별실', date: '', title: `${now[room].name} 고정 시간표`, docs: [path] });
      else if (text(now[path]) !== text(d)) changed += 1;
    } else if (path.includes('/parts/')) {
      // 매뉴얼을 되살릴 때 함께 넣는다. 이름은 그대로 두고 글만 바꾼 매뉴얼도 고친 것으로 센다
      const manual = path.slice(0, path.indexOf('/parts'));
      if (path.endsWith('/parts/0') && now[manual] && text(now[manual]) === text(b.docs[manual]) && textsOf(now, manual) !== textsOf(b.docs, manual)) changed += 1;
    } else if (gone(path, d)) {
      continue;
    } else if (!gone(path, now[path])) {
      if (text({ ...now[path], order: 0 }) !== text({ ...d, order: 0 })) changed += 1;
    } else if (!same.has(bare(path, d))) {
      const below = Object.keys(b.docs).filter((p) => p.startsWith(`${path}/`)); // 고정 시간표, 매뉴얼의 글
      lost.push({ key: path, ...single(path, d), docs: [path, ...below] });
    }
  }
  lost.sort((x, y) => GROUPS.indexOf(x.group) - GROUPS.indexOf(y.group) || x.date.localeCompare(y.date) || x.title.localeCompare(y.title, 'ko', { numeric: true }));
  return { lost, changed };
}

/** 화면을 켜 둔 사이 새 학년도가 시작될 수 있어 학년도도 서버에서 읽는다 */
const yearOf = async (schoolId: string): Promise<number> => (await getDocFromServer(doc(db, `schools/${schoolId}`))).data()!.academicYear;
export async function checkBackup(schoolId: string, backup: SchoolBackup) {
  const [year, now] = await Promise.all([yearOf(schoolId), readSchool(schoolId)]);
  return { backup, year, ...compareBackup(backup, now, year) };
}

/** 되살릴 때 붙이는 칸. 올린 사람 이름은 백업 그대로 두고, 만든 계정은 되살린 대표교사가 된다. */
const stamp = (path: string): Body => {
  const c = path.split('/')[0];
  if (['events', 'weekly', 'collects', 'forms'].includes(c)) return { createdBy: auth.currentUser?.uid, createdAt: serverTimestamp() };
  if (c === 'manuals') return path.includes('/parts/') ? {} : { createdBy: auth.currentUser?.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  return ['weeklyNotes', 'floors'].includes(c) ? { updatedAt: serverTimestamp() } : {};
};
const listStamp = (path: string, by: string): Body => {
  if (path === 'config/departments') return {};
  const at = { updatedAt: serverTimestamp() };
  if (path === 'config/students') return { ...at, updatedBy: by };
  return path.startsWith('timetables/') ? { ...at, updatedBy: by, updatedUid: auth.currentUser?.uid } : at;
};

/** 고른 것만 넣고 넣은 건수를 돌려준다. 그사이 다른 사람이 다시 넣은 것은 건드리지 않는다. */
export async function restoreRows(schoolId: string, b: SchoolBackup, rows: LostRow[], by: string): Promise<number> {
  const at = (path: string) => doc(db, `schools/${schoolId}/${path}`);
  for (const r of rows) {
    // 매뉴얼 글은 넣을 때 따로 검사했고, 평면도 그림과 링크는 글이 아니다
    const texts = [r.item?.value, ...(r.docs ?? []).filter((p) => !p.includes('/parts/')).map((p) => ({ ...b.docs[p], image: '', url: '' }))].map((x) => text(x) ?? '');
    const why = privateIn(...texts);
    if (why) throw new Error(`${r.title}: ${why} 이 줄을 빼고 다시 해 주세요.`);
  }
  let put = 0;
  // 특별실과 층의 순서 번호가 지금 것과 겹치면 맨 뒤로 보낸다. 번호가 같으면 순서 단추가 듣지 않는다.
  const bodies = new Map(rows.flatMap((r) => (r.docs ?? []).map((p) => [p, b.docs[p]] as const)));
  for (const c of ['rooms', 'floors']) {
    const mine = [...bodies.keys()].filter((p) => p.startsWith(`${c}/`) && p.split('/').length === 2);
    if (!mine.length) continue;
    const used = (await getDocsFromServer(collection(db, `schools/${schoolId}/${c}`))).docs.map((d) => d.data().order as number);
    for (const p of mine) {
      const order = used.includes(bodies.get(p)!.order) ? Math.max(...used) + 1 : bodies.get(p)!.order;
      used.push(order);
      bodies.set(p, { ...bodies.get(p), order });
    }
  }
  // 한 번에 보내는 양에 한도가 있어(10MB) 나눈다. 평면도는 한 장이 1MB에 가깝다.
  const parts: string[][] = [[]];
  let size = 0;
  for (const paths of rows.flatMap((r) => (r.docs ? [r.docs] : []))) {
    const n = paths.reduce((sum, p) => sum + text(b.docs[p]).length, 0);
    if (parts[parts.length - 1].length >= 100 || size + n > 2_000_000) {
      parts.push([]);
      size = 0;
    }
    parts[parts.length - 1].push(...paths);
    size += n;
  }
  const heads = new Set(rows.map((r) => r.docs?.[0]));
  for (const paths of parts.filter((p) => p.length))
    put += await runTransaction(db, async (tx) => {
      const found = await Promise.all(paths.map((p) => tx.get(at(p))));
      const free = paths.filter((p, i) => gone(p, found[i].data()));
      for (const p of free) tx.set(at(p), { ...bodies.get(p), ...stamp(p) });
      return free.filter((p) => heads.has(p)).length;
    });

  const lists = new Map<string, unknown[]>();
  for (const { item } of rows) if (item) lists.set(item.path, [...(lists.get(item.path) ?? []), item.value]);
  for (const [path, values] of lists)
    put += await runTransaction(db, async (tx) => {
      const spec = listOf(path)!;
      if (spec.yearly && (await tx.get(doc(db, `schools/${schoolId}`))).data()?.academicYear !== b.year)
        throw new Error(`새 학년도가 시작되어 ${spec.group}은 되살리지 않았습니다.`);
      const saved = (await tx.get(at(path))).data();
      const now = hidePeople({ [path]: saved ? strip(saved) : { ...b.docs[path], [spec.field]: [] } })[path];
      const next = [...now[spec.field]];
      const place = (x: unknown) => next.findIndex((y) => spec.id(y) === spec.id(x));
      // 백업에서 바로 앞에 있던 줄 뒤에 끼워 넣는다
      const all: unknown[] = b.docs[path][spec.field];
      all.forEach((x, i) => {
        if (!values.includes(x) || place(x) >= 0) return;
        let to = 0;
        for (let j = i - 1; j >= 0 && !to; j--) to = place(all[j]) + 1;
        next.splice(to, 0, x);
      });
      const added = next.length - now[spec.field].length;
      if (!added) return 0;
      if (next.length > spec.max) throw new Error(`${spec.group}에는 ${spec.max}건까지 넣을 수 있습니다. 쓰지 않는 것을 지운 뒤 다시 해 주세요.`);
      if (path.startsWith('schedules/')) next.sort(byDate);
      tx.set(at(path), { ...now, [spec.field]: next, ...listStamp(path, by) });
      return added;
    });
  return put;
}

// ── 파일: 표시 글, 소금 16, iv 12, 암호문(PBKDF2 → AES-GCM) ──
const MAGIC = 'IEUM-SCHOOL-1\n';
export async function sealBackup(b: SchoolBackup, password: string): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt), new TextEncoder().encode(JSON.stringify(b)));
  return new Blob([MAGIC, salt, iv, data], { type: 'application/octet-stream' });
}
/** 백업 파일이 아니거나, 비밀번호가 틀리거나, 다른 학교 것이면 이유를 담아 던진다 */
export async function openBackup(file: Blob, password: string, schoolId: string): Promise<SchoolBackup> {
  const n = MAGIC.length;
  if ((await file.slice(0, n).text()) !== MAGIC) throw new Error('이음교무실의 학교 자료 백업 파일이 아닙니다.');
  const [salt, iv, data] = await Promise.all([file.slice(n, n + 16), file.slice(n + 16, n + 28), file.slice(n + 28)].map((x) => x.arrayBuffer()));
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt), data);
  } catch {
    throw new Error('비밀번호가 맞지 않거나 파일이 손상되었습니다.');
  }
  const b = JSON.parse(new TextDecoder().decode(plain)) as SchoolBackup;
  if (b.schoolId !== schoolId) throw new Error('다른 학교의 백업 파일입니다.');
  return { ...b, docs: hidePeople(b.docs) };
}

/** 파일을 내려받고 마지막 백업 날짜를 적는다. 날짜를 적지 못해도 파일은 받은 것이므로 noted로 따로 알린다. */
export async function downloadBackup(schoolId: string, password: string): Promise<{ noted: Promise<void> }> {
  const savedOn = ymd(new Date());
  const file = await sealBackup({ schoolId, year: await yearOf(schoolId), savedOn, docs: await readSchool(schoolId) }, password);
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = `이음교무실 백업 ${savedOn}.ieum`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { noted: setDoc(doc(db, `schools/${schoolId}/config/backup`), { on: savedOn }) };
}

/** 마지막 백업 날짜. 불러오는 중이거나 읽지 못하면 null, 받은 적이 없으면 '' */
export function useBackupDate(schoolId: string) {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    setOn(null);
    if (!schoolId) return;
    return onSnapshot(doc(db, `schools/${schoolId}/config/backup`), (s) => setOn((s.data()?.on as string | undefined) ?? ''), () => setOn(null));
  }, [schoolId]);
  return on;
}
export const daysSince = (on: string, today: string) => Math.round((Date.parse(today) - Date.parse(on)) / 86400000);
