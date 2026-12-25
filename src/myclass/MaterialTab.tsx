// 수업 자료: 과정안, 수준별 활동지, 낱말·그림 카드, AI 요청 문장, 참고 링크. 화면에 보이는 종이가 그대로 인쇄된다.
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { findNames } from './ai';
import type { Block } from './board';
import { paperHwpx } from './hwpx';
import { hasPlan, type Around, type Lesson } from './lesson';
import { AiBox, Area, type SetLesson } from './LessonPage';
import { askPrompt, ASKS, cardFont, commas, gridOf, hasText, KIND, KINDS, parseSheet, PER, sheetPaper, sheetPrompt, type Ask, type Card, type Item } from './material';
import { paperHtml, saveFile, type Part } from './paper';
import { readFile, savePic } from './records';
import { newId } from './setup';

const TABS = [['lesson', '과정안'], ['sheet', '활동지'], ['card', '그림 카드'], ['ask', 'AI 요청'], ['link', '참고 링크']] as const;
type Tab = (typeof TABS)[number][0];
interface P { b: Block; date: string; around: Around; names: string[]; setLesson: SetLesson; parts: () => Part[] }
const hwpx = (title: string, parts: Part[], name: string) => saveFile(paperHwpx(title, parts) as Uint8Array<ArrayBuffer>, 'application/hwp+zip', `${name}.hwpx`);

