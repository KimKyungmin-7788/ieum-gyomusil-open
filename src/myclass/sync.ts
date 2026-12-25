// 기기의 사본과 계정(서버)을 맞춘다. 학생 명단은 다루지 않는다. 별도 사이트는 cloud가 없어 아무 일도 하지 않는다.
import { findNames } from './ai';
import { merge, partOf, type Board } from './board';
import { initialPlan, type Plan } from './plan';
import { fitLevels, initialSetup, newId, sharedOf, type Setup, type SharedSetup } from './setup';
import type { Meta } from './store';

export interface CloudDoc { data: string; rev: number }
/** base: 내가 알고 있는 서버 번호(없으면 0). 그사이 서버가 바뀌었으면 아무것도 하지 않고 false */
export interface Cloud {
  read(): Promise<Map<string, CloudDoc>>;
  write(id: string, data: string, base: number): Promise<boolean>;
  remove(id: string, base: number): Promise<boolean>;
  clear(): Promise<void>;
}
/** 학급 설정 문서의 이름 (계획의 id와 겹치지 않는다) */
export const SETUP = 'setup';

/** 수업 블록 문서의 이름: 'board:2026-10-2' (10월 11~20일) */
export const BOARD = 'board:';
/** 문서 하나에 담을 수 있는 글자 수 (firestore.rules의 validSave와 같다) */
const MAX = 300_000;
const partIn = (board: Board, id: string): Board => Object.fromEntries(Object.entries(board).filter(([k]) => BOARD + partOf(k) === id));

/** 맞추기가 읽고 고치는 이 기기의 자료 */
export interface Local {
  plans(): Plan[];
  setup(): Setup;
  board(): Board;
  /** 화면과 브라우저 저장소를 함께 바꾼다. 화면은 부르는 즉시 바뀌어야 한다. */
  putPlans(plans: Plan[]): Promise<unknown>;
  dropPlan(id: string): Promise<unknown>;
  putSetup(setup: Setup): Promise<unknown>;
  putBoard(board: Board): Promise<unknown>;
  putMeta(m: Meta): Promise<unknown>;
  dropMeta(id: string): Promise<unknown>;
  /** 양쪽에서 고친 계획: 이 기기 것을 copy라는 새 계획으로 남겼다 */
  copied(id: string, copy: string): void;
}

// ── 견주기 ──
/** 보기 상태와 고친 때는 내용이 아니므로 견주지 않는다 */
const VIEW = ['updatedAt', 'editing', 'semester'];
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v);
export const contentOf = (v: Plan | SharedSetup | Board) => JSON.stringify(sorted(Object.fromEntries(Object.entries(v).filter(([k]) => !VIEW.includes(k)))));
export const hashOf = async (v: Plan | SharedSetup | Board) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contentOf(v))))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** 사람이 쓴 글만 이어 붙인다 */
const wordsOf = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v).map(wordsOf).join('\n') : '');

/** 양쪽의 교과서 단원을 모은다. 같은 단원을 양쪽에서 고쳤으면 나중에 고친 계획의 것 */
const booksOf = (mine: Plan, theirs: Plan) => {
  const [late, early] = mine.updatedAt >= theirs.updatedAt ? [mine, theirs] : [theirs, mine];
  const all = [...(late.books ?? []), ...(early.books ?? []).filter((b) => !late.books?.some((x) => x.id === b.id))];
  return all.length ? all : undefined;
};

interface Mine { value: Plan | SharedSetup; content: string; hash: string }
interface Theirs { data: string; rev: number; hash: string }
export interface Result { blocked: Record<string, string[]>; clash: Theirs | null; again: boolean; /** 너무 길어 보내지 못한 수업 블록 문서 */ big: string[] }

const readPlan = (id: string, data: string): Plan => ({ ...initialPlan(), ...JSON.parse(data), id });
const readSetup = (data: string): SharedSetup => sharedOf({ ...initialSetup(), ...JSON.parse(data) });

