// 기기에 저장하는 칸을 계정마다 나눈다. 이음교무실의 내교실은 구글 계정 uid를 붙이고, 별도 사이트는 계획을 계정으로 나누지 않아 원래 이름을 쓴다.
let suffix = '';
/** 저장소를 처음 열기 전에 한 번만 부른다. 계정이 바뀌면 화면을 새로 열어야 한다. */
export const openAccount = (uid: string) => { suffix = `-${uid}`; };
export const nameFor = (name: string) => name + suffix;
