// 나이스가 오류로 답하면 '자료 없음'으로 보이지 않는지 본다. 실제 나이스에는 붙지 않는다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as holidays } from '../functions/api/holidays';
import { onRequestGet as meal } from '../functions/api/meal';
import { onRequestGet as schedule } from '../functions/api/schedule';
import { onRequestGet as schools } from '../functions/api/schools';
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
import { wrongKey } from '../installer/ieum.mjs';

const at = 'office=B10&school=1234567';
const APIS = [
  ['급식', meal, `${at}&date=20261228`, { meals: [], meal: null }],
  ['학사일정', schedule, `${at}&from=20261228`, { items: [] }],
  ['공휴일', holidays, `${at}&from=20261201&to=20261231`, { items: [] }],
  ['학교 검색', schools, 'q=하늘', { schools: [] }],
] as const;
const answer = (body: unknown) => vi.stubGlobal('fetch', async () => (body instanceof Error ? Promise.reject(body) : Response.json(body)));
const result = (CODE: string) => ({ RESULT: { CODE, MESSAGE: '' } });
afterEach(() => { vi.unstubAllGlobals(); });

describe.each(APIS)('%s', (_, api, query, empty) => {
  const call = () => api({ request: new Request(`https://haneul.test/api?${query}`), env: { NEIS_API_KEY: 'k' } } as unknown as Parameters<typeof api>[0]) as Promise<Response>;
  it('자료가 없으면 빈 채로 준다', async () => {
    answer(result('INFO-200'));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(empty);
  });
  it.each([['틀린 키', result('ERROR-290')], ['호출 한도', result('ERROR-337')], ['연결 끊김', new Error('끊김')]])('%s 오류를 알린다', async (_name, body) => {
    answer(body);
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get('cache-control')).toBeNull();
  });
});

it('공휴일 자료가 있으면 그대로 나온다', async () => {
  answer({ SchoolSchedule: [{}, { row: [{ AA_YMD: '20261225', EVENT_NM: '성탄절', SBTR_DD_SC_NM: '공휴일' }] }] });
  const res = await holidays({ request: new Request(`https://haneul.test/api?${APIS[2][2]}`), env: {} } as unknown as Parameters<typeof holidays>[0]) as Response;
  expect(await res.json()).toEqual({ items: [{ date: '2026-12-25', name: '성탄절' }] });
});

describe('급식 한 주', () => {
  const ask = async (query: string, env: object, row: object[] = []) => {
    let asked = new URLSearchParams();
    vi.stubGlobal('fetch', async (u: string) => { asked = new URL(u).searchParams; return Response.json({ mealServiceDietInfo: [{}, { row }] }); });
    const res = await meal({ request: new Request(`https://haneul.test/api?${at}&${query}`), env } as unknown as Parameters<typeof meal>[0]) as Response;
    return { status: res.status, asked, body: await res.json() as { meals: { date: string; dishes: string[] }[]; meal: { date: string } } };
  };
  const row = (MLSV_YMD: string, MMEAL_SC_CODE: string, DDISH_NM: string) => ({ MLSV_YMD, MMEAL_SC_CODE, DDISH_NM, CAL_INFO: '700 Kcal' });
  it('날마다 점심 하나를 날짜 순서로 준다', async () => {
    const { body, asked } = await ask('date=20261221&to=20261225', { NEIS_API_KEY: 'k' }, [row('20261222', '2', '기장밥<br/>깍두기 (9)'), row('20261221', '1', '아침죽'), row('20261221', '2', '점심밥'), row('20261223', '3', '저녁밥')]);
    expect(body.meals.map((m) => [m.date, m.dishes.join()])).toEqual([['20261221', '점심밥'], ['20261222', '기장밥,깍두기 (9)'], ['20261223', '저녁밥']]);
    expect(body.meal.date).toBe('20261221');
    expect([asked.get('MLSV_FROM_YMD'), asked.get('MLSV_TO_YMD'), asked.get('MMEAL_SC_CODE')]).toEqual(['20261221', '20261225', null]);
  });
  it('인증키가 없으면 한 주는 점심만 묻는다', async () => {
    expect((await ask('date=20261221&to=20261225', {})).asked.get('MMEAL_SC_CODE')).toBe('2');
    const one = (await ask('date=20261221', {})).asked;
    expect([one.get('MLSV_TO_YMD'), one.get('MMEAL_SC_CODE')]).toEqual(['20261221', null]);
  });
  it('끝 날짜가 틀리면 막는다', async () => {
    expect((await ask('date=20261221&to=abc', {})).status).toBe(400);
  });
});

it('설치 도구는 틀린 인증키만 막는다', async () => {
  const get = (body: unknown) => async () => { if (body instanceof Error) throw body; return Response.json(body); };
  expect(await wrongKey('k', get(result('ERROR-290')))).toBe(true);
  expect(await wrongKey('k', get({ schoolInfo: [] }))).toBe(false);
  expect(await wrongKey('k', get(new Error('끊김')))).toBe(false);
});
