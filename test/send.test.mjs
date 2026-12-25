import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { connect, leaks, prBody, send, slugOf, sync } from '../scripts/send.mjs';

// GitHub 대신 이 컴퓨터의 빈 저장소를 씁니다. gh 명령은 흉내만 냅니다.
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
  const make = (name, branch) => {
    const cwd = join(dir, name);
    mkdirSync(cwd);
    const git = exec(cwd);
    git('init', '-q', '-b', branch);
    git('config', 'user.name', name);
    git('config', 'user.email', `1+${name}@users.noreply.github.com`);
    const write = (f, text) => { mkdirSync(dirname(join(cwd, f)), { recursive: true }); writeFileSync(join(cwd, f), text); };
    return { cwd, git, write, read: (f) => readFileSync(join(cwd, f), 'utf8'), save: (m) => { git('add', '-A'); git('commit', '-q', '-m', m); } };
  };
  const maker = make('maker', 'update'), owner = make('owner', 'main');
  const url = 'https://github.com/owner/owner.github.io';
  maker.git('config', `url.${join(dir, 'remote.git').replaceAll('\\', '/')}.insteadOf`, url);
  const state = { prs: [], decision: 'REVIEW_REQUIRED', permission: 'WRITE', calls: [] };
  const gh = (a) => {
    state.calls.push(a.join(' '));
    const at = (flag) => a[a.indexOf(flag) + 1];
    if (a[0] === 'repo') return JSON.stringify({ viewerPermission: state.permission, url });
    if (a[0] === 'api') return 'https://owner.github.io/';
    if (a[1] === 'list') return JSON.stringify(state.prs);
    if (a[1] === 'create') { state.prs = [{ number: 7, url: `${url}/pull/7`, isCrossRepository: false }]; return ''; }
    if (a[1] === 'view') return JSON.stringify({ reviewDecision: state.decision });
    if (a[1] === 'edit' && a.includes('--body')) state.body = at('--body');
    return '';
  };
  const sh = (cmd, args, { ok } = {}) => {
    if (cmd === 'gh') return { status: 0, out: gh(args) };
    if (cmd === 'node') return { status: 0, out: '' };
    const r = spawnSync(cmd, args, { cwd: maker.cwd, env, encoding: 'utf8' });
    if (r.status && !ok) throw Error(r.stderr || r.stdout);
    return { status: r.status, out: r.stdout.trim() };
  };
  return { dir, maker, owner, sh, state, remote: exec(join(dir, 'remote.git')) };
}

const TEXT = Array.from({ length: 30 }, (_, i) => `줄 ${i + 1}`).join('\n') + '\n';
function connected(t) {
  const w = world(t);
  for (const p of [w.maker, w.owner]) { p.write('문구/1-공통.md', TEXT); p.write('site/index.html', '<body>처음</body>\n'); }
  w.maker.save('첫 판');
  // 압축파일을 받은 채널주가 답변대로 글을 고쳐 공개했고, 그 사이 제작자는 다른 줄을 고쳤습니다.
  w.owner.write('문구/1-공통.md', TEXT.replace('줄 2\n', '채널주가 고친 줄\n'));
  w.owner.save('홈페이지 공개');
  w.owner.git('push', '-q', join(w.dir, 'remote.git'), 'main');
  w.maker.write('문구/1-공통.md', TEXT.replace('줄 28\n', '제작자가 고친 줄\n'));
  w.maker.save('두 번째 판');
  connect('owner/owner.github.io', w.sh);
  return w;
}

test('연결하면 양쪽에서 고친 글이 모두 남고 제작자의 이전 기록은 올라가지 않습니다', (t) => {
  const { maker } = connected(t);
  assert.match(maker.read('문구/1-공통.md'), /채널주가 고친 줄/);
  assert.match(maker.read('문구/1-공통.md'), /제작자가 고친 줄/);
  assert.deepEqual(maker.git('log', '--format=%s').split('\n'), ['공개한 뒤 제작자가 고친 내용', '홈페이지 공개']);
  assert.equal(maker.git('log', '-1', '--format=%s', 'before-connect'), '두 번째 판');
});

test('초대를 수락하지 않았으면 연결하지 않습니다', (t) => {
  const w = world(t);
  w.maker.write('a.txt', '1');
  w.maker.save('첫 판');
  w.state.permission = 'READ';
  assert.throws(() => connect('owner/owner.github.io', w.sh), /초대 메일/);
  assert.equal(w.maker.git('remote'), '');
});

