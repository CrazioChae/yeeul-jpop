// 비상 통로(site/assets/spare.js)를 자동 실행이 다룹니다. scripts/board.mjs가 5분마다 부릅니다.
// 저장소를 읽지 못하면 비상 글쓰기를 열고(now/open), 그동안 받은 글과 댓글을 홈페이지 파일에 넣습니다.
// 저장소가 돌아오면 닫고, 받은 글을 저장소로 옮긴 뒤 비상 통로에서 지웁니다. 비상 숨김도 저장소에 옮깁니다.
import { NOW, colOf, itemsOf, line } from '../site/assets/spare.js';
import { levelOf, xpOf } from '../site/assets/limit.js';

const DAY = 864e5, EACH = 3e5; // 자동 실행 간격(5분)
export const SPAN = 1e8; // 하루에 비상 글을 받는 데 쓰는 양(바이트). 넘을 만큼 많으면 띄엄띄엄 받습니다. 무료 한도는 하루 360MB쯤입니다.
const TRY = 5; // 거절된 글을 5분에 해 보는 수. 거절돼도 읽기를 쓰기 때문입니다.
export const MOVE = 10; // 5분에 저장소로 옮기는 글과 댓글. 하나에 읽기를 6번쯤 쓰므로, 돌아온 저장소의 하루 한도를 다시 비우지 않게 나눠 옮깁니다.
const KEEP = 4 * DAY; // 이보다 오래된 비상 글과 비상 숨김은 옮기지 않고 지웁니다. firestore.rules의 moved와 같아야 합니다.
const MOST = { posts: 100, comments: 500 }; // 파일에 넣는 비상 글과 댓글

export const gapOf = (size) => (size / SPAN) * DAY;
// 이번에 받을 차례인지. win은 이 실행이 맡는 시간입니다.
export const isTurn = (size, win, now = Date.now()) => { const gap = gapOf(size); return gap <= EACH || Math.floor(now / gap) !== Math.floor((now - win) / gap); };
// 저장소가 쉬는 것으로 볼 오류. 권한이나 설정이 잘못된 것은 뺍니다.
export const isDown = (e) => !/^board 4(?!29)/.test(e.message);
// 글이 많을 때 한 사람의 글이 먼저 다 옮겨지지 않게, 사람마다 하나씩 돌아가며 놓습니다. 글이 댓글보다 먼저입니다.
export function fair(items) {
  const nth = new Map();
  return [...items].sort((a, b) => (a.col === b.col ? a.at - b.at : a.col === 'posts' ? -1 : 1)).map((x) => { const n = nth.get(x.uid) ?? 0; nth.set(x.uid, n + 1); return [n, x]; }).sort(([a], [b]) => a - b).map(([, x]) => x);
}

// 홈페이지 파일에서 비상 글을 빼고(strip), 지금 있는 것을 넣습니다(merge). 표시는 spare입니다.
const order = (a, b) => (a.board === b.board ? (a.id < b.id ? -1 : 1) : a.board === 'user' ? -1 : 1);
export const strip = (x) => x && { ...x, posts: x.posts.filter((y) => !y.spare), comments: x.comments.filter((y) => !y.spare) };
export const spareOf = (x) => [...x?.posts ?? [], ...x?.comments ?? []].filter((y) => y.spare);
export function merge(x, items) {
  const out = { ...x };
  for (const col of ['posts', 'comments']) {
    const had = new Set(x[col].map((y) => y.id));
    const xs = items.filter((y) => (y.board ? 'posts' : 'comments') === col && !had.has(y.id)).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, MOST[col]);
    if (xs.length) out[col] = [...x[col], ...xs.map(({ uid: _, col: __, k: ___, ...y }) => ({ ...y, at: new Date(y.at).toISOString(), spare: true }))].sort(order);
  }
  return out;
}

