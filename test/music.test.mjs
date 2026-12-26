// 앨범 표지 옆의 음원 서비스 링크
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { appleBadge, musicLinks, term } from '../site/assets/music.js';

test('가수와 앨범 이름으로 찾을 말을 만든다', () => {
  assert.equal(term('Official髭男dism - TATTOO'), 'Official髭男dism TATTOO');
  assert.equal(term('Ado - 唱 (feat. 가수) [Remix]'), 'Ado 唱');
  assert.equal(term('[Alexandros] - ワタリドリ'), '[Alexandros] ワタリドリ');
  assert.equal(term('가수 - (이름뿐)'), '가수 (이름뿐)');
  assert.equal(term('이름만'), '이름만');
});

test('음원 서비스는 찾기 주소로 잇고, Apple Music은 배지에만 둔다', () => {
  const got = musicLinks({ name: 'A&B - C/D?#', link: 'https://music.apple.com/kr/album/a/1' });
  assert.deepEqual(got.map((x) => x.name), ['YouTube Music', 'Spotify', '멜론', '지니']);
  for (const src of [appleBadge, ...got.map((x) => x.icon)]) assert.ok(existsSync(new URL(src)), src);
  for (const x of got) assert.ok(x.href.startsWith('https://') && x.href.endsWith('A%26B%20C%2FD%3F%23'), x.href);
});
