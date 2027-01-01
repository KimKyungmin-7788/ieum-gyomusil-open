import { useState } from 'react';
import { IconCheck, IconPlus } from '../components/Icons';
import { authorLabel } from '../lib/author';
import { dueDate, dueLabel, findForms, sortForms, useCollects, useForms, useSent, type Collect, type FormFile, type LinkKind } from '../lib/collects';
import { deptColor } from '../lib/dept';
import { ymd } from '../lib/rooms';
import { useSession } from '../lib/session';
import { useDeptNames } from '../lib/visitors';
import { LinkDetail, LinkForm } from './CollectDialogs';

type Tab = 'open' | 'past' | 'forms';

// 취합·서식 메뉴
export function CollectPage() {
  const { access } = useSession();
  const inSchool = access.kind === 'admin' || access.kind === 'device';
  const schoolId = inSchool ? access.schoolId : '';
  const uid = inSchool ? access.user.uid : '';
  const isAdmin = access.kind === 'admin';
  const today = ymd(new Date());
  const [tab, setTab] = useState<Tab>('open');
  const open = useCollects(schoolId, 'open', today);
  const past = useCollects(tab === 'past' ? schoolId : '', 'past', today);
  const forms = useForms(schoolId);
  const depts = useDeptNames(schoolId);
  const { sent, toggle } = useSent(uid);
  const [words, setWords] = useState('');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState('');
  const [editing, setEditing] = useState(false);

  const kind: LinkKind = tab === 'forms' ? 'forms' : 'collects';
  const list = tab === 'open' ? open : tab === 'past' ? past : forms;
  const all: (Collect | FormFile)[] = Array.isArray(list) ? list : [];
  const rows = tab === 'forms' ? findForms(sortForms(all as FormFile[], depts), words) : (all as Collect[]);
  const current = all.find((x) => x.id === openId);
  const count = (l: typeof open | typeof forms) => (Array.isArray(l) ? ` ${l.length}` : '');
  const small = !Array.isArray(list)
    ? ''
    : tab === 'open'
      ? `낼 것 ${(list as Collect[]).filter((c) => !sent.includes(c.id)).length}건`
      : tab === 'past'
        ? `지난 취합 ${list.length}건`
        : `서식 ${list.length}개`;
  const empty = { open: '진행 중인 취합 없음', past: '지난 취합 없음', forms: words.trim() ? '찾는 서식 없음' : '올린 서식 없음' }[tab];
  const what = kind === 'forms' ? '서식' : '취합';
  const close = () => {
    setOpenId('');
    setEditing(false);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="cal-head">
        <h1 className="cal-head-title">
          <small>{small || '\u00a0'}</small>
          <span>취합·서식</span>
        </h1>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>
          <IconPlus size={16} /> {what} 올리기
        </button>
      </div>
      <div className="sc-bar ny-bar co-bar">
        <div className="seg" role="group" aria-label="보기">
          {(
            [
              ['open', `취합${count(open)}`],
              ['past', '지난 취합'],
              ['forms', `서식${count(forms)}`],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'forms' && <input className="input co-find" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="서식 이름, 부서 찾기" aria-label="서식 이름, 부서 찾기" />}
      </div>

      {list === 'error' && <p className="empty">{what} 목록을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {Array.isArray(list) && !rows.length && (
        <div className="ny-empty">
          <h2>{empty}</h2>
        </div>
      )}
      {rows.length > 0 && (
        <ul className={`co-list${tab === 'forms' ? ' forms' : ''}`}>
          {rows.map((x) => {
            const done = 'due' in x && sent.includes(x.id);
            return (
              <li key={x.id} className={done && tab === 'open' ? 'sent' : ''}>
                {'due' in x && <DueTag due={x.due} today={today} />}
                <span className="co-dept" style={{ color: deptColor(x.dept, depts).strong }}>
                  {x.dept}
                </span>
                <button
                  type="button"
                  className="co-name"
                  onClick={() => {
                    setEditing(false); // 고치던 것이 지워져 닫힌 뒤에도 내용 창부터 연다
                    setOpenId(x.id);
                  }}
                >
                  {x.title}
                </button>
                <span className="co-sub who">{'due' in x ? x.target : x.kind}</span>
                {'due' in x && (
                  <>
                    <span className="co-sub due">{dueDate(x.due, today)}</span>
                    <button type="button" className={`co-mark${done ? ' on' : ''}`} aria-pressed={done} aria-label={`${x.title} 제출함`} onClick={() => toggle(x.id)}>
                      <i>{done && <IconCheck size={14} />}</i>제출함
                    </button>
                  </>
                )}
                <a className="btn btn-secondary" href={x.url} target="_blank" rel="noopener noreferrer" aria-label={`${x.title} ${'due' in x ? '시트' : '서식'} 열기`}>
                  {'due' in x ? '시트 열기' : '서식 열기'}
                </a>
              </li>
            );
          })}
        </ul>
      )}

      {(adding || (current && editing)) && (
        <LinkForm
          schoolId={schoolId}
          kind={kind}
          item={adding ? undefined : current}
          depts={depts}
          today={today}
          author={authorLabel()}
          onClose={() => {
            setAdding(false);
            close();
          }}
        />
      )}
      {current && !editing && !adding && (
        <LinkDetail key={current.id} schoolId={schoolId} kind={kind} item={current} depts={depts} today={today} canEdit={isAdmin || current.createdBy === uid} onEdit={() => setEditing(true)} onClose={close} />
      )}
    </div>
  );
}

export function DueTag({ due, today }: { due: string; today: string }) {
  const label = dueLabel(due, today);
  return <span className={`co-day${label === '오늘' ? ' d0' : label === '내일' ? ' d1' : ''}`}>{label}</span>;
}
