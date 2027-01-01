// 매뉴얼: 낱말과 문장으로 찾기, 한글 파일에서 글 읽기, 개인정보로 보이는 글 찾기, 나눠 담기
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { joinLines, readHwpx, readManualFile, type PdfLine } from '../src/lib/manualFile';
import { excerpt, findIn, marks, type ManualText } from '../src/lib/manualFind';
import { findPrivate, toParts } from '../src/lib/manuals';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));

const book = (id: string, title: string, ...pages: string[]): ManualText => ({ id, title, pages: pages.map((t, i) => ({ n: i + 1, t })) });
const BOOKS = [
  book('a', '학교 안전사고 처리', '1. 미리 하는 일\n복도와 놀이터를 살핀다.', '2. 사고가 났을 때\n학생이 다쳤을 때는 먼저 보건실에 알리고, 부상 정도를 살핀 뒤 보호자에게 연락한다.\n병원에 갈 때는 교직원 한 명이 함께 간다.', '안전사고 기록은 그날 안에 적어 학생부에 낸다.'),
  book('b', '투약과 응급 대응', '약은 투약 의뢰서와 함께 받아 보건실에 둔다.', '응급 상황이면 119에 먼저 신고하고 보건교사를 부른다.'),
  book('c', '출결과 결석 처리', '결석 신고서는 다시 등교한 날부터 5일 안에 받는다.', '통학버스가 늦어 지각한 것은 출결에 넣지 않는다.'),
  book('d', '물품 구입 신청', '물품은 필요한 날 10일 전까지 구입 요구서를 낸다. 약속한 날을 지킨다.'),
];
const at = (words: string) => findIn(BOOKS, words).hits.map((h) => `${h.id}${h.n}`);

