// 설치 화면 서버 시험. 실제 학교나 계정에는 붙지 않는다.
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

const temp = mkdtempSync(join(tmpdir(), 'ieum-screen-'));
process.env.IEUM_RELEASES = temp;
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
const { startScreen } = await import('../installer/screen.mjs');
let screen: { url: string; close(): void; busy(): boolean }, base = '', secret = '';
beforeAll(async () => {
  screen = await startScreen();
  [base, secret] = screen.url.split('/#');
});
afterAll(() => { screen.close(); rmSync(temp, { recursive: true, force: true }); });

// fetch는 host를 바꿀 수 없어 http로 부른다.
const send = (path: string, headers: Record<string, string> = {}, body = '{}', method = 'POST') =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    const { hostname, port } = new URL(base);
    const req = request({ hostname, port, path, method, headers }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; }).on('end', () => done({ status: res.statusCode ?? 0, text }));
    });
    req.on('error', fail).end(method === 'POST' ? body : undefined);
  });
const call = async (name: string, body: unknown = {}) => {
  const res = await send(`/api/${name}`, { 'x-ieum': secret }, JSON.stringify(body));
  return { status: res.status, data: JSON.parse(res.text) };
};

it('이 PC의 화면만 부를 수 있다', async () => {
  expect(new URL(base).hostname).toBe('127.0.0.1');
  expect((await send('/', {}, '', 'GET')).text).toContain('이음 교무실 설치');
  expect((await send('/api/state')).status).toBe(403);
  expect((await send('/api/state', { 'x-ieum': 'x'.repeat(secret.length) })).status).toBe(403);
  expect((await send('/api/state', { 'x-ieum': secret, origin: 'https://evil.test' })).status).toBe(403);
  expect((await send('/api/state', { 'x-ieum': secret, host: 'evil.test' })).status).toBe(403);
  expect((await send('/../ieum.mjs', {}, '', 'GET')).status).toBe(404);
  expect((await call('state')).status).toBe(200);
});

it('정해진 일만 하고, 실패하면 까닭을 알린다', async () => {
  expect((await call('start', { name: 'constructor', address: 'x' })).status).toBe(400);
  expect((await call('start', { name: 'update' })).status).toBe(400);
  expect((await call('start', { name: 'status', address: '없는 주소' })).status).toBe(200);
  await expect.poll(async () => (await call('state')).data.job.end, { timeout: 20_000 }).toBe('failed');
  expect((await call('state')).data.job.lines.at(-1)).toEqual({ type: 'fail', text: '학교 주소를 열지 못했습니다. 주소와 인터넷 연결을 확인해 주세요.' });
  await call('clear');
  expect((await call('state')).data.job).toBeNull();
}, 25_000);

it('물음에서 그만두면 도구가 꺼지고 다음 일을 할 수 있다', async () => {
  await call('start', { name: 'account' });
  await expect.poll(async () => (await call('state')).data.job.question?.kind, { timeout: 20_000 }).toBe('confirm');
  expect((await call('start', { name: 'account' })).status).toBe(400);
  expect((await call('quit')).status).toBe(400);
  await call('stop');
  await expect.poll(() => screen.busy(), { timeout: 10_000 }).toBe(false);
  expect((await call('state')).data.job).toMatchObject({ end: 'stopped', question: null });
}, 35_000);
