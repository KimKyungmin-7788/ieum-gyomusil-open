import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { resetAdminFactor } from '../lib/members';
import type { Roles, School } from '../lib/types';

type Admin = { schoolId: string; school: string; role: string; name: string; email: string };

// 운영자 화면의 관리자 2차 인증: 휴대전화를 잃어버린 대표교사와 부관리자의 등록을 지운다. 운영자 본인은 목록에 없다.
export function AdminFactors({ schools, me }: { schools: { id: string; school: School; roles: Roles }[]; me: string }) {
  const toast = useToast();
  const [target, setTarget] = useState<Admin | null>(null);
  const [busy, setBusy] = useState(false);
  const admins: Admin[] = schools
    .flatMap(({ id, school, roles }) => [
      { schoolId: id, school: school.name, role: '대표교사', name: roles.ownerName, email: roles.ownerEmail },
      ...roles.subAdmins.map((x) => ({ schoolId: id, school: school.name, role: '부관리자', name: x.name, email: x.email })),
    ])
    .filter((x) => x.email.toLowerCase() !== me.toLowerCase());

  async function reset() {
    if (!target) return;
    setBusy(true);
    try {
      await resetAdminFactor(target.schoolId, target.email);
      toast(`${target.name} 계정의 2차 인증을 초기화했습니다.`);
      setTarget(null);
    } catch (e) {
      toast((e as Error).message === '404' ? '아직 로그인한 적이 없는 계정입니다.' : '처리하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card center-card wide stack">
      <div>
        <h2 className="card-title">관리자 2차 인증</h2>
        <p className="card-sub">휴대전화를 잃어버렸거나 바꾼 대표교사와 부관리자의 인증 앱 등록을 지웁니다.</p>
      </div>
      {admins.length === 0 && <p className="empty">운영자 말고는 대표교사나 부관리자가 없습니다.</p>}
      {admins.length > 0 && (
        <ul className="list accounts">
          {admins.map((x) => (
            <li key={`${x.schoolId} ${x.email}`}>
              <div className="who">
                <div className="title">{x.name}</div>
                <div className="muted">
                  {x.school} · {x.role}
                </div>
                <div className="muted">{x.email}</div>
              </div>
              <button className="btn btn-secondary" aria-label={`${x.name} 2차 인증 초기화`} onClick={() => setTarget(x)}>
                2차 인증 초기화
              </button>
            </li>
          ))}
        </ul>
      )}
      {target && (
        <ConfirmDialog title="2차 인증을 초기화할까요?" confirmLabel="초기화하기" danger busy={busy} onConfirm={reset} onCancel={() => setTarget(null)}>
          전화나 대면으로 본인인지 직접 확인해 주세요. {target.name}({target.email}) 계정은 다음에 로그인할 때 인증 앱을 새로 등록합니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
