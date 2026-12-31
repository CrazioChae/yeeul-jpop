// 게시판 권한 규칙 시험. 규칙을 고쳤을 때만 실행합니다. 방법은 README의 "게시판 권한 시험하기"에 있습니다.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const req = createRequire(pathToFileURL(join(process.cwd(), 'x.js')));
const { initializeTestEnvironment, assertFails, assertSucceeds } = req('@firebase/rules-unit-testing');
const F = req('firebase/firestore');

const env = await initializeTestEnvironment({ projectId: 'demo-yeeul', firestore: { host: '127.0.0.1', port: 8080, rules: await readFile(new URL('firestore.rules', import.meta.url), 'utf8') } });
await env.clearFirestore();
// 탈퇴했다가 다시 로그인하면 계정 번호는 새로 생기고 Google 번호는 같습니다. 시험에서는 "이름~2"가 다시 로그인한 계정입니다.
const gid = (uid) => `g-${uid.split('~')[0]}`, leftId = (uid) => createHash('sha256').update(gid(uid)).digest('hex');
const as = (uid, provider = 'google.com') => env.authenticatedContext(uid, { firebase: { sign_in_provider: provider, identities: { 'google.com': [gid(uid)] } } }).firestore();
const raw = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));
const now = F.serverTimestamp, old = () => F.Timestamp.fromMillis(Date.now() - 6e4);
const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'a');
const pid = (t = Date.now()) => `${9999999999999 - t}${rand()}`, cid = (t = Date.now()) => `${t}${rand()}`;
const rest = (uid) => raw((db) => F.updateDoc(F.doc(db, 'users', uid), { lastAt: old(), postAt: F.deleteField(), pDay: F.deleteField(), pN: F.deleteField(), cDay: F.deleteField(), cN: F.deleteField() }));
let bad = 0, n = 0;
const check = async (name, p) => { n++; try { await p; } catch (e) { bad++; console.log(`✖ ${name}: ${e.message.slice(0, 200)}`); } };
const yes = (name, p) => check(name, assertSucceeds(p)), no = (name, p) => check(name, assertFails(p));

await raw(async (db) => {
  await F.setDoc(F.doc(db, 'admins', 'boss'), {});
  for (const u of ['boss', 'ann', 'bob', 'cat', 'dan', 'ban']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() });
  await F.setDoc(F.doc(db, 'bans', leftId('ban')), { at: old() });
});
// 회원 기록에 함께 적는 것(site/assets/limit.js). 지금 기록을 보고 오늘 몇 번째인지 셉니다.
const dayNow = Math.floor((Date.now() + 324e5) / 864e5);
const userOf = async (uid) => { let x; await raw(async (db) => { x = (await F.getDoc(F.doc(db, 'users', uid))).data(); }); return x ?? {}; };
// 경험치(xp)는 지금 기록에 이번에 얻는 만큼을 더합니다. 출석 8, 그날 첫 글 3, 댓글 두 개까지 1, 처음 누르는 좋아요 두 번까지 1입니다.
const xpNow = (u) => u.xp ?? (u.days ?? 0) * 8, nth = (u, d, k) => (u[d] === dayNow ? (u[k] ?? 0) + 1 : 1);
const userMark = async (uid, lastId, x = {}) => {
  const u = await userOf(uid), post = lastId.startsWith('posts_'), talk = lastId.startsWith('comments_'), pN = nth(u, 'pDay', 'pN'), cN = nth(u, 'cDay', 'cN');
  return { lastAt: now(), lastId, wDay: dayNow, wN: nth(u, 'wDay', 'wN'), ...(post && { postAt: now(), pDay: dayNow, pN }), ...(talk && { cDay: dayNow, cN }), xp: xpNow(u) + (post && pN <= 1 ? 3 : talk && cN <= 2 ? 1 : 0), ...x };
};
const likeMark = async (uid, likeId, x = {}) => { const u = await userOf(uid), lN = nth(u, 'lDay', 'lN'); return { likeAt: now(), likeId, lDay: dayNow, lN, xp: xpNow(u) + (lN <= 2 ? 1 : 0), ...x }; };
// 좋아요 기록을 어제 바꾼 것으로 고칩니다.
const likedYesterday = (uid, id) => raw((db) => F.updateDoc(F.doc(db, 'likes', `${id}_${uid}`), { day: dayNow - 1 }));
const write = async (uid, x = {}, { id, stamp = true, provider, more = {} } = {}) => {
  const db = as(uid, provider), b = F.writeBatch(db), col = x.parent ? 'comments' : 'posts';
  id ??= x.parent ? cid() : pid();
  const doc = { uid, name: uid, staff: uid === 'boss', ...(x.parent ? {} : { board: 'user', title: '제목', tag: '자유' }), body: '글', createdAt: now(), hidden: false, reports: 0, ...x };
  if (doc.board === undefined) delete doc.board;
  b.set(F.doc(db, col, id), doc);
  if (stamp) b.update(F.doc(db, 'users', uid), await userMark(uid, `${col}_${id}`, more));
  return b.commit();
};
const report = async (uid, col, id, reports, hidden, doc = true, { valid = reports, stamp = true, more = {} } = {}) => {
  const db = as(uid), b = F.writeBatch(db), u = await userOf(uid);
  if (stamp) b.update(F.doc(db, 'users', uid), { reportAt: now(), reportId: `${col}_${id}_${uid}`, rDay: dayNow, rN: u.rDay === dayNow ? u.rN + 1 : 1, ...more });
  if (doc) b.set(F.doc(db, 'reports', `${col}_${id}_${uid}`), { col, target: id, uid, createdAt: now() });
  b.update(F.doc(db, col, id), { reports, hidden, ...(valid !== null && { valid }) });
  return b.commit();
};
const keyOf = (name) => name.replace(/[ _/]/g, '').toLowerCase();
const join_ = (uid, name, { user = uid, provider, key = keyOf(name), owner = uid, gkey = leftId(uid), joined = {} } = {}) => {
  const db = as(uid, provider), b = F.writeBatch(db);
  b.set(F.doc(db, 'users', user), { name, ...(gkey && { key: gkey }), joinedAt: now(), lastAt: now() });
  if (key) b.set(F.doc(db, 'names', key), { uid: owner });
  if (joined) b.set(F.doc(db, 'joins', leftId(uid)), { at: now(), ...joined });
  return b.commit();
};
// 삭제(site/assets/sweep.js). 지우지 않고 숨긴 뒤 삭제한 때를 적습니다.
const bin = (db, col, id, goneBy, x = {}) => F.updateDoc(F.doc(db, col, id), { hidden: true, gone: true, goneAt: now(), goneBy, ...x });
// 같은 사람이 며칠 전에 가입한 것으로 바꿉니다.
const joinedAgo = (uid, days) => raw((db) => F.setDoc(F.doc(db, 'joins', leftId(uid)), { at: F.Timestamp.fromMillis(Date.now() - days * 864e5) }));
const leave = (uid, name, { user = true, key = true, left = user, id = leftId(uid), x = {} } = {}) => {
  const db = as(uid), b = F.writeBatch(db);
  if (user) b.delete(F.doc(db, 'users', uid));
  if (key) b.delete(F.doc(db, 'names', keyOf(name)));
  if (left) b.set(F.doc(db, 'left', id), { at: now(), name, uid, ...x });
  return b.commit();
};

// 가입
await yes('가입', join_('eve', '이브 1'));
for (const name of ['운영자', '예 을 이', 'YeEul', '관_리자', '채널주', '공식 계정', '스태프', '스탭', '매니저', '제이팝듣는', '運営', '管理者', '公式', 'Official', 'STAFF', 'a', '열두자를넘는아주아주긴별명', '<b>x</b>', ' 앞칸']) await no(`별명 ${name}`, join_('new', name));
await no('남의 이름으로 가입', join_('new', '제드', { user: 'zed' }));
await no('제한된 사람 재가입', (async () => { await raw((db) => F.deleteDoc(F.doc(db, 'users', 'ban'))); await join_('ban', '다시'); })());
await no('이메일 가입자', join_('pw', '비번', { provider: 'password' }));
await no('별명 바꾸기', F.updateDoc(F.doc(as('ann'), 'users', 'ann'), { name: '운영자' }));
// 별명은 한 사람만
await yes('영문 별명', join_('fay', 'Fay_Song'));
for (const name of ['이브 1', '이브1', '이_브1', 'fay song', 'FAYSONG']) await no(`겹치는 별명 ${name}`, join_('gus', name));
await no('별명을 맡지 않고 가입', join_('gus', '거스', { key: null }));
await no('다른 별명을 맡고 가입', join_('gus', '거스', { key: '구스' }));
await no('별명을 남의 것으로 맡기', join_('gus', '거스', { owner: 'eve' }));
await no('가입하지 않고 별명만 맡기', F.setDoc(F.doc(as('gus'), 'names', '거스'), { uid: 'gus' }));
await no('별명을 하나 더 맡기', F.setDoc(F.doc(as('eve'), 'names', '거스'), { uid: 'eve' }));
await no('남의 별명 빼앗기', F.setDoc(F.doc(as('gus'), 'names', '이브1'), { uid: 'gus' }));
await yes('전에 가입한 사람이 자기 별명 맡기', F.setDoc(F.doc(as('cat'), 'names', 'cat'), { uid: 'cat' }));
await yes('별명을 쓰고 있는지 보기', F.getDoc(F.doc(as('gus'), 'names', '이브1')));
await no('별명 전체 목록', F.getDocs(F.query(F.collection(as('gus'), 'names'), F.limit(10))));
await no('로그인 없이 별명 보기', F.getDoc(F.doc(env.unauthenticatedContext().firestore(), 'names', '이브1')));
await no('남의 별명 풀기', F.deleteDoc(F.doc(as('gus'), 'names', '이브1')));
await no('가입한 채로 별명 풀기', leave('eve', '이브 1', { user: false }));
await no('별명을 두고 탈퇴', leave('eve', '이브 1', { key: false }));
await no('기록 없이 탈퇴', leave('eve', '이브 1', { left: false }));
await no('다른 사람 기록으로 탈퇴', leave('eve', '이브 1', { id: leftId('gus') }));
await no('탈퇴한 때 속이기', leave('eve', '이브 1', { x: { at: old() } }));
await no('탈퇴하지 않고 기록 만들기', F.setDoc(F.doc(as('eve'), 'left', leftId('eve')), { at: now() }));
await no('계정 번호를 빼고 탈퇴', (() => { const db = as('eve'), b = F.writeBatch(db); b.delete(F.doc(db, 'users', 'eve')); b.delete(F.doc(db, 'names', '이브1')); b.set(F.doc(db, 'left', leftId('eve')), { at: now(), name: '이브 1' }); return b.commit(); })());
await no('남의 계정 번호로 탈퇴', leave('eve', '이브 1', { x: { uid: 'gus' } }));
await yes('탈퇴', leave('eve', '이브 1'));
await joinedAgo('eve', 30);
await no('탈퇴하자마자 다시 가입', join_('eve~2', '이브둘'));
await yes('내 탈퇴 기록 보기', F.getDoc(F.doc(as('eve~2'), 'left', leftId('eve'))));
await no('남의 탈퇴 기록 보기', F.getDoc(F.doc(as('gus'), 'left', leftId('eve'))));
await no('7일 전에 기록 지우기', F.deleteDoc(F.doc(as('eve~2'), 'left', leftId('eve'))));
const leftAgo = (days) => raw((db) => F.setDoc(F.doc(db, 'left', leftId('eve')), { at: F.Timestamp.fromMillis(Date.now() - days * 864e5) }));
await leftAgo(6.9);
await no('6.9일 뒤 가입', join_('eve~2', '이브둘'));
await leftAgo(7.01);
await yes('7일 뒤 가입', join_('eve~2', '이브둘'));
await no('일반 이용자가 탈퇴 기록 목록 보기', F.getDocs(F.query(F.collection(as('gus'), 'left'), F.limit(100))));
await yes('관리자가 지난 탈퇴 기록 찾기', F.getDocs(F.query(F.collection(as('boss'), 'left'), F.where('at', '<', F.Timestamp.fromMillis(Date.now() - 7 * 864e5)), F.limit(100))));
await yes('관리자가 지난 탈퇴 기록 지우기', F.deleteDoc(F.doc(as('boss'), 'left', leftId('eve'))));
// 계정 번호가 있는 기록은 30일 보관합니다. 그동안 관리자가 번호로 찾아 블랙으로 등록하고, 다시 가입한 사람이 또 탈퇴하면 덮어씁니다.
{
  const ref = (by) => F.doc(as(by), 'left', leftId('eve')), ago = (days) => raw((db) => F.setDoc(F.doc(db, 'left', leftId('eve')), { at: F.Timestamp.fromMillis(Date.now() - days * 864e5), name: '이브 1', uid: 'eve' }));
  const find = (by) => F.getDocs(F.query(F.collection(as(by), 'left'), F.where('uid', '==', 'eve'), F.limit(1)));
  await ago(8); await yes('관리자가 계정 번호로 탈퇴 기록 찾기', find('boss')); await no('회원이 계정 번호로 탈퇴 기록 찾기', find('gus'));
  await no('8일 된 기록 본인이 지우기', F.deleteDoc(ref('eve~2'))); await no('8일 된 기록 관리자가 지우기', F.deleteDoc(ref('boss')));
  await yes('관리자가 남이 관리자인지 보기', F.getDoc(F.doc(as('boss'), 'admins', 'ann'))); await no('회원이 남이 관리자인지 보기', F.getDoc(F.doc(as('cat'), 'admins', 'boss')));
  await yes('다시 가입한 뒤 또 탈퇴', leave('eve~2', '이브둘'));
  await ago(30.01); await yes('30일 지난 기록 지우기', F.deleteDoc(ref('boss')));
  // 별명을 누르면 나오는 창: 남의 글은 보이는 것만, 숨긴 것과 삭제한 것은 관리자만 봅니다.
  const list = (by, col, off) => F.getDocs(F.query(F.collection(as(by), col), F.where('uid', '==', 'ann'), F.where('hidden', '==', off), F.orderBy(F.documentId(), col === 'posts' ? 'asc' : 'desc'), F.limit(10)));
  for (const col of ['posts', 'comments']) { await yes(`남이 쓴 ${col} 보기`, list('cat', col, false)); await no(`남이 삭제한 ${col} 보기`, list('cat', col, true)); await yes(`관리자가 삭제한 ${col} 보기`, list('boss', col, true)); }
}
// 같은 Google 계정은 탈퇴하지 않았어도 7일에 한 번만 가입합니다.
{
  const mine = (uid, who = uid) => F.doc(as(uid), 'joins', leftId(who)), days7 = F.Timestamp.fromMillis(Date.now() - 7 * 864e5);
  await yes('처음 가입', join_('jin', '진이'));
  await no('바로 다시 가입', join_('jin~2', '진이둘'));
  await no('기록을 적지 않고 다시 가입', join_('jin~2', '진이둘', { joined: null }));
  await no('기록 없이 처음 가입', join_('jon', '존이', { joined: null }));
  await no('가입한 때를 속이기', join_('jon', '존이', { joined: { at: old() } }));
  await no('가입 기록에 다른 칸', join_('jon', '존이', { joined: { uid: 'jon' } }));
  await no('기록만 새로 적기', F.setDoc(mine('jin~2', 'jin'), { at: now() }));
  await no('기록 일찍 지우기', F.deleteDoc(mine('jin~2', 'jin')));
  await yes('내 가입 기록 보기', F.getDoc(mine('jin~2', 'jin')));
  await no('남의 가입 기록 보기', F.getDoc(mine('jon', 'jin')));
  await no('남의 가입 기록 적기', F.setDoc(mine('jon', 'jul'), { at: now() }));
  await no('일반 이용자가 가입 기록 목록 보기', F.getDocs(F.query(F.collection(as('jon'), 'joins'), F.limit(10))));
  await joinedAgo('jin', 6.9);
  await no('6.9일 뒤 다시 가입', join_('jin~2', '진이둘'));
  await joinedAgo('jin', 7.01);
  await yes('7일 뒤 다시 가입', join_('jin~2', '진이둘'));
  await joinedAgo('jin', 8);
  await yes('지난 기록 스스로 지우기', F.deleteDoc(mine('jin~2', 'jin')));
  await joinedAgo('jin', 8);
  await yes('관리자가 지난 가입 기록 찾기', F.getDocs(F.query(F.collection(as('boss'), 'joins'), F.where('at', '<', days7), F.limit(100))));
  await yes('관리자가 지난 가입 기록 지우기', F.deleteDoc(F.doc(as('boss'), 'joins', leftId('jin'))));
}
await yes('탈퇴한 사람의 별명 쓰기', join_('gus', '이브1'));
await no('남의 회원 정보 보기', F.getDoc(F.doc(as('ann'), 'users', 'bob')));

