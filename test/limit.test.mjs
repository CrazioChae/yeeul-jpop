import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DAILY, nth, writeMax } from '../site/assets/limit.js';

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
});
