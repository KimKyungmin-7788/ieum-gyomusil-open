// 이음 교무실 설치 도구 (docs/INSTALLER-PLAN.md)
//   node installer/ieum.mjs install            새 학교 설치. 멈추면 다시 실행해 이어서 한다
//   node installer/ieum.mjs status <학교 주소>   올라간 버전과 새 버전
//   node installer/ieum.mjs update <학교 주소>   새 버전 올리기
//   node installer/ieum.mjs rollback <학교 주소> 바로 앞 버전으로 되돌리기
//   node installer/ieum.mjs repair <학교 주소>   지금 버전의 규칙과 화면을 다시 올리기(되돌리다 멈췄을 때)
//   node installer/ieum.mjs neis <학교 주소>     나이스 인증키를 넣거나 바꾸기
//   node installer/ieum.mjs admin <학교 주소>    관리자(운영자) 이름과 이메일 바꾸기
//   node installer/ieum.mjs account            이 컴퓨터에서 로그인한 계정 바꾸기
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, fillFiles } from '../scripts/fill-school.mjs';
import { readRelease, sha, unpackRelease } from '../scripts/release-files.mjs';
import { allowDomain, cloudflareAccounts, enableApi, firebase, firebaseUser, googleLogin, logout, useGoogle, wrangler, wranglerJson, wranglerShow } from './run.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const RELEASES = process.env.IEUM_RELEASES ?? join(here, '../releases');
export const HOME = 'https://github.com/KimKyungmin-7788/ieum-gyomusil-open';
// 배포 묶음 목록. 시험할 때는 IEUM_FEED로 바꾸고, IEUM_RELEASES만 주면 그 폴더의 묶음만 쓴다.
const FEED = process.env.IEUM_FEED ?? (process.env.IEUM_RELEASES ? '' : `${HOME.replace('github.com', 'api.github.com/repos')}/releases?per_page=100`);
export const SCHOOLS = join(here, 'schools');

class Stop extends Error {}
const ask = async (q) => {
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await io.question(`${q} `)).trim(); } finally { io.close(); }
};
const yes = async (q) => /^(네|예|y|yes)$/i.test(await ask(`${q} (네/아니요)`));
/** 묻고 알리는 방법. 여기 적힌 것은 번호 차림표용이고, 설치 화면은 job.mjs가 바꿔 끼운다. */
export const ui = {
  say: (s) => console.log(s),
  /** 지금 하는 일 한 줄 */
  step: (s) => console.log(s),
  fail: (s) => console.log(s),
  /** 설치가 어디까지 왔는지(화면에만 보인다) */
  phase() {},
  finish() {},
  confirm: (q) => yes(q),
  /** 여러 칸을 묻는다. 칸: {key, label, hint, pattern, error, options} */
  async form(title, fields) {
    const answer = {};
    for (const f of fields) {
      f.options?.forEach((o, i) => console.log(`${i + 1}. ${o.label}`));
      const text = await ask(`${f.label}${f.options ? ' 번호' : f.hint ? `(${f.hint})` : ''}:`);
      answer[f.key] = f.options ? f.options[Number(text) - 1]?.value : text;
    }
    return answer;
  },
  /** 나이스 인증키. true면 Cloudflare 도구가 보이지 않게 직접 묻는다. 빈 글자면 넣지 않는다. */
  async key(optional) {
    console.log('급식과 학사일정에는 나이스(NEIS) 인증키가 필요합니다. Cloudflare 도구가 물으면 키를 붙여넣고 Enter를 눌러 주세요. 이 도구는 키를 저장하지 않습니다.');
    return !optional || (await yes('인증키를 넣을까요?')) ? true : '';
  },
};
const say = (s) => ui.say(s), step = (s) => ui.step(s);
async function confirm(q, button) {
  if (!(await ui.confirm(q, button))) throw new Stop('멈췄습니다. 바뀐 것은 없습니다.');
}

