// 시간표 엑셀 내려받기: 통일 양식(올리기용)과 3종 시트(학급·담임·교과). 엑셀 부품은 누를 때만 불러온다.
import { COURSES, DAYS, cellKey, homeroomCells, periodCount, specialists, type CourseId, type Timetable, type TtCell, type TtClass } from './timetable';

type Tts = Partial<Record<CourseId, Timetable>>;
const border = { borderStyle: 'thin' as const, borderColor: '#BBBBBB' };
const head = { fontWeight: 'bold' as const, backgroundColor: '#F3E6EC', align: 'center' as const, ...border };
const box = (value: string) => ({ value, type: String, wrap: true, align: 'center' as const, alignVertical: 'center' as const, ...border });
const plain = (value: string) => ({ value, type: String });
const COLS = [{ width: 8 }, ...DAYS.map(() => ({ width: 16 }))];

// 칸 하나를 '과목⏎교사' 글자로
const cellText = (c: TtCell | undefined, showTeacher = true) => (c ? (showTeacher && c.t ? `${c.s}\n${c.t}` : c.s) : '');

function grid(cells: Record<string, string>, n: number) {
  return [
    [{ value: '', ...head }, ...DAYS.map((d) => ({ value: d, ...head }))],
    ...Array.from({ length: n }, (_, i) => [
      { value: String(i + 1), type: String, align: 'center' as const, ...border },
      ...DAYS.map((_, d) => box(cells[cellKey(d + 1, i + 1)] ?? '')),
    ]),
  ];
}

// 통일 양식: 지금 시간표가 있으면 채워서, 없으면 빈 학급 하나로
export async function downloadTemplate(tts: Tts) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const sheets = COURSES.map(({ id, label }) => {
    const tt = tts[id];
    const n = Math.max(periodCount(tt), id === 'elem' ? 6 : 7);
    const classes: TtClass[] = tt?.classes.length ? tt.classes : [{ name: '1-1', homeroom: '', cells: {} }];
    const data: unknown[][] = [
      [plain(`${label} 시간표. 칸의 첫 줄에 과목, 담임이 아닌 선생님 수업이면 둘째 줄(Alt+Enter)에 선생님 이름. 수업이 없으면 비워 둡니다. 학급을 더하려면 아래 표를 복사해 이어 붙입니다.`)],
      [],
    ];
    for (const c of classes) {
      data.push([{ value: '학급', ...head }, { value: c.name, type: String, format: '@', ...border }, { value: '담임', ...head }, { value: c.homeroom, type: String, ...border }]);
      const cells = Object.fromEntries(Object.entries(c.cells).map(([k, v]) => [k, cellText(v)]));
      data.push(...grid(cells, n), []);
    }
    return { data, sheet: label, columns: COLS };
  });
  await writeXlsxFile(sheets as never).toFile('전체시간표_양식.xlsx');
}

// 3종 시트: 과정마다 학급 / 담임 / 교과(전담) 시트
export async function downloadThreeKinds(tts: Tts, year: number) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const sheets: { data: unknown[][]; sheet: string; columns: typeof COLS }[] = [];
  const title = (value: string) => [{ value, type: String, fontWeight: 'bold' as const }];
  for (const { id, label } of COURSES) {
    const tt = tts[id];
    if (!tt?.classes.length) continue;
    const n = periodCount(tt);
    const cls: unknown[][] = [];
    const home: unknown[][] = [];
    for (const c of tt.classes) {
      const all = Object.fromEntries(Object.entries(c.cells).map(([k, v]) => [k, cellText(v)]));
      cls.push(title(`${c.name}${c.homeroom ? ` : ${c.homeroom}` : ''}`), ...grid(all, n), []);
      const own = homeroomCells(c);
      const mine = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, v.s]));
      home.push(title(`${c.name} 담임 : ${c.homeroom || '(없음)'} (${Object.keys(own).length}시수)`), ...grid(mine, n), []);
    }
    const sub: unknown[][] = [];
    for (const [name, list] of specialists(tt)) {
      const cells = Object.fromEntries(list.map((x) => [cellKey(x.d, x.p), `${x.cls.name}\n${x.s}`]));
      sub.push(title(`교과전담 : ${name} (${list.length}시수)`), ...grid(cells, n), []);
    }
    sheets.push({ data: cls, sheet: `(${label})학급`, columns: COLS });
    sheets.push({ data: home, sheet: `(${label})담임`, columns: COLS });
    sheets.push({ data: sub.length ? sub : [title('교과전담 수업이 없습니다.')], sheet: `(${label})교과`, columns: COLS });
  }
  if (!sheets.length) throw new Error('내려받을 시간표가 없습니다.');
  await writeXlsxFile(sheets as never).toFile(`${year}년 전체시간표.xlsx`);
}

