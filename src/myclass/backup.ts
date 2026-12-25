// 작업 파일: 계획과 학급 설정을 비밀번호로 암호화해 파일 하나로 옮긴다 (PBKDF2 → AES-GCM, 브라우저 내장 기능)
import type { Board } from './board';
import type { Plan } from './plan';
import type { Prefs, Rec } from './records';
import type { Setup } from './setup';

/** board: 수업 블록, records: 학생 기록. 예전 파일에는 없다 */
export interface Work { plans: Plan[]; setup: Setup; board?: Board; records?: { recs: Rec[]; prefs: Prefs }; exportedAt: number }
/** v: 파일 형식 번호. 형식이 바뀌면 올리고, 읽을 때 옛 번호를 새 형식으로 고친다. */
interface File1 { app: 'annual-plan'; v: 1; salt: string; iv: string; data: string }

const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const bytes = (s: string) => { const b = atob(s), out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
export const keyOf = async (password: string, salt: BufferSource) => crypto.subtle.deriveKey(
  { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
);

export const encryptWork = async (w: Work, password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt), new TextEncoder().encode(JSON.stringify(w)));
  const f: File1 = { app: 'annual-plan', v: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) };
  return JSON.stringify(f);
};

/** 파일이 아니거나 비밀번호가 틀리면 이유를 담아 던진다 */
export const decryptWork = async (text: string, password: string): Promise<Work> => {
  let f: File1;
  try { f = JSON.parse(text); } catch { throw new Error('연간교육계획 도우미의 작업 파일이 아니에요.'); }
  if (f?.app !== 'annual-plan' || !f.data) throw new Error('연간교육계획 도우미의 작업 파일이 아니에요.');
  if (f.v !== 1) throw new Error('더 새로운 판에서 만든 파일이에요. 앱을 새로 고친 뒤 다시 해 주세요.');
  let plain: ArrayBuffer;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(f.iv) }, await keyOf(password, bytes(f.salt)), bytes(f.data)); }
  catch { throw new Error('비밀번호가 맞지 않아요.'); }
  return JSON.parse(new TextDecoder().decode(plain));
};

// ── 학생 기록이 든 작업 파일(형식 2) ──
// 사진 수백 장을 글자로 바꾸면 너무 커지므로 조각으로 담는다: 표시 글, 소금 16, 그 뒤 [길이 4][iv 12][암호문]이 이어진다.
// 첫 조각은 Work와 첨부 번호 목록, 나머지는 그 차례대로 첨부 하나씩. 조각의 차례를 함께 묶어 섞이거나 빠지면 열리지 않는다.
const MAGIC = 'IEUM-WORK-2\n';
const order = (i: number) => new TextEncoder().encode(`${MAGIC}${i}`);
export const isFull = async (f: Blob) => (await f.slice(0, MAGIC.length).text()) === MAGIC;
export const encryptFull = async (w: Work, ids: string[], read: (id: string) => Promise<Blob>, password: string): Promise<Blob> => {
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await keyOf(password, salt), out: BlobPart[] = [MAGIC, salt];
  const add = async (i: number, data: BufferSource) => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: order(i) }, key, data), n = new DataView(new ArrayBuffer(4));
    n.setUint32(0, box.byteLength); out.push(new Blob([n.buffer, iv, box]));
  };
  await add(0, new TextEncoder().encode(JSON.stringify({ ...w, fileIds: ids })));
  for (let i = 0; i < ids.length; i++) await add(i + 1, await (await read(ids[i])).arrayBuffer());
  return new Blob(out);
};
/** 첨부는 하나씩 읽어 준다. files()를 부를 때마다 처음부터 다시 읽는다. */
export const decryptFull = async (f: Blob, password: string): Promise<{ work: Work; files: () => AsyncGenerator<{ id: string; data: ArrayBuffer }> }> => {
  const key = await keyOf(password, await f.slice(MAGIC.length, MAGIC.length + 16).arrayBuffer());
  const bad = () => new Error('파일이 손상되었거나 끝까지 내려받지 못한 파일이에요.');
  const read = async (pos: number, i: number) => {
    const head = await f.slice(pos, pos + 16).arrayBuffer();
    if (head.byteLength < 16) throw bad();
    const n = new DataView(head).getUint32(0), box = await f.slice(pos + 16, pos + 16 + n).arrayBuffer();
    if (box.byteLength < n) throw bad();
    return { next: pos + 16 + n, data: await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(head, 4, 12), additionalData: order(i) }, key, box) };
  };
  const first = await read(MAGIC.length + 16, 0).catch((e) => { throw e.name === 'OperationError' ? new Error('비밀번호가 맞지 않아요.') : e; });
  const { fileIds, ...work } = JSON.parse(new TextDecoder().decode(first.data)) as Work & { fileIds: string[] };
  return { work, files: async function* () {
    let pos = first.next;
    for (let i = 0; i < fileIds.length; i++) { const x = await read(pos, i + 1).catch(() => { throw bad(); }); pos = x.next; yield { id: fileIds[i], data: x.data }; }
  } };
};
