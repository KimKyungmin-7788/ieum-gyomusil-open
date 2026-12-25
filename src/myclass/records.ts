// 학생 기록: 모양, 이 기기에만 저장하기, 사진 줄이기, 거르기. 서버로 보내는 코드는 여기에 두지 않는다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { nameFor } from './account';
import { dateOf, type Board } from './board';
import type { Part, PaperCell } from './paper';
import { PIC, picIds, recRun } from './recdb';
import type { Student } from './setup';
import { inTurn, picKey, vault } from './store';

/** thumb: 사진일 때만 있다. 파일 이름은 원래 이름, 내용은 files 자리에 id로 둔다. */
export interface FileRef { id: string; name: string; type: string; size: number; thumb?: string }
/** 이름은 우리반에서 지운 학생의 기록에도 보이도록 함께 적어 둔다 */
export interface Person { id: string; name: string }
export interface Rec {
  id: string; made: number; edited: number;
  /** 쓴 날과 칸. 수업을 옮기면 화면에서는 옮긴 날로 보인다(whenOf) */
  date: string; k?: string; blockId?: string; subject?: string; title: string;
  /** group: 학생을 여럿 고르는 기록 */
  people: Person[]; group?: boolean; mark?: string; text: string; files: FileRef[];
}
export interface Mark { id: string; name: string }
export interface Prefs { marks: Mark[]; phrases: string[]; backupAt: number; changedAt: number }
export const MARKS: Mark[] = [{ id: 'self', name: '스스로' }, { id: 'say', name: '말로 도움' }, { id: 'body', name: '몸으로 도움' }, { id: 'hard', name: '참여 어려움' }, { id: 'away', name: '결석' }];
const PREFS: Prefs = { marks: MARKS, phrases: [], backupAt: 0, changedAt: 0 };
export const KINDS = ['생활', '상담', '그 밖'];

export const isEmptyRec = (r: Rec) => !r.mark && !r.text.trim() && !r.files.length;
export const isPhoto = (f: FileRef) => !!f.thumb;
/** 지금 그 수업이 놓인 날과 칸 */
export const whenOf = (r: Rec, spots: Map<string, string>) => { const k = r.blockId && spots.get(r.blockId); return k ? { date: dateOf(k), k } : { date: r.date, k: r.k }; };
export const spotsOf = (board: Board) => new Map(Object.entries(board).flatMap(([k, c]) => (c.b ? [[c.b.id, k] as [string, string]] : [])));
export const nameNow = (p: Person, students: Student[]) => students.find((s) => s.id === p.id)?.name || p.name || '이름 없음';

export interface Shown { rec: Rec; date: string; k?: string }
/** 한 학생의 기록을 교과와 기간으로 거른다. 날짜순(앞선 날부터) */
export const pick = (recs: Rec[], spots: Map<string, string>, f: { student: string; subject: string; from: string; to: string }): Shown[] => recs
  .filter((r) => r.people.some((p) => p.id === f.student) && (!f.subject || (r.subject ?? '') === f.subject || (f.subject === '-' && !r.subject)))
  .map((rec) => ({ rec, ...whenOf(rec, spots) }))
  .filter((x) => (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to))
  .sort((a, b) => a.date.localeCompare(b.date) || Number(a.k?.slice(11) || 99) - Number(b.k?.slice(11) || 99) || a.rec.made - b.rec.made);