export function MaterialTab(p: P) {
  const [tab, setTab] = useState<Tab>('lesson');
  const { b, date, setLesson } = p, l = b.l ?? {};
  return (
    <>
      <div className="mc-seg mt-seg" role="group" aria-label="자료 종류">{TABS.map(([id, name]) => <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}</div>
      {tab === 'lesson' && (
        <section className="mc-section">
          <div className="sec-head"><h2>수업 과정안</h2><Out hwpx={() => hwpx(`${b.s} 수업 과정안`, p.parts(), `${b.s} 과정안 ${date}`)} /></div>
          {!hasPlan(b) && <p className="mc-hint">수업 기획을 쓰면 이 표가 채워져요.</p>}
          <Paper html={paperHtml(p.parts())} />
        </section>
      )}
      {tab === 'sheet' && <Sheets {...p} l={l} />}
      {tab === 'card' && <Cards {...p} l={l} />}
      {tab === 'ask' && <Asks {...p} l={l} />}
      {tab === 'link' && (
        <section className="mc-section">
          <h2>참고 링크</h2>
          <Area label="참고 링크" value={l.links ?? ''} max={2000} placeholder="https:// 주소를 한 줄에 하나씩" onChange={(links) => setLesson((x) => ({ ...x, links }))} />
          <ul className="ls-links">{(l.links ?? '').split('\n').map((x) => x.trim()).filter((x) => /^https?:\/\//.test(x)).map((x, i) => <li key={i}><a href={x} target="_blank" rel="noreferrer noopener">{x}</a></li>)}</ul>
        </section>
      )}
    </>
  );
}
const Out = ({ hwpx: save, off }: { hwpx?: () => void; off?: boolean }) => (
  <div className="ls-btns">{save && <button className="mc-btn outline" disabled={off} onClick={save}>한글 파일</button>}<button className="mc-btn outline" disabled={off} onClick={() => window.print()}>인쇄</button></div>
);
/** 화면의 종이. 인쇄할 때는 화면 밖에 둔 같은 종이만 나온다(styles.css) */
const Sheet = ({ children }: { children: ReactNode }) => <><div className="ls-paper">{children}</div>{createPortal(<div className="print-only">{children}</div>, document.body)}</>;
const Paper = ({ html }: { html: string }) => <Sheet><div dangerouslySetInnerHTML={{ __html: html }} /></Sheet>;

function Sheets({ b, date, around, names, setLesson, l }: P & { l: Lesson }) {
  const labels = around.levels.map((d) => d.label), sheets = l.sheets ?? {};
  const [level, setLevel] = useState(() => labels.find((x) => hasText(sheets[x])) ?? labels[0]);
  const [all, setAll] = useState(false);
  const items = sheets[level] ?? [], title = b.t || `${b.s} 활동지`;
  const set = (f: (x: Item[]) => Item[]) => setLesson((x) => ({ ...x, sheets: { ...x.sheets, [level]: f(x.sheets?.[level] ?? []) } }));
  const others = labels.filter((x) => x !== level && hasText(sheets[x]));
  const shown = all ? labels.filter((x) => hasText(sheets[x])) : hasText(items) ? [level] : [];
  const parts = shown.flatMap((x, i): Part[] => [...(i ? [{ page: true } as const] : []), ...sheetPaper(title, b.s ?? '', sheets[x])]);
  return (
    <div className="ls-two mt-two">
      <div>
        <section className="mc-section">
          <div className="sec-head"><h2>문제</h2>
            <div className="mc-seg" role="group" aria-label="수준">{labels.map((x) => <button key={x} className={x === level ? 'on' : ''} aria-pressed={x === level} onClick={() => setLevel(x)}>{x}</button>)}</div></div>
          <p className="mc-hint">{level} 수준: {around.levels.find((d) => d.label === level)?.desc}</p>
          {items.map((it, i) => (
            <div key={it.id} className="mt-item">
              <div className="sec-head"><h3>{i + 1}. {KIND[it.kind].name}</h3>
                <div className="ls-btns">
                  <button className="mc-btn tiny" disabled={!i} onClick={() => set((x) => { const y = [...x]; [y[i - 1], y[i]] = [y[i], y[i - 1]]; return y; })}>위로</button>
                  <button className="mc-btn tiny danger" onClick={() => { if (!it.text.trim() || confirm('이 문제를 지울까요?')) set((x) => x.filter((y) => y.id !== it.id)); }}>지우기</button>
                </div></div>
              <p className="mc-hint">{KIND[it.kind].how}</p>
              <Area label={`${i + 1}번 ${KIND[it.kind].name}`} value={it.text} max={1000} rows={3} placeholder={KIND[it.kind].hint} onChange={(text) => set((x) => x.map((y) => (y.id === it.id ? { ...y, text } : y)))} />
            </div>
          ))}
          <div className="ls-btns mt-add"><span>더하기</span>{KINDS.map((kind) => <button key={kind} className="mc-btn tiny" disabled={items.length >= 12} onClick={() => set((x) => [...x, { id: newId(), kind, text: '' }])}>{KIND[kind].name}</button>)}</div>
          {!hasText(items) && others.length > 0 && <div className="ls-btns mt-add"><span>가져오기</span>{others.map((o) => <button key={o} className="mc-btn tiny" onClick={() => set(() => sheets[o].map((x) => ({ ...x, id: newId() })))}>{o} 수준 문제</button>)}</div>}
        </section>
        <AiBox key={level} title="AI 초안" prompt={sheetPrompt(around, level)} names={names} note={`${level} 수준 문제를 뒤에 더해요. 이미 쓴 문제는 바꾸지 않아요.`}
          take={(text) => { const got = parseSheet(text); if (!got) return '답에서 [따라 쓰기] 같은 제목을 찾지 못했어요. 답을 처음부터 끝까지 붙여 넣어 주세요.'; set((x) => [...x.filter((y) => y.text.trim()), ...got.map((y) => ({ ...y, text: y.text.slice(0, 1000), id: newId() }))].slice(0, 12)); const over = items.filter((y) => y.text.trim()).length + got.length - 12; return over > 0 ? `문제는 12개까지라 ${over}개는 넣지 못했어요.` : ''; }} />
      </div>
      <section className="mc-section">
        <div className="sec-head"><h2>활동지</h2><Out off={!parts.length} hwpx={() => hwpx(title, parts, `${b.s} 활동지 ${all ? '' : `${level} `}${date}`)} /></div>
        <label className="mt-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> 모든 수준 함께</label>
        {parts.length ? <Paper html={paperHtml(parts)} /> : <p className="mc-empty">문제를 더하면 여기에 활동지가 보여요.</p>}
      </section>
    </div>
  );
}

/** 카드 그림을 화면 주소로. 이 컴퓨터에 없는 그림은 null */
function usePics(ids: string[]) {
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const key = ids.join();
  useEffect(() => {
    let off = false;
    for (const id of ids) if (!(id in urls)) readFile(id, 'image/jpeg').then((x) => { if (!off) setUrls((u) => (u[id] ? u : { ...u, [id]: URL.createObjectURL(x) })); }, () => { if (!off) setUrls((u) => ({ ...u, [id]: null })); });
    return () => { off = true; };
  }, [key]);
  /** 없던 그림을 같은 번호로 다시 넣었을 때 새로 읽는다 */
  const again = (id: string) => readFile(id, 'image/jpeg').then((x) => setUrls((u) => ({ ...u, [id]: URL.createObjectURL(x) })), () => {});
  return [urls, again] as const;
}
const BLANK: { items: Card[]; per: number } = { items: [], per: 4 };
const MAX = 60;

function Cards({ setLesson, l }: P & { l: Lesson }) {
  const cards = l.cards ?? BLANK, [msg, setMsg] = useState(''), [more, setMore] = useState('');
  const [urls, again] = usePics(cards.items.flatMap((x) => x.pic ?? []));
  const set = (f: (x: typeof BLANK) => typeof BLANK) => setLesson((x) => ({ ...x, cards: f(x.cards ?? BLANK) }));
  const setCard = (id: string, patch: Partial<Card>) => set((x) => ({ ...x, items: x.items.map((y) => (y.id === id ? { ...y, ...patch } : y)) }));
  const add = () => { const ws = more.split('\n').flatMap(commas).map((w) => w.slice(0, 40)); if (ws.length) set((x) => ({ ...x, items: [...x.items, ...ws.map((w) => ({ id: newId(), w }))].slice(0, MAX) })); setMore(''); };
  const put = async (id: string | null, files: File[]) => {
    setMsg('');
    const bad: string[] = [], lost = cards.items.filter((x) => x.pic && urls[x.pic] === null);
    for (const f of files) {
      try {
        // 사진기나 화면 캡처가 붙인 이름은 낱말로 쓰지 않는다
        const name = f.name.normalize('NFC').replace(/\.[^.]+$/, '').trim(), w = /^(IMG|DSC|PXL|Screenshot|KakaoTalk|스크린샷|화면)[\s_-]|^[\d\s_-]{6,}$/i.test(name) ? '' : name.slice(0, 40);
        const old = lost.find((x) => (id ? x.id === id : !!w && x.w === w))?.pic, pic = await savePic(f, old);
        if (old) again(old);
        else if (id) setCard(id, { pic });
        // 여러 장을 한꺼번에 넣으면 파일 이름이 같은 낱말에 붙이고, 없으면 새 카드로 만든다
        else set((x) => { const i = x.items.findIndex((y) => y.w === w && !y.pic); return { ...x, items: i < 0 ? [...x.items, { id: newId(), w, pic }].slice(0, MAX) : x.items.map((y, n) => (n === i ? { ...y, pic } : y)) }; });
      } catch (e) { bad.push((e as Error).message); }
    }
    setMsg(bad.join('\n'));
  };
  const [cols, rows] = gridOf(cards.per), real = cards.items.filter((x) => x.w.trim() || x.pic);
  const pages = Array.from({ length: Math.ceil(real.length / cards.per) }, (_, i) => real.slice(i * cards.per, (i + 1) * cards.per));
  const away = cards.items.some((x) => x.pic && urls[x.pic] === null);
  const file = (label: string, id: string | null, name: string) => <label className="mc-btn tiny slog-file">{name}<input type="file" accept="image/*" multiple={!id} aria-label={label} onChange={(e) => { const fs = [...e.target.files!]; e.target.value = ''; put(id, fs); }} /></label>;
  return (
    <div className="ls-two mt-two">
      <section className="mc-section">
        <h2>낱말</h2>
        <div className="mt-more"><Area label="더할 낱말" value={more} max={600} placeholder="낱말을 쉼표나 줄로 나눠 적으세요" onChange={setMore} /><button className="mc-btn outline" disabled={!more.trim() || cards.items.length >= MAX} onClick={add}>더하기</button></div>
        <ul className="mt-cards">
          {cards.items.map((x) => (
            <li key={x.id}>
              <span className="mt-pic">{x.pic && urls[x.pic] && <img src={urls[x.pic]!} alt="" />}</span>
              <input className="mc-input" aria-label="낱말" value={x.w} maxLength={40} onChange={(e) => setCard(x.id, { w: e.target.value })} />
              {file(`${x.w || '카드'} 그림 넣기`, x.id, x.pic ? '그림 바꾸기' : '그림 넣기')}
              <button className="mc-btn tiny danger" aria-label={`${x.w || '카드'} 빼기`} onClick={() => { if (!x.pic || confirm('이 카드를 그림과 함께 뺄까요?')) set((c) => ({ ...c, items: c.items.filter((y) => y.id !== x.id) })); }}>빼기</button>
            </li>
          ))}
        </ul>
        <div className="ls-btns">{file('그림 여러 장 넣기', null, '그림 여러 장 넣기')}</div>
        {msg && <p className="mc-hint bad slog-msg" role="alert">{msg}</p>}
        <p className="mc-hint">낱말은 계정에, 그림은 이 컴퓨터에만 저장돼요.{away && ' 넣은 그림이 다른 컴퓨터에 있어요. 여기에서도 쓰려면 다시 넣어 주세요.'}</p>
      </section>
      <section className="mc-section">
        <div className="sec-head"><h2>카드</h2><Out off={!pages.length} /></div>
        <div className="mt-per"><span>한 장에</span><div className="mc-seg" role="group" aria-label="한 장에 넣을 카드 수">{PER.map((n) => <button key={n} className={cards.per === n ? 'on' : ''} aria-pressed={cards.per === n} disabled={!cards.items.length} onClick={() => set((x) => ({ ...x, per: n }))}>{n}개</button>)}</div></div>
        {pages.length ? (
          <Sheet>
            {pages.map((page, i) => (
              <div key={i} className="print-page mt-page" style={{ gridTemplateColumns: `repeat(${cols},1fr)`, gridTemplateRows: `repeat(${rows},1fr)` }}>
                {page.map((x) => <figure key={x.id} className={x.pic && urls[x.pic] ? '' : 'word'}>{x.pic && urls[x.pic] && <img src={urls[x.pic]!} alt="" />}{x.w && <figcaption style={{ fontSize: `${cardFont(x.w, cards.per, !!(x.pic && urls[x.pic]))}pt` }}>{x.w}</figcaption>}</figure>)}
              </div>
            ))}
          </Sheet>
        ) : <p className="mc-empty">낱말을 더하면 여기에 카드가 보여요.</p>}
      </section>
    </div>
  );
}

function Asks({ around, names, l }: P & { l: Lesson }) {
  const [kind, setKind] = useState<Ask>('ppt'), [msg, setMsg] = useState('');
  const text = askPrompt(kind, around, (l.cards?.items ?? []).map((x) => x.w.trim()).filter(Boolean)), found = findNames(text, names);
  return (
    <section className="mc-section">
      <div className="sec-head"><h2>AI 요청 문장</h2><div className="mc-seg" role="group" aria-label="만들 자료">{ASKS.map(([id, name]) => <button key={id} className={kind === id ? 'on' : ''} aria-pressed={kind === id} onClick={() => { setKind(id); setMsg(''); }}>{name}</button>)}</div></div>
      <p className="mc-hint">복사해서 쓰는 AI에 붙여 넣으세요. 학생 이름과 기록은 들어가지 않아요.</p>
      <pre className="mt-ask">{text}</pre>
      <button className="mc-btn primary" disabled={!!found.length} onClick={() => navigator.clipboard.writeText(text).then(() => setMsg('복사했어요.'), () => setMsg('복사하지 못했어요. 위 글을 직접 복사해 주세요.'))}>요청 문장 복사</button>
      {found.length > 0 && <p className="mc-hint bad" role="alert">우리반 학생 이름과 같은 말({found.join(', ')})이 있어 복사하지 않아요. 차시 내용이나 연간계획, 수준 설명, 카드에서 지워 주세요.</p>}
      {msg && <p className="mc-hint" role="status">{msg}</p>}
    </section>
  );
}
