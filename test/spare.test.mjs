import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MOVE, SPAN, fair, gapOf, isDown, isTurn, merge, spare, spareOf, strip } from '../scripts/spare.mjs';
import { ROOM, ROOM_ADMIN, booth, colOf, idOf, isOpen, itemsOf } from '../site/assets/spare.js';

const T = Date.parse('2026-12-27T06:00:00Z'), DAY = 864e5;
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
// 비상 통로 흉내. 받은 요청을 log에 남깁니다.
function fake(t, tree = {}) {
  const log = [], at = (path) => path.split('/').filter(Boolean);
  const get = (path) => at(path).reduce((x, k) => x?.[k], tree) ?? null;
  const set = (path, v) => { const ks = at(path), last = ks.pop(), box = ks.reduce((x, k) => (x[k] ??= {}), tree); if (v === null) delete box[last]; else box[last] = v; };
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (to, { method, body }) => {
    const path = to.pathname.slice(1).replace(/\.json$/, ''), x = body && JSON.parse(body);
    log.push(`${method} ${path}`);
    if (tree.fail?.(method, path)) return new Response('{}', { status: 401 });
    if (method === 'GET') return new Response(JSON.stringify(get(path)));
    if (method === 'DELETE') set(path, null); else if (method === 'PUT') set(path, x); else for (const [k, v] of Object.entries(x)) set(`${path}/${k}`, v);
    return new Response('null');
  };
  return { log, tree };
}
const URL_ = 'https://x-default-rtdb.asia-southeast1.firebasedatabase.app', robot = () => spare({ databaseURL: URL_, projectId: 'p' }, async () => 'tok');
const text = (at, x = {}) => ({ name: '밥', title: '제목', tag: '자유', body: '내용', at, ...x });
// 저장소 흉내. docs에 있는 것만 읽히고, 쓴 것은 wrote에 쌓입니다. fail이 주는 글을 오류로 던집니다.
const base = (docs = {}, fail = () => '') => { const wrote = []; return { wrote, rows: async (col) => Object.keys(docs).filter((x) => x.startsWith(`${col}/`)).map((x) => ({ id: x.split('/')[1] })), item: (_, d) => d, call: async (path, body) => { const e = fail(path, body, wrote.length); if (e) throw new Error(e); if (body) { wrote.push(body.writes[0]); return {}; } return docs[path.slice(1)] ?? null; } }; };

test('비상 글의 번호는 언제 만들어도 같고, 글은 최신순, 댓글은 시각순이다', async () => {
  const [a, b, c, d] = await Promise.all([idOf('u', 'p0', T), idOf('u', 'p1', T + 1000), idOf('u', 'c0', T), idOf('u', 'c1', T + 1000)]);
  assert.equal(a, await idOf('u', 'p0', T));
  assert.ok(b < a && c < d);
  for (const x of [a, b, c, d]) assert.match(x, /^\d{13}[A-Za-z0-9]{8}$/);
  assert.deepEqual([a, c].map(colOf), ['posts', 'comments']);
  assert.notEqual(a, await idOf('v', 'p0', T));
});

test('보이는 글자가 없는 비상 글은 뺀다', async () => {
  const xs = await itemsOf('u', { i: { p0: text(T), p1: text(T, { title: '\u200b' }), p2: text(T, { body: '\u200b\u2060' }), c0: { name: '밥', body: '댓글', parent: 'x', at: T } } }, true);
  assert.deepEqual(xs.map((x) => [x.k, x.col, x.staff]), [['p0', 'posts', true], ['c0', 'comments', true]]);
  assert.deepEqual(await itemsOf('u', null), []);
});

test('비상 글이 많으면 하루에 내보낼 수 있는 양 안에서 띄엄띄엄 받는다', () => {
  assert.ok(isTurn(0, 3e5, T) && isTurn(SPAN / 288, 3e5, T));
  const size = SPAN / 48, turns = Array.from({ length: 288 }, (_, i) => isTurn(size, 3e5, T + i * 3e5)).filter(Boolean).length;
  assert.equal(gapOf(size), DAY / 48);
  assert.ok(turns >= 47 && turns <= 49, `${turns}번`);
});