// 버전과 학교 영문 이름의 모양
const VERSION = /^\d+\.\d+\.\d+$/;
const NAME = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
export const compare = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

/** 깃허브에 올라온 묶음: {버전: {url, digest}}. digest는 올릴 때 깃허브가 계산한 파일 지문이다. */
async function online() {
  if (!FEED) return {};
  const res = await fetch(FEED, { headers: { accept: 'application/vnd.github+json' } }).catch(() => null);
  if (res?.status === 403 || res?.status === 429) throw new Stop('깃허브가 잠시 조회를 막았습니다. 같은 인터넷을 여럿이 쓰면 생길 수 있습니다. 한 시간 뒤에 다시 해 주세요.');
  if (!res?.ok) throw new Stop('새 버전 목록을 받지 못했습니다. 인터넷 연결을 확인하고 잠시 뒤에 다시 해 주세요.');
  const found = {};
  for (const r of await res.json()) {
    const version = r.tag_name.replace(/^v/, ''), file = r.assets.find((a) => a.name === `ieum-${version}.json.gz`);
    if (VERSION.test(version) && file && !r.draft && !r.prerelease) found[version] = { url: file.browser_download_url, digest: file.digest };
  }
  return found;
}
export async function newest() {
  const here = existsSync(RELEASES) ? readdirSync(RELEASES).filter((v) => VERSION.test(v)) : [];
  const version = [...here, ...Object.keys(await online())].sort(compare).at(-1);
  if (!version) throw new Stop('배포 묶음이 없습니다.');
  return version;
}
/** 묶음을 준비해 읽는다. 이 컴퓨터에 없거나 망가졌으면 내려받는다. */
export async function getRelease(version) {
  const dir = join(RELEASES, version);
  if (existsSync(dir)) try { return readRelease(dir); } catch (e) { if (!FEED) throw e; }
  const file = (await online())[version];
  if (!file) throw new Stop(`${version} 묶음을 찾지 못했습니다.`);
  step(`${version} 묶음을 내려받습니다.`);
  const res = await fetch(file.url).catch(() => null);
  if (!res?.ok) throw new Stop('묶음을 내려받지 못했습니다. 잠시 뒤에 다시 해 주세요.');
  const data = Buffer.from(await res.arrayBuffer());
  if (file.digest !== `sha256:${sha(data)}`) throw new Stop('내려받은 파일이 깃허브에 올라온 것과 다릅니다. 올리지 않고 멈췄습니다.');
  unpackRelease(data, dir);
  return readRelease(dir);
}

/** 학교 사이트에 올라간 버전과 설정. 이 도구로 설치한 학교에만 있다. */
export async function readSite(address, get = fetch) {
  let url, res;
  try {
    url = new URL(/^https?:/.test(address) ? address : `https://${address}`);
    res = await get(`https://${url.host}/school.json?${Date.now()}`, { cache: 'no-store' });
  } catch { throw new Stop('학교 주소를 열지 못했습니다. 주소와 인터넷 연결을 확인해 주세요.'); }
  let site;
  try { site = await res.json(); check(site.config); if (!VERSION.test(site.version) || !(site.previous === null || VERSION.test(site.previous)) || !NAME.test(site.project)) throw 0; } catch { throw new Stop('이 도구로 설치한 학교 주소가 아닙니다. 주소를 확인해 주세요.'); }
  if (site.config.siteUrl !== `https://${url.host}`) throw new Stop('주소와 학교 설정이 서로 다릅니다.');
  return site;
}

/** 새 프로젝트는 권한과 기능이 켜지는 데 몇 분 걸린다. 권한 오류(403)면 15초 간격으로 5분까지 다시 한다. */
async function patient(work) {
  for (let i = 0; ; i++) {
    try { return await work(); } catch (e) {
      if (i >= 20 || !/403|permission|SERVICE_DISABLED|has not been used/i.test(e.message)) throw e;
      if (i === 0) say('구글 쪽 준비를 기다립니다. 몇 분 걸릴 수 있습니다.');
      await new Promise((r) => setTimeout(r, 15_000));
    }
  }
}

