import test from 'node:test';
import assert from 'node:assert/strict';
import { people } from '../site/assets/visits.js';
import { readFile } from 'node:fs/promises';
import { DAILY, POST_GAP, limits, nextPost, nth, trusted, writeMax } from '../site/assets/limit.js';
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
test('글은 한 시간에 하나이고, 다시 쓸 수 있는 때를 알려 준다', () => {
  const now = 1e12;
  assert.equal(nextPost(undefined, now), null);
  assert.equal(nextPost(null, now), null);
  assert.equal(nextPost(new Date(now - POST_GAP), now), null);
  assert.equal(nextPost(new Date(now - POST_GAP + 1), now).getTime(), now + 1);
  assert.equal(nextPost(new Date(now), now).getTime(), now + POST_GAP);
});

// 회원 기록 x를 돌려주는 가짜 저장소
const store = (x) => limits({ doc: () => 0, getDocFromServer: async () => ({ data: () => x }), serverTimestamp: () => 'now' }, 0);
const day = Number(dayNo()), when = (ms) => ({ toMillis: () => ms, toDate: () => new Date(ms) }), old = when(Date.now() - 30 * 864e5);
test('글 간격은 글에만 걸리고, 글을 올린 때는 글을 쓸 때만 적는다', async () => {
  const x = { joinedAt: old, postAt: when(Date.now() - 6e4), wDay: day, wN: 3 };
  await assert.rejects(store(x).write('u', 'posts_1'), (e) => e.message === 'gap' && e.until.getTime() === x.postAt.toMillis() + POST_GAP);
  assert.deepEqual(await store(x).write('u', 'comments_1'), { lastAt: 'now', lastId: 'comments_1', wDay: day, wN: 4 });
  assert.deepEqual(await store(x).write('u', 'edit_1'), { lastAt: 'now', lastId: 'edit_1', wDay: day, wN: 4 });
  assert.deepEqual(await store({ ...x, postAt: when(Date.now() - POST_GAP) }).write('u', 'posts_1'), { lastAt: 'now', lastId: 'posts_1', wDay: day, wN: 4, postAt: 'now' });
});
test('관리자는 간격과 하루 개수의 제한을 받지 않는다', async () => {
  const x = { joinedAt: old, postAt: when(Date.now()), wDay: day, wN: 500, lDay: day, lN: 500, rDay: day, rN: 500 }, s = store(x);
  await assert.rejects(s.write('u', 'comments_1'), /daily/);
  assert.throws(() => s.like(x, 'p'), /daily/);
  assert.throws(() => s.report(x, 'p'), /daily/);
  assert.equal((await s.write('u', 'posts_1', true)).wN, 501);
  assert.equal(s.like(x, 'p', true).lN, 501);
  assert.equal(s.report(x, 'p', true).rN, 501);
});
test('좋아요는 같은 글에 하루에 한 번이고, 날이 바뀌면 새로 센다', () => {
  const s = store({});
  assert.deepEqual(s.like(undefined, 'a'), { likeAt: 'now', likeId: 'a', lDay: day, lN: 1, lIds: ['a'] });
  assert.deepEqual(s.like({ lDay: day, lN: 1, lIds: ['a'] }, 'b').lIds, ['a', 'b']);
  assert.throws(() => s.like({ lDay: day, lN: 1, lIds: ['a'] }, 'a'), /again/);
  assert.deepEqual(s.like({ lDay: day - 1, lN: 10, lIds: ['a'] }, 'a'), { likeAt: 'now', likeId: 'a', lDay: day, lN: 1, lIds: ['a'] });
  assert.throws(() => s.like({ lDay: day, lN: 10, lIds: [] }, 'a'), /daily/);
  // lIds를 두기 전에 오늘 누른 사람
  assert.deepEqual(s.like({ lDay: day, lN: 7 }, 'a'), { likeAt: 'now', likeId: 'a', lDay: day, lN: 8, lIds: ['a'] });
  // 관리자는 다시 누를 수 있고, 누른 글을 적지 않습니다.
  assert.equal('lIds' in s.like({ lDay: day, lN: 1, lIds: ['a'] }, 'a', true), false);
});
test('화면과 규칙의 하루 개수가 같다', async () => {
  const rules = await readFile(new URL('../firebase/firestore.rules', import.meta.url), 'utf8');
  assert.equal(POST_GAP, 36e5);
  assert.match(rules, /resource\.data\.postAt < request\.time - duration\.value\(1, 'h'\)/);
  assert.match(rules, new RegExp(`duration\\.value\\(1, 'd'\\) \\? ${DAILY.first} : ${DAILY.write}\\)`));
  assert.match(rules, new RegExp(`counted\\('lDay', 'lN', ${DAILY.like}\\)`));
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
