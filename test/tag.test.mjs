import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { suggestTag } from '../site/assets/tag.js';

const page = await readFile(new URL('../site/community.html', import.meta.url), 'utf8');
const { hints, tagNow, tags } = JSON.parse(page.match(/id="page-text">(.*?)<\/script>/s)[1]).board;

test('실제로 쓸 법한 글에 맞는 말머리를 고른다', () => {
  const samples = [
    ['요네즈 켄시 내한 가시는 분', '1월에 같이 가실 분 있나 궁금해요', '공연'], ['티켓팅 언제 하나요?', '요아소비 콘서트 예매 일정 아시는 분', '공연'], ['유우리 콘서트 후기', '셋리스트 미쳤어요', '공연'],
    ['겨울에 듣기 좋은 노래 추천해요', '백넘버 히로인', '곡·영상'], ['요즘 꽂힌 노래', '아도 신곡인데 다들 들어보세요', '곡·영상'], ['노래 추천해 주세요', '잔잔한 걸로요', '곡·영상'],
    ['이 노래 제목이 뭐예요?', '카페에서 들었는데 모르겠어요', '질문'], ['가사 뜻이 궁금합니다', '2절 부분이요', '질문'], ['일본어 공부 어떻게 하세요', '저는 노래로 하는데', '질문'],
    ['어제 올라온 영상 재밌어요', '쇼츠도 봤습니다', '곡·영상'], ['뮤비 해석', '마지막 장면이 인상 깊었어요', '곡·영상'],
    ['킹누 새 앨범 발매 소식', '3월에 나온다고 합니다', '정보'], ['오리콘 차트 순위', '이번 주 1위', '정보'],
    ['구독자 이벤트 합니다', '댓글로 응모해 주세요', '정보'], ['안녕하세요', '오늘 가입했습니다', '자유'], ['퇴근길', '비가 오네요', '자유'],
    ['ㅋㅋㅋ', '심심하다', ''], ['토라코', '귀여워요', ''],
    ['친구가 안내한 곳', '내한테 딱 맞음', ''], ['이거 봐', 'https://example.com/?q=콘서트', ''],
  ];
  for (const [title, body, want] of samples) assert.equal(suggestTag(title, body, hints), want, title);
});

test('추천하는 말머리는 게시판에 있는 말머리다', () => {
  assert.equal(Object.keys(hints).length, 5);
  for (const x of Object.keys(hints)) assert.ok(tags.includes(x), x);
  assert.equal(suggestTag('', '', hints), '');
});

test('합친 말머리는 지금 있는 말머리로 이어진다', () => {
  assert.equal(tagNow['일상'], '자유');
  for (const [was, now] of Object.entries(tagNow)) assert.ok(!tags.includes(was) && tags.includes(now), was);
});
