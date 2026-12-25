import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Google Apps Script에 있는 기능을 흉내 내어 auto/auto.gs를 그대로 실행합니다.
function load({ code = 204, token = 'T' } = {}) {
  const calls = [], props = new Map(token ? [['GITHUB_TOKEN', token]] : []), state = { code, now: 1e12, triggers: [] };
  const ctx = vm.createContext({
    console: { log() {} },
    Date: { now: () => state.now },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    UrlFetchApp: { fetch: (url, o) => { calls.push({ file: url.match(/workflows\/(.+)\/dispatches$/)[1], auth: o.headers.Authorization, ...JSON.parse(o.payload) }); return { getResponseCode: () => state.code }; } },
    ScriptApp: {
      getProjectTriggers: () => [...state.triggers],
      deleteTrigger: (x) => { state.triggers = state.triggers.filter((y) => y !== x); },
      newTrigger: (name) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => state.triggers.push({ n, getHandlerFunction: () => name }) }) }) }),
    },
  });
  vm.runInContext(readFileSync(new URL('../auto/auto.gs', import.meta.url), 'utf8'), ctx);
  return { ctx, calls, state, files: () => calls.splice(0).map((x) => x.file) };
}

test('라이브는 5분마다, 새 영상은 30분마다 확인한다', () => {
  const { ctx, state, files } = load();
  const seen = [];
  for (let i = 0; i < 13; i++) { ctx.tick(); seen.push(files().join('+')); state.now += 5 * 60000 + (i % 2 ? 9000 : -9000); }
  assert.equal(seen.filter((x) => x.startsWith('live.yml')).length, 13);
  assert.deepEqual(seen.flatMap((x, i) => (x.includes('site.yml') ? [i] : [])), [0, 6, 12]);
});

test('자동 실행이라는 표시와 토큰을 함께 보낸다', () => {
  const { ctx, calls } = load();
  ctx.tick();
  assert.deepEqual({ ...calls[1] }, { file: 'site.yml', auth: 'Bearer T', ref: 'main', inputs: { auto: 'true' } });
  for (const f of ['live', 'site']) assert.match(readFileSync(new URL(`../.github/workflows/${f}.yml`, import.meta.url), 'utf8'), /workflow_dispatch:/);
  assert.match(readFileSync(new URL('../.github/workflows/site.yml', import.meta.url), 'utf8'), /\n {6}auto:\n/);
});

test('두 번 켜도 하나만 돌고, 끌 수 있다', () => {
  const { ctx, state } = load();
  ctx.start(); ctx.start();
  assert.deepEqual(state.triggers.map((x) => x.n), [5]);
  ctx.stop();
  assert.equal(state.triggers.length, 0);
});

test('토큰이 없거나 틀리면 켜지 않고 이유를 알린다', () => {
  assert.throws(() => load({ token: '' }).ctx.start(), /GITHUB_TOKEN/);
  const x = load({ code: 401 });
  assert.throws(() => x.ctx.start(), /기간이 끝났습니다/);
  assert.equal(x.state.triggers.length, 0);
  assert.throws(() => load({ code: 404 }).ctx.start(), /권한이 없습니다/);
});

test('새 영상 확인이 실패하면 다음에 다시 한다', () => {
  const { ctx, state, files } = load({ code: 500 });
  assert.throws(() => ctx.tick());
  files(); state.code = 204; state.now += 5 * 60000;
  ctx.tick();
  assert.deepEqual(files(), ['live.yml', 'site.yml']);
});
