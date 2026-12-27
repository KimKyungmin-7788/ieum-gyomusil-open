// NEIS 학교 검색. 인증키는 Cloudflare 환경변수에만 있다.
import { json, type Env } from '../../server/env';
import { neisFail, neisRows } from '../../server/neis';

type NeisRow = {
  ATPT_OFCDC_SC_CODE: string;
  ATPT_OFCDC_SC_NM: string;
  SD_SCHUL_CODE: string;
  SCHUL_NM: string;
  SCHUL_KND_SC_NM: string;
  ORG_RDNMA?: string;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (q.length < 2 || q.length > 40) return json({ error: '학교 이름을 두 글자 이상 입력해 주세요.' }, 400);

  const url = new URL('https://open.neis.go.kr/hub/schoolInfo');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '30');
  url.searchParams.set('SCHUL_NM', q);
  if (env.NEIS_API_KEY) url.searchParams.set('KEY', env.NEIS_API_KEY);

  const rows = await neisRows<NeisRow>(url, 'schoolInfo');
  if (!rows) return neisFail();

  return json({
    schools: rows.map((r) => ({
      officeCode: r.ATPT_OFCDC_SC_CODE,
      officeName: r.ATPT_OFCDC_SC_NM,
      schoolCode: r.SD_SCHUL_CODE,
      name: r.SCHUL_NM,
      kind: r.SCHUL_KND_SC_NM,
      address: r.ORG_RDNMA ?? '',
    })),
  });
};
