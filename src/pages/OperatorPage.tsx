import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Brand } from '../components/Brand';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GoogleButton } from '../components/GoogleButton';
import { useToast } from '../components/Toast';
import { generateCode } from '../lib/code';
import { formatDateTime } from '../lib/format';
import { useSession } from '../lib/session';
import { school as config } from '../lib/school';
import type { Roles, School } from '../lib/types';
import { AdminFactors } from './AdminFactors';
import { OpenCodes } from './OpenCodes';
import { SchoolStatus } from './SchoolStatus';

type Row = { id: string; school: School; roles: Roles };

export function OperatorPage() {
  const { access, leave } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [approved, setApproved] = useState<Row[]>([]);
  const [target, setTarget] = useState<{ row: Row; action: 'approve' | 'reject' } | null>(null);
  const [busy, setBusy] = useState(false);

  const isOperator = (access.kind === 'none' || access.kind === 'applicant' || access.kind === 'admin') && access.isOperator;

  const load = useCallback(async () => {
    const fetchRows = async (status: string) => {
      const snap = await getDocs(query(collection(db, 'schools'), where('status', '==', status)));
      return Promise.all(
        snap.docs.map(async (d) => ({
          id: d.id,
          school: d.data() as School,
          roles: (await getDoc(doc(db, `schools/${d.id}/admin/roles`))).data() as Roles,
        })),
      );
    };
    setRows(await fetchRows('pending'));
    setApproved(await fetchRows('approved'));
  }, []);

  useEffect(() => {
    if (isOperator) void load();
  }, [isOperator, load]);

  async function decide() {
    if (!target) return;
    setBusy(true);
    const { row, action } = target;
    const batch = writeBatch(db);
    if (action === 'approve') {
      batch.update(doc(db, `schools/${row.id}`), { status: 'approved' });
      batch.set(doc(db, `schools/${row.id}/private/code`), {
        code: generateCode(),
        academicYear: row.school.academicYear,
        issuedAt: serverTimestamp(),
      });
      batch.set(doc(db, `directory/${row.id}`), { name: row.school.name, officeName: row.school.officeName });
    } else {
      batch.update(doc(db, `schools/${row.id}`), { status: 'rejected' });
    }
    try {
      await batch.commit();
      toast(action === 'approve' ? `${row.school.name}을(를) 승인했습니다. 학교 코드가 발급되었습니다.` : '신청을 거절했습니다.');
      setTarget(null);
      await load();
    } catch {
      toast('처리하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  if (access.kind === 'loading') return null;

  if (!isOperator) {
    const signedInGoogle = 'user' in access && access.user && !access.user.isAnonymous;
    return (
      <main className="center-page">
        <Brand sub="운영자 화면" />
        <div className="card center-card stack">
          {signedInGoogle ? (
            <>
              <h2 className="card-title">운영자 계정이 아닙니다</h2>
              <p className="card-sub">이 화면은 서비스 운영자만 쓸 수 있습니다.</p>
              <button className="btn btn-secondary" onClick={() => leave()}>
                로그아웃하기
              </button>
            </>
          ) : (
            <>
              <h2 className="card-title">운영자 로그인</h2>
              <GoogleButton auth={auth} />
            </>
          )}
          <Link className="btn-text" to="/enter" style={{ alignSelf: 'center' }}>
            입장 화면으로 가기
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="center-page" style={{ justifyContent: 'flex-start' }}>
      <Brand sub="운영자 화면" />
      <section className="card center-card wide stack">
        <div className="spread">
          <div>
            <h2 className="card-title">
              개설 신청 <span className="badge">{rows?.length ?? 0}</span>
            </h2>
            <p className="card-sub">학교와 신청자를 확인한 뒤 승인해 주세요. 승인하면 6자리 학교 코드가 발급됩니다.</p>
          </div>
          <div className="row">
            {access.kind === 'admin' && (
              <button className="btn-text" onClick={() => navigate('/app')}>
                교무실로 가기
              </button>
            )}
            <button className="btn-text" onClick={() => leave()}>
              로그아웃하기
            </button>
          </div>
        </div>
        {rows === null && <p className="empty">불러오는 중입니다.</p>}
        {rows?.length === 0 && <p className="empty">새 개설 신청이 없습니다.</p>}
        {rows && rows.length > 0 && (
          <ul className="list">
            {rows.map((r) => (
              <li key={r.id}>
                <div>
                  <div className="row">
                    <span className="title">{r.school.name}</span>
                    <span className={r.school.kind === '특수학교' ? 'chip' : 'chip chip-gray'}>{r.school.kind}</span>
                  </div>
                  <div className="muted">
                    {r.school.officeName} · NEIS {r.school.neisSchoolCode}
                  </div>
                  <div className="muted">
                    신청자 {r.roles.ownerName} ({r.roles.ownerEmail}) · {formatDateTime(r.school.createdAt)}
                  </div>
                </div>
                <div className="row">
                  <button className="btn btn-secondary" onClick={() => setTarget({ row: r, action: 'reject' })}>
                    거절하기
                  </button>
                  <button className="btn btn-primary" onClick={() => setTarget({ row: r, action: 'approve' })}>
                    승인하기
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 이 프로그램을 나눠 주는 우리 사이트에만 있다 */}
      {config.serverJobs ? (
        <>
          <SchoolStatus ours={approved} />
          {config.secondFactor && <AdminFactors schools={approved} me={access.user?.email ?? ''} />}
          <OpenCodes />
        </>
      ) : (
        <section className="card center-card wide stack">
          <h2 className="card-title">운영 중인 학교</h2>
          {approved.length === 0 ? (
            <p className="empty">아직 승인한 학교가 없습니다.</p>
          ) : (
            <ul className="list">
              {approved.map((r) => (
                <li key={r.id}>
                  <div>
                    <div className="title">{r.school.name}</div>
                    <div className="muted">
                      {r.school.officeName} · 대표 {r.roles.ownerName} ({r.roles.ownerEmail})
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {target && (
        <ConfirmDialog
          title={target.action === 'approve' ? '개설을 승인할까요?' : '개설 신청을 거절할까요?'}
          confirmLabel={target.action === 'approve' ? '승인하기' : '거절하기'}
          danger={target.action === 'reject'}
          busy={busy}
          onConfirm={decide}
          onCancel={() => setTarget(null)}
        >
          {target.row.school.name} ({target.row.school.officeName})
          {target.action === 'approve' ? ' 개설을 승인하고 학교 코드를 발급합니다.' : ' 신청을 거절합니다.'}
        </ConfirmDialog>
      )}
    </main>
  );
}
