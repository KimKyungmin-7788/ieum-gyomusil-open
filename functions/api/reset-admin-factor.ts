// 휴대전화를 잃어버린 대표교사나 부관리자의 2차 인증 등록을 지운다. 운영자만 쓴다.
// 운영자 본인의 등록은 여기서 지우지 못한다(scripts/reset-operator-factor.mjs).
import { json, type Env } from '../../server/env';
import { base, clearSecondFactor, getDoc, str, strList, uidOf } from '../../server/firestore';

const emailIn = (token: string) => {
  const bytes = Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return String((JSON.parse(new TextDecoder().decode(bytes)) as { email?: string }).email ?? '').toLowerCase();
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { schoolId, email } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof schoolId !== 'string' || !/^[A-Za-z0-9_]{1,64}$/.test(schoolId) || typeof email !== 'string' || !email || email.length > 200) return json({ error: 'bad request' }, 400);
  // 부른 사람의 로그인으로 운영자만 볼 수 있는 목록을 읽어 본다. 2차 인증을 마쳤는지도 보안 규칙이 함께 본다.
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return json({ error: 'login' }, 401);
  const mine = await fetch(`${base(env)}/installs?pageSize=1`, { headers: { authorization } }).catch(() => null);
  if (!mine?.ok) return json({ error: 'login' }, !mine || mine.status >= 500 ? 503 : 403);
  // 위에서 로그인 서버의 서명을 확인한 증표이므로 안의 이메일을 믿는다
  if (emailIn(authorization.slice(7)) === email.toLowerCase()) return json({ error: 'self' }, 403);

  const roles = await getDoc(env, `schools/${schoolId}/admin/roles`);
  if (![str(roles, 'ownerEmail'), ...strList(roles, 'subAdminEmails')].includes(email)) return json({ error: 'not found' }, 404);
  const uid = await uidOf(env, email);
  if (!uid) return json({ error: 'no account' }, 404);
  await clearSecondFactor(env, uid);
  return json({ ok: true });
};
