// 제작자가 고친 내용을 채널주에게 보냅니다. 채널주가 승인하면 홈페이지에 반영됩니다.
//   npm run connect -- 채널주아이디/저장소   처음 한 번, 채널주의 저장소와 연결
//   npm run sync                             채널주 쪽에서 바뀐 내용 가져오기
//   npm run send -- "무엇을 바꿨는지"        수정안 보내기
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const BRANCH = 'update';
const REBUILT = '화면 다시 만들기';
const LEGAL = /^문구\/(6-저작권|7-법적고지|8-개인정보|10-게시판|12-협업문의|13-관리자)\.md$/;

export const run = (cmd, args, { ok = false, show = false } = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1e8, stdio: show ? 'inherit' : 'pipe' });
  if (r.error) throw Error(`${cmd}을(를) 실행하지 못했습니다: ${r.error.message}`);
  if (r.status && !ok) throw Error(`${cmd} ${args.slice(0, 3).join(' ')} 실패\n${(r.stderr || r.stdout || '').trim()}`);
  return { status: r.status, out: (r.stdout ?? '').trim() };
};

// 공개하면 안 되는 것이 섞였는지 봅니다. files: [{ path, text }]
export function leaks(files) {
  const found = [];
  for (const { path, text = '' } of files) {
    if (/^(_AGENT|전달용|\.claude|미리보기)\/|(^|\/)\.env|\.zip$|^AGENTS\.md$/.test(path)) found.push(`${path}: 공개하면 안 되는 파일`);
    if (/AIza[\w-]{30,}/.test(text) && path !== 'channel.config.json') found.push(`${path}: Google API 키`);
    if (/\b(gh[pousr]_\w{30,}|github_pat_\w{30,})|BEGIN [A-Z ]*PRIVATE KEY/.test(text)) found.push(`${path}: 비밀 키`);
    for (const [mail] of text.matchAll(/[\w.+-]+@(gmail|naver|daum|hanmail|kakao|outlook|hotmail|icloud)\.(com|net)\b/gi))
      if (mail.toLowerCase() !== 'jpopyeeul@gmail.com') found.push(`${path}: 개인 이메일로 보이는 주소`);
  }
  return [...new Set(found)];
}

export const slugOf = (url) => url.match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;

export function prBody({ changes, files, preview, prUrl, owner }) {
  const legal = files.filter((f) => LEGAL.test(f));
  return [
    `@${owner} 홈페이지 수정안입니다. 승인하기 전에는 홈페이지에 반영되지 않습니다.`,
    `## 바뀐 점\n${changes.map((c) => `- ${c}`).join('\n')}`,
    legal.length && `## 꼭 읽어 주세요\n방문자에게 하는 약속이 바뀌었습니다. 내용이 사실과 맞는지 확인해 주세요.\n${legal.map((f) => `- ${f}`).join('\n')}`,
    `## 1. 바뀐 화면 보기\n${preview}\n\n보낸 뒤 3분쯤 지나면 열립니다. 위에 노란 띠가 있으면 확인용 화면입니다.`,
    `## 2. 승인하기\n1. ${prUrl}/files 를 엽니다.\n2. 초록색 단추(Review changes 또는 Submit review)를 누릅니다.\n3. **Approve**를 고르고 **Submit review**를 누릅니다.\n\n승인하면 몇 분 뒤 홈페이지에 반영됩니다. 고칠 것이 있으면 승인하지 말고 이 아래에 댓글로 적어 주세요.\n\nCodex에게 "수정안 확인해 줘"라고 해도 됩니다.`,
  ].filter(Boolean).join('\n\n');
}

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
      throw Error(`채널주와 같은 곳을 고쳤습니다. 원래대로 돌려놓았습니다. 어느 쪽을 쓸지 정해야 합니다.\n${real.join('\n')}`);
    }
    git('checkout', '--ours', '--', ...files);
    git('add', '--', ...files);
    git('commit', '-q', '--no-edit');
  }
  return true;
}

