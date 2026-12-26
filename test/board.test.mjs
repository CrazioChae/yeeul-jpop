import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { choose, recent, same, trim } from '../scripts/board.mjs';
import { reader } from '../site/assets/board-read.js';

const post = (id, x = {}) => ({ id, col: 'posts', uid: 'secret-uid', name: '별명', staff: false, board: 'user', title: '제목', tag: '자유', body: '내용', hidden: false, reports: 2, valid: 1, hot: false, likes: 1, createdAt: new Date(1000), at: new Date(1000), ...x });

test('예비 글 목록에는 회원 번호와 신고 수를 넣지 않는다', () => {
  assert.deepEqual(Object.keys(trim(post('1'))).sort(), ['at', 'board', 'body', 'id', 'likes', 'name', 'staff', 'tag', 'title']);
});
test('두 게시판의 최근 글과 고정한 글을 겹치지 않게 모으고, 예약한 소식은 뺀다', async () => {
  const read = { list: async (_, board) => ({ items: board === 'user' ? [post('1'), post('2')] : [post('0', { board, at: new Date(9000) }), post('3', { board })] }), pins: async (board) => (board === 'user' ? [post('2', { pin: true }), post('9', { pin: true })] : []) };
  const got = await recent(read, 5000);
  assert.deepEqual(got.map((x) => x.id), ['1', '2', '3', '9']);
  assert.ok(!JSON.stringify(got).includes('secret-uid'));
});
test('저장소가 멈추면 있던 목록을 지키고, 글이 바뀌었을 때만 다시 배포한다', () => {
  const a = [trim(post('1'))], liked = [trim(post('1', { likes: 5 }))], b = [trim(post('2'))];
  assert.ok(same(a, liked));
  assert.deepEqual(choose(null, a), { posts: a, changed: false });
  assert.deepEqual(choose(null, null), { posts: null, changed: false });
  assert.deepEqual(choose(liked, a), { posts: liked, changed: false });
  assert.deepEqual(choose(b, a), { posts: b, changed: true });
  assert.deepEqual(choose([], a), { posts: [], changed: true });
  assert.deepEqual(choose(b, []), { posts: b, changed: true });
  assert.deepEqual(choose(b, null), { posts: b, changed: false });
});
test('화면은 저장한 목록을 날짜와 함께 읽는다', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => { assert.equal(url, 'data/board.json'); return new Response(JSON.stringify([trim(post('1', { editedAt: new Date(2000) }))])); });
  const [x] = await reader({ projectId: 'x' }).saved();
  assert.ok(x.at instanceof Date && x.editedAt instanceof Date && x.saved === true && x.col === 'posts');
});
test('예비 글 목록은 커밋하지 않는다', async () => {
  const [ignore, auto] = await Promise.all(['../.gitignore', '../scripts/auto-data.sh'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  assert.match(ignore, /^\/site\/data\/board\.json\r?$/m);
  assert.ok(!auto.includes('board.json'));
});
