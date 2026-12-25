// 게시판 권한 규칙 시험. 규칙을 고쳤을 때만 실행합니다. 방법은 README의 "게시판 권한 시험하기"에 있습니다.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const req = createRequire(pathToFileURL(join(process.cwd(), 'x.js')));
const { initializeTestEnvironment, assertFails, assertSucceeds } = req('@firebase/rules-unit-testing');
const F = req('firebase/firestore');

const env = await initializeTestEnvironment({ projectId: 'demo-yeeul', firestore: { host: '127.0.0.1', port: 8080, rules: await readFile(new URL('firestore.rules', import.meta.url), 'utf8') } });
await env.clearFirestore();
const as = (uid, provider = 'google.com') => env.authenticatedContext(uid, { firebase: { sign_in_provider: provider } }).firestore();
const raw = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));
const now = F.serverTimestamp, old = () => F.Timestamp.fromMillis(Date.now() - 6e4);
const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'a');
const pid = (t = Date.now()) => `${9999999999999 - t}${rand()}`, cid = (t = Date.now()) => `${t}${rand()}`;
const rest = (uid) => raw((db) => F.updateDoc(F.doc(db, 'users', uid), { lastAt: old() }));
let bad = 0, n = 0;
const check = async (name, p) => { n++; try { await p; } catch (e) { bad++; console.log(`✖ ${name}: ${e.message.slice(0, 200)}`); } };
const yes = (name, p) => check(name, assertSucceeds(p)), no = (name, p) => check(name, assertFails(p));

await raw(async (db) => {
  await F.setDoc(F.doc(db, 'admins', 'boss'), {});
  for (const u of ['boss', 'ann', 'bob', 'cat', 'dan', 'ban']) await F.setDoc(F.doc(db, 'users', u), { name: u, joinedAt: old(), lastAt: old() });
  await F.setDoc(F.doc(db, 'bans', 'ban'), { at: old() });
});
const write = (uid, x = {}, { id, stamp = true, provider } = {}) => {
  const db = as(uid, provider), b = F.writeBatch(db), col = x.parent ? 'comments' : 'posts';
  id ??= x.parent ? cid() : pid();
  const doc = { uid, name: uid, staff: uid === 'boss', ...(x.parent ? {} : { board: 'user', title: '제목', tag: '일상' }), body: '글', createdAt: now(), hidden: false, reports: 0, ...x };
  if (doc.board === undefined) delete doc.board;
  b.set(F.doc(db, col, id), doc);
  if (stamp) b.update(F.doc(db, 'users', uid), { lastAt: now() });
  return b.commit();
};
const report = (uid, col, id, reports, hidden, doc = true) => {
  const db = as(uid), b = F.writeBatch(db);
  if (doc) b.set(F.doc(db, 'reports', `${col}_${id}_${uid}`), { col, target: id, uid, createdAt: now() });
  b.update(F.doc(db, col, id), { reports, hidden });
  return b.commit();
};
const keyOf = (name) => name.replace(/[ _/]/g, '').toLowerCase();
const join_ = (uid, name, { user = uid, provider, key = keyOf(name), owner = uid } = {}) => {
  const db = as(uid, provider), b = F.writeBatch(db);
  b.set(F.doc(db, 'users', user), { name, joinedAt: now(), lastAt: now() });
  if (key) b.set(F.doc(db, 'names', key), { uid: owner });
  return b.commit();
};
const leave = (uid, name, { user = true, key = true } = {}) => {
  const db = as(uid), b = F.writeBatch(db);
  if (user) b.delete(F.doc(db, 'users', uid));
  if (key) b.delete(F.doc(db, 'names', keyOf(name)));
  return b.commit();
};

// 가입
await yes('가입', join_('eve', '이브 1'));
for (const name of ['운영자', '예 을 이', 'YeEul', '관_리자', 'a', '열두자를넘는아주아주긴별명', '<b>x</b>', ' 앞칸']) await no(`별명 ${name}`, join_('new', name));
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
await yes('탈퇴', leave('eve', '이브 1'));
await yes('탈퇴한 사람의 별명 쓰기', join_('gus', '이브1'));
await no('남의 회원 정보 보기', F.getDoc(F.doc(as('ann'), 'users', 'bob')));

// 글쓰기
const p1 = pid();
await yes('글쓰기', write('ann', {}, { id: p1 }));
await no('20초 안에 또 쓰기', write('ann'));
await rest('ann');
await no('시각 기록 없이 쓰기', write('ann', {}, { stamp: false }));
await no('남의 이름', write('ann', { uid: 'bob' }));
await no('다른 별명', write('ann', { name: 'bob' }));
await no('운영자 표시', write('ann', { staff: true }));
await no('긴 글', write('ann', { body: 'a'.repeat(1001) }));
await no('빈 글', write('ann', { body: '   ' }));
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
await no('이용자가 채널주 게시판에 쓰기', write('ann', { board: 'channel' }));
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
await yes('로그인 없이 목록', Q(env.unauthenticatedContext().firestore(), 'posts', open, F.limit(20)));
await yes('로그인 없이 댓글', Q(env.unauthenticatedContext().firestore(), 'comments', F.where('parent', '==', p1), open, F.limit(100)));
await no('개수 제한 없는 목록', Q(env.unauthenticatedContext().firestore(), 'posts', open));
await no('너무 많은 목록', Q(env.unauthenticatedContext().firestore(), 'posts', open, F.limit(101)));
await no('로그인 없이 숨긴 글 목록', Q(env.unauthenticatedContext().firestore(), 'posts', F.where('hidden', '==', true), F.limit(20)));
await no('숨긴 글 목록', Q(as('bob'), 'posts', F.where('hidden', '==', true)));
await yes('운영자 숨긴 글 목록', Q(as('boss'), 'posts', F.where('hidden', '==', true), F.limit(50)));
await yes('내 글 목록', Q(as('ann'), 'posts', F.where('uid', '==', 'ann'), F.limit(10)));