const day = (d: string) => `${Number(d.slice(0, 4))}. ${Number(d.slice(5, 7))}. ${Number(d.slice(8, 10))}.`;
const filesText = (r: Rec) => (r.files.length ? `[첨부] ${r.files.map((f) => f.name).join(', ')}` : '');
export const markName = (r: Rec, marks: Mark[]) => marks.find((m) => m.id === r.mark)?.name ?? '';
export const recordsText = (name: string, list: Shown[], marks: Mark[]) => [`${name} 누가기록`, '', ...list.flatMap(({ rec, date }) => [
  [day(date), rec.subject, rec.title, markName(rec, marks) && `(${markName(rec, marks)})`].filter(Boolean).join(' '),
  ...[rec.text.trim(), filesText(rec)].filter(Boolean), '',
])].join('\n').trimEnd();
export const recordsPaper = (name: string, klass: string, list: Shown[], marks: Mark[]): Part[] => {
  const cells: PaperCell[] = ['날짜', '교과·주제', '수행 정도', '기록'].map((text, c) => ({ r: 0, c, text, head: true }));
  list.forEach(({ rec, date }, i) => [day(date), [rec.subject, rec.title].filter(Boolean).join('\n'), markName(rec, marks), [rec.text.trim(), filesText(rec)].filter(Boolean).join('\n')]
    .forEach((text, c) => cells.push({ r: i + 1, c, text, center: c === 2 })));
  return [{ p: `${name} 누가기록`, look: 'title', align: 'center' }, { p: [klass, list.length ? `${day(list[0].date)} ~ ${day(list[list.length - 1].date)}` : ''].filter(Boolean).join('  '), align: 'right' }, { widths: [15, 24, 13, 48], cells }];
};

// ── 암호화해 담기 ──
interface Box { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
const lockBytes = async (k: CryptoKey, b: BufferSource): Promise<Box> => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, b) }; };
const openBytes = (k: CryptoKey, b: Box) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.iv }, k, b.data);
const lockJson = (k: CryptoKey, v: unknown) => lockBytes(k, new TextEncoder().encode(JSON.stringify(v)));
const openJson = async <T,>(k: CryptoKey, b: Box) => JSON.parse(new TextDecoder().decode(await openBytes(k, b))) as T;

export interface NewFile { id: string; data: Blob }
const idsOf = (r: Rec) => r.files.flatMap((f) => (f.thumb ? [f.id, f.thumb] : [f.id]));
const readAll = async () => {
  const k = await vault();
  const boxes = await recRun<Box[]>('readonly', (tx) => tx.objectStore('records').getAll());
  const prefs = await recRun<Box | undefined>('readonly', (tx) => tx.objectStore('kv').get('prefs'));
  return { recs: await Promise.all(boxes.map((b) => openJson<Rec>(k, b))), prefs: { ...PREFS, ...(prefs && await openJson<Prefs>(k, prefs)) } };
};
export const readFile = async (id: string, type = 'application/octet-stream') => {
  const box = await recRun<Box | undefined>('readonly', (tx) => tx.objectStore('files').get(id));
  if (!box) throw new Error('첨부 파일을 찾지 못했어요.');
  return new Blob([await openBytes(await (id.startsWith(PIC) ? picKey() : vault()), box)], { type });
};

/** 저장소에 있는 첨부의 번호 */
export const fileIds = () => recRun<IDBValidKey[]>('readonly', (tx) => tx.objectStore('files').getAllKeys());

/** 작업 파일의 기록으로 모두 바꾼다. 새 파일을 다 담은 뒤에 기록을 한 번에 바꾸고, 쓰지 않는 파일을 지운다. */
export const replaceRecords = async (to: { recs: Rec[]; prefs: Prefs } | undefined, files: AsyncIterable<{ id: string; data: ArrayBuffer }>) => {
  const k = to && await vault(), pk = await picKey();
  for await (const f of files) { const box = await lockBytes(f.id.startsWith(PIC) ? pk : k!, f.data); await recRun('readwrite', (tx) => tx.objectStore('files').put(box, f.id)); }
  if (!to || !k) return;
  const { recs, prefs } = to, boxes = await Promise.all(recs.map(async (r) => [r.id, await lockJson(k, r)] as const)), p = await lockJson(k, prefs);
  const used = new Set(recs.flatMap(idsOf)), ids = await fileIds();
  await recRun('readwrite', (tx) => {
    tx.objectStore('records').clear();
    for (const [id, b] of boxes) tx.objectStore('records').put(b, id);
    tx.objectStore('kv').put(p, 'prefs');
    for (const id of ids) if (!used.has(id as string) && !(id as string).startsWith(PIC)) tx.objectStore('files').delete(id);
  });
  const c = new BroadcastChannel(nameFor('myclass-records')); c.postMessage(0); c.close();
};

