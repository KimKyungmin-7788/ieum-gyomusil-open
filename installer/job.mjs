// 설치 화면이 시킨 일 하나를 돌린다. 도구를 부르는 동안 화면이 멈추지 않도록 screen.mjs가 따로 띄운다.
import { run, ui } from './ieum.mjs';

const send = (m) => process.send(m);
let answered;
process.on('message', (value) => answered?.(value));
const ask = (question) => new Promise((done) => { answered = done; send({ type: 'ask', question }); });

Object.assign(ui, {
  say: (text) => send({ type: 'say', text }),
  step: (text) => send({ type: 'step', text }),
  fail: (text) => send({ type: 'fail', text }),
  phase: (name) => send({ type: 'phase', name }),
  finish: (result) => send({ type: 'finish', result }),
  confirm: (text, button = '계속하기') => ask({ kind: 'confirm', text, button }),
  form: (title, fields) => ask({ kind: 'form', title, fields }),
  key: async (optional, problem) => (await ask({
    kind: 'form', title: '나이스 인증키', optional,
    text: '급식과 학사일정에 씁니다. 이 PC에 저장하지 않고 학교 Cloudflare에 바로 넣습니다.',
    fields: [{ key: 'key', label: '인증키', secret: true, problem, error: '인증키를 붙여넣어 주세요.' }],
  })).key?.trim() ?? '',
});

process.on('disconnect', () => process.exit(1));
const ok = await run(...process.argv.slice(2));
process.send({ type: 'end', ok }, () => process.exit(0));
