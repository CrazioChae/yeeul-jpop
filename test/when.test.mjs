// 소식 예약 시각 고르기
import assert from 'node:assert/strict';
import test from 'node:test';
globalThis.document ??= { querySelector: () => null, body: { appendChild: (x) => x }, createElement: () => ({ append() {} }) };
const { canBook, dayOf, hasTime, startOf, timeOf } = await import('../site/assets/when.js');
const kst = (s) => Date.parse(`${s}+09:00`), HOUR = 36e5, DAY = 24 * HOUR;

test('고른 날짜와 시간은 한국 시간이다', () => {
  const day = dayOf(kst('2026-12-31T23:59:00'));
  assert.equal(startOf(day), kst('2026-12-31T00:00:00'));
  assert.equal(dayOf(kst('2027-01-01T00:00:00')), day + 1);
  for (const [pm, hour, min, time] of [[false, 12, 0, '00:00'], [false, 9, 5, '09:05'], [true, 12, 30, '12:30'], [true, 6, 0, '18:00'], [true, 11, 55, '23:55']]) assert.equal(timeOf({ day, pm, hour, min }), kst(`2026-12-31T${time}:00`), time);
});
test('1분 뒤부터 30일 뒤까지만 고를 수 있다', () => {
  const now = kst('2026-12-27T18:32:00');
  assert.ok(!canBook(now, now) && !canBook(now + 6e4, now) && canBook(now + 6e4 + 1, now));
  assert.ok(canBook(now + 30 * DAY - 1, now) && !canBook(now + 30 * DAY, now));
});
test('고를 수 있는 시각이 하나라도 남은 날과 시간만 누를 수 있다', () => {
  const now = kst('2026-12-27T18:53:30'), at = (s) => kst(`2026-12-27T${s}:00`);
  assert.ok(hasTime(at('18:00'), HOUR, now), '6시 55분이 남음');
  assert.ok(!hasTime(at('18:00'), HOUR, at('18:54')), '6시 55분까지 1분뿐');
  assert.ok(!hasTime(at('17:00'), HOUR, now) && hasTime(at('19:00'), HOUR, now));
  assert.ok(hasTime(startOf(dayOf(now)), DAY, now) && !hasTime(startOf(dayOf(now) - 1), DAY, now));
  assert.ok(hasTime(startOf(dayOf(now) + 30), DAY, now) && !hasTime(startOf(dayOf(now) + 31), DAY, now));
  // 남은 시각이 있다고 한 칸에는 실제로 고를 시각이 있고, 없다고 한 칸에는 없습니다.
  for (let h = 0; h < 32 * 24; h += 1) { const from = startOf(dayOf(now)) + h * HOUR, some = Array.from({ length: 12 }, (_, i) => from + i * 3e5).some((x) => canBook(x, now)); assert.equal(hasTime(from, HOUR, now), some, String(h)); }
});
