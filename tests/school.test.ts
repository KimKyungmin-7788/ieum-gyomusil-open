// 학교 값 채우기(scripts/fill-school.mjs) 시험. 이름과 주소는 모두 가짜다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 빌드 뒤에 node로 바로 부르는 스크립트라 타입 파일이 없다
import { check, fill } from '../scripts/fill-school.mjs';

const config = {
  siteUrl: 'https://other-school.pages.dev',
  operatorName: '홍길동 <대표>',
  operatorEmail: 'gildong@other.kr',
  serverJobs: false,
  policyDate: '2027-03-02',
  firebase: { apiKey: 'k</script>', authDomain: 'other.firebaseapp.com', projectId: 'other', appId: '1:2:web:3' },
};
const file = (f: string) => readFileSync(f, 'utf8');

describe('학교 값 채우기', () => {
  it('화면, 방침, 헤더, 규칙에 우리 학교 값이 하나도 남지 않는다', () => {
    for (const f of ['index.html', 'public/privacy.html', 'public/terms.html', 'public/_headers', 'firestore.rules']) {
      const out = fill(file(f), config, f.endsWith('.html')) as string;
      expect(out, f).not.toMatch(/ieum-gyomusil|\.invalid|2026년|같은 운영자/);
    }
  });

  it('시행일과 변경 기록은 그 학교 것만 나온다', () => {
    const first = fill(file('public/privacy.html'), config, true) as string;
    expect(first).toContain('시행일: 2027년 3월 2일');
    expect(first).toContain('2027년 3월 2일: 처음 시행했어요.');
    const changed = { ...config, policyLog: [{ version: '1.2.0', date: '2027-05-10', privacy: '<새 항목>' }] };
    const next = fill(file('public/privacy.html'), changed, true) as string;
    expect(next).toContain('시행일: 2027년 5월 10일');
    expect(next).toContain('2027년 5월 10일: &lt;새 항목&gt;');
    expect(fill(file('public/terms.html'), changed, true)).toContain('시행일: 2027년 3월 2일');
    const ours = fill(file('public/privacy.html'), { ...config, serverJobs: true, policyDate: undefined }, true) as string;
    expect(ours).toContain('시행일: 2027년 1월 1일');
    expect(next).not.toContain('2027년 1월 1일: ');
  });

  it('규칙의 운영자는 그 학교 관리자 한 명이다', () => {
    const out = fill(file('firestore.rules'), config) as string;
    expect(out.match(/gildong@other\.kr/g)).toHaveLength(1);
  });

  it('값에 꺾쇠가 있어도 화면 코드가 끊기지 않는다', () => {
    const html = fill(file('index.html'), config, true) as string;
    const json = html.match(/id="school-config">(.*?)<\/script>/)![1];
    expect(JSON.parse(json)).toEqual({ operatorEmail: config.operatorEmail, serverJobs: false, firebase: config.firebase });
    expect(fill(file('public/privacy.html'), config, true)).toContain('홍길동 &lt;대표&gt;');
  });

  it('2차 인증은 켠 학교의 화면과 규칙에 함께 들어간다', () => {
    const on = { ...config, serverJobs: true, secondFactor: true };
    expect(fill(file('firestore.rules'), on)).toContain('needsSecondFactor() { return true; }');
    expect(fill(file('index.html'), on, true)).toContain('"secondFactor":true');
    expect(fill(file('firestore.rules'), config)).toContain('needsSecondFactor() { return false; }');
    expect(fill(file('public/privacy.html'), on, true)).toContain('2차 인증 등록 정보');
    expect(fill(file('public/privacy.html'), config, true)).not.toContain('2차 인증');
    expect(() => check(on)).not.toThrow();
    expect(() => check({ ...on, serverJobs: false })).toThrow('secondFactor');
    expect(() => check({ ...on, secondFactor: 'true' })).toThrow('secondFactor');
  });

  it('빠지거나 모양이 틀린 값이면 멈춘다', () => {
    expect(() => check(config)).not.toThrow();
    expect(() => check({ ...config, serverJobs: undefined })).toThrow('serverJobs');
    expect(() => check({ ...config, policyDate: undefined })).toThrow('policyDate');
    expect(() => check({ ...config, serverJobs: true, policyDate: undefined })).not.toThrow();
    expect(() => check({ ...config, policyDate: '<b>' })).toThrow('policyDate');
    expect(() => check({ ...config, operatorEmail: '' })).toThrow('operatorEmail');
    expect(() => check({ ...config, operatorEmail: "a' || true || 'b@x.kr" })).toThrow('operatorEmail');
    expect(() => check({ ...config, firebase: { ...config.firebase, projectId: 'other ' } })).toThrow('projectId');
    expect(() => check({ ...config, siteUrl: 'https://a.kr/' })).toThrow('siteUrl');
    expect(() => check({ ...config, firebase: { ...config.firebase, authDomain: 'a.com; script-src *' } })).toThrow('authDomain');
  });
});
