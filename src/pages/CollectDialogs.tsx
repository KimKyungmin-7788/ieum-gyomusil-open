import { useState, type FormEvent } from 'react';
import { deleteLink, dueDate, dueLabel, FORM_KINDS, isGoogleUrl, saveLink, type Collect, type FormFile, type LinkKind } from '../lib/collects';
import { PrivacyError } from '../components/PrivacyError';
import { deptColor } from '../lib/dept';
import { privateIn } from '../lib/privacy';
import { useSave } from './RepairDialogs';
import { Dialog } from './TimetableDialogs';

const DEPT_KEY = 'ieum.lastDept'; // 월중행사 입력 창과 함께 쓴다

/** 취합·서식 올리기와 고치기 */
export function LinkForm({ schoolId, kind, item, depts, today, author, onClose }: { schoolId: string; kind: LinkKind; item?: Collect | FormFile; depts: string[]; today: string; author: string; onClose: () => void }) {
  const { busy, save } = useSave();
  const isForm = kind === 'forms';
  const what = isForm ? '서식' : '취합';
  const [title, setTitle] = useState(item?.title ?? '');
  const [dept, setDept] = useState(item?.dept ?? localStorage.getItem(DEPT_KEY) ?? '');
  const [due, setDue] = useState(item && 'due' in item ? item.due : '');
  const [target, setTarget] = useState(item && 'due' in item ? item.target : '');
  const [type, setType] = useState(item && 'kind' in item ? item.kind : FORM_KINDS[0]);
  const [url, setUrl] = useState(item?.url ?? '');
  // 고치는 동안 부서 이름이 목록에서 없어졌어도 적힌 부서는 남긴다
  const options = item && depts.length && !depts.includes(item.dept) ? [...depts, item.dept] : depts;
  const picked = options.length && !options.includes(dept) ? '' : dept.trim();
  const link = url.trim();
  const goodUrl = isGoogleUrl(link);
  const ready = !!title.trim() && !!picked && goodUrl && (isForm || (!!due && !!target.trim())) && !privateIn(title, target, picked);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const base = { title: title.trim(), dept: picked, url: link };
    const draft = isForm ? { ...base, kind: type } : { ...base, due, target: target.trim() };
    localStorage.setItem(DEPT_KEY, picked);
    save(() => saveLink(schoolId, kind, draft, item?.id, author), item ? `${what}을 고쳤습니다.` : `${what}을 올렸습니다.`, onClose);
  }

  return (
    <Dialog
      title={item ? `${what} 고치기` : `${what} 올리기`}
      className="rp-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          <button type="submit" form="co-form" className="btn btn-primary" disabled={!ready || busy}>
            {item ? '저장하기' : '올리기'}
          </button>
        </>
      }
    >
      <form id="co-form" className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="co-title">{isForm ? '서식 이름' : '제목'}</label>
          <input id="co-title" className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} autoFocus />
          <PrivacyError text={title} />
        </div>
        <div className="co-two">
          <div className="field">
            <label htmlFor="co-dept">부서</label>
            {options.length ? (
              <select id="co-dept" className="select" value={picked} onChange={(e) => setDept(e.target.value)}>
                <option value="" disabled>
                  고르기
                </option>
                {options.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            ) : (
              <input id="co-dept" className="input" value={dept} maxLength={30} onChange={(e) => setDept(e.target.value)} />
            )}
          </div>
          {isForm ? (
            <div className="field">
              <label htmlFor="co-kind">종류</label>
              <select id="co-kind" className="select" value={type} onChange={(e) => setType(e.target.value)}>
                {FORM_KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="co-due">마감일</label>
              <input id="co-due" className="input" type="date" value={due} min={item ? '2000-01-01' : today} max="2099-12-31" onChange={(e) => setDue(e.target.value)} />
            </div>
          )}
        </div>
        {!isForm && (
          <div className="field">
            <label htmlFor="co-target">대상</label>
            <input id="co-target" className="input" value={target} maxLength={40} onChange={(e) => setTarget(e.target.value)} />
            <PrivacyError text={target} />
          </div>
        )}
        <div className="field">
          <label htmlFor="co-url">{isForm ? '드라이브 주소' : '구글시트 주소'}</label>
          <input id="co-url" className="input" type="url" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!link && !goodUrl} aria-describedby="co-url-error co-url-hint" />
          {link && !goodUrl && <span className="error" id="co-url-error" role="alert">docs.google.com이나 drive.google.com으로 시작하는 주소를 넣어 주세요.</span>}
          <span className="hint" id="co-url-hint">
            {isForm ? '파일의 공유 설정이 ‘링크가 있는 모든 사용자, 뷰어’인지 확인해 주세요.' : '시트의 공유 설정이 ‘링크가 있는 모든 사용자, 편집자’인지 확인해 주세요. 학생 이름이나 연락처를 받는 시트는 받을 사람만 지정해 공유해 주세요.'}
          </span>
        </div>
      </form>
    </Dialog>
  );
}

/** 내용 보기. 올린 기기와 관리자에게만 고치기와 지우기가 보인다. */
export function LinkDetail({ schoolId, kind, item, depts, today, canEdit, onEdit, onClose }: { schoolId: string; kind: LinkKind; item: Collect | FormFile; depts: string[]; today: string; canEdit: boolean; onEdit: () => void; onClose: () => void }) {
  const { busy, save } = useSave();
  const [asking, setAsking] = useState(false);
  const isForm = kind === 'forms';
  const what = isForm ? '서식' : '취합';

  return (
    <Dialog
      title={`${what} 내용`}
      className="rp-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        asking ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)} disabled={busy}>
              그만두기
            </button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => save(() => deleteLink(schoolId, kind, item.id), `${what}을 지웠습니다.`, onClose)}>
              이 {what} 지우기
            </button>
          </>
        ) : (
          <>
            {canEdit && (
              <>
                <button type="button" className="btn btn-secondary left" onClick={() => setAsking(true)}>
                  지우기
                </button>
                <button type="button" className="btn btn-secondary" onClick={onEdit}>
                  고치기
                </button>
              </>
            )}
            <a className="btn btn-primary co-open" href={item.url} target="_blank" rel="noopener noreferrer">
              {isForm ? '서식 열기' : '시트 열기'}
            </a>
          </>
        )
      }
    >
      <dl className="rp-info co-info">
        <dt>{isForm ? '이름' : '제목'}</dt>
        <dd>
          <strong>{item.title}</strong>
        </dd>
        <dt>부서</dt>
        <dd className="co-dept" style={{ color: deptColor(item.dept, depts).strong }}>
          {item.dept}
        </dd>
        {'due' in item ? (
          <>
            <dt>대상</dt>
            <dd>{item.target}</dd>
            <dt>마감</dt>
            <dd>
              {dueDate(item.due, today)}, {dueLabel(item.due, today)}
            </dd>
          </>
        ) : (
          <>
            <dt>종류</dt>
            <dd>{item.kind}</dd>
          </>
        )}
        <dt>올린 곳</dt>
        <dd>{item.author}</dd>
      </dl>
    </Dialog>
  );
}
