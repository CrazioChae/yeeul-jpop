// 게시판과 디자인을 홈페이지 파일로 옮깁니다(동기화). 로그인하지 않은 방문자는 저장소 대신 이 파일을 봅니다(site/assets/board-file.js).
//   node scripts/board.mjs           바뀐 것만 읽어 site/data/board.json, board-talk.json, board-search.json에 저장. 홈페이지와 다르면 GITHUB_OUTPUT에 changed=true
//   node scripts/board.mjs --check   바뀐 것이 있는지만 확인(5분마다, .github/workflows/live.yml)
//   node scripts/board.mjs --photos  글의 사진을 site/data/board/에 저장(배포하기 바로 전). LAST_SITE는 지난 배포의 파일을 풀어 둔 폴더(scripts/last-site.sh)
// 비상 숨김: 관리자 페이지에서 숨긴 글과 HIDE_POSTS에 적은 번호(scripts/hide.mjs)의 글과 댓글은 파일에 넣지 않습니다.
// 저장소가 쉬면 비상 글쓰기를 열고, 그동안 받은 글을 함께 넣습니다(scripts/spare.mjs).
// 앞의 두 가지는 읽기 전에, 정한 시각이 지난 예약 소식을 보이게 합니다. 첫 번째는 삭제한 지 30일이 지난 글도 완전히 지웁니다.
// 파일은 배포할 때만 만들고 저장소에는 커밋하지 않습니다. 커밋하면 지운 글이 공개 기록에 계속 남습니다.
// 누구나 보는 글만 읽고, 회원 식별 번호와 신고 수는 넣지 않습니다.
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LARGE, OLDER, okPhoto, rest, soon } from '../site/assets/board-read.js';
import { sanitize } from '../site/assets/design.js';
import { robotToken } from './robot.mjs';
import { KEEP } from '../site/assets/sweep.js';
import { isDown, merge, spare, spareOf, strip } from './spare.mjs';

const DATA = new URL('../site/data/', import.meta.url);
export const POSTS = 100; // 게시판마다 담는 글
export const TALK = 500; // 담는 댓글
export const SPACE = 3e8; // 홈페이지에 두는 사진의 크기 합(바이트). 넘으면 오래된 글의 사진부터 뺍니다. GitHub Pages는 홈페이지 하나에 1GB까지입니다.
const FRESH = 300; // 배포 한 번에 저장소에서 읽는 사진. 남은 것은 다음 배포에서 읽습니다.
const STEP = 8; // 이만큼 이하면 나누지 않고 바로 다시 읽습니다.
const BUDGET = 5000; // 전체를 다시 읽는 데 하루에 쓰는 읽기 횟수. 최근 글과 오래된 글에 따로 셉니다.
const RUN = 18e5; // 자동 실행 간격(30분)
const POST = ['id', 'board', 'name', 'staff', 'lv', 'title', 'tag', 'body', 'video', 'photos', 'thumb', 'sources', 'cover', 'likes', 'pin', 'at', 'editedAt'];
const WORDS = POST.filter((k) => !['thumb', 'pin'].includes(k)); // 검색용 목록에 넣는 것. 작은 그림은 커서 뺍니다.
const COMMENT = ['id', 'parent', 'replyTo', 'name', 'staff', 'lv', 'body', 'at'];
// 관리자가 다시 보인 글과 댓글(board-firebase.js의 restore, admin-firebase.js의 clearFlag). 신고를 받은 글은 reports가 0이 아니라 들어가지 않습니다.
const AGAIN = { hidden: false, reports: 0, valid: 0 };
// 마지막으로 읽은 뒤에 쓰거나 다시 보인 글(made) 가운데 from부터 end 앞까지를 알고 있는 글(xs, 번호 순)에 끼웁니다. 하나를 지우는 사이에 하나가 늘면 개수만으로는 바뀐 것을 알 수 없습니다.
const blend = (xs, made, from = xs[0].id, end = `${xs.at(-1).id}0`) => { const news = made.filter((x) => x.id >= from && x.id < end), ids = new Set(news.map((x) => x.id)); return news.length ? [...xs.filter((x) => !ids.has(x.id)), ...news].sort((a, b) => (a.id < b.id ? -1 : 1)) : xs; };
const pick = (keys) => (x) => JSON.parse(JSON.stringify(Object.fromEntries(keys.filter((k) => x[k] != null).map((k) => [k, x[k]]))));