describe('매뉴얼 찾기', () => {
  it('문장으로 물으면 가장 잘 맞는 쪽이 먼저 나오고 비슷한 낱말도 함께 찾는다', () => {
    for (const q of ['학생이 다쳤을 때', '아이가 다쳤을 때 누구에게 알려야 해', '학생이 다치면 어떻게 하나요?']) expect(at(q)[0]).toBe('a2');
    const f = findIn(BOOKS, '학생이 다쳤을 때');
    expect(f.also).toEqual(expect.arrayContaining(['부상', '안전사고', '응급']));
    expect(f.hits.map((h) => `${h.id}${h.n}`)).toEqual(expect.arrayContaining(['a3', 'b2']));
  });
  it('조사를 떼고, 띄어쓰기와 대소문자가 달라도 찾는다', () => {
    expect(at('결석신고서는')[0]).toBe('c1');
    expect(at('통학 버스가 늦으면')[0]).toBe('c2');
    expect(at('병원에')).toEqual(['a2']);
    expect(findIn([book('x', 'IT', 'Wi-Fi 연결은 정보부')], 'WI-FI').hits).toHaveLength(1);
  });
  it('제목 줄과 설명이 똑같이 맞으면 설명을 고른다', () => {
    expect(findIn([book('x', '보건', '1. 투약\n약은 투약 의뢰서와 함께 받는다.')], '투약').hits[0].line).toBe(1);
  });
  it('없는 내용은 지어내지 않는다', () => {
    for (const q of ['교직원 주차 자리', '드론', '???', '   ']) expect(at(q)).toEqual([]);
  });
  it('한 글자 낱말은 다른 말의 일부로 걸리지 않는다', () => {
    expect(at('약')).toEqual(['b1']);
    expect(at('약을 언제 줘요')[0]).toBe('b1');
    const fire = book('f', '대피', '사고가 났을 때', '화재 경보가 울리면 운동장에 모인다.');
    expect(findIn([fire], '불이 났을 때').hits.map((h) => h.n)).toEqual([2]);
  });
  it('함께 찾은 낱말은 결과에 정말 나온 것만 적는다', () => {
    const f = findIn(BOOKS, '아이가 결석하면');
    expect(f.also.every((w) => f.hits.some((h) => h.text.includes(w)))).toBe(true);
  });
  it('색칠할 자리는 겹치지 않고 띄어 쓴 낱말도 잇는다', () => {
    expect(marks('통학 버스와 통학버스', ['통학버스', '버스'])).toEqual([[0, 5], [7, 11]]);
    const long = `${'가나다 '.repeat(60)}안전사고 ${'라마바 '.repeat(60)}`;
    expect(excerpt(long, ['안전사고'])).toMatch(/^… .*안전사고.* …$/);
    expect(excerpt('가'.repeat(400) + '안전사고', ['안전사고'])).toContain('안전사고');
  });
  it('500쪽 매뉴얼 6권도 1초 안에 찾는다', () => {
    const big = Array.from({ length: 6 }, (_, b) => book(`${b}`, `책 ${b}`, ...Array.from({ length: 500 }, (_, i) => Array.from({ length: 25 }, (_, j) => `${i} ${j} 물품은 필요한 날 10일 전까지 구입 요구서를 낸다`).join('\n'))));
    const t = performance.now();
    expect(findIn(big, '아이가 다쳤을 때 물품 구입').hits.length).toBeLessThanOrEqual(30);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

const p = (t: string, segs: number[], attrs = '') => `<hp:p id="0" ${attrs}><hp:run charPrIDRef="0"><hp:t>${t}</hp:t></hp:run><hp:linesegarray>${segs.map((v) => `<hp:lineseg textpos="0" vertpos="${v}" horzpos="0"/>`).join('')}</hp:linesegarray></hp:p>`;
const hwpx = (...sections: string[]) => zipSync(Object.fromEntries(sections.map((s, i) => [`Contents/section${i}.xml`, strToU8(`<?xml version="1.0"?><hs:sec xmlns:hs="a" xmlns:hp="b">${s}</hs:sec>`)])));
const cell = (t: string) => `<hp:tc><hp:subList>${p(t, [0])}</hp:subList></hp:tc>`;

describe('매뉴얼 파일 읽기', () => {
  it('한글 파일은 줄 자리가 위로 돌아갈 때, 쪽 나누기, 새 구역에서 다음 쪽으로 센다', () => {
    const pages = readHwpx(hwpx(p('첫 쪽', [0]) + p('이어지는 글', [1000, 2000]) + p('둘째 쪽', [0]) + p('나눈 쪽', [0], 'pageBreak="1"'), p('새 구역', [0])));
    expect(pages.map((t) => t.trim())).toEqual(['첫 쪽\n이어지는 글', '둘째 쪽\n나눈 쪽'.split('\n')[0], '나눈 쪽', '새 구역']);
  });
  it('쪽을 넘어가는 문단 뒤의 글은 다음 쪽에 둔다', () => {
    expect(readHwpx(hwpx(p('앞', [0]) + p('넘어감', [60000, 0]) + p('뒤', [1000]))).map((t) => t.trim())).toEqual(['앞\n넘어감', '뒤']);
  });
  it('표의 한 줄은 한 문단으로 잇고, 머리말과 메모는 빼며, 특수 글자를 되돌린다', () => {
    const table = `<hp:p id="0"><hp:run><hp:tbl><hp:tr>${cell('구분')}${cell('담당')}</hp:tr><hp:tr>${cell('사고')}${cell('A&amp;B &#44032;')}</hp:tr></hp:tbl></hp:run></hp:p>`;
    const header = `<hp:p><hp:run><hp:ctrl><hp:header><hp:subList>${p('머리말', [0])}</hp:subList></hp:header></hp:ctrl><hp:ctrl><hp:fieldBegin type="MEMO"><hp:subList>${p('메모', [0])}</hp:subList></hp:fieldBegin></hp:ctrl><hp:t>본문<hp:lineBreak/>둘째<hp:tab width="1"/>줄</hp:t></hp:run></hp:p>`;
    const text = readHwpx(hwpx(header + table)).join('\n');
    expect(text.split('\n').filter((l) => l.trim())).toEqual(['본문', '둘째 줄', '구분 | 담당', '사고 | A&B 가']);
  });
  it('구역이 열 개가 넘어도 차례대로 읽는다', () => {
    expect(readHwpx(hwpx(...Array.from({ length: 12 }, (_, i) => p(`구역${i}`, [0])))).map((t) => t.trim())).toEqual(Array.from({ length: 12 }, (_, i) => `구역${i}`));
  });
  it('줄 정보가 없어 한 쪽이 너무 길면 나눈다', () => {
    const pages = readHwpx(hwpx(Array.from({ length: 200 }, (_, i) => p(`${i} ${'가'.repeat(50)}`, [])).join('')));
    expect(pages.length).toBeGreaterThan(5);
    expect(pages.join('').match(/가{50}/g)).toHaveLength(200);
  });
  it('읽지 못하는 파일은 까닭과 할 일을 알린다', async () => {
    const f = (name: string, data: Uint8Array = strToU8('x')) => readManualFile(new File([data as BlobPart], name));
    await expect(f('a.hwp')).rejects.toThrow('hwpx나 PDF로 저장');
    await expect(f('a.docx')).rejects.toThrow('PDF나 hwpx');
    await expect(f('a.hwpx')).rejects.toThrow('손상');
    await expect(f('a.hwpx', zipSync({ 'Contents/section0.xml': strToU8('암호문') }))).rejects.toThrow('암호');
    await expect(f('a.hwpx', hwpx(p(' ', [0])))).rejects.toThrow('글자가 거의 없는');
    const ok = await f('안내.hwpx', hwpx(p('교실 이동 안내입니다. 조용히 걷습니다.', [0]) + p('', [0]) + p('셋째 쪽 글이 여기에 있습니다. 끝.', [0], 'pageBreak="1"')));
    expect([ok.kind, ok.pages.map((x) => x.t)]).toEqual(['hwpx', ['교실 이동 안내입니다. 조용히 걷습니다.', '셋째 쪽 글이 여기에 있습니다. 끝.']]);
  });
  it('PDF의 줄을 문단으로 잇는다', () => {
    const l = (text: string, y: number, right = 500, size = 10): PdfLine => ({ text, y, right, size });
    expect(joinLines([l('제목', 800, 200, 16), l('긴 문장이 오른쪽 끝까지', 780), l('이어진다.', 764, 120), l('새 문단', 748, 100), l('1. 번호', 732), l('2. 번호', 716)])).toBe('제목\n긴 문장이 오른쪽 끝까지 이어진다.\n새 문단\n1. 번호\n2. 번호');
    const long = joinLines(Array.from({ length: 40 }, (_, i) => l(`${'가나다라마바사 '.repeat(5)}했다.`, 800 - i * 16)));
    expect(Math.max(...long.split('\n').map((x) => x.length))).toBeLessThan(400);
  });
});

describe('매뉴얼 개인정보 확인', () => {
  const kinds = (t: string) => findPrivate([{ n: 3, t }])[0]?.kinds ?? [];
  it('휴대전화 번호와 주민등록번호로 보이는 글을 찾는다', () => {
    for (const t of ['담당 010-1234-5678', '01012345678로', '010 1234 5678', '010.123.4567']) expect(kinds(t)).toEqual(['휴대전화 번호']);
    expect(kinds('120304-3123456')).toEqual(['주민등록번호']);
  });
  it('119, 학교 전화, 문서 번호, 날짜는 막지 않는다', () => {
    for (const t of ['119에 신고', '교무실 033-123-4567', '제2010-1234호', '2026-12-31', '정보부-20101 (2026. 9. 1.)']) expect(kinds(t)).toEqual([]);
  });
});

it('글이 많으면 60만 바이트씩 나눠 담고 순서를 지킨다', () => {
  const pages = Array.from({ length: 300 }, (_, i) => ({ n: i + 1, t: '가'.repeat(1500) }));
  const parts = toParts(pages);
  expect(parts.length).toBe(3);
  expect(parts.flat()).toEqual(pages);
});
