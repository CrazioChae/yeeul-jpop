// 출석 등급과 하루 횟수를 보이는 조각. 내 정보(me.js), 왼쪽 메뉴(side.js), 글쓰기(board.js)가 함께 씁니다. 글은 문구/14-회원.md에서 옵니다.
import { me, store } from './account.js';
import { badge, button, el, grades, levelOf, modal, t } from './ui.js';

const ROUND = 2 * Math.PI * 26;
// 다음 등급까지 얼마나 왔는지 보이는 둥근 게이지. 가장 높은 등급이면 꽉 찹니다.
export function ring(days) {
  const next = grades[levelOf(days)], rate = next ? days / next.days : 1, text = next ? `${days}/${next.days}` : `${days}일`;
  const num = el('strong', { textContent: text });
  num.style.fontSize = `${Math.min(13, 72 / text.length)}px`;
  const box = el('div', { className: 'ring', role: 'img', ariaLabel: `${t('회원/출석 일수')} ${text.replace('일', '')}일`, innerHTML: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-bg" cx="32" cy="32" r="26"/><circle class="ring-fg" cx="32" cy="32" r="26"/></svg>' },
    el('div', { className: 'ring-in' }, num, el('small', { textContent: `${Math.floor(rate * 100)}%` })));
  const line = box.querySelector('.ring-fg').style;
  line.strokeDasharray = ROUND;
  line.strokeDashoffset = ROUND * (1 - rate);
  return box;
}
// 게이지 옆에 두는 글: 다음 등급까지 남은 날과 그 이름
export function goal(days) {
  const lv = levelOf(days), next = grades[lv];
  return next ? [el('span', { textContent: `${t('회원/다음 등급까지')} ${next.days - days}일` }), el('strong', { textContent: `Lv.${lv + 1} ${next.name}` })] : [el('strong', { textContent: t('회원/가장 높은 등급일 때') })];
}
// 오늘 남은 좋아요와 글. 관리자는 제한이 없다고 알립니다.
export function quotaLine() {
  const now = store.quota();
  if (!now) return el('p', { className: 'quota', textContent: t('회원/횟수 제한 없음'), hidden: !me?.admin }); // 저장소가 쉴 때는 회원도 남은 횟수를 알 수 없습니다.
  const part = (key, { left, max }) => el('span', { className: left ? '' : 'is-out' }, `${t(key)} `, el('strong', { textContent: `${left}/${max}` }));
  return el('p', { className: 'quota' }, el('span', { textContent: t('회원/오늘 남은 횟수') }), part('회원/좋아요', now.like), part('회원/게시글', now.post));
}
// 등급마다의 출석 일수와 하루 횟수
export function gradeGuide(days) {
  const now = levelOf(days), cell = (name, text) => el(name, { textContent: text });
  const rows = grades.map((g, i) => {
    const tr = el('tr', {}, el('th', { scope: 'row' }, badge(i + 1), i + 1 === now ? el('small', { textContent: t('회원/지금 등급') }) : null), cell('td', `${g.days}일`), cell('td', `${g.like}번`), cell('td', `${g.post}개`));
    if (i + 1 === now) tr.setAttribute('aria-current', 'true');
    return tr;
  });
  const head = el('tr', {}, ...['등급', '출석', '좋아요', '글'].map((x) => Object.assign(cell('th', t(`회원/등급표 ${x}`)), { scope: 'col' })));
  const ok = button(t('메뉴/확인'), () => dlg.close(), 'btn btn-sm btn-accent');
  const dlg = modal(t('회원/등급 안내 제목'), [el('p', { textContent: t('회원/등급 안내') }), el('table', { className: 'me-grades' }, el('thead', {}, head), el('tbody', {}, ...rows))], [ok]);
  ok.focus({ preventScroll: true });
}