// 신고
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
await no('직접 되살리기', F.updateDoc(F.doc(as('ann'), 'posts', p1), { hidden: false, reports: 0 }));
await yes('운영자가 되살리기', F.updateDoc(F.doc(as('boss'), 'posts', p1), { hidden: false, reports: 0 }));
await no('운영자도 내용은 못 고침', F.updateDoc(F.doc(as('boss'), 'posts', p1), { body: 'x' }));
await no('신고 기록 보기', Q(as('bob'), 'reports'));

// 운영자와 삭제
await no('스스로 운영자 되기', F.setDoc(F.doc(as('ann'), 'admins', 'ann'), {}));
await no('남을 제한하기', F.setDoc(F.doc(as('ann'), 'bans', 'bob'), { at: now() }));
await yes('운영자가 제한하기', F.setDoc(F.doc(as('boss'), 'bans', 'dan'), { at: now() }));
await no('스스로 제한 풀기', F.deleteDoc(F.doc(as('dan'), 'bans', 'dan')));
await no('남의 글 지우기', F.deleteDoc(F.doc(as('bob'), 'posts', p1)));
await no('남의 댓글 지우기', F.deleteDoc(F.doc(as('cat'), 'comments', c1)));
await yes('내 글의 댓글 지우기', F.deleteDoc(F.doc(as('ann'), 'comments', c1)));
await yes('내 글 지우기', F.deleteDoc(F.doc(as('ann'), 'posts', p1)));
await yes('내 회원 정보 지우기', F.deleteDoc(F.doc(as('ann'), 'users', 'ann')));
await no('그 밖의 저장소', F.setDoc(F.doc(as('boss'), 'etc', 'x'), {}));

// 협업 문의와 디자인
const guest = () => env.unauthenticatedContext().firestore();
const ask = (x = {}, { gate = true, id = rand() + rand() } = {}) => {
  const db = guest(), b = F.writeBatch(db);
  b.set(F.doc(db, 'contacts', id), { name: '이름', company: '', email: 'a@example.com', tel: '', type: '', message: '내용', state: 'new', createdAt: now(), ...x });
  if (gate) b.set(F.doc(db, 'gate', 'contact'), { at: now() });
  return b.commit();
};
const calm = () => raw((db) => F.setDoc(F.doc(db, 'gate', 'contact'), { at: old() }));
await no('간격 기록 없이 문의', ask({}, { gate: false }));
for (const [name, x] of Object.entries({ '빈 이름': { name: ' ' }, '긴 내용': { message: 'a'.repeat(3001) }, '잘못된 이메일': { email: 'a@b' }, '이메일 두 개': { email: 'a@b.co,c@d.co' }, '이메일 줄바꿈': { email: 'a\nb@c.co' }, '모르는 칸': { link: 'x' }, '처리한 것으로 저장': { state: 'done' }, '날짜 속이기': { createdAt: old() }, '글자가 아닌 회사': { company: 1 } })) await no(`문의: ${name}`, ask(x));
await yes('문의 보내기', ask({}, { id: 'ask1' }));
await no('20초 안에 또 문의', ask());
await calm();
await no('남의 문의 덮어쓰기', ask({ message: '바꿈' }, { id: 'ask1' }));
await yes('20초 뒤 문의', ask());
const ref1 = (db) => F.doc(db, 'contacts', 'ask1');
for (const [name, db] of [['로그인 안 한 사람', guest()], ['일반 이용자', as('ann')], ['이메일 가입자', as('boss', 'password')]]) {
  await no(`문의 읽기: ${name}`, F.getDoc(ref1(db)));
  await no(`문의 목록: ${name}`, F.getDocs(F.collection(db, 'contacts')));
  await no(`문의 지우기: ${name}`, F.deleteDoc(ref1(db)));
  await no(`디자인 바꾸기: ${name}`, F.setDoc(F.doc(db, 'settings', 'design'), { json: '{}', prev: '{}', at: now() }));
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
await yes('누구나 디자인 읽기', F.getDoc(F.doc(guest(), 'settings', 'design')));
await no('다른 설정 읽기', F.getDoc(F.doc(guest(), 'settings', 'other')));
await no('스스로 관리자 되기', F.setDoc(F.doc(as('ann'), 'admins', 'ann'), {}));

const yt = (db, x = {}) => F.setDoc(F.doc(db, 'settings', 'youtube'), { json: '[]', at: now(), ...x });
await no('일반 이용자가 유튜브 글 올리기', yt(as('ann')));
await no('로그인 없이 유튜브 글 올리기', yt(guest()));
await yes('관리자가 유튜브 글 올리기', yt(as('boss')));
await no('유튜브 글: 너무 큼', yt(as('boss'), { json: 'a'.repeat(300001) }));
await yes('누구나 유튜브 글 읽기', F.getDoc(F.doc(guest(), 'settings', 'youtube')));
await no('유튜브 글 지우기', F.deleteDoc(F.doc(as('ann'), 'settings', 'youtube')));
console.log(`${n}개 가운데 ${n - bad}개 통과`);
await env.cleanup();
process.exit(bad ? 1 : 0);
