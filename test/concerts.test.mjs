import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('공연 자료: 날짜와 출처가 있고 겹치지 않는다', async () => {
  const { concerts } = JSON.parse(await readFile(new URL('../site/data/concerts.json', import.meta.url), 'utf8'));
  const day = /^\d{4}-\d\d-\d\d$/;
  for (const c of concerts) {
    assert.ok(c.artist && c.title && c.city && c.venue, c.id);
    assert.match(c.startDate, day, c.id);
    if (c.endDate) assert.ok(day.test(c.endDate) && c.endDate > c.startDate, c.id);
    assert.match(c.source ?? c.ticketUrl ?? '', /^https:\/\//, c.id);
  }
  assert.equal(new Set(concerts.map((c) => c.id)).size, concerts.length);
});