// 글쓰기
const p1 = pid();
await yes('글쓰기', write('ann', {}, { id: p1 }));
await rest('ann');
await no('11분 뒤의 번호로 글 맨 위에 올리기', write('ann', {}, { id: pid(Date.now() + 66e4) }));
await no('11분 뒤의 번호로 댓글 쓰기', write('ann', { parent: p1 }, { id: cid(Date.now() + 66e4) }));
await yes('시계가 5분 빠른 기기에서 글쓰기', write('ann', {}, { id: pid(Date.now() + 3e5) }));
await no('20초 안에 또 쓰기', write('ann'));
await rest('ann');
await no('시각 기록 없이 쓰기', write('ann', {}, { stamp: false }));
await no('남의 이름', write('ann', { uid: 'bob' }));
await no('다른 별명', write('ann', { name: 'bob' }));
await no('운영자 표시', write('ann', { staff: true }));
await no('긴 글', write('ann', { body: 'a'.repeat(1001) }));
await no('빈 글', write('ann', { body: '   ' }));
// 보이는 글자가 없거나 글자 방향을 바꾸는 글
for (const [name, x] of Object.entries({ '폭 없는 글자': '\u200b\u200b', '한글 채움 글자': '\u3164', '점자 빈칸': '\u2800', '방향 뒤집기': '가\u202e나', '방향 묶기': '\u2067가', '방향 표시': '가\u200f' })) { await rest('ann'); await no(`제목에 ${name}`, write('ann', { title: x })); await rest('ann'); await no(`내용에 ${name}`, write('ann', { body: x })); }
for (const [name, x] of Object.entries({ '일본어': '藤井 風「帰ろう」ー゛', '이은 이모지': '👨\u200d👩\u200d👧', '새 이모지': '🫩', '숫자 하나': '7', '줄바꿈이 있는 글': '첫 줄\n\n둘째 줄 \u200d' })) { await rest('ann'); await yes(`내용에 ${name}`, write('ann', { body: x })); }
await no('모르는 칸', write('ann', { link: 'x' }));
await no('긴 말머리', write('ann', { tag: 'a'.repeat(11) }));
await no('잘못된 영상 번호', write('ann', { video: 'https://a.co' }));
await yes('영상이 붙은 글', write('cat', { video: 'nf1RDUN8rkg' }));
await rest('cat');
await no('숨긴 채로', write('ann', { hidden: true }));
await no('신고 수 조작', write('ann', { reports: -9 }));
await no('글 번호로 맨 위 차지', write('ann', {}, { id: `0000000000000${rand()}` }));
await no('제한된 사람', write('ban'));
await no('가입하지 않은 사람', write('ghost'));
await no('로그인 안 함', F.setDoc(F.doc(env.unauthenticatedContext().firestore(), 'posts', pid()), { body: 'x' }));
await no('이용자가 유튜브 커뮤니티에 쓰기', write('ann', { board: 'channel' }));
await no('모르는 게시판', write('ann', { board: 'etc' }));
await no('게시판 없이 쓰기', write('ann', { board: undefined }));
await yes('운영자 글', write('boss', { board: 'channel' }));
await rest('boss');
await yes('운영자가 이용자 게시판에 쓰기', write('boss'));
await no('남의 글 고치기', F.updateDoc(F.doc(as('bob'), 'posts', p1), { body: 'x' }));
await no('내 글 고치기', F.updateDoc(F.doc(as('ann'), 'posts', p1), { body: 'x' }));

// 댓글
const c1 = cid();
await yes('댓글', write('bob', { parent: p1 }, { id: c1 }));
await rest('bob');
await no('없는 글에 댓글', write('bob', { parent: pid() }));
await no('긴 댓글', write('bob', { parent: p1, body: 'a'.repeat(301) }));

// 읽기
const Q = (db, col, ...w) => F.getDocs(F.query(F.collection(db, col), ...w));
const open = F.where('hidden', '==', false);
await yes('목록', Q(as('bob'), 'posts', open, F.orderBy(F.documentId()), F.limit(20)));
await yes('이용자 게시판 목록', Q(as('bob'), 'posts', F.where('board', '==', 'user'), open, F.orderBy(F.documentId()), F.limit(20)));
await yes('댓글 목록', Q(as('ann'), 'comments', F.where('parent', '==', p1), open, F.limit(100)));
await no('조건 없는 목록', Q(as('bob'), 'posts', F.limit(20)));
await no('로그인 없이 목록', Q(env.unauthenticatedContext().firestore(), 'posts', open, F.limit(20)));
await no('로그인 없이 댓글', Q(env.unauthenticatedContext().firestore(), 'comments', F.where('parent', '==', p1), open, F.limit(100)));
await yes('로그인하고 목록', Q(as('bob'), 'posts', open, F.limit(20)));
await yes('로그인하고 댓글', Q(as('bob'), 'comments', F.where('parent', '==', p1), open, F.limit(100)));
await no('개수 제한 없는 목록', Q(as('bob'), 'posts', open));
await no('너무 많은 목록', Q(as('bob'), 'posts', open, F.limit(101)));
// 앞의 글을 건너뛰는 읽기. 화면에서 쓰는 도구에는 없어 저장소에 바로 묻습니다. 시험 저장소는 서명하지 않은 로그인 증명을 받습니다.
{
  const part = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const skip = async (uid, col, field, value, query) => {
    const id = `${part({ alg: 'none' })}.${part({ iss: 'https://securetoken.google.com/demo-yeeul', aud: 'demo-yeeul', sub: uid, user_id: uid, iat: 0, exp: 4e9, auth_time: 0, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': [gid(uid)] } } })}.`;
    const res = await fetch('http://127.0.0.1:8080/v1/projects/demo-yeeul/databases/(default)/documents:runQuery', { method: 'POST', headers: { Authorization: `Bearer ${id}` }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value } }, ...query } }) });
    if (!res.ok) throw Object.assign(new Error((await res.text()).slice(0, 300)), { code: res.status === 403 ? 'permission-denied' : String(res.status) });
  };
  const shown = ['hidden', { booleanValue: false }];
  for (const col of ['posts', 'comments']) { await yes(`건너뛰지 않는 ${col}`, skip('bob', col, ...shown, { limit: 20 })); await yes(`0개 건너뛰는 ${col}`, skip('bob', col, ...shown, { limit: 20, offset: 0 })); for (const offset of [1, 300]) await no(`${offset}개 건너뛰는 ${col}`, skip('bob', col, ...shown, { limit: 1, offset })); }
  await yes('건너뛰지 않는 내 좋아요', skip('bob', 'likes', 'uid', { stringValue: 'bob' }, { limit: 20 })); await no('건너뛰는 내 좋아요', skip('bob', 'likes', 'uid', { stringValue: 'bob' }, { limit: 1, offset: 5 }));
}
await no('로그인 없이 숨긴 글 목록', Q(env.unauthenticatedContext().firestore(), 'posts', F.where('hidden', '==', true), F.limit(20)));
await no('숨긴 글 목록', Q(as('bob'), 'posts', F.where('hidden', '==', true)));
await yes('운영자 숨긴 글 목록', Q(as('boss'), 'posts', F.where('hidden', '==', true), F.limit(50)));
await yes('내 글 목록', Q(as('ann'), 'posts', F.where('uid', '==', 'ann'), F.limit(10)));

// 신고
await no('방금 가입한 사람의 신고를 숨기는 데 세기', report('bob', 'posts', p1, 1, false));
await raw(async (db) => { for (const u of ['ann', 'bob', 'cat', 'dan']) await F.updateDoc(F.doc(db, 'users', u), { joinedAt: F.Timestamp.fromMillis(Date.now() - 864e5 - 6e4) }); });
await no('자기 글 신고', report('ann', 'posts', p1, 1, false));
await no('기록 없는 신고', report('bob', 'posts', p1, 1, false, false));
await no('한 번에 숨기기', report('bob', 'posts', p1, 1, true));
await no('숫자 부풀리기', report('bob', 'posts', p1, 3, true));
await yes('신고 1', report('bob', 'posts', p1, 1, false));
await no('같은 사람 또 신고', report('bob', 'posts', p1, 2, false));
await yes('신고 2', report('cat', 'posts', p1, 2, false));
await no('세 번째인데 숨기지 않음', report('dan', 'posts', p1, 3, false));
await yes('신고 3은 숨김', report('dan', 'posts', p1, 3, true));
await no('숨긴 글 보기', F.getDoc(F.doc(as('bob'), 'posts', p1)));
await no('로그인 없이 숨긴 글 보기', F.getDoc(F.doc(env.unauthenticatedContext().firestore(), 'posts', p1)));
await yes('내 숨긴 글 보기', F.getDoc(F.doc(as('ann'), 'posts', p1)));
await no('숨긴 글에 댓글', write('bob', { parent: p1 }));
await no('직접 되살리기', F.updateDoc(F.doc(as('ann'), 'posts', p1), { hidden: false, reports: 0, valid: 0 }));
await yes('운영자가 되살리기', F.updateDoc(F.doc(as('boss'), 'posts', p1), { hidden: false, reports: 0, valid: 0 }));
await no('운영자도 내용은 못 고침', F.updateDoc(F.doc(as('boss'), 'posts', p1), { body: 'x' }));
await no('신고 기록 보기', Q(as('bob'), 'reports'));

