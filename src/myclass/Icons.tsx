// 이음교무실(ieum-gyomusil/src/components/Icons.tsx)에서 가져온 선 아이콘. 24px 격자, 선 굵기 1.8, 둥근 끝.
import type { ReactNode } from 'react';

interface P { size?: number; children?: ReactNode }
const Icon = ({ size = 22, children }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

export const LogoMark = (p: P) => (
  <Icon {...p}><g strokeWidth={2.1}><circle cx="17.8" cy="5" r="3.3" /><path d="M14.5 5H10a3.5 3.5 0 0 0 0 7h4a3.5 3.5 0 0 1 0 7H9.5" /><circle cx="6.2" cy="19" r="3.3" /></g></Icon>
);
export const IconHome = (p: P) => (
  <Icon {...p}><path d="M4 10.5 12 4l8 6.5V19a2 2 0 0 1-2 2h-3.5v-6h-5v6H6a2 2 0 0 1-2-2v-8.5Z" /></Icon>
);
export const IconCalendar = (p: P) => (
  <Icon {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18M7 14h1m4 0h1m4 0h.01M7 17h1m4 0h1" /></Icon>
);
export const IconRoster = (p: P) => (
  <Icon {...p}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M8.5 10h.01M11 10h4.5M8.5 14h.01M11 14h4.5M8.5 18h.01M11 18h3" /></Icon>
);
export const IconRecord = (p: P) => (
  <Icon {...p}><path d="M5 4h9l5 5v5M5 4v16h6M14 4v5h5M8.5 11h4M8.5 15h3" /><path d="m14 20 .6-2.8 4.6-4.6 2.2 2.2-4.6 4.6L14 20Z" /></Icon>
);
export const IconSchedule = (p: P) => (
  <Icon {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18M6 14l1 1 2-2m3 1h5M6 18l1 1 2-2m3 1h5" /></Icon>
);
export const IconDownload = (p: P) => (
  <Icon {...p}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></Icon>
);
export const IconLock = (p: P) => (
  <Icon {...p}><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2" /></Icon>
);
export const IconTimetable = (p: P) => (
  <Icon {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M9 4v16M15 9v11M9 14.5h12" /></Icon>
);