test('한도 초과와 서버 오류만 저장소가 쉬는 것으로 본다', () => {
  for (const x of ['board 429', 'board 503', 'The operation was aborted due to timeout', 'fetch failed']) assert.ok(isDown(new Error(x)), x);
  for (const x of ['board 400', 'board 401', 'board 403', 'board 404']) assert.ok(!isDown(new Error(x)), x);
});

test('옮기는 차례는 사람마다 돌아가고 글이 댓글보다 먼저다', () => {
  const x = (uid, col, at) => ({ uid, col, at }), list = fair([x('a', 'posts', 1), x('a', 'posts', 2), x('a', 'comments', 0), x('b', 'comments', 5), x('c', 'posts', 9)]);
  assert.deepEqual(list.map((y) => y.uid + y.at), ['a1', 'c9', 'b5', 'a2', 'a0']);
});

test('홈페이지 파일에 비상 글을 넣고 뺀다. 회원의 식별 번호는 넣지 않는다', async () => {
  const old = { posts: [{ id: await idOf('z', 'p0', T - 1e6), board: 'user', title: '있던 글' }, { id: 'n', board: 'news', title: '소식' }], comments: [] };
  const items = await itemsOf('secret-uid', { i: { p0: text(T), c0: { name: '밥', body: '댓글', parent: old.posts[0].id, at: T } } }), now = merge(old, items);
  assert.deepEqual(now.posts.map((x) => x.title), ['제목', '있던 글', '소식']);
  assert.ok(!JSON.stringify(now).includes('secret-uid'));
  assert.equal(now.posts[0].at, new Date(T).toISOString());
  assert.equal(spareOf(now).length, 2);
  assert.deepEqual(strip(now), old);
  // 자리가 모자라면 새 글부터 넣습니다. 비상 통로의 때는 숫자, 파일의 때는 글자입니다.
  const many = Array.from({ length: 120 }, (_, i) => ({ id: `n${i}`, board: 'user', title: `${i}`, at: i % 2 ? T + i * 1000 : new Date(T + i * 1000).toISOString() }));
  assert.deepEqual(merge({ posts: [], comments: [] }, many).posts.map((x) => Number(x.title)).sort((a, b) => a - b)[0], 20);
  // 저장소로 이미 옮긴 글은 두 번 넣지 않습니다.
  assert.equal(merge({ posts: [{ id: items[0].id, board: 'user' }], comments: [] }, items).posts.length, 1);
});

