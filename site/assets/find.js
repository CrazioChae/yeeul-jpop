// 게시판 글 검색. 제목, 내용, 별명, 말머리와 쓴 날짜에서 찾습니다. 단추 이름처럼 화면에만 있는 글자는 찾지 않습니다.
import { noSpots } from './spot.js';
const ymd = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
export const day = (d) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일').replace(/^(\d+)-0?(\d+)$/, '$1년 $2월').replace(/^\d+$/, '$&년');
export const wordsOf = (x) => `${x.tag ?? ''} ${x.title} ${x.name} ${day(ymd.format(x.at))} ${noSpots(x.body, x.photos)}`.toLowerCase();

// 글자를 칠 때마다 다시 만들지 않게 한 번 만든 글자를 둡니다. 글이 바뀌면 forget으로 지웁니다.
let known = new WeakMap();
export const forget = () => { known = new WeakMap(); };
export function finds(x, q, tag = '') {
  if (tag && x.tag !== tag) return false;
  if (!q) return true;
  if (!known.has(x)) known.set(x, wordsOf(x));
  return known.get(x).includes(q);
}
