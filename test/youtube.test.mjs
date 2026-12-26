// 글에 적은 유튜브 링크를 영상으로 바꾸는 부분
import assert from 'node:assert/strict';
import test from 'node:test';
import { playerUrl, readVideo, splitVideos } from '../site/assets/youtube.js';
const id = 'dQw4w9WgXcQ';

test('여러 모양의 유튜브 주소를 알아본다', () => {
  for (const x of [`https://www.youtube.com/watch?v=${id}`, `https://m.youtube.com/watch?app=desktop&v=${id}&list=PL1`, `https://music.youtube.com/watch?v=${id}`, `http://youtu.be/${id}?si=abc`, `youtu.be/${id}`, `www.youtube.com/live/${id}?feature=share`, `https://www.youtube.com/embed/${id}`]) assert.deepEqual(readVideo(x), { id, short: false, start: 0 }, x);
  assert.deepEqual(readVideo(`https://youtube.com/shorts/${id}`), { id, short: true, start: 0 });
  assert.equal(readVideo(`https://youtu.be/${id}?t=1m30s`).start, 90);
  assert.equal(readVideo(`https://www.youtube.com/watch?v=${id}&t=75`).start, 75);
  assert.equal(readVideo(`https://youtu.be/${id}?t=abc`).start, 0);
});

test('영상이 아니거나 흉내 낸 주소는 글자로 둔다', () => {
  for (const x of ['https://www.youtube.com/@YeEul_JPOP', 'https://www.youtube.com/playlist?list=PL1', `https://evil.example/watch?v=${id}`, `https://www.youtube.com.evil.example/watch?v=${id}`, `https://notyoutube.com/watch?v=${id}`, `https://evil.example/youtu.be/${id}`, 'https://youtu.be/짧음', `https://www.youtube.com/watch?v=${id}x`]) assert.deepEqual(splitVideos(x), { text: x, videos: [] }, x);
});

test('글에서 링크만 빼고 나머지는 남긴다', () => {
  const got = splitVideos(`이 노래 좋아요 https://youtu.be/${id}\n(https://youtu.be/${id}?si=1)에서 봤어요.\n\n끝`);
  assert.deepEqual(got.videos, [{ id, short: false, start: 0 }], '같은 영상은 한 번');
  assert.equal(got.text, '이 노래 좋아요\n에서 봤어요.\n\n끝');
  assert.equal(splitVideos(`https://youtu.be/${id}에서 봤어요.`).text, '에서 봤어요.');
  const many = [1, 2, 3, 4].map((n) => `https://youtu.be/${n}Qw4w9WgXcQ`).join('\n');
  assert.equal(splitVideos(many).videos.length, 3);
  assert.equal(splitVideos(many).text, 'https://youtu.be/4Qw4w9WgXcQ');
  assert.equal(splitVideos('링크 없음  ').text, '링크 없음  ');
});

test('저절로 재생하지 않는 주소를 만든다', () => {
  assert.equal(playerUrl({ id, start: 90 }), `https://www.youtube.com/embed/${id}?playsinline=1&rel=0&start=90`);
  assert.ok(!playerUrl({ id, start: 0 }).includes('autoplay'));
});