test('자리가 있으면 쓰고, 다 찼거나 사진이 있거나 한 시간이 안 지났으면 알린다', async (t) => {
  const now = Date.now(), { tree, log } = fake(t, { now: { open: now, box: {} } }), ask = async (method, path, body) => { const res = await fetch(new URL(`${URL_}/${path}.json`), { method, body: body && JSON.stringify(body) }); if (!res.ok) throw new Error(`spare ${res.status}`); return res.json(); };
  const me = booth(ask, { uid: 'u', name: '밥', admin: false });
  await assert.rejects(me.add({ title: '제목', tag: '자유', body: '내용', photos: [1] }), { message: 'noPhoto' });
  assert.deepEqual(log, []);
  await me.add({ title: '제목', tag: '자유', body: '내용' });
  assert.deepEqual(Object.keys(tree.now.box.u.i), ['p0']);
  tree.now.box.u = { t: { at: now, k: 'p0', p: now }, i: { p0: text(now) } };
  await assert.rejects(me.add({ title: '제목', tag: '자유', body: '내용' }), { message: 'gap' });
  tree.now.box.u = { t: { at: now, k: 'p2', p: now - 4e6 }, i: Object.fromEntries(Array.from({ length: ROOM.p }, (_, i) => [`p${i}`, text(now)])) };
  await assert.rejects(me.add({ title: '제목', tag: '자유', body: '내용' }), { message: 'full' });
  await booth(ask, { uid: 'u', name: '밥', admin: true }).add({ title: '제목', tag: '자유', body: '내용' });
  // 다른 탭에서 지운 자리에 새 글이 들어왔으면 지우지 않습니다.
  tree.now.box.u = { t: { at: now, k: 'p0', p: now - 4e6 }, i: { p0: text(now) } };
  await me.look();
  const [first] = me.mine();
  tree.now.box.u.i.p0 = text(now + 1);
  await assert.rejects(me.remove(first), { message: 'moved' });
  assert.equal(tree.now.box.u.i.p0.at, now + 1);
  const [second] = me.mine();
  await me.remove(second);
  assert.ok(!tree.now.box.u.i.p0 && me.dropped(second.id) && !me.dropped(first.id));
  tree.now.box.u = { t: { at: now, k: 'p0' }, i: { p0: text(now) } };
  await me.look();
  Object.assign(tree, { fail: (method) => method === 'PATCH' });
  tree.now.open = null;
  await assert.rejects(me.remove(me.mine()[0]), { message: 'moved' });
  Object.assign(tree, { fail: null });
  tree.now.open = now;
  // 규칙이 막았을 때 까닭을 나눕니다.
  tree.fail = (method) => method === 'PATCH';
  const comment = () => me.add({ parent: 'x', body: '댓글' });
  await assert.rejects(comment(), { message: 'spare' });
  tree.now.open = now - 2e6; // 자동 실행이 멈춰 저절로 닫힌 때
  await assert.rejects(comment(), { message: 'closed' });
  assert.deepEqual([now, now - 2e6, null].map(isOpen), [true, false, false]);
  tree.now.open = now;
  tree.lock = now;
  await assert.rejects(comment(), { message: 'locked' });
  tree.now.open = null;
  await assert.rejects(comment(), { message: 'back' });
});

test('이용이 제한된 사람의 비상 글은 받지 않고, 받을 차례가 아니면 읽지 않는다', async (t) => {
  const { log, tree } = fake(t, { stop: { a: { k: 'x', until: 0 }, b: { k: 'x', until: T + 1 }, c: { k: 'x', until: T - 1 } }, now: { hide: { h: 1 }, box: Object.fromEntries(['a', 'b', 'c', 'd'].map((u) => [u, { i: { p0: text(T) } }])) } });
  const state = await robot().read({ now: T });
  assert.deepEqual(state.items.map((x) => x.uid), ['c', 'd']);
  assert.deepEqual(state.hide, ['h']);
  tree.now.size = SPAN;
  log.length = 0;
  assert.equal((await robot().read({ now: T - (T % DAY) + 6e5 })).items, null);
  assert.ok(!log.includes('GET now/box'));
});

