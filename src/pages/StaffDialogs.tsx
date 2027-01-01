import { useState, type FormEvent } from 'react';
import { PrivacyError } from '../components/PrivacyError';
import { useToast } from '../components/Toast';
import { hideName, privateIn } from '../lib/privacy';
import { applyStaff, newStaff, sameStaff, updateStaff, type Staff, type StaffDiff, type StaffDraft } from '../lib/staff';
import { Dialog } from './TimetableDialogs';

/** 저장하고 창을 닫는다. 실패하면 창을 그대로 둔다. */
function useSave(onClose: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (job: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
      toast(done);
      onClose();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  };
  return { busy, save };
}

/** 창 아래 단추. 지우기는 한 번 더 묻는다. */
function Foot({ form, busy, ready, remove, removeLabel, onClose }: { form: string; busy: boolean; ready: boolean; remove?: () => void; removeLabel: string; onClose: () => void }) {
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <>
        <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)} disabled={busy}>
          그만두기
        </button>
        <button type="button" className="btn btn-danger event-save" onClick={remove} disabled={busy}>
          {removeLabel}
        </button>
      </>
    );
  return (
    <>
      {remove && (
        <button type="button" className="btn btn-danger" onClick={() => setAsking(true)} disabled={busy}>
          지우기
        </button>
      )}
      <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
        그만두기
      </button>
      <button type="submit" form={form} className="btn btn-primary event-save" disabled={!ready || busy}>
        저장하기
      </button>
    </>
  );
}

export function StaffDialog({ schoolId, next: forNext, person, depts, onClose }: { schoolId: string; next: boolean; person?: Staff; depts: string[]; onClose: () => void }) {
  const { busy, save } = useSave(onClose);
  const [draft, setDraft] = useState<StaffDraft>({ dept: person?.dept ?? '', name: person?.name ?? '', role: person?.role ?? '', duty: person?.duty ?? '' });
  const ready = !!draft.dept.trim() && !!draft.name.trim() && !privateIn(draft.dept, draft.name, draft.role, draft.duty);
  const put = (key: keyof StaffDraft) => (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const next: StaffDraft = { dept: draft.dept.trim(), name: hideName(draft.name), role: draft.role.trim(), duty: draft.duty.trim() };
    save(
      () =>
        updateStaff(schoolId, (now) => {
          if (now.some((x) => x.id !== person?.id && sameStaff(x, next))) throw new Error(`${next.dept}에 이름과 업무가 같은 줄이 이미 있습니다.`);
          return person ? now.map((x) => (x.id === person.id ? { id: x.id, ...next } : x)) : [...now, newStaff(next)];
        }, undefined, forNext),
      person ? '교직원을 고쳤습니다.' : '교직원을 추가했습니다.',
    );
  }

  return (
    <Dialog
      title={person ? '교직원 수정' : '교직원 추가'}
      busy={busy}
      onClose={onClose}
      foot={
        <Foot
          form="sf-form"
          busy={busy}
          ready={ready}
          onClose={onClose}
          removeLabel="이 교직원 지우기"
          remove={person && (() => save(() => updateStaff(schoolId, (now) => now.filter((x) => x.id !== person.id), undefined, forNext), '교직원을 지웠습니다.'))}
        />
      }
    >
      <form id="sf-form" className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="sf-dept">부서</label>
          <input id="sf-dept" className="input" list="sf-depts" value={draft.dept} maxLength={30} onChange={put('dept')} placeholder="목록에서 고르거나 직접 쓰기" autoComplete="off" required autoFocus={!person} />
          <datalist id="sf-depts">
            {depts.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>
        <div className="sc-two">
          <div className="field">
            <label htmlFor="sf-name">이름</label>
            <input id="sf-name" className="input" value={draft.name} maxLength={20} onChange={put('name')} autoComplete="off" required />
            <PrivacyError text={draft.name} />
            <span className="hint">이름 끝 글자는 가려서 저장합니다.</span>
          </div>
          <div className="field">
            <label htmlFor="sf-role">직위 (선택)</label>
            <input id="sf-role" className="input" value={draft.role} maxLength={20} onChange={put('role')} placeholder="부장, 교사" autoComplete="off" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="sf-duty">담당 업무 (선택)</label>
          <textarea id="sf-duty" className="textarea" rows={4} value={draft.duty} maxLength={500} onChange={put('duty')} />
          <PrivacyError text={draft.duty} />
          <span className="hint">학교교육계획서에 공개된 내용만 적습니다. 사람 이름은 적지 않습니다.</span>
        </div>
      </form>
    </Dialog>
  );
}

export function DeptDialog({ schoolId, next: forNext, dept, count, onClose }: { schoolId: string; next: boolean; dept: string; count: number; onClose: () => void }) {
  const { busy, save } = useSave(onClose);
  const [name, setName] = useState(dept);
  const next = name.trim();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!next || next === dept || privateIn(next)) return;
    save(
      () =>
        updateStaff(
          schoolId,
          (now) => now.map((x) => (x.dept === dept ? { ...x, dept: next } : x)),
          (names) => {
            if (names.includes(next)) throw new Error(`${next}라는 부서가 이미 있습니다.`);
            return names.map((n) => (n === dept ? next : n));
          },
          forNext,
        ),
      '부서 이름을 고쳤습니다.',
    );
  }

  return (
    <Dialog
      title="부서 수정"
      busy={busy}
      onClose={onClose}
      foot={
        <Foot
          form="sf-dept-form"
          busy={busy}
          ready={!!next && next !== dept && !privateIn(next)}
          onClose={onClose}
          removeLabel={count ? `부서와 교직원 ${count}명 지우기` : '이 부서 지우기'}
          remove={() =>
            save(
              () =>
                updateStaff(
                  schoolId,
                  (now) => now.filter((x) => x.dept !== dept),
                  (names) => names.filter((n) => n !== dept),
                  forNext,
                ),
              '부서를 지웠습니다.',
            )
          }
        />
      }
    >
      <form id="sf-dept-form" className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="sf-dept-name">부서 이름</label>
          <input id="sf-dept-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
          <PrivacyError text={name} />
          <span className="hint">
            {forNext ? '새 학년도를 시작하면 월중행사 입력 창의 부서 목록에 더해집니다.' : '월중행사 입력 창의 부서 목록에도 반영됩니다. 이미 올린 월중행사의 부서 이름은 바뀌지 않습니다.'}
          </span>
        </div>
      </form>
    </Dialog>
  );
}

