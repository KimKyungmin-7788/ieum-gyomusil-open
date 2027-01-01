import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { signInAnonymously } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Brand } from '../components/Brand';
import { SchoolPicker } from '../components/SchoolPicker';
import { hideName, privateIn } from '../lib/privacy';
import { school as config } from '../lib/school';
import type { DirectoryEntry } from '../lib/types';

export function RequestCodePage() {
  const [school, setSchool] = useState<DirectoryEntry | null>(null);
  const [name, setName] = useState('');
  const [dept, setDept] = useState('');
  const [intro, setIntro] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!school) next.school = '목록에서 학교를 골라 주세요.';
    if (!name.trim()) next.name = '이름을 적어 주세요.';
    if (!intro.trim()) next.intro = '대표 선생님이 알아볼 수 있게 자기소개를 적어 주세요.';
    const why = privateIn(name, dept, intro);
    if (why) next.intro = why;
    setErrors(next);
    if (Object.keys(next).length > 0 || !school) return;

    setBusy(true);
    try {
      if (!auth.currentUser) await signInAnonymously(auth);
      const ref = await addDoc(collection(db, `schools/${school.id}/codeRequests`), {
        name: hideName(name),
        dept: dept.trim(),
        intro: intro.trim(),
        createdAt: serverTimestamp(),
        status: 'new',
        notified: false,
      });
      // 이메일 알림은 실패해도 알림함에는 이미 쌓여 있다.
      if (config.serverJobs) {
        await fetch('/api/code-request-notify', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ schoolId: school.id, requestId: ref.id }),
        }).catch(() => undefined);
      }
      setDone(true);
    } catch {
      setErrors({ form: '요청을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <Brand />
      {done ? (
        <div className="card center-card stack">
          <h2 className="card-title">요청을 보냈습니다</h2>
          <p className="card-sub">
            대표 선생님과 부관리자 선생님께 알림이 갔습니다. 본인 확인 뒤 교내 메신저 등으로 코드를 직접 전해
            드립니다.
          </p>
          <Link className="btn btn-primary btn-block" to="/enter">
            입장 화면으로 가기
          </Link>
        </div>
      ) : (
        <form className="card center-card stack" onSubmit={submit} noValidate>
          <div>
            <h2 className="card-title">코드 요청하기</h2>
            <p className="card-sub">학교 코드를 잊으셨다면 대표 선생님께 요청을 보내 주세요.</p>
          </div>
          <SchoolPicker value={school} onChange={setSchool} error={errors.school} />
          <div className="field">
            <label htmlFor="rq-name">이름</label>
            <input id="rq-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} aria-invalid={errors.name ? 'true' : undefined} />
            {errors.name ? <span className="error">{errors.name}</span> : <span className="hint">이름 끝 글자는 가려서 보냅니다. 부서와 맡은 일을 함께 적어 주세요.</span>}
          </div>
          <div className="field">
            <label htmlFor="rq-dept">부서</label>
            <input id="rq-dept" className="input" value={dept} maxLength={30} placeholder="예: 교무부" onChange={(e) => setDept(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rq-intro">자기소개</label>
            <textarea
              id="rq-intro"
              className="textarea"
              value={intro}
              maxLength={500}
              placeholder="예: 고등과정 2학년 1반 담임입니다. 새로 바꾼 휴대폰에서 입장하려고 합니다."
              onChange={(e) => setIntro(e.target.value)}
              aria-invalid={errors.intro ? 'true' : undefined}
            />
            {errors.intro && <span className="error">{errors.intro}</span>}
          </div>
          {errors.form && <p className="error">{errors.form}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? '보내는 중' : '보내기'}
          </button>
          <Link className="btn-text" to="/enter" style={{ alignSelf: 'center' }}>
            입장 화면으로 돌아가기
          </Link>
        </form>
      )}
    </main>
  );
}
