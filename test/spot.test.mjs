// 글 속 사진 자리
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { joinSpots, noSpots, spot, withPhotos } from '../site/assets/spot.js';
import { splitVideos } from '../site/assets/youtube.js';
const read = (text, count) => withPhotos([{ text }], count);
const write = (parts) => joinSpots(['', ...parts.flatMap((p) => (p.photos ? p.photos.flatMap((i) => [i, '']) : [p.text]))]);

test('사진을 적은 줄에 놓고, 적지 않은 사진은 끝에 차례대로 놓는다', () => {
  assert.deepEqual(read(`처음\n${spot(0)}\n가운데\n${spot(1)}\n끝`, 2), [{ text: '처음' }, { photos: [0] }, { text: '가운데' }, { photos: [1] }, { text: '끝' }]);
  assert.deepEqual(read('예전 글\n둘째 줄', 3), [{ text: '예전 글\n둘째 줄' }, { photos: [0, 1, 2] }]);
  assert.deepEqual(read(`${spot(0)}\n${spot(1)}\n밑의 글`, 3), [{ photos: [0, 1] }, { text: '밑의 글' }, { photos: [2] }]);
  assert.deepEqual(read(`하나\n\n${spot(0)}\n\n  둘\n셋`, 1), [{ text: '하나' }, { photos: [0] }, { text: '  둘\n셋' }]);
});
test('없는 사진, 두 번 적은 사진, 글 가운데의 표시는 글자로 둔다', () => {
  assert.deepEqual(read(`글\n${spot(1)}`, 1), [{ text: `글\n${spot(1)}` }, { photos: [0] }]);
  assert.deepEqual(read(`${spot(0)}\n글\n${spot(0)}`, 1), [{ photos: [0] }, { text: `글\n${spot(0)}` }]);
  assert.deepEqual(read(`이 ${spot(0)} 사진`, 1), [{ text: `이 ${spot(0)} 사진` }, { photos: [0] }]);
  assert.deepEqual(read(spot(0), 0), [{ text: spot(0) }]);
});
test('관리자가 보는 글에서는 사진이 놓인 줄만 뺀다', () => {
  assert.equal(noSpots(`위\n${spot(0)}\n아래`, 1), '위\n아래');
  assert.equal(noSpots(`댓글\n${spot(0)}`), `댓글\n${spot(0)}`, '사진이 없는 댓글');
  assert.equal(noSpots(`${spot(0)}\n글\n${spot(0)}\n${spot(2)}`, 1), `글\n${spot(0)}\n${spot(2)}`, '두 번 적었거나 없는 사진');
});
test('사진 배치와 정렬을 적고, 배치가 같은 사진만 한 묶음으로 놓는다', () => {
  assert.equal(spot(0, { stack: true }), '⟦사진 1·줄바꿈⟧');
  assert.equal(spot(1, { align: 'center' }), '⟦사진 2·가운데⟧');
  assert.equal(spot(2, { stack: true, align: 'right' }), '⟦사진 3·줄바꿈·오른쪽⟧');
  const look = { stack: true, align: 'center' };
  assert.deepEqual(read(`글\n${spot(0, look)}\n${spot(1, look)}\n밑`, 2), [{ text: '글' }, { photos: [0, 1], ...look }, { text: '밑' }]);
  assert.deepEqual(read(`${spot(0, { align: 'right' })}\n${spot(1)}`, 3), [{ photos: [0], align: 'right' }, { photos: [1, 2] }]);
  for (const bad of ['⟦사진 1·왼쪽⟧', '⟦사진 1·가운데·줄바꿈⟧', '⟦사진 1·⟧']) assert.deepEqual(read(bad, 1), [{ text: bad }, { photos: [0] }]);
  assert.equal(noSpots(`위\n${spot(0, look)}\n아래`, 1), '위\n아래');
});
test('배치를 바꾼 글은 끝에 놓인 사진도 모두 적는다', () => {
  assert.equal(joinSpots(['글', 0, '', 1, ''], { stack: undefined, align: undefined }), '글');
  const once = joinSpots(['글', 0, '', 1, ''], { align: 'center' });
  assert.equal(once, '글\n⟦사진 1·가운데⟧\n⟦사진 2·가운데⟧');
  assert.deepEqual(read(once, 2), [{ text: '글' }, { photos: [0, 1], align: 'center' }]);
});
test('영상과 사진이 함께 있어도 적은 순서를 지킨다', () => {
  const id = 'dQw4w9WgXcQ', { parts } = splitVideos(`앞\nhttps://youtu.be/${id}\n${spot(0)}\n뒤\n${spot(1)}\nhttps://youtu.be/${id}\n끝`);
  assert.deepEqual(withPhotos(parts, 2).map((p) => (p.video ? 'video' : p.photos ?? p.text)), ['앞', 'video', [0], '뒤', [1], '끝']);
});
test('쓴 글을 저장하고 다시 읽으면 그대로다', () => {
  for (const [text, count] of [['글만', 0], ['글 뒤에 사진', 2], [`위\n${spot(0)}\n아래`, 1], [`${spot(0)}\n아래`, 3], [`가\n${spot(1)}\n나\n${spot(0)}`, 2], [`가\n${spot(1)}\n나`, 2]]) {
    const once = write(read(text, count));
    assert.deepEqual(read(once, count), read(text, count), text);
    assert.equal(write(read(once, count)), once);
  }
  assert.equal(joinSpots(['글', 0, '', 1, '']), '글', '끝에 놓인 사진은 적지 않음');
  assert.equal(joinSpots(['\n 글 \n\n', 0, '\n\n밑\n', 1, '']), ` 글\n${spot(0)}\n밑`);
  assert.equal(joinSpots(['', 0, ' \n ', 1, '밑']), `${spot(0)}\n${spot(1)}\n밑`);
});
test('사진 자리 표시는 저장소의 글자 규칙을 지킨다', async () => {
  // 규칙의 방향 글자와 보이지 않는 글자에 들어가지 않아야 합니다.
  const { plain } = await import('../site/assets/letters.js');
  for (const x of [spot(2), spot(0, { stack: true, align: 'right' })]) assert.equal(plain(x), x);
  const [rules, writer] = await Promise.all(['../firebase/firestore.rules', '../site/assets/writer.js'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  assert.equal(Number(writer.match(/MAX_BODY = (\d+)/)[1]), Number(rules.match(/len\(request\.resource\.data\.body, (\d+)\) && validNew\('posts_'/)[1]));
});
