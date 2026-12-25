import { useState } from 'react';
import { RoomDialog } from './RoomDialog';
import { RoomForm } from './RoomForm';
import { IconPlus } from '../components/Icons';
import { IconDoor } from '../components/Icons';
import { cellState, schoolWeek, useBookings, useFixed, usePeriods, useRooms, ymd } from '../lib/rooms';
import { useSession } from '../lib/session';
import type { Booking, FixedSchedule, Period, Room } from '../lib/types';

const DAYS = ['월', '화', '수', '목', '금'];

// 특별실: 표지판이 달린 방 카드마다 이번 주 작은 시간표를 보여 준다.
export function RoomsPage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const isOwner = access.kind === 'admin' && access.role === 'owner';
  const rooms = useRooms(schoolId);
  const periods = usePeriods(schoolId);
  const fixed = useFixed(schoolId, (rooms ?? []).map((r) => r.id));
  const week = schoolWeek();
  const dates = week.map(ymd);
  const bookings = useBookings(schoolId, dates[0], dates[4]);
  const todayKey = ymd(new Date());
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = rooms?.find((r) => r.id === openId);
  const [form, setForm] = useState<'new' | Room | null>(null);
  const adminName = access.kind === 'admin' ? (access.user.displayName ?? '') : '';
  const nextOrder = Math.max(-1, ...(rooms ?? []).map((r) => r.order)) + 1;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="spread">
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            특별실
          </h1>
          <p className="muted">
            이번 주 {week[0].getMonth() + 1}월 {week[0].getDate()}일 ~ {week[4].getMonth() + 1}월 {week[4].getDate()}일
          </p>
        </div>
        <div className="row" style={{ gap: 14, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <div className="room-legend" aria-label="칸 색 안내">
          <span><i className="rc fixed" /> 고정 수업</span>
          <span><i className="rc booked" /> 예약</span>
          <span><i className="rc free" /> 빈 교시</span>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setForm('new')}>
          <IconPlus size={15} /> 특별실 만들기
        </button>
        </div>
      </div>

      {rooms?.length === 0 && (
        <div className="soon">
          <div className="soon-icon">
            <IconDoor size={30} />
          </div>
          <h2>아직 등록된 특별실이 없습니다</h2>
          <p>음악실, 미술실처럼 함께 쓰는 교실을 만들면 누구나 교시별로 예약할 수 있습니다. 만든 분이 담당자가 됩니다.</p>
          <button className="btn btn-primary" onClick={() => setForm('new')}>
            <IconPlus size={16} /> 첫 특별실 만들기
          </button>
        </div>
      )}

      {rooms && rooms.length > 0 && (
        <div className="room-grid">
          {rooms.map((r) => (
            <RoomCard key={r.id} room={r} periods={periods} dates={dates} todayKey={todayKey} fixed={fixed[r.id]} bookings={bookings} onOpen={() => setOpenId(r.id)} />
          ))}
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
          onEdit={() => setForm(opened)}
          onClose={() => setOpenId(null)}
        />
      )}
      {form && (
        <RoomForm
          schoolId={schoolId}
          room={form === 'new' ? undefined : form}
          nextOrder={nextOrder}
          defaultName={adminName}
          onClose={() => setForm(null)}
          onDeleted={() => {
            setForm(null);
            setOpenId(null);
          }}
        />
      )}
    </div>
  );
}

function RoomCard({
  room,
  periods,
  dates,
  todayKey,
  fixed,
  bookings,
  onOpen,
}: {
  onOpen: () => void;
  room: Room;
  periods: Period[];
  dates: string[];
  todayKey: string;
  fixed: FixedSchedule | undefined;
  bookings: Booking[];
}) {
  const todayCol = dates.indexOf(todayKey);
  const freeToday =
    todayCol < 0 ? null : periods.filter((_, p) => cellState(room.id, todayKey, p, fixed, bookings).kind === 'free').length;

  return (
    <button type="button" className="room-card" onClick={onOpen} aria-label={`${room.name} 예약 열기, 이번 주 사용 현황`}>
      <div className="room-sign">
        <span>{room.name}</span>
      </div>
      <div className="room-body">
        <div className="room-meta">
          담당 {room.managerName || '미정'}
          {freeToday !== null && <> · 오늘 빈 교시 {freeToday}개</>}
        </div>
        <div className="room-mini" style={{ gridTemplateColumns: `auto repeat(5, 1fr)` }}>
          <span />
          {DAYS.map((d, i) => (
            <span key={d} className={`rm-head${i === todayCol ? ' today' : ''}`}>
              {d}
            </span>
          ))}
          {periods.map((p, pi) => (
            <Row key={pi} label={p.label} pi={pi} room={room} dates={dates} todayCol={todayCol} fixed={fixed} bookings={bookings} />
          ))}
        </div>
      </div>
    </button>
  );
}

function Row({
  label,
  pi,
  room,
  dates,
  todayCol,
  fixed,
  bookings,
}: {
  label: string;
  pi: number;
  room: Room;
  dates: string[];
  todayCol: number;
  fixed: FixedSchedule | undefined;
  bookings: Booking[];
}) {
  return (
    <>
      <span className="rm-label">{label.replace('교시', '')}</span>
      {dates.map((date, di) => {
        const c = cellState(room.id, date, pi, fixed, bookings);
        const title =
          c.kind === 'fixed' ? `${label} 고정: ${c.text}` : c.kind === 'booked' ? `${label} 예약: ${c.booking.author} · ${c.booking.text}` : `${label} 비어 있음`;
        return <span key={date} className={`rc ${c.kind}${di === todayCol ? ' today' : ''}`} title={title} />;
      })}
    </>
  );
}
