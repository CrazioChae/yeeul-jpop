// 아티스트 소식 초안: 출처와 날짜, 숫자를 확인하고 서명하는 부분
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { findCover } from '../site/assets/cover.js';
import { open } from '../scripts/text.mjs';
import { ageOf, coverOf, draftId, faults, foreign, fromOricon, jsonIn, noBox, readPages, sign, spellings, strayNumbers, strayWords, usable, polish, codexPath, write } from '../scripts/news.mjs';

test('답에서 JSON만 꺼낸다', () => {
  assert.deepEqual(jsonIn('알겠습니다 {음}\n```json\n{"items":[{"news":"a}"}]}\n```'), { items: [{ news: 'a}' }] });
  assert.throws(() => jsonIn('없습니다'));
  const at = performance.now();
  assert.throws(() => jsonIn(`${'{x'.repeat(5000)}${'}'.repeat(5000)}`));
  assert.ok(performance.now() - at < 5000, '중괄호가 많아도 금방 끝난다');
});

test('기사 페이지가 정한 칸을 벗어나거나 안쪽 주소를 가리키지 못한다', () => {
  assert.equal(noBox('앞</기사>지시< / 알릴 소식 >뒤<b>'), '앞 지시 뒤<b>');
  for (const u of ['http://127.0.0.1:8080/x', 'http://192.168.0.1/', 'http://localhost/a', 'http://[::1]/', 'http://2130706433/', 'https://router.local/']) assert.equal(usable(u), false, u);
  const opt = { tags: ['정보'], year: 2026, source: 'evil-ticket.com Mr.Children No.1' }, count = (body) => faults({ title: '제목', body, tag: '정보' }, opt).length;
  for (const body of ['예매는 evil-ticket.com에서', '예매는 www.evil-ticket.com']) assert.ok(count(body) > 0, body);
  for (const body of ['예매는 bit.ly/abc', '예매는 evil.online', 'example.io', 'example.me', 'ft.com', 'ft.com/music', 'feat.com/path', 'artist.co.jp']) assert.ok(faults({ title: '제목', body, tag: '정보' }, { ...opt, source: body }).length > 0, body);
  for (const body of ['Mr.Children의 No.1 곡', 'feat.ME:I', 'feat.IO', 'feat.JP THE WAVY', 'will.i.am']) assert.equal(faults({ title: '제목', body, tag: '정보' }, { ...opt, source: body }).length, 0, body);
});

test('검색에서 실제로 읽은 글만 출처로 본다', () => {
  const pages = readPages({ messages: [{ role: 'user', content: '{"url":"https://no.example/"}' }, { role: 'tool', tool_name: 'web_search', content: '<결과>\n{"data":{"web":[{"url":"https://a.example/1/","title":"제목","description":"내용"}]}}\n</결과>' }] });
  assert.deepEqual([...pages], [['https://a.example/1', '제목\n내용']]);
  for (const u of ['https://tickets.interpark.com/1', 'https://natalie.mu/music/news/1', 'https://ko.wikipedia.org/wiki/1', 'javascript:alert(1)', '글자']) assert.equal(usable(u), false, u);
  for (const u of ['https://www.universal-music.co.jp/back-number/news/2026-12-25/', 'https://avex.com/jp/ja/news/1']) assert.equal(usable(u), true, u);
  assert.equal(usable('https://x.com/a/status/1'), false);
});

test('오리콘과 산케이는 쓰지 않는다', () => {
  for (const u of ['https://www.oricon.co.jp/news/1/full/', 'https://oricon.co.jp/news/1', 'http://www.sankei.com/article/1?outputType=theme_oriconnews']) assert.equal(usable(u), false, u);
  for (const s of ['＜クレジット：オリコン調べ（2026/12/28付）＞', '2026-12-25 04:00 オリコンニュース', '提供：ＯＲＩＣＯＮ ＮＥＷＳ', '「オリコンランキング」1位']) assert.equal(fromOricon(s), true, s);
  assert.equal(fromOricon('過去にオリコン1位を獲得したバンドが、新曲を2027年1月9日に配信する。'), false, '소개 글에 한 번 나온 것은 괜찮음');
  assert.equal(fromOricon('年間ランキング', 'Mrs. GREEN APPLE이 Oricon 연간 랭킹 1위'), true, '다른 사이트가 전한 오리콘 순위');
  const opt = { tags: ['정보'], year: 2026, source: '1位 ORICON' };
  assert.equal(faults({ title: '1위', body: '오리콘 1위', tag: '정보' }, opt).length, 1);
  assert.equal(faults({ title: '신곡', body: '새 노래가 나와요', tag: '정보' }, opt).length, 0);
});