/** 화면에서 쓰는 기록 묶음. 기기 잠금을 켠 내교실에만 있다. */
export interface Log {
  recs: Rec[]; prefs: Prefs;
  /** 담긴 기록에 바뀐 것만 고쳐 쓴다(없으면 first로 새로 만든다). 새 첨부까지 한 번에 담고, 빠진 첨부는 지운다. */
  save: (first: Rec, change: (r: Rec) => Rec, files?: NewFile[]) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  /** 학생 한 명을 기록에서 뺀다. 혼자 있는 기록은 지우고, 함께 있는 기록은 이름만 뺀다. */
  dropStudent: (id: string) => Promise<void>;
  setPrefs: (f: (p: Prefs) => Prefs) => Promise<void>;
  /** 수업 블록을 모두 지우기 전에, 기록에 날짜를 적고 수업과의 연결을 끊는다 */
  detach: (board: Board) => Promise<void>;
}

/** old: 저장소에 있던, 고치기 전 기록 */
interface Change { put?: Rec[]; drop?: string[]; prefs?: Prefs; old?: Rec[] }

export function useRecords(on: boolean, fail: (e: unknown) => void): Log | null {
  const [state, setState] = useState<{ recs: Rec[]; prefs: Prefs } | null>(null);
  const cur = useRef(state);
  const tell = useRef<BroadcastChannel | null>(null);
  const show = (s: typeof state) => { cur.current = s; setState(s); };
  useEffect(() => {
    if (!on) { show(null); return; }
    let off = false;
    // 이 창의 저장과 차례를 지킨다. 읽는 사이에 쓴 기록이 화면에서 사라지지 않게 한다.
    const load = () => inTurn(async () => { const s = await readAll(); if (!off) show(s); }).catch(fail);
    const c = tell.current = new BroadcastChannel(nameFor('myclass-records'));
    c.onmessage = load; load();
    return () => { off = true; c.close(); };
  }, [on]);
  const api = useMemo(() => {
    /** 기록 여럿과 첨부, 설정을 한 번에 쓴다 */
    const write = (make: (s: { recs: Rec[]; prefs: Prefs }) => Change | Promise<Change>, files: NewFile[] = []) => inTurn(async () => {
      const s = cur.current!, { put = [], drop = [], prefs, old = [] } = await make(s), k = await vault();
      const next = { ...(prefs ?? s.prefs), ...((put.length || drop.length) && { changedAt: Date.now() }) };
      const before = [...old, ...s.recs.filter((r) => drop.includes(r.id) || put.some((p) => p.id === r.id))].flatMap(idsOf), kept = new Set(put.flatMap(idsOf));
      const boxes = await Promise.all(put.map(async (r) => [r.id, await lockJson(k, r)] as const));
      const data = await Promise.all(files.map(async (f) => [f.id, await lockBytes(k, await f.data.arrayBuffer())] as const)), p = await lockJson(k, next);
      await recRun('readwrite', (tx) => {
        for (const [id, b] of data) tx.objectStore('files').put(b, id);
        for (const [id, b] of boxes) tx.objectStore('records').put(b, id);
        for (const id of drop) tx.objectStore('records').delete(id);
        for (const id of before) if (!kept.has(id)) tx.objectStore('files').delete(id);
        tx.objectStore('kv').put(p, 'prefs');
      });
      show({ recs: [...s.recs.filter((r) => !drop.includes(r.id) && !put.some((x) => x.id === r.id)), ...put], prefs: next });
      tell.current?.postMessage(0);
    });
    return {
      save: (first: Rec, change: (r: Rec) => Rec, files?: NewFile[]) => write(async () => {
        // 다른 창에서 고쳤을 수 있으므로 화면이 아니라 저장소의 것을 고친다
        const box = await recRun<Box | undefined>('readonly', (tx) => tx.objectStore('records').get(first.id)), old = box && await openJson<Rec>(await vault(), box);
        return { put: [{ ...change(old ?? { ...first, files: [] }), edited: Math.max(Date.now(), (old?.edited ?? 0) + 1) }], old: old && [old] };
      }, files),
      remove: (ids: string[]) => write(() => ({ drop: ids })),
      dropStudent: (id: string) => write((s) => {
        const his = s.recs.filter((r) => r.people.some((p) => p.id === id));
        return { drop: his.filter((r) => r.people.length === 1).map((r) => r.id), put: his.filter((r) => r.people.length > 1).map((r) => ({ ...r, people: r.people.filter((p) => p.id !== id) })) };
      }),
      detach: (board: Board) => write((s) => { const spots = spotsOf(board); return { put: s.recs.filter((r) => r.blockId).map((r) => ({ ...r, ...whenOf(r, spots), blockId: undefined })) }; }),
      setPrefs: (f: (p: Prefs) => Prefs) => write((s) => ({ prefs: f(s.prefs) })),
    };
  }, []);
  return useMemo(() => state && { ...state, ...api }, [state]);
}