export function spare({ databaseURL, projectId }, token) {
  const ask = line(databaseURL, token);
  const doc = (col, id) => `projects/${projectId}/databases/(default)/documents/${col}/${id}`;
  const typed = (v) => (typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(typed) } } : { stringValue: v });
  return {
    // 지금 상태. items가 null이면 이번에는 받을 차례가 아닙니다. 이용이 제한된 사람의 글은 뺍니다.
    async read({ win = EACH, now = Date.now() } = {}) {
      const [open, size, n, hide, admins, stop] = await Promise.all(['now/open', 'now/size', 'now/n', 'now/hide', 'admins', 'stop'].map((x) => ask('GET', x)));
      const state = { open, hide: Object.keys(hide ?? {}), hideAt: hide ?? {}, admins: Object.keys(admins ?? {}), items: null, size: size ?? 0, n };
      if (!isTurn(state.size, win, now)) return state;
      const box = await ask('GET', 'now/box') ?? {}, got = Buffer.byteLength(JSON.stringify(box));
      if (Math.abs(got - state.size) > 2e4 || (!Object.keys(box).length && state.size)) await ask('PUT', 'now/size', got > 2 ? got : 0);
      const off = (uid) => stop?.[uid] && (!stop[uid].until || stop[uid].until > now);
      // 한 사람의 자리가 잘못되어도 다른 사람의 글은 받습니다.
      state.items = (await Promise.all(Object.entries(box).map(async ([uid, x]) => { try { return off(uid) ? [] : await itemsOf(uid, x, admins?.[uid] === true); } catch (e) { console.warn(`비상 글 한 자리를 읽지 못했습니다: ${e.message}`); return []; } }))).flat();
      state.box = box;
      return state;
    },
    open: () => ask('PUT', 'now/open', NOW),
    close: () => ask('DELETE', 'now/open'),
    // 받은 글과 댓글을 저장소(api)로 옮기고 비상 통로에서 지웁니다. 옮긴 것(moved), 파일에 보일 남은 것(left), 비상 통로에 남은 모든 것(wait), 받지 않은 수(lost)를 돌려줍니다. 저장소가 다시 멈추면 거기서 그칩니다.
    // 저장소가 까닭 없이 거절한 글(shut)은 파일에서만 빼고 다시 해 봅니다. 다른 글이 옮겨지면 하루, 하나도 옮겨지지 않으면(규칙이 맞지 않는 때) 나흘 뒤에 지웁니다.
    async settle(api, state, hidden = new Set(), now = Date.now()) {
      const moved = { posts: [], comments: [] }, left = new Set(state.items), waits = new Set(state.items.map((x) => x.id)), users = new Map(), seen = new Map(), shut = [];
      const read = (path) => api.call(`/${path}`).then((d) => d && api.item('', d));
      // 지우거나 숨긴 글은 읽지 못합니다(403). 회원 기록을 읽지 못하면 규칙이 맞지 않는 것이므로 여기서 그칩니다.
      const postOf = (path) => { if (!seen.has(path)) seen.set(path, read(path).catch((e) => { if (e.message === 'board 403') return null; throw e; })); return seen.get(path); };
      const userOf = (uid, again) => { if (again || !users.has(uid)) users.set(uid, read(`users/${uid}`)); return users.get(uid); };
      const team = async () => new Set((await api.rows('admins', {}, { limit: 100 })).map((x) => x.id));
      let bosses = state.items.length ? await team() : new Set();
      const wipe = (x) => ask('DELETE', `now/box/${x.uid}/i/${x.k}`), drop = async (x) => { await wipe(x).catch(() => wipe(x)); left.delete(x); waits.delete(x.id); };
      // 하나를 옮깁니다. 옮길 수 없으면 'gone'(탈퇴하거나 제한된 회원, 지운 글의 댓글, 오래된 글), 저장소가 거절하면 'shut'입니다.
      const move = async (x, again = false) => {
        const user = now - x.at < KEEP && await userOf(x.uid);
        if (!user) return 'gone';
        const { id, col, k: _, uid, at, parent, replyTo, ...text } = x, y = { ...text, uid, staff: bosses.has(uid), name: user.name, lv: levelOf(xpOf(user)), createdAt: new Date(at), hidden: hidden.has(id), reports: 0 };
        if (parent) {
          const post = await postOf(`posts/${parent}`), above = replyTo && await postOf(`comments/${replyTo}`);
          if (!post) return 'gone';
          const to = [...new Set([post.uid, above?.parent === parent && above.uid])].filter((u) => u && u !== uid);
          Object.assign(y, { parent, ...(above?.parent === parent && { replyTo }), ...(to.length && { to }) });
        }
        const write = { update: { name: doc(col, id), fields: Object.fromEntries(Object.entries(y).map(([key, v]) => [key, typed(v)])) }, currentDocument: { exists: false } };
        // 지난번에 옮기고 지우지 못한 것이면 이미 있습니다(409).
        try { await api.call(':commit', { writes: [write] }); } catch (e) {
          // 그 사이에 별명, 등급, 관리자가 바뀌었을 수 있어 한 번 더 해 봅니다.
          if (e.message === 'board 403' || e.message === 'board 400') {
            if (again) return 'shut';
            const ban = await read(`bans/${user.key}`), late = await userOf(uid, true);
            if (ban && !(ban.until <= now)) return 'gone';
            bosses = await team();
            return late && late.name === user.name && xpOf(late) === xpOf(user) && y.staff === bosses.has(uid) ? 'shut' : move(x, true);
          }
          if (e.message !== 'board 409') throw e;
        }
        if (!y.hidden) { const { uid: _1, createdAt: _2, hidden: _3, reports: _4, to: _5, ...z } = y; moved[col].push({ ...z, id, at: new Date(at) }); }
        return 'done';
      };
      const most = Math.max(MOVE, Math.ceil(MOVE * gapOf(state.size) / EACH)), all = fair(state.items), people = new Set(all.map((x) => x.uid)).size;
      // 기다리는 사람이 많으면 시작하는 사람을 5분마다 바꿉니다. 거절되는 글이 앞자리를 차지해도 다른 글이 옮겨집니다.
      const from = people > TRY ? (Math.floor(now / EACH) * TRY) % people : 0, list = [...all.slice(from, people), ...all.slice(0, from), ...all.slice(people)];
      let n = 0, lost = 0, done = 0;
      try {
        for (const x of list) {
          if (n >= most || shut.length >= TRY) break;
          if (waits.has(x.parent) || waits.has(x.replyTo)) continue; // 글과 윗댓글이 먼저 옮겨져야 합니다.
          n++;
          const how = await move(x);
          if (how === 'shut') { shut.push(x); continue; }
          if (how === 'done') done++; else lost++;
          await drop(x);
        }
        if (done) for (const x of shut.filter((y) => now - y.at > DAY)) { lost++; await drop(x); }
      } catch (e) { console.warn(`비상 글을 옮기다 멈췄습니다: ${e.message}`); }
      // 남은 글이 없는 자리는 비웁니다. 이용이 제한된 사람의 글도 이때 지웁니다. 그 사이에 다시 열렸으면 새 글이 있을 수 있어 그대로 둡니다.
      const busy = new Set([...left].map((x) => x.uid));
      if (!await ask('GET', 'now/open')) await Promise.all(Object.keys(state.box).filter((uid) => !busy.has(uid)).map((uid) => ask('DELETE', `now/box/${uid}`)));
      if (shut.length) console.warn(`저장소가 비상 글 ${shut.length}개를 받지 않았습니다. 저장소 규칙이 최신인지 확인해 주세요.`);
      return { moved, left: [...left].filter((x) => !shut.includes(x)), wait: [...left], lost };
    },
    // 비상 숨김을 저장소에 옮기고, 지워도 되는 번호를 돌려줍니다. 아직 비상 통로에 있는 글(left)은 그 글을 옮길 때까지 남겨 둡니다.
    // 홈페이지에 아직 보이는 글(seen)도 파일에서 빠질 때까지 남겨 둡니다. 그 사이에 저장소가 다시 쉬어도 숨긴 채로 있습니다.
    // 이미 지운 글은 저장소가 거절합니다. 다른 것은 이어서 옮기고, 거절된 것은 저장소에 보이지 않을 때만 나흘 뒤에 지웁니다.
    async hide(api, { hide: ids, hideAt = {} }, left, seen = new Set(), now = Date.now()) {
      const wait = new Set(left.map((x) => x.id)), done = [];
      for (const id of ids.filter((x) => !wait.has(x))) {
        try { await api.call(':commit', { writes: [{ update: { name: doc(colOf(id), id), fields: { hidden: { booleanValue: true } } }, updateMask: { fieldPaths: ['hidden'] }, currentDocument: { exists: true } }] }); } catch (e) {
          if (e.message !== 'board 403' && e.message !== 'board 400') throw e;
          const there = await api.call(`/${colOf(id)}/${id}`).catch((x) => { if (x.message === 'board 403') return null; throw x; });
          if (there || now - hideAt[id] < KEEP) continue;
        }
        if (seen.has(id)) continue;
        await ask('DELETE', `now/hide/${id}`);
        done.push(id);
      }
      return done;
    },
    // 관리자를 옮겨 둡니다. 그만둔 관리자가 비상 통로에 남지 않게 30분마다 맞춥니다.
    async staff(api, had) {
      const ids = (await api.rows('admins', {}, { limit: 100 })).map((x) => x.id);
      if (ids.length !== had.length || ids.some((x) => !had.includes(x))) await ask('PUT', 'admins', Object.fromEntries(ids.map((x) => [x, true])));
    },
    // 회원의 별명을 옮겨 둡니다. 별명은 names의 문서 번호(띄어쓰기와 밑줄을 뺀 소문자)입니다.
    async roster(api) {
      const names = [];
      for (let last; ;) { const xs = await api.rows('names', {}, { limit: 300, ...(last && { after: last }) }); names.push(...xs); if (xs.length < 300) break; last = xs.at(-1).id; }
      await ask('PATCH', '', { who: Object.fromEntries(names.map((x) => [x.uid, x.id])), 'now/n': names.length });
      return names.length;
    },
  };
}
