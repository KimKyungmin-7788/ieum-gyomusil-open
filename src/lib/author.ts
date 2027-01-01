// 이 기기를 쓰는 사람의 실명과 교실명. 실명은 이 기기에만 두고, 온라인교무실 자료의 작성자로는 교실명을 적는다.
const NAME_KEY = 'ieum.authorName';
const ROOM_KEY = 'ieum.authorRoom';
let account = '';

/** 구글 계정이면 계정마다 따로 기억해 로그아웃해도 남긴다. 코드로 들어온 기기는 누구인지 알 수 없어 나갈 때 지운다. */
export function setAuthorAccount(googleUid: string | null) {
  account = googleUid ? `.${googleUid}` : '';
}

/** 실명. 서버로 보내지 않는다. */
export const savedAuthor = () => localStorage.getItem(NAME_KEY + account) ?? '';
export const saveAuthor = (name: string) => localStorage.setItem(NAME_KEY + account, name);

/** 교실명. 작성자, 예약자, 신고자, 확인한 사람으로 적는다. */
export const savedRoom = () => localStorage.getItem(ROOM_KEY + account) ?? '';
export const saveRoom = (room: string) => localStorage.setItem(ROOM_KEY + account, room.trim().slice(0, 20));
export const authorLabel = () => savedRoom() || '교실명 없음';

export function forgetDeviceAuthor() {
  localStorage.removeItem(NAME_KEY);
  localStorage.removeItem(ROOM_KEY);
}
