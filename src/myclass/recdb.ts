// 학생 기록과 첨부를 두는 저장소(IndexedDB). 계획과 다른 저장소라 계정 맞추기(sync.ts)가 닿지 않는다.
// 모두 기록 열쇠로 암호화해 담는다. 열쇠는 기기 잠금으로 잠가 store.ts가 가진다.
import { nameFor } from './account';

export type Store = 'records' | 'files' | 'kv';
let dbP: Promise<IDBDatabase> | null = null;
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(nameFor('myclass-records'), 1);
  r.onupgradeneeded = () => { for (const n of ['records', 'files', 'kv']) r.result.createObjectStore(n); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
export const recRun = async <T,>(mode: IDBTransactionMode, f: (tx: IDBTransaction) => IDBRequest<T> | void) => {
  const db = await (dbP ??= open());
  return new Promise<T>((res, rej) => {
    const tx = db.transaction(['records', 'files', 'kv'], mode);
    const r = f(tx);
    tx.oncomplete = () => res(r?.result as T);
    // 까닭은 거래가 멈춘 뒤에야 정해진다
    tx.onabort = () => { const e = tx.error ?? r?.error; rej(e?.name === 'QuotaExceededError' ? new Error('이 컴퓨터의 저장 공간이 모자라 저장하지 못했어요.') : e ?? new Error('이 컴퓨터에 저장하지 못했어요.')); };
  });
};
export const countRecords = () => recRun<number>('readonly', (tx) => tx.objectStore('records').count());
/** 카드 그림은 기록의 첨부와 같은 자리에 이 이름으로 둔다 */
export const PIC = 'card-';
export const picIds = () => recRun<string[]>('readonly', (tx) => tx.objectStore('files').getAllKeys(IDBKeyRange.bound(PIC, `${PIC}\uffff`)) as IDBRequest<string[]>);
/** keepPics: 카드 그림은 남긴다 */
export const clearRecords = async (keepPics = false) => {
  const keep = new Set(keepPics ? await picIds() : []), ids = await recRun<IDBValidKey[]>('readonly', (tx) => tx.objectStore('files').getAllKeys());
  await recRun('readwrite', (tx) => { tx.objectStore('records').clear(); tx.objectStore('kv').clear(); for (const id of ids) if (!keep.has(id as string)) tx.objectStore('files').delete(id); });
};