test('수정안은 main을 바꾸지 않고, 승인해 합친 뒤에도 이어서 보낼 수 있습니다', (t) => {
  const { maker, owner, sh, state, remote } = connected(t);
  const before = remote('rev-parse', 'main');
  maker.write('site/new.txt', '새 파일');
  const r = send('새 파일 추가', sh);
  assert.equal(r.preview, 'https://owner.github.io/preview/7/');
  assert.deepEqual(r.warn, []);
  assert.equal(remote('rev-parse', 'main'), before);
  assert.ok(state.calls.some((c) => c.startsWith('pr merge 7 --auto --merge')));
  assert.match(state.body, /- 새 파일 추가/);

  // 채널주가 승인해 합쳐지고, 채널주가 글도 직접 고친 상황
  const url = remote('rev-parse', '--absolute-git-dir');
  owner.git('fetch', '-q', url, 'update');
  owner.git('merge', '-q', '--no-ff', '-m', '승인', 'FETCH_HEAD');
  owner.write('문구/1-공통.md', owner.read('문구/1-공통.md').replace('줄 15\n', '나중에 고친 줄\n'));
  owner.save('글 고침');
  owner.git('push', '-q', url, 'main');
  state.prs = [];
  maker.write('site/new2.txt', '둘째');
  assert.equal(send('둘째 추가', sh).sent, true);
  assert.match(maker.read('문구/1-공통.md'), /나중에 고친 줄/);
  assert.doesNotMatch(state.body, /새 파일 추가/);
  assert.match(state.body, /- 둘째 추가/);
});

test('승인 규칙이 없으면 자동 반영을 걸지 않습니다', (t) => {
  const { maker, sh, state } = connected(t);
  state.decision = '';
  maker.write('site/new.txt', '새 파일');
  assert.match(send('추가', sh).warn.join(), /승인 규칙/);
  assert.ok(!state.calls.some((c) => c.startsWith('pr merge')));
});

test('같은 줄을 고쳤으면 멈추고 제작자의 글을 그대로 둡니다', (t) => {
  const { maker, owner, sh, remote } = connected(t);
  owner.write('문구/1-공통.md', owner.read('문구/1-공통.md').replace('줄 10\n', '채널주 것\n'));
  owner.save('고침');
  owner.git('push', '-q', remote('rev-parse', '--absolute-git-dir'), 'main');
  maker.write('문구/1-공통.md', maker.read('문구/1-공통.md').replace('줄 10\n', '제작자 것\n'));
  assert.throws(() => send('고침', sh), /같은 곳을 고쳤습니다[^]*1-공통/);
  assert.match(maker.read('문구/1-공통.md'), /제작자 것/);
  assert.equal(maker.git('status', '--porcelain'), '');
});

test('개인 이메일과 키, 전달용 문서는 보내지 않습니다', (t) => {
  const { maker, sh, state } = connected(t);
  maker.write('site/a.txt', 'someone' + '@gmail.com');
  assert.throws(() => send('추가', sh), /개인 이메일/);
  assert.ok(!state.calls.some((c) => c.startsWith('pr ')));
  maker.git('config', 'user.email', 'someone' + '@gmail.com');
  assert.throws(() => sync(sh), /noreply/);
  assert.equal(leaks([{ path: '_AGENT/README.md' }, { path: 'site/x.js', text: 'AIza' + 'x'.repeat(35) }]).length, 2);
  assert.deepEqual(leaks([{ path: 'channel.config.json', text: 'AIza' + 'x'.repeat(35) }, { path: 'README.md', text: 'jpopyeeul@gmail.com' }]), []);
});

test('법적 문구가 바뀌면 수정안에 따로 알립니다', () => {
  const base = { changes: ['x'], preview: 'p', prUrl: 'u', owner: 'o' };
  assert.match(prBody({ ...base, files: ['문구/8-개인정보.md'] }), /꼭 읽어 주세요/);
  assert.doesNotMatch(prBody({ ...base, files: ['문구/2-영상.md'] }), /꼭 읽어 주세요/);
  assert.equal(slugOf('https://github.com/a/a.github.io.git'), 'a/a.github.io');
});
