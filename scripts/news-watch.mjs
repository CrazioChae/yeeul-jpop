// 이 PC에서 계속 켜져 있으면서 소식 초안 요청을 기다립니다. npm run news:on이 작업 스케줄러에 등록합니다.
// 관리자 페이지에서 요청하면 1분 안에 만들기 시작하고, 매일 정한 시각에도 한 번 만듭니다.
// PC에서 "소식-요청-켜고끄기.cmd"로 끄면 아무것도 만들지 않고, 만들던 것도 멈춥니다. 관리자 페이지에는 요청할 수 없다고 나옵니다.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { firestore } from '../site/assets/design.js';
import { LOCK, env, pcLogin, pushKey, root, running } from './news.mjs';
import { publicOf } from './push.mjs';
import { open } from './text.mjs';

const at = (name) => fileURLToPath(new URL(name, root));
export const OFF = at('.news-off'); // 이 파일이 있으면 쉽니다.
const SAVED = at('.news-work/watch.json');
const LATE = 15 * 6e4; // 이보다 오래된 요청은 만들지 않습니다. PC를 켜자마자 갑자기 돌지 않게 합니다.
const MORNING = 90 * 6e4; // 정한 시각부터 이만큼 안에만 그날의 초안을 만듭니다.

// 서명은 firestore.rules의 newsState와 같아야 합니다.
export const signState = (key, x) => createHash('sha256').update(`${key}|state|${x.state}|${x.n}|${x.t}|${x.ask}|${x.doneAt}|${x.pub}`).digest('hex');

// 지금 무엇을 할지 정합니다. ask는 요청한 시각, saved는 마지막으로 한 일입니다.
export function plan({ now, off, busy, ask, saved, time }) {
  const [h, m] = time.split(':').map(Number), kst = now + 324e5, day = Math.floor(kst / 864e5), since = kst - day * 864e5 - (h * 60 + m) * 6e4;
  const morning = saved.day !== day && since >= 0, asked = ask > saved.ask;
  if (busy) return {};
  if (off) return { ...(asked && { ask }), ...(morning && { day }) }; // 쉬는 동안의 일은 건너뜁니다.
  const run = (asked && now - ask < LATE) || (morning && since < MORNING);
  return { ...(asked && { ask }), ...(morning && { day }), ...(run && { run: true }) };
}

export async function sendState(config, key, x, login) {
  const base = firestore(config), time = (ms) => ({ timestampValue: new Date(ms).toISOString() });
  const body = { ...x, t: Date.now() };
  const res = await fetch(`${base}:commit?key=${config.apiKey}`, { method: 'POST', signal: AbortSignal.timeout(20000), headers: await login(), body: JSON.stringify({ writes: [{
    update: { name: `${base.slice(base.indexOf('projects/'))}/settings/newsState`, fields: { state: { stringValue: body.state }, pub: { stringValue: body.pub }, n: { integerValue: String(body.n) }, t: { integerValue: String(body.t) }, ask: time(body.ask), doneAt: time(body.doneAt), sig: { stringValue: signState(key, body) } } },
    updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
  }] }) });
  if (!res.ok) throw new Error(`상태를 보내지 못했습니다(${res.status}).${res.status === 403 ? ' 열쇠가 맞는지, 소식 PC 계정이 있는지(npm run news:pc) 확인해 주세요.' : ''}`);
}
export async function readAsk(config, login) {
  const res = await fetch(`${firestore(config)}/settings/newsAsk?key=${config.apiKey}`, { signal: AbortSignal.timeout(20000), cache: 'no-store', headers: await login() });
  if (res.status === 404) return 0;
  if (!res.ok) throw new Error(`요청을 읽지 못했습니다(${res.status}).`);
  return Date.parse((await res.json()).fields.at.timestampValue);
}

async function main() {
  const key = env();
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('열쇠가 없습니다. npm run news:on 을 실행해 주세요.');
  await mkdir(at('.news-work'), { recursive: true });
  // 하나만 켭니다. 번호는 news-on.ps1이 끌 때도 씁니다.
  const mine = at('.news-work/watch.pid');
  try { const pid = Number(readFileSync(mine, 'utf8')); if (pid !== process.pid && process.kill(pid, 0)) return console.log('이미 켜져 있습니다.'); } catch { /* 처음 */ }
  writeFileSync(mine, String(process.pid));
  const { firebase } = JSON.parse(await readFile(at('channel.config.json'), 'utf8')), pub = publicOf(await pushKey()), login = pcLogin(firebase);
  let saved = { ask: 0, day: 0, n: 0, doneAt: 0 };
  try { saved = { ...saved, ...JSON.parse(readFileSync(SAVED, 'utf8')) }; } catch { /* 처음 */ }
  const save = (x) => { saved = { ...saved, ...x }; writeFileSync(SAVED, JSON.stringify(saved)); };
  let child = null, ask = 0, last = '', sentAt = 0, readAt = 0, said = '';
  const log = (text) => { if (text !== said) console.log(`${new Date().toLocaleString('ko-KR')} ${text}`); said = text; };

  function make(done) {
    log('초안을 만듭니다.');
    const out = createWriteStream(at('news.log'));
    child = spawn(process.execPath, [at('scripts/news.mjs')], { cwd: at('.'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on('error', (e) => log(e.message));
    child.on('close', (code) => {
      out.end();
      let n = -1;
      if (code === 0) try { n = JSON.parse(readFileSync(at('.news-work/result.json'), 'utf8')).n; } catch { /* 결과 없음 */ }
      save({ ...done, n, doneAt: Date.now() });
      rmSync(LOCK, { force: true }); // 중간에 멈추면 표시가 남습니다.
      child = null;
      log(n < 0 ? '끝까지 만들지 못했습니다. news.log를 확인해 주세요.' : `초안 ${n}개를 만들었습니다.`);
    });
  }

  async function tick() {
    const off = existsSync(OFF);
    // 쉬기로 바꾸면 만들던 것도 바로 멈춥니다. 여기서 시작한 프로그램만 멈춥니다.
    if (off && child) { log('쉬기로 바꿔 만들던 것을 멈춥니다.'); execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); }
    const now = Date.now(), busy = !!child || !!running();
    if (now - readAt >= 6e4) { readAt = now; ask = await readAsk(firebase, login); }
    const { run, ...done } = plan({ now, off, busy, ask, saved, time: open('아티스트소식').text('초안/매일 만들 시각') });
    if (run) make(done); else if (Object.keys(done).length) save(done);
    const x = { state: off ? 'off' : child || running() ? 'busy' : 'ready', ask: saved.ask, n: saved.n, doneAt: saved.doneAt, pub }, text = JSON.stringify(x);
    if (text !== last || now - sentAt >= 5 * 6e4) { await sendState(firebase, key, x, login); last = text; sentAt = now; log(`상태: ${x.state}`); }
  }
  for (;;) {
    let wait = 5000;
    try { await tick(); } catch (e) { log(e.message); wait = 6e4; }
    await new Promise((r) => setTimeout(r, wait));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
