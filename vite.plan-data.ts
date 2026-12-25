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

type Row = Record<string, unknown>;
const pick = (r: Row, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));

// 별도 사이트(누구나 씀)를 빌드할 때 공개해도 되는 항목만 골라 넣는다. 허용한 항목만 적는다.
// 넣는 것: 성취기준(교육부 고시), 단원 이름, 성취수준 문장(국립특수교육원 평가 자료)
// 빼는 것: 차시 활동·쪽수(지도서), 해설·적용 시 고려사항·참고자료(평가 자료)
export const publicData = (): Plugin => ({
  name: 'plan-public-data',
  apply: 'build',
  async generateBundle() {
    const ix = JSON.parse(await readFile(here('./plan-data/index.json'), 'utf8'));
    const ach = JSON.parse(await readFile(here('./plan-data/achievement.json'), 'utf8'));
    const emit = (fileName: string, source: string | Uint8Array) => this.emitFile({ type: 'asset', fileName, source });
    emit('data/index.json', JSON.stringify({
      noLessons: true,
      ...pick(ix, ['dataVersion', 'schools', 'subjects']),
      standards: ix.standards.map((r: Row) => pick(r, ['code', 'school', 'gradeBand', 'subject', 'areaCode', 'area', 'statement', 'hasAchievementLevels'])),
      units: ix.units.map((r: Row) => pick(r, ['unitId', 'school', 'subject', 'grade', 'gradeBand', 'volume', 'unitNumber', 'title', 'kind'])),
      links: ix.links.map((r: Row) => pick(r, ['code', 'unitId', 'tier', 'role'])),
    }));
    emit('data/achievement.json', JSON.stringify({ records: ach.records.map((r: Row) => pick(r, ['code', 'pool'])) }));
    // 방침·약관 화면이 쓰는 글꼴과 모양은 이음교무실 것을 그대로 쓴다
    for (const f of ['fonts/HakgyoansimBareondotumR.otf', 'fonts/HakgyoansimBareondotumB.otf', 'policy.css']) emit(f, await readFile(here(`./public/${f}`)));
  },
});