test('비상 글을 저장소로 옮기고 지운다. 저장소가 다시 멈추면 남겨 둔다', async (t) => {
  const boxes = () => ({ a: { i: { p0: text(T), c0: { name: 'x', body: '댓글', parent: 'P', replyTo: 'C', at: T } } }, gone: { i: { p0: text(T) } }, old: { i: { p0: text(T - 5 * DAY) } } });
  const docs = { 'users/a': { name: '새 별명', days: 40 }, 'users/old': { name: '옛' }, 'posts/P': { uid: 'owner' }, 'comments/C': { uid: 'other', parent: 'P' } };
  const { tree } = fake(t, { now: { box: boxes() } }), api = base(docs), it = robot();
  const done = await it.settle(api, await it.read({ now: T }), new Set(), T);
  assert.deepEqual([done.moved.posts.length, done.moved.comments.length, done.left.length, done.lost], [1, 1, 0, 2]);
  assert.deepEqual(tree.now.box, {});
  const [post, talk] = api.wrote.map((x) => x.update.fields);
  assert.deepEqual([post.name.stringValue, post.lv.integerValue, post.uid.stringValue, post.createdAt.timestampValue], ['새 별명', '3', 'a', new Date(T).toISOString()]);
  assert.deepEqual(talk.to.arrayValue.values.map((x) => x.stringValue), ['owner', 'other']);
  assert.ok(!JSON.stringify(done.moved).includes('"uid"') && api.wrote.every((x) => x.currentDocument.exists === false));
  // 이미 옮긴 것(409)은 다시 쓰지 않고 지웁니다. 저장소가 멈추면(429) 그대로 둡니다.
  tree.now.box = { a: boxes().a };
  assert.equal((await it.settle(base(docs, (p) => p === ':commit' && 'board 409'), await it.read({ now: T }), new Set(), T)).left.length, 0);
  tree.now.box = { a: boxes().a };
  const stopped = await it.settle(base(docs, (p) => p === ':commit' && 'board 429'), await it.read({ now: T }), new Set(), T);
  assert.equal(stopped.left.length, 2);
  assert.equal(Object.keys(tree.now.box.a.i).length, 2);
  // 옮기는 사이에 다시 열렸으면 새 글이 있을 수 있어 자리를 비우지 않습니다.
  tree.now.box = { a: { i: { p0: text(T) } } };
  const state = await it.read({ now: T });
  tree.now.box.a.i.c5 = { name: 'x', body: '막 들어온 것', parent: 'P', at: T };
  tree.now.open = T;
  await it.settle(base(docs), state, new Set(), T);
  assert.deepEqual(Object.keys(tree.now.box.a.i), ['c5']);
});

test('한 번에 정한 수만 옮기고, 비상 글에 단 댓글은 그 글을 옮긴 뒤에 옮긴다', async (t) => {
  const parent = await idOf('u0', 'p0', T), box = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`u${i}`, { i: { p0: text(T) } }]));
  box.u0.i.c0 = { name: '밥', body: '내 글에', parent, at: T };
  const { tree } = fake(t, { now: { box } }), it = robot(), docs = Object.fromEntries(Object.keys(box).map((u) => [`users/${u}`, { name: u }]));
  const first = await it.settle(base(docs), await it.read({ now: T }), new Set([parent]), T);
  assert.ok(!first.moved.posts.some((x) => x.id === parent)); // 숨긴 글도 옮기지만 파일에는 넣지 않습니다.
  assert.deepEqual([first.left.length, 13 - MOVE, first.moved.comments.length], [3, 3, 0]);
  const again = await it.settle(base({ ...docs, [`posts/${parent}`]: { uid: 'u0' } }), await it.read({ now: T }), new Set(), T);
  assert.deepEqual([again.moved.comments.length, again.left.length], [1, 0]);
  assert.equal(new Set([...first.moved.posts, ...again.moved.posts].map((x) => x.id)).size, first.moved.posts.length + again.moved.posts.length);
  assert.deepEqual(tree.now.box, {});
});

test('비상 숨김은 저장소에 옮긴 뒤 지우고, 아직 옮기지 않은 글의 것은 남긴다', async (t) => {
  const { tree } = fake(t, { now: { hide: { '8201663599999abcdefgh': 1, '1798336000000abcdefgh': 1, '1798336000001abcdefgh': 1 } } }), api = base();
  assert.deepEqual(await robot().hide(api, { hide: Object.keys(tree.now.hide) }, [{ id: '1798336000001abcdefgh' }]), ['8201663599999abcdefgh', '1798336000000abcdefgh']);
  assert.deepEqual(Object.keys(tree.now.hide), ['1798336000001abcdefgh']);
  assert.deepEqual(api.wrote.map((x) => x.update.name.split('/').at(-2)), ['posts', 'comments']);
  assert.ok(api.wrote.every((x) => x.updateMask.fieldPaths.join() === 'hidden' && x.update.fields.hidden.booleanValue === true));
});

