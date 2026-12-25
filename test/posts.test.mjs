import test from 'node:test';
import assert from 'node:assert/strict';
import { fromResponse, parseNotices, parsePosts, pick } from '../scripts/posts.mjs';
import { mergePost, postId, sanitizePosts } from '../site/assets/yt-post.js';

const url = 'https://www.youtube.com/post/UgkxAAAAAAAAAA';

test('문서에 적은 게시물을 읽는다', () => {
  const md = `# 제목\r\n> ## 2020-01-01\r\n## 2026-12-24\r\n주소: ${url}?si=1\r\n말머리: 공연\r\n사진: https://yt3.ggpht.com/abc\r\n\r\n첫 줄\r\n둘째 줄\r\n`;
  assert.deepEqual(parsePosts(md), [{ id: 'UgkxAAAAAAAAAA', date: '2026-12-24', tag: '공연', text: '첫 줄\n둘째 줄', image: 'https://yt3.ggpht.com/abc' }]);
  assert.equal(parsePosts(`## 2026-12\n주소: ${url}\n글`)[0].date, '2026-12');
  assert.equal(parsePosts(`## 2026\n주소: ${url}\n글`)[0].date, '2026');
  assert.throws(() => parsePosts('## 어제\n글'), /날짜가 아닙니다/);
  assert.throws(() => parsePosts('## 2026-12-24\n주소: https://evil.kr/post/UgkxAAAAAAAAAA\n글'), /주소/);
  assert.throws(() => parsePosts(`## 2026-12-24\n주소: ${url}\n사진: https://evil.kr/a.png\n글`), /사진/);
  assert.throws(() => parsePosts(`## 2026-12-24\n주소: ${url}\n`), /글이 없습니다/);
});

test('공지를 읽는다', () => {
  assert.deepEqual(parseNotices('# 공지\r\n> ## 2020-01-01\r\n> 예시\r\n\r\n## 2026-12-25\r\n\r\n제목\r\n\r\n첫 줄\r\n둘째 줄\r\n\r\n## 2026-12\r\n제목만\r\n'),
    [{ date: '2026-12-25', title: '제목', text: '첫 줄\n둘째 줄' }, { date: '2026-12', title: '제목만', text: '' }]);
  assert.deepEqual(parseNotices('# 공지\n'), []);
  assert.throws(() => parseNotices('## 내일\n제목'), /11-공지사항.*날짜가 아닙니다/);
  assert.throws(() => parseNotices('## 2026-12-25\n\n'), /제목이 없습니다/);
});

test('API 응답은 우리 채널의 공개 게시물만 쓰고, 오래되면 문서로 돌아간다', () => {
  const item = (id, x = {}, s = {}) => ({ id, snippet: { channelId: 'C', textDisplay: '글', publishTime: '2026-12-24T16:00:00Z', ...x }, status: s });
  const auto = fromResponse([item('UgkxAAAAAAAAAA'), item('UgkxBBBBBBBBBB', { channelId: 'X' }), item('UgkxCCCCCCCCCC', {}, { publishingStatus: 'scheduled' })], 'C');
  assert.deepEqual(auto, [{ id: 'UgkxAAAAAAAAAA', date: '2026-12-25', text: '글', image: '' }]);
  const manual = [{ id: 'm', date: '2026-01-01' }];
  assert.equal(pick({ updatedAt: Date.now(), posts: auto }, manual)[0].id, 'UgkxAAAAAAAAAA');
  assert.equal(pick({ updatedAt: Date.now() - 31 * 864e5, posts: auto }, manual)[0].id, 'm');
  assert.equal(pick(null, manual)[0].id, 'm');
  assert.equal(pick({ updatedAt: Date.now(), posts: auto }, [{ id: 'UgkxAAAAAAAAAA', tag: '공연' }])[0].tag, '공연');
});

test('관리자 페이지에서 올린 유튜브 글: 같은 게시물은 바꾸고, 모양이 틀린 글은 뺀다', () => {
  const a = { id: 'UgkxAAAAAAAA', date: '2026-12-20', tag: '일상', text: '처음', image: '' }, b = { ...a, id: 'UgkxBBBBBBBB', date: '2026-12-24' };
  assert.deepEqual(mergePost([a], b).map((x) => x.id), [b.id, a.id]);
  assert.deepEqual(mergePost([b, a], { ...a, text: '고침' }).map((x) => x.text), ['처음', '고침']);
  assert.deepEqual(mergePost([b, a], null, b.id), [a]);
  assert.equal(postId('https://www.youtube.com/watch?v=nf1RDUN8rkg'), '');
  assert.deepEqual(sanitizePosts([a, { ...a, id: '"><script>' }, { ...a, date: '2026-99-99' }, { ...a, text: '' }, null, { ...a, image: 'https://evil.example/x.png' }]), [a, a]);
});
