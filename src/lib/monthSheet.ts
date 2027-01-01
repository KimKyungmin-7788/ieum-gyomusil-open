// 월중행사표(A4). 화면 미리보기, 인쇄, 한글 파일이 같은 내용(Part)을 쓴다.
import { paperHtml, SIZES, type PaperCell, type Part } from '../myclass/paper';
import { weekLanes, yearOf, type ScheduleItem } from './schedule';
import { courseLabel } from './timetable';

export type Shape = 'calendar' | 'list';
/** month: 'YYYY-MM' */
export type SheetData = { month: string; school: string; events: { date: string; content: string; dept: string }[]; bands: ScheduleItem[]; holidays: Map<string, string> };
type Size = (typeof SIZES)[number];
/** 종이 안쪽 크기(mm). 여백 12mm를 뺀 A4 */
export const PAGE = { calendar: { w: 273, h: 186 }, list: { w: 186, h: 273 } };

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const bandName = (x: ScheduleItem) => (x.c.length ? `${x.name} (${x.c.map(courseLabel).join('·')})` : x.name);
const daysOf = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
const weekday = (d: string) => new Date(`${d}T00:00`).getDay();

export const sheetTitle = (d: SheetData) => `${Number(d.month.slice(0, 4))}년 ${Number(d.month.slice(5))}월 월중행사`;
const head = (d: SheetData): Part => ({
  widths: [1, 2, 1],
  cells: [`${yearOf(`${d.month}-01`)}학년도`, sheetTitle(d), d.school].map((text, c) => ({ r: 0, c, text, bare: true, center: true, tight: true, look: c === 1 ? 'title' : 'body' })),
});

/** heights: 주(달력형)나 줄(목록형)마다 맨 아래 칸의 높이(mm) */
export function sheetParts(d: SheetData, shape: Shape, size: Size, heights: number[] = []): Part[] {
  const look = (n: 'body' | 'bold' | 'red') => `${n}${size}` as const;
  const days = daysOf(d.month);
  const cells: PaperCell[] = [];
  const isRed = (day: string) => weekday(day) === 0 || d.holidays.has(day);
  const eventsOf = (day: string) => d.events.filter((e) => e.date === day);

  if (shape === 'calendar') {
    WEEK.forEach((text, c) => cells.push({ r: 0, c, text, shade: true, center: true, tight: true, look: look(c ? 'bold' : 'red') }));
    let r = 1;
    const pad = weekday(days[0]);
    for (let w = 0; w * 7 < pad + days.length; w++) {
      const week = WEEK.map((_, i) => days[w * 7 + i - pad] ?? '');
      week.forEach((day, c) =>
        cells.push({ r, c, tight: true, sides: 'LRT', look: look(day && isRed(day) ? 'red' : 'bold'), text: day && `${Number(day.slice(8))}${d.holidays.has(day) ? ` ${d.holidays.get(day)}` : ''}` }),
      );
      r++;
      const lanes = weekLanes(d.bands, week);
      for (let l = 0; l < Math.max(...lanes.map((x) => x.length)); l++, r++) {
        for (let c = 0; c < 7; ) {
          const x = lanes[c][l];
          let cs = 1;
          while (x && c + cs < 7 && lanes[c + cs][l] === x) cs++;
          cells.push(x ? { r, c, cs, tight: true, shade: true, look: look('bold'), text: bandName(x) } : { r, c, tight: true, sides: 'LR', look: look('body'), text: '' });
          c += cs;
        }
      }
      week.forEach((day, c) =>
        cells.push({ r, c, tight: true, sides: 'LRB', h: heights[w], look: look('body'), text: eventsOf(day).map((e) => `·\u00a0${e.content} (${e.dept})`).join('\n') }),
      );
      r++;
    }
    return [head(d), { widths: [2, 3, 3, 3, 3, 3, 2], cells }];
  }

  ['일', '요일', '행사 내용', '주관'].forEach((text, c) => cells.push({ r: 0, c, text, shade: true, center: true, tight: true, look: look('bold') }));
  let r = 1;
  days.forEach((day, n) => {
    const rows = [
      ...(d.holidays.has(day) ? [{ text: d.holidays.get(day)!, dept: '', look: look('red') }] : []),
      ...d.bands
        .filter((x) => x.from === day || (n === 0 && x.from < day && x.to >= day))
        .map((x) => ({ text: bandName(x) + (x.to > day ? ` (~${x.to.slice(0, 7) === d.month ? '' : `${Number(x.to.slice(5, 7))}월 `}${Number(x.to.slice(8))}일)` : ''), dept: '학사일정', look: look('bold') })),
      ...eventsOf(day).map((e) => ({ text: e.content, dept: e.dept, look: look('body') })),
    ];
    if (!rows.length) rows.push({ text: '', dept: '', look: look('body') });
    [String(n + 1), WEEK[weekday(day)]].forEach((text, c) => cells.push({ r, c, rs: rows.length, text, center: true, tight: true, look: look(isRed(day) ? 'red' : 'bold') }));
    rows.forEach((x, i) => {
      const edge = { tight: true, h: heights[r - 1], ...(rows.length > 1 && { sides: i === 0 ? ('LRT' as const) : i === rows.length - 1 ? ('LRB' as const) : ('LR' as const) }) };
      cells.push({ r, c: 2, text: x.text, look: x.look, ...edge }, { r, c: 3, text: x.dept, look: look('body'), ...edge });
      r++;
    });
  });
  return [head(d), { widths: [12, 12, 128, 34], cells }];
}

