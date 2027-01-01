import { expect, it } from 'vitest';
import type { Env } from '../server/env';
import { getDoc } from '../server/firestore';
import { cleanup } from '../workers/visitor-cleanup/index';

// 매일 새벽 자동 삭제. 다른 시험과 겹치지 않게 따로 된 프로젝트를 쓴다.
const env = { FIREBASE_PROJECT_ID: 'demo-ieum-cleanup', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' } as Env;
const put = (path: string, fields: Record<string, string>) =>
  fetch(`http://127.0.0.1:8080/v1/projects/demo-ieum-cleanup/databases/(default)/documents/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { stringValue: v }])) }),
  });

it('끝난 지 1년이 지난 방문자와 완료한 지 1년이 지난 고장신고만 지운다', async () => {
  await put('schools/S', { name: '시험학교' });
  await put('schools/S/visitors/old', { to: '2025-12-23' });
  await put('schools/S/visitors/old/checkins/2025-12-23', { by: '김교사' });
  await put('schools/S/visitors/now', { to: '2025-12-24' });
  await put('schools/S/repairs/old', { status: 'done', doneOn: '2025-12-23' });
  await put('schools/S/repairs/edge', { status: 'done', doneOn: '2025-12-24' });
  await put('schools/S/repairs/open', { status: 'new' });
  expect(await cleanup(env, new Date('2026-12-24T03:00:00Z'))).toEqual({ cutoff: '2025-12-24', visitors: 1, checkins: 1, repairs: 1 });
  const left = async (p: string) => !!(await getDoc(env, `schools/S/${p}`));
  expect(await Promise.all(['visitors/old', 'visitors/old/checkins/2025-12-23', 'repairs/old'].map(left))).toEqual([false, false, false]);
  expect(await Promise.all(['visitors/now', 'repairs/edge', 'repairs/open'].map(left))).toEqual([true, true, true]);
}, 20_000);
