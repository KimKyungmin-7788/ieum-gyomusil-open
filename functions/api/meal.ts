// NEIS 급식(중식) 불러오기. 아침교실과 같은 방식: 화면은 학교 코드와 날짜만 보내고, 인증키는 서버에서 붙인다.
import { json, type Env } from '../../server/env';

type MealRow = { MMEAL_SC_CODE?: string; DDISH_NM?: string; CAL_INFO?: string };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams;
  const office = p.get('office') ?? '';
  const school = p.get('school') ?? '';
  const date = p.get('date') ?? '';
  if (!/^[A-Z][0-9]{2}$/.test(office) || !/^[0-9]{7}$/.test(school) || !/^20[0-9]{6}$/.test(date)) {
    return json({ error: '학교 코드나 날짜가 올바르지 않습니다.' }, 400);
  }

  const url = new URL('https://open.neis.go.kr/hub/mealServiceDietInfo');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '5');
  url.searchParams.set('ATPT_OFCDC_SC_CODE', office);
  url.searchParams.set('SD_SCHUL_CODE', school);
  url.searchParams.set('MLSV_YMD', date);
  if (env.NEIS_API_KEY) url.searchParams.set('KEY', env.NEIS_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) return json({ error: 'NEIS에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }, 502);
  const data = (await res.json()) as { mealServiceDietInfo?: [unknown, { row?: MealRow[] }] };
  const rows = data.mealServiceDietInfo?.[1]?.row ?? [];
  // 조식·석식이 있는 학교도 점심을 보여 준다. 중식(코드 2)이 없으면 첫 끼니.
  const lunch = rows.find((r) => String(r.MMEAL_SC_CODE) === '2') ?? rows[0];

  return new Response(
    JSON.stringify({ meal: lunch ? { dishes: String(lunch.DDISH_NM ?? '').split(/<br\s*\/?>/i), kcal: lunch.CAL_INFO ?? '' } : null }),
    { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600' } },
  );
};
