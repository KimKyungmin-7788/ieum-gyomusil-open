// 이 기기를 쓰는 사람의 실명. 월중행사 작성자로 쓴다.
const AUTHOR_KEY = 'ieum.authorName';
let key = AUTHOR_KEY;

/** 구글 계정이면 계정마다 따로 기억해 로그아웃해도 남긴다. 코드로 들어온 기기는 누구인지 알 수 없어 나갈 때 지운다. */
export function setAuthorAccount(googleUid: string | null) {
  key = googleUid ? `${AUTHOR_KEY}.${googleUid}` : AUTHOR_KEY;
}

export function savedAuthor(): string {
  return localStorage.getItem(key) ?? '';
}

export function saveAuthor(name: string) {
  localStorage.setItem(key, name);
}

export function forgetDeviceAuthor() {
  localStorage.removeItem(AUTHOR_KEY);
}