// 운영자와 삭제
await no('스스로 운영자 되기', F.setDoc(F.doc(as('ann'), 'admins', 'ann'), {}));
const later = (days) => F.Timestamp.fromMillis(Date.now() + days * 864e5);
const ban = (by, uid, x = {}) => F.setDoc(F.doc(as(by), 'bans', leftId(uid)), { at: now(), name: uid, ...x });
await rest('dan');
await no('남을 제한하기', ban('ann', 'bob', { until: later(1) }));
await no('운영자가 자기를 제한하기', ban('boss', 'boss'));
await no('지난 때까지 제한하기', ban('boss', 'dan', { until: later(-1) }));
await no('31일 넘게 제한하기', ban('boss', 'dan', { until: later(32) }));
await no('끝나는 때가 시각이 아님', ban('boss', 'dan', { until: '내일' }));
await no('별명 없이 제한하기', ban('boss', 'dan', { name: '' }));
for (const d of [1, 3, 7, 14, 30]) await yes(`${d}일 제한`, ban('boss', 'dan', { until: later(d) }));
await no('기간 제한 중에 쓰기', write('dan'));
await no('기간 제한 중에 스스로 풀기', F.deleteDoc(F.doc(as('dan'), 'bans', leftId('dan'))));
const appeal = (uid, text = '확인해 주세요', x = {}) => F.updateDoc(F.doc(as(uid), 'bans', leftId('dan')), { appeal: text, appealAt: now(), ...x });
await no('빈 제보', appeal('dan', '  '));
await no('501자 제보', appeal('dan', 'ㄱ'.repeat(501)));
await no('제보하면서 기간 바꾸기', appeal('dan', '확인', { until: later(1) }));
await no('제보한 때 속이기', appeal('dan', '확인', { appealAt: old() }));
await no('남의 제한에 제보하기', appeal('cat'));
await no('제한되지 않은 사람이 제보하기', F.setDoc(F.doc(as('cat'), 'bans', leftId('cat')), { appeal: 'x', appealAt: now() }));
await yes('제한된 사람의 첫 제보', appeal('dan', 'ㄱ'.repeat(500)));
await no('두 번째 제보', appeal('dan'));
await no('보낸 제보 지우기', F.updateDoc(F.doc(as('dan'), 'bans', leftId('dan')), { appeal: F.deleteField(), appealAt: F.deleteField() }));
await no('남의 제보 보기', F.getDoc(F.doc(as('cat'), 'bans', leftId('dan'))));
await yes('운영자가 최근 순서로 제한 목록 보기', Q(as('boss'), 'bans', F.orderBy('at', 'desc'), F.limit(100)));
await no('제한 기간 스스로 줄이기', F.updateDoc(F.doc(as('dan'), 'bans', leftId('dan')), { until: later(-1) }));
await yes('내 제한 보기', F.getDoc(F.doc(as('dan'), 'bans', leftId('dan'))));
await no('남의 제한 보기', F.getDoc(F.doc(as('cat'), 'bans', leftId('dan'))));
await no('일반 이용자가 제한 목록 보기', Q(as('cat'), 'bans', F.limit(100)));
await yes('운영자가 제한 목록 보기', Q(as('boss'), 'bans', F.limit(100)));
await raw((db) => F.updateDoc(F.doc(db, 'bans', leftId('dan')), { until: old() }));
await yes('기간이 지나면 쓰기', write('dan'));
await yes('지난 기록 스스로 지우기', F.deleteDoc(F.doc(as('dan'), 'bans', leftId('dan'))));
await raw((db) => F.setDoc(F.doc(db, 'bans', leftId('dan')), { at: old(), name: 'dan', until: old() }));
await no('기간이 지난 뒤 제보', appeal('dan'));
await yes('영구 제한', ban('boss', 'dan'));
await yes('새 제한에는 다시 한 번 제보', appeal('dan'));
await rest('dan');
await no('영구 제한된 사람이 쓰기', write('dan'));
await no('스스로 제한 풀기', F.deleteDoc(F.doc(as('dan'), 'bans', leftId('dan'))));
await no('제한된 사람이 탈퇴한 뒤 다시 가입', (async () => { await raw((db) => F.deleteDoc(F.doc(db, 'users', 'dan'))); await join_('dan', '댄이'); })());
await yes('운영자가 제한 풀기', F.deleteDoc(F.doc(as('boss'), 'bans', leftId('dan'))));
await yes('풀린 뒤 가입', join_('dan', '댄이'));
await no('남의 글 지우기', F.deleteDoc(F.doc(as('bob'), 'posts', p1)));
// 좋아요, 고정, 작은 사진, 새 댓글 알림
{
  const base = { uid: 'own', name: 'own', staff: false, board: 'user', title: '제목', tag: '자유', body: '글', createdAt: old(), hidden: false, reports: 0 };
  await raw(async (db) => { for (const u of ['own', 'lik', 'lok']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
  const seed = (col, id, x) => raw((db) => F.setDoc(F.doc(db, col, id), { ...base, ...x }));
  const p = pid(), h = pid(), q = pid(); await seed('posts', p, {}); await seed('posts', h, { hidden: true }); await seed('posts', q, {});
  const like = async (uid, id, d, { doc = true, post = true, key = uid, x = {}, hot = false } = {}) => {
    const db = as(uid), b = F.writeBatch(db), l = F.doc(db, 'likes', `${id}_${key}`);
    if (doc) { if (d > 0) b.set(l, { uid, createdAt: now(), off: false, day: dayNow, ...x }); else b.delete(l); }
    if (post) b.update(F.doc(db, 'posts', id), { likes: F.increment(d), ...(hot !== null && { hot }) });
    if (d > 0) b.update(F.doc(db, 'users', uid), await likeMark(uid, id));
    return b.commit();
  };
  // 이미 누른 글을 취소하거나(on: false) 다시 누르기(on: true)
  const turn = (uid, id, on, { x = {}, d = on ? 1 : -1, p: px = {}, by = uid } = {}) => { const db = as(by), b = F.writeBatch(db); b.update(F.doc(db, 'likes', `${id}_${uid}`), { off: !on, day: dayNow, ...x }); if (d) b.update(F.doc(db, 'posts', id), { likes: F.increment(d), hot: false, ...px }); return b.commit(); };
  await yes('좋아요', like('lik', p, 1)); await no('두 번 좋아요', like('lik', p, 1)); await yes('다른 사람도 좋아요', like('lok', p, 1));
  {
    // 좋아요를 받은 때
    const w = pid(); await seed('posts', w, {});
    const hit = async (uid, d, likedAt) => { const db = as(uid), b = F.writeBatch(db), l = F.doc(db, 'likes', `${w}_${uid}`); if (d > 0) b.set(l, { uid, createdAt: now(), off: false, day: dayNow }); else b.delete(l); b.update(F.doc(db, 'posts', w), { likes: F.increment(d), hot: false, likedAt }); if (d > 0) b.update(F.doc(db, 'users', uid), await likeMark(uid, w)); return b.commit(); };
    await no('좋아요 때를 마음대로', hit('lik', 1, old())); await yes('좋아요하면서 때를 적기', hit('lik', 1, now())); await no('거두면서 때를 적기', hit('lik', -1, now())); await no('자기 글에 누르며 때를 적기', hit('own', 1, now()));
    await no('좋아요 없이 때만', F.updateDoc(F.doc(as('lok'), 'posts', w), { likedAt: now() })); await no('글쓴이가 때만', F.updateDoc(F.doc(as('own'), 'posts', w), { likedAt: now() }));
  }
  await yes('내 글에 좋아요', like('own', p, 1, { hot: true })); await no('내 글에 두 번 좋아요', like('own', p, 1, { hot: true })); await yes('내 글 좋아요 취소', like('own', p, -1)); await no('숨긴 글에 좋아요', like('lik', h, 1)); await no('제한된 사람의 좋아요', like('ban', p, 1)); await no('가입하지 않은 사람', like('zed', p, 1));
  await no('기록 없이 숫자만', like('cat', p, 1, { doc: false })); await no('숫자 없이 기록만', like('cat', p, 1, { post: false })); await no('한 번에 5', like('cat', p, 5)); await no('남의 이름으로', like('cat', p, 1, { key: 'dan' })); await no('좋아요에 다른 값', like('cat', p, 1, { x: { a: 1 } }));
  await no('안 누르고 취소', like('cat', p, -1)); await no('숫자만 취소', like('lik', p, -1, { doc: false })); await no('기록만 취소', like('lik', p, -1, { post: false }));
  await yes('내 좋아요 보기', F.getDoc(F.doc(as('lik'), 'likes', `${p}_lik`))); await yes('안 누른 글의 내 좋아요 보기', F.getDoc(F.doc(as('cat'), 'likes', `${p}_cat`))); await no('남의 좋아요 보기', F.getDoc(F.doc(as('cat'), 'likes', `${p}_lik`)));
  const mine = (uid, who) => F.getDocs(F.query(F.collection(as(uid), 'likes'), F.where('uid', '==', who), F.limit(20)));
  await yes('내 좋아요 목록', mine('lik', 'lik')); await no('남의 좋아요 목록', mine('cat', 'lik'));
  await no('누른 날 취소', turn('lik', p, false)); await likedYesterday('lik', p);
  await no('날짜 없이 취소', turn('lik', p, false, { x: { day: dayNow - 1 } })); await no('내일로 적고 취소', turn('lik', p, false, { x: { day: dayNow + 1 } })); await no('취소하며 숫자는 그대로', turn('lik', p, false, { d: 0 })); await no('취소하며 숫자 올리기', turn('lik', p, false, { d: 1 })); await no('취소하며 누른 때 바꾸기', turn('lik', p, false, { x: { createdAt: now() } })); await no('취소하며 알림 때 적기', turn('lik', p, false, { p: { likedAt: now() } })); await no('남의 좋아요 취소', turn('lik', p, false, { by: 'cat' })); await no('이미 켜진 것을 다시 켜기', turn('lik', p, true)); await no('이상한 값', turn('lik', p, false, { x: { off: 1 } }));
  await yes('다음 날 취소', turn('lik', p, false)); await no('같은 날 다시 누르기', turn('lik', p, true)); await no('꺼진 기록을 두고 처음처럼 누르기', like('lik', p, 1)); await likedYesterday('lik', p); await no('꺼진 것을 다시 끄기', turn('lik', p, false));
  { const x0 = await userOf('lik'); await yes('다음 날 다시 누르기', turn('lik', p, true)); const x1 = await userOf('lik'); await check('다시 눌러도 횟수와 경험치는 그대로', (async () => { if (x0.xp !== x1.xp || x0.lN !== x1.lN) throw new Error(JSON.stringify([x0, x1])); })()); }
  await likedYesterday('lik', p); await raw((db) => F.setDoc(F.doc(db, 'bans', leftId('lik')), { at: old() })); await yes('제한된 사람도 취소', turn('lik', p, false)); await likedYesterday('lik', p); await no('제한된 사람은 다시 누르지 못함', turn('lik', p, true)); await raw((db) => F.deleteDoc(F.doc(db, 'bans', leftId('lik')))); await yes('꺼진 기록 지우기(탈퇴)', F.deleteDoc(F.doc(as('lik'), 'likes', `${p}_lik`))); await yes('다시 처음부터', like('lik', p, 1));
  await raw((db) => F.setDoc(F.doc(db, 'likes', `${p}_lik`), { uid: 'lik', createdAt: old() })); await yes('예전 기록 취소', turn('lik', p, false)); await likedYesterday('lik', p); await yes('예전 기록 다시 누르기', turn('lik', p, true));
  await raw((db) => F.updateDoc(F.doc(db, 'posts', p), { hidden: true })); await yes('숨긴 글의 좋아요도 취소', like('lik', p, -1)); await raw((db) => F.updateDoc(F.doc(db, 'posts', p), { hidden: false }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'lik'), { lN: 0 })); await yes('좋아요', like('lik', q, 1)); await raw((db) => F.deleteDoc(F.doc(db, 'posts', q))); await no('지운 글의 남의 기록', F.deleteDoc(F.doc(as('cat'), 'likes', `${q}_lik`))); await yes('지운 글의 내 기록', F.deleteDoc(F.doc(as('lik'), 'likes', `${q}_lik`)));
  await raw((db) => F.updateDoc(F.doc(db, 'posts', p), { likes: 2, hot: false })); await no('세 번째인데 인기 표시 없음', like('cat', p, 1)); await yes('세 번째부터 인기', like('cat', p, 1, { hot: true })); await no('취소인데 남의 표시로', like('cat', p, -1, { hot: 'x' })); await yes('취소는 표시를 그대로 둬도 됨', like('cat', p, -1, { hot: null }));
  await raw((db) => F.updateDoc(F.doc(db, 'posts', p), { likes: 0, hot: false })); await no('인기 표시를 거짓으로', like('cat', p, 1, { hot: true }));
  await yes('인기 글 목록', F.getDocs(F.query(F.collection(as('bob'), 'posts'), F.where('hidden', '==', false), F.where('hot', '==', true), F.limit(20))));
  const pin = (uid, x) => F.updateDoc(F.doc(as(uid), 'posts', p), x);
  await yes('관리자가 고정', pin('boss', { pin: true })); await no('글쓴이가 고정', pin('own', { pin: false })); await no('고정하면서 글 고치기', pin('boss', { pin: true, title: '바꿈' })); await no('고정 값이 글자', pin('boss', { pin: 'x' })); await yes('고정 풀기', pin('boss', { pin: false }));
  await yes('고정 글 목록', F.getDocs(F.query(F.collection(as('bob'), 'posts'), F.where('hidden', '==', false), F.where('pin', '==', true), F.limit(3))));
  const bytes = (n) => ((x) => { x.set([0xff, 0xd8, 0xff].slice(0, x.length)); return F.Bytes.fromUint8Array(x); })(new Uint8Array(n).fill(7));
  const pic = async (x) => { await rest('own'); const db = as('own'), b = F.writeBatch(db), id = pid(); b.set(F.doc(db, 'posts', id), { ...base, createdAt: now(), photos: 1, ...x }); b.set(F.doc(db, 'photos', `${id}_0`), { uid: 'own', data: bytes(10), createdAt: now() }); b.update(F.doc(db, 'users', 'own'), await userMark('own', `posts_${id}`)); return b.commit(); };
  await yes('작은 사진', pic({ thumb: bytes(8000) })); await no('작은 사진이 큼', pic({ thumb: bytes(8001) })); await no('작은 사진이 글자', pic({ thumb: 'x' })); await rest('own'); await no('사진 없이 작은 사진만', write('own', { thumb: bytes(10) })); await rest('own'); await no('처음부터 좋아요', write('own', { likes: 9 })); await rest('own'); await no('처음부터 고정', write('own', { pin: true }));
  const c1 = cid(); await seed('comments', c1, { uid: 'lok', name: 'lok', parent: p });
  const say = async (x) => { await rest('lik'); return write('lik', { parent: p, ...x }); };
  await yes('글쓴이에게 알림', say({ to: ['own'] })); await yes('글쓴이와 답글 받는 사람', say({ replyTo: c1, to: ['own', 'lok'] })); await no('상관없는 사람에게 알림', say({ to: ['cat'] })); await no('답글이 아닌데 다른 사람에게', say({ to: ['own', 'lok'] })); await no('빈 알림', say({ to: [] })); await no('알림이 글자', say({ to: 'own' })); await no('알림 세 명', say({ replyTo: c1, to: ['own', 'lok', 'own'] }));
  const inbox = (uid, who) => F.getDocs(F.query(F.collection(as(uid), 'comments'), F.where('to', 'array-contains', who), F.where('hidden', '==', false), F.orderBy(F.documentId(), 'desc'), F.limit(20)));
  await yes('나에게 온 댓글', inbox('own', 'own'));
  const c2 = cid(); await seed('comments', c2, { uid: 'lik', name: 'lik', parent: p, to: ['own', 'lok'] });
  const drop = (uid, to, x = {}) => F.updateDoc(F.doc(as(uid), 'comments', c2), { to, ...x });
  await no('남의 번호 지우기', drop('own', ['own'])); await no('상관없는 사람이 지우기', drop('cat', [])); await no('번호를 지우며 글 고치기', drop('own', ['lok'], { body: '바꿈' })); await yes('내 번호 지우기', drop('own', ['lok']));
  const seen = (uid, x, who = uid) => F.updateDoc(F.doc(as(uid), 'users', who), x);
  await yes('확인한 때', seen('own', { seenAt: now() })); await no('확인한 때를 마음대로', seen('own', { seenAt: old() })); await no('남의 확인한 때', seen('lik', { seenAt: now() }, 'own')); await no('확인하면서 별명 바꾸기', seen('own', { seenAt: now(), name: 'x' }));
}
// 글 고치기와 말머리 바로잡기
{
  await raw(async (db) => { for (const u of ['edi', 'edo', 'edb']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); await F.setDoc(F.doc(db, 'bans', leftId('edb')), { at: old(), name: 'edb' }); });
  const p = pid(), h = pid(), base = { uid: 'edi', name: 'edi', staff: false, board: 'user', title: '제목', tag: '자유', body: '글', createdAt: old(), hidden: false, reports: 0 };
  await raw(async (db) => { await F.setDoc(F.doc(db, 'posts', p), base); await F.setDoc(F.doc(db, 'posts', h), { ...base, hidden: true, reports: 3 }); await F.setDoc(F.doc(db, 'posts', p.slice(0, 13) + 'banposta'), { ...base, uid: 'edb', name: 'edb' }); });
  const edit = async (uid, x = {}, { id = p, stamp = true, wait = true } = {}) => { if (wait && uid !== 'zed') await rest(uid); const db = as(uid), b = F.writeBatch(db); b.update(F.doc(db, 'posts', id), { title: '새 제목', body: '새 글', tag: '정보', editedAt: now(), ...x }); if (stamp) b.update(F.doc(db, 'users', uid), await userMark(uid, `edit_${id}`)); return b.commit(); };
  await yes('내 글 고치기', edit('edi')); await no('바로 또 고치기', edit('edi', {}, { wait: false })); await no('쓴 시각 표시 없이', edit('edi', {}, { stamp: false })); await no('남의 글 고치기', edit('edo')); await no('관리자도 남의 글 내용은 못 고침', edit('boss')); await no('숨긴 글 고치기', edit('edi', {}, { id: h })); await no('제한된 사람', edit('edb', {}, { id: p.slice(0, 13) + 'banposta' }));
  const told = (n) => raw((db) => F.updateDoc(F.doc(db, 'posts', p), { reports: n }));
  await told(1); await no('신고된 글 고치기', edit('edi')); await no('신고 수를 지우며 고치기', edit('edi', { reports: 0 })); await yes('신고를 지운 뒤', F.updateDoc(F.doc(as('boss'), 'posts', p), { reports: 0, valid: 0, hidden: false })); await yes('신고를 지운 뒤 고치기', edit('edi'));
  const bp = pid(); await raw((db) => F.setDoc(F.doc(db, 'posts', bp), { ...base, uid: 'boss', name: 'boss', staff: true, reports: 1 })); await yes('신고된 글도 관리자는 자기 글 고치기', edit('boss', {}, { id: bp }));
  await no('빈 제목', edit('edi', { title: ' ' })); await no('긴 제목', edit('edi', { title: 'ㄱ'.repeat(61) })); await no('긴 내용', edit('edi', { body: 'ㄱ'.repeat(1001) })); await no('긴 말머리', edit('edi', { tag: 'ㄱ'.repeat(11) })); await no('고친 시각 속이기', edit('edi', { editedAt: old() })); await no('고치면서 별명 바꾸기', edit('edi', { name: 'x' })); await no('고치면서 날짜 바꾸기', edit('edi', { createdAt: now() })); await no('고치면서 신고 지우기', edit('edi', { reports: 5 })); await no('고치면서 좋아요 올리기', edit('edi', { likes: 9 }));
  const tag = (uid, x) => F.updateDoc(F.doc(as(uid), 'posts', p), x);
  await yes('관리자가 말머리 바꾸기', tag('boss', { tag: '공연' })); await no('회원이 남의 말머리 바꾸기', tag('edo', { tag: '공연' })); await no('관리자가 말머리와 내용', tag('boss', { tag: '질문', body: 'x' })); await no('빈 말머리', tag('boss', { tag: '' }));
}
// 대댓글
{
  await raw(async (db) => { for (const u of ['rep', 'rip']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
  const seed = (col, id, x) => raw((db) => F.setDoc(F.doc(db, col, id), { uid: 'rip', name: 'rip', staff: false, body: '글', createdAt: old(), hidden: false, reports: 0, ...x }));
  const q1 = pid(), q2 = pid(), r1 = cid(), r2 = cid(), r3 = cid(), base = { board: 'user', title: '제목', tag: '자유' };
  await seed('posts', q1, base); await seed('posts', q2, base);
  await seed('comments', r1, { parent: q1 }); await seed('comments', r2, { parent: q2 }); await seed('comments', r3, { parent: q1, hidden: true });
  const to = async (replyTo, parent = q1) => { await rest('rep'); return write('rep', { parent, replyTo }); };
  await yes('답글 쓰기', to(r1));
  await no('다른 글의 댓글에 답글', to(r2));
  await no('없는 댓글에 답글', to(cid()));
  await no('숨긴 댓글에 답글', to(r3));
  await no('이상한 답글 번호', to('../x'));
  await no('답글 번호가 숫자', to(1));
  await rest('rep');
  await no('글에 답글 번호 넣기', write('rep', { replyTo: r1 }));
}
await no('남의 댓글 지우기', F.deleteDoc(F.doc(as('cat'), 'comments', c1)));
await yes('내 글의 댓글 삭제', bin(as('ann'), 'comments', c1, 'post'));
await yes('내 글 삭제', bin(as('ann'), 'posts', p1, 'self'));
await yes('내 회원 정보 지우기', leave('ann', 'ann', { key: false }));
await no('그 밖의 저장소', F.setDoc(F.doc(as('boss'), 'etc', 'x'), {}));

// 협업 문의와 디자인
const guest = () => env.unauthenticatedContext().firestore();
// 이메일 계정으로 로그인한 프로그램. news-pc는 소식 PC, board-sync는 자동 실행입니다.
const program = (who, by = 'password') => env.authenticatedContext(who, { email: `${who}@yeeul-home.firebaseapp.com`, firebase: { sign_in_provider: by, identities: {} } }).firestore(), newsPc = () => program('news-pc');
const yesterday = (uid, kind) => raw((db) => F.setDoc(F.doc(db, 'gate', `${kind}_${leftId(uid)}`), { at: F.Timestamp.fromMillis(Date.now() - 864e5 - 1e3), id: 'x', day: dayNow - 1 }));
const ask = (x = {}, { gate = true, id = rand() + rand(), by = 'gst' } = {}) => {
  const db = as(by), b = F.writeBatch(db); // gst는 로그인만 하고 별명을 정하지 않은 사람입니다.
  b.set(F.doc(db, 'contacts', id), { name: '이름', company: '', email: 'a@example.com', tel: '', type: '', message: '내용', state: 'new', createdAt: now(), ...x });
  if (gate) b.set(F.doc(db, 'gate', `contact_${leftId(by)}`), { at: now(), id, day: dayNow });
  return b.commit();
};
await no('보낸 기록 없이 문의', ask({}, { gate: false }));
for (const [name, x] of Object.entries({ '빈 이름': { name: ' ' }, '긴 내용': { message: 'a'.repeat(3001) }, '잘못된 이메일': { email: 'a@b' }, '이메일 두 개': { email: 'a@b.co,c@d.co' }, '이메일 줄바꿈': { email: 'a\nb@c.co' }, '모르는 칸': { link: 'x' }, '처리한 것으로 저장': { state: 'done' }, '날짜 속이기': { createdAt: old() }, '글자가 아닌 회사': { company: 1 } })) await no(`문의: ${name}`, ask(x));
await yes('문의 보내기', ask({}, { id: 'ask1' }));
await no('같은 날 또 문의', ask());
await yes('다른 사람의 문의', ask({}, { by: 'gsu' }));
await yesterday('gst', 'contact');
await no('보낸 문의 덮어쓰기', ask({ message: '바꿈' }, { id: 'ask1' }));
await yes('다음 날 문의', ask());
const ref1 = (db) => F.doc(db, 'contacts', 'ask1');
for (const [name, db] of [['로그인 안 한 사람', guest()], ['일반 이용자', as('ann')], ['이메일 가입자', as('boss', 'password')]]) {
  await no(`문의 읽기: ${name}`, F.getDoc(ref1(db)));
  await no(`문의 목록: ${name}`, F.getDocs(F.collection(db, 'contacts')));
  await no(`문의 지우기: ${name}`, F.deleteDoc(ref1(db)));
  await no(`디자인 바꾸기: ${name}`, F.setDoc(F.doc(db, 'settings', 'design'), { json: '{}', prev: '{}', at: now() }));
}
// 제보
{
  const tip = (x = {}, { gate = true, id = rand() + rand(), at = now() } = {}) => { const db = as('gst'), b = F.writeBatch(db); b.set(F.doc(db, 'tips', id), { topic: '기타 제보', link: '', note: '내용', state: 'new', createdAt: at, ...x }); if (gate) b.set(F.doc(db, 'gate', `tip_${leftId('gst')}`), { at: now(), id, day: dayNow }); return b.commit(); };
  await no('보낸 기록 없이 제보', tip({}, { gate: false }));
  for (const [k, x] of Object.entries({ '빈 내용': { note: ' ' }, '긴 내용': { note: 'a'.repeat(1001) }, '빈 주제': { topic: '' }, '긴 주제': { topic: 'a'.repeat(31) }, '스크립트 주소': { link: 'javascript:alert(1)' }, '처리한 제보': { state: 'done' }, '다른 칸': { x: 1 } })) await no(`제보: ${k}`, tip(x));
  await no('제보 시각 속이기', tip({}, { at: old() })); await yes('제보 보내기', tip({ link: 'https://example.com/1' }, { id: 'tip1' })); await no('같은 날 또 제보', tip()); await yesterday('gst', 'tip'); await no('보낸 제보 덮어쓰기', tip({ note: '바꿈' }, { id: 'tip1' })); await yes('다음 날 제보', tip());
  await no('다른 기록 만들기', F.setDoc(F.doc(as('gst'), 'gate', `etc_${leftId('gst')}`), { at: now(), id: 'tip1', day: dayNow }));
  for (const [k, db] of [['로그인 안 한 사람', guest()], ['일반 이용자', as('ann')]]) { await no(`제보 읽기: ${k}`, F.getDoc(F.doc(db, 'tips', 'tip1'))); await no(`제보 목록: ${k}`, F.getDocs(F.collection(db, 'tips'))); await no(`제보 지우기: ${k}`, F.deleteDoc(F.doc(db, 'tips', 'tip1'))); }
  const one = F.doc(as('boss'), 'tips', 'tip1');
  await yes('관리자 제보 목록', F.getDocs(F.query(F.collection(as('boss'), 'tips'), F.orderBy('createdAt', 'desc'), F.limit(30)))); await yes('새 제보 수', F.getDocs(F.query(F.collection(as('boss'), 'tips'), F.where('state', '==', 'new'), F.limit(100)))); await yes('제보 처리 끝', F.updateDoc(one, { state: 'done', doneAt: now() })); await no('제보 내용 고치기', F.updateDoc(one, { note: 'x' })); await yes('제보 지우기', F.deleteDoc(one));
  const flagged = (uid) => F.getDocs(F.query(F.collection(as(uid), 'posts'), F.where('reports', '>', 0), F.orderBy('reports', 'desc'), F.limit(50)));
  await yes('관리자 신고된 글 목록', flagged('boss')); await no('회원이 신고된 글 목록', flagged('ann'));
}
const boss = as('boss');
await yes('관리자 문의 목록', F.getDocs(F.query(F.collection(boss, 'contacts'), F.orderBy('createdAt', 'desc'))));
await yes('관리자 처리 끝', F.updateDoc(ref1(boss), { state: 'done', doneAt: now() }));
await no('처리 날짜 속이기', F.updateDoc(ref1(boss), { state: 'done', doneAt: old() }));
await no('문의 내용 고치기', F.updateDoc(ref1(boss), { message: 'x' }));
await yes('관리자 다시 열기', F.updateDoc(ref1(boss), { state: 'read', doneAt: F.deleteField() }));
await yes('관리자 문의 지우기', F.deleteDoc(ref1(boss)));
await yes('관리자 디자인 저장', F.setDoc(F.doc(boss, 'settings', 'design'), { json: '{}', prev: '{}', at: now() }));
await no('긴 디자인', F.setDoc(F.doc(boss, 'settings', 'design'), { json: 'a'.repeat(1001), prev: '{}', at: now() }));
await no('로그인 없이 디자인 읽기', F.getDoc(F.doc(guest(), 'settings', 'design'))); await yes('로그인하고 디자인 읽기', F.getDoc(F.doc(as('ann'), 'settings', 'design')));
await no('다른 설정 읽기', F.getDoc(F.doc(guest(), 'settings', 'other')));
await no('스스로 관리자 되기', F.setDoc(F.doc(as('ann'), 'admins', 'ann'), {}));

// 하루 방문자 수
const today = Math.floor((Date.now() + 324e5) / 864e5);
const visit = async (uid, { day = today, by = 1, x = {}, attend = true, db = as(uid), seen = day } = {}) => {
  const b = F.writeBatch(db), u = await userOf(uid);
  if (attend) b.update(F.doc(db, 'users', uid), { days: (u.days ?? 0) + 1, day: seen, xp: xpNow(u) + 8 });
  b.set(F.doc(db, 'visits', String(day)), { n: F.increment(by), ...x }, { merge: true });
  return b.commit();
};
await raw(async (db) => { for (const u of ['vis', 'vit', 'viu']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
await no('로그인 없이 세기', F.setDoc(F.doc(guest(), 'visits', String(today)), { n: F.increment(1) }, { merge: true }));
await no('이메일 계정으로 세기', visit('vis', { db: as('vis', 'password') }));
await no('출석 없이 세기', visit('vis', { attend: false }));
await no('가입하지 않은 사람', visit('vix', { attend: false }));
await no('두 명으로 시작', visit('vis', { by: 2 }));
await no('어제 숫자 올리기', visit('vis', { day: today - 1, seen: today }));
await no('내일 숫자 올리기', visit('vis', { day: today + 1, seen: today }));
await yes('첫 방문', visit('vis'));
await no('같은 사람이 또 방문', visit('vis'));
await no('같은 사람이 출석 없이 또 세기', visit('vis', { attend: false }));
await no('한 번에 여러 명', visit('vit', { by: 5 }));
await no('줄이기', visit('vit', { by: -1 }));
await no('다른 칸 넣기', visit('vit', { x: { who: 'x' } }));
await yes('다른 사람의 방문', visit('vit'));
await yes('세지 않고 출석만', F.updateDoc(F.doc(as('viu'), 'users', 'viu'), { days: 1, day: today, xp: 8 }));
await no('출석한 뒤에 따로 세기', visit('viu', { attend: false }));
await no('숫자 바꾸기', F.setDoc(F.doc(as('vis'), 'visits', String(today)), { n: 9 }));
await no('이상한 날짜', visit('viu', { day: 'abc', attend: false }));
await no('방문자가 숫자 보기', F.getDoc(F.doc(guest(), 'visits', String(today))));
await no('회원이 숫자 보기', F.getDoc(F.doc(as('cat'), 'visits', String(today))));
await yes('관리자가 숫자 보기', (async () => { const n = (await F.getDoc(F.doc(as('boss'), 'visits', String(today)))).data().n; if (n !== 2) throw new Error(`방문자 ${n}`); })());
await yes('관리자가 기록이 없는 날 보기', F.getDoc(F.doc(as('boss'), 'visits', String(today - 29))));
// 이용 제한은 Google 계정에 붙습니다. "이름~2"는 탈퇴하고 다시 로그인해 계정 번호가 바뀐 같은 사람입니다.
await no('Google 계정 값 없이 가입', join_('hal', '할이', { gkey: '' }));
await no('남의 Google 계정 값으로 가입', join_('hal', '할이', { gkey: leftId('cat') }));
await yes('가입', join_('hal', '할이'));
await no('Google 계정 값 바꾸기', F.updateDoc(F.doc(as('hal'), 'users', 'hal'), { key: leftId('cat') }));
await raw((db) => F.setDoc(F.doc(db, 'users', 'ivy'), { name: 'ivy', joinedAt: old(), lastAt: old() }));
await no('값을 채우기 전에 쓰기', write('ivy'));
await no('예전 회원이 남의 값 채우기', F.updateDoc(F.doc(as('ivy'), 'users', 'ivy'), { key: leftId('cat') }));
await yes('예전 회원이 값 채우기', F.updateDoc(F.doc(as('ivy'), 'users', 'ivy'), { key: leftId('ivy') }));
await yes('값을 채운 뒤 쓰기', write('ivy'));
await no('별명을 속여 탈퇴 기록 남기기', leave('hal', '할이', { x: { name: '다른 이름' } }));
await yes('영구 제한', ban('boss', 'hal'));
await yes('제한된 사람도 탈퇴', leave('hal', '할이'));
await raw((db) => F.deleteDoc(F.doc(db, 'left', leftId('hal'))));
await joinedAgo('hal', 30);
await no('탈퇴한 뒤 새 번호로 가입', join_('hal~2', '할이둘'));
await no('새 번호로 제한 풀기', F.deleteDoc(F.doc(as('hal~2'), 'bans', leftId('hal'))));
await yes('제한 풀기', F.deleteDoc(F.doc(as('boss'), 'bans', leftId('hal'))));
await yes('풀린 뒤 새 번호로 가입', join_('hal~2', '할이둘'));
await yes('제한되지 않은 사람 탈퇴', leave('hal~2', '할이둘'));
await yes('관리자가 최근 탈퇴한 사람 보기', F.getDocs(F.query(F.collection(as('boss'), 'left'), F.where('at', '>', F.Timestamp.fromMillis(Date.now() - 7 * 864e5)), F.orderBy('at', 'desc'), F.limit(100))));
await no('회원이 탈퇴한 사람 블랙 등록', ban('cat', 'hal'));
await yes('관리자가 탈퇴한 사람 블랙 등록', ban('boss', 'hal'));
await raw((db) => F.setDoc(F.doc(db, 'left', leftId('hal')), { at: old(), name: '할이둘' }));
await no('7일이 지나도 블랙은 가입 못 함', join_('hal~3', '할이셋'));
await no('이상한 값으로 제한하기', F.setDoc(F.doc(as('boss'), 'bans', 'abc'), { at: now(), name: 'x' }));

// 글에 넣은 사진. 새 이용자 pic의 글로 확인합니다.
await raw(async (db) => { for (const u of ['pic', 'pal']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
// 앞부분이 JPEG인 파일
const bytes = (size) => ((x) => { x.set([0xff, 0xd8, 0xff].slice(0, x.length)); return F.Bytes.fromUint8Array(x); })(new Uint8Array(size).fill(7));
const withPics = async (sizes, { id = pid(), count = sizes.length, x = {}, by = 'pic', at = (i) => i, post = true } = {}) => {
  await rest(by);
  const db = as(by), b = F.writeBatch(db);
  if (post) b.set(F.doc(db, 'posts', id), { uid: by, name: by, staff: false, board: 'user', title: '제목', tag: '자유', body: '글', createdAt: now(), hidden: false, reports: 0, photos: count });
  sizes.forEach((s, i) => b.set(F.doc(db, 'photos', `${id}_${at(i)}`), { uid: by, data: typeof s === 'number' ? bytes(s) : s, createdAt: now(), ...x }));
  b.update(F.doc(db, 'users', by), await userMark(by, `posts_${id}`));
  return b.commit();
};
const g1 = pid();
await yes('사진 세 장과 글', withPics([250000, 250000, 250000], { id: g1 }));
await no('250KB 넘는 사진', withPics([250001]));
await no('빈 사진', withPics([0]));
{
  const head = (...x) => F.Bytes.fromUint8Array(Uint8Array.from([...x, ...Array(60).fill(1)]));
  for (const [name, x] of Object.entries({ PNG: head(0x89, 0x50, 0x4e, 0x47), GIF: head(0x47, 0x49, 0x46), 글자: F.Bytes.fromUint8Array(new TextEncoder().encode('<svg onload=alert(1)>')), '두 글자': F.Bytes.fromUint8Array(Uint8Array.from([0xff, 0xd8])) })) await no(`사진 자리에 ${name}`, withPics([x]));
  await yes('JPEG 사진', withPics([3]));
}
await no('네 장', withPics([10, 10, 10, 10]));
await no('적은 수보다 많은 사진', withPics([10, 10], { count: 1 }));
await no('사진 수 0', withPics([], { count: 0 }));
await no('사진 수가 글자', withPics([], { count: '1' }));
await no('글 없이 사진만', withPics([10], { post: false }));
await no('이미 올린 글에 사진 더하기', withPics([10], { id: g1, post: false }));
await no('남의 이름으로 사진', withPics([10], { x: { uid: 'pal' } }));
await no('사진에 다른 칸', withPics([10], { x: { url: 'x' } }));
await no('사진 대신 글자', withPics([10], { x: { data: 'x' } }));
await no('이상한 순서', withPics([10], { at: () => 5 }));
const pic = (db, i = 0) => F.getDoc(F.doc(db, 'photos', `${g1}_${i}`));
// 회원과 방문자는 홈페이지 파일로 옮긴 사진을 봅니다. 저장소에서는 자동 실행과 관리자만 읽습니다.
await no('로그인하지 않고 사진 보기', pic(guest())); await no('로그인하고 사진 보기', pic(as('bob'))); await no('쓴 사람이 사진 보기', pic(as('pic'))); await yes('관리자가 사진 보기', pic(as('boss')));
await no('사진 목록 보기', F.getDocs(F.query(F.collection(guest(), 'photos'), F.limit(1))));
await no('사진 바꾸기', F.updateDoc(F.doc(as('pic'), 'photos', `${g1}_0`), { data: bytes(5) }));
await no('글의 사진 수 바꾸기', F.updateDoc(F.doc(as('pic'), 'posts', g1), { photos: 1 }));
await raw((db) => F.updateDoc(F.doc(db, 'posts', g1), { hidden: true }));
await no('숨긴 글의 사진 보기', pic(guest()));
await no('다른 회원이 숨긴 글의 사진 보기', pic(as('pal')));
await no('쓴 사람이 숨긴 사진 보기', pic(as('pic')));
await yes('관리자가 숨긴 사진 보기', pic(as('boss')));
await raw((db) => F.updateDoc(F.doc(db, 'posts', g1), { hidden: false }));
await no('남의 사진 지우기', F.deleteDoc(F.doc(as('pal'), 'photos', `${g1}_0`)));
await no('사진을 남기고 글만 지우기', F.deleteDoc(F.doc(as('boss'), 'posts', g1)));
const clear = (by, ...ids) => { const db = as(by), b = F.writeBatch(db); ids.forEach((id) => { b.delete(F.doc(db, 'posts', id)); for (let i = 0; i < 3; i++) b.delete(F.doc(db, 'photos', `${id}_${i}`)); }); return b.commit(); };
await yes('관리자가 글과 사진 지우기', clear('boss', g1));
const many = Array.from({ length: 10 }, () => pid());
for (const id of many) await withPics([10, 10, 10], { id });
await no('쓴 사람이 글과 사진을 바로 지우기', clear('pic', many[0]));
await yes('탈퇴할 때 글 10개 한꺼번에 삭제', (async () => { const db = as('pic'), b = F.writeBatch(db); many.forEach((id) => b.update(F.doc(db, 'posts', id), { hidden: true, gone: true, goneAt: now(), goneBy: 'left' })); return b.commit(); })());
await yes('관리자가 글 10개와 사진 30장 한꺼번에 완전히 지우기', clear('boss', ...many));

// 출석과 등급
{
  await raw(async (db) => { for (const u of ['day', 'dey']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
  const today = Math.floor((Date.now() + 324e5) / 864e5), go = (x, uid = 'day', who = uid) => F.updateDoc(F.doc(as(uid), 'users', who), { ...(x.days && { xp: x.days * 8 }), ...x });
  await no('출석을 한꺼번에 여러 날', go({ days: 5, day: today }));
  await no('내일 날짜로 출석', go({ days: 1, day: today + 1 }));
  await no('어제 날짜로 출석', go({ days: 1, day: today - 1 }));
  await no('날짜 없이 출석', go({ days: 1 }));
  await no('남의 출석', go({ days: 1, day: today }, 'dey', 'day'));
  for (const xp of [0, 7, 9, 50, '8', F.deleteField()]) await no(`출석하고 경험치 ${xp}`, go({ days: 1, day: today, xp }));
  await no('출석 없이 경험치만', go({ xp: 8 }));
  await yes('첫 출석', go({ days: 1, day: today }));
  await no('같은 날 두 번 출석', go({ days: 2, day: today }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'day'), { day: today - 1 }));
  await no('출석 일수 그대로', go({ days: 1, day: today }));
  await yes('다음 날 출석', go({ days: 2, day: today }));
  await no('출석 없이 등급 오른 때만', go({ lvAt: now() }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'day'), { day: today - 1 }));
  await no('등급 오른 때를 마음대로', go({ days: 3, day: today, lvAt: old() })); await yes('출석하면서 등급 오른 때', go({ days: 3, day: today, lvAt: now() }));
  // 끈 알림
  const mute = (list, n, uid = 'day', who = uid, x = {}) => go({ mute: list, mDay: today, mN: n, ...x }, uid, who);
  await yes('알림 끄기', mute(['like', 'level'], 1)); await yes('알림 모두 끄기', mute(['comment', 'reply', 'like', 'level'], 2)); await yes('알림 다시 켜기', mute([], 3));
  await no('횟수를 올리지 않고', mute(['like'], 3)); await no('없는 종류', mute(['x'], 4)); await no('목록이 아닌 값', mute('like', 4)); await no('다섯 개', mute(['like', 'like', 'like', 'like', 'like'], 4)); await no('남의 알림', mute(['like'], 1, 'dey', 'day')); await no('다른 값과 함께', mute(['like'], 4, 'day', 'day', { days: 99 })); await no('횟수 없이', go({ mute: ['like'] }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'day'), { mN: 29 })); await yes('서른 번째', mute([], 30)); await no('서른한 번째', mute([], 31));
  await yes('등급을 붙인 글', write('day', { lv: 1 })); await rest('day'); await no('3일 출석하고 2등급이라고 적은 글', write('day', { lv: 2 }));
  const level = (xp) => raw((db) => F.updateDoc(F.doc(db, 'users', 'day'), { xp, lastAt: old(), postAt: F.deleteField(), pDay: F.deleteField(), pN: F.deleteField() }));
  for (const [xp, lv] of [[0, 1], [49, 1], [50, 2], [239, 2], [240, 3], [799, 3], [800, 4], [1599, 4], [1600, 5], [2999, 5], [3000, 6], [99999, 6]]) { await level(xp); await no(`경험치 ${xp}에 ${lv + 1}등급`, write('day', { lv: lv + 1 })); await yes(`경험치 ${xp}에 ${lv}등급`, write('day', { lv })); }
  await level(50); await yes('등급을 적지 않은 글', write('day')); await level(50);
  // 경험치를 두기 전에 가입한 사람: 출석 하루가 8
  const before = (days) => raw((db) => F.updateDoc(F.doc(db, 'users', 'day'), { days, xp: F.deleteField(), day: today - 1, lastAt: old(), postAt: F.deleteField(), pDay: F.deleteField(), pN: F.deleteField() }));
  for (const [days, lv] of [[6, 1], [7, 2], [29, 2], [30, 3], [100, 4], [200, 5]]) { await before(days); await no(`출석만 ${days}일에 ${lv + 1}등급`, write('day', { lv: lv + 1 })); await yes(`출석만 ${days}일에 ${lv}등급`, write('day', { lv })); }
  await before(6); await no('옮기며 더 받기', go({ days: 7, day: today, xp: 57 })); await yes('옮기며 출석', go({ days: 7, day: today, xp: 56, lvAt: now() })); await level(50);
  for (const lv of [0, 10, '2', 2.5]) { await rest('day'); await no(`이상한 등급 ${lv}`, write('day', { lv })); }
}

// 별명 바꾸기
{
  await raw(async (db) => { for (const [u, name] of [['nam', '나나'], ['nem', '네네'], ['nom', 'no m']]) { await F.setDoc(F.doc(db, 'users', u), { name, key: leftId(u), joinedAt: old(), lastAt: old() }); await F.setDoc(F.doc(db, 'names', keyOf(name)), { uid: u }); } });
  const rename = (uid, was, name, { drop = true, take = true, x = {} } = {}) => { const db = as(uid), b = F.writeBatch(db); b.update(F.doc(db, 'users', uid), { name, nameAt: now(), ...x }); if (take) b.set(F.doc(db, 'names', keyOf(name)), { uid }); if (drop) b.delete(F.doc(db, 'names', keyOf(was))); return b.commit(); };
  await no('다른 사람이 쓰는 별명으로', rename('nam', '나나', '네네'));
  await no('전 별명을 내놓지 않고', rename('nam', '나나', '나비', { drop: false }));
  await no('새 별명을 맡지 않고', rename('nam', '나나', '나비', { take: false }));
  await no('운영자로 보이는 별명으로', rename('nam', '나나', '운영자님'));
  await no('쓸 수 없는 글자로', rename('nam', '나나', '나!비'));
  await no('다른 칸도 함께', rename('nam', '나나', '나비', { x: { days: 100 } }));
  await no('회원 정보 없이 별명만 풀기', F.deleteDoc(F.doc(as('nam'), 'names', '나나')));
  const post = pid(), said = cid(), theirs = pid(), seed = (col, id, uid) => raw((db) => F.setDoc(F.doc(db, col, id), { uid, name: '나나', staff: false, title: '글', tag: '자유', board: 'user', parent: post, body: '글', createdAt: old(), hidden: false, reports: 0 }));
  await seed('posts', post, 'nam'); await seed('comments', said, 'nam'); await seed('posts', theirs, 'nem');
  const fix = (col, id, x) => F.updateDoc(F.doc(as('nam'), col, id), x);
  await yes('별명 바꾸기', rename('nam', '나나', '나비'));
  await no('30일 안에 다시 바꾸기', rename('nam', '나비', '나방'));
  await yes('내 예전 글의 별명 고치기', fix('posts', post, { name: '나비' }));
  await yes('내 예전 댓글의 별명 고치기', fix('comments', said, { name: '나비' }));
  await no('이미 고친 글을 다시 저장하기', fix('posts', post, { name: '나비' }));
  await no('이미 고친 댓글을 다시 저장하기', fix('comments', said, { name: '나비' }));
  await no('글에 다른 별명 적기', fix('posts', post, { name: '네네' }));
  await no('남의 글의 별명 고치기', fix('posts', theirs, { name: '나비' }));
  await no('별명과 함께 운영자 표시', fix('posts', post, { name: '나비', staff: true }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'nam'), { nameAt: F.Timestamp.fromMillis(Date.now() - 31 * 864e5) }));
  await yes('30일 뒤 다시 바꾸기', rename('nam', '나비', '나나'));
  await yes('띄어쓰기만 바꾸기', rename('nom', 'no m', 'NoM', { drop: false, take: false }));
  await ban('boss', 'nem');
  await no('이용이 제한된 사람이 바꾸기', rename('nem', '네네', '노노'));
}

// 아티스트 소식
{
  const link = 'https://example.com/a', news = (x = {}) => ({ board: 'news', sources: [link], ai: true, ...x });
  await raw((db) => F.setDoc(F.doc(db, 'users', 'nws'), { name: 'nws', key: leftId('nws'), joinedAt: old(), lastAt: old() }));
  await rest('boss'); await yes('관리자가 소식 올리기', write('boss', news()));
  await yes('관리자는 20초를 기다리지 않음', write('boss', news({ sources: [link, link, link] })));
  await rest('nws'); await no('회원이 소식 올리기', write('nws', news()));
  await rest('nws'); await no('회원 글에 출처', write('nws', { sources: [link] }));
  const cover = { img: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/a1/c5/24/x/A.jpg/600x600bb.jpg', link: 'https://music.apple.com/kr/album/%E6%98%A5-single/1681216905', name: '가수 - 앨범' };
  const badCovers = { '다른 사이트 그림': { img: 'https://evil.example/a.jpg' }, '주소를 흉내 낸 그림': { img: 'https://is1-ssl.mzstatic.com.evil.example/image/thumb/a.jpg' }, '스크립트 링크': { link: 'javascript:alert(1)' }, '다른 링크': { link: 'https://evil.example/kr/album/1' }, '빈 이름': { name: ' ' }, '다른 칸': { x: 1 }, '긴 주소': { img: `${cover.img}${'a'.repeat(400)}` } };
  await yes('앨범 표지가 있는 소식', write('boss', news({ cover }))); await rest('nws'); await no('회원 글에 앨범 표지', write('nws', { cover })); await no('글자로 된 표지', write('boss', news({ cover: 'x' })));
  for (const [k, x] of Object.entries(badCovers)) await no(`이상한 앨범 표지: ${k}`, write('boss', news({ cover: { ...cover, ...x } })));
  await rest('nws'); await no('회원 글에 AI 표시', write('nws', { ai: true }));
  for (const sources of [[], [link, link, link, link], ['javascript:alert(1)'], [5], link, [`https://${'a'.repeat(500)}`]]) await no(`이상한 출처 ${JSON.stringify(sources).slice(0, 30)}`, write('boss', news({ sources })));
  await yes('회원이 소식 목록 보기', Q(as('bob'), 'posts', F.where('hidden', '==', false), F.where('board', '==', 'news'), F.limit(20)));

  const key = 'a'.repeat(64), sha = (t) => createHash('sha256').update(t).digest('hex'), id = () => sha(rand() + rand()).slice(0, 32);
  const setKey = (uid, x = {}) => F.setDoc(F.doc(as(uid), 'settings', 'news'), { key, at: now(), ...x });
  const draft = (x = {}, { at = id(), by = key, sig, db = newsPc() } = {}) => { const d = { title: '초안', body: '내용', tag: '정보', sources: [link], state: 'new', createdAt: now(), ...x }; return F.setDoc(F.doc(db, 'drafts', at), { ...d, sig: sig ?? sha(`${by}|${at}|${d.title}|${d.body}`) }); };
  await no('열쇠를 만들기 전의 초안', draft());
  await no('회원이 열쇠 만들기', setKey('nws')); await no('짧은 열쇠', setKey('boss', { key: 'abc' })); await yes('관리자가 열쇠 만들기', setKey('boss'));
  await no('방문자가 열쇠 보기', F.getDoc(F.doc(guest(), 'settings', 'news'))); await no('회원이 열쇠 보기', F.getDoc(F.doc(as('nws'), 'settings', 'news'))); await yes('관리자가 열쇠 보기', F.getDoc(F.doc(as('boss'), 'settings', 'news')));
  const at = id();
  for (const [name, db] of Object.entries({ '로그인하지 않은 사람': guest(), 회원: as('nws'), 관리자: as('boss'), '게시판 동기화 계정': program('board-sync'), 'Google로 로그인한 같은 주소': program('news-pc', 'google.com') })) await no(`${name}의 서명한 초안`, draft({}, { db }));
  await yes('서명이 맞는 초안', draft({}, { at }));
  await no('같은 기사의 초안을 다시', draft({}, { at }));
  await no('다른 열쇠로 서명', draft({}, { by: 'b'.repeat(64) })); await no('서명 없이', draft({}, { sig: '' })); await no('다른 초안의 서명', draft({}, { sig: sha(`${key}|${at}|초안|내용`) }));
  {
    const mine = id(), other = id(), plain = id(), row = { uid: 'boss', name: 'boss', staff: true, board: 'news', title: '제목', tag: '정보', body: '글', sources: [link], createdAt: old(), hidden: false, reports: 0 };
    await raw(async (db) => { await F.setDoc(F.doc(db, 'posts', mine), row); await F.setDoc(F.doc(db, 'posts', other), { ...row, uid: 'nws' }); await F.setDoc(F.doc(db, 'posts', plain), { ...row, board: 'user' }); });
    const fix = async (uid, at, x) => { await rest(uid); const db = as(uid), b = F.writeBatch(db); b.update(F.doc(db, 'posts', at), { title: '고침', body: '고침', tag: '정보', editedAt: now(), ...x }); b.update(F.doc(db, 'users', uid), await userMark(uid, `edit_${at}`)); return b.commit(); };
    await yes('올린 소식에 앨범 표지 넣기', fix('boss', mine, { cover })); await yes('표지는 두고 글만 고치기', fix('boss', mine, {})); await yes('앨범 표지 빼기', fix('boss', mine, { cover: F.deleteField() }));
    await no('올린 소식에 이상한 표지', fix('boss', mine, { cover: { ...cover, img: 'https://evil.example/a.jpg' } })); await no('소식이 아닌 글에 표지', fix('boss', plain, { cover })); await no('관리자가 아닌 사람이 표지 넣기', fix('nws', other, { cover })); await no('남이 올린 소식의 표지', fix('boss', other, { cover })); await no('표지와 출처를 함께 고치기', fix('boss', mine, { cover, sources: [link, link] }));
  }
  await yes('앨범 표지가 있는 초안', draft({ cover })); await no('이상한 앨범 표지가 있는 초안', draft({ cover: { ...cover, link: 'https://evil.example/' } }));
  await no('바로 올린 것으로 표시한 초안', draft({ state: 'posted' })); await no('긴 초안', draft({ body: '가'.repeat(1001) })); await no('출처 없는 초안', draft({ sources: [] })); await no('다른 칸이 있는 초안', draft({ board: 'news' }));
  const list = (db) => Q(db, 'drafts', F.where('state', '==', 'new'), F.limit(100));
  await no('방문자가 초안 보기', list(guest())); await no('회원이 초안 보기', list(as('nws'))); await yes('관리자가 초안 보기', list(as('boss')));
  const mark = (uid, x) => F.updateDoc(F.doc(as(uid), 'drafts', at), x);
  await no('회원이 초안 버리기', mark('nws', { state: 'dropped', doneAt: now() })); await no('초안의 서명 바꾸기', mark('boss', { sig: 'x' }));
  await yes('관리자가 초안 버리기', mark('boss', { state: 'dropped', doneAt: now() })); await no('버린 기사의 초안을 다시', draft({}, { at }));

  // 예약
  const T = F.Timestamp.fromMillis, H = 36e5, when = (ms, x = {}, uid = 'boss') => write(uid, news({ createdAt: T(ms), ...x }), { id: pid(ms) });
  const soon = Date.now() + 2 * H, bid = pid(soon);
  const wait = { booked: true, hidden: true }; await yes('소식 예약', write('boss', news({ createdAt: T(soon), ...wait }), { id: bid })); await rest('nws'); await no('회원이 예약', when(soon, wait, 'nws')); await rest('nws'); await no('회원이 자유글 예약', write('nws', { createdAt: T(soon), ...wait }, { id: pid(soon) })); await rest('nws'); await no('회원이 예약한 것처럼 숨긴 글', write('nws', wait)); await rest('nws'); await no('회원이 숨긴 글 올리기', write('nws', { hidden: true }));
  await no('숨기지 않은 예약', when(soon, { booked: true })); await no('예약 표시가 없는 예약', when(soon)); await no('예약 표시 없이 숨긴 예약', when(soon, { hidden: true })); await no('이상한 예약 표시', when(soon, { booked: 'x', hidden: true })); await no('바로 올리는 소식에 예약 표시', write('boss', news(wait)));
  await no('유튜브 게시판에 예약', write('boss', { board: 'channel', createdAt: T(soon), ...wait }, { id: pid(soon) })); await no('지난 시각으로 예약', when(Date.now() - 5 * H, wait)); await no('두 달 뒤로 예약', when(Date.now() + 60 * 864e5, wait));
  await no('번호와 시각이 다른 예약', write('boss', news({ createdAt: T(soon), ...wait }), { id: pid(soon + H) })); await no('번호만 앞당긴 소식', write('boss', news(), { id: pid(soon) }));
  await no('방문자가 예약한 소식 열기', F.getDoc(F.doc(guest(), 'posts', bid))); await no('회원이 예약한 소식 열기', F.getDoc(F.doc(as('nws'), 'posts', bid))); await yes('관리자가 예약한 소식 열기', F.getDoc(F.doc(as('boss'), 'posts', bid)));
  const later = (db, ...x) => Q(db, 'posts', F.where('booked', '==', true), ...x, F.limit(100));
  await yes('예약 목록', later(as('boss'))); await yes('자동 실행이 때가 된 예약 찾기', later(program('board-sync'), F.orderBy(F.documentId()), F.startAt(String(9999999999999 - Date.now())))); await no('회원이 예약 목록 보기', later(as('nws'))); await no('방문자가 예약 목록 보기', later(guest())); await no('소식 PC가 예약 목록 보기', later(newsPc()));
  await yes('회원 목록에 예약한 소식이 없음', Q(as('nws'), 'posts', F.where('hidden', '==', false), F.where('board', '==', 'news'), F.limit(100)).then(({ docs }) => { if (docs.some((d) => d.id === bid)) throw new Error('보임'); }));
  // 때가 된 예약을 보이게 하기
  const show = (db, at, x = {}) => F.updateDoc(F.doc(db, 'posts', at), { hidden: false, booked: F.deleteField(), ...x }), row = (x) => ({ uid: 'boss', name: 'boss', staff: true, board: 'news', title: '제목', tag: '정보', body: '글', sources: [link], createdAt: T(Date.now() - 6e4), hidden: true, booked: true, reports: 0, ...x });
  const d0 = pid(Date.now() - 6e4), d1 = pid(Date.now() - 7e4), gone0 = pid(Date.now() - 8e4);
  await raw(async (db) => { await F.setDoc(F.doc(db, 'posts', d0), row()); await F.setDoc(F.doc(db, 'posts', d1), row()); const { booked, ...rest0 } = row(); await F.setDoc(F.doc(db, 'posts', gone0), rest0); });
  const auto = program('board-sync');
  await no('때가 되기 전에 자동 실행이 보이게 하기', show(auto, bid)); await no('때가 되기 전에 관리자가 예약 표시만 빼기', F.updateDoc(F.doc(as('boss'), 'posts', bid), { booked: F.deleteField() }));
  await no('회원이 때가 된 예약 보이게 하기', show(as('nws'), d0)); await no('소식 PC가 때가 된 예약 보이게 하기', show(newsPc(), d0)); await no('방문자가 때가 된 예약 보이게 하기', show(guest(), d0));
  await no('자동 실행이 글까지 바꾸기', show(auto, d0, { title: '바꿈' })); await no('자동 실행이 예약 표시만 빼기', F.updateDoc(F.doc(auto, 'posts', d0), { booked: F.deleteField() })); await no('자동 실행이 신고로 숨긴 글 보이게 하기', show(auto, gone0));
  await yes('때가 된 예약을 자동 실행이 보이게 하기', show(auto, d0)); await yes('때가 된 예약을 관리자가 보이게 하기', show(as('boss'), d1)); await yes('회원이 올라온 예약 소식 열기', F.getDoc(F.doc(as('nws'), 'posts', d0)));
  const d2 = id(), up = (uid, x) => F.updateDoc(F.doc(as(uid), 'drafts', d2), x), back = { title: '고침', body: '고친 내용', tag: '공연', sources: [link], state: 'new', doneAt: F.deleteField(), post: F.deleteField() };
  await yes('초안', draft({}, { at: d2 })); await no('예약하지 않은 초안의 내용 바꾸기', up('boss', { ...back })); await yes('초안을 예약으로', up('boss', { state: 'posted', doneAt: now(), post: bid }));
  await no('회원이 예약 취소', up('nws', back)); await no('빈 제목으로 되돌리기', up('boss', { ...back, title: '' })); await no('이상한 출처로 되돌리기', up('boss', { ...back, sources: ['x'] })); await no('이상한 표지로 되돌리기', up('boss', { ...back, cover: { img: 'x' } })); await yes('예약 취소', up('boss', { ...back, cover })); await yes('예약한 글 지우기', F.deleteDoc(F.doc(as('boss'), 'posts', bid)));

  // PC의 상태와 불러오기 요청
  let tick = Date.now();
  const say = (x = {}, { by = key, db = newsPc(), sig, more = {} } = {}) => { const d = { state: 'ready', n: 0, t: ++tick, ask: 0, doneAt: 0, pub: 'P', ...x }; return F.setDoc(F.doc(db, 'settings', 'newsState'), { ...d, ask: T(d.ask), doneAt: T(d.doneAt), at: now(), sig: sig ?? sha(`${by}|state|${d.state}|${d.n}|${d.t}|${d.ask}|${d.doneAt}|${d.pub}`), ...more }); };
  const call = (uid, x = {}) => F.setDoc(F.doc(as(uid), 'settings', 'newsAsk'), { at: now(), ...x });
  await no('PC가 연결되기 전의 요청', call('boss')); await no('틀린 열쇠의 상태', say({}, { by: 'b'.repeat(64) })); await no('로그인하지 않은 사람의 상태', say({}, { db: guest() })); await no('회원의 상태', say({}, { db: as('nws') })); await yes('PC 상태', say());
  await no('예전 상태를 다시 보내기', say({ t: tick })); await no('시각이 먼 상태', say({ t: Date.now() + 36e5 })); await no('모르는 상태', say({ state: 'x' })); await no('다른 칸', say({}, { more: { x: 1 } })); await no('관리자도 서명 없이는', say({}, { db: as('boss'), sig: 'x' }));
  await no('방문자가 상태 보기', F.getDoc(F.doc(guest(), 'settings', 'newsState'))); await no('회원이 상태 보기', F.getDoc(F.doc(as('nws'), 'settings', 'newsState'))); await yes('관리자가 상태 보기', F.getDoc(F.doc(as('boss'), 'settings', 'newsState')));
  await no('회원이 요청', call('nws')); await no('방문자가 요청', F.setDoc(F.doc(guest(), 'settings', 'newsAsk'), { at: now() })); await no('다른 칸이 있는 요청', call('boss', { x: 1 })); await yes('관리자가 요청', call('boss')); await no('끝나기 전에 다시 요청', call('boss'));
  const heard = (db) => F.getDoc(F.doc(db, 'settings', 'newsAsk'));
  await no('방문자가 요청 읽기', heard(guest())); await no('회원이 요청 읽기', heard(as('nws'))); await no('게시판 동기화 계정이 요청 읽기', heard(program('board-sync'))); await yes('관리자가 요청 읽기', heard(as('boss')));
  await yes('PC가 요청 읽기', heard(newsPc())); const asked = (await heard(newsPc())).data().at.toMillis();
  await yes('만드는 중', say({ state: 'busy' })); await no('만드는 중에 요청', call('boss')); await yes('끝남', say({ ask: asked, n: 3, doneAt: Date.now() })); await yes('끝난 뒤 다시 요청', call('boss'));
  await yes('쉬는 중', say({ state: 'off', ask: Date.now() + 1000 })); await no('쉬는 중에 요청', call('boss'));
  await yes('다시 켬', say({ ask: Date.now() + 1000 })); await raw((db) => F.updateDoc(F.doc(db, 'settings', 'newsState'), { at: T(Date.now() - 13 * 6e4) })); await no('PC가 꺼졌을 때 요청', call('boss'));

  // 알림
  const push = (uid, x = {}, at = id()) => F.setDoc(F.doc(uid ? as(uid) : guest(), 'pushes', at), { box: 'abc', at: now(), ...x }), mine = id();
  await yes('관리자가 알림 켜기', push('boss', {}, mine)); await yes('다시 저장', push('boss', { box: 'x' }, mine)); await no('회원이 알림 켜기', push('nws')); await no('방문자가 알림 켜기', push('')); await no('긴 값', push('boss', { box: 'a'.repeat(2001) })); await no('다른 칸이 있는 알림', push('boss', { uid: 'x' }));
  await yes('PC가 알림 목록 읽기', Q(newsPc(), 'pushes', F.limit(50))); await no('한꺼번에 많이 읽기', Q(newsPc(), 'pushes', F.limit(51))); await no('방문자가 알림 목록 읽기', Q(guest(), 'pushes', F.limit(50))); await no('회원이 알림 목록 읽기', Q(as('nws'), 'pushes', F.limit(50))); await no('게시판 동기화 계정이 알림 목록 읽기', Q(program('board-sync'), 'pushes', F.limit(50))); await no('회원이 알림 끄기', F.deleteDoc(F.doc(as('nws'), 'pushes', mine))); await yes('알림 끄기', F.deleteDoc(F.doc(as('boss'), 'pushes', mine)));
}

// 도배: 화면을 거치지 않고 저장소에 바로 쓰는 경우
{
  const DAY = 864e5, ago = (ms) => F.Timestamp.fromMillis(Date.now() - ms);
  const member = (u, joined = 30 * DAY, x = {}) => raw((db) => F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: ago(joined), lastAt: old(), ...x }));
  const row = (u, x = {}) => ({ uid: u, name: u, staff: false, body: '도배', createdAt: now(), hidden: false, reports: 0, ...x }), postRow = (u) => row(u, { board: 'user', title: '도배', tag: '자유' });
  const put = (db, col, id, x) => F.setDoc(F.doc(db, col, id), x);
  for (const u of ['fl1', 'fl2', 'fl3', 'fl4', 'fl5']) await member(u);
  const p = pid(); await raw((db) => put(db, 'posts', p, { ...postRow('fl5'), createdAt: old() }));
  const many = async (u, make, what) => { const db = as(u), b = F.writeBatch(db), first = make(b, db); b.update(F.doc(db, 'users', u), await userMark(u, what(first))); return b.commit(); };
  const posts = (k) => (b, db) => { const ids = Array.from({ length: k }, () => pid()); ids.forEach((id) => b.set(F.doc(db, 'posts', id), postRow('fl1'))); return ids.at(-1); };
  await no('한 번에 글 2개', many('fl1', posts(2), (id) => `posts_${id}`)); await no('한 번에 글 200개', many('fl1', posts(200), (id) => `posts_${id}`));
  await no('한 번에 댓글 2개', many('fl2', (b, db) => { const ids = [cid(), cid()]; ids.forEach((id) => b.set(F.doc(db, 'comments', id), row('fl2', { parent: p }))); return ids[0]; }, (id) => `comments_${id}`));
  await no('글과 댓글을 한 번에', many('fl2', (b, db) => { const id = pid(); b.set(F.doc(db, 'posts', id), postRow('fl2')); b.set(F.doc(db, 'comments', cid()), row('fl2', { parent: p })); return id; }, (id) => `posts_${id}`));
  await no('글 두 개를 한 번에 고치기', (async () => { const ids = [pid(), pid()]; await raw(async (db) => { for (const id of ids) await put(db, 'posts', id, { ...postRow('fl2'), createdAt: old() }); }); return many('fl2', (b, db) => { ids.forEach((id) => b.update(F.doc(db, 'posts', id), { title: 'x', body: 'x', tag: '정보', editedAt: now() })); return ids[0]; }, (id) => `edit_${id}`); })());
  await no('다른 문서를 적고 쓰기', write('fl1', {}, { more: { lastId: `posts_${pid()}` } })); await no('예전 화면처럼 때만 적기', (async () => { const db = as('fl1'), b = F.writeBatch(db); b.set(F.doc(db, 'posts', pid()), postRow('fl1')); b.update(F.doc(db, 'users', 'fl1'), { lastAt: now() }); return b.commit(); })());
  // 하루 개수
  const at = (u, wN, x = {}) => raw((db) => F.updateDoc(F.doc(db, 'users', u), { wDay: dayNow, wN, lastAt: old(), postAt: F.deleteField(), pDay: F.deleteField(), pN: F.deleteField(), cDay: F.deleteField(), cN: F.deleteField(), ...x }));
  await at('fl3', 99); await yes('백 번째 글', write('fl3')); await rest('fl3'); await no('백한 번째 글', write('fl3')); await no('백한 번째 댓글', write('fl3', { parent: p }));
  await no('횟수를 1로 되돌리기', write('fl3', {}, { more: { wN: 1 } })); await no('횟수를 그대로 두기', write('fl3', {}, { more: { wN: 100 } })); await no('내일로 적고 1부터', write('fl3', {}, { more: { wDay: dayNow + 1, wN: 1 } })); await no('어제로 적고 1부터', write('fl3', {}, { more: { wDay: dayNow - 1, wN: 1 } })); await no('횟수만 지우기', F.updateDoc(F.doc(as('fl3'), 'users', 'fl3'), { wN: 0 }));
  await at('fl3', 100, { wDay: dayNow - 1 }); await yes('다음 날에는 다시 1부터', write('fl3'));
  await member('fl6', 23 * 36e5); await at('fl6', 19); await yes('가입한 날 스무 번째 글', write('fl6')); await rest('fl6'); await no('가입한 날 스물한 번째 글', write('fl6'));
  await at('boss', 500); await yes('관리자는 세지 않음', write('boss'));
  // 하루에 올릴 수 있는 글: 등급마다 다름
  const GRADE = [[0, 3, 1, 10, 60], [49, 3, 1, 10, 60], [50, 5, 2, 15, 60], [239, 5, 2, 15, 60], [240, 7, 5, 30, 30], [800, 10, 10, 40, 20], [1600, 15, 15, 50, 10], [2999, 15, 15, 50, 10], [3000, 20, 20, 60, 10]]; // 경험치, 좋아요, 글, 댓글, 글 간격(분)
  await member('gr1', 400 * DAY); const gradeIs = (x) => raw((db) => F.updateDoc(F.doc(db, 'users', 'gr1'), { lastAt: old(), postAt: ago(2 * 36e5), ...x })), more1 = (x) => ({ more: x });
  for (const [xp, , max, talks, gap] of GRADE) {
    const none = { wDay: F.deleteField(), wN: F.deleteField(), cDay: F.deleteField(), cN: F.deleteField() };
    await gradeIs({ ...none, xp, pDay: dayNow, pN: max - 1 }); await yes(`${xp}: ${max}번째 글`, write('gr1')); await gradeIs({ xp }); await no(`${xp}: ${max + 1}번째 글`, write('gr1')); await yes(`${xp}: 글을 다 써도 댓글`, write('gr1', { parent: p }));
    await gradeIs({ ...none, xp, cDay: dayNow, cN: talks - 1 }); await yes(`${xp}: ${talks}번째 댓글`, write('gr1', { parent: p })); await gradeIs({ xp }); await no(`${xp}: ${talks + 1}번째 댓글`, write('gr1', { parent: p }));
    await gradeIs({ ...none, xp, pDay: dayNow - 1, pN: 1, postAt: ago((gap - 1) * 6e4) }); await no(`${xp}: ${gap - 1}분 뒤 글`, write('gr1')); await gradeIs({ xp, postAt: ago(gap * 6e4 + 5e3) }); await yes(`${xp}: ${gap}분 뒤 글`, write('gr1'));
  }
  // 경험치: 올린 것이 있을 때, 정해진 만큼만
  const zero = { xp: 100, pDay: F.deleteField(), pN: F.deleteField(), cDay: F.deleteField(), cN: F.deleteField(), wDay: F.deleteField(), wN: F.deleteField() }, talk = { parent: p };
  await gradeIs(zero); for (const xp of [100, 102, 104, 3000, F.deleteField()]) await no(`첫 글에 경험치 ${xp}`, write('gr1', {}, more1({ xp }))); await yes('첫 글 3', write('gr1')); await gradeIs({}); await no('둘째 글에도 3', write('gr1', {}, more1({ xp: 106 }))); await yes('둘째 글 0', write('gr1'));
  await gradeIs(zero); await no('첫 댓글에 2', write('gr1', talk, more1({ xp: 102 }))); await yes('첫 댓글 1', write('gr1', talk)); await gradeIs({}); await yes('둘째 댓글 1', write('gr1', talk)); await gradeIs({}); await no('셋째 댓글에도 1', write('gr1', talk, more1({ xp: 103 }))); await yes('셋째 댓글 0', write('gr1', talk));
  await gradeIs({}); await no('댓글 수를 적지 않기', write('gr1', talk, more1({ cDay: dayNow, cN: 3, xp: 102 }))); await no('댓글 수를 1로 되돌리기', write('gr1', talk, more1({ cN: 1, xp: 103 }))); await no('글을 쓰며 댓글 수 줄이기', write('gr1', {}, more1({ cDay: dayNow, cN: 0 }))); await no('글을 쓰며 댓글 번호로 속이기', write('gr1', {}, more1({ lastId: 'comments_' + cid() })));
  const alone = async (what) => F.updateDoc(F.doc(as('gr1'), 'users', 'gr1'), await userMark('gr1', what));
  await gradeIs(zero); await no('글 없이 횟수와 경험치만', alone(`posts_${pid()}`)); await no('댓글 없이 횟수와 경험치만', alone(`comments_${cid()}`)); await no('예전 글을 적고 경험치만', alone(`posts_${p}`)); await no('좋아요 없이 경험치만', (async () => F.updateDoc(F.doc(as('gr1'), 'users', 'gr1'), await likeMark('gr1', p)))()); await no('고친다고 적고 경험치', (async () => F.updateDoc(F.doc(as('gr1'), 'users', 'gr1'), await userMark('gr1', `edit_${p}`, { xp: 103 })))());
  await no('등급 오른 때를 마음대로', write('gr1', {}, more1({ lvAt: old() }))); await gradeIs({ xp: 238 }); await yes('글을 써서 등급이 오름', write('gr1', {}, more1({ lvAt: now() })));
  await gradeIs({ ...zero, days: 7, xp: 56, pDay: dayNow, pN: 1 });
  await no('글 수를 적지 않기', write('gr1', {}, more1({ pDay: dayNow, pN: 1 }))); await no('글 수를 1로 되돌리기', write('gr1', {}, more1({ pN: 0 }))); await no('내일로 적고 글 1부터', write('gr1', {}, more1({ pDay: dayNow + 1, pN: 1 }))); await no('글 수를 지우기', write('gr1', {}, more1({ pDay: F.deleteField(), pN: F.deleteField() })));
  await no('댓글을 쓰며 글 수 줄이기', write('gr1', { parent: p }, more1({ pN: 0 }))); await no('댓글을 쓰며 글 날짜 바꾸기', write('gr1', { parent: p }, more1({ pDay: dayNow - 1 }))); await no('글 수만 지우기', F.updateDoc(F.doc(as('gr1'), 'users', 'gr1'), { pN: F.deleteField() }));
  await no('글을 쓰며 출석 일수 올리기', write('gr1', {}, more1({ days: 365 }))); await no('출석 일수만 올리기', F.updateDoc(F.doc(as('gr1'), 'users', 'gr1'), { days: 365 }));
  await yes('그대로 쓰면 두 번째 글', write('gr1')); await gradeIs({ pDay: dayNow - 1, pN: 2 }); await yes('다음 날에는 글도 다시 1부터', write('gr1'));
  // 좋아요
  const heart = async (u, id, on = true, x = {}) => { const db = as(u), b = F.writeBatch(db), l = F.doc(db, 'likes', `${id}_${u}`); if (on) b.set(l, { uid: u, createdAt: now(), off: false, day: dayNow }); else b.delete(l); b.update(F.doc(db, 'posts', id), { likes: F.increment(on ? 1 : -1), hot: false }); if (on && x) b.update(F.doc(db, 'users', u), await likeMark(u, id, x)); return b.commit(); };
  await no('횟수를 적지 않은 좋아요', heart('fl4', p, true, null)); await no('다른 글을 적은 좋아요', heart('fl4', p, true, { likeId: pid() }));
  const more = [pid(), pid()]; for (const id of more) await raw((db) => put(db, 'posts', id, { ...postRow('fl3'), createdAt: old() }));
  const lastLikes = (x) => raw((db) => F.updateDoc(F.doc(db, 'users', 'fl4'), { lDay: dayNow, ...x }));
  for (const [xp, max] of GRADE) {
    await lastLikes({ xp, lN: max - 1 }); await yes(`${xp}: ${max}번째 좋아요`, heart('fl4', p)); await yes(`${xp}: 거두기는 세지 않음`, heart('fl4', p, false)); await lastLikes({ xp }); await no(`${xp}: ${max + 1}번째 좋아요`, heart('fl4', more[0]));
  }
  await lastLikes({ xp: 10, lN: 0 }); for (const xp of [10, 12, 3000, F.deleteField()]) await no(`첫 좋아요에 경험치 ${xp}`, heart('fl4', p, true, { xp })); await yes('첫 좋아요 1', heart('fl4', p)); await yes('둘째 좋아요 1', heart('fl4', more[0])); await no('셋째 좋아요에도 1', heart('fl4', more[1], true, { xp: 13 })); await no('횟수를 그대로 두기', heart('fl4', more[1], true, { lN: 2 })); await no('어제로 적기', heart('fl4', more[1], true, { lDay: dayNow - 1, lN: 1 })); await yes('셋째 좋아요 0', heart('fl4', more[1]));
  await no('좋아요를 누르며 출석 일수 올리기', heart('fl4', p, true, { days: 365 })); await no('좋아요 횟수만 줄이기', F.updateDoc(F.doc(as('fl4'), 'users', 'fl4'), { lN: 0 }));
  await heart('fl4', more[1], false); await lastLikes({ lDay: dayNow - 1, lN: 3 }); await yes('다음 날에는 다시 1부터', heart('fl4', more[1]));
  // 새 댓글 확인
  const seen = () => F.updateDoc(F.doc(as('fl5'), 'users', 'fl5'), { seenAt: now() });
  await yes('확인한 때', seen()); await no('바로 다시 확인', seen()); await raw((db) => F.updateDoc(F.doc(db, 'users', 'fl5'), { seenAt: ago(301e3) })); await yes('5분 뒤 확인', seen());
  // 사진만 남기기
  const g = pid(); await yes('사진 세 장', withPics([10, 10, 10], { id: g, by: 'pic' }));
  const strip = (...left) => { const db = as('boss'), b = F.writeBatch(db); b.delete(F.doc(db, 'posts', g)); [0, 1, 2].filter((i) => !left.includes(i)).forEach((i) => b.delete(F.doc(db, 'photos', `${g}_${i}`))); return b.commit(); };
  await no('둘째 사진을 남기고 글 지우기', strip(1)); await no('셋째 사진을 남기고 글 지우기', strip(2)); await yes('사진과 함께 지우기', strip());
  // 문의와 제보: 사람마다 하루에 한 번
  for (const [kind, x] of [['contact', { name: 'a', company: '', email: 'a@a.co', tel: '', type: '', message: 'x' }], ['tip', { topic: 'a', link: '', note: 'x' }]]) {
    const col = `${kind}s`, path = (uid) => `${kind}_${leftId(uid)}`;
    const send = (k, by, { db = as(by), to = by, g = {} } = {}) => { const b = F.writeBatch(db), ids = Array.from({ length: k }, () => rand() + rand()); ids.forEach((id) => b.set(F.doc(db, col, id), { ...x, state: 'new', createdAt: now() })); b.set(F.doc(db, 'gate', path(to)), { at: now(), id: ids[0] ?? 'none', day: dayNow, ...g }); return b.commit(); };
    await no(`${col} 로그인 없이`, send(1, 'snd', { db: guest() })); await no(`${col} 이메일 계정`, send(1, 'snd', { db: as('snd', 'password') }));
    await no(`${col} 예전 모양`, (async () => { const db = as('snd'), b = F.writeBatch(db), id = rand() + rand(); b.set(F.doc(db, col, id), { ...x, state: 'new', createdAt: now() }); b.set(F.doc(db, 'gate', kind), { at: now(), id, day: dayNow, n: 1 }); return b.commit(); })());
    await no(`${col} 한 번에 2개`, send(2, 'snd')); await no(`${col} 한 번에 200개`, send(200, 'snd')); await no(`${col} 없이 기록만 적기`, send(0, 'snd')); await no(`${col} 남의 기록에 적기`, send(1, 'snd', { to: 'snf' }));
    await no(`${col} 어제 날짜로 적기`, send(1, 'snd', { g: { day: dayNow - 1 } })); await no(`${col} 내일 날짜로 적기`, send(1, 'snd', { g: { day: dayNow + 1 } })); await no(`${col} 다른 칸`, send(1, 'snd', { g: { n: 1 } }));
    await yes(`${col} 첫 번째`, send(1, 'snd')); await no(`${col} 같은 날 두 번째`, send(1, 'snd')); await no(`${col} 탈퇴하고 다시 로그인한 사람`, send(1, 'snd~2'));
    await no(`${col} 기록 지우기`, F.deleteDoc(F.doc(as('snd'), 'gate', path('snd')))); await yes(`${col} 내 기록 보기`, F.getDoc(F.doc(as('snd'), 'gate', path('snd')))); await yes(`${col} 없는 내 기록 보기`, F.getDoc(F.doc(as('snf'), 'gate', path('snf'))));
    await no(`${col} 남의 기록 보기`, F.getDoc(F.doc(as('snf'), 'gate', path('snd')))); await no(`${col} 로그인 없이 기록 보기`, F.getDoc(F.doc(guest(), 'gate', path('snd')))); await no(`${col} 예전 기록 보기`, F.getDoc(F.doc(guest(), 'gate', kind)));
    await no(`${col} 이용이 제한된 사람`, send(1, 'ban')); for (let i = 0; i < 3; i++) await yes(`${col} 관리자 ${i + 1}번째`, send(1, 'boss'));
    await no(`${col} 관리자가 오늘 기록 지우기`, F.deleteDoc(F.doc(as('boss'), 'gate', path('snd')))); await yesterday('snd', kind); await no(`${col} 회원이 지난 기록 지우기`, F.deleteDoc(F.doc(as('snd'), 'gate', path('snd'))));
    await yes(`${col} 다음 날`, send(1, 'snd')); await yesterday('snd', kind); await yes(`${col} 관리자가 지난 기록 지우기`, F.deleteDoc(F.doc(as('boss'), 'gate', path('snd'))));
  }
  await yes('관리자가 지난 기록 찾기', Q(as('boss'), 'gate', F.where('at', '<', ago(DAY)), F.limit(100))); await no('회원이 기록 목록 보기', Q(as('snd'), 'gate', F.limit(1)));
  // 글은 한 시간에 하나, 관리자는 제한 없음
  {
    await member('gap', 30 * DAY, { xp: 50 }); const set = (x) => raw((db) => F.updateDoc(F.doc(db, 'users', 'gap'), { lastAt: old(), ...x })), first = pid(), more = (x) => ({ more: x });
    await yes('첫 글', write('gap', {}, { id: first })); await set({}); await no('1분 뒤 글', write('gap')); await yes('1분 뒤 댓글', write('gap', { parent: p })); await no('20초 안에 또 댓글', write('gap', { parent: p })); await set({}); await yes('다시 댓글', write('gap', { parent: p }));
    await set({}); await yes('한 시간 안에 글 고치기', (async () => { const db = as('gap'), b = F.writeBatch(db); b.update(F.doc(db, 'posts', first), { title: 'x', body: 'x', tag: '정보', editedAt: now() }); b.update(F.doc(db, 'users', 'gap'), await userMark('gap', `edit_${first}`)); return b.commit(); })());
    await set({}); await yes('글 삭제', bin(as('gap'), 'posts', first, 'self')); await no('지우고 다시 쓰기', write('gap'));
    await no('댓글을 쓰며 글 시각 지우기', write('gap', { parent: p }, more({ postAt: F.deleteField() }))); await no('댓글을 쓰며 글 시각 바꾸기', write('gap', { parent: p }, more({ postAt: ago(2 * 36e5) })));
    await no('글 시각만 지우기', F.updateDoc(F.doc(as('gap'), 'users', 'gap'), { postAt: F.deleteField() })); await no('글 번호를 댓글로 속이기', write('gap', {}, more({ lastId: 'comments_x' })));
    await set({ postAt: ago(59 * 6e4) }); await no('59분 뒤 글', write('gap')); await set({ postAt: ago(61 * 6e4) }); await no('글 시각을 적지 않은 글', write('gap', {}, more({ postAt: ago(61 * 6e4) }))); await no('글 시각을 예전으로 적은 글', write('gap', {}, more({ postAt: ago(5 * 36e5) }))); await yes('61분 뒤 글', write('gap'));
    for (let i = 0; i < 3; i++) await yes(`관리자 이어서 글 ${i + 1}`, write('boss')); await yes('관리자 이어서 댓글', write('boss', { parent: p })); await yes('관리자 이어서 댓글 2', write('boss', { parent: p }));
    const full = { wDay: dayNow, wN: 500, lDay: dayNow, lN: 100, rDay: dayNow, rN: 10, pDay: dayNow, pN: 500, nameAt: now(), seenAt: now(), postAt: now(), lastAt: now() }, mark = (x) => raw((db) => F.updateDoc(F.doc(db, 'users', 'boss'), x)), target = pid();
    await raw((db) => put(db, 'posts', target, { ...postRow('gap'), createdAt: old() })); await mark(full); await yes('관리자 글 500개 뒤에도 글', write('boss')); await mark(full); await yes('관리자 좋아요 100번 뒤에도 좋아요', heart('boss', target)); await yes('관리자 좋아요 취소', heart('boss', target, false)); await yes('관리자는 같은 날 다시', heart('boss', target, true)); await yes('관리자 신고 10번 뒤에도 신고', report('boss', 'posts', target, 1, false, true, { valid: null }));
    await yes('관리자 바로 다시 확인', F.updateDoc(F.doc(as('boss'), 'users', 'boss'), { seenAt: now() }));
    for (const name of ['예을이', '예을이다', 'boss']) { const was = (await userOf('boss')).name, db = as('boss'), b = F.writeBatch(db); b.update(F.doc(db, 'users', 'boss'), { name, nameAt: now() }); b.set(F.doc(db, 'names', name), { uid: 'boss' }); if ((await F.getDoc(F.doc(db, 'names', was))).exists()) b.delete(F.doc(db, 'names', was)); await yes(`관리자 이어서 별명 ${name}`, b.commit()); }
  }
  // 규칙은 요청 하나에 식을 1,000개까지만 계산합니다. 가장 무거운 글과 답글도 통과해야 합니다.
  await member('fl7', 400 * DAY, { wDay: dayNow, wN: 3, xp: 2999, postAt: ago(2 * 36e5), pDay: dayNow, pN: 0, cDay: dayNow, cN: 1 }); await raw((db) => put(db, 'bans', leftId('fl7'), { at: ago(9 * DAY), name: 'fl7', until: ago(1000) }));
  await yes('가장 무거운 글', (async () => { const db = as('fl7'), b = F.writeBatch(db), id = pid(); b.set(F.doc(db, 'posts', id), { ...postRow('fl7'), title: '가'.repeat(60), tag: '곡·영상', body: '가'.repeat(1000), video: 'nf1RDUN8rkg', photos: 3, thumb: bytes(8000), lv: 5 }); for (let i = 0; i < 3; i++) b.set(F.doc(db, 'photos', `${id}_${i}`), { uid: 'fl7', data: bytes(250000), createdAt: now() }); b.update(F.doc(db, 'users', 'fl7'), await userMark('fl7', `posts_${id}`)); return b.commit(); })());
  const c = cid(); await raw((db) => put(db, 'comments', c, row('fl1', { parent: p, createdAt: old() }))); await rest('fl7'); await yes('가장 무거운 답글', write('fl7', { parent: p, replyTo: c, to: ['fl5', 'fl1'], body: '가'.repeat(300), lv: 5 }));
  // 신고 악용
  for (const u of ['new1', 'new2', 'new3', 'new4']) await member(u, 23 * 36e5);
  for (const u of ['old1', 'old2', 'old3', 'old4']) await member(u, 25 * 36e5);
  const fresh = (x = {}) => { const id = pid(); return raw((db) => put(db, 'posts', id, { ...postRow('fl1'), createdAt: old(), ...x })).then(() => id); };
  const v = await fresh();
  for (const [i, u] of ['new1', 'new2', 'new3'].entries()) await yes(`새 계정 신고 ${i + 1}은 숨기지 않음`, report(u, 'posts', v, i + 1, false, true, { valid: i ? 0 : null }));
  await no('새 계정이 숨기기', report('new4', 'posts', v, 4, true, true, { valid: 0 })); await no('새 계정이 세어 숨기기', report('new4', 'posts', v, 4, true, true, { valid: 3 }));
  await yes('오래된 회원 1', report('old1', 'posts', v, 4, false, true, { valid: 1 })); await yes('오래된 회원 2', report('old2', 'posts', v, 5, false, true, { valid: 2 }));
  await no('새 계정이 세 번째로 세기', report('new4', 'posts', v, 6, true, true, { valid: 3 })); await no('세 번째인데 숨기지 않음', report('old3', 'posts', v, 6, false, true, { valid: 3 }));
  await yes('오래된 회원 3은 숨김', report('old3', 'posts', v, 6, true, true, { valid: 3 }));
  const w = await fresh({ reports: 3, valid: 3 }); await yes('다시 보인 글은 새 계정 신고로 숨지 않음', report('new4', 'posts', w, 4, false, true, { valid: 3 }));
  const st = await fresh({ staff: true, uid: 'boss', valid: 2, reports: 2 }); await yes('운영자 글은 숨기지 않음', report('old4', 'posts', st, 3, false));
  const many2 = await Promise.all(Array.from({ length: 2 }, () => fresh()));
  await no('한 번에 두 글 신고', (async () => { const db = as('old1'), b = F.writeBatch(db); many2.forEach((id) => { b.set(F.doc(db, 'reports', `posts_${id}_old1`), { col: 'posts', target: id, uid: 'old1', createdAt: now() }); b.update(F.doc(db, 'posts', id), { reports: 1, hidden: false, valid: 1 }); }); b.update(F.doc(db, 'users', 'old1'), { reportAt: now(), reportId: `posts_${many2[0]}_old1`, rDay: dayNow, rN: (await userOf('old1')).rN + 1 }); return b.commit(); })());
  await no('횟수를 적지 않은 신고', report('old1', 'posts', many2[0], 1, false, true, { stamp: false })); await no('신고 횟수 되돌리기', report('old1', 'posts', many2[0], 1, false, true, { more: { rN: 1 } }));
  await raw((db) => F.updateDoc(F.doc(db, 'users', 'old1'), { rDay: dayNow, rN: 9 })); await yes('열 번째 신고', report('old1', 'posts', many2[0], 1, false)); await no('열한 번째 신고', report('old1', 'posts', many2[1], 1, false));
  const rc = cid(); await raw((db) => put(db, 'comments', rc, row('fl1', { parent: p, createdAt: old() }))); await yes('댓글 신고', report('old4', 'comments', rc, 1, false));
  await no('valid를 넣어 글쓰기', write('old2', { valid: -5 }));
  // 말머리
  for (const tag of ['공지', '운영자', '이벤트', '일상', '자유 ']) { await rest('old2'); await no(`회원이 쓴 말머리 ${tag}`, write('old2', { tag })); }
  for (const tag of ['자유', '곡·영상', '공연', '질문', '정보']) { await rest('old2'); await yes(`정한 말머리 ${tag}`, write('old2', { tag })); }
  const tg = pid(); await raw((db) => put(db, 'posts', tg, { ...postRow('old3'), createdAt: old() }));
  const retag = async (tag) => { await rest('old3'); const db = as('old3'), b = F.writeBatch(db); b.update(F.doc(db, 'posts', tg), { title: 'x', body: 'x', tag, editedAt: now() }); b.update(F.doc(db, 'users', 'old3'), await userMark('old3', `edit_${tg}`)); return b.commit(); };
  await no('고치면서 공지로 바꾸기', retag('공지')); await yes('고치면서 질문으로 바꾸기', retag('질문')); await yes('관리자는 다른 말머리도 씀', write('boss', { tag: '공지' }));
  // 긴급 잠금
  const guard = (db) => F.doc(db, 'settings', 'guard'), mine = pid(); await raw((db) => put(db, 'posts', mine, { ...postRow('fl5'), createdAt: old() }));
  const signUp = (u) => { const db = as(u), b = F.writeBatch(db); b.set(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: now(), lastAt: now() }); b.set(F.doc(db, 'names', u), { uid: u }); b.set(F.doc(db, 'joins', leftId(u)), { at: now() }); return b.commit(); };
  await no('회원이 잠그기', F.setDoc(guard(as('fl5')), { at: now() })); await no('로그인 없이 잠그기', F.setDoc(guard(guest()), { at: now() })); await no('다른 칸을 넣어 잠그기', F.setDoc(guard(as('boss')), { at: now(), memo: 'x' }));
  await yes('잠그기 전 가입', signUp('fl8')); await yes('관리자가 잠그기', F.setDoc(guard(as('boss')), { at: now() })); await no('로그인 없이 잠금 보기', F.getDoc(guard(guest()))); await yes('로그인하고 잠금 보기', F.getDoc(guard(as('fl5'))));
  await rest('fl5'); await rest('fl7'); await no('잠근 동안 글', write('fl5')); await no('잠근 동안 댓글', write('fl5', { parent: p })); await no('잠근 동안 좋아요', heart('fl5', p)); await no('잠근 동안 가입', signUp('fl9'));
  await no('잠근 동안 고치기', (async () => { const db = as('fl5'), b = F.writeBatch(db); b.update(F.doc(db, 'posts', mine), { title: 'x', body: 'x', tag: '정보', editedAt: now() }); b.update(F.doc(db, 'users', 'fl5'), await userMark('fl5', `edit_${mine}`)); return b.commit(); })());
  await no('잠근 동안 신고', (async () => { const db = as('fl7'), b = F.writeBatch(db); b.set(F.doc(db, 'reports', `posts_${mine}_fl7`), { col: 'posts', target: mine, uid: 'fl7', createdAt: now() }); b.update(F.doc(db, 'posts', mine), { reports: 1, hidden: false, valid: 1 }); b.update(F.doc(db, 'users', 'fl7'), { reportAt: now(), reportId: `posts_${mine}_fl7`, rDay: dayNow, rN: 1 }); return b.commit(); })());
  await yes('잠근 동안 읽기', F.getDoc(F.doc(as('fl7'), 'posts', mine))); for (const [kind, x] of [['contact', { name: '이름', company: '', email: 'a@example.com', tel: '', type: '', message: '내용' }], ['tip', { topic: '기타 제보', link: '', note: '내용' }]]) { const go = (u) => { const db = as(u), b = F.writeBatch(db), id = rand() + rand(); b.set(F.doc(db, `${kind}s`, id), { ...x, state: 'new', createdAt: now() }); b.set(F.doc(db, 'gate', `${kind}_${leftId(u)}`), { at: now(), id, day: dayNow }); return b.commit(); }; await no(`잠근 동안 ${kind}`, go('fl7')); await yes(`잠근 동안 관리자 ${kind}`, go('boss')); }
  await yes('잠근 동안 자기 글 삭제', bin(as('fl5'), 'posts', mine, 'self')); await yes('잠근 동안 관리자 글', write('boss'));
  await no('회원이 풀기', F.deleteDoc(guard(as('fl5')))); await yes('관리자가 풀기', F.deleteDoc(guard(as('boss')))); await yes('푼 뒤 글', write('fl5')); await yes('푼 뒤 가입', signUp('fl9'));
}
// 로그인하지 않은 사람은 저장소를 읽지 못하고, 홈페이지 파일을 만드는 자동 실행 계정은 보이는 것을 읽기만 합니다.
{
  const MAIL = 'board-sync@yeeul-home.firebaseapp.com';
  const login = (uid, provider, email) => env.authenticatedContext(uid, { email, firebase: { sign_in_provider: provider, identities: {} } }).firestore();
  const robot = login('robot', 'password', MAIL), open = F.where('hidden', '==', false), closed = F.where('hidden', '==', true), all = (db, col, ...q) => F.getDocs(F.query(F.collection(db, col), ...q));
  const shown = pid(), gone = pid(), said = cid(), mute = cid();
  await raw(async (db) => {
    const x = { uid: 'pic', name: 'pic', staff: false, body: 'x', createdAt: old(), hidden: false, reports: 0 }, post = { ...x, board: 'user', title: 'x', tag: '자유', photos: 1 };
    await F.setDoc(F.doc(db, 'posts', shown), { ...post, editedAt: now() }); await F.setDoc(F.doc(db, 'posts', gone), { ...post, hidden: true });
    await F.setDoc(F.doc(db, 'comments', said), { ...x, parent: shown }); await F.setDoc(F.doc(db, 'comments', mute), { ...x, parent: shown, hidden: true });
    for (const id of [shown, gone]) await F.setDoc(F.doc(db, 'photos', `${id}_0`), { uid: 'pic', data: F.Bytes.fromUint8Array(new Uint8Array(9)) });
  });
  const others = { '로그인 안 한 사람': guest(), '다른 이메일 계정': login('mail', 'password', 'other@example.com'), '같은 이메일의 이름 없는 로그인': login('anon', 'anonymous', MAIL) };
  for (const [who, db] of Object.entries(others)) {
    await no(`${who}: 글 하나`, F.getDoc(F.doc(db, 'posts', shown))); await no(`${who}: 글 목록`, all(db, 'posts', open, F.limit(1))); await no(`${who}: 댓글 목록`, all(db, 'comments', open, F.limit(1)));
    await no(`${who}: 글 세기`, F.getCountFromServer(F.query(F.collection(db, 'posts'), open, F.limit(1)))); await no(`${who}: 사진`, F.getDoc(F.doc(db, 'photos', `${shown}_0`)));
    await no(`${who}: 없는 글`, F.getDoc(F.doc(db, 'posts', pid()))); await no(`${who}: 디자인`, F.getDoc(F.doc(db, 'settings', 'design'))); await no(`${who}: 잠금`, F.getDoc(F.doc(db, 'settings', 'guard')));
  }
  await yes('자동 실행: 글 하나', F.getDoc(F.doc(robot, 'posts', shown))); await yes('자동 실행: 글 목록', all(robot, 'posts', open, F.limit(100))); await yes('자동 실행: 댓글 목록', all(robot, 'comments', open, F.limit(100)));
  await yes('자동 실행: 많은 댓글 세기', F.getCountFromServer(F.query(F.collection(robot, 'comments'), open, F.limit(501)))); await yes('자동 실행: 고친 글', all(robot, 'posts', open, F.where('editedAt', '>', F.Timestamp.fromMillis(Date.now() - 6e5)), F.limit(100)));
  await yes('자동 실행: 사진', F.getDoc(F.doc(robot, 'photos', `${shown}_0`))); await yes('자동 실행: 디자인', F.getDoc(F.doc(robot, 'settings', 'design')));
  await no('자동 실행: 숨긴 글', F.getDoc(F.doc(robot, 'posts', gone))); await no('자동 실행: 숨긴 글 목록', all(robot, 'posts', closed, F.limit(1))); await no('자동 실행: 숨긴 댓글', F.getDoc(F.doc(robot, 'comments', mute)));
  await no('자동 실행: 숨긴 글의 사진', F.getDoc(F.doc(robot, 'photos', `${gone}_0`))); await no('자동 실행: 조건 없는 목록', all(robot, 'posts', F.limit(1)));
  for (const col of ['users', 'bans', 'left', 'reports', 'contacts', 'tips', 'news', 'visits']) await no(`자동 실행: ${col}`, all(robot, col, F.limit(1)));
  for (const id of ['news', 'guard']) await no(`자동 실행: 설정 ${id}`, F.getDoc(F.doc(robot, 'settings', id)));
  await no('자동 실행: 글쓰기', F.setDoc(F.doc(robot, 'posts', pid()), { uid: 'robot', name: 'robot', staff: false, board: 'user', title: 'x', tag: '자유', body: 'x', createdAt: now(), hidden: false, reports: 0 }));
  await no('자동 실행: 글 고치기', F.updateDoc(F.doc(robot, 'posts', shown), { body: 'y' })); await no('자동 실행: 글 지우기', F.deleteDoc(F.doc(robot, 'posts', shown))); await no('자동 실행: 댓글 지우기', F.deleteDoc(F.doc(robot, 'comments', said)));
  await no('자동 실행: 좋아요', F.setDoc(F.doc(robot, 'posts', shown, 'likes', 'robot'), { at: now() })); await no('자동 실행: 가입', F.setDoc(F.doc(robot, 'users', 'robot'), { name: 'robot', key: leftId('robot'), joinedAt: now(), lastAt: now() }));
  await no('자동 실행: 디자인 바꾸기', F.setDoc(F.doc(robot, 'settings', 'design'), { json: '{}', prev: '{}', at: now() })); await no('자동 실행: 잠그기', F.setDoc(F.doc(robot, 'settings', 'guard'), { at: now() }));
  await yes('회원: 글 세기', F.getCountFromServer(F.query(F.collection(as('bob'), 'comments'), F.where('parent', '==', shown), open, F.limit(100)))); await no('회원: 많이 세기', F.getCountFromServer(F.query(F.collection(as('bob'), 'comments'), open, F.limit(501))));
}
// 비상 접수한 글(scripts/spare.mjs)을 자동 실행이 옮깁니다.
{
  console.log('비상 접수한 글 옮기기');
  const robot = as('robot~s', 'password'), MAIL = 'board-sync@yeeul-home.firebaseapp.com';
  const bot = env.authenticatedContext('robot', { email: MAIL, firebase: { sign_in_provider: 'password', identities: {} } }).firestore(), hex = () => [...Array(8)].map(() => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const T = Date.now() - 36e5, owner = pid(T - 5e4), hiddenPost = pid(T - 4e4), said = cid(T - 3e4), other = cid(T - 2e4);
  await raw(async (db) => {
    for (const [u, x] of [['sp1', { days: 40, xp: 300 }], ['sp2', {}], ['sp3', {}], ['sp4', {}]]) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old(), ...x });
    await F.setDoc(F.doc(db, 'names', 'sp1'), { uid: 'sp1' });
    await F.setDoc(F.doc(db, 'bans', leftId('sp3')), { at: old() });
    await F.setDoc(F.doc(db, 'bans', leftId('sp4')), { at: old(), until: F.Timestamp.fromMillis(Date.now() - 1e3) });
    for (const [id, x] of [[owner, {}], [hiddenPost, { hidden: true }]]) await F.setDoc(F.doc(db, 'posts', id), { uid: 'sp2', name: 'sp2', staff: false, board: 'user', title: 'a', tag: '자유', body: 'a', createdAt: old(), hidden: false, reports: 0, ...x });
    for (const [id, parent] of [[said, owner], [other, hiddenPost]]) await F.setDoc(F.doc(db, 'comments', id), { uid: 'sp4', name: 'sp4', staff: false, parent, body: 'a', createdAt: old(), hidden: false, reports: 0 });
  });
  const move = (x = {}, { t = T, id, db = bot, drop } = {}) => {
    const col = x.parent ? 'comments' : 'posts', d = { uid: 'sp1', name: 'sp1', lv: 3, staff: false, ...(x.parent ? {} : { board: 'user', title: '제목', tag: '자유' }), body: '글', createdAt: F.Timestamp.fromMillis(t), hidden: false, reports: 0, ...x };
    if (drop) delete d[drop];
    return F.setDoc(F.doc(db, col, id ?? `${String(x.parent ? t : 9999999999999 - t).padStart(13, '0')}${hex()}`), d);
  };
  await yes('비상 글 옮기기', move()); await yes('비상 글 옮기기: 영상', move({ video: 'abcdefghijk' })); await yes('비상 글 옮기기: 숨긴 채', move({ hidden: true })); await yes('비상 글 옮기기: 끝난 제한', move({ uid: 'sp4', name: 'sp4', lv: 1 }));
  await yes('비상 글 옮기기: 관리자', move({ uid: 'boss', name: 'boss', lv: 1, staff: true })); await yes('비상 글 옮기기: 사흘 전', move({}, { t: Date.now() - 3 * 864e5 }));
  await yes('비상 댓글 옮기기', move({ parent: owner })); await yes('비상 댓글 옮기기: 답글', move({ parent: owner, replyTo: said, to: ['sp2', 'sp4'] })); await yes('비상 댓글 옮기기: 글쓴이에게', move({ parent: owner, to: ['sp2'] }));
  for (const [name, x, o] of [['남의 별명', { name: 'sp2' }], ['높은 등급', { lv: 4 }], ['등급 없이', {}, { drop: 'lv' }], ['운영자 표시', { staff: true }], ['관리자인데 표시 없이', { uid: 'boss', name: 'boss', lv: 1 }], ['신고 수', { reports: 1 }], ['없는 회원', { uid: 'nobody', name: 'nobody', lv: 1 }], ['제한된 회원', { uid: 'sp3', name: 'sp3', lv: 1 }], ['소식', { board: 'news' }], ['공지 말머리', { tag: '공지' }], ['사진', { photos: 1 }], ['고정', { pin: true }], ['예약', { booked: true, hidden: true }], ['긴 글', { body: 'a'.repeat(1001) }], ['빈 글', { body: '\u200b' }], ['긴 제목', { title: 'a'.repeat(61) }],
    ['닷새 전', {}, { t: Date.now() - 5 * 864e5 }], ['앞날', {}, { t: Date.now() + 6e4 }], ['번호와 다른 때', { createdAt: old() }], ['회원 화면의 번호', {}, { id: pid(T) }], ['숨긴 글의 댓글', { parent: hiddenPost }], ['없는 글의 댓글', { parent: pid() }], ['다른 글의 답글', { parent: owner, replyTo: other }], ['상관없는 사람에게 알림', { parent: owner, to: ['ann'] }], ['긴 댓글', { parent: owner, body: 'a'.repeat(301) }], ['댓글에 제목', { parent: owner, title: 'a' }]]) await no(`비상 글 옮기기: ${name}`, move(x, o));
  for (const [name, db] of [['회원', as('sp1')], ['관리자', as('boss')], ['다른 프로그램', env.authenticatedContext('pc', { email: 'news-pc@yeeul-home.firebaseapp.com', firebase: { sign_in_provider: 'password', identities: {} } }).firestore()], ['주소가 없는 계정', robot]]) await no(`비상 글 옮기기: ${name}이`, move({}, { db }));
  await no('있는 글 덮어쓰기', move({ uid: 'sp1' }, { id: owner }));
  await yes('비상 숨김: 글', F.updateDoc(F.doc(bot, 'posts', owner), { hidden: true })); await yes('비상 숨김: 댓글', F.updateDoc(F.doc(bot, 'comments', said), { hidden: true }));
  await no('비상 숨김: 다시 보이기', F.updateDoc(F.doc(bot, 'posts', owner), { hidden: false })); await no('비상 숨김: 내용까지', F.updateDoc(F.doc(bot, 'comments', other), { hidden: true, body: 'x' })); await no('비상 숨김: 회원이', F.updateDoc(F.doc(as('sp1'), 'comments', other), { hidden: true }));
  await yes('자동 실행: 쓴 회원 하나', F.getDoc(F.doc(bot, 'users', 'sp1'))); await yes('자동 실행: 쓴 회원의 이용 제한', F.getDoc(F.doc(bot, 'bans', 'a'.repeat(64)))); await no('자동 실행: 이용 제한 만들기', F.setDoc(F.doc(bot, 'bans', 'a'.repeat(64)), { at: now(), name: 'x' })); await yes('자동 실행: 별명 목록', F.getDocs(F.query(F.collection(bot, 'names'), F.limit(300)))); await yes('자동 실행: 별명 세기', F.getCountFromServer(F.collection(bot, 'names'))); await yes('자동 실행: 관리자 번호', F.getDocs(F.collection(bot, 'admins')));
  await no('자동 실행: 회원 고치기', F.updateDoc(F.doc(bot, 'users', 'sp1'), { days: 400 })); await no('자동 실행: 별명 만들기', F.setDoc(F.doc(bot, 'names', 'x'), { uid: 'sp1' })); await no('자동 실행: 관리자 만들기', F.setDoc(F.doc(bot, 'admins', 'sp1'), {}));
  for (const col of ['names', 'admins']) { await no(`회원: ${col} 목록`, F.getDocs(F.query(F.collection(as('sp1'), col), F.limit(1)))); await no(`관리자: ${col} 목록`, F.getDocs(F.query(F.collection(as('boss'), col), F.limit(1)))); }
}
// 신고한 사람은 관리자만 봅니다(admin-firebase.js의 reporters). 거짓 신고를 되풀이하면 제한하고, 90일이 지난 기록은 관리자 페이지를 열 때 지웁니다.
{
  console.log('신고한 사람');
  const id = `posts_${pid()}_tell`, R = (db) => F.collection(db, 'reports'), boss = as('boss');
  await raw(async (db) => { await F.setDoc(F.doc(db, 'users', 'tell'), { name: 'tell', key: leftId('tell'), joinedAt: old(), lastAt: old() }); await F.setDoc(F.doc(db, 'reports', id), { col: 'posts', target: 'x', uid: 'tell', createdAt: F.Timestamp.fromMillis(Date.now() - 91 * 864e5) }); });
  const by = (db) => F.getDocs(F.query(R(db), F.where('target', '==', 'x'), F.limit(100))), n = (db) => F.getCountFromServer(F.query(R(db), F.where('uid', '==', 'tell'))), late = (db) => F.getDocs(F.query(R(db), F.where('createdAt', '<', F.Timestamp.fromMillis(Date.now() - 90 * 864e5)), F.limit(100)));
  await yes('관리자가 신고한 사람 보기', by(boss)); await yes('관리자가 신고 횟수 세기', n(boss)); await yes('관리자가 신고한 사람의 별명 보기', F.getDoc(F.doc(boss, 'users', 'tell'))); await yes('관리자가 90일 지난 신고 찾기', late(boss));
  for (const [who, db] of [['글쓴이', as('own1')], ['신고한 사람', as('tell')], ['방문자', guest()]]) { await no(`${who}이 신고한 사람 보기`, by(db)); await no(`${who}이 신고 횟수 세기`, n(db)); await no(`${who}이 신고 기록 지우기`, F.deleteDoc(F.doc(db, 'reports', id))); }
  await yes('관리자가 신고한 사람 제한하기', F.setDoc(F.doc(boss, 'bans', leftId('tell')), { at: now(), name: 'tell', until: F.Timestamp.fromMillis(Date.now() + 7 * 864e5) })); await no('제한된 사람이 글쓰기', write('tell')); await yes('관리자가 신고 기록 지우기', F.deleteDoc(F.doc(boss, 'reports', id)));
}
// 삭제한 글은 관리자만 볼 수 있게 30일 보관하고, 그 뒤에 자동 실행이 완전히 지웁니다.
{
  console.log('삭제한 글 보관');
  const robot = env.authenticatedContext('robot', { email: 'board-sync@yeeul-home.firebaseapp.com', firebase: { sign_in_provider: 'password', identities: {} } }).firestore(), boss = as('boss');
  await raw(async (db) => { for (const u of ['own1', 'oth1', 'say1']) await F.setDoc(F.doc(db, 'users', u), { name: u, key: leftId(u), joinedAt: old(), lastAt: old() }); });
  let t = Date.now() - 36e5;
  const post = async (uid = 'own1', x = {}) => { const id = pid(t -= 1000); await raw((db) => F.setDoc(F.doc(db, 'posts', id), { uid, name: uid, staff: false, board: 'user', title: 'a', tag: '자유', body: 'a', createdAt: old(), hidden: false, reports: 0, ...x })); return id; };
  const talk = async (parent, uid = 'say1', x = {}) => { const id = cid(t -= 1000); await raw((db) => F.setDoc(F.doc(db, 'comments', id), { uid, name: uid, staff: false, parent, body: 'a', createdAt: old(), hidden: false, reports: 0, ...x })); return id; };
  const goneX = (days, goneBy = 'self') => ({ hidden: true, gone: true, goneBy, goneAt: F.Timestamp.fromMillis(Date.now() - days * 864e5) });
  const d = (db, col, id) => F.doc(db, col, id), back = { hidden: false, reports: 0, valid: 0, gone: F.deleteField(), goneAt: F.deleteField(), goneBy: F.deleteField() };
  const a = await post(), c = await talk(a);
  await no('쓴 사람이 글을 바로 지우기', F.deleteDoc(d(as('own1'), 'posts', a))); await no('쓴 사람이 댓글을 바로 지우기', F.deleteDoc(d(as('say1'), 'comments', c)));
  await no('남이 글 삭제', bin(as('oth1'), 'posts', a, 'self')); await no('남이 댓글 삭제', bin(as('oth1'), 'comments', c, 'self')); await no('글 주인이 아닌데 글과 함께 삭제', bin(as('oth1'), 'comments', c, 'post')); await no('로그인하지 않고 삭제', bin(guest(), 'posts', a, 'self'));
  await no('쓴 사람이 관리자가 삭제한 것으로 적기', bin(as('own1'), 'posts', a, 'admin')); await no('삭제하며 내용 바꾸기', bin(as('own1'), 'posts', a, 'self', { body: 'x' })); await no('삭제한 때를 옛날로 적기', bin(as('own1'), 'posts', a, 'self', { goneAt: F.Timestamp.fromMillis(Date.now() - 40 * 864e5) }));
  await no('숨기지 않고 삭제 표시만', bin(as('own1'), 'posts', a, 'self', { hidden: false })); await no('숨기기만 하기', F.updateDoc(d(as('own1'), 'posts', a), { hidden: true }));
  await yes('관리자가 숨기기', F.updateDoc(d(boss, 'posts', a), { hidden: true })); await yes('관리자가 다시 보이기', F.updateDoc(d(boss, 'posts', a), { hidden: false, reports: 0, valid: 0 }));
  await yes('글 주인이 달린 댓글 삭제', bin(as('own1'), 'comments', c, 'post')); await yes('쓴 사람이 글 삭제', bin(as('own1'), 'posts', a, 'self')); await no('두 번 삭제해 때를 늦추기', bin(as('own1'), 'posts', a, 'self')); await no('관리자가 두 번 삭제', bin(boss, 'posts', a, 'admin'));
  await no('쓴 사람이 삭제한 글 열기', F.getDoc(d(as('own1'), 'posts', a))); await no('남이 삭제한 글 열기', F.getDoc(d(as('oth1'), 'posts', a))); await no('쓴 사람이 삭제한 댓글 열기', F.getDoc(d(as('say1'), 'comments', c))); await yes('관리자가 삭제한 글 열기', F.getDoc(d(boss, 'posts', a)));
  for (const col of ['posts', 'comments']) { const q = (db) => F.getDocs(F.query(F.collection(db, col), F.where('gone', '==', true), F.orderBy('goneAt', 'desc'), F.limit(30))); await yes(`관리자가 삭제한 목록: ${col}`, q(boss)); await no(`회원이 삭제한 목록: ${col}`, q(as('own1'))); await no(`방문자가 삭제한 목록: ${col}`, q(guest())); }
  await no('쓴 사람이 되살리기', F.updateDoc(d(as('own1'), 'posts', a), back)); await no('관리자가 숨김만 풀기', F.updateDoc(d(boss, 'posts', a), { hidden: false, reports: 0, valid: 0 })); await no('되살리며 내용 바꾸기', F.updateDoc(d(boss, 'posts', a), { ...back, body: 'x' })); await no('자동 실행이 되살리기', F.updateDoc(d(robot, 'posts', a), back));
  await raw(async (db) => { await F.updateDoc(d(db, 'posts', a), { likes: 1, hot: false }); await F.setDoc(d(db, 'likes', `${a}_oth1`), { uid: 'oth1', createdAt: old() }); await F.updateDoc(d(db, 'users', 'own1'), { name: 'own2' }); });
  await yes('삭제한 글의 별명 바꾸기', F.updateDoc(d(as('own1'), 'posts', a), { name: 'own2' })); await no('별명을 바꾸며 다시 보이기', F.updateDoc(d(as('own1'), 'posts', a), { name: 'x', hidden: false }));
  await no('삭제한 글에 좋아요', F.updateDoc(d(as('say1'), 'posts', a), { likes: 2, hot: false })); await yes('삭제한 글의 좋아요 거두기', (async () => { const db = as('oth1'), b = F.writeBatch(db); b.delete(d(db, 'likes', `${a}_oth1`)); b.update(d(db, 'posts', a), { likes: F.increment(-1) }); return b.commit(); })());
  await no('삭제한 글 고치기', (async () => { const db = as('own1'), b = F.writeBatch(db); b.update(d(db, 'posts', a), { title: 'x', body: 'x', tag: '자유', editedAt: now() }); b.update(d(db, 'users', 'own1'), await userMark('own1', `edit_${a}`)); return b.commit(); })()); await no('삭제한 글에 댓글', write('say1', { parent: a }));
  await yes('관리자가 글 되살리기', F.updateDoc(d(boss, 'posts', a), back)); await yes('관리자가 댓글 되살리기', F.updateDoc(d(boss, 'comments', c), back)); await yes('되살린 글 열기', F.getDoc(d(as('oth1'), 'posts', a)));
  await yes('관리자가 남의 글 삭제', bin(boss, 'posts', a, 'admin')); await yes('관리자가 남의 댓글 삭제', bin(boss, 'comments', c, 'admin'));
  // 숨긴 글을 삭제하고 탈퇴해도 남습니다. 탈퇴한 사람의 것은 되살리지 못합니다.
  const h = await post('own1', { hidden: true, reports: 3 }); await yes('신고로 숨긴 글을 탈퇴하며 삭제', bin(as('own1'), 'posts', h, 'left')); await raw((db) => F.deleteDoc(d(db, 'users', 'own1'))); await no('탈퇴한 사람의 글 되살리기', F.updateDoc(d(boss, 'posts', h), back));
  // 예약한 소식을 삭제하면 때가 되어도 나오지 않습니다.
  const bk = await post('boss', { board: 'news', hidden: true, booked: true }); await yes('때가 된 예약 소식 삭제', bin(boss, 'posts', bk, 'self', { booked: F.deleteField() })); await no('삭제한 소식이 저절로 나오기', F.updateDoc(d(robot, 'posts', bk), { hidden: false }));
  // 30일이 지난 것만 자동 실행이 지웁니다.
  const fresh = await post('oth1', goneX(29)), late = await post('oth1', { ...goneX(31), photos: 2 }), said = await talk(late, 'say1', goneX(31, 'post')), saidNow = await talk(late, 'say1', goneX(1)), seen1 = await post('oth1', { photos: 1 });
  await raw(async (db) => { for (const id of [`${late}_0`, `${late}_1`, `${seen1}_0`]) await F.setDoc(d(db, 'photos', id), { uid: 'oth1', data: F.Bytes.fromUint8Array(new Uint8Array(9)) }); });
  const old30 = F.Timestamp.fromMillis(Date.now() - 30 * 864e5 - 6e4);
  for (const col of ['posts', 'comments']) await yes(`자동 실행: 30일 지난 목록 ${col}`, F.getDocs(F.query(F.collection(robot, col), F.where('gone', '==', true), F.where('goneAt', '<', old30), F.orderBy('goneAt', 'desc'), F.limit(100))));
  await no('자동 실행: 삭제한 글 열기', F.getDoc(d(robot, 'posts', late))); await no('자동 실행: 29일 된 글 지우기', F.deleteDoc(d(robot, 'posts', fresh))); await no('자동 실행: 하루 된 댓글 지우기', F.deleteDoc(d(robot, 'comments', saidNow))); await no('자동 실행: 보이는 글의 사진 지우기', F.deleteDoc(d(robot, 'photos', `${seen1}_0`)));
  const purge = (db, id, n) => { const b = F.writeBatch(db); b.delete(d(db, 'posts', id)); for (let i = 0; i < n; i++) b.delete(d(db, 'photos', `${id}_${i}`)); return b.commit(); };
  await no('자동 실행: 사진을 남기고 지우기', purge(robot, late, 1)); await no('쓴 사람이 30일 지난 글 지우기', purge(as('oth1'), late, 2)); await yes('자동 실행: 30일 지난 글과 사진 지우기', purge(robot, late, 2)); await yes('자동 실행: 30일 지난 댓글 지우기', F.deleteDoc(d(robot, 'comments', said))); await yes('관리자: 30일 전에 완전히 지우기', purge(boss, fresh, 0));
}

console.log(`${n}개 가운데 ${n - bad}개 통과`);
await env.cleanup();
process.exit(bad ? 1 : 0);