async function login() {
  step('로그인한 계정을 확인합니다.');
  if (!firebaseUser()) { step('구글 로그인 창을 엽니다. 학교에서 쓸 구글 계정으로 로그인해 주세요.'); googleLogin(); }
  if (!cloudflareAccounts().length) { step('Cloudflare 로그인 창을 엽니다. 로그인한 뒤 허용(Allow)을 눌러 주세요.'); wranglerShow(['login']); }
  const google = firebaseUser(), accounts = cloudflareAccounts();
  if (!google || !accounts.length) throw new Stop('로그인을 마치지 못했습니다. 다시 실행해 주세요.');
  useGoogle(google);
  return { google, accounts };
}

/** 학교 값을 채운 파일을 만든다. school.json은 다음 업데이트 때 읽는다. */
export function prepare(config, cloudflare, version, previous, work) {
  const dir = join(RELEASES, version);
  const release = readRelease(dir);
  rmSync(work, { recursive: true, force: true });
  fillFiles(config, { base: join(dir, 'web'), rules: join(dir, 'firestore.rules'), web: join(work, 'web'), ruleDir: join(work, 'rules') });
  writeFileSync(join(work, 'web/school.json'), JSON.stringify({ version, previous, project: cloudflare.project, config }));
  writeFileSync(join(work, 'wrangler.toml'), `name = "${cloudflare.project}"\npages_build_output_dir = "web"\ncompatibility_date = "${release.compatibilityDate}"\n`);
}
const pushRules = (config, work) => {
  step('보안 규칙을 올립니다.');
  firebase(['deploy', '--only', 'firestore:rules', '--config', join(work, 'rules/firebase.json'), '--project', config.firebase.projectId]);
};
const pushWeb = (cloudflare, work) => {
  step('화면을 올립니다.');
  wrangler(['pages', 'deploy', 'web', '--project-name', cloudflare.project, '--branch', 'main', '--commit-dirty=true'], { cwd: work, account: cloudflare.account });
};
async function waitFor(config, version) {
  step('올린 화면이 열리는지 확인합니다.');
  for (let i = 0; i < 24; i++) {
    try { if ((await readSite(config.siteUrl)).version === version) return true; } catch { /* 새 주소는 열리기까지 시간이 걸린다 */ }
    await new Promise((r) => setTimeout(r, 5000));
  }
  say("올렸지만 새 화면이 아직 보이지 않습니다. 몇 분 뒤에 '지금 버전 보기'(status)로 확인해 주세요.");
  return false;
}

async function askAdmin(title, now = {}, more = []) {
  const answer = await ui.form(title, [
    { key: 'operatorName', label: '관리자 이름', hint: '처리방침과 약관에 나옵니다', error: '이름을 적어 주세요.', value: now.operatorName },
    { key: 'operatorEmail', label: '관리자 구글 이메일', hint: '학교를 개설할 계정. 처리방침과 약관에 나옵니다', pattern: '\\s*[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}\\s*', error: '이메일을 확인해 주세요.', value: now.operatorEmail },
    ...more,
  ]);
  const operatorName = answer.operatorName.trim(), operatorEmail = answer.operatorEmail.trim().toLowerCase();
  if (!operatorName || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(operatorEmail)) throw new Stop('이름과 이메일을 확인해 주세요.');
  return { ...answer, operatorName, operatorEmail };
}

