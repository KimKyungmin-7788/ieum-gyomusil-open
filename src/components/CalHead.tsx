import type { ReactNode } from 'react';
import { IconChevronLeft, IconChevronRight } from './Icons';

// 주간업무와 월중행사가 함께 쓰는 머리 부분. 왼쪽은 제목과 이동, 오른쪽(children)은 보기 전환과 인쇄·엑셀.
export function CalHead({ year, title, sub, unit, onMove, onToday, children }: {
  year: number;
  title: string;
  sub?: string;
  unit: '주' | '달';
  onMove: (delta: 1 | -1) => void;
  onToday: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="cal-head">
      <div className="cal-head-main">
        <h1 className={`cal-head-title${sub ? ' wide' : ''}`}>
          <small>{year}년</small>
          <span>{title}</span>
          {sub && <span className="cal-head-sub">{sub}</span>}
        </h1>
        <div className="row" style={{ gap: 6 }}>
          <button className="icon-btn round" onClick={() => onMove(-1)} aria-label={`이전 ${unit}`}>
            <IconChevronLeft size={20} />
          </button>
          <button className="pill" onClick={onToday}>
            오늘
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
