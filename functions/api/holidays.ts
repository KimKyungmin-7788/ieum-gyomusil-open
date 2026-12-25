// 달력에 표시할 공휴일(명절, 국경일, 대체공휴일, 선거일 등). NEIS 학사일정 중 '공휴일'로 등록된 날만 가져온다.
import { json, type Env } from '../../server/env';

type Row = { AA_YMD: string; EVENT_NM: string; SBTR_DD_SC_NM?: string };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams;
  const office = p.get('office') ?? '';
  const school = p.get('school') ?? '';
  const from = p.get('from') ?? '';
  const to = p.get('to') ?? '';
  if (!/^[A-Z][0-9]{2}$/.test(office) || !/^[0-9]{7}$/.test(school) || !/^20[0-9]{6}$/.test(from) || !/^20[0-9]{6}$/.test(to)) {
    return json({ error: '학교 코드나 날짜가 올바르지 않습니다.' }, 400);
  }

  const url = new URL('https://open.neis.go.kr/hub/SchoolSchedule');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '1000');
  url.searchParams.set('ATPT_OFCDC_SC_CODE', office);
  url.searchParams.set('SD_SCHUL_CODE', school);
  url.searchParams.set('AA_FROM_YMD', from);
  url.searchParams.set('AA_TO_YMD', to);
  if (env.NEIS_API_KEY) url.searchParams.set('KEY', env.NEIS_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) return json({ error: 'NEIS에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }, 502);
  const data = (await res.json()) as { SchoolSchedule?: [unknown, { row?: Row[] }] };
  const rows = data.SchoolSchedule?.[1]?.row ?? [];

  const seen = new Set<string>();
  const items = rows
    .filter((r) => r.SBTR_DD_SC_NM === '공휴일' && r.EVENT_NM)
    .map((r) => ({ date: `${r.AA_YMD.slice(0, 4)}-${r.AA_YMD.slice(4, 6)}-${r.AA_YMD.slice(6, 8)}`, name: r.EVENT_NM.trim() }))
    .filter((r) => !seen.has(r.date + r.name) && seen.add(r.date + r.name));

  return new Response(JSON.stringify({ items }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=21600' },
  });
};