// 알고 있는 글(xs, 번호 순)을 저장소와 맞춥니다. 먼저 개수만 묻고, 다르면 반씩 나눠 어긋난 곳만 다시 읽습니다. 지우거나 숨긴 글과 다시 보인 글을 이렇게 찾습니다.
async function mend(xs, from, before, { count, rows }) {
  if (await count({ from, before, limit: xs.length + 1 }) === xs.length) return xs;
  if (xs.length <= STEP) return rows({ from, before });
  const half = xs.length >> 1, mid = xs[half].id;
  return [...await mend(xs.slice(0, half), from, mid, { count, rows }), ...await mend(xs.slice(half), mid, before, { count, rows })];
}

// 저장소(api)에서 바뀐 것만 읽어 old를 고친 새 목록을 돌려줍니다. full이면 처음부터, whole이면 오래된 글(older)을 처음부터 다시 읽습니다. moved는 비상 통로에서 방금 옮긴 글과 댓글입니다.
export async function sync(api, old, { full = !old, whole = full || !old.older, moved, now = Date.now() } = {}) {
  const post = pick(POST), words = pick(WORDS), comment = pick(COMMENT), shown = { hidden: false };
  // 마지막으로 읽은 뒤에 고친 글(edited)이나 쓴 글(made). 색인(firebase/firestore.indexes.json)이 없으면 전체를 다시 읽을 때 반영됩니다.
  const later = async (col, key, need) => {
    const got = new Map();
    if (need) for (let from = Date.parse(old.at) - 6e4; ;) {
      const xs = await api.rows(col, shown, { [key]: new Date(from), ...(key === 'made' && { until: new Date(now + 6e4) }), limit: 100 }).catch((e) => { if (e.message !== 'board 400') throw e; console.warn(`바뀐 글을 찾는 색인이 없습니다: ${col} ${key}`); return []; }), n = got.size;
      for (const x of xs) got.set(x.id, x);
      if (xs.length < 100 || got.size === n) break;
      from = xs.at(-1)[key === 'made' ? 'at' : 'editedAt'] - 1; // 같은 때에 쓴 것을 빠뜨리지 않게 조금 겹쳐 읽습니다.
    }
    return [...got.values()];
  };
  // 처음부터 끝까지 이어 읽습니다. max개를 넘으면 멈춥니다.
  const every = async (col, where, { after, ...range } = {}, max = Infinity) => {
    const got = [];
    for (let last = after; got.length < max; last = got.at(-1).id) {
      const xs = await api.rows(col, where, { ...range, ...(last && { after: last }), limit: 100 });
      got.push(...xs);
      if (xs.length < 100) break;
    }
    return got.slice(0, max);
  };
  // 다시 보인 글의 수(back)가 지난번과 다르면 그 글들을 읽습니다.
  const back = await Promise.all(['posts', 'comments'].map((col) => api.count(col, AGAIN, { limit: 1e4 }).catch((e) => { if (e.message !== 'board 400') throw e; console.warn(`다시 보인 글을 찾지 못합니다: ${col}`); return 0; })));
  const added = async (col, i, need) => { const xs = need ? [...await later(col, 'made', true), ...old.back?.[i] === back[i] ? [] : await every(col, AGAIN)] : []; return [...new Map(xs.map((x) => [x.id, x])).values()]; };
  const part = !full || !whole; // 지난 목록을 조금이라도 쓰는지
  const [edits, posted, said] = await Promise.all([later('posts', 'edited', part), added('posts', 0, part), added('comments', 1, !full)]).then(([a, b, c]) => [a.map(post), [...b, ...moved?.posts ?? []].map(post), [...c, ...moved?.comments ?? []].map(comment)]);
  const list = async (board) => {
    const where = { ...shown, board }, known = full ? [] : old.posts.filter((x) => x.board === board);
    const rows = async (range) => (await api.rows('posts', where, { limit: POSTS, ...range })).map(post);
    const all = () => rows({ from: soon(now) });
    if (!known.length) return all();
    const fresh = await rows({ from: soon(now), before: known[0].id });
    if (fresh.length === POSTS) return fresh;
    // 정한 개수보다 적으면 알고 있는 가장 오래된 글보다 앞에 새로 보인 글도 찾습니다. 글 번호는 숫자로 시작해 z보다 앞입니다.
    const end = known.length < POSTS ? 'z' : `${known.at(-1).id}0`;
    const kept = await mend(blend(known, posted.filter((x) => x.board === board), known[0].id, end), known[0].id, end, { rows, count: (range) => api.count('posts', where, range) });
    // 글을 많이 지워 자리가 남으면 더 오래된 글로 채웁니다.
    return known.length === POSTS && kept.length < POSTS * 0.9 ? all() : [...fresh, ...kept].slice(0, POSTS);
  };
  // 최근 글(near) 다음의 오래된 글. 지우거나 숨긴 글을 검색에서 빼도록, 확인할 때마다 개수를 맞춥니다.
  const rest = async (board, near) => {
    const last = near.at(-1)?.id, known = whole ? [] : [...old.posts, ...old.older].filter((x) => x.board === board && x.id > last);
    // 최근 글을 지운 바로 뒤에는 최근 글이 POSTS보다 조금 적을 수 있습니다. 그래서 처음부터 읽을 때는 개수만 보고 멈추지 않습니다.
    if (!last || (near.length < POSTS && !known.length && !whole)) return [];
    const where = { ...shown, board };
    if (whole) return (await every('posts', where, { after: last }, OLDER)).map(post);
    const from = `${last}0`, end = known.length < OLDER ? 'z' : `${known.at(-1).id}0`;
    const rows = async (range) => (await api.rows('posts', where, { limit: 100, ...range })).map(post);
    return (await mend(blend(known, posted.filter((x) => x.board === board), from, end), from, end, { rows, count: (range) => api.count('posts', where, range) })).slice(0, OLDER);
  };
  const both = async (board) => { const near = await list(board); return [near, await rest(board, near)]; };
  const talk = async () => {
    const known = full ? [] : old.comments;
    if (!known.length) return (await every('comments', shown, { desc: true }, TALK)).map(comment).reverse();
    const rows = async (range) => (await api.rows('comments', shown, { limit: 100, ...range })).map(comment);
    const kept = await mend(blend(known, said), known[0].id, `${known.at(-1).id}0`, { rows, count: (range) => api.count('comments', shown, range) });
    const fresh = (await every('comments', shown, { after: known.at(-1).id })).map(comment);
    return [...kept, ...fresh].slice(-TALK);
  };
  const design = async () => { const d = await api.call('/settings/design'); return d && sanitize(JSON.parse(d.fields.json.stringValue)); };
  const [[user, userOld], [news, newsOld], comments, pins, look] = await Promise.all([both('user'), both('news'), talk(), api.rows('posts', { ...shown, pin: true }, { limit: 10 }).then((xs) => xs.map(post)), design()]);
  const newer = new Map([...edits, ...pins].map((x) => [x.id, x])), pinned = new Set(pins.map((x) => x.id));
  const posts = [...user, ...news].map((x) => { const y = { ...newer.get(x.id) ?? x, pin: true }; if (!pinned.has(x.id)) delete y.pin; return y; });
  const older = [...userOld, ...newsOld].map((x) => words(newer.get(x.id) ?? x));
  return { at: new Date(now).toISOString(), design: look, posts, pins, comments, older, back };
}

