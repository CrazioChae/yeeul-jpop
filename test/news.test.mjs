// 아티스트 소식 초안: 출처와 날짜, 숫자를 확인하고 서명하는 부분
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { findCover } from '../site/assets/cover.js';
import { ageOf, coverOf, draftId, faults, foreign, jsonIn, readPages, sign, strayNumbers, strayWords, usable, write } from '../scripts/news.mjs';

test('답에서 JSON만 꺼낸다', () => {
  assert.deepEqual(jsonIn('알겠습니다 {음}\n```json\n{"items":[{"news":"a}"}]}\n```'), { items: [{ news: 'a}' }] });
  assert.throws(() => jsonIn('없습니다'));
});

test('검색에서 실제로 읽은 글만 출처로 본다', () => {
  const pages = readPages({ messages: [{ role: 'user', content: '{"url":"https://no.example/"}' }, { role: 'tool', tool_name: 'web_search', content: '<결과>\n{"data":{"web":[{"url":"https://a.example/1/","title":"제목","description":"내용"}]}}\n</결과>' }] });
  assert.deepEqual([...pages], [['https://a.example/1', '제목\n내용']]);
  for (const u of ['https://tickets.interpark.com/1', 'https://natalie.mu/music/news/1', 'https://ko.wikipedia.org/wiki/1', 'javascript:alert(1)', '글자']) assert.equal(usable(u), false, u);
  assert.equal(usable('https://www.oricon.co.jp/news/1/full/'), true);
});

test('기사의 날짜로 최근 소식인지 본다', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  assert.ok(ageOf('2026-12-24 11:10 게시', now) < 3);
  assert.ok(ageOf('2026年12月25日', now) < 2);
  assert.ok(ageOf('2026/10/01 게시, 공연은 2027年1月9日', now) > 80, '앞으로 있을 날짜는 세지 않음');
  assert.ok(ageOf('12月25日に発表', now) < 2);
  assert.equal(ageOf('날짜 없음', now), Infinity);
});

test('섞인 한자와 지어낸 숫자를 찾는다', () => {
  assert.deepEqual(foreign('요네즈 켄시(米津玄師)가 《夜鷹》을 냈습니다'), []);
  assert.deepEqual(foreign('오리콘史上 최초로 달성达成的한'), ['史上', '达成的']);
  assert.deepEqual(strayWords('J-POP 가수 Ado의 guests, IRIS OUT', 'Adoの「IRIS OUT」'), ['guests']);
  assert.deepEqual(strayNumbers('1월 9일, 12,000석', '1月９日 12000席', 2026), []);
  assert.deepEqual(strayNumbers('2026년 1월 10일', '1月9日', 2026), [10]);
});

const opt = { today: '2026-12-26', year: 2026, voice: '', samples: [], tags: ['정보'], words: ['금지어'] }, item = { news: '소식', source: '기사 1月9日' };
test('틀린 초안은 고치게 하고, 계속 틀리면 버린다', async () => {
  assert.equal(faults({ title: '제목', body: '1월 9일', tag: '정보' }, { ...opt, source: item.source }).length, 0);
  assert.equal(faults({ title: '', body: '금지어 https://a.example', tag: '열애' }, { ...opt, source: '' }).length, 5);
  const said = ['{"title":"제목","body":"1월 10일","tag":"정보"}', '{"title":"제목","body":"1월 9일","tag":"정보"}', '{"problems":[]}'];
  assert.equal((await write(item, opt, async () => said.shift())).body, '1월 9일');
  assert.equal(await write(item, opt, async () => '{"title":"제목","body":"1월 10일","tag":"정보"}'), null);
});

test('서명은 규칙과 같은 방법으로 만든다', () => {
  const x = { id: draftId('https://a.example/1/'), title: '제목', body: '내용' };
  assert.match(x.id, /^[0-9a-f]{32}$/);
  assert.equal(x.id, draftId('http://a.example/1?utm_source=1'), '같은 기사는 같은 번호');
  assert.equal(sign('열쇠', x), createHash('sha256').update(`열쇠|${x.id}|제목|내용`).digest('hex'));
});

test('앨범 표지는 기사에 나온 이름으로만 찾는다', async () => {
  const asked = [], look = async (...x) => { asked.push(x); return { name: '표지' }; };
  assert.equal(await coverOf({ artist: '優里', work: '' }, 'Adoの新曲', look), null, '기사에 없는 가수');
  await coverOf({ artist: 'ADO', work: '踊' }, 'Adoの新曲「踊」', look);
  await coverOf({ artist: 'Ado', work: '지어낸 곡' }, 'Adoの新曲「踊」', look);
  assert.deepEqual(asked, [['ADO', '踊'], ['Ado', '']]);
  assert.equal(await coverOf({ artist: 'Ado', work: '' }, 'Ado', async () => { throw new Error('실패'); }), null, '못 찾아도 초안은 남김');
});

test('곡의 싱글 표지를 고르고, 다른 가수의 것은 쓰지 않는다', async (t) => {
  const art = (n) => `https://is1-ssl.mzstatic.com/image/thumb/Music/${n}.jpg/100x100bb.jpg`, song = (collectionId, artistName, collectionName, trackName, releaseDate) => ({ collectionId, artistName, collectionName, trackName, releaseDate, artworkUrl100: art(collectionId), collectionViewUrl: `https://music.apple.com/jp/album/a/${collectionId}?i=1&uo=4` });
  const all = [song(1, '다른 가수', 'TATTOO - Single', 'TATTOO', '2025-01-01'), song(2, '髭男', 'LIVE 2025', 'TATTOO (Live)', '2025-02-01'), song(3, '髭男', 'Rejoice', 'TATTOO', '2024-01-01'), song(4, '髭男', 'TATTOO - Single', 'TATTOO', '2023-01-01')];
  t.mock.method(globalThis, 'fetch', async (u) => ({ ok: true, json: async () => ({ results: String(u).includes('/lookup') ? [] : all }) }));
  assert.deepEqual(await findCover('髭男', 'TATTOO'), { img: art(4).replace('100x100', '600x600'), link: 'https://music.apple.com/jp/album/a/4', name: '髭男 - TATTOO' });
  assert.equal((await findCover('髭男', '없는 곡')).name, '髭男 - LIVE 2025', '곡이 없으면 가장 최근 앨범');
  assert.equal(await findCover('없는 가수', 'TATTOO'), null);
});