// 채널주가 압축파일로 만든 저장소와 이 폴더를 잇습니다. 채널주가 그 사이 고친 글은 살립니다.
export function connect(slug, sh = run) {
  ready(sh);
  if (!/^[\w.-]+\/[\w.-]+$/.test(slug ?? '')) throw Error('사용법: npm run connect -- 채널주아이디/저장소');
  const { git, okGit, lines } = tools(sh);
  if (git('status', '--porcelain')) throw Error('저장하지 않은 수정이 있습니다. 먼저 커밋해 주세요.');
  if (okGit('remote', 'get-url', 'origin')) throw Error('이미 연결되어 있습니다.');
  const info = JSON.parse(sh('gh', ['repo', 'view', slug, '--json', 'viewerPermission,url']).out);
  if (!['WRITE', 'MAINTAIN', 'ADMIN'].includes(info.viewerPermission)) throw Error('이 저장소에 보낼 권한이 없습니다. 채널주의 초대 메일을 먼저 수락해 주세요.');
  git('remote', 'add', 'origin', info.url);
  try {
    git('fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main');
    // 채널주가 받은 압축파일과 가장 비슷한 때를 찾아 기준으로 삼습니다.
    const first = lines('rev-list', '--max-parents=0', 'origin/main').at(-1);
    const distance = (c) => lines('diff', '--numstat', '--no-renames', c, first).reduce((n, l) => n + l.split('\t').slice(0, 2).reduce((x, v) => x + (Number(v) || 1), 0), 0);
    const [base] = lines('rev-list', 'HEAD').map((c) => [c, distance(c)]).sort((a, b) => a[1] - b[1])[0];
    const m = sh('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${base}`, 'HEAD', 'origin/main'], { ok: true });
    const [tree, ...conflicts] = m.out.split('\n').filter(Boolean);
    if (m.status) throw Error(`채널주와 같은 곳을 고쳐 연결을 멈췄습니다. 어느 쪽을 쓸지 정해야 합니다.\n${conflicts.join('\n')}`);
    git('branch', '-f', 'before-connect');
    const head = tree === git('rev-parse', 'origin/main^{tree}') ? 'origin/main' : git('commit-tree', tree, '-p', 'origin/main', '-m', '공개한 뒤 제작자가 고친 내용');
    git('reset', '-q', '--hard', head);
  } catch (e) {
    git('remote', 'remove', 'origin');
    throw e;
  }
  return info.url;
}

export function send(title, sh = run) {
  if (!title?.trim()) throw Error('무엇을 바꿨는지 적어 주세요. 예: npm run send -- "공연 일정 3개 추가"');
  ready(sh);
  const { git, okGit, lines } = tools(sh);
  if (!okGit('remote', 'get-url', 'origin')) throw Error('채널주의 저장소와 아직 연결하지 않았습니다. npm run connect -- 채널주아이디/저장소');
  const slug = slugOf(git('config', 'remote.origin.url'));
  if (!slug) throw Error('연결된 저장소 주소를 읽지 못했습니다.');
  const gh = (...a) => sh('gh', [...a, '--repo', slug]).out;

  const build = () => { sh('node', ['--test']); sh('node', ['scripts/pages.mjs']); };
  build();
  commitAll(sh, title.trim());
  if (sync(sh)) { build(); commitAll(sh, REBUILT); }
  if (okGit('diff', '--quiet', 'origin/main', 'HEAD')) return { sent: false };

  git('push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`);
  const owner = slug.split('/')[0];
  const changes = lines('log', 'origin/main..HEAD', '--no-merges', '--reverse', '--format=%s').filter((s) => s !== REBUILT);
  const find = () => JSON.parse(gh('pr', 'list', '--head', BRANCH, '--base', 'main', '--state', 'open', '--json', 'number,url,isCrossRepository')).find((p) => !p.isCrossRepository);
  let pr = find();
  if (!pr) {
    gh('pr', 'create', '--head', BRANCH, '--base', 'main', '--title', title.trim(), '--body', '준비 중입니다.');
    pr = find();
  }
  let site;
  try { site = sh('gh', ['api', `repos/${slug}/pages`, '--jq', '.html_url']).out; } catch {}
  site ||= slug.toLowerCase().endsWith('/' + `${owner}.github.io`.toLowerCase()) ? `https://${owner}.github.io/` : `https://${owner}.github.io/${slug.split('/')[1]}/`;
  const preview = `${site.replace(/\/?$/, '/')}preview/${pr.number}/`;
  gh('pr', 'edit', String(pr.number), '--title', title.trim(), '--body', prBody({ changes, files: lines('diff', '--name-only', 'origin/main', 'HEAD'), preview, prUrl: pr.url, owner }));

  const warn = [];
  const attempt = (msg, f) => { try { return f(); } catch (e) { warn.push(`${msg}\n${e.message}`); } };
  attempt('채널주에게 확인 요청을 붙이지 못했습니다. 주소를 직접 보내 주세요.', () => gh('pr', 'edit', String(pr.number), '--add-reviewer', owner));
  attempt('확인용 화면을 만들지 못했습니다.', () => gh('workflow', 'run', 'site.yml', '--ref', 'main', '-f', 'force=true'));
  // 승인 규칙이 꺼진 저장소에서 자동 반영을 걸면 승인 없이 바로 공개됩니다. 규칙이 있을 때만 겁니다.
  const { reviewDecision } = JSON.parse(gh('pr', 'view', String(pr.number), '--json', 'reviewDecision'));
  if (reviewDecision === 'REVIEW_REQUIRED' || reviewDecision === 'CHANGES_REQUESTED')
    attempt('승인한 뒤 자동으로 반영되게 하지 못했습니다. 채널주가 승인한 다음 Merge 단추도 눌러야 합니다.', () => gh('pr', 'merge', String(pr.number), '--auto', '--merge'));
  else warn.push('저장소의 승인 규칙을 확인하지 못해 자동 반영을 걸지 않았습니다. 채널주의 저장소 설정을 확인해 주세요.');
  return { sent: true, url: pr.url, preview, warn };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'connect') console.log(`연결했습니다: ${connect(rest[0])}\n이전 기록은 before-connect 브랜치에 있습니다.`);
    else if (cmd === 'sync') console.log(sync() ? '채널주 쪽에서 바뀐 내용을 가져왔습니다. npm run pages 로 화면을 다시 만들어 주세요.' : '새로 바뀐 내용이 없습니다.');
    else if (cmd === 'send') {
      const r = send(rest.join(' '));
      if (!r.sent) console.log('보낼 내용이 없습니다. 홈페이지와 같습니다.');
      else console.log(`수정안을 보냈습니다. 채널주에게 이 주소를 알려 주세요.\n승인: ${r.url}\n확인용 화면: ${r.preview} (3분쯤 뒤)`, ...r.warn.map((w) => `\n\n주의: ${w}`));
    } else throw Error('사용법: node scripts/send.mjs connect|sync|send');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
