import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { collection, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Brand } from '../components/Brand';
import { CodeInput } from '../components/CodeInput';
import { GoogleButton } from '../components/GoogleButton';
import { IconChevronRight } from '../components/Icons';
import { SchoolPicker } from '../components/SchoolPicker';
import { saveAuthor, savedAuthor, saveRoom } from '../lib/author';
import { CODE_LENGTH } from '../lib/code';
import { isPermissionDenied } from '../lib/format';
import { accountRef, apply, removeAccount } from '../lib/members';
import { hideName, looksLikeName, privateIn, ROOM_ONLY } from '../lib/privacy';
import { school as config } from '../lib/school';
import { rememberSchool, rememberedSchool, useSession } from '../lib/session';
import type { DirectoryEntry } from '../lib/types';

export function EnterPage() {
  const { access, refresh, leave } = useSession();
  const remembered = rememberedSchool();
  const [school, setSchool] = useState<DirectoryEntry | null>(
    remembered ? { id: remembered.id, name: remembered.name, officeName: '' } : null,
  );
  const [code, setCode] = useState('');
  // 이 사이트에 학교가 하나뿐이면 학교 이름을 묻지 않는다. null이면 아직 확인하는 중이다.
  const [only, setOnly] = useState<boolean | null>(null);
  const [name, setName] = useState(savedAuthor);
  const [room, setRoom] = useState('');
  const [errors, setErrors] = useState<{ school?: string; code?: string; name?: string; room?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDocs(query(collection(db, 'directory'), limit(2))).then(
      (snap) => {
        if (snap.size === 1) {
          const d = snap.docs[0];
          setSchool({ id: d.id, ...(d.data() as Omit<DirectoryEntry, 'id'>) });
        }
        setOnly(snap.size === 1);
      },
      () => setOnly(false),
    );
  }, []);

  const user = 'user' in access && access.user && !access.user.isAnonymous ? access.user : null;
  const joining = access.kind === 'none' ? user : null;
  const schoolId = school?.id;
  // 다른 기기에서 이미 신청했거나 승인받은 계정이면 다시 적지 않는다.
  const [known, setKnown] = useState<string | null>(null);
  useEffect(() => {
    if (!joining || !schoolId || !school) return;
    let on = true;
    getDoc(accountRef(schoolId, 'members', joining.uid))
      .then((s) => {
        if (!on) return;
        if (!s.exists()) return setKnown(schoolId);
        rememberSchool(schoolId, school.name);
        return refresh();
      })
      .catch(() => on && setKnown(schoolId));
    return () => {
      on = false;
    };
  }, [joining, schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (access.kind === 'device' || access.kind === 'admin') return <Navigate to="/app" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!school) next.school = '목록에서 학교를 골라 주세요.';
    if (code.length !== CODE_LENGTH) next.code = '코드 6자리를 모두 입력해 주세요.';
    if (!name.trim()) next.name = '본인 이름을 적어 주세요.';
    else if (privateIn(hideName(name))) next.name = privateIn(hideName(name));
    if (!room.trim()) next.room = '교실명을 적어 주세요.';
    else if (looksLikeName(room)) next.room = ROOM_ONLY;
    else if (privateIn(room)) next.room = privateIn(room);
    setErrors(next);
    if (Object.keys(next).length > 0 || !school || !user) return;

    setBusy(true);
    try {
      await apply(school.id, 'members', user, { code, name: name.trim(), room: room.trim() });
      saveAuthor(name.trim());
      saveRoom(room);
      rememberSchool(school.id, school.name);
      await refresh();
    } catch (err) {
      if (isPermissionDenied(err)) setErrors({ code: '코드가 맞지 않습니다. 다시 확인해 주세요.' });
      else setErrors({ form: '신청하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <Brand name={only && school ? school.name : undefined} sub={only ? '이음 교무실' : undefined} />
      {!user && (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">교직원 입장</h2>
            <p className="card-sub">구글 계정으로 로그인합니다. 처음이면 입장을 신청하고 승인받습니다.</p>
          </div>
          {access.kind === 'none' && access.expired && <p className="chip chip-line">학교 코드만으로 들어오던 기기의 입장이 끝났습니다. 구글 계정으로 들어와 주세요.</p>}
          <GoogleButton auth={auth} chooseAccount />
          <Link className="btn-text" to="/request-code" style={{ alignSelf: 'center' }}>
            코드 요청하기
          </Link>
        </div>
      )}
      {access.kind === 'waiting' && (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">승인 대기</h2>
            <p className="card-sub">대표교사나 부관리자가 승인하면 이 화면에서 바로 들어갑니다. 창을 닫아도 신청은 남습니다.</p>
          </div>
          <p className="signed-as">{access.user.email}</p>
          <div className="row">
            <button className="btn btn-secondary" onClick={() => leave()}>
              로그아웃하기
            </button>
            <button className="btn-text" onClick={() => removeAccount(access.schoolId, 'members', access.user.uid).catch(() => undefined)}>
              신청 취소하기
            </button>
          </div>
        </div>
      )}
      {user && access.kind !== 'waiting' && schoolId && known !== schoolId && (
        <p className="muted" role="status">
          계정을 확인하는 중입니다.
        </p>
      )}
      {user && access.kind !== 'waiting' && only !== null && (!schoolId || known === schoolId) && (
      <form className="card center-card stack" onSubmit={submit} noValidate>
        <div>
          <h2 className="card-title">입장 신청</h2>
          <p className="card-sub">처음 한 번만 적습니다. 이메일, 끝 글자를 가린 이름, 교실명을 학교 관리자가 보고 승인합니다.</p>
        </div>
        <div className="spread signed-as">
          <span>{user.email}</span>
          <button type="button" className="btn-text" onClick={() => leave()}>
            다른 계정
          </button>
        </div>
        {only === false && (
          <SchoolPicker
            value={school}
            onChange={(v) => {
              setSchool(v);
              if (v) setErrors((e) => ({ ...e, school: undefined }));
            }}
            error={errors.school}
          />
        )}
        <div className="field">
          <label id="code-label">학교 코드</label>
          <CodeInput value={code} onChange={setCode} invalid={!!errors.code} describedBy="code-err" />
          {errors.code ? (
            <span id="code-err" className="error">
              {errors.code}
            </span>
          ) : (
            <span className="hint">교내 메신저로 받은 숫자 6자리입니다.</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="real-name">본인 이름</label>
          <input
            id="real-name"
            className="input"
            value={name}
            maxLength={20}
            placeholder="예: 김민"
            autoComplete="name"
            aria-invalid={errors.name ? 'true' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {errors.name ? <span className="error">{errors.name}</span> : <span className="hint">이름 끝 글자는 가려서 저장합니다.</span>}
        </div>
        <div className="field">
          <label htmlFor="room-name">교실명</label>
          <input
            id="room-name"
            className="input"
            value={room}
            maxLength={20}
            placeholder="예: 중학 2-1, 3층 교무실"
            aria-invalid={errors.room ? 'true' : undefined}
            onChange={(e) => setRoom(e.target.value)}
          />
          {errors.room ? <span className="error">{errors.room}</span> : <span className="hint">글을 올리면 이름 대신 교실명이 보입니다.</span>}
        </div>
        {errors.form && <p className="error">{errors.form}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? '확인하는 중' : '신청하기'}
        </button>
        <Link className="btn-text" to="/request-code" style={{ alignSelf: 'center' }}>
          코드 요청하기
        </Link>
      </form>
      )}
      <Link className="lead-link" to={config.serverJobs ? '/lead' : '/admin'}>
        <span>
          <b>학교 대표교사</b>
          <small>학교 개설, 대표교사 로그인</small>
        </span>
        <IconChevronRight size={22} />
      </Link>
      <p className="safe-line">학교 일정과 공개된 자료만 담습니다. 학생 이름과 연락처는 적지 않습니다.</p>
      <p className="legal-links">
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
        <a href={`mailto:${config.operatorEmail}`}>문의</a>
      </p>
    </main>
  );
}
