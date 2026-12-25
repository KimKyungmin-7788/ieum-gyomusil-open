// 코드 요청이 들어오면 대표교사와 부관리자에게 이메일로 알린다.
// 받는 사람 주소는 서버에서 Firestore를 읽어 정하므로, 화면 쪽에서 아무 주소로나 메일을 보낼 수 없다.
import { json, type Env } from '../../server/env';
import { bool, getDoc, setFields, str, strList, time } from '../../server/firestore';

const ID = /^[A-Za-z0-9_]{1,64}$/;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = (await request.json().catch(() => ({}))) as { schoolId?: string; requestId?: string };
  const { schoolId, requestId } = body;
  if (!schoolId || !requestId || !ID.test(schoolId) || !ID.test(requestId)) return json({ error: 'bad request' }, 400);

  const reqPath = `schools/${schoolId}/codeRequests/${requestId}`;
  const req = await getDoc(env, reqPath);
  if (!req) return json({ error: 'not found' }, 404);
  if (bool(req, 'notified')) return json({ ok: true, skipped: true });
  if (Date.now() - time(req, 'createdAt') > 10 * 60 * 1000) return json({ error: 'expired' }, 400);

  const [school, roles] = await Promise.all([
    getDoc(env, `schools/${schoolId}`),
    getDoc(env, `schools/${schoolId}/admin/roles`),
  ]);
  const to = [str(roles, 'ownerEmail'), ...strList(roles, 'subAdminEmails')].filter(Boolean);
  const schoolName = str(school, 'name');
  const subject = `[이음 교무실] ${schoolName} 학교 코드 요청이 왔습니다`;
  const html = `<p>${escapeHtml(schoolName)}에 학교 코드 요청이 들어왔습니다.</p>
<ul>
<li>이름: ${escapeHtml(str(req, 'name'))}</li>
<li>부서: ${escapeHtml(str(req, 'dept'))}</li>
<li>자기소개: ${escapeHtml(str(req, 'intro'))}</li>
</ul>
<p>본인이 맞는지 확인한 뒤 교내 메신저 등으로 코드를 직접 전달해 주세요. 요청은 앱의 관리 &gt; 코드 요청 알림함에서도 볼 수 있습니다.</p>
<p><a href="${escapeHtml(env.APP_URL ?? '')}">이음 교무실 열기</a></p>`;

  if (env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to, subject, html }),
    });
    if (!res.ok) return json({ error: '메일 발송 실패' }, 502);
  } else {
    // 메일 키가 없는 내 PC 시험 모드: 보낼 내용을 기록만 한다.
    console.log('[메일 시험 모드]', JSON.stringify({ to, subject }));
  }

  await setFields(env, reqPath, { notified: { booleanValue: true } });
  return json({ ok: true });
};
