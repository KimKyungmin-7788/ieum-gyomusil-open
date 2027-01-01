// 배포 묶음의 파일 지문(SHA-256)을 만들고 검사한다. 묶음을 만들 때와 설치할 때 함께 쓴다.
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

/** 폴더를 열어 보기만 해도 컴퓨터가 만드는 파일. 지문에서 빼고 올리지도 않는다. */
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
export const sha = (data) => createHash('sha256').update(data).digest('hex');

/** 폴더 안의 모든 파일(폴더 기준 경로, /로 나눔) */
export const listFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !JUNK.test(f.name))
    .map((f) => relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/'))
    .sort();

/** 묶음 안의 파일마다 지문을 만든다. release.json은 뺀다. */
export function hashes(dir) {
  const files = listFiles(dir).filter((f) => f !== 'release.json');
  return Object.fromEntries(files.map((f) => [f, sha(readFileSync(join(dir, f)))]));
}

/** 묶음을 읽는다. 파일이 바뀌거나 빠지거나 늘었으면 멈춘다. */
export function readRelease(dir) {
  const file = join(dir, 'release.json');
  if (!existsSync(file)) throw new Error(`배포 묶음이 없습니다: ${dir}`);
  const release = JSON.parse(readFileSync(file, 'utf8'));
  // 2: 처리방침에 2차 인증 자리가 생겨 예전 도구는 채우지 못한다(1.3.0부터)
  if (![1, 2].includes(release.format)) throw new Error('이 설치 도구로는 읽을 수 없는 묶음입니다. 설치 도구를 새로 받아 주세요.');
  const now = hashes(dir);
  const changed = [...new Set([...Object.keys(now), ...Object.keys(release.files)])].filter((f) => now[f] !== release.files[f]);
  if (changed.length) throw new Error(`배포 묶음이 처음 만든 것과 다릅니다. 다시 받아 주세요: ${changed.slice(0, 5).join(', ')}`);
  return release;
}

/** 묶음을 파일 하나로 만든다. 풀 때 다른 프로그램이 필요 없도록 {경로: 내용} JSON을 압축한다. */
export const packRelease = (dir) => gzipSync(JSON.stringify(Object.fromEntries(listFiles(dir).map((f) => [f, readFileSync(join(dir, f), 'base64')]))));

/** 내려받은 파일을 풀어 dir에 놓는다. 다 풀고 지문까지 맞아야 제자리에 놓는다. */
export function unpackRelease(data, dir) {
  const temp = `${dir}.making`;
  rmSync(temp, { recursive: true, force: true });
  for (const [f, body] of Object.entries(JSON.parse(gunzipSync(data).toString()))) {
    if (!/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(f)) throw new Error(`배포 묶음에 이상한 파일 이름이 있습니다: ${f}`);
    mkdirSync(dirname(join(temp, f)), { recursive: true });
    writeFileSync(join(temp, f), Buffer.from(body, 'base64'));
  }
  readRelease(temp);
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
}
