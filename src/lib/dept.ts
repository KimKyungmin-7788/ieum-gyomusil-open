// 부서 색 태그. 부서 목록 순서대로 색을 배정하고, 목록에 없는 부서는 이름으로 정한다.
// 진한 색은 연한 배경 위 글자로도 명암비 4.5:1 이상이다.
const PALETTE: { strong: string; soft: string }[] = [
  { strong: '#c8336b', soft: '#fdeff4' },
  { strong: '#2f5fc4', soft: '#eaf0fc' },
  { strong: '#2a7449', soft: '#e8f5ec' },
  { strong: '#8a3fb0', soft: '#f5ecfa' },
  { strong: '#b4471f', soft: '#fdeee8' },
  { strong: '#0f7a73', soft: '#e3f5f3' },
  { strong: '#5146b8', soft: '#eeecfb' },
  { strong: '#8a6100', soft: '#fff4d6' },
  { strong: '#a23e7e', soft: '#f9eaf3' },
  { strong: '#1f4e79', soft: '#e6eff7' },
  { strong: '#5c7317', soft: '#f1f6e4' },
  { strong: '#8a5a3c', soft: '#f6eee8' },
  { strong: '#4f5b6b', soft: '#eef1f4' },
  { strong: '#b3261e', soft: '#fdeceb' },
  { strong: '#00708a', soft: '#e3f4f8' },
  { strong: '#6b5a00', soft: '#f7f4dc' },
];

export function deptColor(dept: string, names: string[]) {
  let i = names.indexOf(dept);
  if (i < 0) i = [...dept].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return PALETTE[i % PALETTE.length];
}
