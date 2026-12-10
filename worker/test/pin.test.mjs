// 이어받기 코드 흐름 검증 (node:sqlite 로 D1 흉내)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../index.js';

function mkDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/ALTER[^;]*;/g, '').replace('nick TEXT NOT NULL UNIQUE COLLATE NOCASE,', 'nick TEXT NOT NULL UNIQUE COLLATE NOCASE, pin TEXT,'));
  return { prepare: q => { const st = sql.prepare(q); let args = [];
    const o = { bind: (...a) => { args = a; return o; }, first: async () => st.get(...args) ?? null, run: async () => st.run(...args), all: async () => ({ results: st.all(...args) }) }; return o; } };
}
const call = (env, method, path, body) => worker.fetch(new Request('https://x' + path, { method, body: body && JSON.stringify(body) }), env).then(async r => ({ s: r.status, j: await r.json() }));

test('코드로 닉네임 이어받기', async () => {
  const env = { DB: mkDb() };
  const A = 'device-aaaaaaaa', B = 'device-bbbbbbbb';
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: A, nickname: '하나', pin: '123456' })).s, 200);
  // 다른 기기, 코드 없음 → 막힘
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: B, nickname: '하나' })).s, 409);
  // 틀린 코드 → 막힘
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: B, nickname: '하나', pin: '000000' })).s, 409);
  // 맞는 코드 → 원래 기기 번호를 돌려받음
  const ok = await call(env, 'PUT', '/api/nickname', { deviceId: B, nickname: '하나', pin: '123456' });
  assert.equal(ok.s, 200); assert.equal(ok.j.device, A); assert.equal(ok.j.resumed, true);
});

test('코드 없는 기존 닉네임은 이어받기 불가, 코드 만들면 가능', async () => {
  const env = { DB: mkDb() };
  const A = 'device-aaaaaaaa', B = 'device-bbbbbbbb';
  await call(env, 'PUT', '/api/nickname', { deviceId: A, nickname: '둘리' });
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: B, nickname: '둘리', pin: '111111' })).s, 409);
  assert.equal((await call(env, 'PUT', '/api/pin', { deviceId: A, pin: '111111' })).s, 200);
  assert.equal((await call(env, 'GET', '/api/me?device=' + A)).j.hasPin, true);
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: B, nickname: '둘리', pin: '111111' })).j.device, A);
});

test('코드 5번 틀리면 잠김', async () => {
  const env = { DB: mkDb() };
  await call(env, 'PUT', '/api/nickname', { deviceId: 'device-aaaaaaaa', nickname: '셋째', pin: '123456' });
  for (let i = 0; i < 5; i++) await call(env, 'PUT', '/api/nickname', { deviceId: 'device-bbbbbbbb', nickname: '셋째', pin: '00000' + i });
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: 'device-bbbbbbbb', nickname: '셋째', pin: '123456' })).s, 429);
});

test('코드 형식 검사', async () => {
  const env = { DB: mkDb() };
  assert.equal((await call(env, 'PUT', '/api/nickname', { deviceId: 'device-aaaaaaaa', nickname: '넷째', pin: '12ab' })).s, 400);
});
