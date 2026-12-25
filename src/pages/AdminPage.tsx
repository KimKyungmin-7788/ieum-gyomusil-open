import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { Brand } from '../components/Brand';
import { GoogleButton } from '../components/GoogleButton';
import { IconSearch } from '../components/Icons';
import { generateCode } from '../lib/code';
import { isPermissionDenied } from '../lib/format';
import { useSession } from '../lib/session';
import type { NeisSchool } from '../lib/types';
import { currentAcademicYear } from '../lib/year';

export function AdminPage() {
  const { access, refresh, leave } = useSession();

  if (access.kind === 'loading') return null;
  if (access.kind === 'admin') return <Navigate to="/app" replace />;

  const user = access.kind === 'none' || access.kind === 'applicant' ? access.user : null;
  const googleUser = user && !user.isAnonymous ? user : null;
  const isOperator = access.kind === 'none' || access.kind === 'applicant' ? access.isOperator : false;

  return (
    <main className="center-page">
      <Brand sub="대표교사 로그인" />
      {!googleUser && (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">대표교사 로그인</h2>
            <p className="card-sub">학교를 관리하려면 구글 계정으로 로그인해 주세요.</p>
          </div>
          <GoogleButton />
          <Link className="btn-text" to="/enter" style={{ alignSelf: 'center' }}>
            교직원 입장 화면으로 가기
          </Link>
        </div>
      )}

      {googleUser && access.kind === 'applicant' && (
        <div className="card center-card stack">
          {access.school.status === 'pending' ? (
            <>
              <h2 className="card-title">승인을 기다리고 있습니다</h2>
              <p className="card-sub">
                {access.school.name} 개설 신청이 접수되었습니다. 운영자가 승인하면 학교 코드가 발급되고, 이 화면에서
                바로 관리 화면으로 들어갈 수 있습니다.
              </p>
            </>
          ) : (
            <>
              <h2 className="card-title">개설 신청이 승인되지 않았습니다</h2>
              <p className="card-sub">{access.school.name} 개설 신청이 거절되었습니다. 자세한 내용은 운영자에게 문의해 주세요.</p>
            </>
          )}
          <div className="row">
            <button className="btn btn-primary" onClick={() => refresh()}>
              다시 확인하기
            </button>
            <button className="btn btn-secondary" onClick={() => leave()}>
              로그아웃하기
            </button>
          </div>
        </div>
      )}

      {googleUser && access.kind === 'none' && !isOperator && (
        <div className="card center-card stack">
          <h2 className="card-title">등록되지 않은 계정</h2>
          <p className="card-sub">
            {googleUser.email} 계정은 대표교사나 부관리자로 등록되어 있지 않습니다. 교직원은 학교 코드로 입장해 주세요.
          </p>
          <div className="row">
            <Link className="btn btn-primary" to="/enter" style={{ textDecoration: 'none' }}>
              교직원 입장
            </Link>
            <button className="btn btn-secondary" onClick={() => leave()}>
              로그아웃하기
            </button>
          </div>
        </div>
      )}

      {googleUser && access.kind === 'none' && isOperator && <OpenForm onDone={refresh} onLogout={leave} defaultName={googleUser.displayName ?? ''} email={googleUser.email ?? ''} />}

      {isOperator && (
        <Link className="pill" to="/operator">
          운영자 화면으로 가기
        </Link>
      )}
    </main>
  );
}

