import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { people } from '../site/assets/visits.js';
import { DAILY, GIVE, GRADES, PAID, levelOf, limits, nextPost, nth, quests, quota, trusted, writeMax, xpOf } from '../site/assets/limit.js';
import { heldLikes } from '../site/assets/likes.js';
import { dayNo } from '../site/assets/design.js';

test('하루 개수는 날이 바뀌면 1부터 다시 센다', () => {
  assert.equal(nth(undefined, 5, 'wDay', 'wN'), 1);
  assert.equal(nth({}, 5, 'wDay', 'wN'), 1);
  assert.equal(nth({ wDay: 5, wN: 7 }, 5, 'wDay', 'wN'), 8);
  assert.equal(nth({ wDay: 4, wN: 60 }, 5, 'wDay', 'wN'), 1);
});
test('가입하고 24시간 동안은 더 적게 받는다', () => {
  const now = 1e12;
  assert.equal(writeMax(now - 864e5 + 1, now), DAILY.first);
  assert.equal(writeMax(now - 864e5, now), DAILY.write);
});
test('다시 글을 쓸 수 있는 때를 알려 준다', () => {
  const now = 1e12, ago = (min, more = 0) => new Date(now - min * 6e4 + more);
  assert.equal(nextPost(undefined, 60, now), null);
  assert.equal(nextPost(null, 60, now), null);
  assert.equal(nextPost(ago(60), 60, now), null);
  assert.equal(nextPost(ago(60, 1), 60, now).getTime(), now + 1);
  assert.equal(nextPost(ago(10), 10, now), null);
  assert.equal(nextPost(ago(10), undefined, now).getTime(), now + 50 * 6e4, '비상 접수는 한 시간');
});

