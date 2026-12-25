// 기기 잠금: 비밀번호로 자료 열쇠를 잠그고, 그 열쇠로 계획과 학급 설정을 암호화한다 (PBKDF2 → AES-GCM, 브라우저 내장 기능)
import { keyOf } from './backup';

type Bytes = Uint8Array<ArrayBuffer>;
export interface Sealed { iv: Bytes; data: ArrayBuffer }
/** 비밀번호로 잠근 자료 열쇠. id는 잠금을 새로 걸 때마다 바뀐다. */
export interface LockRec extends Sealed { id: string; salt: Bytes }

const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const importKey = (raw: BufferSource) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export const seal = async (key: CryptoKey, v: unknown): Promise<Sealed> => {
  const iv = rand(12);
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(v))) };
};
export const unseal = async <T,>(key: CryptoKey, s: Sealed): Promise<T> =>
  JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv }, key, s.data)));

export const makeLock = async (password: string): Promise<{ rec: LockRec; key: CryptoKey }> => {
  const raw = rand(32), salt = rand(16), iv = rand(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt), raw);
  return { rec: { id: crypto.randomUUID(), salt, iv, data }, key: await importKey(raw) };
};
/** 비밀번호가 틀리면 던진다 */
export const openLock = async (rec: LockRec, password: string) => {
  try { return await importKey(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, await keyOf(password, rec.salt), rec.data)); }
  catch { throw new Error('비밀번호가 맞지 않아요.'); }
};