test('저장소가 거절한 글은 까닭을 알 때만 지운다', async (t) => {
  const docs = { 'users/a': { name: 'a', key: 'ka' }, 'users/b': { name: 'b', key: 'kb' }, 'admins/a': {} }, both = () => ({ a: { i: { p0: text(T) } }, b: { i: { p0: text(T + 1) } } });
  const { tree } = fake(t, { now: { box: both() } }), it = robot(), go = async (api) => it.settle(api, await it.read({ now: T + 2 }), new Set(), T + 2), who = (body) => body?.writes[0].update.fields.uid.stringValue;
  // 하나도 옮겨지지 않으면 저장소 규칙이 맞지 않는 것일 수 있어 그대로 둡니다. 파일에는 넣지 않습니다.
  for (const fail of [(p) => p === ':commit' && 'board 403', (p) => p.startsWith('/users/') && 'board 403']) {
    const out = await go(base(docs, fail));
    assert.deepEqual([out.moved.posts.length, out.lost, Object.keys(tree.now.box)], [0, 0, ['a', 'b']]);
  }
  const all = await go(base(docs, (p) => p === ':commit' && 'board 403'));
  assert.deepEqual([all.left.length, all.wait.length], [0, 2]); // 파일에는 없어도 비상 숨김은 기다려야 합니다.
  // 다른 글이 옮겨져도 까닭을 모르면 하루 동안 다시 해 봅니다. 관리자 표시는 지금 관리자로 정합니다.
  const api = base(docs, (p, body) => who(body) === 'b' && 'board 403'), out = await go(api);
  assert.deepEqual([out.moved.posts.length, out.lost, Object.keys(tree.now.box)], [1, 0, ['b']]);
  tree.now.box = { a: both().a, b: { i: { p0: text(T - DAY - 1) } } };
  assert.equal((await go(base(docs, (p, body) => who(body) === 'b' && 'board 403'))).lost, 1);
  assert.deepEqual(tree.now.box, {});
  assert.equal(api.wrote[0].update.fields.staff.booleanValue, true);
  // 이용이 제한된 사람의 글은 바로 지웁니다.
  tree.now.box = { b: both().b };
  assert.equal((await go(base({ ...docs, 'bans/kb': { name: 'b' } }, (p) => p === ':commit' && 'board 403'))).lost, 1);
  assert.deepEqual(tree.now.box, {});
  // 옮기는 사이에 별명을 바꿨으면 새 별명으로 다시 합니다.
  tree.now.box = { b: both().b };
  const live = { ...docs }, late = base(live, (p, body) => { if (body && body.writes[0].update.fields.name.stringValue === 'b') { live['users/b'] = { name: '새 별명', key: 'kb' }; return 'board 403'; } return ''; });
  assert.equal((await go(late)).moved.posts[0].name, '새 별명');
  // 관리자를 그만뒀을 때도 다시 합니다.
  tree.now.box = { a: both().a };
  const team = { ...docs }, gone = base(team, (p, body) => { if (body && body.writes[0].update.fields.staff.booleanValue) { delete team['admins/a']; return 'board 403'; } return ''; });
  gone.rows = async () => ('admins/a' in team ? [{ id: 'a' }] : []);
  assert.equal((await go(gone)).moved.posts[0].staff, false);
});