/** 백업한 지(없으면 첫 기록을 쓴 지) 7일이 지났고 그 뒤 바뀐 기록이 있으면 알린다 */
export const needsBackup = ({ recs, prefs }: Pick<Log, 'recs' | 'prefs'>, now = Date.now()) =>
  recs.length > 0 && prefs.changedAt > prefs.backupAt && now - (prefs.backupAt || Math.min(...recs.map((r) => r.made))) > 7 * 86_400_000;

// ── 카드 그림 ──
const picsIn = (board: Board) => new Set(Object.values(board).flatMap((c) => c.b?.l?.cards?.items.flatMap((x) => x.pic ?? []) ?? []));
/** old: 다른 컴퓨터에서 넣어 여기에는 없는 그림의 번호. 새 번호를 만들면 그 컴퓨터의 그림이 버려지므로 그대로 쓴다. */
export const savePic = async (f: File, old?: string) => {
  const img = await openImage(f), data = await shrink(img, 1000, 0.88), id = old ?? `${PIC}${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
  img.close();
  await inTurn(async () => { const box = await lockBytes(await picKey(), await data.arrayBuffer()); await recRun('readwrite', (tx) => tx.objectStore('files').put(box, id)); });
  return id;
};
/** 이 컴퓨터에 있는, 수업에서 쓰는 카드 그림 */
export const picsOf = async (board: Board) => { const used = picsIn(board); return (await picIds()).filter((id) => used.has(id)); };
/** 어느 수업에서도 쓰지 않는 그림을 지운다. 복사한 수업이 같은 그림을 함께 쓰므로 카드를 뺄 때 바로 지우지 않는다. */
export const sweepPics = async (board: Board) => {
  const used = picsIn(board), old = (await picIds()).filter((id) => !used.has(id) && parseInt(id.split('-')[1], 36) < Date.now() - 86_400_000);
  if (old.length) await recRun('readwrite', (tx) => { for (const id of old) tx.objectStore('files').delete(id); });
};

// ── 첨부 ──
export const MAX_FILE = 20 * 1024 * 1024;
const EDGE = 1600, THUMB = 320;
const shrink = async (img: ImageBitmap, edge: number, q: number) => {
  const s = Math.min(1, edge / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('사진을 줄이지 못했어요.'))), 'image/jpeg', q));
};
const openImage = async (f: File) => {
  try { return await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { throw new Error(`${f.name}: 이 브라우저에서 열 수 없는 사진이에요. ${/\.hei[cf]$/i.test(f.name) ? '아이폰 사진(HEIC)은 JPG로 바꿔서 넣어 주세요.' : 'JPG나 PNG로 바꿔서 넣어 주세요.'}`); }
};
const looksPhoto = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(f.name);
/** 사진은 새로 그려 줄인다(찍은 곳 같은 숨은 정보가 함께 지워진다). 열 수 없는 사진은 그 정보를 지울 수 없어 받지 않는다. */
export const takeFile = async (f: File): Promise<{ ref: FileRef; data: NewFile[] }> => {
  const id = crypto.randomUUID();
  if (looksPhoto(f)) {
    const img = await openImage(f), big = await shrink(img, EDGE, 0.85), small = await shrink(img, THUMB, 0.7);
    img.close();
    return { ref: { id, name: f.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', size: big.size, thumb: `${id}-t` }, data: [{ id, data: big }, { id: `${id}-t`, data: small }] };
  }
  if (f.size > MAX_FILE) throw new Error(`${f.name}: 20MB가 넘어 넣을 수 없어요.`);
  return { ref: { id, name: f.name, type: f.type, size: f.size }, data: [{ id, data: f }] };
};
