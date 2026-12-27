import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { ALLOW, protect, rules } from '../scripts/csp.mjs';
import { readGif } from '../site/assets/gif.js';
import { playerUrl } from '../site/assets/youtube.js';

const site = new URL('../site/', import.meta.url), read = (f) => readFile(new URL(f, site), 'utf8');
// CSP 목록에 있는 주소인지. *는 한 단계 위까지의 모든 하위 주소, /로 끝나는 것은 그 아래의 모든 파일입니다.
const allowed = (list, url) => list.some((x) => { const a = new URL(x.replace('*', 'any')), b = new URL(url); return (x.includes('*') ? b.hostname.endsWith(a.hostname.slice(3)) : a.hostname === b.hostname) && b.pathname.startsWith(a.pathname); });

test('화면 안의 코드는 확인값을 넣고, 글 묶음은 넣지 않는다', () => {
  const html = '<head>\n<meta charset="utf-8">\n<script>a()\r\n</script><script type="module" src="assets/x.js"></script><script type="application/json" id="t">{"a":1}</script><script type="application/ld+json">{}</script><style>b{}</style>', got = rules(html);
  const hash = (s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
  assert.equal(got.match(/sha256-/g).length, 2);
  assert.ok(got.includes(`script-src 'self' ${hash('a()\n')} `));
  assert.ok(got.includes(`style-src 'self' ${hash('b{}')} `));
  assert.match(protect(html), /^<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; [^"]+">\n<script>/);
  assert.throws(() => protect('<head></head>'), /머리 부분/);
});

test('느슨하게 만드는 값을 쓰지 않고, 필요한 곳만 더한다', () => {
  const plain = rules(''), full = rules('', { authDomain: 'a.firebaseapp.com', contactUrl: 'https://script.google.com/macros/s/x/exec' });
  for (const x of ['unsafe-inline', 'unsafe-eval', ' *;', ' https:;', ' https: ', 'http://']) assert.ok(!full.includes(x), x);
  assert.ok(!/firebaseapp|script\.google/.test(plain));
  assert.match(full, /frame-src [^;]*https:\/\/a\.firebaseapp\.com;/);
  assert.match(full, /connect-src [^;]*https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);
  assert.match(rules('', { spareUrl: 'https://a-default-rtdb.asia-southeast1.firebasedatabase.app' }), /connect-src [^;]* https:\/\/a-default-rtdb\.asia-southeast1\.firebasedatabase\.app;/);
  assert.ok(!plain.includes('firebasedatabase'));
});

test('화면에 막히는 모양(style="", onclick="")이 없고, 화면마다 규칙이 맨 앞에 있다', async () => {
  const { firebase, contact } = JSON.parse(await readFile(new URL('../channel.config.json', import.meta.url), 'utf8')), options = { authDomain: firebase?.authDomain, contactUrl: contact?.url, spareUrl: firebase?.databaseURL };
  const files = (await readdir(site)).filter((f) => f.endsWith('.html'));
  assert.ok(files.length >= 10);
  for (const f of files) {
    const html = await read(f), tags = html.replace(/<(script|style)(\s[^>]*)?>[\s\S]*?<\/\1>/g, '');
    assert.doesNotMatch(tags, /<[^>]+\s(style|on[a-z]+)="/, f);
    assert.ok(html.replace(/\r\n/g, '\n').includes(`<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${rules(html, options)}">\n`), `${f}: npm run pages를 다시 실행해 주세요.`);
  }
  for (const f of (await readdir(new URL('assets/', site))).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(await read(`assets/${f}`), /setAttribute\('(style|on\w+)'|<[a-z]+[^>'`]*\s(style|on[a-z]+)="|\beval\(|new Function\(/, f);
});

test('화면이 쓰는 주소가 모두 목록에 있다', async () => {
  const all = Object.values(ALLOW).flat();
  for (const x of ['https://giphy.com/gifs/cat-JIX9t2j0ZTN9S', 'https://static.klipy.com/ii/93/14/af/um0L4dFH.gif', 'https://media.tenor.com/AbC_d-1AAAAC/cat.gif', 'https://tenor.com/view/cat-gif-25941726', 'https://gifer.com/7efs', 'https://i.imgur.com/AbCdE12.gif', 'https://c.tenor.com/a/b.gif']) assert.ok(allowed(ALLOW.img, readGif(x).src), x);
  assert.ok(allowed(ALLOW.img, 'https://is1-ssl.mzstatic.com/image/thumb/a.jpg'));
  assert.ok(!allowed(ALLOW.img, 'https://mzstatic.com.evil.kr/a.jpg'));
  assert.ok(allowed(ALLOW.frame, playerUrl({ id: 'abcdefghijk' })));
  for (const f of ['board-firebase.js', 'admin-firebase.js']) assert.ok(allowed(ALLOW.script, `${(await read(`assets/${f}`)).match(/const CDN = '([^']+)'/)[1]}app.js`), f);
  // 그림과 영상은 src로, 자료는 fetch로 불러옵니다. 새 주소를 쓰면 여기서 걸립니다.
  for (const f of (await readdir(new URL('assets/', site))).filter((x) => x.endsWith('.js'))) for (const [, u] of (await read(`assets/${f}`)).matchAll(/(?:src: |src = |fetch\(|picture\()`?'?(https:\/\/[\w.-]+\/)/g)) assert.ok(allowed(all.map((x) => new URL(x.replace('*', 'any')).origin.replace('any', '*')), u), `${f}: ${u}`);
  // 화면에 적힌 그림
  for (const f of ['index.html', 'community.html', 'about.html']) for (const [, u] of (await read(f)).matchAll(/<img[^>]*\ssrc="(https:[^"]+)"/g)) assert.ok(allowed(ALLOW.img, u), `${f}: ${u}`);
});
