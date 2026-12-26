// 로그인하지 않은 사람에게 보이는 게시판. 홈페이지 파일만 읽으므로 방문자가 많아도 저장소의 무료 한도를 쓰지 않습니다.
// 파일은 scripts/board.mjs가 만듭니다. 바뀐 글이 있는지 5분마다 확인합니다. 저장소가 멈췄을 때는 로그인한 사람도 이 파일을 봅니다.
import { PAGE } from './board-read.js';
const HOT = 3; // board.js의 HOT과 같아야 합니다.

export function filed() {
  const once = {};
  const get = (name) => once[name] ??= fetch(`data/${name}.json`, { signal: AbortSignal.timeout(10000), cache: 'no-cache' })
    .then((res) => { if (!res.ok) throw new Error(`file ${res.status}`); return res.json(); })
    .catch((e) => { delete once[name]; throw e; });
  const item = (col) => (x) => ({ ...x, col, at: new Date(x.at), ...(x.editedAt && { editedAt: new Date(x.editedAt) }) });
  const all = async (key, board) => (await get('board'))[key].filter((x) => !board || x.board === board).map(item('posts'));
  return {
    async list(after, board) {
      const xs = await all('posts', board), from = after ? xs.findIndex((x) => x.id === after) + 1 : 0, items = xs.slice(from, from + PAGE);
      return { items, last: items.at(-1)?.id, oldest: items.at(-1)?.at, more: from + PAGE < xs.length };
    },
    pins: (board) => all('pins', board),
    hots: async () => (await all('posts', 'user')).filter((x) => x.likes >= HOT).slice(0, 20),
    get: async (id) => [...await all('posts'), ...await all('pins')].find((x) => x.id === id) ?? null,
    count: async (id) => (await get('board')).talk[id] ?? 0,
    photos: async (x) => Array.from({ length: x.photos ?? 0 }, (_, i) => `data/board/${x.id}_${i}.jpg`),
    comments: async (id) => (await get('board-talk')).filter((x) => x.parent === id).map(item('comments')),
  };
}
