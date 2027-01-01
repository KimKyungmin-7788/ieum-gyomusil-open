// NEIS 급식(중식) 불러오기. 아침교실과 같은 방식: 화면은 학교 코드와 날짜(to를 주면 그날까지)만 보내고, 인증키는 서버에서 붙인다.
import { json, type Env } from '../../server/env';
import { neisFail, neisRows } from '../../server/neis';

type MealRow = { MLSV_YMD?: string; MMEAL_SC_CODE?: string; DDISH_NM?: string; CAL_INFO?: string };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams;
  const office = p.get('office') ?? '';
  const school = p.get('school') ?? '';
  const date = p.get('date') ?? '';
  const to = p.get('to') ?? date;
  if (!/^[A-Z][0-9]{2}$/.test(office) || !/^[0-9]{7}$/.test(school) || !/^20[0-9]{6}$/.test(date) || !/^20[0-9]{6}$/.test(to)) {
    return json({ error: '학교 코드나 날짜가 올바르지 않습니다.' }, 400);
  }

  const url = new URL('https://open.neis.go.kr/hub/mealServiceDietInfo');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '100');
  url.searchParams.set('ATPT_OFCDC_SC_CODE', office);
  url.searchParams.set('SD_SCHUL_CODE', school);
  url.searchParams.set('MLSV_FROM_YMD', date);
  url.searchParams.set('MLSV_TO_YMD', to);
  if (env.NEIS_API_KEY) url.searchParams.set('KEY', env.NEIS_API_KEY);
  // 인증키가 없으면 나이스가 다섯 줄까지만 준다. 한 주를 부를 때 조식·석식이 자리를 채우지 않게 점심만 묻는다.
  else if (to !== date) url.searchParams.set('MMEAL_SC_CODE', '2');

  const rows = await neisRows<MealRow>(url, 'mealServiceDietInfo');
  if (!rows) return neisFail();
  // 조식·석식이 있는 학교도 점심을 보여 준다. 중식(코드 2)이 없으면 그날 첫 끼니.
  const days = [...new Set(rows.map((r) => String(r.MLSV_YMD)))].sort();
  const meals = days.map((day) => {
    const list = rows.filter((r) => String(r.MLSV_YMD) === day);
    const lunch = list.find((r) => String(r.MMEAL_SC_CODE) === '2') ?? list[0];
    return { date: day, dishes: String(lunch.DDISH_NM ?? '').split(/<br\s*\/?>/i), kcal: lunch.CAL_INFO ?? '' };
  });

  // meal은 배포 전에 열어 둔 화면이 읽는다.
  return new Response(JSON.stringify({ meals, meal: meals[0] ?? null }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600' },
  });
};
