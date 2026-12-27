// 비상 통로 권한 시험. database.rules.json을 고쳤을 때만 실행합니다. 방법은 README의 "게시판 권한 시험하기"에 있습니다.
// Firebase 시험 저장소(auth 9099, database 9000)에서만 돕니다.
import { readFile } from 'node:fs/promises';
const NS = 'demo-spare', DB = `http://127.0.0.1:${process.env.DBPORT ?? 9000}`, AUTH = `http://127.0.0.1:${process.env.AUPORT ?? 9099}/identitytoolkit.googleapis.com/v1/accounts:`;
const post = async (url, body, headers = {}) => { const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return res.json(); };
const google = async (sub) => { const x = await post(`${AUTH}signInWithIdp?key=x`, { postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true }))}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true }); return { uid: x.localId, token: x.idToken }; };
const robotOf = async (email) => { const who = { email, password: 'only-for-emulator', returnSecureToken: true }; let x = await post(`${AUTH}signUp?key=x`, who); if (!x.idToken) x = await post(`${AUTH}signInWithPassword?key=x`, who); return { uid: x.localId, token: x.idToken }; };
const OWNER = { headers: { Authorization: 'Bearer owner' } };
const call = (who, method, path, body) => fetch(`${DB}/${path}.json?ns=${NS}${who === OWNER || !who ? '' : `&auth=${who.token}`}`, { method, ...(who === OWNER && OWNER), ...(body !== undefined && { body: JSON.stringify(body) }) });
const set = (path, x) => call(OWNER, 'PUT', path, x), NOW = { '.sv': 'timestamp' };
let n = 0, bad = 0;
const check = async (name, want, p) => { n++; const res = await p, ok = res.status < 300; if (ok !== want || (!ok && ![401, 403].includes(res.status))) { bad++; console.log(`✖ ${name}: ${res.status} ${(await res.text()).slice(0, 120)}`); } };
const yes = (name, p) => check(name, true, p), no = (name, p) => check(name, false, p);

const put = await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', ...OWNER, body: await readFile(new URL('database.rules.json', import.meta.url), 'utf8') });
if (!put.ok) throw new Error(`규칙을 읽지 못했습니다: ${await put.text()}`);
await set('', null);
const [ann, bob, boss, stranger, robot, fake] = await Promise.all([google('ann'), google('bob'), google('boss'), google('stranger'), robotOf('board-sync@yeeul-home.firebaseapp.com'), robotOf('news-pc@yeeul-home.firebaseapp.com')]);
const reset = async (more = {}) => set('', { admins: { [boss.uid]: true }, who: { [ann.uid]: 'annlee', [bob.uid]: '밥', [boss.uid]: '예을이' }, now: { open: Date.now() }, ...more });
const said = (x = {}) => ({ name: 'Ann Lee', parent: '1766700000000abcdefgh', body: '댓글', at: NOW, ...x });
const wrote = (x = {}) => ({ name: 'Ann_Lee', title: '제목', tag: '자유', body: '글', at: NOW, ...x });
// t를 함께 적어 하나를 보냅니다. p는 마지막으로 글을 쓴 때입니다.
const send = (who, k, x, { t = {}, p, uid = who.uid, more = {} } = {}) => call(who, 'PATCH', `now/box/${uid}`, { t: { at: NOW, k, ...(k.startsWith('p') ? { p: NOW } : p && { p }), ...t }, [`i/${k}`]: x, ...more });
const later = async (who, ms) => { const at = `now/box/${who.uid}/t`, t = await (await call(OWNER, 'GET', at)).json(); await set(at, { ...t, at: t.at - ms, ...(t.p && { p: t.p - ms }) }); return (await (await call(OWNER, 'GET', `${at}/p`)).json()) ?? undefined; };
const chars = (c, k) => c.repeat(k);

