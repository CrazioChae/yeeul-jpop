// 관리자에게만 가는 브라우저 알림(웹 푸시). 초안을 쓴 PC가 직접 보냅니다. 받을 브라우저는 내 정보의 "관리자 설정"에서 켭니다.
import { createCipheriv, createDecipheriv, createECDH, createHash, hkdfSync, randomBytes, sign as ecSign } from 'node:crypto';
import { firestore } from '../site/assets/design.js';

const b64 = (x) => Buffer.from(x).toString('base64url'), un64 = (x) => Buffer.from(x, 'base64url');
export const SITE = 'https://craziochae.github.io/yeeul-jpop/';
// 알려진 알림 서버로만 보냅니다.
const HOSTS = /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;

export const newPushKey = () => { const e = createECDH('prime256v1'); e.generateKeys(); return b64(e.getPrivateKey()).padStart(43, 'A'); };
export const publicOf = (priv) => { const e = createECDH('prime256v1'); e.setPrivateKey(un64(priv)); return b64(e.getPublicKey()); };

// 브라우저 주소는 열쇠로 잠가 저장합니다. site/assets/desk.js의 lock과 같은 방법이어야 합니다.
const boxKey = (key) => createHash('sha256').update(`push|${key}`).digest();
export function unlock(key, box) {
  const raw = un64(box), d = createDecipheriv('aes-256-gcm', boxKey(key), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(12, -16)), d.final()]));
}

// 보내는 곳이 우리라는 서명(VAPID, RFC 8292)
export function vapid(endpoint, priv, now = Date.now()) {
  const pub = publicOf(priv), p = un64(pub);
  const body = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE }))}`;
  const key = { key: { kty: 'EC', crv: 'P-256', d: priv, x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)) }, format: 'jwk', dsaEncoding: 'ieee-p1363' };
  return `vapid t=${body}.${b64(ecSign('sha256', Buffer.from(body), key))}, k=${pub}`;
}

// 받는 브라우저만 풀 수 있게 잠급니다(RFC 8291, aes128gcm).
export function seal({ p256dh, auth }, text, { priv, salt = randomBytes(16) } = {}) {
  const me = createECDH('prime256v1');
  if (priv) me.setPrivateKey(un64(priv)); else me.generateKeys();
  const mine = me.getPublicKey(), theirs = un64(p256dh);
  const ikm = hkdfSync('sha256', me.computeSecret(theirs), un64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32);
  const part = (info, n) => Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from(`Content-Encoding: ${info}\0`), n));
  const c = createCipheriv('aes-128-gcm', part('aes128gcm', 16), part('nonce', 12));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

export async function pushAll(config, key, priv, login, message) {
  const res = await fetch(`${firestore(config)}/pushes?pageSize=50&key=${config.apiKey}`, { signal: AbortSignal.timeout(20000), headers: await login() });
  if (!res.ok) throw new Error(`알림 목록 ${res.status}`);
  const boxes = ((await res.json()).documents ?? []).map((d) => d.fields.box.stringValue);
  const sent = await Promise.all(boxes.map(async (box) => {
    try {
      const to = unlock(key, box), url = new URL(to.endpoint);
      if (url.protocol !== 'https:' || !HOSTS.test(url.hostname)) return false;
      const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: vapid(to.endpoint, priv), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400' }, body: seal(to.keys, JSON.stringify(message)) });
      return r.ok;
    } catch { return false; } // 끊긴 브라우저나 예전 열쇠로 잠근 것
  }));
  return sent.filter(Boolean).length;
}
