import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { leaks, send, slugOf, sync } from '../scripts/send.mjs';

// GitHub 대신 이 컴퓨터의 빈 저장소를 씁니다.
const TEXT = Array.from({ length: 30 }, (_, i) => `줄 ${i + 1}`).join('\n') + '\n';
function world(t) {
  const dir = mkdtempSync(join(tmpdir(), 'send-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'none'), GIT_CONFIG_NOSYSTEM: '1' };
  const exec = (cwd) => (...a) => {
    const r = spawnSync('git', a, { cwd, env, encoding: 'utf8' });
    if (r.status) throw Error(`git ${a.join(' ')}\n${r.stderr}`);
    return r.stdout.trim();
  };
  exec(dir)('init', '-q', '--bare', '-b', 'main', 'remote.git');
  const url = 'https://github.com/owner/home';
  const make = (name) => {
    const cwd = join(dir, name);
    mkdirSync(cwd);
    const git = exec(cwd);
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', name);
    git('config', 'user.email', `1+${name}@users.noreply.github.com`);
    git('config', `url.${join(dir, 'remote.git').replaceAll('\\', '/')}.insteadOf`, url);
    git('remote', 'add', 'origin', url);
    const write = (f, text) => { mkdirSync(dirname(join(cwd, f)), { recursive: true }); writeFileSync(join(cwd, f), text); };
    return { cwd, git, write, read: (f) => readFileSync(join(cwd, f), 'utf8'), save: (m) => { git('add', '-A'); git('commit', '-q', '-m', m); } };
  };
  const pc = make('pc'), web = make('web');
  pc.write('문구/1-공통.md', TEXT);
  pc.save('첫 판');
  pc.git('push', '-q', 'origin', 'main');
  web.git('pull', '-q', 'origin', 'main');
  let broken = false;
  const sh = (cmd, args, { ok } = {}) => {
    if (cmd === 'node') { if (broken) throw Error('시험 실패'); return { status: 0, out: '' }; }
    const r = spawnSync(cmd, args, { cwd: pc.cwd, env, encoding: 'utf8' });
    if (r.status && !ok) throw Error(r.stderr || r.stdout);
    return { status: r.status, out: r.stdout.trim() };
  };
  return { pc, web, sh, remote: exec(join(dir, 'remote.git')), breakTests: () => { broken = true; } };
}

test('보내면 main에 바로 들어가고, GitHub에서 고친 글도 남습니다', (t) => {
  const { pc, web, sh, remote } = world(t);
  web.write('문구/1-공통.md', TEXT.replace('줄 2\n', 'GitHub에서 고친 줄\n'));
  web.save('글 고침');
  web.git('push', '-q', 'origin', 'main');
  pc.write('문구/1-공통.md', TEXT.replace('줄 28\n', 'PC에서 고친 줄\n'));
  assert.deepEqual(send('글 고침', sh), { sent: true, url: 'https://github.com/owner/home/actions' });
  assert.equal(remote('rev-parse', 'main'), pc.git('rev-parse', 'HEAD'));
  assert.match(pc.read('문구/1-공통.md'), /GitHub에서 고친 줄[^]*PC에서 고친 줄/);
  assert.equal(send('다시', sh).sent, false);
});

test('같은 줄을 고쳤으면 멈추고 PC의 글을 그대로 둡니다', (t) => {
  const { pc, web, sh, remote } = world(t);
  web.write('문구/1-공통.md', TEXT.replace('줄 10\n', 'GitHub 것\n'));
  web.save('고침');
  web.git('push', '-q', 'origin', 'main');
  const before = remote('rev-parse', 'main');
  pc.write('문구/1-공통.md', TEXT.replace('줄 10\n', 'PC 것\n'));
  assert.throws(() => send('고침', sh), /겹칩니다[^]*1-공통/);
  assert.match(pc.read('문구/1-공통.md'), /PC 것/);
  assert.equal(pc.git('status', '--porcelain'), '');
  assert.equal(remote('rev-parse', 'main'), before);
});

test('시험에 실패하면 보내지 않습니다', (t) => {
  const { pc, sh, remote, breakTests } = world(t);
  const before = remote('rev-parse', 'main');
  pc.write('site/a.txt', '1');
  breakTests();
  assert.throws(() => send('추가', sh), /시험 실패/);
  assert.equal(remote('rev-parse', 'main'), before);
});

test('개인 이메일과 키, 전달용 문서는 보내지 않습니다', (t) => {
  const { pc, sh, remote } = world(t);
  const before = remote('rev-parse', 'main');
  pc.write('site/a.txt', 'someone' + '@gmail.com');
  assert.throws(() => send('추가', sh), /개인 이메일/);
  assert.equal(remote('rev-parse', 'main'), before);
  pc.git('config', 'user.email', 'someone' + '@gmail.com');
  assert.throws(() => sync(sh), /noreply/);
  assert.equal(leaks([{ path: '_AGENT/README.md' }, { path: 'site/x.js', text: 'AIza' + 'x'.repeat(35) }]).length, 2);
  assert.deepEqual(leaks([{ path: 'channel.config.json', text: 'AIza' + 'x'.repeat(35) }, { path: 'README.md', text: 'jpopyeeul@gmail.com' }]), []);
  const key = { path: 'channel.config.json', text: 'AIza' + 'x'.repeat(35) };
  assert.deepEqual(leaks([key, { path: 'site/admin.html', text: key.text }]), []);
  assert.equal(leaks([key, { path: 'site/admin.html', text: 'AIza' + 'y'.repeat(35) }, { path: 'site/x.js', text: key.text }]).length, 2);
  assert.equal(slugOf('https://github.com/a/a.github.io.git'), 'a/a.github.io');
});
