// 내교실 자료를 내 계정 자리(users/{uid})에 읽고 쓴다. 언제 무엇을 보낼지는 src/myclass/sync.ts가 정한다.
import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, writeBatch, type DocumentSnapshot } from 'firebase/firestore';
import { myClassDb as db } from '../firebase';
import { isPermissionDenied } from './format';
import { BOARD, SETUP, type Cloud, type CloudDoc } from '../myclass/sync';

const revOf = (d: DocumentSnapshot): number => (d.exists() ? d.data().rev : 0);

export function myClassCloud(uid: string): Cloud {
  const plans = collection(db, `users/${uid}/plans`);
  const boards = collection(db, `users/${uid}/board`);
  const setup = doc(db, `users/${uid}/settings/setup`);
  const ref = (id: string) => (id === SETUP ? setup : id.startsWith(BOARD) ? doc(boards, id.slice(BOARD.length)) : doc(plans, id));
  return {
    async read() {
      const [ps, bs, s] = await Promise.all([getDocsFromServer(plans), getDocsFromServer(boards), getDocFromServer(setup)]);
      const out = new Map(ps.docs.map((d) => [d.id, d.data() as CloudDoc]));
      bs.docs.forEach((d) => out.set(BOARD + d.id, d.data() as CloudDoc));
      if (s.exists()) out.set(SETUP, s.data() as CloudDoc);
      return out;
    },
    write: (id, data, base) =>
      runTransaction(db, async (tx) => {
        const now = await tx.get(ref(id));
        if (revOf(now) !== base) return false;
        tx.set(ref(id), { data, rev: base + 1, updatedAt: serverTimestamp() });
        return true;
      }).catch(async (e) => {
        // 읽고 쓰는 사이에 다른 컴퓨터가 먼저 저장하면 보안 규칙이 번호를 보고 막는다. 오류가 아니라 겹친 것이다.
        if (isPermissionDenied(e) && revOf(await getDocFromServer(ref(id))) !== base) return false;
        throw e;
      }),
    remove: (id, base) =>
      runTransaction(db, async (tx) => {
        const now = await tx.get(ref(id));
        if (now.exists() && now.data().rev !== base) return false;
        tx.delete(ref(id));
        return true;
      }),
    async clear() {
      const batch = writeBatch(db);
      for (const c of [plans, boards]) (await getDocsFromServer(c)).docs.forEach((d) => batch.delete(d.ref));
      batch.delete(setup);
      await batch.commit();
    },
  };
}
