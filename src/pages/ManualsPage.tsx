import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { IconChevronLeft, IconPlus, IconSearch } from '../components/Icons';
import { authorLabel } from '../lib/author';
import { deptColor } from '../lib/dept';
import { excerpt, findIn, marks, type Found, type ManualPage } from '../lib/manualFind';
import { loadPages, sortManuals, useManuals, type Manual } from '../lib/manuals';
import { useSession } from '../lib/session';
import { useDeptNames } from '../lib/visitors';
import { ManualForm } from './ManualDialogs';

type Spot = { id: string; n?: number; line?: number };
const dot = (m: Manual) => {
  const d = m.updatedAt?.toDate() ?? new Date();
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
};

// 매뉴얼 메뉴. 넣기와 고치기는 대표교사와 부관리자만, 찾기와 보기는 누구나.
export function ManualsPage() {
  const { access } = useSession();
  const inSchool = access.kind === 'admin' || access.kind === 'device';
  const schoolId = inSchool ? access.schoolId : '';
  const isAdmin = access.kind === 'admin';
  const list = useManuals(schoolId);
  const depts = useDeptNames(schoolId);
  const all = useMemo(() => (Array.isArray(list) ? sortManuals(list, depts) : []), [list, depts]);
  const [words, setWords] = useState('');
  const [asked, setAsked] = useState<{ words: string } | null>(null); // 같은 말로 다시 찾아도 새로 찾는다
  const [found, setFound] = useState<Found | 'loading' | 'error' | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [picked, setPicked] = useState(false); // 휴대폰에서 찾은 내용 대신 원문을 보는 중
  const [form, setForm] = useState<'new' | Manual | null>(null);

  // 찾는 일은 이 브라우저 안에서만 한다. 찾은 말은 주소나 저장소에 남기지 않는다.
  useEffect(() => {
    if (!asked || !all.length) return setFound(null);
    let on = true;
    setFound('loading');
    Promise.all(all.map(async (m) => ({ id: m.id, title: m.title, pages: await loadPages(schoolId, m) })))
      .then((texts) => {
        if (!on) return;
        const next = findIn(texts, asked.words);
        setFound(next);
        setSpot(next.hits[0] ?? null);
        setPicked(false);
      })
      .catch(() => on && setFound('error'));
    return () => void (on = false);
  }, [asked, all, schoolId]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!words.trim()) return clear();
    setAsked({ words: words.trim() });
    (document.activeElement as HTMLElement | null)?.blur(); // 휴대폰 자판을 내린다
  }
  function clear() {
    setAsked(null);
    setSpot(null);
  }

  const result = found && typeof found === 'object' ? found : null;
  const current = spot && all.find((m) => m.id === spot.id);
  const reader = (back: string, onBack: () => void) =>
    current && (
      <Reader
        key={`${spot.id} ${spot.n} ${spot.line} ${current.updatedAt?.toMillis()}`}
        schoolId={schoolId}
        manual={current}
        color={deptColor(current.dept, depts).strong}
        spot={spot}
        words={result?.words ?? []}
        back={back}
        onBack={onBack}
        onEdit={isAdmin ? () => setForm(current) : undefined}
      />
    );

  return (
    <div className="stack mn" style={{ gap: 16 }}>
      <div className="cal-head">
        <h1 className="cal-head-title">
          <small>{Array.isArray(list) ? `${all.length}권 · ${all.reduce((sum, m) => sum + m.pages, 0)}쪽` : '\u00a0'}</small>
          <span>매뉴얼</span>
        </h1>
        {isAdmin && (
          <button className="btn btn-primary" onClick={() => setForm('new')}>
            <IconPlus size={16} /> 매뉴얼 넣기
          </button>
        )}
      </div>

      {list === 'error' && <p className="empty">매뉴얼 목록을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {Array.isArray(list) && !all.length && (
        <div className="ny-empty">
          <h2>넣은 매뉴얼 없음</h2>
        </div>
      )}
      {all.length > 0 && (
        <form className={`mn-ask${asked ? ' on' : ''}`} role="search" onSubmit={submit}>
          <IconSearch size={22} />
          <input
            type="search"
            value={words}
            maxLength={100}
            autoComplete="off"
            placeholder="낱말이나 문장으로 찾기"
            aria-label="낱말이나 문장으로 찾기"
            onChange={(e) => {
              setWords(e.target.value);
              if (!e.target.value) clear();
            }}
          />
          <button className="btn btn-primary">찾기</button>
        </form>
      )}

      {found === 'loading' && <p className="empty">찾는 중</p>}
      {found === 'error' && <p className="empty">매뉴얼 글을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 찾아 주세요.</p>}
      {result && !result.hits.length && (
        <div className="mn-none">
          <h2>찾은 내용 없음</h2>
          <p className="mn-sub">넣어 둔 매뉴얼에 없는 내용입니다. 다른 낱말로 찾거나 담당 부서에 물어보세요.</p>
        </div>
      )}
      {result && result.hits.length > 0 && (
        <div className={`mn-two${picked ? ' picked' : ''}`}>
          <div className="mn-hits">
            <p className="mn-sub" role="status">
              {result.hits.length}곳 찾음{result.also.length > 0 && ` · 함께 찾은 낱말: ${result.also.join(', ')}`}
            </p>
            {result.hits.map((h) => {
              const on = spot?.id === h.id && spot.n === h.n;
              return (
                <button
                  key={`${h.id} ${h.n}`}
                  type="button"
                  className={`mn-hit${on ? ' on' : ''}`}
                  aria-current={on || undefined}
                  onClick={() => {
                    setSpot(h);
                    setPicked(true);
                    if (window.innerWidth < 768) window.scrollTo(0, 0);
                  }}
                >
                  <b>
                    {h.title} <small>{h.n}쪽</small>
                  </b>
                  <span>
                    <Marked text={excerpt(h.text, result.words)} words={result.words} />
                  </span>
                </button>
              );
            })}
          </div>
          {reader('찾은 내용', () => setPicked(false))}
        </div>
      )}
      {!asked && current && <div className="mn-open">{reader('매뉴얼 목록', () => setSpot(null))}</div>}
      {!asked && !current && all.length > 0 && (
        <ul className="mn-list">
          {all.map((m) => (
            <li key={m.id}>
              <span className="co-dept" style={{ color: deptColor(m.dept, depts).strong }}>
                {m.dept}
              </span>
              <strong>{m.title}</strong>
              <span className="mn-sub">{m.pages}쪽</span>
              <span className="mn-sub">{dot(m)} 고침</span>
              <button className="btn btn-secondary" onClick={() => setSpot({ id: m.id })} aria-label={`${m.title} 펼치기`}>
                펼치기
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <ManualForm
          schoolId={schoolId}
          item={form === 'new' ? undefined : form}
          depts={depts}
          author={authorLabel()}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

/** 원문 한 쪽씩 보기 */
function Reader({ schoolId, manual, color, spot, words, back, onBack, onEdit }: { schoolId: string; manual: Manual; color: string; spot: Spot; words: string[]; back: string; onBack: () => void; onEdit?: () => void }) {
  const [pages, setPages] = useState<ManualPage[] | 'error' | null>(null);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    let on = true;
    loadPages(schoolId, manual).then(
      (all) => {
        if (!on) return;
        setPages(all);
        setAt(Math.max(0, all.findIndex((p) => p.n === spot.n)));
      },
      () => on && setPages('error'),
    );
    return () => void (on = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 다른 자리를 열면 새로 만든다
  const list = Array.isArray(pages) ? pages : [];
  const page = list[at];
  const turn = (n: number) => {
    setAt(n);
    const top = box.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy(0, top - 12);
  };
  return (
    <div className="mn-side">
      <button type="button" className="btn-text mn-back" onClick={onBack}>
        <IconChevronLeft size={18} /> {back}
      </button>
      <section className="mn-page" ref={box} aria-label={manual.title}>
        <header>
          <div>
            <p className="mn-sub">
              <span className="co-dept" style={{ color }}>
                {manual.dept}
              </span>
              {page && ` · ${page.n}쪽`}
            </p>
            <h2>{manual.title}</h2>
          </div>
          <div className="mn-do">
            {onEdit && (
              <button type="button" className="btn btn-secondary" onClick={onEdit}>
                고치기
              </button>
            )}
            {manual.url && (
              <a className="btn btn-secondary" href={manual.url} target="_blank" rel="noopener noreferrer">
                원본 파일
              </a>
            )}
          </div>
        </header>
        {pages === 'error' && <p className="empty">매뉴얼 글을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
        {page && (
          <>
            <div className="mn-text">
              {page.t.split('\n').map((line, i) => (
                <p key={i} className={page.n === spot.n && i === spot.line ? 'hit' : ''}>
                  <Marked text={line} words={words} />
                </p>
              ))}
            </div>
            <div className="mn-turn">
              <button type="button" className="btn btn-secondary btn-sm" disabled={!at} onClick={() => turn(at - 1)}>
                앞 쪽
              </button>
              <span>
                {page.n} / {list[list.length - 1].n}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={at === list.length - 1} onClick={() => turn(at + 1)}>
                뒤 쪽
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Marked({ text, words }: { text: string; words: string[] }) {
  let from = 0;
  const out = marks(text, words).map(([s, e]) => {
    const part = (
      <span key={s}>
        {text.slice(from, s)}
        <mark>{text.slice(s, e)}</mark>
      </span>
    );
    from = e;
    return part;
  });
  return (
    <>
      {out}
      {text.slice(from)}
    </>
  );
}
