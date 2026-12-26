// 왼쪽 위 회원 단추로 여는 메뉴. 로그인한 사람의 등급·출석, 내 정보, 받은 댓글, 관리자 페이지(관리자 전용)와 로그아웃만 보입니다. 글은 문구/14-회원.md에서 옵니다.
import { open, signOut, store, watch } from './account.js';
import { adminMark, dayNo } from './design.js';
import { $, badge, config, el, flag, grades, levelOf, staffMark, t } from './ui.js';
const dlg = $('#side'), box = $('#side-me'), btn = $('#side-open');
const guestSvg = btn?.innerHTML ?? '';

const ICO = {
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M5 19.5a7 7 0 0 1 14 0"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

const iconEl = (name) => el('span', { className: 'side-ico', innerHTML: ICO[name] });
const isMePage = () => /(?:^|\/)me\.html$/.test(location.pathname);
const navLink = (href, key, ico, active = false, extra = null) => {
  const a = el('a', { href, className: 'side-link' }, iconEl(ico), el('span', { textContent: t(key) }), extra);
  if (active) a.setAttribute('aria-current', 'page');
  return a;
};
const adminLink = () => el('div', { className: 'side-admin-wrap' },
  el('a', { href: 'admin.html', className: 'side-link side-admin' },
    iconEl('admin'), el('span', { textContent: t('메뉴/관리자 페이지') }), el('span', { className: 'side-arrow', textContent: '→', ariaHidden: 'true' })));
const note = (key) => el('p', { className: 'side-note', textContent: t(key) });

function setTrigger(me) {
  if (!btn) return;
  if (me) {
    btn.classList.add('is-in');
    btn.textContent = [...me.name][0] || '';
  } else {
    btn.classList.remove('is-in');
    btn.innerHTML = guestSvg;
  }
}

const guest = () => {
  setTrigger(null);
  box.replaceChildren(el('div', { className: 'side-profile' },
    note('메뉴/로그인하지 않았을 때'),
    el('a', { href: 'me.html', className: 'btn btn-accent btn-sm side-login', textContent: t('메뉴/로그인') })));
};

function draw(u) {
  if (u.state === 'out') return guest();
  if (u.state !== 'in') {
    setTrigger(null);
    return box.replaceChildren(...(u.state === 'error' ? [note('메뉴/불러오지 못했을 때')] : []), navLink('me.html', '메뉴/내 정보', 'user', isMePage()), ...(u.state === 'new' && adminMark() ? [adminLink()] : []));
  }
  const { me } = u;
  setTrigger(me);
  const lv = levelOf(me.days), next = grades[lv];
  const progress = next
    ? el('div', { className: 'side-att' },
      el('div', { className: 'side-att-row' }, el('span', { textContent: `${t('회원/다음 등급까지')} · Lv.${lv + 1} ${next.name}` }), el('strong', { textContent: `${t('회원/출석 일수')} ${Math.min(me.days, next.days)}/${next.days}일` })),
      el('progress', { value: Math.min(me.days, next.days), max: next.days }))
    : el('div', { className: 'side-att' }, el('div', { className: 'side-att-row' }, el('span', { textContent: t('회원/가장 높은 등급일 때') }), el('strong', { textContent: `${t('회원/출석 일수')} ${me.days}일` })));

  const profile = el('div', { className: 'side-profile' },
    el('div', { className: 'side-who' },
      el('span', { className: 'side-ava', textContent: [...me.name][0], ariaHidden: 'true' }),
      el('div', {}, el('strong', {}, me.name, me.admin ? staffMark() : null), badge(lv))),
    progress);

  const inboxPill = el('span', { className: 'side-pill', hidden: true });
  const onMe = isMePage(), onInbox = onMe && location.hash === '#inbox';
  const menu = el('div', { className: 'side-group' },
    navLink('me.html', '메뉴/내 정보', 'user', onMe && !onInbox),
    navLink('me.html#inbox', '메뉴/받은 댓글', 'inbox', onInbox, inboxPill));

  const adminBox = me.admin ? adminLink() : null;

  const foot = el('div', { className: 'side-foot' },
    el('button', { type: 'button', className: 'side-link side-out', onclick: signOut }, iconEl('out'), el('span', { textContent: t('메뉴/로그아웃') })));

  box.replaceChildren(profile, menu, adminBox, foot);

  store?.news?.().then((xs) => {
    const n = xs?.length ?? 0;
    if (!n) return;
    inboxPill.textContent = n >= 50 ? '50+' : String(n);
    inboxPill.hidden = false;
  }).catch(() => {});
  return undefined;
}

// 예전에 방문자 수와 문의 간격을 세려고 기기에 남긴 날짜입니다. 이제 쓰지 않으므로 지웁니다.
try { for (const key of ['yeeul-visit', 'yeeul-contact']) localStorage.removeItem(key); } catch { /* 저장소를 막아 둔 브라우저 */ }

let watching = false;
function show() {
  dlg.showModal();
  btn.setAttribute('aria-expanded', 'true');
  if (watching) return;
  if (config && !flag()) return guest(); // 로그인한 적이 없는 기기에서는 로그인 도구를 불러오지 않습니다.
  watching = true;
  box.replaceChildren(note('메뉴/불러오는 중'));
  watch(draw);
  open().catch(() => { watching = false; box.replaceChildren(note('메뉴/불러오지 못했을 때'), navLink('me.html', '메뉴/내 정보', 'user', isMePage())); });
}
if (dlg) {
  btn.onclick = show;
  dlg.onclose = () => btn.setAttribute('aria-expanded', 'false');
  // 어두운 바깥이나 링크를 누르면 닫습니다.
  dlg.onclick = (e) => { if (e.target === dlg || e.target.closest('a, #side-close, .side-out')) dlg.close(); };
  // 로그인한 사람의 출석을 하루에 한 번 셉니다. 화면을 다 그린 뒤에 합니다.
  let day = '';
  try { day = localStorage.getItem('yeeul-day'); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (config && flag() && day !== dayNo()) setTimeout(() => open().catch(() => {}), 2500);
}
