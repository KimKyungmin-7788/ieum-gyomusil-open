// 시간표 엑셀 내려받기: 통일 양식(올리기용)과 3종 시트(학급·담임·교과). 엑셀 부품은 누를 때만 불러온다.
import { COURSES, DAYS, cellKey, courseLabel, homeroomCells, homeroomOf, hoursOf, lessonsByTeacher, periodCount, specialists, subjectHours, teacherHours, type CourseId, type Timetable, type TtCell, type TtClass } from './timetable';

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
      sub.push(title(`교과전담 : ${name} (${hoursOf(list)}시수)`), ...grid(cells, n), []);
    }
    sheets.push({ data: cls, sheet: `(${label})학급`, columns: COLS });
    sheets.push({ data: home, sheet: `(${label})담임`, columns: COLS });
    sheets.push({ data: sub.length ? sub : [title('교과전담 수업이 없습니다.')], sheet: `(${label})교과`, columns: COLS });
  }
  if (!sheets.length) throw new Error('내려받을 시간표가 없습니다.');
  await writeXlsxFile(sheets as never).toFile(`${year}년 전체시간표.xlsx`);
}


// 시수: 과정마다 과목별 시트, 학교 전체 교사별 시트 하나
export async function downloadHours(tts: Tts, year: number) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const text = (value: string) => ({ value, type: String, ...border });
  const num = (value: number) => ({ value, type: Number, ...border });
  const heads = (list: string[]) => list.map((value) => ({ value, type: String, ...head }));
  const columns = (first: number[], n: number) => [...first.map((width) => ({ width })), ...Array.from({ length: n }, () => ({ width: 9 }))];
  const sheets: { data: unknown[][]; sheet: string; columns: { width: number }[] }[] = [];
  for (const { id, label } of COURSES) {
    const tt = tts[id];
    if (!tt?.classes.length) continue;
    const list = subjectHours(tt);
    const data = [
      heads(['과목', ...tt.classes.map((c) => c.name), '계']),
      ...list.map((s) => [text(s.name), ...s.hours.map(num), num(s.sum)]),
      [text('계'), ...tt.classes.map((c) => num(Object.keys(c.cells).length)), num(list.reduce((a, s) => a + s.sum, 0))],
    ];
    sheets.push({ data, sheet: `(${label})과목별`, columns: columns([22], tt.classes.length + 1) });
  }
  if (!sheets.length) throw new Error('내려받을 시간표가 없습니다.');
  const teachers = lessonsByTeacher(tts);
  // 담임(과정·학급 순서) 먼저, 나머지는 가나다순
  const homerooms = COURSES.flatMap((c) => tts[c.id]?.classes.map((x) => x.homeroom) ?? []).filter((x) => teachers.has(x));
  const others = [...teachers.keys()].filter((x) => !homerooms.includes(x)).sort((a, b) => a.localeCompare(b, 'ko'));
  const rows = [...new Set([...homerooms, ...others])].map((name) => {
    const t = teacherHours(teachers.get(name)!), home = homeroomOf(tts, name);
    return [text(name), text(home ? `${courseLabel(home.course)} ${home.cls.name}` : ''), ...t.hours.map(num), num(t.sum), num(t.joint)];
  });
  sheets.push({ data: [heads(['교사', '담임', ...COURSES.map((c) => c.label), '계', '합반']), ...rows], sheet: '교사별', columns: columns([12, 14], COURSES.length + 2) });
  await writeXlsxFile(sheets as never).toFile(`${year}년 시수현황.xlsx`);
}
