// 로그인하지 않은 사람에게 보이는 게시판. 홈페이지 파일만 읽으므로 방문자가 많아도 저장소의 무료 한도를 쓰지 않습니다.
// 파일은 scripts/board.mjs가 만듭니다. 바뀐 글이 있는지 5분마다 확인합니다. 저장소가 멈췄을 때는 로그인한 사람도 이 파일을 봅니다.
// 검색용 목록(board-search.json)에는 오래된 글까지 있어 큽니다. 검색할 때와 오래된 글의 주소를 열 때만 받습니다. 로그인한 사람의 검색도 이 파일을 씁니다.
import { PAGE, pictures } from './board-read.js';
const HOT = 3; // board.js의 HOT과 같아야 합니다.

export function filed() {
  const once = {};
  const get = (name) => once[name] ??= fetch(`data/${name}.json`, { signal: AbortSignal.timeout(10000), cache: 'no-cache' })
    .then((res) => { if (!res.ok) throw new Error(`file ${res.status}`); return res.json(); })
    .catch((e) => { delete once[name]; throw e; });
  const item = (col) => (x) => ({ ...x, col, at: new Date(x.at), ...(x.editedAt && { editedAt: new Date(x.editedAt) }) });
  const all = async (key, board) => (await get('board'))[key].filter((x) => !board || x.board === board).map(item('posts'));
  const words = async (board) => (await get('board-search')).filter((x) => !board || x.board === board).map(item('posts'));
  // 최근 글(near)에 없는 오래된 글. 예전 댓글은 파일에 없어 part로 표시합니다.
  const far = async (near, board) => { const ids = new Set(near.map((x) => x.id)); return (await words(board)).filter((x) => !ids.has(x.id)).map((x) => ({ ...x, part: true })); };
  const hasOlder = async (board) => !!(await get('board')).older?.[board];
  return {
    async list(after, board) {
      const xs = await all('posts', board), from = after ? xs.findIndex((x) => x.id === after) + 1 : 0, items = xs.slice(from, from + PAGE);
      return { items, last: items.at(-1)?.id, oldest: items.at(-1)?.at, more: from + PAGE < xs.length, older: await hasOlder(board) };
    },
    pins: (board) => all('pins', board),
    hots: async () => (await all('posts', 'user')).filter((x) => x.likes >= HOT).slice(0, 20),
    get: async (id) => {
      const near = [...await all('posts'), ...await all('pins')], x = near.find((y) => y.id === id);
      return x ?? (await far(near).catch(() => [])).find((y) => y.id === id) ?? null;
    },
    // 검색할 글 전부. words는 로그인한 사람이 글을 찾는 데만 쓰는 목록입니다. 글은 펼칠 때 저장소에서 다시 읽습니다.
    words,
    async search(board) { const near = await all('posts', board); return await hasOlder(board) ? [...near, ...await far(near, board)] : near; },
    count: async (id) => (await get('board')).talk[id] ?? 0,
    // 한 사람이 쓴 글이나 댓글. 파일에는 회원 번호가 없어 별명으로 찾습니다. after는 앞에서 본 개수입니다.
    async by(name, col, after = 0, n = 10) {
      const near = [...new Map([...await all('posts'), ...await all('pins')].map((x) => [x.id, x])).values()], posts = [...near, ...await far(near).catch(() => [])], titles = new Map(posts.map((x) => [x.id, x.title]));
      const xs = (col === 'posts' ? posts : (await get('board-talk')).map(item('comments')).map((x) => ({ ...x, title: titles.get(x.parent) }))).filter((x) => x.name === name).sort((a, b) => b.at - a.at);
      return { items: xs.slice(after, after + n), last: after + n, more: xs.length > after + n };
    },
    photos: pictures,
    comments: async (id) => (await get('board-talk')).filter((x) => x.parent === id).map(item('comments')),
  };
}
