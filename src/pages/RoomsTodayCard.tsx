import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconDoor } from '../components/Icons';
import { cellState, schoolWeek, useBookings, useFixed, usePeriods, useRooms, ymd } from '../lib/rooms';
import { useSession } from '../lib/session';
import type { Room } from '../lib/types';
import { RoomDialog } from './RoomDialog';
import { RoomForm } from './RoomForm';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const hm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// 홈: 오늘(주말이면 다음 월요일) 특별실마다 교시별 사용 현황. 방을 누르면 예약 창이 열린다.
export function RoomsTodayCard() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const isOwner = access.kind === 'admin' && access.role === 'owner';
  const adminName = access.kind === 'admin' ? (access.user.displayName ?? '') : '';
  const rooms = useRooms(schoolId);
  const periods = usePeriods(schoolId);
  const fixed = useFixed(schoolId, (rooms ?? []).map((r) => r.id));
  const now = new Date();
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const day = weekend ? schoolWeek(now)[0] : now;
  const key = ymd(day);
  const bookings = useBookings(schoolId, key, key);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Room | null>(null);
  const opened = rooms?.find((r) => r.id === openId);

  // 지금 교시를 1분마다 다시 계산한다.
  const [time, setTime] = useState(hm);
  useEffect(() => {
    const t = window.setInterval(() => setTime(hm()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const nowPeriod = weekend ? -1 : periods.findIndex((p) => p.start <= time && time < p.end);
  const short = (label: string) => (label.endsWith('교시') ? label.replace('교시', '') : label.slice(0, 1));

  return (
    <section className="home-card">
      <h2 className="home-card-title">
        <IconDoor size={18} />
        {weekend ? '월요일 특별실' : '오늘 특별실'}
        <span className="home-card-sub">
          {day.getMonth() + 1}월 {day.getDate()}일 ({DAYS[day.getDay()]})
        </span>
      </h2>
      {rooms === null && <p className="home-card-empty">특별실을 불러오고 있습니다.</p>}
      {rooms?.length === 0 && (
        <p className="home-card-empty">
          <span>
            아직 특별실이 없습니다.
            <br />
            <Link to="/app/office/rooms">특별실 화면</Link>에서 만들 수 있습니다.
          </span>
        </p>
      )}
      {rooms && rooms.length > 0 && (
        <div className="rt-grid" style={{ gridTemplateColumns: `minmax(0, 76px) repeat(${periods.length}, 1fr)` }}>
          <span />
          {periods.map((p, pi) => (
            <span key={pi} className={`rt-head${pi === nowPeriod ? ' now' : ''}`} title={`${p.label} ${p.start}~${p.end}`}>
              {short(p.label)}
            </span>
          ))}
          {rooms.map((r) => (
            <RoomRow key={r.id} room={r} onOpen={() => setOpenId(r.id)}>
              {periods.map((p, pi) => {
                const c = cellState(r.id, key, pi, fixed[r.id], bookings);
                const what = c.kind === 'fixed' ? `고정: ${c.text}` : c.kind === 'booked' ? `예약: ${c.booking.author} · ${c.booking.text}` : '비어 있음';
                return <span key={pi} className={`rc ${c.kind}${pi === nowPeriod ? ' now' : ''}`} title={`${r.name} ${p.label} ${what}`} />;
              })}
            </RoomRow>
          ))}
        </div>
      )}
      {rooms && rooms.length > 0 && (
        <div className="room-legend rt-legend">
          <span><i className="rc fixed" /> 고정</span>
          <span><i className="rc booked" /> 예약</span>
          <span><i className="rc free" /> 빈 교시</span>
          {nowPeriod >= 0 && <span className="rt-now-note">테두리: 지금 교시</span>}
        </div>
      )}

      {opened && (
        <RoomDialog
          schoolId={schoolId}
          room={opened}
          periods={periods}
          fixed={fixed[opened.id]}
          isAdmin={access.kind === 'admin'}
          isOwner={isOwner}
          adminName={adminName}
          onEdit={() => setEditing(opened)}
          onClose={() => setOpenId(null)}
        />
      )}
      {editing && (
        <RoomForm
          schoolId={schoolId}
          room={editing}
          nextOrder={0}
          defaultName={adminName}
          onClose={() => setEditing(null)}
          onDeleted={() => {
            setEditing(null);
            setOpenId(null);
          }}
        />
      )}
    </section>
  );
}

function RoomRow({ room, onOpen, children }: { room: Room; onOpen: () => void; children: React.ReactNode }) {
  return (
    <>
      <button type="button" className="rt-name" onClick={onOpen} title={`${room.name} 예약 열기`}>
        {room.name}
      </button>
      {children}
    </>
  );
}