// 정한 시각이 지난 예약 소식을 보이게 합니다. 규칙(firestore.rules의 isDue)이 때가 된 것만 받습니다. 글 번호가 시각이라 때가 된 것만 읽습니다.
export async function release(api, config, now = Date.now()) {
  const due = await api.rows('posts', { booked: true }, { from: String(9999999999999 - now), limit: 20 });
  // 그 사이에 관리자가 취소한 소식은 되살리지 않습니다.
  if (due.length) await api.call(':commit', { writes: due.map((x) => ({ update: { name: `projects/${config.projectId}/databases/(default)/documents/posts/${x.id}`, fields: { hidden: { booleanValue: false } } }, updateMask: { fieldPaths: ['hidden', 'booked'] }, currentDocument: { exists: true } })) });
  return due.length;
}

// 삭제한 지 30일(KEEP)이 지난 글과 댓글을 사진과 함께 완전히 지웁니다. 규칙(firestore.rules의 expired)이 때가 된 것만 받습니다. 배포할 때만(30분마다) 합니다.
export async function purge(api, config, now = Date.now()) {
  const name = (col, id) => ({ delete: `projects/${config.projectId}/databases/(default)/documents/${col}/${id}` });
  let n = 0;
  for (const col of ['posts', 'comments']) {
    // 저장소의 시계와 조금 달라도 거절되지 않게 1분을 더 기다립니다.
    const xs = await api.rows(col, { gone: true }, { gone: new Date(now - KEEP * 864e5 - 6e4), desc: true, limit: 100 });
    // 글마다 사진까지 한 번에 지웁니다. 하나를 지우지 못해도 나머지는 지웁니다.
    for (const x of xs) await api.call(':commit', { writes: [name(col, x.id), ...Array.from({ length: x.photos ?? 0 }, (_, i) => name('photos', `${x.id}_${i}`))] }).then(() => { n++; }, (e) => console.warn(`삭제한 글을 지우지 못했습니다: ${e.message}`));
  }
  return n;
}

