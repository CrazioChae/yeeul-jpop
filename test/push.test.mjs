// 관리자 알림: 암호와 서명이 표준과 같은지, PC가 언제 초안을 만드는지
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import test from 'node:test';
import { lock } from '../site/assets/desk.js';
import { sameWork, unique } from '../scripts/news.mjs';
import { plan } from '../scripts/news-watch.mjs';
import { newPushKey, publicOf, seal, unlock, vapid } from '../scripts/push.mjs';

test('RFC 8291의 예와 같게 잠근다', () => {
  const out = seal({ p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, 'When I grow up, I want to be a watermelon', { priv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url') });
  assert.equal(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('보내는 곳의 서명', () => {
  const priv = newPushKey(), [, token, pub] = vapid('https://fcm.googleapis.com/fcm/send/x', priv).match(/^vapid t=(.+), k=(.+)$/), [h, b, s] = token.split('.');
  assert.equal(pub, publicOf(priv));
  const raw = Buffer.from(pub, 'base64url'), key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(`${h}.${b}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('브라우저가 잠근 주소를 PC가 푼다', async () => {
  const x = { endpoint: 'https://a', keys: { p256dh: 'b', auth: 'c' } }, box = await lock('a'.repeat(64), x);
  assert.deepEqual(unlock('a'.repeat(64), box), x);
  assert.throws(() => unlock('b'.repeat(64), box));
});

test('초안을 만들 때', () => {
  const at = (hhmm) => Date.parse(`2026-12-27T${hhmm}:00+09:00`), day = Math.floor((at('00:00') + 324e5) / 864e5), done = { ask: 5, day }, y = { ask: 5, day: day - 1 };
  const p = (now, x = {}) => plan({ now: at(now), off: false, busy: false, ask: 5, saved: done, time: '07:30', ...x });
  assert.deepEqual(p('07:29', { saved: y }), {});
  assert.deepEqual(p('07:30', { saved: y }), { day, run: true }, '아침');
  assert.deepEqual(p('09:01', { saved: y }), { day }, 'PC를 늦게 켜면 건너뜀');
  assert.deepEqual(p('07:31', { saved: y, off: true }), { day }, '쉬는 중이면 건너뜀');
  assert.deepEqual(p('12:00'), {});
  assert.deepEqual(p('12:00', { ask: at('11:59') }), { ask: at('11:59'), run: true }, '요청');
  assert.deepEqual(p('12:00', { ask: at('11:00') }), { ask: at('11:00') }, '오래된 요청');
  assert.deepEqual(p('12:00', { ask: at('11:59'), off: true }), { ask: at('11:59') }, '쉬는 중의 요청');
  assert.deepEqual(p('12:00', { ask: at('11:59'), busy: true }), {});
});

test('같은 아티스트의 같은 곡은 기록이 달라도 겹친다', () => {
  const artists = 'Mrs. GREEN APPLE, back number, Vaundy, 요네즈 켄시(米津玄師)', done = ['《 back number「クリスマスソング」, 5년 연속 1위🎄 》', '《요네즈 켄시 「IRIS OUT」 1위》'];
  assert.equal(sameWork('back number의 「クリスマスソング」가 유튜브 최다 재생으로 등재됐다.', done, artists), done[0]);
  assert.equal(sameWork('Back Number 『クリスマス ソング』 새 영상', done, artists), done[0], '띄어쓰기와 따옴표가 달라도');
  assert.equal(sameWork('米津玄師「IRIS OUT」 3억 회', done, artists), done[1], '원래 이름으로 적어도');
  assert.equal(sameWork('back number 「水平線」 6억 회', done, artists), '', '다른 곡');
  assert.equal(sameWork('Vaundy가 「クリスマスソング」를 불렀다', done, artists), '', '다른 아티스트');
  assert.equal(sameWork('back number 공연 소식', done, artists), '');
});

test('이미 다룬 소식을 뺀다', async () => {
  const items = [{ news: 'ㄱ' }, { news: 'ㄴ' }, { news: 'ㄷ' }];
  assert.deepEqual(await unique(items, ['ㄴ'], async () => '{"checks":[{"no":1,"same":""},{"no":2,"same":"ㄴ"},{"no":3,"same":""}]}'), { items: [items[0], items[2]], same: [items[1]] });
  assert.deepEqual((await unique(items, ['ㄴ'], async () => '모름')).items, items, '확인하지 못하면 검수에 맡김');
  assert.deepEqual((await unique([items[0]], [], async () => assert.fail())).items, [items[0]]);
});
