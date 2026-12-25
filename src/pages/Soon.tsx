import { IconCalendar } from '../components/Icons';

// 아직 만들지 않은 메뉴 자리
export function Soon({ title, stage }: { title: string; stage: string }) {
  return (
    <div className="soon">
      <div className="soon-icon">
        <IconCalendar size={30} />
      </div>
      <h2>{title}</h2>
      <p>준비 중입니다. 개발 {stage}에서 만듭니다.</p>
    </div>
  );
}
