// 주간업무: 주 계산과 엑셀 내려받기. 엑셀 부품은 버튼을 누를 때만 불러온다.
import { currentAcademicYear } from './year';
import type { WeeklyItem } from './types';

export const WEEKDAY_NAMES = ['월', '화', '수', '목', '금'];

export function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseYmd(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// 그 날이 든 주의 월요일
export function mondayOf(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

export function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

// 월~금 다섯 날
export function weekDays(monday: Date) {
  return Array.from({ length: 5 }, (_, i) => addDays(monday, i));
}

// 몇 월 몇째 주인지: 그 주 목요일이 든 달로 센다. 예: 2026-12-14 주 → 12월 3주
export function weekInfo(monday: Date) {
  const thu = addDays(monday, 3);
  const fri = addDays(monday, 4);
  const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
  return {
    year: currentAcademicYear(thu),
    label: `${thu.getMonth() + 1}월 ${Math.floor((thu.getDate() - 1) / 7) + 1}주(${md(monday)}~${md(fri)})`,
  };
}

// 화면 제목: '2026년 12월 2주' (몇째 주는 weekInfo와 같은 셈)
export function weekTitle(monday: Date) {
  const thu = addDays(monday, 3);
  return `${thu.getFullYear()}년 ${thu.getMonth() + 1}월 ${Math.floor((thu.getDate() - 1) / 7) + 1}주`;
}

export type DayRow = { date: string; items: (WeeklyItem & { fromEvents: boolean })[] };

export async function downloadWeekly(monday: Date, days: DayRow[], notice: string, schoolName: string) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const { year, label } = weekInfo(monday);
  const line = { borderStyle: 'thin' as const, borderColor: '#000000' };
  const box = (value: string, extra: Record<string, unknown> = {}) => ({ value, type: String, ...line, alignVertical: 'center' as const, wrap: true, ...extra });
  const mid = { align: 'center' as const };
  const data: unknown[][] = [
    [{ value: '주간업무계획', fontWeight: 'bold' as const, fontSize: 16, align: 'center' as const, columnSpan: 5 }, null, null, null, null],
    [{ value: `${year}학년도`, columnSpan: 2 }, null, { value: label, align: 'center' as const }, null, { value: schoolName, align: 'right' as const }],
    [box('요일', { ...mid, fontWeight: 'bold', backgroundColor: '#EEEEEE' }), box('월/일', { ...mid, fontWeight: 'bold', backgroundColor: '#EEEEEE' }),
      box('업 무 계 획', { ...mid, fontWeight: 'bold', backgroundColor: '#EEEEEE' }), box('주 관', { ...mid, fontWeight: 'bold', backgroundColor: '#EEEEEE' }),
      box('비 고', { ...mid, fontWeight: 'bold', backgroundColor: '#EEEEEE' })],
  ];
  days.forEach((day, i) => {
    const n = Math.max(day.items.length, 3);
    for (let r = 0; r < n; r++) {
      const it = day.items[r];
      data.push([
        r === 0 ? box(WEEKDAY_NAMES[i], { ...mid, rowSpan: n }) : null,
        r === 0 ? box(String(parseYmd(day.date).getDate()), { ...mid, rowSpan: n }) : null,
        box(it?.content ?? ''),
        box(it?.dept ?? ''),
        box(it?.note ?? ''),
      ]);
    }
  });
  data.push([box('공지사항', { ...mid, columnSpan: 2 }), null, box(notice, { columnSpan: 3, height: 60 }), null, null]);
  await writeXlsxFile(data as never, { columns: [{ width: 6 }, { width: 7 }, { width: 58 }, { width: 14 }, { width: 18 }] }).toFile(
    `주간업무계획_${ymd(monday)}.xlsx`,
  );
}
