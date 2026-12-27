import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, inline, block, sections } from '../scripts/text.mjs';

const vars = { name: '채널', mail: 'a@b.kr' };

test('이름표로 나누고, 안내 줄과 줄바꿈 방식은 무시한다', () => {
  const { items, body } = parse('\uFEFF# 화면\r\n> 안내\r\n## 구역\r\n### 제목\r\n\r\n#1위 노래\r\n\r\n### 설명\r\n둘째\r\n---\r\n## 본문\r\n글');
  assert.deepEqual([...items], [['구역/제목', '#1위 노래'], ['구역/설명', '둘째']]);
  assert.equal(body, '## 본문\n글');
  assert.throws(() => parse('## 구역\n### 제목\na\n### 제목\nb'), /두 번/);
});

test('글에 적은 코드는 실행되지 않고 글자로 나온다', () => {
  assert.equal(inline('<script>"&"</script>', vars), '&lt;script&gt;&quot;&amp;&quot;&lt;/script&gt;');
  assert.throws(() => inline('[누르기](javascript:alert)', vars), /링크 주소/);
  assert.throws(() => inline('[a](www.b.com:80)', vars), /링크 주소/);
});

test('채널명, 이메일, 링크, 굵은 글자를 바꾼다', () => {
  assert.equal(inline('{채널명} **강조**', vars), '채널 <strong>강조</strong>');
  assert.equal(inline('{이메일:문의}로', vars), '<a href="mailto:a@b.kr?subject=%5B%EB%AC%B8%EC%9D%98%5D%20">a@b.kr</a>로');
  assert.equal(inline('{이메일}', vars, { plain: true }), 'a@b.kr');
  assert.equal(inline('[약관](https://a.kr/?x=1&y=2)', vars), '<a href="https://a.kr/?x=1&amp;y=2" target="_blank" rel="noopener">약관</a>');
  assert.throws(() => inline('{메일}', vars), /쓸 수 없는 표시/);
});

test('문단, 목록, 작은 제목, 본문 구역을 만든다', () => {
  assert.equal(block('첫 줄\n이어서\n\n- 하나\n- 둘\n\n### 작은 제목\n끝', vars), '<p>첫 줄 이어서</p>\n<ul><li>하나</li><li>둘</li></ul>\n<h3>작은 제목</h3>\n<p>끝</p>');
  assert.equal(block('글\n\n***\n\n끝', vars), '<p>글</p>\n<hr>\n<p>끝</p>');
  assert.deepEqual(sections('## 가 & 나\n글\n\n## {채널명}\n글', vars, {}), [{ name: '가 & 나', title: '가 &amp; 나', html: '<p>글</p>' }, { name: '{채널명}', title: '채널', html: '<p>글</p>' }]);
});
