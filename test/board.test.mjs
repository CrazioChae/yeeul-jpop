import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { POSTS, TALK, conceal, due, dueOlder, files, freed, hideIds, past, photos, purge, release, same, sync } from '../scripts/board.mjs';
import { plan } from '../scripts/hide.mjs';
import { NEWS_PC, robotMail } from '../scripts/robot.mjs';
import { filed } from '../site/assets/board-file.js';
import { LARGE, OLDER, TINY, okPhoto, pictures, rest } from '../site/assets/board-read.js';
import { STAFF } from '../site/assets/letters.js';

const NOW = Date.parse('2026-12-26T06:00:00Z');
const no = (ms, back) => String(back ? 9999999999999 - ms : ms).padStart(13, '0');
const post = (ago, x = {}) => ({ id: `${no(NOW - ago * 6e4, true)}abcdefgh`, col: 'posts', uid: 'secret-uid', name: '별명', staff: false, board: 'user', title: `글 ${ago}`, tag: '자유', body: '내용', hidden: false, reports: 2, valid: 1, likes: 0, at: new Date(NOW - ago * 6e4), ...x });
const talk = (ago, parent, x = {}) => ({ id: `${no(NOW - ago * 6e4)}abcdefgh`, col: 'comments', uid: 'secret-uid', to: ['other-uid'], name: '별명', staff: false, parent, body: `댓글 ${ago}`, hidden: false, reports: 0, at: new Date(NOW - ago * 6e4), ...x });
// 저장소 흉내. 읽은 문서 수를 셉니다(결과가 없어도 한 번에 1).
function store(posts, comments, design = null) {
  const db = { posts, comments, reads: 0, down: false };
  const find = (col, where, { from, after, before, desc, edited, made, until, limit = Infinity }) => {
    if (db.down) throw new Error('board 429');
    const xs = db[col].filter((x) => Object.entries(where).every(([k, v]) => x[k] === v) && (!edited || x.editedAt > edited) && (!made || x.at > made) && (!until || x.at <= until)).sort((a, b) => (edited ? a.editedAt - b.editedAt : made && a.at - b.at) || (a.id < b.id ? -1 : 1));
    if (desc) xs.reverse();
    const past = (id, y) => (desc ? id < y : id > y);
    return xs.filter((x) => (!from || !past(from, x.id)) && (!after || past(x.id, after)) && (!before || past(before, x.id))).slice(0, limit);
  };
  db.api = {
    rows: async (col, where, range) => { const xs = find(col, where, range); db.reads += Math.max(1, xs.length); return xs; },
    count: async (col, where, range) => { assert.ok(range.limit); db.reads++; return find(col, where, range).length; },
    call: async () => { db.reads++; return design && { fields: { json: { stringValue: JSON.stringify(design) } } }; },
  };
  return db;
}
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i + 10));
const titles = (x) => x.posts.map((p) => p.title);

