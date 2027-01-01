// 서버 함수에서 Firestore REST API를 부르는 작은 도우미.
// 배포 환경: 서비스 계정으로 토큰을 받아 쓴다. 내 PC 시험 모드: 에뮬레이터에 관리자 권한으로 붙는다.
import type { Env } from './env';

type FsValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export type FsDoc = { name: string; fields?: Record<string, FsValue> };

export function base(env: Env): string {
  const path = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  return env.FIRESTORE_EMULATOR_HOST
    ? `http://${env.FIRESTORE_EMULATOR_HOST}/v1/${path}`
    : `https://firestore.googleapis.com/v1/${path}`;
}

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function serviceAccountToken(env: Env, scope = 'https://www.googleapis.com/auth/datastore'): Promise<string> {
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT ?? '{}') as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claim}`));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error('토큰 발급 실패');
  return ((await res.json()) as { access_token: string }).access_token;
}

async function authHeader(env: Env): Promise<Record<string, string>> {
  if (env.FIRESTORE_EMULATOR_HOST) return { Authorization: 'Bearer owner' };
  return { Authorization: `Bearer ${await serviceAccountToken(env)}` };
}

async function accountsApi(env: Env, action: 'lookup' | 'update', body: object): Promise<Response> {
  const local = env.FIRESTORE_EMULATOR_HOST;
  const token = local ? 'owner' : await serviceAccountToken(env, 'https://www.googleapis.com/auth/identitytoolkit');
  return fetch(`${local ? 'http://127.0.0.1:9099/' : 'https://'}identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** 계정의 2차 인증 등록을 지우고, 열려 있는 로그인도 한 시간 안에 끊기게 한다. */
export async function clearSecondFactor(env: Env, uid: string): Promise<void> {
  const res = await accountsApi(env, 'update', { localId: uid, mfa: {}, validSince: String(Math.floor(Date.now() / 1000)) });
  if (!res.ok) throw new Error(`2차 인증 지우기 실패: ${res.status}`);
}

/** 이메일로 계정 번호를 찾는다. 한 번도 로그인하지 않았으면 빈 글자. */
export async function uidOf(env: Env, email: string): Promise<string> {
  const res = await accountsApi(env, 'lookup', { email: [email.toLowerCase()] });
  if (!res.ok) throw new Error(`계정 찾기 실패: ${res.status}`);
  return ((await res.json()) as { users?: { localId: string }[] }).users?.[0]?.localId ?? '';
}

export async function getDoc(env: Env, path: string): Promise<FsDoc | null> {
  const res = await fetch(`${base(env)}/${path}`, { headers: await authHeader(env) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`문서 읽기 실패: ${res.status}`);
  return (await res.json()) as FsDoc;
}

export async function setFields(env: Env, path: string, fields: Record<string, FsValue>): Promise<void> {
  const mask = Object.keys(fields)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');
  const res = await fetch(`${base(env)}/${path}?${mask}&currentDocument.exists=true`, {
    method: 'PATCH',
    headers: { ...(await authHeader(env)), 'content-type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`문서 쓰기 실패: ${res.status}`);
}

export function str(doc: FsDoc | null, key: string): string {
  const v = doc?.fields?.[key];
  return v && 'stringValue' in v ? v.stringValue : '';
}

export function bool(doc: FsDoc | null, key: string): boolean {
  const v = doc?.fields?.[key];
  return v !== undefined && 'booleanValue' in v && v.booleanValue;
}

export function time(doc: FsDoc | null, key: string): number {
  const v = doc?.fields?.[key];
  return v && 'timestampValue' in v ? Date.parse(v.timestampValue) : 0;
}

export function strList(doc: FsDoc | null, key: string): string[] {
  const v = doc?.fields?.[key];
  if (!v || !('arrayValue' in v)) return [];
  return (v.arrayValue.values ?? []).flatMap((x) => ('stringValue' in x ? [x.stringValue] : []));
}

// 모음(collection) 안 문서 이름을 모두 가져온다(필드는 받지 않음).
export async function listNames(env: Env, path: string): Promise<string[]> {
  const out: string[] = [];
  let token = '';
  do {
    const q = `pageSize=300&mask.fieldPaths=__name__${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const res = await fetch(`${base(env)}/${path}?${q}`, { headers: await authHeader(env) });
    if (!res.ok) throw new Error(`목록 읽기 실패: ${res.status}`);
    const body = (await res.json()) as { documents?: FsDoc[]; nextPageToken?: string };
    out.push(...(body.documents ?? []).map((d) => d.name));
    token = body.nextPageToken ?? '';
  } while (token);
  return out;
}

// parent(예: schools/abc) 아래 모음에서 문자열 칸이 value보다 작은 문서 이름을 찾는다.
export async function namesWhereLess(env: Env, parent: string, collection: string, field: string, value: string): Promise<string[]> {
  const res = await fetch(`${base(env)}/${parent}:runQuery`, {
    method: 'POST',
    headers: { ...(await authHeader(env)), 'content-type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: field }, op: 'LESS_THAN', value: { stringValue: value } } },
        select: { fields: [{ fieldPath: '__name__' }] },
      },
    }),
  });
  if (!res.ok) throw new Error(`찾기 실패: ${res.status}`);
  const rows = (await res.json()) as { document?: FsDoc }[];
  return rows.flatMap((r) => (r.document ? [r.document.name] : []));
}

// 전체 문서 이름(projects/.../documents/...)들을 묶음마다 400개씩 지운다.
export async function deleteNames(env: Env, names: string[]): Promise<void> {
  for (let i = 0; i < names.length; i += 400) {
    const res = await fetch(`${base(env)}:commit`, {
      method: 'POST',
      headers: { ...(await authHeader(env)), 'content-type': 'application/json' },
      body: JSON.stringify({ writes: names.slice(i, i + 400).map((n) => ({ delete: n })) }),
    });
    if (!res.ok) throw new Error(`지우기 실패: ${res.status}`);
  }
}
