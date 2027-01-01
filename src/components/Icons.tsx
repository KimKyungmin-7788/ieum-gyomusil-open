import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
  title?: string;
};

function Icon({ size = 22, title, children, ...props }: IconProps) {
  return (
    <svg
      {...props}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 10h18M7 14h1m4 0h1m4 0h.01M7 17h1m4 0h1" />
    </Icon>
  );
}

export function IconTeam(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M2 20v-2a6 6 0 0 1 12 0v2H2Zm14-6a5 5 0 0 1 6 5v1h-5" />
    </Icon>
  );
}

export function IconSchedule(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 10h18M6 14l1 1 2-2m3 1h5M6 18l1 1 2-2m3 1h5" />
    </Icon>
  );
}

export function IconRepair(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14.5 6.5a4.5 4.5 0 0 1 5.7-1.2l-3 3 .5 2 2 .5 1.1-1.1a4.5 4.5 0 0 1-6 4.9l-6 6a2.1 2.1 0 0 1-3-3l6-6a4.5 4.5 0 0 1 2.7-5.1Z" />
    </Icon>
  );
}

export function IconCollect(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M4 13l2.5-8h11L20 13M4 13h4.5l1.2 2.5h4.6L15.5 13H20" />
    </Icon>
  );
}

export function IconManual(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5ZM12 6.5V20" />
    </Icon>
  );
}

export function IconBackup(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 4h16v5H4zM5.5 9v11h13V9M12 12v5m-2.2-2 2.2 2.2 2.2-2.2" />
    </Icon>
  );
}

export function IconMeal(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12h15a7.5 7.5 0 0 1-15 0Zm4 9h7m-6-2v2m5-2v2M20 8v11" />
      <ellipse cx="20" cy="5.5" rx="2" ry="3" />
    </Icon>
  );
}

export function IconExport(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="7" y="14" width="10" height="7" rx="1" />
      <path d="M17 11h1" />
    </Icon>
  );
}

export function IconSettings(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m10 3-.5 2.5-2 1.2-2.4-.8-2 3.4L5 11v2l-1.9 1.7 2 3.4 2.4-.8 2 1.2.5 2.5h4l.5-2.5 2-1.2 2.4.8 2-3.4L19 13v-2l1.9-1.7-2-3.4-2.4.8-2-1.2L14 3Z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  );
}

export function IconBell(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3V2m-6 8a6 6 0 0 1 12 0c0 5 2 5 2 7H4c0-2 2-2 2-7Zm3 10a3 3 0 0 0 6 0" />
    </Icon>
  );
}

export function IconLogout(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m-1-8h12m-4-4 4 4-4 4" />
    </Icon>
  );
}

export function IconKey(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="9" r="5" />
      <path d="m12 12 9 9m-3-3 2-2m-5-1 2-2M6.5 7.5h.01" />
    </Icon>
  );
}

export function IconDevice(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13 17H2l1 3h10M4 17V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
      <rect x="15" y="9" width="7" height="12" rx="2" />
      <path d="M18 18h1" />
    </Icon>
  );
}

export function IconSchool(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6 8 6-5 6 5v13H6V8Zm0 3H3v10h18V11h-3M10 21v-6h4v6" />
      <circle cx="12" cy="9" r="1.5" />
    </Icon>
  );
}

export function IconPlus(props: IconProps) {
  return <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>;
}

export function IconChevronLeft(props: IconProps) {
  return <Icon {...props}><path d="m15 5-7 7 7 7" /></Icon>;
}

export function IconChevronRight(props: IconProps) {
  return <Icon {...props}><path d="m9 5 7 7-7 7" /></Icon>;
}

export function IconCheck(props: IconProps) {
  return <Icon {...props}><path d="m5 12 4 4L19 6" /></Icon>;
}

export function IconClose(props: IconProps) {
  return <Icon {...props}><path d="m6 6 12 12M6 18 18 6" /></Icon>;
}

export function IconSearch(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </Icon>
  );
}

export function IconUserPlus(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2H3Zm16-12v6m-3-3h6" />
    </Icon>
  );
}

export function IconSwap(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h16m-4-4 4 4-4 4m4 6H4m4-4-4 4 4 4" />
    </Icon>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7" />
    </Icon>
  );
}

export function IconRefresh(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 9a8 8 0 0 0-13-5L3 8m0-5v5h5M4 15a8 8 0 0 0 13 5l4-4m-5 0h5v5" />
    </Icon>
  );
}

export function IconMail(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 6.8 5.1a2 2 0 0 0 2.4 0L20 7" />
    </Icon>
  );
}

export function IconDoor(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M8 21V6h8v15m-3-8h.01" />
    </Icon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />
    </Icon>
  );
}

export function IconArrowUpRight(props: IconProps) {
  return <Icon {...props}><path d="M7 17 17 7M9 7h8v8" /></Icon>;
}

export function IconWeekly(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 10h17M7 14h10M7 17h6" />
    </Icon>
  );
}

export function IconRoster(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M8.5 10h.01M11 10h4.5M8.5 14h.01M11 14h4.5M8.5 18h.01M11 18h3" />
    </Icon>
  );
}

export function IconMapPin(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21s-6-5.4-6-11a6 6 0 0 1 12 0c0 5.6-6 11-6 11z" />
      <circle cx="12" cy="10" r="2.2" />
    </Icon>
  );
}

// 특수교육(Special Education)의 S. 양 끝 고리는 이음의 ㅇㅇ (docs/BRAND.md)
export function LogoMark({ size = 32, ...props }: IconProps) {
  return (
    <Icon {...props} size={size}>
      <g strokeWidth={2.1}>
        <circle cx="17.8" cy="5" r="3.3" />
        <path d="M14.5 5H10a3.5 3.5 0 0 0 0 7h4a3.5 3.5 0 0 1 0 7H9.5" />
        <circle cx="6.2" cy="19" r="3.3" />
      </g>
    </Icon>
  );
}

export function IconHome(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10.5 12 4l8 6.5V19a2 2 0 0 1-2 2h-3.5v-6h-5v6H6a2 2 0 0 1-2-2v-8.5Z" />
    </Icon>
  );
}

export function IconNews(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 5h11v14H6a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1Zm11 4h3a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2h-2M8 9h5M8 12h5M8 15h3" />
    </Icon>
  );
}

export function IconVisitor(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="6" width="18" height="14" rx="3" />
      <path d="M10 6V4h4v2" />
      <circle cx="9" cy="12" r="2" />
      <path d="M6 17a3 3 0 0 1 6 0m3-6h3m-3 4h3" />
    </Icon>
  );
}

export function IconTimetable(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18M9 4v16M15 9v11M9 14.5h12" />
    </Icon>
  );
}
