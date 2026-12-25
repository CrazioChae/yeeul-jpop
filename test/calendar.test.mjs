import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calEvent, googleUrl, ics, startTime } from '../site/assets/cal-event.js';

const one = { id: 'a-20270109', artist: '가수', title: '공연, 서울; 1부', startDate: '2027-01-09', city: '서울', venue: '홀', note: '오후 6시 30분 시작 · 함께 출연', ticketUrl: 'https://example.com/?a=1&b=2', checkedAt: '2026-12-25' };

test('시작 시각이 하나면 한국 시각으로 넣습니다', () => {
  assert.deepEqual(startTime(one), { h: 18, m: 30 });
  const e = calEvent(one);
  assert.deepEqual([e.allDay, e.start, e.end], [false, '20270109T093000Z', '20270109T113000Z']);
  assert.deepEqual(startTime({ ...one, note: '오후 12시 시작' }), { h: 12, m: 0 });
});

test('시각이 없거나 여러 개이거나 여러 날이면 하루 종일 일정입니다', () => {
  for (const c of [{ ...one, note: '' }, { ...one, note: undefined }, { ...one, note: '오후 2시, 오후 7시 시작' }, { ...one, note: '오후 6시에 예매 시작' }]) {
    const e = calEvent(c);
    assert.deepEqual([e.allDay, e.start, e.end], [true, '20270109', '20270110']);
  }
  const e = calEvent({ ...one, startDate: '2027-02-27', endDate: '2027-02-28' });
  assert.deepEqual([e.allDay, e.start, e.end], [true, '20270227', '20270301']);
});

test('Google 캘린더 링크와 일정 파일에 내용이 그대로 들어갑니다', () => {
  const q = new URL(googleUrl(one, { timed: '2시간으로 넣음.' })).searchParams;
  assert.equal(q.get('text'), one.title);
  assert.match(q.get('details'), /a=1&b=2\n2시간으로 넣음\./);
  const file = ics(one, { changed: '긴 안내 '.repeat(30) });
  assert.ok(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!/[^\r]\n/.test(file));
  assert.match(file.replaceAll('\r\n ', ''), /SUMMARY:공연\\, 서울\\; 1부\r\n/);
});

test('등록된 공연을 모두 일정으로 바꿀 수 있습니다', () => {
  const { concerts } = JSON.parse(readFileSync(new URL('../site/data/concerts.json', import.meta.url), 'utf8'));
  for (const c of concerts.filter((x) => x.startDate)) { assert.match(c.id, /^[\w-]+$/); assert.match(ics(c), /DTSTART(;VALUE=DATE:\d{8}|:\d{8}T\d{6}Z)\r\n/); }
});