// 비상 숨김: 저장소가 멈춰 관리자 페이지에서 지울 수 없을 때, 정한 글과 댓글을 홈페이지 파일에서 뺍니다. 글을 숨기면 그 글의 댓글도 함께 뺍니다.
// 개수로 바뀐 글을 찾으므로(mend) 번호만 있는 빈 자리(gone)를 남깁니다. 저장소에서 지우면 빈 자리도 없어집니다.
export const hideIds = (text) => new Set((text ?? '').match(/\d{13}[A-Za-z0-9]{8}/g));
const bare = pick(['id', 'board', 'parent', 'at', 'spare']);
export function conceal(x, ids) {
  const off = (y) => !!y.gone || ids.has(y.id) || ids.has(y.parent), blank = (xs) => xs?.map((y) => (off(y) ? { ...bare(y), gone: true } : y));
  return { ...x, posts: blank(x.posts), pins: x.pins.filter((y) => !off(y)), older: blank(x.older), comments: blank(x.comments) };
}
// 숨김을 푼 글이 있는지. 파일에 내용이 없으므로 저장소에서 처음부터 다시 읽어야 합니다.
export const freed = (old, ids) => [old?.posts, old?.older, old?.comments].some((xs) => xs?.some((y) => y.gone && !ids.has(y.id) && !ids.has(y.parent)));

// 읽은 때만 다르면 같은 목록입니다. 칸의 순서는 보지 않습니다.
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
export const same = (a, b) => { const flat = (x) => JSON.stringify(sorted({ ...x, at: 0 })); return !!a && !!b && flat(a) === flat(b); };
// 좋아요 수, 별명, 말머리처럼 개수로 알 수 없는 것은 전체를 다시 읽어야 바뀝니다. 글이 늘어도 하루 BUDGET번 안에서 읽도록 간격을 벌립니다.
const turn = (n, now) => { const gap = (n / BUDGET) * 864e5; return gap <= RUN || Math.floor(now / gap) !== Math.floor((now - RUN) / gap); };
export const due = (old, now = Date.now()) => !old || turn(old.posts.length + old.comments.length, now);
export const dueOlder = (old, now = Date.now()) => !old?.older || turn(old.older.length, now);
// 화면이 읽는 모양: 댓글은 글을 펼칠 때만, 검색용 목록은 검색할 때만 받도록 따로 둡니다. 목록에는 글마다 댓글 수와, 게시판마다 검색용 목록에만 있는 글의 수(older)를 넣습니다.
export function files({ comments: said, older: past, ...all }) {
  const seen = (xs) => xs?.filter((y) => !y.gone), x = { ...all, posts: seen(all.posts) }, comments = seen(said), older = seen(past);
  const gone = Object.entries({ posts: all.posts, older: past, comments: said }).flatMap(([list, xs]) => (xs ?? []).filter((y) => y.gone).map(({ gone: _, ...y }) => ({ ...y, list })));
  const talk = {}, more = {};
  for (const { parent } of comments) talk[parent] = (talk[parent] ?? 0) + 1;
  for (const { board } of older ?? []) more[board] = (more[board] ?? 0) + 1;
  return { board: { ...x, talk, older: more, ...(gone.length && { gone }) }, 'board-talk': comments, 'board-search': [...x.posts.map(pick(WORDS)), ...older ?? []] };
}
// 홈페이지에 있는 파일에서 지난 목록을 되살립니다. 검색용 목록이 아직 없으면 오래된 글은 저장소에서 새로 읽습니다.
export function past([x, comments, search]) {
  if (!x?.posts || !comments) return null;
  const near = new Set(x.posts.map((y) => y.id));
  // 숨긴 글의 빈 자리를 sync가 만드는 차례(J-POP 듣는 사람들, 소식, 저마다 번호 순)대로 되돌려 놓습니다. 차례가 다르면 바뀐 것이 없어도 다시 배포합니다.
  const back = (list, xs) => { const lost = (x.gone ?? []).filter((y) => y.list === list).map(({ list: _, ...y }) => ({ ...y, gone: true })); return lost.length ? [...xs, ...lost].sort((a, b) => (a.board === b.board ? (a.id < b.id ? -1 : 1) : a.board === 'user' ? -1 : 1)) : xs; };
  return { at: x.at, design: x.design, posts: back('posts', x.posts), pins: x.pins, back: x.back, comments: back('comments', comments), older: search && back('older', search.filter((y) => !near.has(y.id))) };
}

