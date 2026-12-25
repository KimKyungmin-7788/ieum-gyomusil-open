import { useState } from 'react';
import { IconChevronLeft, IconChevronRight, IconExport } from '../components/Icons';
import { useToast } from '../components/Toast';
import { ymd } from '../lib/rooms';
import { monthStats, shortDate, slotsLabel, STATUS_LABEL, useCheckins, type Tally } from '../lib/visitors';
import { downloadVisitorStats } from '../lib/visitorsExcel';
import type { Visitor } from '../lib/types';

type Props = { visitors: Visitor[]; schoolId: string; onOpen: (v: Visitor) => void };

// 통계: 한 달 방문 수(정기는 실제 오는 날마다), 목적·부서·과정별 막대, 외부강사 목록
export function VisitorsStats({ visitors, schoolId, onOpen }: Props) {
  const toast = useToast();
  const today = ymd(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const s = monthStats(visitors, month, today);
  const checkins = useCheckins(schoolId, [...new Set(s.visits.map((x) => x.v.id))]);
  const checked = s.visits.filter((x) => checkins[x.v.id]?.[x.date]).length;
  const [y, m] = month.split('-').map(Number);

  const move = (step: number) => setMonth(ymd(new Date(y, m - 1 + step, 1)).slice(0, 7));

  async function download() {
    setBusy(true);
    try {
      await downloadVisitorStats(month, s, checkins);
    } catch {
      toast('엑셀 파일을 만들지 못했습니다.');
    }
    setBusy(false);
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="vg-bar">
        <div className="vg-nav">
          <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="이전 달">
            <IconChevronLeft size={18} />
          </button>
          <strong className="vg-range">
            {y}년 {m}월
          </strong>
          <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="다음 달">
            <IconChevronRight size={18} />
          </button>
          {month !== today.slice(0, 7) && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth(today.slice(0, 7))}>
              이번 달
            </button>
          )}
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={download} disabled={busy}>
          <IconExport size={15} /> {busy ? '만드는 중' : '엑셀로 내려받기'}
        </button>
      </div>

      <div className="vs-tiles">
        <Tile label="그 달 방문" value={s.visits.length} unit="건" note={`${s.people}명이 방문`} />
        <Tile label="입실 확인" value={checked} unit="건" note={s.visits.length ? `방문의 ${Math.round((checked / s.visits.length) * 100)}%` : ''} />
        <Tile label="오늘 방문" value={s.todayCount} unit="명" note="오늘 기준" />
        <Tile label="진행 중 외부강사" value={s.activeInstructors} unit="명" note="오늘 기준" />
        <Tile label="곧 끝나는 정기 방문" value={s.ending.length} unit="명" note="30일 안에 종료" warn={s.ending.length > 0} />
      </div>

      {s.visits.length === 0 ? (
        <p className="muted vl-empty">이 달에는 방문 기록이 없습니다.</p>
      ) : (
        <div className="vs-bars">
          <Bars title="방문 목적" data={s.byPurpose} />
          <Bars title="담당 부서" data={s.byDept} />
          <Bars title="과정" data={s.byCourse} />
        </div>
      )}

      {s.ending.length > 0 && (
        <section className="vs-section">
          <h3>30일 안에 끝나는 정기 방문</h3>
          <ul className="vs-ending">
            {s.ending.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => onOpen(v)}>
                  <strong>{v.name}</strong> {v.org && <span className="vg-sub">{v.org}</span>}
                  <span className="vs-end">{shortDate(v.to)} 종료</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.instructors.length > 0 && (
        <section className="vs-section">
          <h3>이 달 외부강사</h3>
          <div className="vs-table-wrap">
            <table className="vs-table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>과정</th>
                  <th>교육 내용</th>
                  <th>담당 부서</th>
                  <th>요일·시간</th>
                  <th>시수</th>
                  <th>이 달 방문</th>
                  <th>종료일</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {s.instructors.map(({ v, count, status }) => (
                  <tr key={v.id} onClick={() => onOpen(v)}>
                    <td>
                      <strong>{v.name}</strong>
                      {v.org && <div className="vg-sub">{v.org}</div>}
                    </td>
                    <td>{v.course || '-'}</td>
                    <td>{v.spec || '-'}</td>
                    <td>{v.dept || '-'}</td>
                    <td>{v.kind === 'short' ? `${shortDate(v.from)} ${v.time ?? ''}` : slotsLabel(v.slots)}</td>
                    <td>{v.hours || '-'}</td>
                    <td>{count}회</td>
                    <td>{shortDate(v.to)}</td>
                    <td>
                      <span className={`vl-status ${status}`}>{STATUS_LABEL[status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, unit, note, warn }: { label: string; value: number; unit: string; note: string; warn?: boolean }) {
  return (
    <div className={`vs-tile${warn ? ' warn' : ''}`}>
      <span className="vs-label">{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      {note && <span className="vs-note">{note}</span>}
    </div>
  );
}

function Bars({ title, data }: { title: string; data: Tally }) {
  const max = Math.max(1, ...data.map(([, n]) => n));
  return (
    <section className="vs-bar-card">
      <h3>{title}</h3>
      <ul>
        {data.map(([k, n]) => (
          <li key={k}>
            <span className="vs-bar-label">{k}</span>
            <span className="vs-bar-track" aria-hidden="true">
              <span style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <span className="vs-bar-num">{n}건</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