/** @param {string} [again] 이어서 설치할 학교 영문 이름 */
async function install(again) {
  ui.phase('계정 연결');
  const { google, accounts } = await login();
  say(`구글 계정: ${google}`);
  ui.phase('학교 정보');
  const id = again || (await ui.form('학교 주소', [{ key: 'id', label: '학교 영문 이름', hint: '주소에 들어갑니다. 예: haneul-school', pattern: '[a-z][a-z0-9\\-]{4,28}[a-z0-9]', error: '영어 소문자로 시작해 소문자, 숫자, -로 6~30자를 적어 주세요.' }])).id;
  if (!NAME.test(id)) throw new Stop('영어 소문자로 시작해 소문자, 숫자, -로 6~30자를 적어 주세요.');

  // 어디까지 했는지 적어 두고, 다시 실행하면 이어서 한다. 비밀값은 적지 않는다.
  const folder = join(SCHOOLS, id), file = join(folder, 'state.json');
  mkdirSync(folder, { recursive: true });
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const save = (more) => { Object.assign(state, more); writeFileSync(file, JSON.stringify(state, null, 2)); };
  if (state.done) throw new Stop(`이미 설치한 학교입니다: ${state.siteUrl}\n새 버전은 업데이트로 올려 주세요.`);
  if (state.google && state.google !== google) throw new Stop(`처음에 ${state.google} 계정으로 시작했습니다. '계정 바꾸기'(account)로 그 계정에 로그인해 주세요.`);

  // 키는 저장하지 않으므로, 넣기 전에 멈췄으면 이어 할 때 다시 묻는다.
  let key;
  if (!state.operatorEmail) {
    const several = accounts.length > 1 ? [{ key: 'account', label: 'Cloudflare 계정', options: accounts.map((a) => ({ value: a.id, label: a.name })) }] : [];
    const { operatorName, operatorEmail, account = several.length ? '' : accounts[0].id } = await askAdmin('관리자', {}, several);
    if (!accounts.some((a) => a.id === account)) throw new Stop('Cloudflare 계정 번호를 확인해 주세요.');
    key = await askKey(true);
    ui.phase('확인');
    await confirm(`${google} 계정에 Firebase와 Cloudflare 프로젝트 '${id}'를 새로 만듭니다.\n관리자: ${operatorName}, ${operatorEmail}\n이메일이 틀리면 학교를 개설할 수 없습니다. 맞나요?`, '설치 시작');
    save({ google, operatorName, operatorEmail, account });
  }
  const P = ['--project', id];
  if (!state.neisAsked) key ??= await askKey(true);
  ui.phase('설치 진행');

  if (!state.projectReady) {
    step('Firebase 프로젝트를 만듭니다.');
    if (firebase(['projects:list']).some((p) => p.projectId === id)) {
      // 전에 만들다 멈췄거나 관리자가 웹에서 먼저 만든 빈 프로젝트만 쓴다. 자료가 있을 수 있는 곳에는 설치하지 않는다.
      if (!state.creating && (firebase(['apps:list', ...P]).length || hasDatabase(P))) throw new Stop(`'${id}'에는 이미 쓰는 앱이나 자료가 있습니다. 다른 이름으로 설치해 주세요.`);
    } else {
      // 만들기는 구글 프로젝트를 만든 뒤 Firebase를 붙인다. 뒤쪽에서 멈췄던 프로젝트면 붙이기만 다시 한다.
      let added = false;
      if (state.creating) try { firebase(['projects:addfirebase', id]); added = true; } catch { /* 아직 없는 프로젝트면 새로 만든다 */ }
      if (!added) try { firebase(['projects:create', id, '--display-name', id]); } catch (e) {
        if (!state.creating && /already a project/i.test(e.message)) throw new Stop(`'${id}'는 이미 쓰이는 이름입니다. 다른 이름으로 설치해 주세요.`);
        save({ creating: true });
        throw e;
      }
      save({ creating: true });
    }
    save({ projectReady: true });
  }

  if (!state.firebase) {
    step('앱 연결 정보를 받습니다.');
    const appId = (firebase(['apps:list', 'WEB', ...P])[0] ?? firebase(['apps:create', 'WEB', 'ieum', ...P])).appId;
    const { apiKey, authDomain, projectId } = firebase(['apps:sdkconfig', 'WEB', appId, ...P]).sdkConfig;
    save({ firebase: { apiKey, authDomain, projectId, appId } });
  }

  if (!state.databaseReady) {
    step('데이터베이스를 서울에 만듭니다.');
    await patient(() => enableApi(id, 'firestore.googleapis.com'));
    await patient(() => hasDatabase(P) || firebase(['firestore:databases:create', '(default)', '--location', 'asia-northeast3', '--delete-protection', 'ENABLED', ...P]));
    save({ databaseReady: true });
  }

  if (!state.siteUrl) {
    step('Cloudflare 프로젝트를 만듭니다.');
    if (pagesHost(id, state.account) && !state.creatingSite) throw new Stop(`Cloudflare에 이미 '${id}' 프로젝트가 있습니다. 다른 이름으로 설치해 주세요.`);
    save({ creatingSite: true });
    if (!pagesHost(id, state.account)) wrangler(['pages', 'project', 'create', id, '--production-branch', 'main', '--force'], { account: state.account, cwd: folder });
    // 이름이 이미 쓰이면 주소 뒤에 다른 글자가 붙으므로 실제 주소를 읽는다.
    const host = pagesHost(id, state.account);
    if (!host) throw new Error('새 주소가 아직 나오지 않았습니다. 잠시 뒤에 다시 실행해 주세요.');
    save({ siteUrl: `https://${host}` });
  }

  if (!state.loginReady) {
    step('구글 로그인과 학교 코드 입장을 켭니다.');
    const auth = { providers: { anonymous: true, googleSignIn: { oAuthBrandDisplayName: '이음 교무실', supportEmail: google, authorizedRedirectUris: [`https://${state.firebase.authDomain}/__/auth/handler`] } } };
    writeFileSync(join(folder, 'firebase.json'), JSON.stringify({ auth }));
    await patient(() => firebase(['deploy', '--only', 'auth', '--config', join(folder, 'firebase.json'), ...P]));
    await patient(() => allowDomain(id, new URL(state.siteUrl).host));
    save({ loginReady: true });
  }

  const cloudflare = { project: id, account: state.account };
  if (!state.neisAsked) {
    if (key) putKey(cloudflare, key);
    save({ neisAsked: true });
  }

  const version = await newest(), work = join(folder, 'work');
  const { siteUrl, operatorName, operatorEmail } = state;
  const config = { siteUrl, operatorName, operatorEmail, serverJobs: false, policyDate: today(), policyLog: [], firebase: state.firebase };
  await getRelease(version);
  prepare(config, cloudflare, version, null, work);
  pushRules(config, work);
  pushWeb(cloudflare, work);
  const opened = await waitFor(config, version);
  // 처음 올린 규칙은 1분쯤 뒤에 적용된다. 누구나 읽는 학교 목록이 열릴 때까지 기다린다.
  const list = `https://firestore.googleapis.com/v1/projects/${id}/databases/(default)/documents/directory`;
  for (let i = 0; i < 24 && !(await fetch(list)).ok; i++) await new Promise((r) => setTimeout(r, 5000));
  save({ done: true });
  ui.finish({ siteUrl });
  say(`\n${opened ? '설치를 마쳤습니다' : '설치는 끝났고 주소가 열리기를 기다리면 됩니다'}(${version}).\n학교 주소: ${siteUrl}\n다음: ${siteUrl}/admin 을 열어 ${operatorEmail}로 로그인하고 학교를 개설해 주세요.\n나이스 인증키는 언제든 넣거나 바꿀 수 있습니다.`);
}
const putKey = ({ project, account }, key) => {
  step('나이스 인증키를 넣습니다.');
  const args = ['pages', 'secret', 'put', 'NEIS_API_KEY', '--project-name', project];
  if (key !== true) wrangler(args, { account, input: key });
  else if (!wranglerShow(args, { account })) throw new Stop('인증키를 넣지 못했습니다. 다시 실행해 주세요.');
};
/** 인증키를 받아 나이스에 맞는지 물어본다. 틀리면 다시 받는다. true(Cloudflare 도구가 직접 묻는 경우)는 확인할 수 없다. */
async function askKey(optional) {
  for (let problem; ; problem = '나이스가 모르는 인증키입니다. 받은 키를 그대로 다시 붙여넣어 주세요.') {
    const key = await ui.key(optional, problem);
    if (!key || key === true || !(await wrongKey(key))) return key;
  }
}
export async function wrongKey(key, get = fetch) {
  try {
    const res = await get(`https://open.neis.go.kr/hub/schoolInfo?${new URLSearchParams({ Type: 'json', pSize: '1', KEY: key })}`, { signal: AbortSignal.timeout(15_000) });
    const body = await res.json();
    if (body.RESULT?.CODE === 'ERROR-290') return true;
    if (body.schoolInfo) return false;
  } catch { /* 아래에서 알린다 */ }
  say('나이스에 연결하지 못해 인증키가 맞는지 확인하지 못했습니다. 그대로 넣습니다.');
  return false;
}
const hasDatabase = (P) => {
  // 새 프로젝트는 데이터베이스 기능이 꺼져 있어 목록을 묻는 명령이 실패한다.
  try { return firebase(['firestore:databases:list', ...P]).length > 0; }
  catch (e) { if (/has not been used|SERVICE_DISABLED|it is disabled/i.test(e.message)) return false; throw e; }
};

