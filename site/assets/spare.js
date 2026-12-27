// 비상 통로(Firebase Realtime Database). 게시판 저장소(Firestore)가 쉬는 동안 글과 댓글을 잠깐 받아 둡니다. 자동 실행(scripts/spare.mjs)도 이 도구를 씁니다.
// 권한은 firebase/database.rules.json이 정합니다. 동시에 연결할 수 있는 수가 정해져 있어 이어 두지 않고 한 번씩 묻습니다.
import { plain } from './letters.js';
import { nextPost } from './limit.js';
export const ROOM = { p: 3, c: 40 }, ROOM_ADMIN = { p: 10, c: 100 }; // 한 사람이 두는 글과 댓글의 수. database.rules.json과 같아야 합니다.
export const NOW = { '.sv': 'timestamp' };
// 열린 때(at)가 오래됐으면 자동 실행이 멈춘 것이라 규칙이 받지 않습니다(20분). 기기의 시계가 조금 빠를 수 있어 10분을 더 봅니다.
export const isOpen = (at) => !!at && Date.now() - at < 18e5;

// token은 로그인 증명을 돌려주는 함수입니다.
export const line = (url, token) => async (method, path, body) => {
  const to = new URL(url), id = await token();
  to.pathname = `/${path}.json`;
  if (id) to.searchParams.set('auth', id);
  const res = await fetch(to, { method, signal: AbortSignal.timeout(10000), cache: 'no-store', referrerPolicy: 'no-referrer', ...(body !== undefined && { body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error(`spare ${res.status}`);
  return res.json();
};

// 비상 글의 번호. 쓴 때와 자리로 정하므로 언제 만들어도 같습니다. 저장소로 옮긴 뒤에도 그대로 씁니다. 글 번호는 최신순, 댓글 번호는 시각순입니다.
export async function idOf(uid, k, at) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}|${k}|${at}`)));
  return String(k[0] === 'p' ? 9999999999999 - at : at).padStart(13, '0') + [...hash.slice(0, 4)].map((n) => n.toString(16).padStart(2, '0')).join('');
}
export const colOf = (id) => (Number(id.slice(0, 13)) > 5e12 ? 'posts' : 'comments');

// 한 사람의 자리(box)에 있는 글과 댓글. 보이는 글자가 없는 것은 뺍니다.
export async function itemsOf(uid, box, staff = false) {
  const xs = await Promise.all(Object.entries(box?.i ?? {}).map(async ([k, x]) => ({
    id: await idOf(uid, k, x.at), col: k[0] === 'p' ? 'posts' : 'comments', k, uid, name: x.name, staff, body: plain(x.body), at: x.at,
    ...(k[0] === 'p' ? { board: 'user', title: plain(x.title), tag: x.tag, ...(x.video && { video: x.video }) } : { parent: x.parent, ...(x.replyTo && { replyTo: x.replyTo }) }),
  })));
  return xs.filter((x) => x.body && x.title !== '');
}

// 회원의 비상 글쓰기. 자기 자리(box)에만 씁니다. 다른 사람은 자동 실행이 홈페이지 파일에 옮긴 뒤(10분쯤)에 봅니다.
export function booth(ask, { uid, name, admin }) {
  const path = `now/box/${uid}`;
  const dropped = new Set();
  let mine = [];
  const look = async () => {
    const box = await ask('GET', path);
    mine = (await itemsOf(uid, box, admin)).map((x) => ({ ...x, at: new Date(x.at), mine: true }));
    return box ?? {};
  };
  // 쓴 때(t)는 늘 함께 적습니다. 글을 쓴 때(p)는 한 시간 간격을 지키려고 남깁니다.
  const save = async (box, k, x) => {
    const post = k[0] === 'p';
    try { await ask('PATCH', path, { t: { at: NOW, k, ...(post ? { p: NOW } : box.t?.p && { p: box.t.p }) }, ...x }); } catch (e) {
      if (!/^spare 40[13]/.test(e.message)) throw e;
      const [open, lock] = await Promise.all(['now/open', 'lock'].map((y) => ask('GET', y)));
      throw new Error(!open ? 'back' : lock && !admin ? 'locked' : isOpen(open) ? 'spare' : 'closed');
    }
    await look();
  };
  return {
    look,
    mine: () => mine,
    dropped: (id) => dropped.has(id), // 내가 지웠지만 홈페이지 파일에는 다음 배포까지 남는 글
    async add({ parent, replyTo, title, tag, body, video, photos = [] }) {
      if (photos.length) throw new Error('noPhoto');
      const box = await look(), kind = parent ? 'c' : 'p', until = !parent && !admin && nextPost(box.t?.p && new Date(box.t.p));
      const k = Array.from({ length: (admin ? ROOM_ADMIN : ROOM)[kind] }, (_, i) => kind + i).find((y) => !box.i?.[y]);
      if (!k) throw new Error('full');
      if (until) throw Object.assign(new Error('gap'), { until });
      await save(box, k, { [`i/${k}`]: { name, body, at: NOW, ...(parent ? { parent, ...(replyTo && { replyTo }) } : { title, tag, ...(video && { video }) }) } });
    },
    // 다른 탭에서 이미 지운 자리에 새 글이 들어왔을 수 있어, 같은 글이 있을 때만 지웁니다. 저장소로 옮겨졌거나 옮기는 중이면 새로 고친 뒤에 지웁니다.
    async remove(x) {
      const box = await look();
      if (!mine.some((y) => y.id === x.id)) throw new Error('moved');
      await save(box, 'd', { [`i/${x.k}`]: null }).catch((e) => { throw e.message === 'back' ? new Error('moved') : e; });
      dropped.add(x.id);
    },
  };
}
