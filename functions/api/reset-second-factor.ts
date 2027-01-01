// 휴대전화를 잃어버린 교직원의 2차 인증 등록을 지운다. 지우면 다음에 로그인할 때 새로 등록한다.
// 그 학교 대표교사와 부관리자만, 그 학교에 신청했거나 승인받은 계정에만 쓸 수 있다. 관리자 계정은 지우지 못한다.
import { json, type Env } from '../../server/env';
import { base, clearSecondFactor, getDoc, str } from '../../server/firestore';

const ID = /^[A-Za-z0-9_]{1,64}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { schoolId, kind, uid } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof schoolId !== 'string' || typeof uid !== 'string' || !ID.test(schoolId) || !ID.test(uid) || (kind !== 'members' && kind !== 'repairers')) return json({ error: 'bad request' }, 400);
  // 부른 사람의 로그인으로 관리자만 볼 수 있는 학교 코드를 읽어 본다. 2차 인증을 마쳤는지도 보안 규칙이 함께 본다.
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return json({ error: 'login' }, 401);
  const mine = await fetch(`${base(env)}/schools/${schoolId}/private/code`, { headers: { authorization } }).catch(() => null);
  if (!mine?.ok) return json({ error: 'login' }, !mine || mine.status >= 500 ? 503 : 403);

  const email = str(await getDoc(env, `schools/${schoolId}/${kind}/${uid}`), 'email');
  if (!email) return json({ error: 'not found' }, 404);
  // 다른 학교의 대표교사가 이 학교에 신청해 둔 경우에도 이 학교에서는 지우지 못한다
  if (await getDoc(env, `adminIndex/${encodeURIComponent(email.toLowerCase())}`)) return json({ error: 'admin' }, 403);
  await clearSecondFactor(env, uid);
  return json({ ok: true });
};
