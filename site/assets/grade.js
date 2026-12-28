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
  value.style.fontSize = `${Math.min(15, 66 / have.length)}px`;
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
const ICO = {
  day: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M8.5 13.8h.01M12 13.8h.01M15.5 13.8h.01M8.5 16.8h.01M12 16.8h.01"/></svg>',
  post: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.2L15.8 5a2.2 2.2 0 0 1 3.1 3.1L8.2 19z"/><path d="m14 6.8 3.1 3.1"/></svg>',
  like: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5 4.2 12.8a4.9 4.9 0 0 1 6.9-6.9l.9.9.9-.9a4.9 4.9 0 0 1 6.9 6.9z"/></svg>',
  talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.6a8 8 0 0 1-8.3 7.6 9 9 0 0 1-3.6-.7L4 20l1.4-3.8a7.2 7.2 0 0 1-1.7-4.6A8 8 0 0 1 12.2 4a8 8 0 0 1 8.3 7.6z"/></svg>',
  done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.8-9.2"/></svg>',
};
// 일일 퀘스트. 경험치를 얻는 활동을 아이콘으로 보이고, 다 한 것은 어둡게 하고 V를 표시합니다. 두 번 하는 것은 한 만큼 테두리가 찹니다.
const QUEST = { day: '회원/퀘스트 출석', post: '회원/퀘스트 글', like: '회원/퀘스트 좋아요', talk: '회원/퀘스트 댓글' };
function questList(xs) {
  const row = ({ kind, n, max, xp }) => {
    const done = n >= max, ico = el('span', { className: 'quest-ico', innerHTML: ICO[kind] + (done ? `<span class="quest-ok">${ICO.done}</span>` : ''), ariaHidden: 'true' });
    ico.style.setProperty('--done', n / max);
    return el('li', { className: done ? 'is-done' : '' }, ico, el('strong', { textContent: max > 1 ? `${t(QUEST[kind])} ${n}/${max}` : t(QUEST[kind]) }), el('small', { textContent: `+${xp} XP` }), done ? el('span', { className: 'xp-said', textContent: t('회원/퀘스트 완료') }) : null);
  };
  return el('section', { className: 'quests', ariaLabel: t('회원/일일 퀘스트') }, el('h3', { textContent: t('회원/일일 퀘스트') }), el('ul', {}, ...xs.map(row)));
}
// 일일 퀘스트와 오늘 남은 좋아요, 글, 댓글. 관리자는 횟수 제한이 없다고 알립니다.
export function quotaLine() {
  const now = store.quota(), xs = store.quests(); // 저장소가 쉴 때는 둘 다 알 수 없습니다.
  const part = (key, { left, max }) => el('span', { className: left ? '' : 'is-out' }, `${t(key)} `, el('strong', { textContent: `${left}/${max}` }));
  const left = now ? [el('span', { textContent: t('회원/오늘 남은 횟수') }), part('회원/좋아요', now.like), part('회원/게시글', now.post), part('회원/댓글', now.talk)] : me?.admin ? [el('span', { textContent: t('회원/횟수 제한 없음') })] : [];
  return el('div', { className: 'quota', hidden: !xs && !left.length }, xs ? questList(xs) : null, left.length ? el('p', {}, ...left) : null);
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
