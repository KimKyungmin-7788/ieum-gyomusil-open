// 브라우저 저장소(IndexedDB). 계획은 교과별로 여러 개, 학급 설정과 학생 명단은 하나씩. 계정(서버)과 맞추는 일은 sync.ts가 한다.
// 기기 잠금을 켜면 둘 다 암호화해 저장한다(src/lock.ts).
import { nameFor } from './account';
import { replaceBoard, type Board } from './board';
import { makeLock, openLock, seal, unseal, type LockRec, type Sealed } from './lock';
import { initialPlan, type Plan } from './plan';
import { clearRecords, countRecords } from './recdb';
import { initialSetup, sharedOf, type Setup, type SharedSetup, type Student } from './setup';

let dbP: Promise<IDBDatabase> | null = null;
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(nameFor('annual-plan'), 2);
  r.onupgradeneeded = () => {
    const names = r.result.objectStoreNames;
    if (!names.contains('plans')) r.result.createObjectStore('plans', { keyPath: 'id' });
    if (!names.contains('kv')) r.result.createObjectStore('kv');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
type Name = 'plans' | 'kv';
const run = async <T,>(names: Name[], mode: IDBTransactionMode, f: (tx: IDBTransaction) => IDBRequest<T> | void) => {
  const db = await (dbP ??= open());
  return new Promise<T>((res, rej) => {
    const tx = db.transaction(names, mode);
    const r = f(tx);
    tx.oncomplete = () => res(r?.result as T);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
};

// ── 잠금 ──
/** 열린 자료 열쇠. 메모리에만 두므로 창을 닫거나 새로 고치면 다시 잠긴다. */
let key: CryptoKey | null = null;
let lockId = '';
type Stored<T> = T | { enc: Sealed };
const pack = async <T,>(k: CryptoKey | null, v: T): Promise<Stored<T>> => (k ? { enc: await seal(k, v) } : v);
const unpack = async <T,>(v: Stored<T>): Promise<T> => (v && typeof v === 'object' && 'enc' in v ? unseal<T>(key!, v.enc) : v as T);

const readLock = () => run<LockRec | undefined>(['kv'], 'readonly', (tx) => tx.objectStore('kv').get('lock'));
export const hasLock = async () => !!(await readLock());
export const isLockOn = () => !!key;
export const unlock = async (password: string) => {
  const rec = (await readLock())!;
  key = await openLock(rec, password); lockId = rec.id;
};
export const checkPassword = async (password: string) => { await openLock((await readLock())!, password); };

/** 쓰기는 한 줄로 세운다. 암호화가 늦게 끝난 옛 내용이 새 내용을 덮거나, 잠근 뒤에 맨 글이 저장되는 일을 막는다. */
let last: Promise<unknown> = Promise.resolve();
export const inTurn = <T,>(f: () => Promise<T>): Promise<T> => {
  const r = last.then(async () => {
    // 다른 탭에서 잠금을 켜거나 껐으면 이 탭의 열쇠로는 쓰지 않고 새로 연다
    if (((await readLock())?.id ?? '') !== lockId) { location.reload(); throw new Error('다른 창에서 잠금이 바뀌어 다시 열고 있어요.'); }
    return f();
  });
  last = r.catch(() => {});
  return r;
};

/** 계정(서버)과 마지막으로 맞춘 상태. rev 0은 아직 보낸 적 없음, ok는 학생 이름이 아니라고 확인한 낱말. */
export interface Meta { id: string; rev: number; hash: string; ok?: string[] }
interface All { plans: Plan[]; setup?: SharedSetup; students?: Student[]; board?: Board; meta: Meta[]; vault?: string; pickey?: string }
const SYNC = 'sync:';
const syncKeys = IDBKeyRange.bound(SYNC, `${SYNC}\uffff`);

const readAll = async (): Promise<All> => {
  const get = async <T,>(k: string) => { const v = await run<Stored<T> | undefined>(['kv'], 'readonly', (tx) => tx.objectStore('kv').get(k)); return v && await unpack(v); };
  const plans = await Promise.all((await run<Stored<Plan>[]>(['plans'], 'readonly', (tx) => tx.objectStore('plans').getAll())).map(unpack));
  const meta = await Promise.all((await run<Stored<Meta>[]>(['kv'], 'readonly', (tx) => tx.objectStore('kv').getAll(syncKeys))).map(unpack));
  const raw = await get<SharedSetup & { students?: Student[] }>('setup');
  // 예전에는 학생 명단이 학급 설정 안에 있었다
  const students = (await get<Student[]>('students')) ?? raw?.students;
  return { plans, meta, students, board: await get<Board>('board'), vault: await get<string>('vault'), pickey: await get<string>('pickey'), setup: raw && sharedOf({ ...initialSetup(), ...raw }) };
};
/** 전부를 한 번에 바꿔 쓴다. 중간에 실패하면 아무것도 바뀌지 않는다. */
const writeAll = async (all: All, k: CryptoKey | null, rec: LockRec | null | undefined) => {
  const ps = await Promise.all(all.plans.map(async (p) => ({ ...(await pack(k, p)), id: p.id })));
  const kv: [string, unknown][] = await Promise.all(all.meta.map(async (m): Promise<[string, unknown]> => [SYNC + m.id, await pack(k, m)]));
  if (all.setup) kv.push(['setup', await pack(k, all.setup)]);
  if (all.students) kv.push(['students', await pack(k, all.students)]);
  if (all.board) kv.push(['board', await pack(k, all.board)]);
  if (all.vault) kv.push(['vault', await pack(k, all.vault)]);
  if (all.pickey) kv.push(['pickey', await pack(k, all.pickey)]);
  await run(['plans', 'kv'], 'readwrite', (tx) => {
    const a = tx.objectStore('plans'), b = tx.objectStore('kv');
    a.clear(); for (const p of ps) a.put(p);
    b.delete('setup'); b.delete('students'); b.delete('board'); b.delete('vault'); b.delete('pickey'); b.delete(syncKeys);
    for (const [key, v] of kv) b.put(v, key);
    if (rec) b.put(rec, 'lock'); else if (rec === null) b.delete('lock');
  });
};
/** 비밀번호로 잠근다(이미 잠겨 있으면 새 비밀번호로 바꾼다). null이면 잠금을 푼다. */
export const setLock = (password: string | null) => inTurn(async () => {
  const all = await readAll();
  if (password === null && all.vault) {
    if (await countRecords()) throw new Error('학생 기록이 있는 동안에는 잠금을 끌 수 없어요. 비밀번호는 바꿀 수 있어요.');
    await clearRecords(true); all.vault = undefined;
  }
  const next = password === null ? null : await makeLock(password);
  await writeAll(all, next?.key ?? null, next?.rec ?? null);
  key = next?.key ?? null; lockId = next?.rec.id ?? '';
  // 다른 창은 예전 열쇠를 쓰고 있으므로 다시 열게 한다
  channel.postMessage(nameFor('lock'));
});
const channel = new BroadcastChannel('annual-plan-lock');
channel.onmessage = (e) => { if (key && e.data === nameFor('lock')) last.then(() => location.reload()); };
/** 하던 저장이 끝날 때까지 기다린다 */
export const saved = () => last;
/** 저장을 마친 뒤 모든 탭을 잠근다 */
export const lockNow = () => last.then(() => { channel.postMessage(nameFor('lock')); location.reload(); });
/** 비밀번호를 잊었을 때: 이 브라우저의 자료를 모두 지운다 */
export const eraseAll = async () => { await clearRecords(); await writeAll({ plans: [], meta: [] }, null, null); };

/** 저장소를 따로 쓰는 자료의 열쇠. 기기 잠금 열쇠로 다시 잠가 두므로, 비밀번호를 바꿔도 사진까지 새로 쓰지 않는다. */
const keyFor = async (name: 'vault' | 'pickey'): Promise<CryptoKey> => {
  const read = async () => { const v = await run<Stored<string> | undefined>(['kv'], 'readonly', (tx) => tx.objectStore('kv').get(name)); return v && await unpack(v); };
  let raw = await read();
  if (!raw) {
    const v = await pack(key, btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))));
    // 다른 창이 그사이 만들었으면 그쪽 것을 쓴다
    await run(['kv'], 'readwrite', (tx) => { const s = tx.objectStore('kv'), r = s.get(name); r.onsuccess = () => { if (!r.result) s.put(v, name); }; });
    raw = await read();
  }
  return crypto.subtle.importKey('raw', Uint8Array.from(atob(raw!), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
};
/** 학생 기록의 열쇠. 기기 잠금을 켰을 때만 있다. */
export const vault = async () => { if (!key) throw new Error('기기 잠금을 켜야 학생 기록을 쓸 수 있어요.'); return keyFor('vault'); };
/** 카드 그림의 열쇠. 잠금을 켜지 않아도 쓸 수 있고, 켜면 함께 잠긴다. */
export const picKey = () => keyFor('pickey');

// ── 계획과 설정 ──
export const putPlan = (p: Plan) => inTurn(async () => { const v = { ...(await pack(key, p)), id: p.id }; await run(['plans'], 'readwrite', (tx) => tx.objectStore('plans').put(v)); });
export const deletePlan = (id: string) => inTurn(() => run(['plans'], 'readwrite', (tx) => tx.objectStore('plans').delete(id)));

/** 예전 판이 localStorage에 계획 하나를 두던 자리 */
const OLD = 'annual-plan-form-v2';
export const loadPlans = async (): Promise<Plan[]> => {
  const plans = (await readAll()).plans.map((p) => ({ ...initialPlan(), ...p }));
  const old = localStorage.getItem(nameFor(OLD));
  if (old) {
    let p: Plan | null = null;
    try { p = { ...initialPlan(), ...JSON.parse(old) }; } catch { /* 깨진 저장본은 버린다 */ }
    if (p?.subject) { await putPlan(p); plans.push(p); }
    localStorage.removeItem(nameFor(OLD));
  }
  return plans;
};

export const loadSetup = async (): Promise<Setup> => { const { setup, students } = await readAll(); return { ...initialSetup(), ...setup, ...(students && { students }) }; };
/** 학급 설정과 학생 명단을 따로 담는다. 명단은 계정으로 보내지 않는다. */
export const putSetup = (v: Setup) => inTurn(async () => {
  const s = await pack(key, sharedOf(v)), st = await pack(key, v.students);
  await run(['kv'], 'readwrite', (tx) => { tx.objectStore('kv').put(s, 'setup'); tx.objectStore('kv').put(st, 'students'); });
});

export const loadBoard = async (): Promise<Board> => (await readAll()).board ?? {};
export const putBoard = (v: Board) => inTurn(async () => { const s = await pack(key, v); await run(['kv'], 'readwrite', (tx) => tx.objectStore('kv').put(s, 'board')); });

export const loadMeta = async () => (await readAll()).meta;
export const putMeta = (m: Meta) => inTurn(async () => { const v = await pack(key, m); await run(['kv'], 'readwrite', (tx) => tx.objectStore('kv').put(v, SYNC + m.id)); });
export const deleteMeta = (id: string) => inTurn(() => run(['kv'], 'readwrite', (tx) => tx.objectStore('kv').delete(SYNC + id)));

/** 가져온 작업 파일로 이 브라우저의 자료를 모두 바꾼다. 맞춘 상태를 남겨 두어 계정의 자료도 다음 맞추기 때 파일 내용으로 바뀐다. */
export const replaceAll = (plans: Plan[], setup: Setup, board: Board) => inTurn(async () => {
  const old = await readAll();
  await writeAll({ plans, setup: sharedOf(setup), students: setup.students, board: replaceBoard(old.board ?? {}, board), meta: old.meta, vault: old.vault, pickey: old.pickey }, key, undefined);
});
/** 계정 자료를 지운 뒤: 이 브라우저의 사본도 지우고 학생 명단과 학생 기록만 남긴다 */
export const keepOnlyStudents = () => inTurn(async () => { const { students, vault, pickey } = await readAll(); return writeAll({ plans: [], students, vault, pickey, meta: [] }, key, undefined); });
