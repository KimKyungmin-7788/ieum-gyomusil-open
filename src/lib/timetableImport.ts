// 통일 양식 시간표 엑셀을 읽는다. 엑셀 부품은 파일을 고를 때만 불러온다. docs/TIMETABLE-PLAN.md 3장
// 시트 이름: 초 / 중 / 고 / 전공과. 시트 안: '학급 | 1-1 | 담임 | 이름' 줄, 요일 줄, 교시 줄들. 칸 첫 줄 과목, 둘째 줄 교사.
import { hideTeachers, privateIn } from './privacy';
import { COURSES, DAYS, cellKey, type CourseId, type TtCell, type TtClass } from './timetable';

export type ParsedCourse = { course: CourseId; classes: TtClass[]; problems: string[]; lessons: number };

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const EMPTY = new Set(['', 'x', 'X', '×', '-', '–']);
// '교사G(21)', '교사B 2학기' 같은 덧붙은 글자를 떼고 이름만
const cleanName = (s: string) => s.replace(/\(\s*\d+\s*(시수)?\s*\)/g, '').replace(/\s+\d학기$/, '').trim();

// 엑셀이 '1-1'을 날짜로 바꿨으면 되돌린다.
function className(v: unknown) {
  if (v instanceof Date) return `${v.getUTCMonth() + 1}-${v.getUTCDate()}`;
  return text(v).replace(/\s+/g, ' ');
}

function sheetCourse(name: string): CourseId | null {
  const n = name.replace(/[\s()]/g, '');
  if (n === '전공과' || n === '전') return 'major';
  const hit = COURSES.find((c) => c.label === n);
  return hit ? hit.id : null;
}

type Raw = { lines: string[]; at: string };

function parseSheet(course: CourseId, data: unknown[][]): ParsedCourse {
  const problems: string[] = [];
  const blocks: { name: string; homeroom: string; raw: Record<string, Raw> }[] = [];
  let cur: (typeof blocks)[number] | null = null;
  let dayCols: number[] = [];

  data.forEach((row, i) => {
    const first = text(row[0]);
    if (first === '학급') {
      const name = className(row[1]);
      const homeroom = cleanName(text(row[2]) === '담임' ? text(row[3]) : text(row[3] ?? row[2]));
      if (!name) problems.push(`${i + 1}째 줄: 학급 이름이 비어 있어 이 학급을 건너뜀`);
      cur = name ? { name, homeroom, raw: {} } : null;
      if (cur) blocks.push(cur);
      dayCols = [];
      return;
    }
    if (!cur) return;
    const cells = row.map(text);
    if (cells.every((c) => !c)) {
      cur = null;
      return;
    }
    const days = DAYS.map((d) => cells.findIndex((c) => c === d || c === `${d}요일`));
    if (days.filter((x) => x >= 0).length >= 3) {
      dayCols = days;
      return;
    }
    const p = Number(first.match(/^(\d{1,2})/)?.[1]);
    if (!p || dayCols.length === 0) return;
    dayCols.forEach((col, d) => {
      if (col < 0) return;
      const v = cells[col];
      if (EMPTY.has(v)) return;
      const lines = v.split(/\n/).map((x) => x.trim()).filter(Boolean);
      cur!.raw[cellKey(d + 1, p)] = { lines, at: `${cur!.name} ${DAYS[d]} ${p}교시` };
    });
  });

  // 괄호 안이 교사인지 가리기 위한 이름 목록: 담임들과 괄호 없는 둘째 줄 이름들
  const known = new Set<string>();
  for (const b of blocks) {
    if (b.homeroom) known.add(b.homeroom);
    for (const r of Object.values(b.raw)) if (r.lines[1] && !r.lines[1].startsWith('(')) known.add(cleanName(r.lines[1]));
  }

  const seen = new Set<string>();
  let lessons = 0;
  const classes: TtClass[] = [];
  for (const b of blocks) {
    if (seen.has(b.name)) {
      problems.push(`학급 '${b.name}'이 두 번 나와 뒤의 것을 건너뜀`);
      continue;
    }
    seen.add(b.name);
    const cells: Record<string, TtCell> = {};
    for (const [k, r] of Object.entries(b.raw)) {
      let s = r.lines[0];
      let t = '';
      const second = r.lines[1] ?? '';
      const inner = second.match(/^\(\s*([^()]+?)\s*\)+$/)?.[1] ?? '';
      if (second && !second.startsWith('(')) t = cleanName(second);
      else if (inner && known.has(inner)) t = inner;
      else if (second) s = `${s}${second}`; // '일상생활' + '(자립)'
      if (!second) {
        const m = s.match(/^(.+?)\(\s*([^()]+?)\s*\)+$/);
        if (m && known.has(m[2])) {
          s = m[1].trim();
          t = m[2];
        }
      }
      if (r.lines.length > 2) problems.push(`${r.at}: 세 줄 이상이라 앞의 두 줄만 읽음`);
      if (s.length > 30) {
        problems.push(`${r.at}: 과목 이름이 길어 30자에서 자름`);
        s = s.slice(0, 30);
      }
      cells[k] = t && t !== b.homeroom ? { s, t: t.slice(0, 20) } : { s };
      lessons += 1;
    }
    classes.push({ name: b.name.slice(0, 20), homeroom: b.homeroom.slice(0, 20), cells });
  }
  if (classes.length > 40) problems.push('학급이 40개를 넘어 앞의 40개만 넣음');
  return { course, classes: classes.slice(0, 40), problems, lessons };
}

export async function readTimetableFile(file: File): Promise<ParsedCourse[]> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(file)) as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다.');
  }
  const out: ParsedCourse[] = [];
  for (const s of sheets) {
    const course = sheetCourse(s.sheet);
    if (!course || out.some((x) => x.course === course)) continue;
    const parsed = parseSheet(course, s.data);
    // 채우지 않은 양식 시트(수업도 담임도 없음)는 없는 과정으로 본다. 넣으면 있던 시간표가 빈 표로 바뀐다.
    if (parsed.lessons > 0 || parsed.classes.some((c) => c.homeroom)) out.push(parsed);
  }
  if (out.length === 0)
    throw new Error("시간표를 찾지 못했습니다. 시트 이름이 '초', '중', '고', '전공과'이고 '학급' 줄이 있는 통일 양식인지 확인해 주세요. 양식은 '양식 내려받기'로 받을 수 있습니다.");
  // 교사 이름은 여기서 가린다. 과정이 달라도 같은 사람은 같은 이름이 되도록 파일 전체를 한꺼번에 본다.
  const { groups, twins } = hideTeachers(out.map((p) => p.classes));
  for (const c of groups.flat()) for (const x of Object.values(c.cells)) if (privateIn(x.s)) throw new Error(`${c.name}: ${privateIn(x.s)}`);
  return out.map((p, i) => ({ ...p, classes: groups[i], problems: i === 0 && twins.length ? [`가린 이름이 같은 선생님은 번호로 나눔: ${twins.join(', ')}`, ...p.problems] : p.problems }));
}
