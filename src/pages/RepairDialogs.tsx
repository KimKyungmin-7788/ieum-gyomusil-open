import { useState, type FormEvent } from 'react';
import { PrivacyError } from '../components/PrivacyError';
import { useToast } from '../components/Toast';
import { authorLabel } from '../lib/author';
import { privateIn } from '../lib/privacy';
import { addRepair, deleteRepair, editRepair, handleRepair, REPAIR_KINDS, REPAIR_STATUS, reportedAt, type Repair, type RepairStatus } from '../lib/repairs';
import { Dialog } from './TimetableDialogs';

/** 외부업체(vendor)는 상태와 결과만, 관리자는 지우기까지 */
export type RepairRole = 'staff' | 'admin' | 'vendor';

/** 저장하고 done을 부른다. 실패하면 창을 그대로 둔다. */
export function useSave() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (job: () => Promise<void>, message: string, done: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
      toast(message);
      done();
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  };
  return { busy, save };
}

/** 신고하기와, 접수 상태인 내 신고 고치기 */
export function RepairForm({ schoolId, repair, onClose }: { schoolId: string; repair?: Repair; onClose: () => void }) {
  const { busy, save } = useSave();
  const [place, setPlace] = useState(repair?.place ?? '');
  const [kind, setKind] = useState(repair?.kind ?? '');
  const [symptom, setSymptom] = useState(repair?.symptom ?? '');
  const ready = !!place.trim() && !!kind && !!symptom.trim() && !privateIn(place, symptom);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const draft = { place: place.trim(), kind, symptom: symptom.trim() };
    if (repair) save(() => editRepair(schoolId, repair.id, draft), '신고를 고쳤습니다.', onClose);
    else save(() => addRepair(schoolId, draft, authorLabel()), '고장을 신고했습니다.', onClose);
  }

  return (
    <Dialog
      title={repair ? '신고 고치기' : '고장 신고'}
      className="rp-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          <button type="submit" form="rp-form" className="btn btn-primary" disabled={!ready || busy}>
            {repair ? '저장하기' : '신고하기'}
          </button>
        </>
      }
    >
      <form id="rp-form" className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="rp-place">장소</label>
          <input id="rp-place" className="input" value={place} maxLength={30} onChange={(e) => setPlace(e.target.value)} autoFocus />
          <PrivacyError text={place} />
        </div>
        <div className="field">
          <label id="rp-kind">기기</label>
          <Choice labelledBy="rp-kind" options={REPAIR_KINDS.map((k) => [k, k])} value={kind} onPick={setKind} />
        </div>
        <div className="field">
          <label htmlFor="rp-symptom">증상</label>
          <textarea id="rp-symptom" className="textarea" rows={4} value={symptom} maxLength={300} onChange={(e) => setSymptom(e.target.value)} />
          <PrivacyError text={symptom} />
          <span className="hint">학생 이름과 연락처는 적지 마세요. 신고한 사람은 교실명으로 보입니다.</span>
        </div>
      </form>
    </Dialog>
  );
}

function Choice<T extends string>({ labelledBy, options, value, onPick }: { labelledBy: string; options: [T, string][]; value: string; onPick: (v: T) => void }) {
  return (
    <div className={`rp-choice n${options.length}`} role="group" aria-labelledby={labelledBy}>
      {options.map(([id, label]) => (
        <button key={id} type="button" className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onPick(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** 신고 내용. 외부업체와 관리자는 처리하고, 신고한 사람은 접수 상태일 때 고치거나 취소한다. 나머지는 보기만 한다. */
export function RepairDialog({ schoolId, repair, role, mine, onEdit, onClose }: { schoolId: string; repair: Repair; role: RepairRole; mine: boolean; onEdit: () => void; onClose: () => void }) {
  const { busy, save } = useSave();
  const [status, setStatus] = useState<RepairStatus>(repair.status);
  const [result, setResult] = useState(repair.result ?? '');
  const [asking, setAsking] = useState(false);
  const isAdmin = role === 'admin';
  const canHandle = role !== 'staff';
  // 완료로 바꾸려면 처리 결과를 적어야 한다
  const ready = (status !== 'done' || !!result.trim()) && !privateIn(result);
  const canEdit = !canHandle && mine && repair.status === 'new';
  const removeLabel = isAdmin ? '지우기' : '신고 취소';

  const foot = asking ? (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)} disabled={busy}>
        그만두기
      </button>
      <button type="button" className="btn btn-danger" disabled={busy} onClick={() => save(() => deleteRepair(schoolId, repair.id), isAdmin ? '신고를 지웠습니다.' : '신고를 취소했습니다.', onClose)}>
        {isAdmin ? '이 신고 지우기' : '이 신고 취소하기'}
      </button>
    </>
  ) : (
    <>
      {(isAdmin || canEdit) && (
        <button type="button" className="btn btn-ghost left" onClick={() => setAsking(true)} disabled={busy}>
          {removeLabel}
        </button>
      )}
      {canEdit && (
        <button type="button" className="btn btn-secondary" onClick={onEdit}>
          고치기
        </button>
      )}
      {canHandle && (
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          그만두기
        </button>
      )}
      {canHandle ? (
        <button type="button" className="btn btn-primary" disabled={!ready || busy} onClick={() => save(() => handleRepair(schoolId, repair, status, result.trim()), '처리 결과를 저장했습니다.', onClose)}>
          저장하기
        </button>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onClose}>
          닫기
        </button>
      )}
    </>
  );

  return (
    <Dialog title="신고 내용" className="rp-dialog" busy={busy} onClose={onClose} foot={foot}>
      <dl className="rp-info">
        <dt>장소</dt>
        <dd>
          <strong>{repair.place}</strong>
        </dd>
        <dt>기기</dt>
        <dd>{repair.kind}</dd>
        <dt>증상</dt>
        <dd className="rp-symptom">{repair.symptom}</dd>
        <dt>신고</dt>
        <dd>
          {repair.author} · {reportedAt(repair.createdAt?.toDate() ?? new Date())}
        </dd>
        {!canHandle && (
          <>
            <dt>상태</dt>
            <dd>
              <StatusTag status={repair.status} />
            </dd>
            {repair.result && (
              <>
                <dt>결과</dt>
                <dd className="rp-symptom">{repair.result}</dd>
              </>
            )}
          </>
        )}
      </dl>
      {canHandle && (
        <>
          <div className="field">
            <label id="rp-status">상태</label>
            <Choice labelledBy="rp-status" options={Object.entries(REPAIR_STATUS) as [RepairStatus, string][]} value={status} onPick={setStatus} />
          </div>
          <div className="field">
            <label htmlFor="rp-result">처리 결과</label>
            <textarea id="rp-result" className="textarea" rows={3} value={result} maxLength={200} onChange={(e) => setResult(e.target.value)} />
            <PrivacyError text={result} />
            {status === 'done' && !result.trim() && <span className="hint">완료로 바꾸려면 처리 결과를 적어 주세요.</span>}
          </div>
        </>
      )}
    </Dialog>
  );
}

export function StatusTag({ status }: { status: RepairStatus }) {
  return <span className={`rp-st ${status}`}>{REPAIR_STATUS[status]}</span>;
}
