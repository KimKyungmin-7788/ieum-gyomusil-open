// 온라인교무실에 개인정보가 저장되지 않게 막고, 이름을 가린다. 화면과 엑셀 읽기가 함께 쓴다.
// 주민등록번호와 휴대전화는 보안 규칙(firestore.rules의 isClean)에서도 한 번 더 막는다. 이름만 적은 글은 자동으로 가려낼 수 없다.

const SURNAME = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민나진지엄채천방공현함변염여추도소';

/** 어느 자리에서나 막는 번호 */
export const NUMBERS: [string, RegExp][] = [
  ['주민등록번호', /(?<!\d)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s?[-–]?\s?[1-8]\d{6}(?!\d)/],
  ['휴대전화 번호', /(?<!\d)01[016789][-–.\s]{0,3}\d{3,4}[-–.\s]{0,3}\d{4}(?!\d)/],
];
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;

// '홍길동 학생', '김OO 학부모', '학생(홍길동)'. 두 글자 이름은 '모든 학생'처럼 흔한 말과 겹쳐 많이 쓰는 성만 본다.
const ROLE = '(학생|학부모|보호자|어머니|아버지|부모님)';
const NAME = `(?:[${SURNAME}][가-힣]{2}|[김박최윤황][가-힣]|[가-힣][O○◯*＊][O○◯*＊가-힣]?)`;
const BEFORE = new RegExp(`(?<![가-힣])(${NAME})\\s*${ROLE}`, 'g');
const AFTER = new RegExp(`${ROLE}\\s*[(:]\\s*(${NAME})(?![가-힣])`, 'g');
const COMMON = ['방과후', '유치원', '장거리', '차상위', '고위험', '한부모', '장애인', '문제아', '최근', '김장', '성교육', '도우미', '조리원', '신청자', '지원자', '전입자', '전출자', '지각자', '유공자', '장학금', '최우수', '신입학', '전입학', '이주민', '전문대'];
const isCommon = (w: string) => COMMON.includes(w) || /[반부급생년과시의할될된한는던로적]$/.test(w);

function personIn(text: string) {
  for (const m of text.matchAll(BEFORE)) if (!isCommon(m[1])) return { found: m[0], role: m[2] };
  for (const m of text.matchAll(AFTER)) if (!isCommon(m[2])) return { found: m[0].replace(/[(:]\s*/, ' '), role: m[1] };
}

/** 저장할 수 없는 글이면 이유와 고칠 방법, 괜찮으면 빈 글자 */
export function privateIn(...texts: string[]): string {
  for (const raw of texts) {
    const text = raw.normalize('NFC');
    if (NUMBERS[0][1].test(text)) return '주민등록번호는 저장할 수 없습니다. 지워 주세요.';
    if (NUMBERS[1][1].test(text)) return "휴대전화 번호는 저장할 수 없습니다. '교무실로 문의'로 고쳐 주세요.";
    if (EMAIL.test(text)) return "이메일 주소는 저장할 수 없습니다. '교무실로 문의'로 고쳐 주세요.";
    const p = personIn(text);
    if (p) return `'${p.found}'처럼 누구인지 알 수 있는 글은 저장할 수 없습니다. '${p.role === '학생' ? '학생' : '학부모'} 1명'으로 고쳐 주세요.`;
  }
  return '';
}

const NOT_PERSON = ['공통', '전체', '미정', '공석'];
// '교무부', '원어민', '외부강사'처럼 사람 이름이 아닌 말. '김은실' 같은 이름이 있어 '실'은 성으로 시작하지 않을 때만 본다.
const notPerson = (w: string) => NOT_PERSON.includes(w) || /^[OX]+$/i.test(w) || /(강사|교사|전담|원어민|실무사|선생님|담임|부장|[반부과팀])$/.test(w) || (/실$/.test(w) && !SURNAME.includes(w[0]));

/** 홍길동 → 홍길*, 조미영(임혜진) → 조미*(임혜*). 학교알리미에 공시하는 학교교육계획서와 같은 방식이다. 이미 가린 이름(엄영*, 김OO)과 사람이 아닌 말은 그대로 둔다. */
export const hideName = (name: string) =>
  name.normalize('NFC').trim().replace(/[가-힣一-龥]{2,}(?![가-힣一-龥*＊○◯OX])|[A-Za-z]{3,}(?![A-Za-z*＊○◯])/g, (w) => (notPerson(w) ? w : `${w.slice(0, -1)}*`));

/** 방문자: 김민수 → 김*수, 김민 → 김* */
export const hideMiddle = (name: string) =>
  name.normalize('NFC').trim().replace(/[가-힣一-龥]{2,}(?![가-힣一-龥*＊○◯OX])|[A-Za-z]{3,}(?![A-Za-z*＊○◯])/g, (w) =>
    notPerson(w) ? w : w.length === 2 ? `${w[0]}*` : `${w[0]}${'*'.repeat(w.length - 2)}${w[w.length - 1]}`,
  );

/** 차량번호 뒤 4자리. 없으면 빈 글자 */
export const carTail = (car: string) => car.match(/\d{4}(?!\d)/)?.[0] ?? '';

/** 교실명 칸에 사람 이름을 적었는지. '도서관'이나 '교무실'은 아니다. */
export const looksLikeName = (s: string) => {
  const w = s.normalize('NFC').trim().replace(/\s*(선생님|교사|담임|부장)$/, '');
  return new RegExp(`^[${SURNAME}][가-힣]{1,2}$`).test(w) && !['유치원', '서고', '고등', '전공', '정문', '현관', '주차장', '안내소', '연구동'].includes(w) && !/[반실부과관층팀당]$/.test(w);
};
export const ROOM_ONLY = "이름 대신 교실명을 적어 주세요. 예: 중학 2-1, 3층 교무실";

/** 예전에 실명으로 남은 작성자만 가린다. 교실명은 그대로 둔다. */
export const hideAuthor = (s: string) => (looksLikeName(s) ? hideName(s) : s);

type Taught = { homeroom: string; cells: Record<string, { s: string; t?: string }> };
/** 시간표의 담임과 교사 이름을 가린다. 가린 이름이 같아지는 다른 교사는 번호를 붙여(김민*1, 김민*2) 시수가 합쳐지지 않게 한다. */
export function hideTeachers<T extends Taught>(groups: T[][]): { groups: T[][]; twins: string[] } {
  const real = [...new Set(groups.flat().flatMap((c) => [c.homeroom, ...Object.values(c.cells).map((x) => x.t ?? '')]).filter(Boolean))];
  const same = new Map<string, string[]>();
  for (const n of real) same.set(hideName(n), [...(same.get(hideName(n)) ?? []), n]);
  const to = new Map<string, string>();
  const twins: string[] = [];
  for (const [hidden, names] of same) {
    names.forEach((n, i) => to.set(n, names.length > 1 ? `${hidden}${i + 1}` : hidden));
    if (names.length > 1) twins.push(...names.map((n) => to.get(n)!));
  }
  const put = (n: string) => to.get(n) ?? n;
  return {
    groups: groups.map((list) => list.map((c) => ({ ...c, homeroom: put(c.homeroom), cells: Object.fromEntries(Object.entries(c.cells).map(([k, x]) => [k, x.t ? { ...x, t: put(x.t) } : x])) }))),
    twins,
  };
}
