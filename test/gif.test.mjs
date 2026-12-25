import assert from 'node:assert/strict';
import test from 'node:test';
import { klipy, readGif, splitGifs } from '../site/assets/gif.js';

test('GIF 사이트의 링크만 그림으로 바꾼다', () => {
  const giphy = 'https://i.giphy.com/media/JIX9t2j0ZTN9S/giphy.webp';
  for (const x of ['https://giphy.com/gifs/cat-JIX9t2j0ZTN9S', 'https://giphy.com/gifs/JIX9t2j0ZTN9S', 'https://giphy.com/clips/a-b-JIX9t2j0ZTN9S', 'https://media1.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif?cid=1', 'https://media.giphy.com/media/v1.Y2lkPTc5/JIX9t2j0ZTN9S/200w.gif', 'https://i.giphy.com/JIX9t2j0ZTN9S.gif']) assert.equal(readGif(x)?.src, giphy, x);
  assert.deepEqual(readGif('https://klipy.com/gifs/yujiro-hanma-baki-11'), { site: 'KLIPY', kind: 'gifs', slug: 'yujiro-hanma-baki-11' });
  assert.equal(readGif('https://static.klipy.com/ii/93/14/af/um0L4dFH.gif').site, 'KLIPY');
  assert.equal(readGif('https://media.tenor.com/AbC_d-1AAAAC/cat.gif').site, 'Tenor');
  for (const x of ['https://tenor.com/view/cat-gif-25941726', 'https://tenor.com/ko/view/cat-gif-25941726', 'https://tenor.com/view/cat-gif-25941726.gif']) assert.deepEqual(readGif(x), { site: 'Tenor', src: 'https://tenor.com/view/cat-gif-25941726.gif' }, x);
  for (const x of ['https://gifer.com/en/7efs', 'https://gifer.com/7efs', 'https://i.gifer.com/7efs.gif']) assert.deepEqual(readGif(x), { site: 'Gifer', src: 'https://i.gifer.com/7efs.gif' }, x);
  for (const x of ['https://i.imgur.com/AbCdE12.gif', 'https://i.imgur.com/AbCdE12.gifv']) assert.deepEqual(readGif(x), { site: 'Imgur', src: 'https://i.imgur.com/AbCdE12.gif' }, x);
  for (const x of ['https://giphy.com/', 'http://giphy.com/gifs/cat-JIX9t2j0ZTN9S', 'https://giphy.com.evil.kr/gifs/cat-JIX9t2j0ZTN9S', 'https://evil.kr/giphy.com/gifs/cat-JIX9t2j0ZTN9S', 'https://a@giphy.com/gifs/cat-JIX9t2j0ZTN9S', 'https://klipy.com/gifs/../x?y', 'https://klipy.com/gifs/a,b', 'https://example.com/a.gif', 'https://tenor.com/search/cat-gifs', 'https://tenor.com.evil.kr/view/cat-gif-123', 'https://imgur.com/a/abcde', 'https://i.imgur.com/abcde12.jpg', 'https://i.gifer.com/../a.gif', 'https://']) assert.equal(readGif(x), null, x);
});

test('링크를 빼고 나머지 글은 그대로 둔다', () => {
  const one = splitGifs('이거 봐 https://giphy.com/gifs/cat-JIX9t2j0ZTN9S ㅋㅋ\n다음 줄');
  assert.equal(one.gifs.length, 1);
  assert.equal(one.text, '이거 봐  ㅋㅋ\n다음 줄');
  assert.deepEqual(splitGifs('그냥  글 https://example.com '), { text: '그냥  글 https://example.com ', gifs: [] });
  assert.equal(splitGifs('https://giphy.com/gifs/cat-JIX9t2j0ZTN9S '.repeat(5)).gifs.length, 3);
});

test('KLIPY는 한 번에 묶어 묻고, 다른 사이트의 그림은 쓰지 않는다', async (t) => {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(url); return { ok: true, json: async () => ({ data: { data: [{ slug: 'a-1', file: { hd: { webp: { size: 7, url: 'https://static.klipy.com/a.webp' } }, md: { webp: { size: 17, url: 'https://static.klipy.com/big.webp' } }, sm: { webp: { size: 2, url: 'https://static.klipy.com/small.webp' } } } }, { slug: 'b-2', file: { md: { gif: { url: 'https://evil.kr/b.gif' } } } }] } }) }; });
  const got = await Promise.all(['a-1', 'b-2', 'a-1', 'c-3'].map((slug) => klipy('KEY', { kind: 'gifs', slug })));
  assert.deepEqual(got, ['https://static.klipy.com/a.webp', null, 'https://static.klipy.com/a.webp', null]);
  assert.deepEqual(asked, ['https://api.klipy.com/api/v1/KEY/gifs/items?slugs=a-1,b-2,c-3']);
});
