import { formatCode } from './code';
import { school } from './school';

// 교직원이 들어오는 주소. 체험 사이트는 예시 주소를 보인다.
export const inviteLink = school.exampleLink ?? location.origin;

// 교내 메신저에 붙여 넣을 안내문
export const inviteText = (schoolName: string, code: string) =>
  `${schoolName} 온라인 교무실입니다.
${inviteLink}
학교 코드: ${formatCode(code)}
구글 계정으로 로그인하고 처음 한 번만 학교 코드, 본인 이름, 교실명을 넣어 신청해 주세요. 승인되면 다음부터는 바로 들어갑니다.`;