await reset();
console.log('비상 글쓰기');
await yes('댓글', send(ann, 'c0', said()));
await no('20초 안에 또', send(ann, 'c1', said()));
await later(ann, 21e3);
await no('쓴 자리에 또', send(ann, 'c0', said()));
await yes('20초 뒤', send(ann, 'c1', said({ replyTo: '1766700000000abcdefgh' })));
let p = await later(ann, 21e3);
await yes('글', send(ann, 'p0', wrote({ video: 'abcdefghijk' })));
p = await later(ann, 21e3);
await no('한 시간 안에 또 글', send(ann, 'p1', wrote()));
await yes('글을 쓴 뒤 댓글', send(ann, 'c2', said(), { p }));
p = await later(ann, 21e3);
await no('글 쓴 때를 지우고 댓글', send(ann, 'c3', said()));
await no('글 쓴 때를 옛날로', send(ann, 'c3', said(), { p: 1 }));
p = await later(ann, 36e5);
await yes('한 시간 뒤 글', send(ann, 'p1', wrote()));
await later(ann, 37e5);
await yes('세 번째 글', send(ann, 'p2', wrote()));
await later(ann, 37e5);
await no('네 번째 글', send(ann, 'p3', wrote()));
await yes('마지막 댓글 자리', send(ann, 'c39', said(), { p: await later(ann, 21e3) }));
await no('마흔한 번째 댓글', send(ann, 'c40', said(), { p: await later(ann, 21e3) }));
await reset();
await no('한 번에 두 개', send(ann, 'c0', said(), { more: { 'i/c1': said() } }));
await no('쓴 때(t) 없이', call(ann, 'PUT', `now/box/${ann.uid}/i/c0`, said()));
await no('쓴 때를 속여', send(ann, 'c0', said(), { t: { at: Date.now() - 1e5 } }));
await no('글의 때를 속여', send(ann, 'c0', said({ at: 1 })));
await yes('통째로 하나', call(ann, 'PUT', `now/box/${ann.uid}`, { t: { at: NOW, k: 'c0' }, i: { c0: said() } }));
await no('통째로 지우기', call(ann, 'DELETE', `now/box/${ann.uid}`));
await no('쓴 때 지우기', call(ann, 'DELETE', `now/box/${ann.uid}/t`));
p = await later(ann, 21e3);
await yes('내 댓글 지우기', call(ann, 'PATCH', `now/box/${ann.uid}`, { t: { at: NOW, k: 'd' }, 'i/c0': null }));
await no('지운 바로 뒤에 쓰기', send(ann, 'c0', said()));
await reset();
await yes('글 쓰고', send(ann, 'p0', wrote()));
p = await later(ann, 21e3);
await no('글을 지우면서 글 쓴 때도 지우기', call(ann, 'PATCH', `now/box/${ann.uid}`, { t: { at: NOW, k: 'd' }, 'i/p0': null }));
await yes('글 지우기', call(ann, 'PATCH', `now/box/${ann.uid}`, { t: { at: NOW, k: 'd', p }, 'i/p0': null }));
await later(ann, 21e3);
await no('지우고 바로 다른 글', send(ann, 'p0', wrote()));

console.log('내용');
for (const [name, k, x] of [['남의 별명', 'c0', said({ name: '밥' })], ['별명 뒤에 빈칸', 'c0', said({ name: 'Ann Lee ' })], ['운영자 표시', 'c0', said({ staff: true })], ['긴 댓글', 'c0', said({ body: chars('가', 301) })], ['빈 댓글', 'c0', said({ body: '' })], ['글 번호가 아닌 곳에 댓글', 'c0', said({ parent: '../x' })], ['댓글에 제목', 'c0', said({ title: '제목' })],
  ['글에 parent', 'p0', wrote({ parent: '1766700000000abcdefgh' })], ['긴 글', 'p0', wrote({ body: chars('가', 1001) })], ['긴 제목', 'p0', wrote({ title: chars('가', 61) })], ['공지 말머리', 'p0', wrote({ tag: '공지' })], ['영상 주소', 'p0', wrote({ video: 'https://x' })], ['사진', 'p0', wrote({ photos: 1 })], ['숫자 내용', 'p0', wrote({ body: 1 })], ['제목 없는 글', 'p0', { name: 'annlee', tag: '자유', body: '글', at: NOW }], ['이상한 자리', 'x0', said()]]) { await reset(); await no(name, send(ann, k, x)); }
await reset();
await yes('가장 긴 글', send(ann, 'p0', wrote({ body: chars('가', 1000), title: chars('가', 60) })));
await reset();
await yes('가장 긴 댓글', send(ann, 'c0', said({ body: chars('가', 300) })));

console.log('사람');
await reset();
await no('로그인하지 않고', call(null, 'PATCH', `now/box/${ann.uid}`, { t: { at: NOW, k: 'c0' }, 'i/c0': said() }));
await no('남의 자리에', send(bob, 'c0', said(), { uid: ann.uid }));
await no('회원이 아닌 사람', send(stranger, 'c0', said({ name: 'stranger' })));
await no('다른 프로그램 계정', send(fake, 'c0', said({ name: 'x' })));
await no('자동 실행이 글쓰기', send(robot, 'c0', said(), { uid: ann.uid }));
await yes('관리자', send(boss, 'c0', said({ name: '예을이' })));
await yes('관리자는 20초 제한 없음', send(boss, 'c1', said({ name: '예을이' })));
await yes('관리자 글', send(boss, 'p0', wrote({ name: '예을이' })));
await yes('관리자는 글 간격 제한 없음', send(boss, 'p9', wrote({ name: '예을이' })));
for (const [name, more, ok] of [['영구 제한', { stop: { [ann.uid]: { k: chars('a', 64), until: 0 } } }, false], ['기간 제한', { stop: { [ann.uid]: { k: chars('a', 64), until: Date.now() + 1e6 } } }, false], ['끝난 제한', { stop: { [ann.uid]: { k: chars('a', 64), until: Date.now() - 1e3 } } }, true], ['긴급 잠금', { lock: Date.now() }, false], ['닫혔을 때', { now: {} }, false], ['20분 넘게 확인하지 못했을 때', { now: { open: Date.now() - 1201e3 } }, false]]) {
  await reset(more);
  await (ok ? yes : no)(name, send(ann, 'c0', said()));
}
await reset({ lock: Date.now() });
await yes('잠금 중 관리자', send(boss, 'c0', said({ name: '예을이' })));

