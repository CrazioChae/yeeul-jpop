import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLivePage, pickLive } from '../scripts/live.mjs';

const page = (o = {}, canonical = 'https://www.youtube.com/watch?v=aaaaaaaaaaa') => `<link rel="canonical" href="${canonical}">{"videoDetails":${JSON.stringify({
  videoId: 'aaaaaaaaaaa', title: '노래방 {1부} "시작"', channelId: 'UC1', isLive: true, isLiveContent: true, ...o })},"playerConfig":{}}`;

test('방송 중일 때만 라이브로 본다', () => {
  assert.deepEqual(parseLivePage(page(), 'UC1'), { id: 'aaaaaaaaaaa', title: '노래방 {1부} "시작"', embed: true });
  assert.equal(parseLivePage(page({}, 'https://www.youtube.com/channel/UC1'), 'UC1'), null);
  assert.equal(parseLivePage(page({ isLive: undefined, isUpcoming: true }), 'UC1'), null); // 예약
  assert.equal(parseLivePage(page({ isLiveContent: false }), 'UC1'), null); // 최초 공개
  assert.equal(parseLivePage(page({ channelId: 'UC2' }), 'UC1'), null); // 남의 채널
  assert.throws(() => parseLivePage('<html>확인이 필요합니다</html>', 'UC1')); // 막힌 화면을 "라이브 아님"으로 보지 않습니다
});

test('API 결과에서 라이브를 고른다', () => {
  const v = (o = {}) => ({ id: 'aaaaaaaaaaa', snippet: { channelId: 'UC1', liveBroadcastContent: 'live', title: '방송', ...o.s }, status: { privacyStatus: 'public', embeddable: true, ...o.t }, contentDetails: { duration: 'P0D', ...o.c } });
  assert.equal(pickLive([v({ s: { liveBroadcastContent: 'upcoming' } }), v()], 'UC1').title, '방송');
  assert.equal(pickLive([v({ c: { duration: 'PT3M' } })], 'UC1'), null); // 최초 공개
  assert.equal(pickLive([v({ s: { channelId: 'UC2' } })], 'UC1'), null);
  assert.equal(pickLive([v({ t: { embeddable: false } })], 'UC1').embed, false);
});
