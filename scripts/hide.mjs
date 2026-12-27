// 비상 숨김: 저장소가 멈춰 관리자 페이지에서 글을 지울 수 없을 때, 홈페이지 파일에서 글을 바로 뺍니다.
//   npm run hide -- <글 주소나 번호> ...   숨길 글을 더하고 다시 배포
//   npm run hide -- off                    모두 풀고 다시 배포
//   npm run hide                           지금 숨긴 글 보기
// 번호는 GitHub 저장소의 변수 HIDE_POSTS에 둡니다. 글을 지우는 것은 아니므로, 저장소가 돌아오면 관리자 페이지에서 지웁니다.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { hideIds } from './board.mjs';

const NAME = 'HIDE_POSTS', REPO = 'CrazioChae/yeeul-jpop';
// 지금 번호(was)와 적은 말(words)로 할 일을 정합니다. 번호를 찾지 못한 말이 있으면 멈춥니다.
export function plan(was, words) {
  if (!words.length) return { show: true, ids: [...hideIds(was)] };
  if (words.length === 1 && words[0] === 'off') return { ids: [] };
  const wrong = words.filter((x) => !hideIds(x).size);
  return wrong.length ? { wrong } : { ids: [...new Set([...hideIds(was), ...words.flatMap((x) => [...hideIds(x)])])] };
}

function main(words) {
  const stop = (text) => { console.error(text); process.exit(1); };
  const run = (args) => { const got = spawnSync('gh', args, { encoding: 'utf8' }); return { ok: !got.error && got.status === 0, out: got.stdout, why: (got.error?.message ?? got.stderr ?? '').trim() }; };
  const gh = (...args) => { const got = run([...args, '--repo', REPO]); if (!got.ok) stop(`GitHub에 저장하지 못했습니다: ${got.why}`); };
  // 아직 없으면(404) 빈 목록입니다. 읽지 못했으면 전에 숨긴 글이 풀리지 않게 멈춥니다.
  const now = run(['api', `repos/${REPO}/actions/variables/${NAME}`, '-q', '.value']);
  if (!now.ok && !now.why.includes('404')) stop(`지금 숨긴 글을 읽지 못했습니다: ${now.why}`);
  const { ids, show, wrong } = plan(now.ok ? now.out : '', words);
  if (wrong) stop(`글 번호를 찾지 못했습니다: ${wrong.join(', ')}\n글의 "공유" 단추로 복사한 주소를 그대로 붙여 넣어 주세요.`);
  if (show) return console.log(ids.length ? `숨긴 글 ${ids.length}개\n${ids.join('\n')}` : '숨긴 글이 없습니다.');
  // 변수는 비워 둘 수 없어 풀 때는 off라고 적습니다.
  gh('variable', 'set', NAME, '--body', ids.join(' ') || 'off');
  gh('workflow', 'run', 'site.yml', '--ref', 'main', '-f', 'force=true', '-f', 'board=true');
  return console.log(ids.length ? `글 ${ids.length}개를 숨깁니다. 2~3분 뒤 홈페이지에서 사라집니다.\n저장소가 돌아오면 관리자 페이지에서 지운 뒤 npm run hide -- off 로 풀어 주세요.` : '모두 풀었습니다. 저장소에 남아 있는 글은 2~3분 뒤 다시 보입니다.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
