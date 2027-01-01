import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';

const here = (p: string) => new URL(p, import.meta.url);

// 개발 서버에서만 plan-data 폴더를 /data로 내준다. public에 두면 빌드할 때 배포 파일로 복사되므로 따로 둔다.
export const planData = (): Plugin => ({
  name: 'plan-data',
  configureServer(server) {
    server.middlewares.use('/data', (req, res) => {
      const path = (req.url ?? '').split('?')[0];
      const file = /^\/(units\/)?[\w-]+\.json$/.test(path) ? readFile(new URL(`./plan-data${path}`, import.meta.url)) : Promise.reject();
      file.then(
        (body) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(body); },
        () => { res.statusCode = 404; res.end(); },
      );
    });
  },
});

// 별도 사이트에서 누구나 받는 자료는 교과 목록 하나뿐이다. 교과별 자료는 로그인을 확인하는 서버 함수(plan-site/functions)가 준다.
const CATALOG = './plan-site/.data/catalog.json';
export const publicData = (): Plugin => ({
  name: 'plan-public-data',
  configureServer(server) {
    server.middlewares.use('/data/index.json', async (_req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(await readFile(here(CATALOG)));
    });
  },
  async generateBundle() {
    const emit = (fileName: string, source: Uint8Array) => this.emitFile({ type: 'asset', fileName, source });
    emit('data/index.json', await readFile(here(CATALOG)));
    // 방침·약관 화면이 쓰는 글꼴과 모양은 이음교무실 것을 그대로 쓴다
    for (const f of ['fonts/HakgyoansimBareondotumR.otf', 'fonts/HakgyoansimBareondotumB.otf', 'policy.css']) emit(f, await readFile(here(`./public/${f}`)));
  },
});
