import { useState, type ReactNode } from 'react';
import { IconPlus } from '../components/Icons';
import { reportedAt, splitRepairs, useRepairs, type Repair } from '../lib/repairs';
import { useSession } from '../lib/session';
import { RepairDialog, RepairForm, StatusTag, type RepairRole } from './RepairDialogs';

// 고장신고 메뉴
export function RepairsPage() {
  const { access } = useSession();
  const inSchool = access.kind === 'admin' || access.kind === 'device';
  const schoolId = inSchool ? access.schoolId : '';
  const uid = inSchool ? access.user.uid : '';
  const isAdmin = access.kind === 'admin';
  const list = useRepairs(schoolId);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <RepairBoard schoolId={schoolId} uid={uid} role={isAdmin ? 'admin' : 'staff'} list={list}>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>
          <IconPlus size={16} /> 신고하기
        </button>
      </RepairBoard>
      {adding && <RepairForm schoolId={schoolId} onClose={() => setAdding(false)} />}
    </>
  );
}

/** 처리할 것과 완료 목록. 외부업체 화면도 함께 쓴다. children은 제목 오른쪽 단추 */
export function RepairBoard({ schoolId, uid, role, list, children }: { schoolId: string; uid: string; role: RepairRole; list: Repair[] | 'error' | null; children?: ReactNode }) {
  const [showDone, setShowDone] = useState(false);
  const [openId, setOpenId] = useState('');
  const [editing, setEditing] = useState(false);

  const all = Array.isArray(list) ? list : [];
  const { open, done } = splitRepairs(all);
  const rows = showDone ? done : open;
  const current = all.find((r) => r.id === openId);
  const close = () => {
    setOpenId('');
    setEditing(false);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="cal-head">
        <h1 className="cal-head-title">
          <small>{all.length ? `처리할 것 ${open.length}건` : '\u00a0'}</small>
          <span>고장신고</span>
        </h1>
        {children}
      </div>

      {list === 'error' && <p className="empty">고장신고를 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {Array.isArray(list) && !all.length && (
        <div className="ny-empty">
          <h2>신고한 고장 없음</h2>
        </div>
      )}
      {all.length > 0 && (
        <>
          <div className="sc-bar ny-bar">
            <div className="seg" role="group" aria-label="상태">
              <button type="button" className={showDone ? '' : 'on'} aria-pressed={!showDone} onClick={() => setShowDone(false)}>
                처리할 것 {open.length}
              </button>
              <button type="button" className={showDone ? 'on' : ''} aria-pressed={showDone} onClick={() => setShowDone(true)}>
                완료 {done.length}
              </button>
            </div>
          </div>
          {rows.length ? (
            <ul className="rp-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <button type="button" className="rp-row" onClick={() => setOpenId(r.id)}>
                    <StatusTag status={r.status} />
                    <strong>{r.place}</strong>
                    <span className="kind">{r.kind}</span>
                    <span className="what">{r.symptom}</span>
                    <span className="who">
                      {r.author} · {reportedAt(r.createdAt?.toDate() ?? new Date())}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">{showDone ? '완료한 신고 없음' : '처리할 신고 없음'}</p>
          )}
        </>
      )}

      {current &&
        (editing ? (
          <RepairForm schoolId={schoolId} repair={current} onClose={close} />
        ) : (
          <RepairDialog key={current.id} schoolId={schoolId} repair={current} role={role} mine={current.createdBy === uid} onEdit={() => setEditing(true)} onClose={close} />
        ))}
    </div>
  );
}
