import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../scripts/classify.mjs';
import { parseFeed, displayDate } from '../scripts/update-videos.mjs';

const entry = (id, ch, path, title) => `<entry><yt:videoId>${id}</yt:videoId><yt:channelId>${ch}</yt:channelId><title>${title}</title>
<link rel="alternate" href="https://www.youtube.com/${path}${id}"/><published>2026-12-24T09:03:09+00:00</published><media:statistics views="42"/></entry>`;

test('숏폼과 롱폼을 나누고, 남의 영상은 뺀다', () => {
  const xml = entry('aaaaaaaaaaa', 'UC1', 'shorts/', 'A &amp; &quot;B&quot; &#39;C&#39;') + entry('bbbbbbbbbbb', 'UC1', 'watch?v=', 'B') + entry('ccccccccccc', 'UC2', 'watch?v=', '남의 영상');
  const r = parseFeed(xml, 'UC1');
  assert.deepEqual(r.map((v) => [v.id, v.format, v.views]), [['aaaaaaaaaaa', 'short', 42], ['bbbbbbbbbbb', 'long', 42]]);
  assert.equal(r[0].title, `A & "B" 'C'`);
});

test('라이브는 제목의 방송일을 쓴다', () => {
  const v = { format: 'live', title: '261224 십덕의 노래방', published: '2026-09-25T17:46:38.000Z' };
  assert.equal(displayDate(v).slice(0, 10), '2026-12-24');
  assert.equal(displayDate({ ...v, format: 'long' }), v.published);
});

test('실제 제목으로 주제와 아티스트를 분류한다', () => {
  const c = (t, o) => { const r = classify(t, o); return [r.topic, ...r.artists]; };
  assert.deepEqual(c('유우리 레오 여자가수 음색 비교'), ['compare', '유우리']);
  assert.deepEqual(c('츠키 악마의 아이 커버'), ['cover', 'tuki.']);
  assert.deepEqual(c('Ado가 부르는 도쿄구울 unravel'), ['cover', 'Ado']);
  assert.deepEqual(c('2026 홍백가합전 노래 세트리스트 라인업'), ['news']);
  assert.deepEqual(c('아직도 너를 잊지 못해 Novelbright - 달맞이 꽃(ツキミソウ) 라이브 | 가사/해석/번역'), ['lyrics', 'Novelbright']);
  assert.deepEqual(c('𝐏𝐥𝐚𝐲𝐥𝐢𝐬𝐭 │ back number 내한 대비'), ['playlist', 'back number']);
  assert.equal(c('제목만 있는 노래', { inTranslationList: true })[0], 'lyrics');
});