// 운영자가 자기 학교를 연다. 승인 없이 바로 열리고 학교 코드가 나온다.
function OpenForm({
  onDone,
  onLogout,
  defaultName,
  email,
}: {
  onDone: () => Promise<void>;
  onLogout: () => Promise<void>;
  defaultName: string;
  email: string;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<NeisSchool[] | null>(null);
  const [picked, setPicked] = useState<NeisSchool | null>(null);
  const [ownerName, setOwnerName] = useState(defaultName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(e: FormEvent) {
    e.preventDefault();
    setError('');
    setPicked(null);
    if (q.trim().length < 2) {
      setError('학교 이름을 두 글자 이상 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/schools?q=${encodeURIComponent(q.trim())}`);
      const data = (await res.json()) as { schools?: NeisSchool[]; error?: string };
      if (!res.ok) throw new Error(data.error);
      setResults(data.schools ?? []);
    } catch (err) {
      setError((err as Error).message || 'NEIS 검색에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function open() {
    if (!picked) return;
    if (!ownerName.trim()) {
      setError('대표교사 이름을 적어 주세요.');
      return;
    }
    setBusy(true);
    setError('');
    const id = `${picked.officeCode}_${picked.schoolCode}`;
    const batch = writeBatch(db);
    batch.set(doc(db, `schools/${id}`), {
      neisOfficeCode: picked.officeCode,
      neisSchoolCode: picked.schoolCode,
      name: picked.name,
      officeName: picked.officeName,
      kind: picked.kind,
      address: picked.address,
      status: 'approved',
      academicYear: currentAcademicYear(),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, `schools/${id}/admin/roles`), {
      ownerEmail: email,
      ownerName: ownerName.trim(),
      subAdmins: [],
      subAdminEmails: [],
    });
    batch.set(doc(db, `adminIndex/${email}`), { schoolId: id, role: 'owner' });
    batch.set(doc(db, `schools/${id}/private/code`), {
      code: generateCode(),
      academicYear: currentAcademicYear(),
      issuedAt: serverTimestamp(),
    });
    batch.set(doc(db, `directory/${id}`), { name: picked.name, officeName: picked.officeName });
    try {
      await batch.commit();
      await onDone();
    } catch (err) {
      setError(
        isPermissionDenied(err)
          ? '이미 개설했거나 신청 기록이 남은 학교라 개설할 수 없습니다.'
          : '개설하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card center-card wide stack">
      <div className="spread">
        <div>
          <h2 className="card-title">학교 개설</h2>
          <p className="card-sub">NEIS에서 학교를 찾아 골라 주세요. 바로 열리고 학교 코드가 발급됩니다.</p>
        </div>
        <button className="btn-text" onClick={() => onLogout()}>
          로그아웃하기
        </button>
      </div>
      <form className="row" onSubmit={search} style={{ flexWrap: 'nowrap' }}>
        <label htmlFor="neis-q" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
          학교 이름 검색
        </label>
        <input id="neis-q" className="input" value={q} placeholder="학교 이름 (예: 이음학교)" onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-secondary" disabled={busy} style={{ flex: 'none' }}>
          <IconSearch size={18} />
          검색하기
        </button>
      </form>

      {results && results.length === 0 && <p className="empty">검색 결과가 없습니다. 학교 이름을 다시 확인해 주세요.</p>}
      {results && results.length > 0 && (
        <ul className="list" aria-label="검색 결과">
          {results.map((s) => {
            const selected = picked?.schoolCode === s.schoolCode && picked.officeCode === s.officeCode;
            return (
              <li key={`${s.officeCode}_${s.schoolCode}`}>
                <div>
                  <div className="row">
                    <span className="title">{s.name}</span>
                    <span className={s.kind === '특수학교' ? 'chip' : 'chip chip-gray'}>{s.kind}</span>
                  </div>
                  <div className="muted">
                    {s.officeName} {s.address && `· ${s.address}`}
                  </div>
                </div>
                <button className={`btn ${selected ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setPicked(s)}>
                  {selected ? '선택됨' : '선택하기'}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {picked && (
        <div className="section stack">
          <div className="field">
            <label htmlFor="owner-name">대표교사 이름</label>
            <input id="owner-name" className="input" value={ownerName} maxLength={30} onChange={(e) => setOwnerName(e.target.value)} />
            <span className="hint">로그인한 계정: {email}</span>
          </div>
          <button className="btn btn-primary btn-block" onClick={open} disabled={busy}>
            {picked.name} 개설하기
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
