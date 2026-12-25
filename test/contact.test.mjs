import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Google Apps Script에 있는 기능을 흉내 내어 contact/contact.gs를 그대로 실행합니다.
function load({ quota = 100 } = {}) {
  const sent = [], store = new Map();
  const cache = { get: (k) => store.get(k) ?? null, put: (k, v) => store.set(k, v) };
  const ctx = vm.createContext({
    console: { error() {} },
    MailApp: { sendEmail: (m) => sent.push(m), getRemainingDailyQuota: () => quota - sent.length },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
    Utilities: { DigestAlgorithm: {}, Charset: {}, computeDigest: (_, s) => createHash('sha256').update(s).digest(), base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'), formatDate: () => '2026-12-25 12:00' },
  });
  vm.runInContext(readFileSync(new URL('../contact/contact.gs', import.meta.url), 'utf8'), ctx);
  return { sent, post: (d) => JSON.parse(ctx.doPost({ postData: { contents: typeof d === 'string' ? d : JSON.stringify(d) } }).t) };
}
const ok = { name: '홍길동', company: '가나다 기획', email: 'a@example.com', tel: '', type: '기타', message: '안녕하세요\n문의합니다', agree: true, website: '' };

test('협업 문의를 관리자 메일로 보낸다', () => {
  const { sent, post } = load();
  assert.deepEqual(post(ok), { ok: true });
  assert.equal(sent[0].to, 'jpopyeeul@gmail.com');
  assert.equal(sent[0].replyTo, 'a@example.com');
  assert.equal(sent[0].subject, '[협업메일] 가나다 기획에서 협업 메일이 왔습니다');
  assert.match(sent[0].body, /홍길동[\s\S]*안녕하세요\n문의합니다/);
  post({ ...ok, company: '' });
  assert.equal(sent[1].subject, '[협업메일] 홍길동에서 협업 메일이 왔습니다');
});

test('잘못된 문의와 자동 프로그램은 보내지 않는다', () => {
  const { sent, post } = load();
  for (const bad of [{ name: '' }, { message: ' ' }, { email: 'x' }, { email: 'a@b.co,c@d.co' }, { agree: false }, { message: 'a'.repeat(3001) }]) assert.equal(post({ ...ok, ...bad }).ok, false);
  assert.equal(post('{').ok, false);
  assert.equal(post({ ...ok, website: 'x' }).ok, true);
  assert.equal(sent.length, 0);
  post({ ...ok, company: '가\r\nBcc: b@example.com' });
  assert.equal(sent[0].subject.includes('\n'), false);
});

test('같은 문의는 한 번만, 한 시간에 20건까지 보낸다', () => {
  const { sent, post } = load();
  post(ok); post(ok);
  assert.equal(sent.length, 1);
  for (let i = 0; i < 30; i++) post({ ...ok, message: `${i}` });
  assert.equal(sent.length, 20);
  assert.equal(load({ quota: 0 }).post(ok).error, 'limit');
});