const KIND = { added: '새 교직원', changed: '바뀜', missing: '엑셀에 없음' };

function Side({ x, other }: { x?: StaffDraft; other?: StaffDraft }) {
  if (!x) return <span className="none">없음</span>;
  const mark = (key: keyof StaffDraft) => (other && other[key] !== x[key] ? <mark>{x[key] || '비움'}</mark> : x[key]);
  return (
    <>
      <span className="d">{mark('dept')}</span>
      {mark('name')} {mark('role')}
      <span className="d sf-duty">{mark('duty')}</span>
    </>
  );
}

// 올린 엑셀과 다른 사람만 보여 주고, 고른 것만 반영한다.
export function StaffCompare({ schoolId, next, diffs, problems, onClose }: { schoolId: string; next: boolean; diffs: StaffDiff[]; problems: string[]; onClose: () => void }) {
  const { busy, save } = useSave(onClose);
  // 엑셀에 없는 사람은 실수로 빠졌을 수 있어 그대로 두기로 시작한다
  const [picked, setPicked] = useState(() => diffs.filter((d) => d.kind !== 'missing').map((d) => d.key));
  const chosen = diffs.filter((d) => picked.includes(d.key));
  const missing = diffs.filter((d) => d.kind === 'missing').map((d) => d.key);
  const choose = (keys: string[], on: boolean) => setPicked((p) => (on ? [...new Set([...p, ...keys])] : p.filter((k) => !keys.includes(k))));

  return (
    <Dialog
      title={`엑셀과 다른 교직원 ${diffs.length}명`}
      className="sc-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          {chosen.length > 0 && (
            <button type="button" className="btn btn-primary event-save" disabled={busy} onClick={() => save(() => updateStaff(schoolId, (now) => applyStaff(now, chosen), undefined, next), `${chosen.length}명을 반영했습니다.`)}>
              {chosen.length}명 반영하기
            </button>
          )}
        </>
      }
    >
      {problems.length > 0 && (
        <ul className="tt-problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {missing.length > 1 && (
        <button type="button" className="btn-text" style={{ justifySelf: 'start', alignSelf: 'flex-start' }} onClick={() => choose(missing, true)}>
          엑셀에 없는 {missing.length}명 모두 지우기로 고르기
        </button>
      )}
      {diffs.length > 0 && (
        <table className="sc-diff">
          <thead>
            <tr>
              <th>구분</th>
              <th>지금</th>
              <th>엑셀</th>
              <th aria-label="고르기" />
            </tr>
          </thead>
          <tbody>
            {diffs.map((d) => {
              const on = picked.includes(d.key);
              return (
                <tr key={d.key}>
                  <td className="sc-kind">{KIND[d.kind]}</td>
                  <td data-t="지금">
                    <Side x={d.mine} />
                  </td>
                  <td data-t="엑셀">
                    <Side x={d.theirs} other={d.mine} />
                  </td>
                  <td>
                    <div className="seg" role="group" aria-label={`${(d.mine ?? d.theirs)!.name} 고르기`}>
                      <button type="button" className={on ? '' : 'on'} aria-pressed={!on} onClick={() => choose([d.key], false)}>
                        그대로 두기
                      </button>
                      <button type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => choose([d.key], true)}>
                        {d.kind === 'missing' ? '지우기' : '반영'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Dialog>
  );
}
