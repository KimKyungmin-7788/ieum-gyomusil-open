// 설치 도구 시험. 실제 서버에는 붙지 않는다. 이름과 주소는 모두 가짜다.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it, vi } from 'vitest';
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
import { hashes, packRelease, readRelease, sha } from '../scripts/release-files.mjs';
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
import { fill } from '../scripts/fill-school.mjs';
import { cutoffDate } from '../server/cutoff';

const temp = mkdtempSync(join(tmpdir(), 'ieum-'));
process.env.IEUM_RELEASES = temp;
process.env.IEUM_FEED = 'https://feed.test/releases';
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
const { compare, getRelease, prepare, readSite } = await import('../installer/ieum.mjs');
// @ts-expect-error node로 바로 부르는 스크립트라 타입 파일이 없다
const { firebaseUser } = await import('../installer/run.mjs');
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const config = {
  siteUrl: 'https://haneul.pages.dev',
  operatorName: '홍길동',
  operatorEmail: 'gildong@other.kr',
  serverJobs: false,
  policyDate: '2027-03-02',
  firebase: { apiKey: 'k', authDomain: 'haneul.firebaseapp.com', projectId: 'haneul', appId: '1:2:web:3' },
};
const release = (version: string) => {
  const dir = join(temp, version);
  mkdirSync(join(dir, 'web'), { recursive: true });
  cpSync('index.html', join(dir, 'web/index.html'));
  for (const f of ['privacy.html', 'terms.html', '_headers']) cpSync(`public/${f}`, join(dir, 'web', f));
  cpSync('firestore.rules', join(dir, 'firestore.rules'));
  writeFileSync(join(dir, 'release.json'), JSON.stringify({ format: 1, version, compatibilityDate: '2026-12-01', files: hashes(dir) }));
  return dir;
};
const site = (body: unknown) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body));

describe('배포 묶음', () => {
  it('파일이 바뀌거나 늘거나 빠지면 멈춘다', () => {
    const dir = release('1.0.0'), terms = join(dir, 'web/terms.html'), before = readFileSync(terms);
    expect(readRelease(dir).version).toBe('1.0.0');
    writeFileSync(terms, 'x');
    expect(() => readRelease(dir)).toThrow('web/terms.html');
    rmSync(terms);
    expect(() => readRelease(dir)).toThrow('web/terms.html');
    writeFileSync(terms, before);
    writeFileSync(join(dir, 'web/more.js'), 'x');
    expect(() => readRelease(dir)).toThrow('web/more.js');
    rmSync(join(dir, 'web/more.js'));
    writeFileSync(join(dir, 'web/.DS_Store'), 'x');
    expect(readRelease(dir).version).toBe('1.0.0');
  });

  it('학교 값을 채우고 다음 업데이트에 쓸 school.json을 남긴다', async () => {
    writeFileSync(join(release('1.2.0'), 'web/.DS_Store'), 'x');
    const work = join(temp, 'work');
    prepare(config, { project: 'haneul', account: 'a1' }, '1.2.0', '1.1.0', work);
    const saved = JSON.parse(readFileSync(join(work, 'web/school.json'), 'utf8'));
    expect(saved).toEqual({ version: '1.2.0', previous: '1.1.0', project: 'haneul', config });
    expect(readFileSync(join(work, 'rules/firestore.rules'), 'utf8')).toContain("'gildong@other.kr'");
    expect(existsSync(join(work, 'web/.DS_Store'))).toBe(false);
    expect(await readSite('haneul.pages.dev', site(saved))).toEqual(saved);
  });
});

describe('깃허브에서 내려받기', () => {
  const serve = (version: string, data: Buffer, digest: string) =>
    vi.stubGlobal('fetch', async (url: string) => (url.endsWith('/releases')
      ? Response.json([{ tag_name: `v${version}`, draft: false, prerelease: false, assets: [{ name: `ieum-${version}.json.gz`, browser_download_url: 'https://feed.test/file', digest }] }])
      : new Response(new Uint8Array(data))));
  it('묶음을 풀어 놓고, 파일이 다르면 멈춘다', async () => {
    const dir = release('2.0.0'), data = packRelease(dir) as Buffer;
    rmSync(dir, { recursive: true });
    serve('2.0.0', data, 'sha256:0');
    await expect(getRelease('2.0.0')).rejects.toThrow('깃허브에 올라온 것과 다릅니다');
    expect(existsSync(dir)).toBe(false);
    serve('2.0.0', data, `sha256:${sha(data)}`);
    expect((await getRelease('2.0.0')).version).toBe('2.0.0');
    // 이 컴퓨터의 묶음이 망가졌으면 다시 받는다
    writeFileSync(join(dir, 'web/terms.html'), 'x');
    await getRelease('2.0.0');
    expect(readRelease(dir).version).toBe('2.0.0');
    await expect(getRelease('9.0.0')).rejects.toThrow('찾지 못했습니다');
    vi.unstubAllGlobals();
  });
  it('폴더 밖을 가리키는 파일 이름은 막는다', async () => {
    const data = gzipSync(JSON.stringify({ '../out.txt': 'eA==' }));
    serve('2.1.0', data, `sha256:${sha(data)}`);
    await expect(getRelease('2.1.0')).rejects.toThrow('이상한 파일 이름');
    vi.unstubAllGlobals();
  });
});

describe('학교 주소 확인', () => {
  it('설치 도구로 만들지 않은 사이트와 주소가 다른 설정은 막는다', async () => {
    await expect(readSite('ieum.pages.dev', site('<!doctype html>'))).rejects.toThrow('설치한 학교 주소가 아닙니다');
    await expect(readSite('other.pages.dev', site({ version: '1.0.0', previous: null, project: 'haneul', config }))).rejects.toThrow('서로 다릅니다');
    await expect(readSite('haneul.pages.dev', site({ version: '1.0.0', previous: '../x', project: 'haneul', config }))).rejects.toThrow('설치한 학교 주소가 아닙니다');
  });
  it('버전을 숫자로 견준다', () => {
    expect(['1.10.0', '1.2.0', '1.9.3'].sort(compare)).toEqual(['1.2.0', '1.9.3', '1.10.0']);
  });
});

describe('메일과 방문자 삭제', () => {
  const privacy = readFileSync('public/privacy.html', 'utf8');
  it('처리방침이 그 학교의 방식대로 나온다', () => {
    const ours = fill(privacy, { ...config, serverJobs: true }, true), theirs = fill(privacy, config, true);
    expect(ours).toContain('매일 새벽 자동으로 지워요');
    expect(ours).toContain('Resend');
    expect(theirs).toContain('관리자가 접속하지 않는 동안에는 지워지지 않아요');
    expect(theirs).not.toMatch(/Resend|매일 새벽|알림 메일|메일 서비스/);
  });
  it('한국 날짜로 1년 전을 센다', () => {
    expect(cutoffDate(new Date('2026-12-24T16:00:00Z'))).toBe('2025-12-25');
  });
});

it('로그인한 적이 없는 컴퓨터에서는 구글 계정이 빈 글자다', () => {
  const { XDG_CONFIG_HOME: before } = process.env;
  process.env.XDG_CONFIG_HOME = join(temp, 'no-login');
  try { expect(firebaseUser()).toBe(''); } finally {
    if (before === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = before;
  }
}, 20_000);
