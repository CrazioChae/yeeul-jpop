import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST, people } from '../site/assets/visits.js';
import { readFile } from 'node:fs/promises';
import { DAILY, nth, trusted, writeMax } from '../site/assets/limit.js';

test('하루 개수는 날이 바뀌면 1부터 다시 센다', () => {
  assert.equal(nth(undefined, 5, 'wDay', 'wN'), 1);
  assert.equal(nth({}, 5, 'wDay', 'wN'), 1);
  assert.equal(nth({ wDay: 5, wN: 7 }, 5, 'wDay', 'wN'), 8);
  assert.equal(nth({ wDay: 4, wN: 60 }, 5, 'wDay', 'wN'), 1);
});
test('가입하고 24시간 동안은 더 적게 받는다', () => {
  const now = 1e12;
  assert.equal(writeMax(now - 864e5 + 1, now), DAILY.first);
  assert.equal(writeMax(now - 864e5, now), DAILY.write);
});
test('화면과 규칙의 하루 개수가 같다', async () => {
  const rules = await readFile(new URL('../firebase/firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, new RegExp(`duration\\.value\\(1, 'd'\\) \\? ${DAILY.first} : ${DAILY.write}\\)`));
  assert.match(rules, new RegExp(`counted\\('lDay', 'lN', ${DAILY.like}\\)`));
  assert.match(rules, new RegExp(`counted\\('rDay', 'rN', ${DAILY.report}\\)`));
});
test('가입하고 하루가 지난 회원의 신고만 숨기는 데 센다', () => {
  const now = 1e12;
  assert.equal(trusted(now - 864e5, now), false);
  assert.equal(trusted(now - 25 * 36e5 - 1, now), true);
});
test('문구의 말머리와 규칙의 말머리가 같다', async () => {
  const [rules, text] = await Promise.all(['../firebase/firestore.rules', '../문구/3-커뮤니티.md'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  const tags = text.replace(/\r/g, '').match(/^### 말머리\n([^#]*)/m)[1].split('\n').find((x) => x && !x.startsWith('>')).split(',').slice(1).map((x) => x.trim());
  assert.deepEqual([...rules.match(/tag in \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort(), tags.sort());
});

test('하루 방문자 수의 끝은 규칙과 같고, 다 차면 "이상"으로 보인다', async () => {
  const rules = await readFile(new URL('../firebase/firestore.rules', import.meta.url), 'utf8');
  assert.equal(Number(rules.match(/request\.resource\.data\.n == resource\.data\.n \+ 1 && request\.resource\.data\.n <= (\d+);/)?.[1]), MOST);
  assert.deepEqual([people(0), people(9999), people(10000)], ['0명', '9,999명', '10,000명 이상']);
});
