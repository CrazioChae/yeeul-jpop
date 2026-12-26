import test from 'node:test';
import assert from 'node:assert/strict';
import { day, finds, forget } from '../site/assets/find.js';

const x = { tag: '공연', title: 'YOASOBI 내한', name: '별명이', at: new Date('2026-12-25T16:00:00Z'), body: '첫 줄\n⟦사진 1⟧\n끝 줄', photos: 1 };
test('제목, 내용, 별명, 말머리, 한국 날짜에서 찾는다', () => {
  for (const q of ['yoasobi', '끝 줄', '별명이', '공연', '2026년 12월 26일', '']) assert.ok(finds(x, q), q);
  for (const q of ['사진', '댓글', '공유', '12월 25일']) assert.ok(!finds(x, q), q);
  assert.deepEqual([finds(x, 'yoasobi', '공연'), finds(x, 'yoasobi', '자유'), finds(x, '', '자유')], [true, false, false]);
});
test('말머리가 없는 글과 고친 글도 찾는다', () => {
  const y = { title: '제목', name: '이름', at: new Date(0), body: '예전 글' };
  assert.ok(finds(y, '예전') && !finds(y, 'undefined'));
  y.body = '새 글';
  forget();
  assert.ok(finds(y, '새 글') && !finds(y, '예전'));
});
test('날짜는 읽기 쉽게 적는다', () => assert.deepEqual(['2026-01-05', '2026-01', '2026'].map(day), ['2026년 1월 5일', '2026년 1월', '2026년']));
