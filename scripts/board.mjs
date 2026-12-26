// 게시판 저장소(Firebase)가 멈췄을 때 보일 최근 글 목록을 site/data/board.json에 만듭니다. 화면에서는 board-read.js의 saved가 읽습니다.
// 배포할 때(.github/workflows/site.yml)만 만들고 저장소에는 커밋하지 않습니다. 커밋하면 지운 글이 공개 기록에 계속 남습니다.
// 누구나 보는 글만 읽고, 회원 식별 번호와 신고 수는 넣지 않습니다.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { reader } from '../site/assets/board-read.js';

const FILE = new URL('../site/data/board.json', import.meta.url);
const KEEP = ['id', 'board', 'name', 'staff', 'lv', 'title', 'tag', 'body', 'video', 'photos', 'thumb', 'sources', 'cover', 'likes', 'pin', 'at', 'editedAt'];

export const trim = (x) => Object.fromEntries(KEEP.filter((k) => x[k] != null).map((k) => [k, x[k]]));
// 좋아요 수만 달라졌을 때는 다시 배포하지 않습니다.
export const same = (a, b) => { const flat = (xs) => JSON.stringify(xs.map((x) => ({ ...x, likes: 0 }))); return flat(a) === flat(b); };

export async function recent(read, now = Date.now()) {
  const got = await Promise.all(['user', 'news'].flatMap((board) => [read.list(null, board).then((x) => x.items), read.pins(board)]));
  const posts = [...new Map(got.flat().map((x) => [x.id, x])).values()].filter((x) => x.at <= now).sort((a, b) => a.id.localeCompare(b.id));
  return JSON.parse(JSON.stringify(posts.map(trim)));
}

// 저장할 목록과, 다시 배포해야 하는지를 정합니다. now는 방금 읽은 글, old는 지금 홈페이지에 있는 목록입니다. 읽지 못했으면 null, 홈페이지에 아직 없으면 old가 []입니다.
export function choose(now, old) {
  if (!now) return { posts: old, changed: false }; // 저장소가 멈춘 동안에는 있던 목록을 지킵니다.
  return { posts: now, changed: !!old && !same(now, old) };
}

async function main() {
  const { firebase, board } = JSON.parse(await readFile(new URL('../channel.config.json', import.meta.url), 'utf8'));
  if (!board?.open || !firebase?.projectId) return console.log('게시판을 열지 않아 만들지 않았습니다.');
  const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
  const live = async () => {
    if (!repo) return null;
    const res = await fetch(`https://${owner}.github.io/${repo}/data/board.json?t=${Date.now()}`, { signal: AbortSignal.timeout(10000) });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`홈페이지 ${res.status}`);
    return res.json();
  };
  const miss = (what) => (e) => { console.warn(`${what} 읽지 못했습니다: ${e.message}`); return null; };
  const { posts, changed } = choose(await recent(reader(firebase)).catch(miss('게시판을')), await live().catch(miss('지금 홈페이지의 목록을')));
  if (!posts) return console.log('목록을 만들지 못했습니다.');
  await writeFile(FILE, JSON.stringify(posts));
  if (changed && process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=true\n');
  return console.log(`최근 글 ${posts.length}개를 저장했습니다.${changed ? ' 바뀐 글이 있어 다시 배포합니다.' : ''}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
