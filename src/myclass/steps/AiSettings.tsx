// AI 연결 창: 오픈라우터 무료 키 받는 법과 키 넣기
import { useState } from 'react';
import { AiError, askOpenRouter, getKey, setKey } from '../ai';

const GUIDE = import.meta.glob<string>('../guide/*.png', { eager: true, query: '?url', import: 'default' });

const STEPS: { t: string; link?: [string, string]; img?: string; body: string[] }[] = [
  {
    t: '오픈라우터 사이트를 열고 가입하기', link: ['https://openrouter.ai', 'openrouter.ai 열기'], img: 'or-1-signup.png',
    body: ['오른쪽 위 보라색 <b>Sign up</b>을 누릅니다. 이미 가입했다면 그 옆 <b>Sign in</b>을 누르세요.'],
  },
  {
    t: '구글 계정으로 로그인하기', img: 'or-2-login.png',
    body: ['가운데 <b>G</b>(구글) 단추를 누르고 쓰는 구글 계정을 고르면 끝입니다.', '카드는 등록하지 않아도 됩니다. 카드를 등록하지 않으면 돈이 나갈 일이 없어요.'],
  },
  {
    t: '무료 모델 사용 켜기', link: ['https://openrouter.ai/settings/privacy', '개인정보(Privacy) 설정 열기'], img: 'or-3-privacy.png',
    body: ['조금 내려서 <b>Data Training</b> 아래 <b>Allow free endpoints that train on request data</b>의 스위치를 켭니다(보라색이 되면 켜진 것).', '무료 모델 회사는 보낸 글을 학습에 쓸 수 있어서, 이걸 켜야 무료 모델로 보내 줍니다. 이 앱이 보내는 글은 교과·단원·성취기준·차시 제목뿐이고 학생 정보는 보내지 않아요. 나머지 스위치는 꺼 둔 채로 두세요.'],
  },
  {
    t: '키 화면에서 New key 누르기', link: ['https://openrouter.ai/settings/keys', '키(Keys) 화면 열기'], img: 'or-4-create.png',
    body: ['오른쪽 위 보라색 <b>+ New key</b>를 누릅니다.'],
  },
  {
    t: '세 칸 채우고 Create 누르기', img: 'or-5-form.png',
    body: [
      '<b>Name</b>: <b>연간계획</b>처럼 알아보기 쉬운 이름',
      '<b>Expiration</b>(사용 기간): <b>1 year</b>',
      '<b>Credit limit</b>(쓸 수 있는 돈 한도): <b>$50</b>(가장 작은 값). 이 앱은 무료 모델만 쓰고, 카드를 등록하지 않았다면 실제로 돈이 나가지 않아요.',
      'Tags와 Reset limit은 그대로 두고 오른쪽 아래 <b>Create</b>를 누릅니다.',
    ],
  },
  {
    t: '키를 복사해 아래 칸에 붙여 넣기',
    body: ['<b>sk-or-v1-</b>로 시작하는 긴 글자가 나옵니다. 옆의 복사 단추를 눌러 아래 칸에 붙여 넣으세요(Ctrl+V).', '키는 <b>이때 한 번만</b> 보여요. 잃어버리면 새로 만들면 됩니다.'],
  },
];

export function AiSettings({ close }: { close: () => void }) {
  const [key, setK] = useState(getKey());
  const [state, setState] = useState<{ ok?: boolean; msg: string; busy?: boolean }>({ msg: '' });
  const save = async () => {
    const k = key.trim();
    if (!k) { setKey(''); setState({ msg: '키를 지웠어요. 이제 ‘요청 문장 복사’로만 써요.' }); return; }
    setState({ busy: true, msg: '연결을 확인하는 중…' });
    try {
      await askOpenRouter('‘연결됨’이라고만 답해 주세요.', [], k);
      setKey(k); // 연결이 확인된 키만 저장한다
      setState({ ok: true, msg: '연결됐어요. 교수 학습 내용 칸에서 ‘AI로 쓰기’를 눌러 보세요.' });
    } catch (e) {
      setState({ ok: false, msg: e instanceof AiError ? e.message : String(e) });
    }
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ai-title">
        <div className="modal-head">
          <h2 id="ai-title">AI 연결 (오픈라우터 무료)</h2>
          <button className="x" aria-label="닫기" onClick={close}>✕</button>
        </div>
        <div className="modal-body">
          <p className="note">AI 없이도 ‘요청 문장 복사’로 쓰는 AI에 붙여 넣어 쓸 수 있어요. 키를 넣으면 버튼 한 번으로 바로 다시 써 줍니다. 무료 모델은 <b>하루 50번</b>까지 쓸 수 있어요.</p>
          <ol className="guide">
            {STEPS.map((s, i) => (
              <li key={i}>
                <h3><span className="no">{i + 1}</span>{s.t}</h3>
                {s.link && <a className="mc-btn outline" href={s.link[0]} target="_blank" rel="noopener noreferrer">{s.link[1]} ↗</a>}
                {s.body.map((b, j) => <p key={j} dangerouslySetInnerHTML={{ __html: b }} />)}
                {s.img && <img src={GUIDE[`../guide/${s.img}`]} alt={`${i + 1}단계 화면`} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              </li>
            ))}
          </ol>
          <label className="label" htmlFor="ai-key">오픈라우터 키</label>
          <input id="ai-key" className="mc-input" type="password" autoComplete="off" spellCheck={false} placeholder="sk-or-v1-로 시작하는 키 붙여 넣기" value={key} onChange={(e) => setK(e.target.value)} />
          <p className="note">키는 이 컴퓨터의 브라우저에만 저장돼요. 학교 공용 컴퓨터라면 다 쓰고 <b>키 지우기</b>를 눌러 주세요.</p>
          {state.msg && <p className={`note ${state.ok === false ? 'warn' : state.ok ? 'tip' : ''}`}>{state.msg}</p>}
        </div>
        <div className="modal-foot">
          {getKey() && <button className="mc-btn ghost" onClick={() => { setK(''); setKey(''); setState({ msg: '키를 지웠어요.' }); }}>키 지우기</button>}
          <button className="mc-btn primary" disabled={state.busy} onClick={save}>저장하고 연결 확인</button>
        </div>
      </div>
    </div>
  );
}
