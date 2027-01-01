import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconUserPlus } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { school as config } from '../lib/school';
import { formatDateTime } from '../lib/format';
import { approve, removeAccount, resetSecondFactor, useAccounts, type Account, type AccountKind } from '../lib/members';

/** 계정 한 줄 목록: 승인 대기가 위, 승인한 계정이 아래 */
export function AccountList({ schoolId, kind, empty }: { schoolId: string; kind: AccountKind; empty: string }) {
  const toast = useToast();
  const list = useAccounts(schoolId, kind);
  const [target, setTarget] = useState<Account | null>(null);
  const [resetting, setResetting] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  if (!list) return null;
  const waiting = list.filter((x) => x.status === 'waiting'), approved = list.filter((x) => x.status === 'approved');
  const label = (x: Account) => [x.name, x.room].filter(Boolean).join(' · ');

  async function run(work: Promise<void>, done: string) {
    setBusy(true);
    try {
      await work;
      toast(done);
      setTarget(null);
      setResetting(null);
    } catch {
      toast('처리하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {list.length === 0 && <p className="empty">{empty}</p>}
      {list.length > 0 && (
        <ul className="list accounts">
          {[...waiting, ...approved].map((x) => (
            <li key={x.id}>
              <div className="who">
                <div className="row">
                  <span className="title">{label(x)}</span>
                  {x.status === 'waiting' && <span className="chip">승인 대기</span>}
                </div>
                <div className="muted">{x.email}</div>
                <div className="muted">{x.status === 'waiting' ? `${formatDateTime(x.appliedAt)} 신청` : `${formatDateTime(x.approvedAt)} 승인`}</div>
              </div>
              <div className="row">
                {x.status === 'waiting' && (
                  <button className="btn btn-primary" disabled={busy} aria-label={`${label(x)} 승인하기`} onClick={() => run(approve(schoolId, kind, x.id), `${label(x)} 계정을 승인했습니다.`)}>
                    승인하기
                  </button>
                )}
                {config.secondFactor && (
                  <button className="btn btn-secondary" disabled={busy} aria-label={`${label(x)} 2차 인증 초기화`} onClick={() => setResetting(x)}>
                    2차 인증 초기화
                  </button>
                )}
                <button className="btn btn-danger" disabled={busy} aria-label={`${label(x)} ${x.status === 'waiting' ? '거절하기' : '내보내기'}`} onClick={() => setTarget(x)}>
                  {x.status === 'waiting' ? '거절하기' : '내보내기'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {resetting && (
        <ConfirmDialog
          title="2차 인증을 초기화할까요?"
          confirmLabel="초기화하기"
          danger
          busy={busy}
          onConfirm={() => run(resetSecondFactor(schoolId, kind, resetting.id), `${label(resetting)} 계정의 2차 인증을 초기화했습니다.`)}
          onCancel={() => setResetting(null)}
        >
          휴대전화를 잃어버렸거나 바꾼 사람이 본인인지 직접 확인해 주세요. {label(resetting)}({resetting.email}) 계정은 다음에 로그인할 때 인증 앱을 새로 등록합니다.
        </ConfirmDialog>
      )}
      {target && (
        <ConfirmDialog
          title={target.status === 'waiting' ? '신청을 거절할까요?' : '이 계정을 내보낼까요?'}
          confirmLabel={target.status === 'waiting' ? '거절하기' : '내보내기'}
          danger
          busy={busy}
          onConfirm={() => run(removeAccount(schoolId, kind, target.id), target.status === 'waiting' ? '신청을 거절했습니다.' : `${label(target)} 계정을 내보냈습니다.`)}
          onCancel={() => setTarget(null)}
        >
          {label(target)}({target.email}) 계정의 기록을 지웁니다. 다시 들어오려면 코드를 넣어 새로 신청하고 승인받아야 합니다.
        </ConfirmDialog>
      )}
    </>
  );
}

export function AccountsSection({ schoolId }: { schoolId: string }) {
  return (
    <section className="section stack">
      <SectionHead icon={<IconUserPlus size={20} />} title="교직원 계정" sub="본인이 맞는지 확인하고 승인해 주세요. 학교를 옮긴 교직원은 내보내 주세요." />
      <AccountList schoolId={schoolId} kind="members" empty="입장을 신청한 교직원이 없습니다." />
    </section>
  );
}
