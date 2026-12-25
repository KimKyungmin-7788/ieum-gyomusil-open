import { LogoMark } from './Icons';

export function Brand({ sub }: { sub?: string }) {
  return (
    <div className="brand">
      <div className="brand-mark">
        <LogoMark size={36} />
      </div>
      <h1 className="brand-name">이음 교무실</h1>
      <p className="brand-sub">{sub ?? '특수학교 온라인 교무실'}</p>
    </div>
  );
}