const MM = 96 / 25.4;

/** 한 장에 들어가는 가장 큰 글자를 고르고, 남는 높이를 나눠 채운다. 가장 작은 글자로도 넘치면 다음 장으로 이어진다. */
export function fitSheet(d: SheetData, shape: Shape): { parts: Part[]; onePage: boolean } {
  const box = document.createElement('div');
  box.className = 'ms-measure'; // 인쇄 중에 다시 재도 숨지 않는다(styles.css)
  box.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${PAGE[shape].w}mm`;
  document.body.append(box);
  const max = (PAGE[shape].h - 10) * MM; // 한글 파일은 표 앞뒤에 빈 줄이 더 생겨 10mm를 남긴다
  try {
    for (const size of SIZES) {
      box.innerHTML = paperHtml(sheetParts(d, shape, size));
      const room = max - box.offsetHeight;
      if (room < 0) continue;
      const rows = [...box.querySelectorAll('table')[1].rows].slice(1).map((tr) => tr.getBoundingClientRect().height);
      if (shape === 'list') return { parts: sheetParts(d, shape, size, rows.map((h) => (h + Math.min(room / rows.length, 5)) / MM)), onePage: true };
      // 달력형: 낮은 주부터 채워 주마다 높이를 고르게 한다
      const ends = sheetParts(d, shape, size).flatMap((p) => ('cells' in p ? p.cells.filter((c) => c.sides === 'LRB' && c.c === 0).map((c) => c.r - 1) : []));
      const weeks = ends.map((end, i) => rows.slice(i ? ends[i - 1] + 1 : 0, end + 1).reduce((a, b) => a + b, 0));
      const total = weeks.reduce((a, b) => a + b, 0) + room;
      let low = 0, high = total;
      for (let i = 0; i < 30; i++) {
        const mid = (low + high) / 2;
        if (weeks.reduce((a, h) => a + Math.max(h, mid), 0) > total) high = mid;
        else low = mid;
      }
      return { parts: sheetParts(d, shape, size, ends.map((end, i) => (rows[end] + Math.max(0, low - weeks[i])) / MM)), onePage: true };
    }
    return { parts: sheetParts(d, shape, SIZES[SIZES.length - 1]), onePage: false };
  } finally {
    box.remove();
  }
}
