// Firebase와 Cloudflare 도구를 부르는 도우미. 두 도구의 버전은 installer/package.json에 고정한다.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = (name) => dirname(require.resolve(`${name}/package.json`));
const FIREBASE = join(root('firebase-tools'), 'lib/bin/firebase.js');
const WRANGLER = join(root('wrangler'), 'bin/wrangler.js');

function run(tool, args, { cwd, account, input, show = false } = {}) {
  const env = { ...process.env, ...(account && { CLOUDFLARE_ACCOUNT_ID: account }) };
  return spawnSync(process.execPath, [tool, ...args], { cwd, env, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: show ? 'inherit' : [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
}
const fail = (what, text) => { throw new Error(`${what}\n${text.trim().slice(-1500)}`); };

// 화면에 보여 준 구글 계정으로만 일한다(폴더마다 다른 계정을 골라 둔 PC가 있다).
let google = '';
export const useGoogle = (email) => { google = email; };

/** firebase 명령을 돌려 결과(JSON)를 받는다. */
export function firebase(args, options) {
  const r = run(FIREBASE, [...args, '--json', '--non-interactive', ...(google ? ['--account', google] : [])], options);
  let body;
  try { body = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { /* 아래에서 멈춘다 */ }
  if (r.status !== 0 || body?.status !== 'success') fail(`Firebase 명령이 실패했습니다: ${args[0]}`, body?.error ?? r.stderr + r.stdout);
  return body.result;
}
export function wrangler(args, options) {
  const r = run(WRANGLER, args, options);
  if (r.status !== 0) fail(`Cloudflare 명령이 실패했습니다: ${args.slice(0, 3).join(' ')}`, r.stderr + r.stdout);
  return r.stdout;
}
export const wranglerJson = (args, options) => JSON.parse(wrangler([...args, '--json'], options));

/** 로그인 창처럼 화면과 입력이 필요한 명령 */
// --reauth로 부르면 Gemini 사용과 사용 정보 수집을 묻지 않고 둘 다 꺼진 채로 로그인한다.
export const googleLogin = () => run(FIREBASE, ['login', '--reauth', '--interactive'], { show: true });
export function logout() {
  run(FIREBASE, ['logout'], { show: true });
  run(WRANGLER, ['logout'], { show: true });
}
export const wranglerShow = (args, options) => run(WRANGLER, args, { ...options, show: true }).status === 0;

/** 로그인한 구글 계정의 이메일. 로그인하지 않았으면 빈 글자(이때 도구는 목록을 아예 주지 않는다). */
export const firebaseUser = () => firebase(['login:list'])?.[0]?.user?.email ?? '';

export function cloudflareAccounts() {
  const r = run(WRANGLER, ['whoami', '--json']);
  try { const me = JSON.parse(r.stdout); return me.loggedIn ? me.accounts : []; } catch { return []; }
}

// 아래 두 가지는 정식 명령이 없어 firebase-tools 안의 기능을 쓴다. 그래서 도구 버전을 고정한다.
async function inside(projectId, file) {
  const lib = join(root('firebase-tools'), 'lib');
  const account = require(join(lib, 'auth.js')).getAllAccounts().find((a) => a.user.email === google);
  await require(join(lib, 'requireAuth.js')).requireAuth({ ...account, project: projectId });
  return require(join(lib, file));
}

/** 새 프로젝트에 꺼져 있는 구글 기능을 켜고 켜질 때까지 기다린다. */
export async function enableApi(projectId, api) {
  await (await inside(projectId, 'ensureApiEnabled.js')).ensure(projectId, `https://${api}`, 'ieum', true);
}

/** 로그인을 허용할 주소에 학교 주소를 더한다. */
export async function allowDomain(projectId, domain) {
  const { getAuthDomains, updateAuthDomains } = await inside(projectId, 'gcp/auth.js');
  const now = (await getAuthDomains(projectId)) ?? [];
  if (!now.includes(domain)) await updateAuthDomains(projectId, [...now, domain]);
  if (!(await getAuthDomains(projectId)).includes(domain)) throw new Error('로그인 허용 주소를 넣지 못했습니다.');
}
