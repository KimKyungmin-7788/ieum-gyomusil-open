// 학사일정 엑셀: 양식 내려받기와 올린 파일 읽기. 칸은 시작일, 끝나는 날, 행사 이름, 과정. 엑셀 부품은 누를 때만 불러온다.
import { byDate, courseList, isHoliday, yearEnd, yearStart, type Draft, type ScheduleItem } from './schedule';
import { privateIn } from './privacy';
import { COURSES, courseLabel, type CourseId } from './timetable';

const HEAD = ['시작일', '끝나는 날', '행사 이름', '과정'];
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

/** 엑셀 날짜, '2026-03-02', '2026. 3. 2.', '3/2', '3월 2일'을 읽는다. 연도가 없으면 학년도에 맞춘다. */
export function readDate(v: unknown, year: number): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const n = text(v).replace(/\([^)]*\)/g, '').match(/\d+/g)?.map(Number) ?? [];
  const [y, m, d] = n.length === 3 ? n : n.length === 2 ? [n[0] < 3 ? year + 1 : year, ...n] : [0, 0, 0];
  const full = y < 100 ? 2000 + y : y;
  const t = new Date(Date.UTC(full, m - 1, d));
  return full >= 2020 && m && d && t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : '';
}

/** 비었거나 '전체'면 모든 과정. 알 수 없는 글자면 null */
export function readCourses(v: unknown): CourseId[] | null {
  const s = text(v).replace(/\s/g, '');
  if (!s || s === '전체') return [];
  const c = COURSES.map((x) => x.id).filter((id) => s.includes(courseLabel(id)));
  return c.length ? courseList(c) : null;
}

export function readRows(rows: unknown[][], year: number): { items: Draft[]; problems: string[] } {
  const at = rows.findIndex((r) => text(r[0]) === HEAD[0]);
  if (at < 0) throw new Error("학사일정을 찾지 못했습니다. '시작일' 줄이 있는 양식인지 확인해 주세요. 양식은 '엑셀 양식 내려받기'로 받을 수 있습니다.");
  const items: Draft[] = [];
  const problems: string[] = [];
  rows.slice(at + 1).forEach((r, i) => {
    if (!r.slice(0, 4).some((v) => text(v))) return;
    const line = `${at + i + 2}째 줄`;
    const name = text(r[2]);
    const from = readDate(r[0], year);
    const to = text(r[1]) ? readDate(r[1], year) : from;
    const c = readCourses(r[3]);
    if (!name) problems.push(`${line}: 행사 이름이 비어 있어 건너뜀`);
    else if (privateIn(name)) problems.push(`${line}: ${privateIn(name)}`);
    else if (!from || !to) problems.push(`${line}: ${name}의 날짜를 읽지 못해 건너뜀`);
    else if (to < from) problems.push(`${line}: ${name}의 끝나는 날이 시작일보다 빨라 건너뜀`);
    else if (from < yearStart(year) || to > yearEnd(year)) problems.push(`${line}: ${name}의 날짜가 ${year}학년도가 아니어서 건너뜀`);
    else if (!c) problems.push(`${line}: ${name}의 과정을 읽지 못해 건너뜀(초, 중, 고, 전공과 가운데 적기)`);
    else items.push({ name: name.slice(0, 60), from, to, c, h: isHoliday(from, to) });
  });
  return { items: items.sort(byDate), problems };
}

export async function readScheduleFile(file: File, year: number) {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  let sheets: { data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(file)) as { data: unknown[][] }[];
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다.');
  }
  return readRows(sheets[0]?.data ?? [], year);
}

/** 지금 일정이 있으면 채워서, 없으면 빈 양식으로 */
export async function downloadScheduleForm(items: ScheduleItem[], year: number) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const border = { borderStyle: 'thin' as const, borderColor: '#BBBBBB' };
  const cell = (value: string) => ({ value, type: String, format: '@', ...border });
  const blank = Array.from({ length: 20 }, () => ['', '', '', '']);
  const data = [
    [{ value: `${year}학년도 학사일정. 하루짜리 행사는 끝나는 날을 비워 둡니다. 과정은 '초, 중'처럼 적고, 모든 과정이면 비워 둡니다.`, type: String }],
    HEAD.map((value) => ({ value, type: String, fontWeight: 'bold' as const, backgroundColor: '#F3E6EC', align: 'center' as const, ...border })),
    ...[...items.map((x) => [x.from, x.to === x.from ? '' : x.to, x.name, x.c.map(courseLabel).join(', ')]), ...blank].map((r) => r.map(cell)),
  ];
  await writeXlsxFile([{ data, sheet: '학사일정', columns: [{ width: 14 }, { width: 14 }, { width: 34 }, { width: 16 }] }] as never).toFile(`${year}학년도 학사일정_양식.xlsx`);
}