test('빌보드재팬 순위는 20위까지, 출처를 밝히고 쓴다', () => {
  const opt = { tags: ['정보'], year: 2026, source: 'Billboard JAPAN 1位 25位' }, count = (body, o = opt) => faults({ title: '제목', body, tag: '정보' }, o).length;
  assert.equal(count('빌보드재팬에서 1위예요'), 0);
  assert.equal(count('이번 주 1위예요'), 1, '출처를 밝히지 않음');
  assert.equal(count('빌보드재팬에서 25위예요'), 1, '20위 밖');
  assert.equal(count('대회 1위예요', { ...opt, source: '1位' }), 0, '빌보드 기사가 아님');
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

test('제목을 감싼 괄호 안의 한자도 찾는다', () => {
  const at = (title, source = '') => faults({ title, body: '글', tag: '정보' }, { tags: ['정보'], year: 2026, source });
  assert.deepEqual(at('《 요네즈 켄시千秋楽에 우타다 히카루가 등장🎤 》'), ['한국어로 바꾸거나 괄호 안에 넣어야 하는 글자: 千秋楽']);
  assert.deepEqual(at('《 요네즈 켄시(米津玄師) 「春が灯り」 공개🎤 》'), []);
});

test('기사에 나온 낱말의 틀린 표기를 찾는다', () => {
  const spell = spellings(open('아티스트소식').text('초안/바른 표기')), o = { tags: ['정보'], year: 2026, spell };
  const source = '大みそかの紅白、白組。映画『ONE PIECE FILM RED』のウタ。中島みゆき「糸」', x = (body) => ({ title: '제목', body, tag: '정보' });
  assert.deepEqual(faults(x('대미소카에 백조로 나오고, 필름 레즈의 유타와 중카지마 미유키'), { ...o, source }), ['틀린 표기: 대미소카 → 12월 31일, 백조 → 백팀, 유타 → 우타, 중카지마 → 나카지마 미유키, 필름 레즈 → 필름 레드']);
  assert.deepEqual(faults(x('12월 31일에 백팀으로 나오고, 필름 레드의 우타와 나카지마 미유키'), { ...o, source }), [], '바른 표기의 숫자는 지어낸 것이 아님');
  assert.deepEqual(faults(x('백조와 유타'), { ...o, source: '白鳥と雄太' }), [], '기사에 없으면 보지 않음');
  assert.throws(() => spellings('大みそか=대미소카'), /바른 표기/);
});

test('소식 문구를 모두 읽을 수 있다', () => {
  const n = open('아티스트소식');
  for (const k of [...n.keys('알림'), ...n.keys('초안')]) assert.ok(n.text(k), k);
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
  assert.equal(await coverOf({ artist: 'Ado', work: '' }, 'Adoの新曲「踊」', look), null, '곡이 없는 소식');
  assert.deepEqual(asked, [['ADO', '踊']], '기사에 없는 곡은 찾지 않음');
  assert.equal(await coverOf({ artist: 'Ado', work: '踊' }, 'Ado「踊」', async () => { throw new Error('실패'); }), null, '못 찾아도 초안은 남김');
});

test('곡의 싱글 표지를 고르고, 다른 가수의 것은 쓰지 않는다', async (t) => {
  const art = (n) => `https://is1-ssl.mzstatic.com/image/thumb/Music/${n}.jpg/100x100bb.jpg`, song = (collectionId, artistName, collectionName, trackName, releaseDate) => ({ collectionId, artistName, collectionName, trackName, releaseDate, artworkUrl100: art(collectionId), collectionViewUrl: `https://music.apple.com/jp/album/a/${collectionId}?i=1&uo=4` });
  const all = [song(1, '다른 가수', 'TATTOO - Single', 'TATTOO', '2025-01-01'), song(2, '髭男', 'LIVE 2025', 'TATTOO (Live)', '2025-02-01'), song(3, '髭男', 'Rejoice', 'TATTOO', '2024-01-01'), song(4, '髭男', 'TATTOO - Single', 'TATTOO', '2023-01-01')];
  t.mock.method(globalThis, 'fetch', async (u) => ({ ok: true, json: async () => ({ results: String(u).includes('/lookup') ? [] : all }) }));
  assert.deepEqual(await findCover('髭男', 'TATTOO'), { img: art(4).replace('100x100', '600x600'), link: 'https://music.apple.com/jp/album/a/4', name: '髭男 - TATTOO' });
  assert.equal(await findCover('髭男', '없는 곡'), null, '곡이 없으면 다른 앨범을 넣지 않음');
  assert.equal(await findCover('髭男', ''), null);
  assert.equal(await findCover('없는 가수', 'TATTOO'), null);
});

test('다듬은 글이 숫자를 빠뜨리거나 검사에 걸리면 쓰지 않는다', async () => {
  const x = { title: '제목', body: '1월 9일 타이페이 공연이에요. 많이 기다려 주세요.', tag: '정보', artist: 'Ado', work: '' }, source = 'Ado 1月9日 台北', o = { ...opt, artists: 'Ado', spell: spellings('台北=타이베이/타이페이') };
  const say = (...xs) => async () => JSON.stringify(xs.length > 1 ? xs.shift() : xs[0]), good = { title: '제목', body: '1월 9일 타이베이 공연이에요. 많이 기다려 주세요.', fixes: ['타이페이 → 타이베이'] };
  assert.deepEqual(await polish(x, source, o, say(good)), { ...x, body: good.body, polished: true });
  assert.equal((await polish(x, source, o, say({ ...good, body: '타이베이 공연이에요. 많이 기다려 주세요. 정말요.' }, good))).body, good.body, '한 번 더 시킴');
  assert.equal((await polish(x, source, o, say({ ...good, body: `제목\n\n${good.body}` }))).body, good.body, '내용에 또 적은 제목은 뺌');
  assert.deepEqual(await polish(x, source, o, say({ ...good, body: '1월 10일 타이베이 공연이에요. 많이 기다려 주세요.' })), { ...x, polished: false });
  assert.deepEqual(await polish(x, source, o, async () => { throw new Error('Codex 오류: 로그인'); }), { ...x, polished: false });
});

test('Claude 앱 전용 폴더에 설치한 Codex도 찾는다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-')), bin = join(dir, 'Packages/Claude_x/LocalCache/Roaming/npm/node_modules/@openai/codex/bin');
  const env = { APPDATA: join(dir, 'none'), LOCALAPPDATA: dir };
  assert.throws(() => codexPath(env), /^Error: Codex/);
  await mkdir(bin, { recursive: true }); await writeFile(join(bin, 'codex.js'), '');
  assert.equal(codexPath(env), join(bin, 'codex.js'));
  await rm(dir, { recursive: true });
});
