import { useMemo, useRef, useState, type FormEvent } from 'react';
import { isGoogleUrl } from '../lib/collects';
import type { ReadFile } from '../lib/manualFile';
import { deleteManual, findPrivate, MAX_BYTES, saveManual, sizeOf, type Manual } from '../lib/manuals';
import { PrivacyError } from '../components/PrivacyError';
import { privateIn } from '../lib/privacy';
import { useSave } from './RepairDialogs';
import { Dialog } from './TimetableDialogs';

const DEPT_KEY = 'ieum.lastDept'; // 월중행사 입력 창과 함께 쓴다
const some = (ns: number[]) => (ns.length > 6 ? `${ns.slice(0, 6).join(', ')}쪽과 ${ns.length - 6}개 쪽` : `${ns.join(', ')}쪽`);

/** 매뉴얼 넣기와 고치기. 파일은 이 창 안에서만 읽고 글만 저장한다. */
export function ManualForm({ schoolId, item, depts, author, onClose }: { schoolId: string; item?: Manual; depts: string[]; author: string; onClose: () => void }) {
  const { busy, save } = useSave();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ReadFile | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [cut, setCut] = useState<number[]>([]);
  const [title, setTitle] = useState(item?.title ?? '');
  const [dept, setDept] = useState(item?.dept ?? localStorage.getItem(DEPT_KEY) ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [asking, setAsking] = useState(false);
  const pages = useMemo(() => file?.pages.filter((p) => !cut.includes(p.n)), [file, cut]);
  const risky = useMemo(() => (pages ? findPrivate(pages) : []), [pages]);
  const tooBig = !!pages && sizeOf(pages) > MAX_BYTES;
  // 고치는 동안 부서 이름이 목록에서 없어졌어도 적힌 부서는 남긴다
  const options = item && depts.length && !depts.includes(item.dept) ? [...depts, item.dept] : depts;
  const picked = options.length && !options.includes(dept) ? '' : dept.trim();
  const link = url.trim();
  const goodUrl = !link || isGoogleUrl(link);
  const ready = !!title.trim() && !!picked && goodUrl && !reading && !risky.length && !tooBig && (pages ? pages.length > 0 : !!item) && !privateIn(title, picked);

  async function pick(f?: File) {
    if (picker.current) picker.current.value = '';
    if (!f) return;
    setReading(true);
    setError('');
    setFile(null);
    setCut([]);
    try {
      const { readManualFile } = await import('../lib/manualFile');
      setFile(await readManualFile(f));
      if (!title.trim()) setTitle(f.name.normalize('NFC').replace(/\.[^.]+$/, '').slice(0, 60));
    } catch (e) {
      setError(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '파일을 읽지 못했습니다. 다른 이름으로 다시 저장한 뒤 넣어 주세요.');
    }
    setReading(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    localStorage.setItem(DEPT_KEY, picked);
    save(() => saveManual(schoolId, { title: title.trim(), dept: picked, url: link }, pages, item, author), item ? '매뉴얼을 고쳤습니다.' : '매뉴얼을 넣었습니다.', onClose);
  }

  const kinds = [...new Set(risky.flatMap((r) => r.kinds))].join(', ');
  const state = reading
    ? '글자를 읽는 중'
    : file && pages
      ? [`${pages.length}쪽`, cut.length ? `${some(cut)} 뺌` : '', file.blank.length ? `${some(file.blank)}은 글자가 없어 뺌` : cut.length ? '' : '글자를 모두 읽음'].filter(Boolean).join(' · ')
      : item
        ? `지금 ${item.pages}쪽`
        : 'PDF 또는 hwpx';

  return (
    <Dialog
      title={item ? '매뉴얼 고치기' : '매뉴얼 넣기'}
      className="rp-dialog mn-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        asking && item ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)} disabled={busy}>
              그만두기
            </button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => save(() => deleteManual(schoolId, item), '매뉴얼을 지웠습니다.', onClose)}>
              이 매뉴얼 지우기
            </button>
          </>
        ) : (
          <>
            {item && !risky.length && (
              <button type="button" className="btn btn-secondary left" onClick={() => setAsking(true)} disabled={busy}>
                지우기
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              그만두기
            </button>
            {risky.length > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => setCut([...cut, ...risky.map((r) => r.n)].sort((a, b) => a - b))}>
                {risky.length === 1 ? `${risky[0].n}쪽 빼기` : `${risky.length}개 쪽 빼기`}
              </button>
            )}
            <button type="submit" form="mn-form" className="btn btn-primary" disabled={!ready || busy}>
              {item ? '저장하기' : '넣기'}
            </button>
          </>
        )
      }
    >
      <form id="mn-form" className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <div className="field">
          <div className="mn-file">
            <div aria-live="polite">
              <strong>{file?.name ?? (item ? item.title : '매뉴얼 파일')}</strong>
              <p className="mn-sub">{state}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => picker.current?.click()} disabled={reading || busy}>
              {file || item ? '바꾸기' : '파일 고르기'}
            </button>
            <input ref={picker} type="file" accept=".pdf,.hwpx,.hwp" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          {(error || tooBig || (pages && !pages.length)) && (
            <span className="error" role="alert">
              {error || (tooBig ? '글이 너무 많습니다. 파일을 나누어 넣어 주세요.' : '남은 쪽이 없습니다. 다른 파일을 골라 주세요.')}
            </span>
          )}
          <span className="hint">
            {file?.kind === 'hwpx' ? '한글 파일은 쪽 번호가 원본과 조금 다를 수 있습니다.' : '글만 저장하고 표와 그림은 원본 링크로 봅니다.'} 비공개 문서와 업무 포털에서 받은 공문은 넣지 않습니다. 학생 이름처럼 사람을 알아볼 수 있는 글이 없는지 먼저 확인해 주세요. 이름은 자동으로 찾지 못합니다.
          </span>
        </div>
        <div className="co-two">
          <div className="field">
            <label htmlFor="mn-dept">부서</label>
            {options.length ? (
              <select id="mn-dept" className="select" value={picked} onChange={(e) => setDept(e.target.value)}>
                <option value="" disabled>
                  고르기
                </option>
                {options.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            ) : (
              <input id="mn-dept" className="input" value={dept} maxLength={30} onChange={(e) => setDept(e.target.value)} />
            )}
          </div>
          <div className="field">
            <label htmlFor="mn-title">이름</label>
            <input id="mn-title" className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
            <PrivacyError text={title} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="mn-url">원본 링크</label>
          <input id="mn-url" className="input" type="url" value={url} maxLength={500} placeholder="구글 드라이브 주소 (없어도 됨)" onChange={(e) => setUrl(e.target.value)} aria-invalid={!goodUrl} />
          {!goodUrl && (
            <span className="error" role="alert">
              docs.google.com이나 drive.google.com으로 시작하는 주소를 넣어 주세요.
            </span>
          )}
        </div>
        {risky.length > 0 && (
          <div className="mn-warn" role="alert">
            <strong>개인정보 확인</strong>
            <p>
              {some(risky.map((r) => r.n))}에 {kinds}로 보이는 글이 있습니다. 파일에서 지우고 다시 넣거나 그 쪽을 빼 주세요.
            </p>
          </div>
        )}
      </form>
    </Dialog>
  );
}
