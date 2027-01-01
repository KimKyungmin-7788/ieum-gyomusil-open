// 업무분장·시간표 화면에서 올해 것과 새 학년도 준비를 오가는 단추. 준비 기간에만 보인다.
export function YearSwitch({ year, next, note, onChange }: { year: number; next: boolean; note: string; onChange: (next: boolean) => void }) {
  return (
    <div className="ny-bar">
      <div className="seg" role="group" aria-label="학년도">
        <button type="button" className={next ? '' : 'on'} aria-pressed={!next} onClick={() => onChange(false)}>
          {year - 1}학년도
        </button>
        <button type="button" className={next ? 'on' : ''} aria-pressed={next} onClick={() => onChange(true)}>
          {year}학년도 준비
        </button>
      </div>
      {next && <span className="muted">{note}</span>}
    </div>
  );
}
