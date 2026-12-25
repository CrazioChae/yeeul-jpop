// 고친 내용을 홈페이지에 반영합니다.
//   npm run sync                       GitHub에서 바뀐 내용 가져오기
//   npm run send -- "무엇을 바꿨는지"  시험한 뒤 홈페이지에 반영하기
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const BRANCH = 'main';
const REBUILT = '화면 다시 만들기';

export const run = (cmd, args, { ok = false, show = false } = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1e8, stdio: show ? 'inherit' : 'pipe' });
  if (r.error) throw Error(`${cmd}을(를) 실행하지 못했습니다: ${r.error.message}`);
  if (r.status && !ok) throw Error(`${cmd} ${args.slice(0, 3).join(' ')} 실패\n${(r.stderr || r.stdout || '').trim()}`);
  return { status: r.status, out: (r.stdout ?? '').trim() };
};

// 공개하면 안 되는 것이 섞였는지 봅니다. files: [{ path, text }]
export function leaks(files) {
  const found = [];
  // Firebase 웹 설정의 키는 브라우저에 공개되는 값입니다. channel.config.json에 적힌 그 키만 화면 파일에 있어도 됩니다.
  const web = files.find((f) => f.path === 'channel.config.json')?.text?.match(/AIza[\w-]{30,}/g) ?? [];
  for (const { path, text = '' } of files) {
    if (/^(_AGENT|전달용|\.claude|미리보기)\/|(^|\/)\.env|\.zip$|^AGENTS\.md$/.test(path)) found.push(`${path}: 공개하면 안 되는 파일`);
    if ((text.match(/AIza[\w-]{30,}/g) ?? []).some((k) => !(web.includes(k) && /^(channel\.config\.json|site\/[^/]+\.html)$/.test(path)))) found.push(`${path}: Google API 키`);
    if (/\b(gh[pousr]_\w{30,}|github_pat_\w{30,})|BEGIN [A-Z ]*PRIVATE KEY/.test(text)) found.push(`${path}: 비밀 키`);
    for (const [mail] of text.matchAll(/[\w.+-]+@(gmail|naver|daum|hanmail|kakao|outlook|hotmail|icloud)\.(com|net)\b/gi))
      if (mail.toLowerCase() !== 'jpopyeeul@gmail.com') found.push(`${path}: 개인 이메일로 보이는 주소`);
  }
  return [...new Set(found)];
}

export const slugOf = (url) => url.match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;

const tools = (sh) => {
  const git = (...a) => sh('git', ['-c', 'core.quotepath=false', ...a]).out;
  return { git, okGit: (...a) => sh('git', a, { ok: true }).status === 0, lines: (...a) => git(...a).split('\n').filter(Boolean) };
};

function ready(sh) {
  const { git, okGit } = tools(sh);
  if (!okGit('rev-parse', '--git-dir')) throw Error('이 폴더는 Git 프로젝트가 아닙니다.');
  if (!git('config', 'user.email').endsWith('@users.noreply.github.com'))
    throw Error('커밋에 개인 이메일이 남게 됩니다. git config user.email 을 GitHub noreply 주소로 바꿔 주세요.');
  if (git('branch', '--show-current') !== BRANCH) throw Error(`${BRANCH} 브랜치에서 실행해 주세요. (git switch ${BRANCH})`);
}

function commitAll(sh, title) {
  const { git, okGit, lines } = tools(sh);
  git('add', '-A');
  const bad = leaks(lines('ls-files').map((path) => ({ path, text: /\.(png|jpe?g|webp|gif|ico|woff2?)$/i.test(path) ? '' : git('show', `:${path}`) })));
  if (bad.length) throw Error(`보내지 않았습니다. 공개하면 안 되는 내용이 있습니다.\n${bad.join('\n')}`);
  if (okGit('diff', '--cached', '--quiet')) return false;
  git('commit', '-q', '-m', title);
  return true;
}

export function sync(sh = run) {
  ready(sh);
  const { git, okGit, lines } = tools(sh);
  if (git('status', '--porcelain')) throw Error('아직 저장하지 않은 수정이 있습니다. npm run send 로 보내거나 커밋한 뒤 다시 실행해 주세요.');
  git('fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  if (okGit('merge-base', '--is-ancestor', 'origin/main', 'HEAD')) return false;
  if (sh('git', ['merge', '-q', '--no-edit', 'origin/main'], { ok: true }).status) {
    const files = lines('diff', '--name-only', '--diff-filter=U');
    // 화면 파일은 문구에서 다시 만들므로 겹쳐도 괜찮습니다.
    const real = files.filter((f) => !/^site\/[^/]+\.html$/.test(f));
    if (!files.length || real.length) {
      git('merge', '--abort');
      throw Error(`GitHub에서 고친 곳과 겹칩니다. 원래대로 돌려놓았습니다. 어느 쪽을 쓸지 정해야 합니다.\n${real.join('\n')}`);
    }
    git('checkout', '--ours', '--', ...files);
    git('add', '--', ...files);
    git('commit', '-q', '--no-edit');
  }
  return true;
}

export function send(title, sh = run) {
  if (!title?.trim()) throw Error('무엇을 바꿨는지 적어 주세요. 예: npm run send -- "공연 일정 3개 추가"');
  ready(sh);
  const { git, okGit } = tools(sh);
  if (!okGit('remote', 'get-url', 'origin')) throw Error('연결된 GitHub 저장소가 없습니다.');
  const slug = slugOf(git('config', 'remote.origin.url'));
  if (!slug) throw Error('연결된 저장소 주소를 읽지 못했습니다.');

  const build = () => { sh('node', ['--test']); sh('node', ['scripts/pages.mjs']); };
  build();
  commitAll(sh, title.trim());
  if (sync(sh)) { build(); commitAll(sh, REBUILT); }
  if (okGit('diff', '--quiet', 'origin/main', 'HEAD')) return { sent: false };
  git('push', '-q', 'origin', 'HEAD:refs/heads/main');
  return { sent: true, url: `https://github.com/${slug}/actions` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'sync') console.log(sync() ? 'GitHub에서 바뀐 내용을 가져왔습니다. npm run pages 로 화면을 다시 만들어 주세요.' : '새로 바뀐 내용이 없습니다.');
    else if (cmd === 'send') {
      const r = send(rest.join(' '));
      console.log(r.sent ? `보냈습니다. 몇 분 뒤 홈페이지에 반영됩니다.\n진행 상황: ${r.url}` : '보낼 내용이 없습니다. 홈페이지와 같습니다.');
    } else throw Error('사용법: node scripts/send.mjs sync|send');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