test('회원 번호와 신고 수를 넣지 않고, 숨긴 글과 아직 때가 되지 않은 소식은 뺀다', async () => {
  const db = store([post(1), post(2, { hidden: true }), post(-60, { board: 'news', title: '예약' }), post(3, { board: 'news' })], [talk(1, 'x'), talk(2, 'x', { hidden: true })]);
  const got = await sync(db.api, null, { now: NOW });
  assert.deepEqual(titles(got), ['글 1', '글 3']);
  assert.equal(got.comments.length, 1);
  assert.doesNotMatch(JSON.stringify(got), /uid|reports|valid|hidden/);
});
test('바뀐 것이 없으면 몇 번만 읽고 같은 목록이 된다', async () => {
  const db = store([...many(90, (i) => post(i)), ...many(60, (i) => post(i, { board: 'news' }))], many(300, (i) => talk(i, 'x')));
  const old = await sync(db.api, null, { now: NOW });
  assert.ok(db.reads > 400);
  db.reads = 0;
  const now = await sync(db.api, old, { now: NOW + 3e5 });
  assert.ok(same(now, old));
  assert.ok(db.reads <= 14, `읽기 ${db.reads}`);
});
test('새 글, 고친 글, 지우거나 숨긴 글, 다시 보인 글, 고정을 조금만 읽어 맞춘다', async () => {
  const db = store([...many(90, (i) => post(i)), post(5000, { hidden: true })], many(300, (i) => talk(i, 'x')), { accent: 'cobalt' });
  let old = await sync(db.api, null, { now: NOW });
  const step = async (change, reads) => {
    change();
    db.reads = 0;
    const now = await sync(db.api, old, { now: Date.parse(old.at) + 3e5 }), whole = await sync(store(db.posts, db.comments, { accent: 'cobalt' }).api, null, { now: Date.parse(old.at) + 3e5 });
    assert.ok(same(now, whole), '처음부터 읽은 것과 같아야 한다');
    assert.ok(!same(now, old), '바뀐 것을 알아야 한다');
    assert.ok(db.reads <= reads, `읽기 ${db.reads}`);
    old = now;
  };
  await step(() => { db.posts.push(post(-3)); }, 15);
  await step(() => { Object.assign(db.posts[40], { title: '고침', editedAt: new Date(Date.parse(old.at) + 6e4) }); }, 15);
  await step(() => { db.posts.splice(50, 1); }, 30);
  await step(() => { db.posts[20].hidden = true; }, 30);
  await step(() => { db.posts[20].hidden = false; }, 30);
  await step(() => { db.comments.splice(120, 1); }, 35);
  await step(() => { db.comments.push(talk(-30, 'x')); }, 15);
  await step(() => { db.posts[30].pin = true; }, 15);
  await step(() => { db.posts[30].pin = false; }, 15);
  await step(() => { db.posts.splice(0, 30); }, 60);
});
test('지웠다가 같은 번호나 사이 번호로 다시 쓴 글과 댓글도 알아챈다', async () => {
  const db = store(many(30, (i) => post(i)), many(60, (i) => talk(i, 'x'))), old = await sync(db.api, null, { now: NOW }), at = new Date(NOW + 6e4);
  const again = (col, i, x) => { db[col][i] = { ...db[col][i], at, ...x }; };
  again('posts', 5, { title: '바꿔 쓴 글' });
  again('comments', 3, { body: '바꿔 쓴 댓글' });
  const gone = db.comments[40].id;
  again('comments', 40, { id: db.comments[40].id.replace('abcdefgh', 'zzzzzzzz'), body: '사이에 쓴 댓글' });
  db.reads = 0;
  const now = await sync(db.api, old, { now: NOW + 3e5 });
  assert.ok(db.reads <= 30, `읽기 ${db.reads}`);
  assert.ok(same(now, await sync(db.api, null, { now: NOW + 3e5 })), '처음부터 읽은 것과 같아야 한다');
  assert.ok(titles(now).includes('바꿔 쓴 글') && !now.comments.some((x) => x.id === gone));
});
test('사이에 바뀐 것이 100개를 넘어도 빠뜨리지 않는다', async () => {
  const db = store(many(30, (i) => post(i)), many(300, (i) => talk(i, 'x'))), old = await sync(db.api, null, { now: NOW });
  db.comments.splice(100, 130, ...db.comments.slice(100, 230).map((x, i) => ({ ...x, id: x.id.replace('abcdefgh', 'zzzzzzzz'), body: `다시 ${i}`, at: new Date(NOW + 1000 * (i >> 1)) })));
  for (const [i, x] of db.comments.slice(0, 110).entries()) db.posts.push(post(500 + i, { editedAt: new Date(NOW + i), title: `고침 ${x.id}` }));
  const now = await sync(db.api, old, { now: NOW + 3e5 }), whole = await sync(db.api, null, { now: NOW + 3e5 });
  assert.deepEqual(now.comments, whole.comments);
});
test('예약한 소식을 확인할 때마다 읽지 않고, 때가 되면 보인다', async () => {
  const db = store([post(5, { board: 'news' }), ...many(30, (i) => post(-i - 60, { board: 'news', title: `예약 ${i}` }))], []), old = await sync(db.api, null, { now: NOW });
  db.reads = 0;
  assert.ok(same(await sync(db.api, old, { now: NOW + 3e5 }), old));
  assert.ok(db.reads <= 12, `읽기 ${db.reads}`);
  assert.deepEqual(titles(await sync(db.api, old, { now: NOW + 71 * 6e4 })), ['예약 12', '예약 11', '예약 10', '글 5']);
});
test('때가 된 예약 소식만 보이게 한다', async () => {
  const db = store([post(5), post(3, { board: 'news', hidden: true, booked: true }), post(-60, { board: 'news', hidden: true, booked: true }), post(4, { hidden: true })], []), sent = [];
  db.api.call = async (path, body) => { sent.push([path, body]); return {}; };
  assert.equal(await release(db.api, { projectId: 'demo' }, NOW), 1);
  const [[path, { writes }]] = sent, [w] = writes;
  assert.deepEqual([path, sent.length, writes.length, w.update.name.split('/').at(-1), w.update.fields, w.updateMask, w.currentDocument], [':commit', 1, 1, db.posts[1].id, { hidden: { booleanValue: false } }, { fieldPaths: ['hidden', 'booked'] }, { exists: true }]);
  db.posts = [post(-60, { hidden: true, booked: true })]; sent.length = 0;
  assert.deepEqual([await release(db.api, { projectId: 'demo' }, NOW), sent.length], [0, 0], '때가 된 것이 없으면 쓰지 않음');
});
test('늦게 올라간 예약 소식도 다음 확인에서 들어온다', async () => {
  for (const ago of [2, 180, 3000]) {
    const late = post(ago, { board: 'news', title: '늦은 예약', hidden: true, booked: true }), db = store([...many(40, (i) => post(i, { board: 'news' })), late], []), old = await sync(db.api, null, { now: NOW });
    assert.ok(!titles(old).includes('늦은 예약'));
    late.hidden = false; delete late.booked; db.reads = 0;
    const got = await sync(db.api, old, { now: NOW + 3e5 });
    assert.ok(titles(got).includes('늦은 예약'), `${ago}분 전`);
    assert.doesNotMatch(JSON.stringify(got), /booked/);
  }
});
test('색인이 없으면 개수가 같은 바꿔 쓰기는 전체를 다시 읽을 때 맞춘다', async () => {
  const db = store(many(20, (i) => post(i)), []), old = await sync(db.api, null, { now: NOW }), { rows } = db.api;
  db.api.rows = (col, where, range) => (range.edited || range.made ? Promise.reject(new Error('board 400')) : rows(col, where, range));
  db.posts[5] = { ...db.posts[5], title: '바꿔 쓴 글', at: new Date(NOW + 1) };
  assert.ok(same(await sync(db.api, old, { now: NOW + 3e5 }), old));
  assert.ok(titles(await sync(db.api, old, { full: true, now: NOW + 3e5 })).includes('바꿔 쓴 글'));
});
// 그림 머리만 흉내 냅니다. [표시, 내용 길이]를 차례로 넣고 끝에 크기를 적습니다.
const jpeg = (w, h, parts = [[0xe0, 14], [0xdb, 65]], sof = 0xc0) => Uint8Array.from([0xff, 0xd8, ...parts.flatMap(([kind, n]) => [0xff, kind, (n + 2) >> 8, (n + 2) & 255, ...Array(n).fill(0)]), 0xff, sof, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, ...Array(12).fill(0)]);
test('사진 자리에는 정한 크기 안의 JPEG만 보인다', () => {
  for (const [w, h] of [[128, 128], [64, 64]]) assert.ok(okPhoto(jpeg(w, h), TINY));
  for (const [w, h] of [[1265, 1265], [894, 1789], [100, 16000], [1, 1]]) assert.ok(okPhoto(jpeg(w, h), LARGE), `${w}×${h}`);
  assert.ok(okPhoto(jpeg(100, 100, [[0xe1, 300], [0xfe, 5], [0xdb, 65], [0xc4, 30]], 0xc2), LARGE));
  assert.ok(!okPhoto(jpeg(129, 128), TINY));
  for (const [w, h] of [[20000, 20000], [65535, 65535], [0, 100], [100, 0]]) assert.ok(!okPhoto(jpeg(w, h), LARGE), `${w}×${h}`);
  // 브라우저와 다르게 읽을 수 있는 모양
  const big = [...jpeg(20000, 20000)], small = [...jpeg(10, 10)].slice(2);
  assert.ok(!okPhoto(Uint8Array.from([0xff, 0xd8, 0xff, ...big.slice(2)]), LARGE), '표시 앞을 채움');
  assert.ok(!okPhoto(Uint8Array.from([0xff, 0xd8, 0xff, 0x01, ...small]), LARGE), '길이가 없는 표시');
  assert.ok(!okPhoto(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, ...small]), LARGE), '길이가 0');
  assert.ok(!okPhoto(jpeg(10, 10, [], 0xc3), LARGE), '쓰지 않는 방식');
  for (const x of [[], [0xff], [0xff, 0xd8], [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13], [...'<svg onload=alert(1)>'].map((c) => c.charCodeAt(0))]) assert.ok(!okPhoto(Uint8Array.from(x), LARGE));
});
test('저장소에서 읽을 때 보일 수 없는 사진은 뺀다', async (t) => {
  const b64 = (x) => Buffer.from(x).toString('base64'), fields = (thumb) => ({ title: { stringValue: '글' }, thumb: { bytesValue: thumb } });
  const data = { a_0: b64(jpeg(1000, 1000)), a_1: b64(jpeg(30000, 30000)), a_2: b64('사진이 아님') };
  t.mock.method(globalThis, 'fetch', async (url) => { const id = url.match(/photos\/(\w+)/)[1]; return data[id] ? new Response(JSON.stringify({ fields: { data: { bytesValue: data[id] } } })) : new Response('', { status: 404 }); });
  const { item, photo } = rest({ projectId: 'demo', apiKey: 'x' });
  assert.equal(item('posts', { name: 'x/1', fields: fields(b64(jpeg(128, 128))) }).thumb, b64(jpeg(128, 128)));
  for (const bad of [b64(jpeg(7800, 7800)), b64('사진이 아님'), '!!']) assert.ok(!('thumb' in item('posts', { name: 'x/1', fields: fields(bad) })));
  assert.deepEqual([await photo('a_0'), await photo('a_1'), await photo('a_2'), await photo('a_3')], [data.a_0, '', '', undefined], '볼 수 없는 사진과 없는 사진을 가림');
});
test('사진은 한 번만 읽고, 같은 번호로 다시 쓴 글의 예전 사진은 쓰지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const dir = await mkdtemp(join(tmpdir(), 'board-')), at = pathToFileURL(`${dir}/`), now = (w) => Buffer.from(jpeg(w, w));
  const x = { id: 'a', at: '1', photos: 3 }, y = { id: 'b', at: '1', photos: 1 }, z = { id: 'c', at: '1', photos: 2 };
  let web = {}, list = null, reads = [], down = new Set();
  const db = { a_0: now(10), a_1: now(11), a_2: now(12), b_0: now(20) };
  const api = { photo: async (name) => { reads.push(name); if (down.has(name)) throw new Error('board 429'); const b = db[name]; return b && (okPhoto(b, LARGE) ? b.toString('base64') : ''); } };
  const site = async (path) => { if (path === 'board.json') { if (list === 'down') throw new Error('홈페이지 503'); return list && new Response(JSON.stringify(list)); } const name = path.slice(6); return web[name] ? new Response(web[name]) : null; };
  const step = async (posts, pins = []) => { reads = []; await rm(dir, { recursive: true }); await photos(api, site, { posts, pins }, at); const got = {}; for (const f of await readdir(dir)) got[f] = await readFile(join(dir, f)); return got; };
  const shown = (got) => Object.entries(got).filter(([k, v]) => k.endsWith('.jpg') && v.length).map(([k]) => k), flagged = (got) => JSON.parse(got['bad.json']).map(([id, at]) => { assert.equal(at, '1'); return id; });
  try {
    down.add('a_1');
    web = await step([x, z], [y]);
    assert.deepEqual([shown(web), Object.keys(web).length, String(web['wait.json'])], [['a_0.jpg', 'a_2.jpg', 'b_0.jpg'], 7, '1'], '읽지 못한 것은 비워 두고, 없는 사진은 빈 파일');
    assert.deepEqual(flagged(web), [], '없는 사진과 읽지 못한 사진은 볼 수 없는 사진이 아님');
    down.clear(); list = { posts: [x, z], pins: [y] };
    web = await step([x, z], [y]);
    assert.deepEqual([reads, shown(web).length, 'wait.json' in web], [['a_1'], 4, false], '읽지 못한 것만 다시 읽음');
    web = await step([x, z], [y]);
    assert.deepEqual(reads, []);
    // 같은 번호로 다시 쓴 글
    const old = web['a_0.jpg']; db.a_0 = now(30);
    const again = await step([{ ...x, at: '2' }, z], [y]);
    assert.deepEqual([reads.sort(), again['a_0.jpg'].equals(old)], [['a_0', 'a_1', 'a_2'], false]);
    down.add('a_0');
    assert.ok(!('a_0.jpg' in await step([{ ...x, at: '2' }, z], [y])), '새 사진을 읽지 못하면 예전 사진도 보이지 않음');
    down.clear(); web['c_0.jpg'] = new ReadableStream({ start: (c) => c.error(new Error('끊김')) });
    assert.ok('c_0.jpg' in await step([z]), '받다가 끊기면 저장소에서 다시 읽음');
    list = 'down';
    assert.ok(!(await step([{ ...x, at: '2' }]))['a_0.jpg'].equals(old), '지난 목록을 모르면 다시 읽음');
    list = { posts: [], pins: [{ ...y, at: '0' }] }; await step([], [y]);
    assert.deepEqual(reads, ['b_0'], '고정한 글도 같음');
    // 볼 수 없는 사진이 있는 글은 따로 적어 두고, 다음에도 남습니다.
    list = null; web = {}; db.c_1 = Buffer.from('사진이 아님'); db.b_0 = Buffer.from(jpeg(30000, 30000));
    web = await step([x, z], [y]);
    assert.deepEqual([flagged(web), web['c_1.jpg'].length, web['b_0.jpg'].length], [['b', 'c'], 0, 0]);
    list = { posts: [x, z], pins: [y] };
    web = await step([x, z], [y]);
    assert.deepEqual([flagged(web), reads], [['b', 'c'], []], '다음 배포에도 남고 다시 읽지 않음');
    delete web['bad.json'];
    assert.deepEqual([flagged(await step([x, z], [y])), reads.sort()], [['b', 'c'], ['b_0', 'c_0', 'c_1']], '지난 목록이 없으면 빈 파일만 다시 읽음');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('오래된 글의 사진도 파일로 옮기고, 자리가 모자라면 오래된 것부터 뺀다', async (t) => {
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const dir = await mkdtemp(join(tmpdir(), 'board-')), at = pathToFileURL(`${dir}/`), pic = (n) => Buffer.concat([Buffer.from(jpeg(10, 10)), Buffer.alloc(n)]), one = pic(0).length;
  const x = (id) => ({ id, at: '1', photos: 1 }), list = { pins: [x('z')], posts: [x('a'), x('c')], older: [x('d'), x('e'), { id: 'f', at: '1' }] };
  let web = {}, last = null, reads = [];
  const api = { photo: async (name) => { reads.push(name); return pic(1000 - one).toString('base64'); } };
  const site = async (path) => (path === 'board.json' ? last && new Response(JSON.stringify(last)) : path === 'board-search.json' ? last && new Response(JSON.stringify([...last.posts, ...last.older])) : web[path.slice(6)] ? new Response(web[path.slice(6)]) : null);
  const step = async (opt) => { reads = []; await rm(dir, { recursive: true }); await photos(api, site, list, at, opt); const got = {}; for (const f of await readdir(dir)) got[f] = await readFile(join(dir, f)); web = got; last = list; return Object.keys(got).filter((k) => k !== 'bad.json').sort(); };
  try {
    assert.deepEqual([await step({ most: 3 }), reads], [['a_0.jpg', 'c_0.jpg', 'wait.json', 'z_0.jpg'], ['z_0', 'a_0', 'c_0']], '고정한 글, 최근 글 차례로 정한 수까지만 읽는다');
    assert.equal(String(web['wait.json']), '2', '남은 수를 적어 다음에 다시 배포하게 한다');
    assert.deepEqual([(await step()).length, reads], [5, ['d_0', 'e_0']], '남은 것은 다음에 읽고, 있던 것은 다시 읽지 않는다');
    await step();
    assert.deepEqual(reads, [], '오래된 글의 사진도 다시 읽지 않는다');
    // 여덟 개씩 확인하므로 조금 넘을 수 있습니다.
    for (let i = 0; i < 30; i++) list.older.push(x(`g${i + 10}`));
    const few = await step({ space: 1e4 });
    assert.ok(few.length >= 10 && few.length < 18 && few.includes('z_0.jpg') && few.includes('a_0.jpg') && !few.includes('g39_0.jpg'), few.join());
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('사진은 홈페이지 파일의 주소로 보이고, 아직 없으면 까닭을 알린다', async (t) => {
  const asked = [], code = {};
  t.mock.method(globalThis, 'fetch', async (url, { method }) => { asked.push(`${method} ${url}`); return new Response(null, { status: code[url.match(/_(\d)/)[1]] ?? 200 }); });
  const old = { id: 'a', photos: 2, at: new Date(Date.now() - 2 * 864e5) }, now = { ...old, at: new Date() };
  assert.deepEqual([await pictures({ id: 'a' }), asked.length], [[], 0], '사진이 없는 글은 묻지 않는다');
  assert.deepEqual(await pictures(old), ['data/board/a_0.jpg', 'data/board/a_1.jpg']);
  assert.ok(asked.every((x) => x.startsWith('HEAD data/board/a_')));
  assert.match((await pictures(now))[1], /^data\/board\/a_1\.jpg\?t=\d+$/, '새 글은 예전의 "없음" 응답을 피한다');
  code[1] = 404;
  assert.deepEqual(await pictures(old), ['data/board/a_0.jpg', '']);
  await assert.rejects(pictures(now), /^Error: soon$/, '새 글은 사진이 다 옮겨질 때까지 기다린다');
  code[0] = 404;
  await assert.rejects(pictures(now), /^Error: soon$/);
  await assert.rejects(pictures(old), /^Error: old$/);
  code[0] = 503;
  await assert.rejects(pictures(old), /503/);
});
test('비상 숨김은 저장소가 멈춰도 글을 모든 파일에서 빼고, 지울 때까지 이어진다', async () => {
  const bad = post(3, { title: '나쁜 글', body: '나쁜 내용', name: '나쁜이', pin: true, photos: 2, thumb: 'AAAA' }), deep = post(9000, { title: '나쁜 옛글' }), said = talk(1, bad.id, { body: '나쁜 답' }), reply = talk(2, 'x', { body: '나쁜 댓글' });
  const db = store([bad, deep, ...many(POSTS + 20, (i) => post(i)), ...many(POSTS + 20, (i) => post(i + 0.5, { board: 'news' }))], [said, reply, talk(3, 'x')]), ids = hideIds(`https://example.com/community.html?post=${bad.id}, ${deep.id} ${reply.id}`);
  assert.equal(ids.size, 3);
  assert.deepEqual([...hideIds(undefined), ...hideIds('off')], []);
  let old = again(await sync(db.api, null, { now: NOW })), at = NOW;
  const next = async (set = ids) => { at += 3e5; db.reads = 0; const back = freed(old, set); let now; try { now = await sync(db.api, old, { now: at, full: back, whole: back }); } catch { now = old; } now = conceal(now, set); const changed = !same(now, old); old = again(now); return { changed, made: files(now) }; };
  db.down = true;
  let got = await next();
  assert.ok(got.changed);
  assert.doesNotMatch(JSON.stringify(got.made), /나쁜|AAAA/);
  assert.equal(got.made.board.gone.length, 4);
  assert.deepEqual([got.made.board.pins.length, got.made.board.talk], [0, { x: 1 }]);
  assert.ok(!(await next()).changed, '바뀐 것이 없으면 다시 배포하지 않는다');
  db.down = false;
  got = await next();
  assert.deepEqual([got.changed, db.reads <= 16], [false, true], `저장소가 돌아와도 숨긴 채로 두고, 많이 읽지 않는다(${db.reads})`);
  Object.assign(bad, { title: '나쁜 글 고침', editedAt: new Date(at + 6e4) });
  assert.doesNotMatch(JSON.stringify((await next()).made), /나쁜/, '쓴 사람이 고쳐도 나오지 않는다');
  // 숨김을 풀면 다시 읽고, 저장소에서 지우면 빈 자리도 없어집니다.
  assert.match(JSON.stringify((await next(new Set([deep.id, reply.id]))).made), /나쁜 글 고침.*나쁜 답/s);
  db.posts = db.posts.filter((x) => x !== deep); db.comments = db.comments.filter((x) => x !== reply);
  got = await next(new Set([deep.id, reply.id]));
  assert.ok(!got.made.board.gone && got.made['board-search'].length === db.posts.length);
  db.down = true; await next(); db.down = true;
  assert.doesNotMatch(JSON.stringify((await next(new Set())).made), /나쁜 글/, '저장소가 멈춘 동안 풀면 빈 글을 보이지 않고 기다린다');
});
test('비상 숨김 명령은 주소와 번호를 받고, 알 수 없는 말에는 멈춘다', () => {
  const [a, b] = [post(1).id, post(2).id];
  assert.deepEqual(plan('off', []), { show: true, ids: [] });
  assert.deepEqual(plan(`${a}`, [`https://craziochae.github.io/yeeul-jpop/community.html?post=${b}`, a]), { ids: [a, b] });
  assert.deepEqual(plan(`${a} ${b}`, ['off']), { ids: [] });
  assert.deepEqual(plan(a, [b, '없는글']), { wrong: ['없는글'] });
});
test('고친 글을 찾는 색인이 없어도 나머지는 맞춘다', async () => {
  const db = store(many(20, (i) => post(i)), []), old = await sync(db.api, null, { now: NOW }), { rows } = db.api;
  db.api.rows = (col, where, range) => (range.edited || range.made ? Promise.reject(new Error('board 400')) : rows(col, where, range));
  const { count } = db.api;
  db.api.count = (col, where, range) => ('valid' in where ? Promise.reject(new Error('board 400')) : count(col, where, range));
  db.posts.push(post(-3));
  assert.equal((await sync(db.api, old, { now: NOW + 3e5 })).posts.length, 21);
  db.down = true;
  await assert.rejects(sync(db.api, old, { now: NOW + 3e5 }), /429/);
});
test('기기의 시계가 늦어 번호가 섞인 글도 찾는다', async () => {
  const db = store(many(50, (i) => post(i)), []);
  const old = await sync(db.api, null, { now: NOW });
  db.posts.push(post(12.5));
  assert.ok(titles(await sync(db.api, old, { now: NOW + 3e5 })).includes('글 12.5'));
});
test('정한 개수까지만 담고, 많이 지우면 더 오래된 글로 채운다', async () => {
  const db = store(many(POSTS + 60, (i) => post(i)), many(TALK + 150, (i) => talk(i, 'x')));
  const old = await sync(db.api, null, { now: NOW });
  assert.deepEqual([old.posts.length, old.comments.length], [POSTS, TALK]);
  assert.equal(old.comments.at(-1).body, '댓글 10');
  db.posts.splice(0, 40);
  assert.equal((await sync(db.api, old, { now: NOW + 3e5 })).posts.length, POSTS);
});
test('전체를 다시 읽는 데 하루 5,000번쯤만 쓴다', () => {
  const old = (n) => ({ posts: Array(n).fill(0), comments: [] });
  assert.ok(due(null));
  for (const n of [7, 100, 300, 700]) {
    let runs = 0;
    for (let at = NOW; at < NOW + 7 * 864e5; at += 18e5) if (due(old(n), at)) runs++;
    assert.ok((runs / 7) * n <= 5500 && runs >= 7, `${n}개: 하루 ${runs / 7}번`);
  }
});
// 홈페이지에 올렸다가 다음 확인에서 다시 읽은 것
const again = (x) => { const made = JSON.parse(JSON.stringify(files(x))); return past([made.board, made['board-talk'], made['board-search']]); };
test('검색용 목록에는 오래된 글까지 모두 담고, 작은 그림과 회원 번호는 넣지 않는다', async () => {
  const db = store([...many(POSTS + 250, (i) => post(i, { thumb: 'AAAA', photos: 1 })), ...many(30, (i) => post(i + 0.25, { board: 'news' })), post(400.5, { hidden: true, title: '숨김' })], []);
  const got = await sync(db.api, null, { now: NOW }), made = files(got), search = made['board-search'];
  assert.deepEqual([got.posts.length, got.older.length, search.length, new Set(search.map((x) => x.id)).size], [POSTS + 30, 250, POSTS + 280, POSTS + 280]);
  assert.deepEqual(made.board.older, { user: 250 });
  assert.equal(search.at(-1).body, '내용');
  assert.doesNotMatch(JSON.stringify(search), /thumb|uid|reports|valid|hidden|숨김/);
  assert.ok(same(again(got), JSON.parse(JSON.stringify(got))), '파일에서 되살린 목록은 처음과 같다');
});
test('오래된 글이 많아도 바뀐 것만 조금 읽어 검색용 목록을 맞춘다', async () => {
  const db = store(many(POSTS + 1200, (i) => post(i)), []);
  let old = again(await sync(db.api, null, { now: NOW }));
  const step = async (change, reads, same0 = false) => {
    change();
    db.reads = 0;
    const now = await sync(db.api, old, { now: Date.parse(old.at) + 3e5 }), used = db.reads, whole = await sync(db.api, null, { now: Date.parse(old.at) + 3e5 });
    assert.ok(same(now, whole), '처음부터 읽은 것과 같아야 한다');
    assert.equal(same(now, old), same0);
    assert.ok(used <= reads, `읽기 ${used}`);
    old = again(now);
  };
  const deep = (i) => db.posts.sort((a, b) => (a.id < b.id ? -1 : 1))[POSTS + i];
  await step(() => {}, 14, true);
  await step(() => { deep(500).hidden = true; }, 45);
  await step(() => { deep(500).hidden = false; }, 45);
  await step(() => { db.posts.splice(db.posts.indexOf(deep(1199)), 1); }, 45);
  await step(() => { Object.assign(deep(700), { title: '고침', editedAt: new Date(Date.parse(old.at) + 6e4) }); }, 15);
  await step(() => { db.posts.push(post(-3), post(-4)); }, 45);
  await step(() => { const x = deep(300); Object.assign(x, { title: '같은 번호로 다시 씀', at: new Date(Date.parse(old.at) + 6e4) }); }, 15);
  await step(() => { db.posts.splice(db.posts.indexOf(deep(200)), 60); }, 250);
});
test('최근 글과 오래된 글을 다시 읽는 때가 달라도 빠뜨리지 않는다', async () => {
  for (const [full, whole] of [[true, false], [false, true], [true, true], [false, false]]) {
    const db = store([...many(POSTS + 200, (i) => post(i)), ...many(5, (i) => post(i + 0.25, { board: 'news' }))], []), user = db.posts.filter((x) => x.board === 'user');
    const old = again(await sync(db.api, null, { now: NOW })), now = NOW + 3e5, name = `full ${full}, whole ${whole}`;
    db.posts.splice(db.posts.indexOf(user[40]), 1); // 최근 글을 하나 지우고
    Object.assign(user[POSTS + 50], { title: '고친 오래된 글', editedAt: new Date(NOW + 6e4) }); // 오래된 글을 고치고
    Object.assign(user[POSTS + 60], { title: '다시 쓴 오래된 글', at: new Date(NOW + 6e4) }); // 같은 번호로 다시 쓰고
    db.posts.push(post(-3)); // 새 글을 씀
    const got = await sync(db.api, old, { full, whole, now }), search = files(got)['board-search'];
    assert.deepEqual(search.map((x) => x.id).sort(), db.posts.map((x) => x.id).sort(), name);
    for (const title of ['고친 오래된 글', '다시 쓴 오래된 글', '글 -3']) assert.ok(search.some((x) => x.title === title), `${name}: ${title}`);
    db.posts.splice(db.posts.findIndex((x) => x.title === '글 -3'), 1);
    assert.equal(files(await sync(db.api, again(got), { full, whole, now: now + 3e5 }))['board-search'].length, db.posts.length, `${name}: 지우기만 했을 때`);
    // 새 글 하나로 최근 글 하나가 밀려나는 사이에 오래된 글 하나를 지움
    const one = again(await sync(db.api, null, { now: now + 6e5 })), deep = files(one)['board-search'].filter((x) => x.board === 'user')[POSTS + 80].id;
    db.posts.push(post(-15)); db.posts.splice(db.posts.findIndex((x) => x.id === deep), 1);
    assert.deepEqual(files(await sync(db.api, one, { full, whole, now: now + 9e5 }))['board-search'].map((x) => x.id).sort(), db.posts.map((x) => x.id).sort(), `${name}: 밀려난 글`);
  }
});
test('한 글을 지우는 사이에 다른 글을 다시 보여 개수가 같아도 알아챈다', async () => {
  // [지울 글, 다시 보일 글]의 자리. 최근 글, 오래된 글, 둘 사이, 맨 끝
  for (const [gone, back] of [[20, 60], [POSTS + 50, POSTS + 90], [POSTS + 90, POSTS + 1], [POSTS + 10, POSTS + 199], [20, POSTS + 90], [POSTS + 90, 20]]) {
    const db = store(many(POSTS + 200, (i) => post(i)), many(60, (i) => talk(i, 'x'))), posts = [...db.posts], said = [...db.comments];
    posts[back].hidden = said[30].hidden = true;
    const old = again(await sync(db.api, null, { now: NOW }));
    // 관리자가 다시 보이면 valid를 0으로 적습니다(board-firebase.js의 restore, admin-firebase.js의 clearFlag).
    for (const x of [posts[back], said[30]]) Object.assign(x, { hidden: false, reports: 0, valid: 0 });
    db.posts.splice(db.posts.indexOf(posts[gone]), 1);
    db.comments.splice(db.comments.indexOf(said[40]), 1);
    db.reads = 0;
    const now = await sync(db.api, old, { now: NOW + 3e5 }), used = db.reads, search = files(now)['board-search'], name = `${gone} 지우고 ${back} 보임`;
    assert.deepEqual(search.map((x) => x.id), db.posts.map((x) => x.id).sort(), name);
    assert.deepEqual(now.comments.map((x) => x.id), db.comments.map((x) => x.id).sort(), name);
    assert.ok(used <= 90, `읽기 ${used}`);
    const next = again(now); db.reads = 0;
    assert.deepEqual(files(await sync(db.api, next, { now: NOW + 6e5 }))['board-search'].map((x) => x.id), search.map((x) => x.id), name);
    assert.ok(db.reads <= 130, `다음 확인 읽기 ${db.reads}`);
  }
});
test('다시 보이기는 늘 valid를 0으로 적는다', async () => {
  for (const name of ['board-firebase', 'admin-firebase']) assert.match(await readFile(new URL(`../site/assets/${name}.js`, import.meta.url), 'utf8'), /\{ hidden: false, reports: 0, valid: 0 \}/, name);
});
test('검색용 목록이 없으면 오래된 글을 새로 읽고, 정한 개수를 넘으면 더 읽지 않는다', async () => {
  const db = store(many(POSTS + 230, (i) => post(i)), []), full = await sync(db.api, null, { now: NOW }), made = files(full);
  assert.equal(past([made.board, made['board-talk'], undefined]).older, undefined);
  assert.equal(past([made.board, null, []]), null);
  assert.ok(same(await sync(db.api, past([made.board, made['board-talk'], undefined]), { now: NOW + 3e5 }), full));
  const lots = store(many(POSTS + OLDER + 300, (i) => post(i)), []), old = again(await sync(lots.api, null, { now: NOW }));
  assert.equal(old.older.length, OLDER);
  lots.reads = 0;
  assert.ok(same(await sync(lots.api, old, { now: NOW + 3e5 }), old));
  assert.ok(lots.reads <= 12, `읽기 ${lots.reads}`);
  const few = { ...full, older: [] };
  assert.ok(dueOlder(null) && dueOlder({ posts: [] }) && dueOlder(few));
  let runs = 0;
  for (let at = NOW; at < NOW + 10 * 864e5; at += 18e5) if (dueOlder({ older: Array(2 * OLDER).fill(0) }, at)) runs++;
  assert.equal(runs, 5, '가득 차도 이틀에 한 번');
});
test('로그인하지 않은 사람도 오래된 글을 찾고 주소로 연다', async (t) => {
  const db = store([...many(POSTS + 40, (i) => post(i)), post(3, { board: 'news', title: '소식' })], []), made = files(await sync(db.api, null, { now: NOW })), got = [];
  t.mock.method(globalThis, 'fetch', async (url) => { const name = url.match(/^data\/(.+)\.json$/)?.[1]; if (!name) return new Response(null); got.push(name); return new Response(JSON.stringify(made[name])); });
  const read = filed(), near = await read.search('news');
  assert.deepEqual([near.length, got.join()], [1, 'board'], '오래된 글이 없으면 검색용 목록을 받지 않는다');
  let last, page;
  for (let i = 0; i < POSTS / 20; i++) { page = await read.list(last, 'user'); last = page.last; assert.deepEqual([page.more, page.older], i < 4 ? [true, true] : [false, true]); }
  const all = await read.search('user');
  assert.deepEqual([all.length, all.filter((x) => x.part).length, all[0].at instanceof Date], [POSTS + 40, 40, true]);
  assert.deepEqual([(await read.get(all.at(-1).id)).part, (await read.get(all[0].id)).part, await read.get('없는 글')], [true, undefined, null]);
  assert.equal((await read.words('user')).length, POSTS + 40);
  assert.deepEqual(await read.photos({ id: 'x', photos: 2, part: true, at: new Date(0) }), ['data/board/x_0.jpg', 'data/board/x_1.jpg']);
  assert.deepEqual(got, ['board', 'board-search'], '한 번씩만 받는다');
});
test('파일을 읽은 화면은 저장소를 읽은 화면과 같은 모양이다', async (t) => {
  const a = post(1, { likes: 4, photos: 2, editedAt: new Date(NOW) }), pinned = post(9000, { pin: true, title: '고정' });
  const db = store([a, pinned, ...many(30, (i) => post(i)), post(2, { board: 'news' })], [talk(1, a.id), talk(2, a.id)]);
  const made = files(await sync(db.api, null, { now: NOW }));
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(made[url.match(/^data\/(.+)\.json$/)?.[1]] ?? '')));
  const read = filed(), first = await read.list(null, 'user'), next = await read.list(first.last, 'user');
  assert.deepEqual([first.items.length, first.more, next.items.length, next.more], [20, true, 12, false]);
  assert.ok(first.items[0].at instanceof Date && first.items[0].editedAt instanceof Date);
  assert.deepEqual((await read.pins('user')).map((x) => x.title), ['고정']);
  assert.deepEqual((await read.pins('news')), []);
  assert.deepEqual((await read.hots()).map((x) => x.id), [a.id]);
  assert.equal((await read.get(a.id)).title, '글 1');
  assert.equal(await read.get('없는 글'), null);
  assert.deepEqual([await read.count(a.id), await read.count(pinned.id), (await read.comments(a.id)).length], [2, 0, 2]);
  assert.deepEqual((await read.photos(a)).map((x) => x.split('?')[0]), [`data/board/${a.id}_0.jpg`, `data/board/${a.id}_1.jpg`]);
});
test('로그인하지 않아도 별명으로 그 사람이 쓴 글과 댓글을 모아 본다', async (t) => {
  const mine = post(3, { name: '가나' }), db = store([mine, post(9000, { name: '가나', pin: true, title: '고정' }), ...many(POSTS + 12, (i) => post(i + 10, i % 10 ? {} : { name: '가나' })), post(5, { name: '가나', hidden: true, title: '숨긴 글' })], [talk(1, mine.id, { name: '가나' }), talk(2, mine.id)]);
  const made = files(await sync(db.api, null, { now: NOW }));
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(made[url.match(/^data\/(.+)\.json$/)?.[1]] ?? '')));
  const read = filed(), one = await read.by('가나', 'posts'), two = await read.by('가나', 'posts', one.last), all = [...one.items, ...two.items];
  assert.deepEqual([one.items.length, one.more, two.more, one.items[0].id], [10, true, false, mine.id]);
  assert.ok(all.every((x) => x.name === '가나' && x.title !== '숨긴 글') && new Set(all.map((x) => x.id)).size === all.length && all.some((x) => x.title === '고정'));
  assert.deepEqual((await read.by('가나', 'comments')).items.map((x) => [x.body, x.title]), [['댓글 1', '글 3']]);
  assert.deepEqual((await read.by('없는 별명', 'posts')).items, []);
});
test('게시판 파일은 커밋하지 않고, 동기화 계정의 주소는 규칙과 같다', async () => {
  const [ignore, auto, rules, config] = await Promise.all(['../.gitignore', '../scripts/auto-data.sh', '../firebase/firestore.rules', '../channel.config.json'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  for (const path of ['board.json', 'board-talk.json', 'board-search.json', 'board/']) assert.ok(ignore.split(/\r?\n/).includes(`/site/data/${path}`), path);
  assert.ok(!auto.includes('board'));
  const id = JSON.parse(config).firebase.projectId;
  for (const mail of [robotMail(id), robotMail(id, NEWS_PC)]) assert.ok(rules.includes(`request.auth.token.email == '${mail}'`), mail);
  // 운영자로 보이는 별명을 막는 말이 화면과 규칙에서 같습니다.
  assert.equal(rules.match(/matches\('\.\*\((운영.+?)\)\.\*'\)/)[1], STAFF.source);
});
test('삭제한 지 30일이 지난 글과 댓글만 사진과 함께 완전히 지운다', async () => {
  const asked = [], sent = [];
  const api = {
    rows: async (col, where, range) => { asked.push([col, where, range]); return col === 'posts' ? [{ id: 'a', photos: 2 }, { id: 'b' }] : [{ id: 'c' }]; },
    call: async (path, { writes }) => { if (writes[0].delete.endsWith('/b')) throw new Error('board 403'); sent.push([path, ...writes.map((x) => x.delete.split('/documents/')[1])]); },
  };
  assert.equal(await purge(api, { projectId: 'demo' }, NOW), 2, '하나를 지우지 못해도 나머지는 지움');
  assert.deepEqual(sent, [[':commit', 'posts/a', 'photos/a_0', 'photos/a_1'], [':commit', 'comments/c']]);
  for (const [, where, range] of asked) { assert.deepEqual(where, { gone: true }); assert.equal(range.gone.getTime(), NOW - 30 * 864e5 - 6e4); }
});
