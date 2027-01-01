// 자기 서버에 설치한 학교가 지금 열리는지, 학교를 개설했는지, 어떤 버전인지 알려 준다(운영자 화면의 학교 현황).
// 읽는 것은 그 학교 사이트에 이미 공개된 값뿐이다: /school.json과 학교 이름 목록(directory).
import { json, type Env } from '../../server/env';
import { base, str, type FsDoc } from '../../server/firestore';

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
type Site = { version?: string; config?: { siteUrl?: string; operatorName?: string; operatorEmail?: string; firebase?: { apiKey?: string; projectId?: string } } };
const isLike = (v: unknown, shape: RegExp): v is string => typeof v === 'string' && shape.test(v);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const host = new URL(request.url).searchParams.get('host') ?? '';
  if (!HOST.test(host)) return json({ error: 'bad request' }, 400);
  // 부른 사람의 로그인으로 운영자만 볼 수 있는 목록을 읽어 본다. 읽히면 운영자다.
  const authorization = request.headers.get('authorization') ?? '';
  const mine = await fetch(`${base(env)}/installs?pageSize=1`, { headers: { authorization } }).catch(() => null);
  if (!authorization || !mine) return json({ error: 'login' }, 401);
  if (!mine.ok) return json({ error: 'login' }, mine.status >= 500 ? 503 : 403);

  const read = async <T,>(url: string): Promise<T | null> => {
    try {
      const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      return r.ok ? await r.json<T>() : null;
    } catch {
      return null;
    }
  };
  const site = await read<Site>(`https://${host}/school.json?${Date.now()}`);
  const { apiKey, projectId } = site?.config?.firebase ?? {};
  // 학교 사이트의 답은 그 학교가 바꿀 수 있으므로 모양을 확인한다
  if (!isLike(site?.version, /^\d{1,4}\.\d{1,4}\.\d{1,4}$/) || !isLike(apiKey, /^[\w-]{10,80}$/) || !isLike(projectId, /^[a-z0-9-]{1,60}$/) || site?.config?.siteUrl !== `https://${host}`) return json({ ok: false });
  const list = await read<{ documents?: FsDoc[] }>(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/directory?pageSize=5&key=${encodeURIComponent(apiKey)}`);
  if (!list) return json({ ok: false });
  const schools = (list.documents ?? []).map((d) => ({ name: str(d, 'name'), usedOn: isLike(str(d, 'usedOn'), /^\d{4}-\d{2}-\d{2}$/) ? str(d, 'usedOn') : '' }));
  return json({
    ok: true,
    version: site.version!,
    apiKey,
    projectId,
    manager: `${site.config?.operatorName ?? ''} (${site.config?.operatorEmail ?? ''})`,
    name: schools.map((x) => x.name).join(', '),
    usedOn: schools.map((x) => x.usedOn).sort().at(-1) ?? '',
  });
};
