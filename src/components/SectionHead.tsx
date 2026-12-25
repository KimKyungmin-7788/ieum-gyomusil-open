import type { ReactNode } from 'react';

// 관리 화면 칸 머리: 아이콘, 제목, 설명
export function SectionHead({ icon, title, sub }: { icon: ReactNode; title: ReactNode; sub?: string }) {
  return (
    <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
      <div className="soon-icon" style={{ width: 40, height: 40, borderRadius: 12 }}>
        {icon}
      </div>
      <div>
        <h2 className="card-title">{title}</h2>
        {sub && <p className="muted">{sub}</p>}
      </div>
    </div>
  );
}
