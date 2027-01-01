// 시수현황: 과목별·교사별 주당 시수. 기대값은 손으로 센 것이다.
import { expect, it, vi } from 'vitest';

vi.mock('../src/firebase', () => ({ auth: {}, db: null }));
const { hoursOf, lessonsByTeacher, specialists, subjectHours, teacherHours, teachersIn } = await import('../src/lib/timetable');
type Tt = import('../src/lib/timetable').Timetable;

const high: Tt = {
  periods: [],
  classes: [
    { name: '1-1', homeroom: '하담임', cells: { '1-1': { s: '국어' }, '1-2': { s: '체육', t: '박체육' }, '2-1': { s: '국어' }, '2-2': { s: '진로와  직업', t: '가전담' } } },
    { name: '1-2', homeroom: '나담임', cells: { '1-1': { s: '국어' }, '1-2': { s: '체육', t: '박체육' }, '3-1': { s: '진로와\n직업 ' }, '3-2': { s: '일상생활(자립)' }, '3-3': { s: '일상생활(댄스)' } } },
  ],
};
const middle: Tt = { periods: [], classes: [{ name: '2-1', homeroom: '가전담', cells: { '1-2': { s: '체육', t: '박체육' }, '4-1': { s: '국어' } } }] };
const tts = { high, middle }, teachers = lessonsByTeacher(tts);

it('과목마다 학급별 시수를 세고 많은 과목부터 놓는다', () => {
  expect(subjectHours(high)).toEqual([
    { name: '국어', hours: [2, 1], sum: 3 },
    { name: '진로와 직업', hours: [1, 1], sum: 2 },
    { name: '체육', hours: [1, 1], sum: 2 },
    { name: '일상생활(댄스)', hours: [0, 1], sum: 1 },
    { name: '일상생활(자립)', hours: [0, 1], sum: 1 },
  ]);
});

it('합반은 교사 1시간으로 세고, 다른 과정 수업은 따로 센다', () => {
  expect(teacherHours(teachers.get('박체육')!)).toEqual({ hours: [0, 1, 1, 0], sum: 2, joint: 1 });
  expect(teacherHours(teachers.get('나담임')!)).toEqual({ hours: [0, 0, 4, 0], sum: 4, joint: 0 });
  expect(hoursOf(specialists(high).find(([n]) => n === '박체육')![1])).toBe(1);
});

it('교사는 그 과정 담임을 학급 순서로, 나머지는 가나다순으로 놓는다', () => {
  expect(teachersIn(tts, teachers, 'high')).toEqual(['하담임', '나담임', '가전담', '박체육']);
  expect(teachersIn(tts, teachers, 'elem')).toEqual([]);
});
