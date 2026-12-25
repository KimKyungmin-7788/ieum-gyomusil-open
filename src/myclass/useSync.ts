// 언제 맞출지: 열 때, 고치고 3초 뒤, 창으로 돌아왔을 때, 인터넷이 다시 이어졌을 때
import { useEffect, useRef, useState } from 'react';
import type { Board } from './board';
import type { Plan } from './plan';
import { sharedOf, type Setup } from './setup';
import { deleteMeta, deletePlan, loadMeta, putBoard, putMeta, putPlan, putSetup, type Meta } from './store';
import { contentOf, hashOf, SETUP, syncOnce, type Cloud, type Result } from './sync';

const WAIT = 3000;
const RETRY = 30_000;
/** 창을 오갈 때마다 서버를 다 읽지 않도록 둔 간격 */
const REREAD = 20_000;

/** 아직 보내지 않은 것을 보낸다. 내교실에서 로그아웃하기 전에 부른다. */
export let flushSync: () => Promise<void> = async () => {};

export type SyncState = 'saving' | 'cloud' | 'local';
interface P {
  cloud?: Cloud; plans: Plan[] | null; setup: Setup | null; board: Board | null;
  setPlans: (p: Plan[]) => void; setSetup: (s: Setup) => void; setBoard: (b: Board) => void;
  copied: (id: string, copy: string) => void;
}

export function useSync({ cloud, plans, setup, board, setPlans, setSetup, setBoard, copied }: P) {
  const [state, setState] = useState<SyncState>('saving');
  const [blocked, setBlocked] = useState<Result['blocked']>({});
  const [big, setBig] = useState<string[]>([]);
  const [clash, setClash] = useState<Result['clash']>(null);
  const cur = useRef({ plans, setup, board, copied });
  cur.current = { plans, setup, board, copied };
  const engine = useRef<{ run: (full: boolean) => Promise<void>; meta: Map<string, Meta>; later: (full: boolean, ms: number) => void } | null>(null);
  const ready = !!cloud && !!plans && !!setup && !!board;

  useEffect(() => {
    if (!ready) return;
    let off = false, timer = 0, timerFull = false, lastFull = 0;
    let line: Promise<void> = Promise.resolve();
    const meta = new Map<string, Meta>();
    const loaded = loadMeta().then((ms) => ms.forEach((m) => meta.set(m.id, m)));
    const showPlans = (ps: Plan[]) => { cur.current.plans = ps; setPlans(ps); };
    const local = {
      plans: () => cur.current.plans!,
      setup: () => cur.current.setup!,
      board: () => cur.current.board!,
      putPlans: (ps: Plan[]) => {
        const next = [...cur.current.plans!];
        for (const p of ps) { const i = next.findIndex((x) => x.id === p.id); if (i < 0) next.push(p); else next[i] = p; }
        showPlans(next);
        return Promise.all(ps.map(putPlan));
      },
      dropPlan: (id: string) => { showPlans(cur.current.plans!.filter((p) => p.id !== id)); return deletePlan(id); },
      putSetup: (s: Setup) => { cur.current.setup = s; setSetup(s); return putSetup(s); },
      putBoard: (b: Board) => { cur.current.board = b; setBoard(b); return putBoard(b); },
      putMeta, dropMeta: deleteMeta,
      copied: (id: string, copy: string) => cur.current.copied(id, copy),
    };
    const later = (full: boolean, ms: number) => {
      clearTimeout(timer);
      timerFull ||= full;
      timer = window.setTimeout(() => { const f = timerFull; timerFull = false; run(f); }, ms);
    };
    /** 겹치지 않게 한 줄로 세운다 */
    const run = (full: boolean) => (line = line.then(async () => {
      if (off) return;
      try {
        await loaded;
        // 처음 한 번은 꼭 서버를 읽는다. 그사이 바뀐 것이 있으면 서버를 읽어 한 번 더 맞춘다.
        const r = await syncOnce(cloud, local, meta, full || !lastFull);
        if (full || !lastFull) lastFull = Date.now();
        const last = r.again ? await syncOnce(cloud, local, meta, true) : r;
        if (off) return;
        setBlocked(last.blocked); setClash(last.clash); setBig(last.big);
        setState('cloud');
        if (last.again) later(true, WAIT);
      } catch (e) {
        console.warn('계정에 저장하지 못함', e);
        if (off) return;
        setState('local'); later(true, RETRY);
      }
    }));
    engine.current = { run, meta, later };
    flushSync = () => { clearTimeout(timer); return run(false); };
    const back = () => { if (!document.hidden && Date.now() - lastFull > REREAD) run(true); };
    const online = () => run(true);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    run(true);
    return () => {
      off = true; clearTimeout(timer); engine.current = null; flushSync = async () => {};
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, [cloud, ready]);

  // 내용이 바뀌었을 때만 보낼 차례를 잡는다. 학생 명단이나 보기만 바뀐 것은 아니다.
  const content = ready ? JSON.stringify([plans.map(contentOf), contentOf(sharedOf(setup)), contentOf(board)]) : '';
  const seen = useRef('');
  useEffect(() => {
    if (!content) return;
    if (seen.current && seen.current !== content) { setState('saving'); engine.current?.later(false, WAIT); }
    seen.current = content;
  }, [content]);

  /** 이름이 아니라고 확인한 낱말은 다음부터 막지 않는다 */
  const allow = async (id: string) => {
    const { meta, run } = engine.current!;
    const m = meta.get(id) ?? { id, rev: 0, hash: '' };
    const next = { ...m, ok: [...new Set([...(m.ok ?? []), ...blocked[id]])] };
    meta.set(id, next); await putMeta(next); await run(false);
  };
  /** 양쪽에서 고친 학급 설정 가운데 하나를 고른다 */
  const choose = async (which: 'mine' | 'theirs') => {
    const { meta, run } = engine.current!, t = clash!;
    // 이 기기 것을 고르면 서버 것을 이미 본 셈으로, 계정 것을 고르면 이 기기 것이 그대로인 셈으로 적어 둔다
    const hash = which === 'mine' ? t.hash : await hashOf(sharedOf(cur.current.setup!));
    const next = { ...meta.get(SETUP), id: SETUP, rev: t.rev, hash };
    setClash(null);
    meta.set(SETUP, next); await putMeta(next); await run(true);
  };
  return { state, blocked, big, clash, allow, choose };
}
