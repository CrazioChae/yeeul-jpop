// 등급과 경험치, 하루 횟수를 보이는 조각. 내 정보(me.js), 왼쪽 메뉴(side.js), 글쓰기(board.js)가 함께 씁니다. 글은 문구/14-회원.md에서 옵니다.
import { me, store } from './account.js';
import { badge, button, el, grades, levelOf, modal, t } from './ui.js';

const ROUND = 2 * Math.PI * 26, num = (x) => x.toLocaleString('ko-KR');
// 지금 등급에서 다음 등급까지 얼마나 왔는지(0~1). 가장 높은 등급이면 1입니다.
export const rateOf = (xp) => { const lv = levelOf(xp), next = grades[lv], from = grades[lv - 1].xp; return next ? (xp - from) / (next.xp - from) : 1; };
export const xpText = (xp) => { const next = grades[levelOf(xp)]; return next ? `${num(xp)}/${num(next.xp)}` : num(xp); };
// 다음 등급까지 얼마나 왔는지 보이는 둥근 게이지. 가장 높은 등급이면 꽉 찹니다.
export function ring(xp) {
  const text = xpText(xp), [have, need] = text.split('/'), value = el('strong', { textContent: have });
  value.style.fontSize = `${Math.min(15, 72 / have.length)}px`;
  const box = el('div', { className: 'ring', role: 'img', ariaLabel: `${t('회원/경험치')} ${text}`, innerHTML: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-bg" cx="32" cy="32" r="26"/><circle class="ring-fg" cx="32" cy="32" r="26"/></svg>' },
    el('div', { className: 'ring-in' }, value, el('small', { textContent: need ? `/${need}` : 'XP' })));
  const line = box.querySelector('.ring-fg').style;
  line.strokeDasharray = ROUND;
  line.strokeDashoffset = ROUND * (1 - rateOf(xp));
  return box;
}
// 게이지 옆에 두는 글: 다음 등급까지 남은 경험치와 그 이름
export function goal(xp) {
  const lv = levelOf(xp), next = grades[lv];
  return next ? [el('span', { textContent: `${t('회원/다음 등급까지')} ${num(next.xp - xp)} XP` }), el('strong', { textContent: `Lv.${lv + 1} ${next.name}` })] : [el('strong', { textContent: t('회원/가장 높은 등급일 때') })];
}
// 오늘 모은 경험치와 오늘 남은 좋아요, 글, 댓글. 관리자는 횟수 제한이 없다고 알립니다.
export function quotaLine() {
  const now = store.quota(), today = store.today(); // 저장소가 쉴 때는 둘 다 알 수 없습니다.
  const part = (key, a, b, out = false) => el('span', { className: out ? 'is-out' : '' }, `${t(key)} `, el('strong', { textContent: `${a}/${b}` }));
  const left = now ? [el('span', { textContent: t('회원/오늘 남은 횟수') }), ...[['회원/좋아요', now.like], ['회원/게시글', now.post], ['회원/댓글', now.talk]].map(([key, x]) => part(key, x.left, x.max, !x.left))] : me?.admin ? [el('span', { textContent: t('회원/횟수 제한 없음') })] : [];
  return el('div', { className: 'quota', hidden: !today && !left.length }, today ? el('p', {}, part('회원/오늘 모은 경험치', today.got, today.max)) : null, left.length ? el('p', {}, ...left) : null);
}
// 등급마다의 경험치와 하루 횟수
export function gradeGuide(xp) {
  const now = levelOf(xp), cell = (name, text) => el(name, { textContent: text });
  const rows = grades.map((g, i) => {
    const tr = el('tr', {}, el('th', { scope: 'row' }, badge(i + 1), i + 1 === now ? el('small', { textContent: t('회원/지금 등급') }) : null),
      ...[num(g.xp), `${g.like}번`, `${g.post}개`, g.gap < 60 ? `${g.gap}분` : `${g.gap / 60}시간`, `${g.talk}개`].map((x) => cell('td', x)));
    if (i + 1 === now) tr.setAttribute('aria-current', 'true');
    return tr;
  });
  const head = el('tr', {}, ...['등급', '경험치', '좋아요', '글', '글 간격', '댓글'].map((x) => Object.assign(cell('th', t(`회원/등급표 ${x}`)), { scope: 'col' })));
  const ok = button(t('메뉴/확인'), () => dlg.close(), 'btn btn-sm btn-accent');
  const dlg = modal(t('회원/등급 안내 제목'), [el('p', { textContent: t('회원/등급 안내') }), el('table', { className: 'me-grades' }, el('thead', {}, head), el('tbody', {}, ...rows)), el('p', { className: 'me-grades-note', textContent: t('회원/경험치 안내') })], [ok]);
  ok.focus({ preventScroll: true });
}
