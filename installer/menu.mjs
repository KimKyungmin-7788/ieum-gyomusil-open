// 번호를 골라 설치 도구를 쓰는 차림표. 윈도우는 start.cmd를 두 번 누르면 열리고, 맥은 node installer/menu.mjs로 연다.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const say = (s) => console.log(s);
const ask = async (q) => {
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await io.question(`${q} `)).trim(); } finally { io.close(); }
};

/** 처음이거나 도구 목록이 바뀌었으면 필요한 도구를 내려받는다. 받은 목록을 표시 파일에 적어 둔다. */
function prepareTools() {
  const mark = join(here, 'node_modules/.ieum-ready');
  const wanted = createHash('sha256').update(readFileSync(join(here, 'package-lock.json'))).digest('hex');
  if (existsSync(mark) && readFileSync(mark, 'utf8') === wanted) return true;
  say('필요한 도구를 내려받습니다. 몇 분 걸립니다.');
  // 윈도우의 npm은 셸로만 부를 수 있다. 넘기는 글이 고정돼 있어 셸을 써도 안전하다.
  const r = spawnSync('npm ci --ignore-scripts --no-audit --no-fund --loglevel=error', { cwd: here, shell: true, stdio: 'inherit' });
  if (r.status !== 0) return false;
  writeFileSync(mark, wanted);
  return true;
}

async function pickSchool(folder) {
  const list = (existsSync(folder) ? readdirSync(folder) : []).map((d) => join(folder, d, 'state.json')).filter(existsSync).map((f) => JSON.parse(readFileSync(f, 'utf8'))).filter((s) => s.done).map((s) => s.siteUrl);
  list.forEach((s, i) => say(`${i + 1}. ${s}`));
  const answer = await ask(list.length ? '학교 번호나 주소:' : '학교 주소(예: haneul-school.pages.dev):');
  return list[Number(answer) - 1] ?? answer;
}

const MENU = [['install', '학교 설치'], ['status', '지금 버전 보기'], ['update', '업데이트'], ['rollback', '앞 버전으로 되돌리기'], ['repair', '다시 올리기'], ['neis', '나이스 인증키 넣기'], ['admin', '관리자 바꾸기'], ['account', '계정 바꾸기']];

if (Number(process.versions.node.split('.')[0]) < 22) {
  say(`Node.js 22 이상이 필요합니다(지금 ${process.versions.node}). https://nodejs.org/ko/download 에서 새로 설치해 주세요.`);
} else if (!prepareTools()) {
  say('도구를 내려받지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.');
} else {
  const { ALONE, run, SCHOOLS } = await import('./ieum.mjs');
  for (;;) {
    say('\n이음 교무실 설치 도구\n');
    MENU.forEach(([, label], i) => say(`${i + 1}. ${label}`));
    say('0. 끝내기\n');
    const answer = await ask('번호:');
    if (answer === '0') break;
    const name = MENU[Number(answer) - 1]?.[0];
    if (!name) { say('번호를 확인해 주세요.'); continue; }
    const address = ALONE.includes(name) ? '' : await pickSchool(SCHOOLS);
    if (ALONE.includes(name) || address) await run(name, address);
  }
}
