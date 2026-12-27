// 설치 화면의 모양과 단추. 1초마다 하던 일의 상태를 물어 바뀐 때만 다시 그린다.
const secret = location.hash.slice(1);
const main = document.getElementById('main');
const call = async (name, body = {}) => {
  const res = await fetch(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ieum': secret }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? '설치 도구가 요청을 거절했습니다. 시작 파일을 다시 열어 주세요.');
  return data;
};
/** 요소 만들기. 글은 모두 글자로만 넣는다. */
const el = (tag, props = {}, ...children) => {
  const { attrs = {}, ...rest } = props, node = Object.assign(document.createElement(tag), rest);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
};
const button = (text, onclick, kind = '') => el('button', { type: 'button', className: `btn ${kind}`, textContent: text, onclick });

const TITLE = { install: '학교 설치', status: '지금 버전', update: '업데이트', rollback: '되돌리기', repair: '다시 올리기', neis: '나이스 인증키', admin: '관리자 바꾸기', account: '계정 바꾸기' };
const PHASES = ['계정 연결', '학교 정보', '확인', '설치 진행', '완료'];
const MANAGE = [
  ['rollback', '되돌리기', '바로 앞 버전으로 바꿉니다. 자료는 그대로 둡니다.', '되돌리기'],
  ['repair', '다시 올리기', '올리다 멈췄을 때 지금 버전을 다시 올립니다.', '올리기'],
  ['neis', '나이스 인증키', '급식과 학사일정에 쓰는 키를 넣거나 바꿉니다.', '키 넣기'],
  ['admin', '관리자 바꾸기', '처리방침에 나오는 이름과 개설 계정을 바꿉니다.', '바꾸기'],
];

let state = null, shown = '', opened = '', looks = {};
const go = async (name, address) => { await call('start', { name, address }); await refresh(); };
/** 단추를 눌렀을 때 생긴 오류를 그 자리 아래에 보여 준다. */
const guard = (work) => async (event) => {
  event.preventDefault?.();
  const at = event.currentTarget, place = at.closest('form, li, .card, header');
  place.querySelector('.now-error')?.remove();
  try { await work(event); } catch (e) { place.append(el('p', { className: 'error now-error', textContent: e.message, attrs: { role: 'alert' } })); }
};

function schoolRow({ id, done, siteUrl }) {
  if (!done) return el('li', { className: 'school' }, el('div', { className: 'row between' },
    el('div', {}, el('p', { className: 'name', textContent: id }), el('p', { className: 'sub', textContent: '설치를 마치지 않았습니다.' })),
    button('이어서 설치', guard(() => go('install', id)), 'main')));
  const look = looks[siteUrl];
  if (!look) {
    looks[siteUrl] = { text: '버전을 확인하는 중입니다.' };
    call('look', { siteUrl }).then((v) => { looks[siteUrl] = { ...v, text: `지금 버전 ${v.version}` }; }, (e) => { looks[siteUrl] = { text: e.message }; }).then(() => { if (!state.job) draw(); });
  }
  const open = opened === siteUrl;
  return el('li', { className: 'school' },
    el('div', { className: 'row between' },
      el('div', {},
        el('a', { className: 'name', href: siteUrl, target: '_blank', rel: 'noopener noreferrer', textContent: new URL(siteUrl).host }),
        el('p', { className: 'sub' }, looks[siteUrl].text, looks[siteUrl].next ? el('span', { className: 'new', textContent: ` 새 버전 ${looks[siteUrl].next}` }) : null)),
      el('div', { className: 'row' },
        looks[siteUrl].next ? button('업데이트', guard(() => go('update', siteUrl)), 'main') : null,
        el('button', { type: 'button', className: 'btn', textContent: '관리', attrs: { 'aria-expanded': String(open), 'aria-label': `${id} 관리` }, onclick: () => { opened = open ? '' : siteUrl; draw(); } }))),
    open && el('ul', { className: 'manage' }, ...MANAGE.map(([name, label, about, short]) => {
      const none = name === 'rollback' && looks[siteUrl].previous === null, b = button(short, guard(() => go(name, siteUrl)));
      b.setAttribute('aria-label', label);
      b.disabled = none;
      return el('li', {}, el('div', {}, el('strong', { textContent: label }), el('span', { className: 'sub', textContent: none ? '되돌릴 앞 버전이 없습니다.' : about })), b);
    })));
}

function homeView() {
  const list = state.schools;
  const input = el('input', { id: 'address', placeholder: 'haneul-school.pages.dev', attrs: { autocomplete: 'off' } });
  return [
    list.length ? el('section', { className: 'card' }, el('h2', { textContent: '설치한 학교' }), el('ul', {}, ...list.map(schoolRow))) : null,
    el('section', { className: 'card' },
      el('h2', { textContent: '새 학교 설치' }),
      el('p', { className: 'sub', textContent: '학교에서 함께 쓸 구글 계정과 Cloudflare 계정이 필요합니다. 로그인하고 학교 정보를 적으면 나머지는 도구가 합니다.' }),
      el('div', { className: 'row gap' }, button('학교 설치', guard(() => go('install')), list.length ? '' : 'main'))),
    el('form', { className: 'card', onsubmit: guard(async () => { await call('add', { address: input.value.trim() }); await refresh(true); }) },
      el('h2', { textContent: '학교 불러오기' }),
      el('label', { htmlFor: 'address', textContent: '학교 주소' }),
      el('p', { className: 'sub', textContent: '다른 PC에서 설치한 학교를 이 PC에서 업데이트할 때 씁니다.' }),
      el('div', { className: 'inline' }, input, el('button', { className: 'btn', textContent: '불러오기' }))),
  ];
}

function question(q) {
  const answer = (value) => call('answer', { id: q.id, value }).then(() => refresh());
  const stop = button('그만두기', guard(() => call('stop').then(() => refresh())));
  if (q.kind === 'confirm') return el('div', { className: 'ask' }, el('p', { className: 'text', textContent: q.text.trim() }), el('div', { className: 'row' }, button(q.button, guard(() => answer(true)), 'main'), button('그만두기', guard(() => answer(false)))));
  const inputs = q.fields.map((f) => {
    const attrs = { 'aria-describedby': `${f.key}-hint` };
    return f.options
      ? el('select', { id: f.key, attrs }, el('option', { value: '', textContent: '고르기' }), ...f.options.map((o) => el('option', { value: o.value, textContent: o.label })))
      : el('input', { id: f.key, value: f.value ?? '', type: f.secret ? 'password' : 'text', attrs: { ...attrs, autocomplete: 'off', spellcheck: 'false' } });
  });
  const submit = guard(async () => {
    let first = null;
    q.fields.forEach((f, i) => {
      const input = inputs[i], good = input.value.trim() && (!f.pattern || new RegExp(`^(?:${f.pattern})$`).test(input.value));
      input.setAttribute('aria-invalid', String(!good));
      input.parentElement.querySelector('.error')?.remove();
      if (!good) { input.parentElement.append(el('p', { className: 'error', textContent: f.error ?? '하나를 골라 주세요.' })); first ??= input; }
    });
    if (first) return first.focus();
    await answer(Object.fromEntries(q.fields.map((f, i) => [f.key, inputs[i].value])));
  });
  return el('form', { className: 'ask', noValidate: true, onsubmit: submit },
    el('h3', { textContent: q.title }), q.text ? el('p', { className: 'text sub', textContent: q.text }) : null,
    ...q.fields.map((f, i) => el('div', { className: 'field' }, el('label', { htmlFor: f.key, textContent: f.label }), el('p', { className: 'sub', id: `${f.key}-hint`, textContent: f.hint ?? '' }), inputs[i], f.problem ? el('p', { className: 'error', textContent: f.problem }) : null)),
    el('div', { className: 'row' }, el('button', { className: 'btn main', textContent: '다음' }), q.optional ? button('나중에 넣기', guard(() => answer({}))) : null, stop));
}

function jobView(job) {
  const lastStep = job.lines.findLastIndex((l) => l.type === 'step');
  const lines = job.lines.map((l, i) => {
    const text = l.text.trim();
    const mark = l.type !== 'step' ? '' : i !== lastStep || job.end === 'done' || job.question ? 'past' : job.end ? 'halt' : 'now';
    return el('li', { className: `${l.type} ${mark} ${/^\[\d/.test(text) ? 'version' : ''}`, textContent: text.replace(/^\[(\d[\d.]*)\]$/, '$1에서 바뀐 것') });
  });
  const phase = job.end === 'done' ? '완료' : job.phase || PHASES[0], at = PHASES.indexOf(phase);
  const waiting = !job.end && !job.question && /로그인 창/.test(job.lines.at(-1)?.text ?? '');
  const copy = async (event) => {
    const text = [TITLE[job.name], ...job.lines.map((l) => l.text.trim())].join('\n').replace(/[\w.%+-]+@[\w.-]+/g, '(이메일)');
    const b = event.currentTarget;
    await navigator.clipboard.writeText(text);
    b.textContent = '복사했습니다';
  };
  const site = job.result?.siteUrl;
  return [el('section', { className: 'card' },
    el('h2', { textContent: TITLE[job.name] }),
    job.name === 'install' ? el('ol', { className: 'phases' }, ...PHASES.map((p, i) => el('li', { textContent: p, className: i < at ? 'past' : i === at ? 'now' : '', attrs: i === at ? { 'aria-current': 'step' } : {} }))) : null,
    lines.length ? el('ul', { className: 'lines' }, ...lines) : null,
    job.question ? question(job.question) : null,
    waiting ? el('div', { className: 'row' }, button('그만두기', guard(() => call('stop').then(() => refresh())))) : null,
    job.end === 'stopped' && !job.stopped ? el('p', { className: 'sub', textContent: '그만두었습니다.' }) : null,
    job.end ? el('div', { className: 'row' },
      job.end === 'done' && site ? el('a', { className: 'btn main', href: job.name === 'install' ? `${site}/admin` : site, target: '_blank', rel: 'noopener noreferrer', textContent: job.name === 'install' ? '학교 개설' : '학교 열기' }) : null,
      job.end === 'failed' ? button('다시 시도', guard(() => go(job.name, job.address)), 'main') : null,
      job.end === 'failed' ? button('내용 복사', guard(copy)) : null,
      button('처음으로', guard(async () => { await call('clear'); await refresh(); }))) : null)];
}

function draw() {
  document.getElementById('guide').href = state.home;
  for (const id of ['account', 'quit']) document.getElementById(id).hidden = Boolean(state.job);
  main.replaceChildren(...(state.job ? jobView(state.job) : homeView()).filter(Boolean));
  if (state.job?.question) main.querySelector('.ask input, .ask select, .ask .btn')?.focus();
}
async function refresh(force) {
  state = await call('state');
  if (state.job) looks = {};
  const now = JSON.stringify([state.job, state.schools]);
  if (force || now !== shown) { shown = now; draw(); }
}
document.getElementById('account').onclick = guard(() => go('account'));
const bye = (text) => { clearInterval(timer); main.replaceChildren(el('section', { className: 'card' }, el('h2', { textContent: '설치 도구 꺼짐' }), el('p', { className: 'sub', textContent: text }))); };
document.getElementById('quit').onclick = guard(async () => { await call('quit'); bye('이 창을 닫아도 됩니다. 다시 쓰려면 시작 파일을 열어 주세요.'); });
const timer = setInterval(() => refresh().catch(() => bye('설치 도구와 연결이 끊겼습니다. 시작 파일을 다시 열어 주세요. 설치하던 학교는 이어서 할 수 있습니다.')), 1000);
refresh().catch(() => bye('주소가 맞지 않습니다. 시작 파일을 다시 열어 주세요.'));