test('답글은 윗댓글을 옮긴 뒤에 옮기고, 거절된 비상 숨김은 다른 숨김을 막지 않는다', async (t) => {
  const above = await idOf('b', 'c1', T + 5), docs = { 'users/a': { name: 'a' }, 'users/b': { name: 'b' }, 'posts/P': { uid: 'o' } }, said = (at, x) => ({ name: 'x', body: '댓글', parent: 'P', at, ...x });
  const { tree } = fake(t, { now: { box: { a: { i: { c0: said(T + 9, { replyTo: above }) } }, b: { i: { c0: said(T), c1: said(T + 5) } } } } }), it = robot();
  const first = await it.settle(base(docs), await it.read({ now: T + 10 }), new Set(), T + 10);
  assert.deepEqual([first.moved.comments.length, first.left.map((x) => x.uid)], [2, ['a']]);
  const api = base({ ...docs, [`comments/${above}`]: { uid: 'b', parent: 'P' } });
  await it.settle(api, await it.read({ now: T + 10 }), new Set(), T + 10);
  assert.equal(api.wrote[0].update.fields.replyTo.stringValue, above);
  tree.now.hide = { '1798336000000abcdefgh': T, '1798336000001abcdefgh': T - 5 * DAY, '1798336000002abcdefgh': T };
  tree.now.hide['1798336000003abcdefgh'] = T - 5 * DAY; // 거절됐는데 저장소에 아직 보이는 글
  const mine = base({ 'comments/1798336000003abcdefgh': {} }, (p, body) => body && !body.writes[0].update.name.includes('0002') && 'board 403');
  assert.deepEqual(await it.hide(mine, { hide: Object.keys(tree.now.hide), hideAt: { ...tree.now.hide } }, [], new Set(), T), ['1798336000001abcdefgh', '1798336000002abcdefgh']);
  assert.deepEqual(Object.keys(tree.now.hide), ['1798336000000abcdefgh', '1798336000003abcdefgh']);
  // 홈페이지에 아직 보이는 글은 저장소에서 숨기되, 파일에서 빠질 때까지 비상 숨김도 남겨 둡니다.
  const shown = base();
  assert.deepEqual(await it.hide(shown, { hide: ['1798336000000abcdefgh'], hideAt: {} }, [], new Set(['1798336000000abcdefgh']), T), []);
  assert.deepEqual([shown.wrote.length, Object.keys(tree.now.hide).length], [1, 2]);
});

test('한 사람의 자리가 잘못돼도 다른 사람의 비상 글은 받는다. 그만둔 관리자는 비상 통로에서도 뺀다', async (t) => {
  const { tree, log } = fake(t, { admins: { x: true, y: true }, now: { box: { a: { i: '글자' }, b: { i: { p0: text(T) } } } } }), it = robot(), state = await it.read({ now: T });
  assert.deepEqual(state.items.map((x) => x.uid), ['b']);
  await it.staff(base({ 'admins/x': {} }), state.admins);
  assert.deepEqual(tree.admins, { x: true });
  log.length = 0;
  await it.staff(base({ 'admins/x': {} }), ['x']);
  assert.deepEqual(log, []);
});

test('비상 통로의 수가 규칙, 화면 글과 같다', async () => {
  const [rules, main, words] = await Promise.all(['firebase/database.rules.json', 'firebase/firestore.rules', '문구/10-게시판.md'].map(read));
  const slot = (s) => new RegExp(rules.match(new RegExp(s))[1]);
  const [all, staff] = [slot(String.raw`\$k\.matches\(/(\^\(p\[0-2\][^/]+)/\)`), slot(String.raw`\$k\.matches\(/(\^\(p\[0-9\][^/]+)/\)`)];
  for (const [re, { p, c }] of [[all, ROOM], [staff, ROOM_ADMIN]]) for (const [k, n] of [['p', p], ['c', c]]) assert.ok(re.test(`${k}${n - 1}`) && !re.test(`${k}${n}`), `${k}${n}`);
  assert.equal(words.match(new RegExp(`글은? ${ROOM.p}개, 댓글은? ${ROOM.c}개`, 'g'))?.length, 2);
  assert.ok(main.includes("request.time - duration.value(4, 'd')"));
  const tags = (await read('firebase/firestore.rules')).match(/function okTag[^\n]*\n?[^\n]*/)[0].match(/'[^']+'/g).filter((x) => /[가-힣]/.test(x));
  assert.deepEqual([...rules.matchAll(/newData\.val\(\) === ('[가-힣·]+')/g)].map((x) => x[1]), tags);
});
