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
  ['급식', meal, `${at}&date=20261228`, { meal: null }],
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

it('설치 도구는 틀린 인증키만 막는다', async () => {
  const get = (body: unknown) => async () => { if (body instanceof Error) throw body; return Response.json(body); };
  expect(await wrongKey('k', get(result('ERROR-290')))).toBe(true);
  expect(await wrongKey('k', get({ schoolInfo: [] }))).toBe(false);
  expect(await wrongKey('k', get(new Error('끊김')))).toBe(false);
});