/** 한 번 맞춘다. full이면 서버를 모두 읽고, 아니면 이 기기에서 바뀐 것만 보낸다(읽는 횟수를 아낀다).
 * again이 true면 그사이 어느 쪽이 바뀐 것이라 full로 다시 불러야 한다. */
export const syncOnce = async (cloud: Cloud, local: Local, meta: Map<string, Meta>, full: boolean): Promise<Result> => {
  const out: Result = { blocked: {}, clash: null, again: false, big: [] };
  const names = local.setup().students.map((s) => s.name);

  const mine = new Map<string, Mine>();
  for (const p of local.plans()) if (p.subject) mine.set(p.id, { value: p, content: contentOf(p), hash: await hashOf(p) });
  const shared = sharedOf(local.setup());
  // 아직 손대지 않은 기본 설정은 없는 것으로 본다
  if (meta.get(SETUP)?.rev || contentOf(shared) !== contentOf(sharedOf(initialSetup()))) mine.set(SETUP, { value: shared, content: contentOf(shared), hash: await hashOf(shared) });

  const server = new Map<string, Theirs>();
  const docs = full ? await cloud.read() : null;
  if (docs) {
    for (const [id, d] of docs) if (!id.startsWith(BOARD)) server.set(id, { data: d.data, rev: d.rev, hash: await hashOf(id === SETUP ? readSetup(d.data) : readPlan(id, d.data)) });
  } else for (const m of meta.values()) if (m.rev && !m.id.startsWith(BOARD)) server.set(m.id, { data: '', rev: m.rev, hash: m.hash });

  const remember = async (id: string, rev: number, hash: string) => { const m = { ...meta.get(id), id, rev, hash }; meta.set(id, m); await local.putMeta(m); };
  const forget = async (id: string) => { meta.delete(id); await local.dropMeta(id); };
  const now = (id: string) => {
    if (id === SETUP) return contentOf(sharedOf(local.setup()));
    const p = local.plans().find((x) => x.id === id);
    return p && contentOf(p);
  };

  for (const id of new Set([...mine.keys(), ...server.keys(), ...meta.keys()])) {
    if (id.startsWith(BOARD)) continue;
    const l = mine.get(id), s = server.get(id), m = meta.get(id)?.rev ? meta.get(id) : undefined;
    /** 맞추는 동안 사용자가 고쳤으면 건드리지 않고 다음에 다시 본다 */
    const touched = () => { const t = now(id) !== (l?.content ?? (id === SETUP ? contentOf(shared) : undefined)); if (t) out.again = true; return t; };
    const take = async (t: Theirs) => {
      if (touched()) return;
      if (id === SETUP) {
        const next = readSetup(t.data);
        await local.putSetup({ ...next, students: fitLevels(local.setup().students, next.levelDefs) });
      } else {
        const cur = local.plans().find((p) => p.id === id);
        await local.putPlans([{ ...readPlan(id, t.data), ...(cur && { editing: cur.editing, semester: cur.semester }) }]);
      }
      await remember(id, t.rev, t.hash);
    };
    const send = async (x: Mine) => {
      const found = findNames(wordsOf(x.value), names).filter((n) => !meta.get(id)?.ok?.includes(n));
      if (found.length) { out.blocked[id] = found; return; }
      const base = s?.rev ?? 0;
      if (await cloud.write(id, JSON.stringify(x.value), base)) await remember(id, base + 1, x.hash);
      else out.again = true;
    };

    // 교과를 다시 고르는 중인 계획은 고를 때까지 그대로 둔다
    if (!l && local.plans().some((p) => p.id === id)) continue;
    if (!l) {
      if (!s) await forget(id);
      else if (!m || m.hash !== s.hash) await take(s);
      // 맞춘 적이 있는데 이 기기에 없으면 여기서 지운 것이다
      else if (await cloud.remove(id, s.rev)) await forget(id);
      else out.again = true;
    } else if (!s) {
      if (m && m.hash === l.hash) {
        // 다른 기기에서 지웠다
        if (touched()) continue;
        if (id === SETUP) await local.putSetup({ ...initialSetup(), students: local.setup().students });
        else await local.dropPlan(id);
        await forget(id);
      } else await send(l);
    } else if (l.hash === s.hash) {
      if (m?.hash !== s.hash || m.rev !== s.rev) await remember(id, s.rev, s.hash);
    } else if (m?.hash === l.hash) await take(s);
    else if (m?.hash === s.hash) await send(l);
    else if (id === SETUP) out.clash = s;
    else {
      const cur = local.plans().find((p) => p.id === id);
      if (!cur) { out.again = true; continue; }
      // 단원은 수업 블록이 가리키므로 사본으로 갈라놓지 않고 합친다. 단원 말고는 같으면 사본도 필요 없다.
      const theirs = readPlan(id, s.data), next: Plan = { ...theirs, books: booksOf(cur, theirs), editing: cur.editing, semester: cur.semester };
      const copy: Plan | null = contentOf({ ...cur, books: undefined }) === contentOf({ ...theirs, books: undefined }) ? null : { ...cur, id: newId(), createdAt: Date.now() };
      const saved = local.putPlans(copy ? [copy, next] : [next]);
      if (copy) local.copied(id, copy.id);
      await saved;
      await remember(id, s.rev, s.hash);
      out.again = true; // 새로 남긴 계획도 이어서 보낸다
    }
  }

  // 수업 블록: 양쪽에서 고쳤으면 칸마다 합친다. 고르거나 사본을 남길 일이 없다.
  const parts = new Map([...(docs ?? [])].filter(([id]) => id.startsWith(BOARD)).map(([id, d]) => [id, JSON.parse(d.data) as Board]));
  if (docs) for (const m of [...meta.values()]) {
    if (!m.id.startsWith(BOARD) || !m.rev || parts.has(m.id)) continue;
    // 다른 컴퓨터에서 계정 자료를 지웠다. 그사이 고친 칸이 있으면 지우지 않고 새로 보낸다.
    const mine = partIn(local.board(), m.id);
    const same = (await hashOf(mine)) === m.hash && contentOf(partIn(local.board(), m.id)) === contentOf(mine);
    if (same) await local.putBoard(Object.fromEntries(Object.entries(local.board()).filter(([k]) => BOARD + partOf(k) !== m.id)));
    await forget(m.id);
  }
  if (parts.size) {
    const all = merge(local.board(), Object.assign({}, ...parts.values()));
    if (contentOf(all) !== contentOf(local.board())) await local.putBoard(all);
  }
  // 보내는 동안 고친 것은 다음 차례에 보낸다
  const board = local.board();
  // 이름이 아니라고 한 낱말은 어느 날짜에서든 이름이 아니다
  const ok = new Set([...meta.values()].flatMap((m) => (m.id.startsWith(BOARD) ? m.ok ?? [] : [])));
  for (const id of new Set([...Object.keys(board).map((k) => BOARD + partOf(k)), ...parts.keys()])) {
    const m = meta.get(id), next = partIn(board, id), hash = await hashOf(next), theirs = parts.get(id), rev = docs?.get(id)?.rev ?? 0;
    if (docs ? theirs && (await hashOf(theirs)) === hash : m?.rev && m.hash === hash) {
      if (docs && (m?.hash !== hash || m.rev !== rev)) await remember(id, rev, hash);
      continue;
    }
    const found = findNames(wordsOf(Object.values(next).map((c) => c.b && { ...c.b, id: '' })), names).filter((n) => !ok.has(n));
    if (found.length) { out.blocked[id] = found; continue; }
    const data = JSON.stringify(next);
    if (data.length > MAX) { out.big.push(id); continue; }
    const base = docs ? rev : m?.rev ?? 0;
    if (await cloud.write(id, data, base)) await remember(id, base + 1, hash);
    else out.again = true;
  }
  return out;
};
