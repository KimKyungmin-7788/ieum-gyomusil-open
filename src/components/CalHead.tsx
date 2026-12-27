import type { ReactNode } from 'react';
import { IconChevronLeft, IconChevronRight } from './Icons';

// 주간업무, 월중행사, 학사일정이 함께 쓰는 머리 부분. 왼쪽은 제목과 이동, 오른쪽(children)은 보기 전환과 인쇄·엑셀.
export function CalHead({ small, title, sub, unit, now = '오늘', onMove, onToday, children }: {
  small: string;
  title: string;
  sub?: string;
  unit: '주' | '달' | '학년도';
  now?: string;
  onMove: (delta: 1 | -1) => void;
  onToday: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="cal-head">
      <div className="cal-head-main">
        <h1 className={`cal-head-title${sub ? ' wide' : ''}`}>
          <small>{small}</small>
          <span>{title}</span>
          {sub && <span className="cal-head-sub">{sub}</span>}
        </h1>
        <div className="row" style={{ gap: 6 }}>
          <button className="icon-btn round" onClick={() => onMove(-1)} aria-label={`이전 ${unit}`}>
            <IconChevronLeft size={20} />
          </button>
          <button className="pill" onClick={onToday}>
            {now}
          </button>
          <button className="icon-btn round" onClick={() => onMove(1)} aria-label={`다음 ${unit}`}>
            <IconChevronRight size={20} />
          </button>
        </div>
      </div>
      {children && <div className="row" style={{ gap: 8 }}>{children}</div>}
    </div>
  );
}
