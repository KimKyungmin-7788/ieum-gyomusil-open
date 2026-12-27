// NEIS 학사일정 한 학년도(3월~다음 해 2월)를 과정 하나만 골라 가져온다. 내교실의 '학사일정 가져오기'와 온라인교무실의 학사일정이 쓴다.
import { json, type Env } from '../../server/env';

type Row = { AA_YMD: string; EVENT_NM: string; SBTR_DD_SC_NM?: string };
type Reply = { SchoolSchedule?: [unknown, { row?: Row[] }]; RESULT?: { CODE?: string } };

const COURSES = ['초등학교', '중학교', '고등학교', '전공과'];
const FAIL = 'NEIS에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams;
  const office = p.get('office') ?? '';
  const school = p.get('school') ?? '';
  const year = p.get('year') ?? '';
  const course = p.get('course') ?? '';
  if (!/^[A-Z][0-9]{2}$/.test(office) || !/^[0-9]{7}$/.test(school) || !/^20[0-9]{2}$/.test(year) || !COURSES.includes(course)) {
    return json({ error: '학교 코드나 학년도, 과정이 올바르지 않습니다.' }, 400);
  }

  const url = new URL('https://open.neis.go.kr/hub/SchoolSchedule');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '1000');
  url.searchParams.set('ATPT_OFCDC_SC_CODE', office);
  url.searchParams.set('SD_SCHUL_CODE', school);
  url.searchParams.set('SCHUL_CRSE_SC_NM', course);
  url.searchParams.set('AA_FROM_YMD', `${year}0301`);
  url.searchParams.set('AA_TO_YMD', `${Number(year) + 1}0229`);
  if (env.NEIS_API_KEY) url.searchParams.set('KEY', env.NEIS_API_KEY);

  let data: Reply;
  try {
    const res = await fetch(url.toString());
    if (!res.ok) return json({ error: FAIL }, 502);
    data = (await res.json()) as Reply;
  } catch {
    return json({ error: FAIL }, 502);
  }
  // 자료가 없다는 답(INFO-200)과 인증키·호출 한도 같은 오류를 가린다.
  if (!data.SchoolSchedule && data.RESULT?.CODE !== 'INFO-200') return json({ error: FAIL }, 502);

  const seen = new Set<string>();
  const days = (data.SchoolSchedule?.[1]?.row ?? [])
    .filter((r) => r.EVENT_NM && !r.EVENT_NM.includes('토요휴업일'))
    .map((r) => ({ date: `${r.AA_YMD.slice(0, 4)}-${r.AA_YMD.slice(4, 6)}-${r.AA_YMD.slice(6, 8)}`, name: r.EVENT_NM.trim(), kind: r.SBTR_DD_SC_NM ?? '' }))
    .filter((d) => !seen.has(d.date + d.name + d.kind) && seen.add(d.date + d.name + d.kind))
    .sort((a, b) => a.date.localeCompare(b.date));

  return new Response(JSON.stringify({ days }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
};