/** Cloudflare 프로젝트의 pages.dev 주소. 없으면 undefined. */
const pagesHost = (project, account) =>
  wranglerJson(['pages', 'project', 'list'], { account }).find((p) => p['Project Name'] === project)?.['Project Domains'].split(',').map((d) => d.trim()).find((d) => d.endsWith('.pages.dev'));

async function change(address, pick) {
  const site = await readSite(address);
  const next = await pick(site);
  await getRelease(next.version);
  const { google, accounts } = await login();
  const { project } = site, config = { ...site.config, ...next.admin, policyLog: next.policyLog ?? site.config.policyLog ?? [] };
  const host = new URL(config.siteUrl).host;
  // 계정 번호는 공개 파일에 적지 않으므로, 이 주소를 가진 계정을 찾는다.
  const account = accounts.find((a) => pagesHost(project, a.id) === host)?.id;
  if (!account || !firebase(['projects:list']).some((p) => p.projectId === config.firebase.projectId)) throw new Stop(`지금 로그인한 계정(${google})으로는 이 학교를 고칠 수 없습니다. '계정 바꾸기'(account)로 설치할 때 쓴 계정에 로그인해 주세요.`);
  await confirm(next.version === site.version ? `${config.siteUrl}에 지금 버전 ${next.version}을 다시 올립니다. 계속할까요?` : `${config.siteUrl}을 ${site.version}에서 ${next.version}으로 바꿉니다. 계속할까요?`, next.button);
  const cloudflare = { project, account }, work = join(SCHOOLS, project, 'work');
  prepare(config, cloudflare, next.version, next.previous, work);
  if (next.key) putKey(cloudflare, next.key);
  // 새 규칙은 이전 화면에서도 돌아가게 만든다. 그래서 올릴 때는 규칙부터, 되돌릴 때는 화면부터 바꾼다.
  if (next.back) { pushWeb(cloudflare, work); pushRules(config, work); } else { pushRules(config, work); pushWeb(cloudflare, work); }
  if (await waitFor(config, next.version)) say(`마쳤습니다. 지금 버전: ${next.version}`);
  ui.finish({ siteUrl: config.siteUrl });
}