console.log('읽기');
await reset({ stop: {}, lock: Date.now() });
await send(boss, 'c0', said({ name: '예을이' }));
for (const [name, who, path, ok] of [['열렸는지', ann, 'now/open', 1], ['로그인하지 않고 열렸는지', null, 'now/open', 0], ['잠겼는지', ann, 'lock', 1], ['내 자리', ann, `now/box/${ann.uid}`, 1], ['남의 자리', ann, `now/box/${boss.uid}`, 0], ['모든 자리', ann, 'now/box', 0], ['내 별명', ann, `who/${ann.uid}`, 1], ['남의 별명', ann, `who/${bob.uid}`, 0], ['회원 목록', ann, 'who', 0], ['관리자인지', boss, `admins/${boss.uid}`, 1], ['관리자 목록', ann, 'admins', 0], ['숨긴 목록(회원)', ann, 'now/hide', 0], ['숨긴 목록(관리자)', boss, 'now/hide', 1], ['제한 목록(회원)', ann, 'stop', 0], ['제한 목록(관리자)', boss, 'stop', 1], ['전체', ann, '', 0], ['전체(관리자)', boss, '', 0], ['자동 실행', robot, 'now', 1], ['자동 실행이 제한 목록', robot, 'stop', 1], ['다른 프로그램 계정이 제한 목록', fake, 'stop', 0], ['다른 프로그램 계정', fake, 'now', 0]]) await (ok ? yes : no)(name, call(who, 'GET', path));

console.log('관리');
await reset();
const id = '8233300000000abcdefgh';
await yes('비상 숨김', call(boss, 'PUT', `now/hide/${id}`, NOW));
await no('회원이 숨김', call(ann, 'PUT', `now/hide/${id}`, NOW));
await no('회원이 풀기', call(ann, 'DELETE', `now/hide/${id}`));
await no('이상한 번호', call(boss, 'PUT', 'now/hide/abc', NOW));
await no('숨김에 다른 값', call(boss, 'PUT', `now/hide/${id}`, '긴 글'));
await no('자동 실행이 숨기기', call(robot, 'PUT', 'now/hide/8233300000001abcdefgh', NOW));
await yes('자동 실행이 숨김 지우기', call(robot, 'DELETE', `now/hide/${id}`));
await yes('잠금', call(boss, 'PUT', 'lock', NOW));
await no('회원이 잠금 풀기', call(ann, 'DELETE', 'lock'));
await yes('잠금 풀기', call(boss, 'DELETE', 'lock'));
await yes('제한', call(boss, 'PUT', `stop/${ann.uid}`, { k: chars('a', 64), until: 0 }));
await no('회원이 제한 풀기', call(ann, 'DELETE', `stop/${ann.uid}`));
await yes('제한 풀기', call(boss, 'DELETE', `stop/${ann.uid}`));
for (const [who, name] of [[ann, '회원'], [boss, '관리자'], [fake, '다른 프로그램 계정']]) {
  await no(`${name}이 열기`, call(who, 'PUT', 'now/open', NOW));
  await no(`${name}이 회원 목록 바꾸기`, call(who, 'PUT', `who/${who.uid}`, 'annlee'));
  await no(`${name}이 관리자 되기`, call(who, 'PUT', `admins/${who.uid}`, true));
}
await yes('자동 실행이 열기', call(robot, 'PUT', 'now/open', NOW));
await no('여는 때를 앞날로', call(robot, 'PUT', 'now/open', Date.now() + 9e9));
await yes('자동 실행이 옮기기', call(robot, 'PATCH', '', { who: { [ann.uid]: 'annlee' }, admins: { [boss.uid]: true }, 'now/n': 1, 'now/size': 10 }));
await yes('자동 실행이 닫기', call(robot, 'DELETE', 'now/open'));
await yes('탈퇴할 때 내 별명 지우기', call(ann, 'DELETE', `who/${ann.uid}`));
await reset();
await send(ann, 'c0', said());
// 글이 담기는 칸을 다른 모양으로 채우면 모두의 글을 읽지 못하게 할 수 있습니다.
for (const [name, i] of [['글자', 'x'.repeat(2000)], ['숫자', 7], ['참', true]]) await no(`글 자리를 ${name}로 채우기`, call(bob, 'PATCH', `now/box/${bob.uid}`, { t: { at: NOW, k: 'c0' }, i }));
await no('글을 글자로', send(bob, 'c0', '글자'));
await yes('자동 실행이 옮긴 글 지우기', call(robot, 'DELETE', `now/box/${ann.uid}/i/c0`));
await yes('자동 실행이 자리 비우기', call(robot, 'DELETE', `now/box/${ann.uid}`));
await no('자동 실행이 글 바꾸기', call(robot, 'PUT', `now/box/${ann.uid}/i/c0`, said()));

console.log(`${n}개 가운데 ${n - bad}개 통과`);
process.exit(bad ? 1 : 0);
