// 빌드한 파일(dist-base)에 학교 값(school.config.json)을 채워 올릴 파일을 만든다. `npm run build`가 끝에 부른다.
// 나오는 것: dist(화면), .school/firestore.rules와 .school/firebase.json(보안 규칙 배포용)
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listFiles } from './release-files.mjs';

const REQUIRED = ['siteUrl', 'operatorName', 'operatorEmail', 'firebase.apiKey', 'firebase.authDomain', 'firebase.projectId', 'firebase.appId'];
const SHAPE = {
  siteUrl: /^https:\/\/[a-z0-9.-]+$/,
  operatorEmail: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
  'firebase.apiKey': /^\S+$/,
  'firebase.authDomain': /^[a-z0-9.-]+$/,
  'firebase.projectId': /^[a-z0-9-]+$/,
  'firebase.appId': /^\S+$/,
};
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const korean = (d) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일');

export function check(config) {
  for (const path of REQUIRED) {
    const v = path.split('.').reduce((o, k) => o?.[k], config);
    if (typeof v !== 'string' || !v.trim()) throw new Error(`school.config.json에 ${path} 값이 없습니다.`);
    if (SHAPE[path] && !SHAPE[path].test(v)) throw new Error(`school.config.json의 ${path} 모양이 맞지 않습니다.`);
  }
  // 빠지면 우리 학교의 메일과 처리방침이 말없이 바뀌므로 꼭 적게 한다.
  if (typeof config.serverJobs !== 'boolean') throw new Error('school.config.json에 serverJobs를 true나 false로 적어 주세요.');
  // 2차 인증을 켜면 휴대전화를 잃어버렸을 때 등록을 지워 줄 서버 함수(serverJobs)가 꼭 있어야 한다.
  if (config.secondFactor !== undefined && typeof config.secondFactor !== 'boolean') throw new Error('school.config.json의 secondFactor는 true나 false로 적어 주세요.');
  if (config.secondFactor && !config.serverJobs) throw new Error('secondFactor는 serverJobs가 true인 학교에서만 켤 수 있습니다.');
  // policyDate(설치한 날)가 있으면 그 학교의 시행일과 변경 기록이 나온다. 없으면 우리 학교 것이 나오므로 설치판은 꼭 적는다.
  if (config.policyDate === undefined ? !config.serverJobs : !DATE.test(config.policyDate)) throw new Error('school.config.json에 policyDate(처리방침 시행일)를 2026-12-31처럼 적어 주세요.');
  if (!(config.policyLog ?? []).every((x) => DATE.test(x.date) && [x.privacy, x.terms].every((s) => s === undefined || typeof s === 'string'))) throw new Error('policyLog의 모양이 맞지 않습니다.');
}

/** 글 속의 빈자리를 학교 값으로 바꾼다. 못 채운 자리가 남으면 멈춘다. */
export function fill(text, config, html = false) {
  text = text.replace(/<!--매일 작업-->(.*?)<!--없으면-->(.*?)<!--끝-->/gs, (_, on, off) => (config.serverJobs ? on : off));
  text = text.replace(/<!--2차 인증-->(.*?)<!--없으면-->(.*?)<!--끝-->/gs, (_, on, off) => (config.secondFactor ? on : off));
  text = text.replace(/<!--우리 학교-->(.*?)<!--설치 학교-->(.*?)<!--끝-->/gs, (_, ours, theirs) => (config.policyDate ? theirs : ours));
  const log = (key) => (config.policyLog ?? []).filter((x) => x[key]);
  const since = (key) => korean(log(key).at(-1)?.date ?? config.policyDate ?? '');
  const history = (key) => [{ date: config.policyDate ?? '', [key]: '처음 시행했어요.' }, ...log(key)].map((x) => `<p>${korean(x.date)}: ${escapeHtml(x[key])}</p>`).join('\n  ');
  const put = {
    ...(config.secondFactor && { 'needsSecondFactor() { return false; }': 'needsSecondFactor() { return true; }' }),
    '[방침 시행일]': since('privacy'),
    '[약관 시행일]': since('terms'),
    '[방침 기록]': history('privacy'),
    '[약관 기록]': history('terms'),
    'https://school-site.invalid': config.siteUrl,
    'school-auth.invalid': config.firebase.authDomain,
    'operator@school.invalid': config.operatorEmail,
    '[운영자 이름]': html ? escapeHtml(config.operatorName) : config.operatorName,
    '<script type="application/json" id="school-config">null</script>': `<script type="application/json" id="school-config">${JSON.stringify({ operatorEmail: config.operatorEmail, serverJobs: config.serverJobs, secondFactor: config.secondFactor, firebase: config.firebase }).replace(/</g, '\\u003c')}</script>`,
  };
  for (const [from, to] of Object.entries(put)) text = text.replaceAll(from, () => to);
  if (/\.invalid|\[(운영자 이름|방침 시행일|약관 시행일|방침 기록|약관 기록)\]|<!--(매일 작업|2차 인증|없으면|우리 학교|설치 학교|끝)-->/.test(text)) throw new Error('채우지 못한 자리가 남았습니다.');
  return text;
}

/** 빌드한 화면(base)과 규칙 원본에 학교 값을 채워 web과 ruleDir에 만든다. 설치 도구도 부른다. */
export function fillFiles(config, { base, rules, web, ruleDir }) {
  check(config);
  // cpSync는 한글이 든 윈도우 경로에서 멈추는 노드 버전이 있어 파일을 하나씩 복사한다.
  for (const f of listFiles(base)) {
    mkdirSync(dirname(`${web}/${f}`), { recursive: true });
    copyFileSync(`${base}/${f}`, `${web}/${f}`);
  }
  for (const f of ['index.html', 'privacy.html', 'terms.html', '_headers']) writeFileSync(`${web}/${f}`, fill(readFileSync(`${base}/${f}`, 'utf8'), config, f.endsWith('.html')));
  mkdirSync(ruleDir, { recursive: true });
  const filled = fill(readFileSync(rules, 'utf8'), config);
  if (filled.includes('needsSecondFactor() { return true; }') !== !!config.secondFactor) throw new Error('보안 규칙에 2차 인증 설정을 넣지 못했습니다.');
  writeFileSync(`${ruleDir}/firestore.rules`, filled);
  writeFileSync(`${ruleDir}/firebase.json`, JSON.stringify({ firestore: { rules: 'firestore.rules' } }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // 채우다 멈췄을 때 앞서 만든 파일을 올리는 일이 없게 먼저 지운다.
  for (const d of ['dist', '.school']) rmSync(d, { recursive: true, force: true });
  let config;
  try { config = JSON.parse(readFileSync('school.config.json', 'utf8')); }
  catch { console.error('school.config.json을 읽지 못했습니다. school.config.example.json을 복사해 채워 주세요.'); process.exit(1); }
  fillFiles(config, { base: 'dist-base', rules: 'firestore.rules', web: 'dist', ruleDir: '.school' });
  console.log(`${config.siteUrl}에 올릴 파일을 만들었습니다: dist, .school/firestore.rules`);
}