/** from 다음 버전부터 바뀐 내용을 보여 주고, 새 버전과 처리방침·약관 변경을 돌려준다. */
async function news(from) {
  const version = await newest();
  if (compare(version, from) <= 0) return null;
  const { history } = await getRelease(version);
  const list = Object.keys(history).filter((v) => compare(v, from) > 0 && compare(v, version) <= 0).sort(compare);
  for (const v of list) {
    say(`\n[${v}]`);
    for (const n of [...history[v].notes, ...(history[v].privacy ? [`처리방침 변경: ${history[v].privacy}`] : []), ...(history[v].terms ? [`약관 변경: ${history[v].terms}`] : [])]) say(`- ${n}`);
  }
  return { version, policy: list.filter((v) => history[v].privacy || history[v].terms).map((v) => ({ version: v, date: today(), privacy: history[v].privacy, terms: history[v].terms })) };
}

export const commands = {
  install,
  async status(address) {
    const { version, config } = await readSite(address);
    const next = await news(version);
    say(`\n${config.siteUrl}\n지금 버전: ${version}\n새 버전: ${next?.version ?? '없음'}`);
  },
  update: (address) => change(address, async ({ version, config }) => {
    const next = await news(version);
    if (!next) throw new Stop(`이미 최신 버전입니다(${version}).`);
    if (next.policy.length) await confirm('\n처리방침이나 약관이 바뀝니다. 시행 7일 전에 학교 교직원에게 알렸나요?', '알렸습니다');
    return { version: next.version, previous: version, button: '업데이트', policyLog: [...(config.policyLog ?? []), ...next.policy] };
  }),
  rollback: (address) => change(address, ({ version, previous, config }) => {
    if (!previous) throw new Stop(`되돌릴 앞 버전이 없습니다(지금 ${version}).`);
    say('자료는 그대로 두고 규칙과 화면만 되돌립니다.');
    return { version: previous, previous: null, back: true, button: '되돌리기', policyLog: (config.policyLog ?? []).filter((x) => compare(x.version, previous) <= 0) };
  }),
  repair: (address) => change(address, ({ version, previous }) => ({ version, previous })),
  // 키는 화면을 다시 올려야 적용된다.
  neis: (address) => change(address, async ({ version, previous }) => ({ version, previous, key: await askKey(false) })),
  admin: (address) => change(address, async ({ version, previous, config }) => {
    say(`지금 관리자: ${config.operatorName}, ${config.operatorEmail}`);
    const admin = await askAdmin('새 관리자', config);
    await confirm(`새 관리자: ${admin.operatorName}, ${admin.operatorEmail}\n맞나요?`);
    return { version, previous, admin };
  }),
  async account() {
    await confirm('이 컴퓨터의 Firebase와 Cloudflare 도구에서 로그아웃하고 다시 로그인합니다. 계속할까요?', '계정 바꾸기');
    logout();
    const { google, accounts } = await login();
    say(`로그인했습니다. 구글: ${google}, Cloudflare: ${accounts.map((a) => a.name).join(', ')}`);
  },
};
/** 학교 주소 없이 하는 일 */
export const ALONE = ['install', 'account'];

/** 명령 하나를 돌린다. 멈추면 까닭과 다음에 할 일을 알리고 false를 돌려준다. */
export async function run(name, address) {
  try { await commands[name](address); return true; } catch (e) {
    ui.fail(e instanceof Stop ? e.message : `${e.message}\n\n${{ install: '설치를 다시 실행하면 이어서 합니다.', rollback: "되돌리다 멈췄으면 '다시 올리기'(repair)로 지금 화면에 맞는 규칙을 다시 올려 주세요." }[name] ?? '같은 일을 다시 실행해 주세요.'}`);
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, address] = process.argv.slice(2);
  if (Object.hasOwn(commands, name ?? '') && (ALONE.includes(name) || address)) process.exitCode = (await run(name, address)) ? 0 : 1;
  else { say('쓰는 법: install, account, status <학교 주소>, update <학교 주소>, rollback <학교 주소>, repair <학교 주소>, neis <학교 주소>, admin <학교 주소>'); process.exitCode = 1; }
}
