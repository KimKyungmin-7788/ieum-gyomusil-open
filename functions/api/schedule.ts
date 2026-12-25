// NEIS 학사일정 불러오기 (홈 D-day 카드). 화면은 학교 코드와 시작 날짜만 보내고, 인증키는 서버에서 붙인다.
import { json, type Env } from '../../server/env';

type Row = { AA_YMD: string; EVENT_NM: string; SBTR_DD_SC_NM?: string };
type Item = { date: string; end: string; name: string };

const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
const nextDay = (s: string) => ymd(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8) + 1)));

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams;
  const office = p.get('office') ?? '';
  const school = p.get('school') ?? '';
  const from = p.get('from') ?? '';
  if (!/^[A-Z][0-9]{2}$/.test(office) || !/^[0-9]{7}$/.test(school) || !/^20[0-9]{6}$/.test(from)) {
    return json({ error: '학교 코드나 날짜가 올바르지 않습니다.' }, 400);
  }
  // 오늘부터 180일 뒤까지
  const to = ymd(new Date(Date.UTC(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6, 8) + 180)));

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

  // 토요휴업일과 공휴일(성탄절, 설날 등)은 빼고, 같은 날 같은 행사는 하나로 합친다.
  const seen = new Set<string>();
  const days = rows
    .filter((r) => r.EVENT_NM && !r.EVENT_NM.includes('토요휴업일') && r.SBTR_DD_SC_NM !== '공휴일')
    .map((r) => ({ date: r.AA_YMD, name: r.EVENT_NM.trim() }))
    .filter((r) => !seen.has(r.date + r.name) && seen.add(r.date + r.name))
    .sort((a, b) => a.date.localeCompare(b.date));

  // 겨울방학처럼 며칠 이어지는 행사는 시작일 하나로 묶는다.
  const items: Item[] = [];
  const open = new Map<string, Item>();
  for (const d of days) {
    const run = open.get(d.name);
    if (run && nextDay(run.end) === d.date) {
      run.end = d.date;
      continue;
    }
    const item = { date: d.date, end: d.date, name: d.name };
    items.push(item);
    open.set(d.name, item);
  }

  return new Response(JSON.stringify({ items: items.slice(0, 8) }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
};
