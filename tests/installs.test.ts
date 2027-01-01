// 학교 현황: 주소 읽기, 상태 가르기, 서버 함수(운영자 확인과 학교 사이트 읽기)
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));
const { hostOf, isOlder, stateOf } = await import('../src/lib/installs');
const { onRequestGet } = await import('../functions/api/school-status');

afterEach(() => vi.unstubAllGlobals());

it('붙여 넣은 주소에서 사이트 이름만 남긴다', () => {
  expect(hostOf(' https://Haneul-School.pages.dev/enter?x=1 ')).toBe('haneul-school.pages.dev');
  expect(hostOf('haneul.pages.dev')).toBe('haneul.pages.dev');
  for (const bad of ['', '하늘학교', 'localhost', 'https://127.0.0.1', 'https://']) expect(hostOf(bad)).toBe('');
});

it('30일 안에 쓴 학교만 운영 중이다', () => {
  const now = new Date(2026, 11, 30);
  const s = (opened: boolean, usedOn: string, down = false) => stateOf({ opened, usedOn }, down, now);
  expect(s(true, '2026-11-30')).toBe('active');
  expect(s(true, '2026-11-29')).toBe('opened');
  expect(s(true, '')).toBe('opened');
  expect(s(false, '')).toBe('installed');
  expect(s(true, '2026-12-30', true)).toBe('down');
});

it('버전은 숫자로 견준다', () => {
  expect(isOlder('1.2.0', '1.3.0')).toBe(true);
  expect(isOlder('1.9.0', '1.10.0')).toBe(true);
  expect(isOlder('1.3.0', '1.3.0')).toBe(false);
  expect(isOlder('1.3.1', '1.3.0')).toBe(false);
});

const SITE = 'https://haneul.pages.dev';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const saved = (siteUrl = SITE) => ({ version: '1.3.0', project: 'haneul', config: { siteUrl, operatorName: '김하늘', operatorEmail: 'a@a.kr', firebase: { apiKey: 'AIza-key_1', projectId: 'haneul-1' } } });
/** 가짜 인터넷. 부른 주소를 모아 돌려준다 */
function web({ operator = true, site = json(saved()) as Response | null, directory = json({ documents: [{ name: 'd/1', fields: { name: { stringValue: '하늘학교' }, usedOn: { stringValue: '2026-12-29' } } }] }) as Response | null } = {}) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    const answer = url.includes('/installs?') ? json({}, operator ? 200 : 403) : url.startsWith(SITE) ? site : directory;
    if (!answer) throw new Error('끊김');
    return answer;
  });
  return urls;
}
const ask = async (host: string, token = 'Bearer t') => {
  const request = new Request(`https://x.kr/api/school-status?host=${host}`, { headers: token ? { authorization: token } : {} });
  const r = await onRequestGet({ request, env: { FIREBASE_PROJECT_ID: 'ours' } } as unknown as Parameters<typeof onRequestGet>[0]);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

it('운영자가 아니면 학교 사이트에 묻지 않는다', async () => {
  const urls = web({ operator: false });
  expect((await ask('haneul.pages.dev')).status).toBe(403);
  expect((await ask('haneul.pages.dev', '')).status).toBe(401);
  expect(urls.every((u) => u.includes('/installs?'))).toBe(true);
});

it('주소 모양이 아니면 아무 데도 묻지 않는다', async () => {
  const urls = web();
  for (const bad of ['', 'localhost', '127.0.0.1', 'a.kr/x', 'a.kr:8080', 'user@a.kr']) expect((await ask(encodeURIComponent(bad))).status).toBe(400);
  expect(urls).toEqual([]);
});

it('설치한 학교의 이름, 버전, 마지막으로 쓴 날을 준다', async () => {
  web();
  expect((await ask('haneul.pages.dev')).body).toEqual({ ok: true, version: '1.3.0', apiKey: 'AIza-key_1', projectId: 'haneul-1', manager: '김하늘 (a@a.kr)', name: '하늘학교', usedOn: '2026-12-29' });
  web({ directory: json({}) });
  expect((await ask('haneul.pages.dev')).body).toMatchObject({ ok: true, name: '', usedOn: '' });
});

it('응답이 없거나 다른 주소의 설정이면 확인되지 않은 것으로 답한다', async () => {
  for (const bad of [{ site: null }, { site: json({}, 404) }, { site: new Response('<!doctype html>') }, { site: json(saved('https://other.pages.dev')) }, { site: json({ ...saved(), version: 13 }) }, { site: json({ ...saved(), version: '1.3' }) }, { site: json({ ...saved(), config: { ...saved().config, firebase: { apiKey: 1, projectId: 'haneul-1' } } }) }, { directory: null }, { directory: json({}, 403) }]) {
    web(bad);
    expect((await ask('haneul.pages.dev')).body).toEqual({ ok: false });
  }
});
