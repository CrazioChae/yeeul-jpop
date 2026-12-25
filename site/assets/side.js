// 왼쪽 위 ≡ 단추로 여는 메뉴. 로그인한 사람의 상태와 등급, 내 정보와 관리자 링크를 보입니다. 글은 문구/14-회원.md에서 옵니다.
import { level, open, signOut, watch } from './account.js';
import { dayNo } from './design.js';
import { $, badge, button, config, el, flag, t } from './ui.js';
const dlg = $('#side'), box = $('#side-me'), btn = $('#side-open');
const link = (href, key) => el('a', { href, className: 'side-link', textContent: t(key) });
const note = (key) => el('p', { className: 'side-note', textContent: t(key) });
const guest = () => box.replaceChildren(note('메뉴/로그인하지 않았을 때'), el('a', { href: 'me.html', className: 'btn btn-accent btn-sm', textContent: t('메뉴/로그인') }));

function draw(u) {
  if (u.state === 'out') return guest();
  if (u.state !== 'in') return box.replaceChildren(...(u.state === 'error' ? [note('메뉴/불러오지 못했을 때')] : []), link('me.html', '메뉴/내 정보'));
  const { me } = u, rank = el('span');
  box.replaceChildren(
    el('div', { className: 'side-who' }, el('span', { className: 'side-ava', textContent: [...me.name][0], ariaHidden: 'true' }), el('div', {}, el('strong', { textContent: me.name }), rank)),
    link('me.html', '메뉴/내 정보'), link('me.html#inbox', '메뉴/받은 댓글'),
    ...(me.admin ? [el('h3', { textContent: t('메뉴/관리 제목') }), link('admin.html', '메뉴/관리자 페이지'), link('admin.html#news', '메뉴/소식 검수'), link('community.html#hidden', '메뉴/숨긴 글 확인'), link('admin.html#bans', '메뉴/이용 제한 목록')] : []),
    button(t('메뉴/로그아웃'), signOut, 'side-link side-out'));
  level().then(({ lv }) => rank.replaceChildren(badge(lv)), (e) => console.warn(e.code ?? e.message));
  return undefined;
}

let watching = false;
function show() {
  dlg.showModal();
  btn.setAttribute('aria-expanded', 'true');
  if (watching) return;
  if (config && !flag()) return guest(); // 로그인한 적이 없는 기기에서는 로그인 도구를 불러오지 않습니다.
  watching = true;
  box.replaceChildren(note('메뉴/불러오는 중'));
  watch(draw);
  open().catch(() => { watching = false; box.replaceChildren(note('메뉴/불러오지 못했을 때'), link('me.html', '메뉴/내 정보')); });
}
if (dlg) {
  btn.onclick = show;
  dlg.onclose = () => btn.setAttribute('aria-expanded', 'false');
  // 어두운 바깥이나 링크를 누르면 닫습니다.
  dlg.onclick = (e) => { if (e.target === dlg || e.target.closest('a, #side-close')) dlg.close(); };
  // 로그인한 사람의 출석을 하루에 한 번 셉니다. 화면을 다 그린 뒤에 합니다.
  let day = '';
  try { day = localStorage.getItem('yeeul-day'); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (config && flag() && day !== dayNo()) setTimeout(() => open().catch(() => {}), 2500);
}