const read = async (name) => JSON.parse(await readFile(new URL(`${name}.json`, DATA), 'utf8'));
async function main(mode) {
  const { firebase, board } = JSON.parse(await readFile(new URL('../channel.config.json', import.meta.url), 'utf8'));
  if (!board?.open || !firebase?.projectId) return console.log('게시판을 열지 않아 만들지 않았습니다.');
  const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
  const site = async (path) => {
    const res = await fetch(`https://${owner}.github.io/${repo}/data/${path}?t=${Date.now()}`, { signal: AbortSignal.timeout(20000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`홈페이지 ${res.status}`);
    return res;
  };
  const refresh = process.env.BOARD_SYNC_TOKEN;
  const token = refresh ? await robotToken(firebase, refresh).then((x) => { console.log('동기화 계정으로 읽습니다.'); return x; }, (e) => { console.warn(`동기화 계정으로 로그인하지 못했습니다: ${e.message}`); return null; }) : null;
  const api = rest(firebase, () => token);
  // 사진은 지난 배포의 파일을 풀어 둔 폴더에서 이어 씁니다. 없으면 홈페이지에서 받습니다.
  const last = process.env.LAST_SITE && join(process.env.LAST_SITE, 'data'), kept = last && await readFile(join(last, 'board.json')).then(() => true, () => false);
  if (mode === '--photos') return photos(api, kept ? (path) => readFile(join(last, path)).then((b) => new Response(b), () => null) : site, { ...await read('board'), older: await read('board-search') }, new URL('board/', DATA));

  const check = mode === '--check';
  // 지금 홈페이지에 있는 목록. 처음이거나 홈페이지가 응답하지 않으면 없는 것으로 보고 저장소에서 모두 읽습니다.
  const prior = await Promise.all(['board', 'board-talk', 'board-search'].map(async (x) => (await site(`${x}.json`))?.json())).then(past).catch((e) => { if (check) throw e; console.warn(`지금 홈페이지의 목록을 읽지 못했습니다: ${e.message}`); return null; });
  const out = (line) => process.env.GITHUB_OUTPUT && appendFile(process.env.GITHUB_OUTPUT, `${line}\n`);
  const down = await release(api, firebase).then((n) => { if (n) console.log(`예약한 소식 ${n}개를 올렸습니다.`); return false; }, (e) => { console.warn(`예약한 소식을 확인하지 못했습니다: ${e.message}`); return isDown(e); });
  if (token && !check && !down) await purge(api, firebase).then((n) => n && console.log(`삭제한 지 ${KEEP}일이 지난 글과 댓글 ${n}개를 완전히 지웠습니다.`), (e) => console.warn(`삭제한 글을 확인하지 못했습니다: ${e.message}`));
  // 비상 통로. 아직 만들지 않았으면(databaseURL) 건너뜁니다. 읽지 못하면 비상 글과 비상 숨김을 홈페이지에 있는 그대로 둡니다.
  const old = strip(prior), box = token && firebase.databaseURL ? spare(firebase, () => token) : null;
  // 저장소가 돌아왔으면 먼저 닫고 다시 읽습니다. 읽은 뒤에 들어온 글을 옮기지 않고 지우는 일이 없습니다. 닫고 옮기는 것은 5분마다 도는 확인에서만 합니다.
  const look = async () => { const x = await box.read({ win: check ? 3e5 : 6e5 }); if (!x.open || down || !check) return x; await box.close(); return box.read(); };
  const got = box && await look().catch((e) => { console.warn(`비상 통로를 읽지 못했습니다: ${e.message}`); return null; });
  const ids = hideIds(process.env.HIDE_POSTS);
  for (const id of got ? got.hide : box ? [prior?.posts, prior?.older, prior?.comments].flatMap((xs) => xs ?? []).filter((y) => y.gone).map((y) => y.id) : []) ids.add(id);
  let items = got?.items ?? spareOf(prior), wait = items, moved;
  // 옮기는 것도 확인에서만 합니다. 배포와 함께 돌아도 같은 글을 두 번 옮기지 않습니다. 저장소에서도 숨기는 것은 관리자 페이지의 비상 숨김뿐입니다(HIDE_POSTS는 파일에서만 뺍니다).
  if (got && !down && check) try {
    if (got.items) {
      if (Object.keys(got.box).length) {
        const did = await box.settle(api, got, new Set(got.hide));
        ({ left: items, wait, moved } = did);
        console.log(`비상 글: ${got.items.length - items.length}개를 저장소로 옮겼습니다(받지 않은 것 ${did.lost}개). 남은 것 ${items.length}개.`);
      }
      for (const id of await box.hide(api, got, wait, new Set([prior?.posts, prior?.older, prior?.comments].flatMap((xs) => xs ?? []).filter((y) => !y.gone).map((y) => y.id)))) ids.delete(id);
    }
  } catch (e) { console.warn(`비상 통로를 정리하지 못했습니다: ${e.message}`); }
  const again = freed(old, ids);
  let now, failed = false;
  try { now = await sync(api, old, { moved, full: !old || again || (!check && due(old)), whole: !old?.older || again || (!check && dueOlder(old)) }); } catch (e) {
    // 여는 것도 확인에서만 합니다. 다른 실행이 글을 옮기는 사이에 열면 막 들어온 글이 지워질 수 있습니다.
    if (box && check && isDown(e)) await box.open().then(() => console.log('비상 글쓰기를 열었습니다.'), (x) => console.warn(`비상 글쓰기를 열지 못했습니다: ${x.message}`));
    if (!old) throw e; // 보일 것이 하나도 없으면 배포를 멈춰 지금 홈페이지를 지킵니다.
    console.warn(`게시판을 읽지 못해 있던 목록을 그대로 씁니다: ${e.message}`);
    await out('failed=true');
    failed = true;
    now = old;
  }
  now = conceal(merge(now, items), ids);
  // 비상 글은 회원 명단에 있는 사람만 씁니다. 저장소가 쉬기 전에 명단을 옮겨 둡니다. 회원 수가 그대로면 별명이 바뀐 것만 반영하도록 여섯 시간마다 옮깁니다.
  if (box && got && !check && !failed) await box.staff(api, got.admins).then(() => api.count('names', {})).then(async (n) => { if (turn(n === got.n ? Math.max(n, BUDGET / 4) : n, Date.now())) console.log(`회원 ${await box.roster(api)}명의 별명을 비상 통로에 옮겼습니다.`); }).catch((e) => console.warn(`회원 명단을 옮기지 못했습니다: ${e.message}`));
  // 지난 배포에서 옮기지 못한 사진이 있으면 30분마다 도는 실행에서 다시 배포합니다. 저장소가 멈춘 동안에는 기다립니다.
  const left = !check && !failed && await site('board/wait.json').then((res) => res?.json()).catch(() => 0);
  if (left) console.log(`옮기지 못한 사진 ${left}장을 다시 읽습니다.`);
  const changed = !!left || !same(now, prior);
  if (changed) await out('changed=true');
  if (!check) for (const [name, x] of Object.entries(files(now))) await writeFile(new URL(`${name}.json`, DATA), JSON.stringify(x));
  const n = [now.posts, now.older, now.comments].flatMap((xs) => xs ?? []).filter((y) => y.gone).length;
  if (n) console.log(`비상 숨김: 글과 댓글 ${n}개를 파일에서 뺐습니다.`);
  return console.log(`글 ${now.posts.length}개, 댓글 ${now.comments.length}개, 검색에만 나오는 오래된 글 ${now.older?.length ?? 0}개. ${changed ? '바뀐 것이 있습니다.' : '바뀐 것이 없습니다.'}`);
}

// 사진은 바뀌지 않으므로 홈페이지에 있던 것을 그대로 쓰고, 없는 것만 저장소에서 읽습니다. 지난 배포에 같은 번호와 같은 때로 있던 글의 사진만 그대로 씁니다.
// 보일 수 없는 사진 자리에는 빈 파일을 둡니다. 비워 두지 않으면 배포할 때마다 저장소에서 다시 읽습니다. 화면은 빈 사진을 지웁니다(board.js).
// 고정한 글, 최근 글, 오래된 글(older) 차례로 넣고, 크기 합이 space를 넘으면 멈춥니다. 로그인한 사람도 이 파일만 봅니다.
export async function photos(api, site, { posts, pins, older = [] }, dir, { space = SPACE, most = FRESH } = {}) {
  const [last, deep] = await Promise.all(['board.json', 'board-search.json'].map((x) => site(x).then((res) => res?.json()).catch(() => null))), was = new Map([...deep ?? [], ...last?.posts ?? [], ...last?.pins ?? []].map((x) => [x.id, x.at]));
  const many = [...new Map([...pins, ...[...posts, ...older].sort((a, b) => (a.id < b.id ? -1 : 1))].map((x) => [x.id, x])).values()].filter((x) => x.photos);
  await mkdir(dir, { recursive: true });
  // 볼 수 없는 사진이 있는 글. 관리자 페이지에서 확인하고 지웁니다. 없는 사진도 빈 파일이므로, 지난 목록(known)을 모르면 빈 파일은 저장소에서 다시 읽어 가립니다. 같은 번호로 다시 쓴 글과 가리도록 쓴 때도 적습니다.
  const known = await site('board/bad.json').then((res) => res?.json()).catch(() => null), bad = new Map();
  let fresh = 0, asked = 0, size = 0, left = 0; // left: 이번에 옮기지 못해 다음에 다시 읽을 사진
  const keep = async (x, name) => {
    const old = was.has(x.id) && was.get(x.id) === x.at && await site(`board/${name}.jpg`).then(async (res) => res && Buffer.from(await res.arrayBuffer())).catch(() => null);
    const had = old && (old.length || known) ? old : null;
    if (had && !had.length && known.some(([id]) => id === x.id)) bad.set(x.id, x.at);
    // 읽지 못한 사진은 파일을 만들지 않고 다음 배포에서 다시 읽습니다.
    if (!had && asked++ >= most) { left++; return; }
    const data = had || await api.photo(name).then((v) => { if (v) fresh++; if (v === '') bad.set(x.id, x.at); return Buffer.from(v ?? '', 'base64'); }, (e) => { console.warn(`사진을 읽지 못했습니다: ${e.message}`); return null; });
    if (!data) { left++; return; }
    const ok = okPhoto(data, LARGE);
    if (!ok && data.length) bad.set(x.id, x.at);
    if (ok) size += data.length;
    await writeFile(new URL(`${name}.jpg`, dir), ok ? data : '');
  };
  while (many.length && size < space) await Promise.all(many.splice(0, 8).flatMap((x) => Array.from({ length: x.photos }, (_, i) => keep(x, `${x.id}_${i}`))));
  await writeFile(new URL('bad.json', dir), JSON.stringify([...bad].sort()));
  if (left) await writeFile(new URL('wait.json', dir), String(left));
  console.log(`새 사진 ${fresh}장을 저장했습니다. 모두 ${Math.ceil(size / 1e6)}MB.${many.length ? ` 자리가 모자라 오래된 글 ${many.length}개의 사진은 뺐습니다.` : ''}${bad.size ? ` 볼 수 없는 사진이 있는 글 ${bad.size}개.` : ''}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main(process.argv[2]);
