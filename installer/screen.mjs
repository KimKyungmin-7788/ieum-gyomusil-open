// 설치 화면. 이 PC 안에서만 열리는 작은 서버(127.0.0.1)를 띄우고 인터넷 창으로 보여 준다.
import { fork, spawn, spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALONE, commands, compare, HOME, newest, readSite, SCHOOLS } from './ieum.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const FONTS = join(here, '../public/fonts');
const FILES = {
  '/': [join(here, 'ui/index.html'), 'text/html; charset=utf-8'],
  '/ui.css': [join(here, 'ui/ui.css'), 'text/css; charset=utf-8'],
  '/ui.js': [join(here, 'ui/ui.js'), 'text/javascript; charset=utf-8'],
  '/fonts/R.otf': [join(FONTS, 'HakgyoansimBareondotumR.otf'), 'font/otf'],
  '/fonts/B.otf': [join(FONTS, 'HakgyoansimBareondotumB.otf'), 'font/otf'],
};
const HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

const stateFiles = () => (existsSync(SCHOOLS) ? readdirSync(SCHOOLS) : []).map((id) => ({ id, file: join(SCHOOLS, id, 'state.json') })).filter((s) => existsSync(s.file));
const schools = () => stateFiles().map(({ id, file }) => {
  const { done = false, siteUrl = '' } = JSON.parse(readFileSync(file, 'utf8'));
  return { id, done, siteUrl };
});
/** 다른 PC에서 설치한 학교를 목록에 넣는다. */
async function add(address) {
  const { project, config } = await readSite(address);
  const file = join(SCHOOLS, project, 'state.json');
  if (!existsSync(file)) {
    mkdirSync(join(SCHOOLS, project), { recursive: true });
    writeFileSync(file, JSON.stringify({ done: true, siteUrl: config.siteUrl }, null, 2));
  }
}
let latest;
async function look(siteUrl) {
  const { version, previous } = await readSite(siteUrl);
  // 깃허브 조회는 한 시간에 60번까지라 한 번 본 결과를 10분 동안 쓴다.
  if (!latest || Date.now() - latest.at > 600_000) latest = { at: Date.now(), version: await newest() };
  return { version, previous, next: compare(latest.version, version) > 0 ? latest.version : null };
}

let job = null, child = null, count = 0;
function start(name, address) {
  if (child) throw new Error('다른 일을 하는 중입니다.');
  if (!Object.hasOwn(commands, name) || !(ALONE.includes(name) || address)) throw new Error('할 수 없는 일입니다.');
  const mine = { id: ++count, name, address, phase: '', lines: [], question: null, end: null, result: null };
  job = mine;
  // 맥에서는 부른 도구까지 함께 멈출 수 있게 묶음으로 띄운다.
  const process_ = fork(join(here, 'job.mjs'), [name, address], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], detached: process.platform !== 'win32' });
  child = process_;
  const end = (state) => { mine.end ??= state; mine.question = null; if (child === process_) child = null; };
  process_.on('message', (m) => {
    if (m.type === 'phase') mine.phase = m.name;
    else if (m.type === 'finish') mine.result = m.result;
    else if (m.type === 'ask') mine.question = { id: ++count, ...m.question };
    else if (m.type === 'end') end(m.ok ? 'done' : mine.stopped ? 'stopped' : 'failed');
    else mine.lines.push({ type: mine.stopped ? 'say' : m.type, text: m.text });
  });
  process_.on('error', () => end('failed'));
  process_.on('exit', () => {
    if (!mine.end) mine.lines.push({ type: 'fail', text: '하던 일이 끝나지 않고 멈췄습니다. 다시 시도해 주세요.' });
    end('failed');
  });
}
function kill() {
  if (!child) return;
  // 도구가 띄운 도구까지 함께 끈다. 남으면 로그인 창이 쓰는 자리가 막힌다.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else try { process.kill(-child.pid, 'SIGTERM'); } catch { /* 이미 끝났다 */ }
}

const actions = {
  state: () => ({ job, schools: schools(), home: HOME }),
  look: ({ siteUrl }) => look(String(siteUrl)),
  add: ({ address }) => add(String(address)),
  start: ({ name, address = '' }) => start(String(name), String(address)),
  answer({ id, value }) {
    if (!child || job.question?.id !== id) return;
    job.question = null;
    if (value === false) job.stopped = true;
    child.send(value);
  },
  /** 물음에 답하기 전이나 로그인 창을 기다릴 때만 멈춘다. 올리는 도중에는 멈추지 않는다. */
  stop() {
    if (!child || !(job.question || /로그인 창/.test(job.lines.at(-1)?.text ?? ''))) return;
    job.end = 'stopped';
    job.question = null;
    kill();
  },
  clear() { if (!child) job = null; },
};

export function open(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore' }).on('error', () => {});
}

/** 설치 화면을 띄우고 주소와 끄는 방법을 돌려준다. */
export function startScreen(onQuit = () => {}) {
  const secret = randomBytes(24).toString('hex');
  const allowed = (given) => typeof given === 'string' && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  let host = '';
  const server = createServer(async (req, res) => {
    const send = (status, body, type = 'application/json; charset=utf-8') => { res.writeHead(status, { ...HEADERS, 'content-type': type }); res.end(body); };
    // 다른 사이트가 주소를 속여 부르는 것을 막는다.
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) return send(403, '{}');
    if (req.method === 'GET') return FILES[req.url] ? send(200, readFileSync(FILES[req.url][0]), FILES[req.url][1]) : send(404, '{}');
    if (req.method !== 'POST' || !allowed(req.headers['x-ieum'])) return send(403, '{}');
    const name = req.url.replace('/api/', '');
    if (name === 'quit') {
      if (child) return send(400, JSON.stringify({ error: '하던 일이 끝난 뒤에 꺼 주세요.' }));
      send(200, '{}');
      return onQuit();
    }
    if (!Object.hasOwn(actions, name)) return send(404, '{}');
    try {
      let text = '';
      for await (const part of req) { text += part; if (text.length > 20_000) throw new Error('너무 긴 내용입니다.'); }
      send(200, JSON.stringify((await actions[name](JSON.parse(text || '{}'))) ?? {}));
    } catch (e) { send(400, JSON.stringify({ error: e.message })); }
  });
  return new Promise((done, fail) => {
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      host = `127.0.0.1:${server.address().port}`;
      done({ url: `http://${host}/#${secret}`, busy: () => Boolean(child), close() { kill(); server.close(); server.closeAllConnections(); } });
    });
  });
}
