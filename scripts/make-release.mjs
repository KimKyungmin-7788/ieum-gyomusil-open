// 버전 번호를 붙인 배포 묶음(releases/<버전>)을 만든다. `npm run release`가 빌드한 뒤 부른다.
// 학교 값은 들어가지 않는다. 설치 도구(installer/ieum.mjs)가 채워 올린다.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import { nodeFiles } from './bundle-node.mjs';
import { hashes, packRelease, readRelease } from './release-files.mjs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const history = JSON.parse(readFileSync('docs/releases.json', 'utf8'));
if (!history[version]) { console.error(`docs/releases.json에 ${version}의 바뀐 내용을 적어 주세요.`); process.exit(1); }
const dir = `releases/${version}`;
if (existsSync(dir)) { console.error(`${dir}이 이미 있습니다. 내보낸 버전은 고치지 않습니다. package.json의 버전을 올려 주세요.`); process.exit(1); }

const temp = 'releases/.making';
rmSync(temp, { recursive: true, force: true });
cpSync('dist-base', `${temp}/web`, { recursive: true });
copyFileSync('firestore.rules', `${temp}/firestore.rules`);
// 서버 함수를 한 파일로 묶는다. _routes.json이 없으면 화면 파일을 볼 때마다 서버 함수가 돌아 무료 한도를 쓴다.
const built = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'pages', 'functions', 'build', '--outdir', `${temp}/worker`, '--output-routes-path', `${temp}/web/_routes.json`], { stdio: 'inherit' });
if (built.status !== 0) process.exit(1);
renameSync(`${temp}/worker/index.js`, `${temp}/web/_worker.js`);
rmSync(`${temp}/worker`, { recursive: true });

// 화면에 함께 묶인 공개 프로그램의 사용 허락 글. 같은 글은 한 번만 적는다.
const texts = new Map();
for (const [path, p] of Object.entries(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages)) {
  if (!path || p.dev || !existsSync(path)) continue;
  const file = readdirSync(path).find((f) => /^licen[sc]e/i.test(f));
  const text = file ? readFileSync(`${path}/${file}`, 'utf8').trim() : p.license;
  texts.set(text, [...(texts.get(text) ?? []), `${path.split('node_modules/').at(-1)} ${p.version} (${p.license})`]);
}
writeFileSync(`${temp}/web/licenses.txt`, [...texts].map(([text, names]) => `${names.join('\n')}\n\n${text}`).join(`\n\n${'-'.repeat(60)}\n\n`));

const compatibilityDate = readFileSync('wrangler.toml', 'utf8').match(/compatibility_date = "(.+?)"/)[1];
writeFileSync(`${temp}/release.json`, JSON.stringify({ format: 2, version, history, compatibilityDate, files: hashes(temp) }, null, 1));
renameSync(temp, dir);
readRelease(dir);
// 깃허브 릴리스에 올릴 두 파일: 배포 묶음과 설치 도구
writeFileSync(`releases/ieum-${version}.json.gz`, packRelease(dir));
const TOOL = ['start.cmd', 'installer/ieum.mjs', 'installer/run.mjs', 'installer/menu.mjs', 'installer/screen.mjs', 'installer/job.mjs', 'installer/ui/index.html', 'installer/ui/ui.css', 'installer/ui/ui.js', 'public/fonts/HakgyoansimBareondotumR.otf', 'public/fonts/HakgyoansimBareondotumB.otf', 'public/fonts/OFL.txt', 'installer/package.json', 'installer/package-lock.json', 'scripts/fill-school.mjs', 'scripts/release-files.mjs', 'LICENSE'];
writeFileSync('releases/ieum-installer.zip', zipSync(Object.fromEntries([...TOOL.map((f) => [f, readFileSync(f)]), ...Object.entries(await nodeFiles())].map(([f, body]) => [`ieum-installer/${f}`, body]))));
console.log(`${dir}과 올릴 파일(ieum-${version}.json.gz, ieum-installer.zip)을 만들었습니다.`);
