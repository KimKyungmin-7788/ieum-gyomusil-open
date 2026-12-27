// 윈도우용 설치 묶음에 함께 넣는 Node. 공식 사이트에서 받아 아래 지문과 같을 때만 쓴다.
// 버전을 올릴 때는 https://nodejs.org/dist 의 SHASUMS256.txt에서 win-x64.zip 줄을 보고 두 값을 함께 고친다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { sha } from './release-files.mjs';

const VERSION = '24.24.0';
const DIGEST = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc';

/** {'node/node.exe': 내용, ...}. 설치 도구가 쓰는 node와 npm만 고른다. */
export async function nodeFiles() {
  const name = `node-v${VERSION}-win-x64`, saved = `releases/${name}.zip`;
  let data = existsSync(saved) ? readFileSync(saved) : null;
  if (!data || sha(data) !== DIGEST) {
    const res = await fetch(`https://nodejs.org/dist/v${VERSION}/${name}.zip`);
    if (!res.ok) throw new Error(`Node를 내려받지 못했습니다(${res.status}).`);
    data = Buffer.from(await res.arrayBuffer());
    if (sha(data) !== DIGEST) throw new Error('내려받은 Node가 공식 지문과 다릅니다.');
    mkdirSync('releases', { recursive: true });
    writeFileSync(saved, data);
  }
  const files = unzipSync(data, { filter: (f) => /^[^/]+\/(node\.exe|LICENSE|node_modules\/npm\/.*[^/])$/.test(f.name) });
  return Object.fromEntries(Object.entries(files).map(([f, body]) => [f.replace(name, 'node'), body]));
}

// 바로 부르면 지금 폴더에 node/를 푼다(윈도우 시험에서 쓴다).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [f, body] of Object.entries(await nodeFiles())) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body); }
}