// 회원 기록 x를 돌려주는 가짜 저장소
const store = (x) => limits({ doc: () => 0, getDocFromServer: async () => ({ data: () => x }), serverTimestamp: () => 'now' }, 0);
const day = Number(dayNo()), when = (ms) => ({ toMillis: () => ms, toDate: () => new Date(ms) }), old = when(Date.now() - 30 * 864e5), ago = (min) => when(Date.now() - min * 6e4);
test('글 간격은 글에만 걸리고, 글과 댓글을 따로 센다', async () => {
  const x = { joinedAt: old, xp: 60, postAt: ago(1), wDay: day, wN: 3, pDay: day, pN: 1, cDay: day, cN: 1 };
  await assert.rejects(store(x).write('u', 'posts_1'), (e) => e.message === 'gap' && e.until.getTime() === x.postAt.toMillis() + 36e5);
  assert.deepEqual(await store(x).write('u', 'comments_1'), { gain: 1, stamp: { lastAt: 'now', lastId: 'comments_1', wDay: day, wN: 4, cDay: day, cN: 2, xp: 61 } });
  assert.deepEqual(await store(x).write('u', 'edit_1'), { gain: 0, stamp: { lastAt: 'now', lastId: 'edit_1', wDay: day, wN: 4, xp: 60 } });
  assert.deepEqual(await store({ ...x, postAt: ago(60) }).write('u', 'posts_1'), { gain: 0, stamp: { lastAt: 'now', lastId: 'posts_1', wDay: day, wN: 4, pDay: day, pN: 2, postAt: 'now', xp: 60 } });
});
test('글 간격은 등급이 오르면 짧아진다', async () => {
  for (const g of GRADES) {
    const x = { joinedAt: old, xp: g.xp };
    await assert.rejects(store({ ...x, postAt: ago(g.gap - 1) }).write('u', 'posts_1'), /gap/, `${g.xp}`);
    assert.equal((await store({ ...x, postAt: ago(g.gap) }).write('u', 'posts_1')).stamp.pN, 1, `${g.xp}`);
  }
});
test('하루 횟수를 다 쓰면 시각이 아니라 한도를 알린다', async () => {
  const x = { joinedAt: old, xp: 10, postAt: ago(1), pDay: day, pN: 1, cDay: day, cN: 10 };
  await assert.rejects(store(x).write('u', 'posts_1'), (e) => e.message === 'noPost' && e.max === 1);
  await assert.rejects(store(x).write('u', 'comments_1'), (e) => e.message === 'noTalk' && e.max === 10);
  assert.throws(() => store(x).like({ ...x, lDay: day, lN: 3 }, 'a'), (e) => e.message === 'noLike' && e.max === 3);
  assert.equal((await store({ ...x, pDay: day - 1, postAt: undefined }).write('u', 'posts_1')).stamp.pN, 1);
  assert.equal((await store({ ...x, xp: 3000, pN: 19, postAt: undefined }).write('u', 'posts_1')).stamp.pN, 20);
});
test('등급은 경험치로 오르고 하루 횟수가 늘어난다', () => {
  assert.deepEqual([0, 49, 50, 239, 240, 799, 800, 1599, 1600, 2999, 3000, 99999].map(levelOf), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  for (const [i, g] of GRADES.slice(1).entries()) { for (const k of ['xp', 'like', 'post', 'talk']) assert.ok(g[k] > GRADES[i][k], `${k} ${i + 2}`); assert.ok(g.gap <= GRADES[i].gap); }
  assert.deepEqual(quota(undefined), { like: { left: 3, max: 3 }, post: { left: 1, max: 1 }, talk: { left: 10, max: 10 } });
  assert.deepEqual(quota({ xp: 50, lDay: day, lN: 3, pDay: day - 1, pN: 2, cDay: day, cN: 15 }), { like: { left: 2, max: 5 }, post: { left: 2, max: 2 }, talk: { left: 0, max: 15 } });
  assert.deepEqual(quota({ lDay: day, lN: 9 }).like, { left: 0, max: 3 });
});
test('경험치를 두기 전에 가입한 사람은 출석 하루를 8로 센다', () => {
  assert.deepEqual([undefined, null, {}, { days: 30 }, { days: 30, xp: 5 }, { days: 30, xp: 0 }].map(xpOf), [0, 0, 0, 240, 5, 0]);
  assert.deepEqual(store().attend({ days: 6, day: day - 1 }), { gain: 8, stamp: { days: 7, day, xp: 56, lvAt: 'now' } });
  assert.deepEqual(store().attend({}), { gain: 8, stamp: { days: 1, day, xp: 8 } });
});
test('하루에 경험치를 15까지 주고, 등급이 오르면 그때를 적는다', async () => {
  let x = { joinedAt: old, xp: 40 }, sum = 0;
  const s = () => store(x), take = ({ gain, stamp }) => { sum += gain; x = { ...x, ...stamp, postAt: undefined }; return stamp; };
  assert.equal(take(s().attend(x)).lvAt, undefined);
  for (let i = 0; i < 2; i++) take(await s().write('u', 'posts_1').catch(() => ({ gain: 0, stamp: {} })));
  assert.equal(x.lvAt, 'now', '51이 되면 두 번째 등급');
  for (let i = 0; i < 4; i++) { take(await s().write('u', 'comments_1')); take(s().like(x, 'a')); }
  assert.deepEqual([sum, x.xp], [15, 55]);
  assert.deepEqual(quests(x), [{ kind: 'day', n: 1, max: 1, xp: 8 }, { kind: 'post', n: 1, max: 1, xp: 3 }, { kind: 'like', n: 2, max: 2, xp: 2 }, { kind: 'talk', n: 2, max: 2, xp: 2 }], '다 하면 모두 완료이고, 더 해도 넘지 않는다');
  assert.deepEqual(quests({ day: day - 1, pDay: day - 1, pN: 1, lDay: day, lN: 1 }).map((q) => q.n), [0, 0, 1, 0], '날이 바뀌면 처음부터 다시 한다');
  assert.equal(quests().reduce((all, q) => all + q.xp, 0), 15);
});
test('관리자는 간격과 하루 개수의 제한을 받지 않는다', async () => {
  const x = { joinedAt: old, xp: 9, postAt: when(Date.now()), wDay: day, wN: 500, pDay: day, pN: 500, cDay: day, cN: 500, lDay: day, lN: 500, rDay: day, rN: 500 }, s = store(x);
  await assert.rejects(store({ ...x, cN: 1 }).write('u', 'comments_1'), /daily/);
  assert.throws(() => s.like(x, 'p'), /noLike/);
  assert.throws(() => s.report(x, 'p'), /daily/);
  assert.deepEqual([(await s.write('u', 'posts_1', true)).stamp.pN, (await s.write('u', 'comments_1', true)).stamp.cN, s.like(x, 'p', true).stamp.lN, s.report(x, 'p', true).rN], [501, 501, 501, 501]);
});
test('아직 적지 않은 좋아요는 이 사람의 것만, 바뀐 것만 다음 날 적는다', () => {
  let saved = null; const box = () => ({ getItem: () => saved, setItem: (_, v) => { saved = v; }, removeItem: () => { saved = null; } });
  const a = heldLikes('a', box);
  a.put('p', { day: 5, kept: true, on: false }); a.put('q', { day: 5, kept: true, on: true }); a.put('r', { day: 6, kept: false, on: true });
  assert.deepEqual(a.due(5), [], '같은 날에는 적지 않음');
  assert.deepEqual(heldLikes('b', box).due(9), [], '다른 사람');
  a.put('p', { day: 5, kept: true, on: false }); a.put('q', { day: 5, kept: true, on: true }); a.put('r', { day: 6, kept: false, on: true });
  assert.deepEqual(heldLikes('a', box).due(6), [['p', false]]);
  assert.equal(heldLikes('a', box).get('q'), undefined, '그대로인 것은 지움');
  assert.doesNotThrow(() => heldLikes('a', () => { throw new Error('막힘'); }).put('p', {}));
});
test('화면과 규칙의 하루 개수가 같다', async () => {
  const rules = await readFile(new URL('../firebase/firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, new RegExp(`duration\\.value\\(1, 'd'\\) \\? ${DAILY.first} : ${DAILY.write}\\)`));
  const list = (k) => `quota([${GRADES.map((g) => g[k]).join(', ')}])`;
  for (const [k, d, n] of [['like', 'lDay', 'lN'], ['post', 'pDay', 'pN'], ['talk', 'cDay', 'cN']]) {
    assert.ok(rules.includes(`counted('${d}', '${n}', ${list(k)})`), k);
    assert.ok(rules.includes(`grown(request.resource.data.${n} <= ${PAID[k]} ? ${GIVE[k]} : 0)`), `${k} 경험치`);
  }
  assert.ok(rules.includes(`duration.value(${list('gap')}, 'm')`));
  assert.ok(rules.includes(`grown(${GIVE.day})`) && rules.includes(`d.get('days', 0) * ${GIVE.day}`));
  assert.ok(rules.includes(`return ${GRADES.slice(1).reverse().map((g, i) => `xp >= ${g.xp} ? ${GRADES.length - i}`).join(' : ')} : 1;`));
  assert.match(rules, new RegExp(`counted\\('rDay', 'rN', ${DAILY.report}\\)`));
  assert.match(rules, new RegExp(`counted\\('mDay', 'mN', ${DAILY.mute}\\)`));
});
test('가입하고 하루가 지난 회원의 신고만 숨기는 데 센다', () => {
  const now = 1e12;
  assert.equal(trusted(now - 864e5, now), false);
  assert.equal(trusted(now - 25 * 36e5 - 1, now), true);
});
test('문구의 말머리와 규칙의 말머리가 같다', async () => {
  const [rules, text] = await Promise.all(['../firebase/firestore.rules', '../문구/3-커뮤니티.md'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  const tags = text.replace(/\r/g, '').match(/^### 말머리\n([^#]*)/m)[1].split('\n').find((x) => x && !x.startsWith('>')).split(',').slice(1).map((x) => x.trim());
  assert.deepEqual([...rules.match(/tag in \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort(), tags.sort());
});

test('방문자 수는 쉼표를 넣어 보인다', () => {
  assert.deepEqual([people(0), people(4999)], ['0명', '4,999명']);
});

test('글을 저장하는 곳은 모두 회원 기록에 적을 것(stamp)만 꺼내 쓴다', async () => {
  const dir = new URL('../site/assets/', import.meta.url);
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(await readFile(new URL(f, dir), 'utf8'), /const \w+ = await limits?(\(F, db\))?\.write\(/, f);
});
