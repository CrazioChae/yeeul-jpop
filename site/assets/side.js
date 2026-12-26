// 왼쪽 위 회원 단추로 여는 메뉴. 로그인한 사람의 등급·출석, 알림, 내 정보, 받은 댓글, 관리자 페이지(관리자 전용)와 로그아웃만 보입니다. 글은 문구/14-회원.md에서 옵니다.
import { open, signOut, store, watch } from './account.js';
import { adminMark, dayNo } from './design.js';
import { $, badge, config, el, flag, fmt, grades, levelOf, staffMark, t } from './ui.js';
const dlg = $('#side'), box = $('#side-me'), btn = $('#side-open');
const guestSvg = btn?.innerHTML ?? '';

const ICO = {
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M5 19.5a7 7 0 0 1 14 0"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  like: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5 4.2 12.8a4.9 4.9 0 0 1 6.9-6.9l.9.9.9-.9a4.9 4.9 0 0 1 6.9 6.9z"/></svg>',
  level: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V5"/><path d="m6 11 6-6 6 6"/></svg>',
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

/* 알림: 댓글, 답글, 좋아요, 등급. 메뉴를 열 때 불러오고, 보여 준 뒤에는 확인한 것으로 저장합니다. 내 정보에서 종류마다 끌 수 있습니다. */
const SHOW = 6, AGAIN = 10 * 6e4, SAVED = 'yeeul-alerts';
let alertList = null, alertPill = null;
const count = (n) => (n > 9 ? '9+' : String(n));
// 새 알림이 있으면 회원 단추에 점을 찍습니다. 다른 화면에서도 보이게 마지막에 센 수를 이 기기에 남깁니다.
function dot(n) {
  btn?.classList.toggle('has-new', n > 0);
  btn?.setAttribute('aria-label', n > 0 ? `${t('메뉴/메뉴 열기')} (${t('메뉴/새 알림')} ${count(n)}개)` : t('메뉴/메뉴 열기'));
}
const saved = () => { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } };
function keep(n) {
  dot(n ?? 0);
  try { if (n === null) localStorage.removeItem(SAVED); else localStorage.setItem(SAVED, JSON.stringify({ n, at: Date.now() })); } catch { /* 저장소를 막아 둔 브라우저 */ }
}
function alertRow(x, me) {
  const level = levelOf(me.days), text = x.kind === 'level' ? t('메뉴/등급 알림') : x.kind === 'like' ? t('메뉴/좋아요 알림') : `${x.name}${t(x.kind === 'reply' ? '메뉴/답글 알림' : '메뉴/댓글 알림')}`;
  const sub = x.kind === 'level' ? `Lv.${level} ${grades[level - 1].name}` : x.kind === 'like' ? `♥ ${x.likes} · ${x.text}` : x.text;
  return el('li', { className: x.fresh ? 'is-new' : '' }, el('a', { href: x.post ? `community.html?post=${x.post}` : 'me.html', className: 'side-al' },
    iconEl(x.kind === 'like' || x.kind === 'level' ? x.kind : 'inbox'),
    el('span', { className: 'side-al-main' }, el('strong', { textContent: text }), el('span', { className: 'side-al-sub', textContent: sub }), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
    x.fresh ? el('span', { className: 'side-al-new', role: 'img', ariaLabel: t('메뉴/새 알림') }) : null));
}
const alertNote = (key) => el('li', { className: 'side-note', textContent: t(key) });
async function drawAlerts(me) {
  const list = alertList, pill = alertPill;
  try {
    const xs = await store.alerts();
    if (list !== alertList) return;
    const n = xs.filter((x) => x.fresh).length;
    pill.hidden = !n;
    pill.textContent = count(n);
    list.replaceChildren(...(xs.length ? xs.slice(0, SHOW).map((x) => alertRow(x, me)) : [alertNote(me.mute.length > 3 ? '메뉴/알림을 모두 껐을 때' : '메뉴/알림이 없을 때')]));
    keep(0);
    if (n) store.seen().catch(() => {});
  } catch (e) {
    console.warn(e.code ?? e.message);
    if (list === alertList) list.replaceChildren(alertNote('메뉴/알림을 불러오지 못했을 때'));
  }
}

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
  alertList = null;
  setTrigger(null);
  box.replaceChildren(el('div', { className: 'side-profile' },
    note('메뉴/로그인하지 않았을 때'),
    el('a', { href: 'me.html', className: 'btn btn-accent btn-sm side-login', textContent: t('메뉴/로그인') })));
};

function draw(u) {
  if (u.state === 'out') return guest();
  if (u.state !== 'in') {
    alertList = null;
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

  alertPill = el('span', { className: 'side-pill', hidden: true });
  alertList = el('ul', { className: 'side-al-list' }, alertNote('메뉴/불러오는 중'));
  const alerts = el('section', { className: 'side-alerts', ariaLabel: t('메뉴/알림') },
    el('div', { className: 'side-al-head' }, el('h3', { textContent: t('메뉴/알림') }), alertPill, el('a', { href: 'me.html#alerts', textContent: t('메뉴/알림 설정') })), alertList);
  const onMe = isMePage(), onInbox = onMe && location.hash === '#inbox';
  const menu = el('div', { className: 'side-group' },
    navLink('me.html', '메뉴/내 정보', 'user', onMe && !onInbox),
    navLink('me.html#inbox', '메뉴/받은 댓글', 'inbox', onInbox));

  const adminBox = me.admin ? adminLink() : null;

  const foot = el('div', { className: 'side-foot' },
    el('button', { type: 'button', className: 'side-link side-out', onclick: () => { dlg.close(); signOut(); } }, iconEl('out'), el('span', { textContent: t('메뉴/로그아웃') })));

  box.replaceChildren(...[profile, alerts, menu, adminBox, foot].filter(Boolean));
  now = me;
  if (dlg.open) drawAlerts(me);
  return undefined;
}

// 예전에 방문자 수와 문의 간격을 세려고 기기에 남긴 날짜입니다. 이제 쓰지 않으므로 지웁니다.
try { for (const key of ['yeeul-visit', 'yeeul-contact']) localStorage.removeItem(key); } catch { /* 저장소를 막아 둔 브라우저 */ }

let watching = false, now = null; // now는 메뉴에 그려 둔 회원
function show() {
  dlg.showModal();
  btn.setAttribute('aria-expanded', 'true');
  if (watching) { if (alertList && now) drawAlerts(now); return; }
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
  dlg.onclick = (e) => { if (e.target === dlg || e.target.closest('a, #side-close')) dlg.close(); };
  // 새 알림이 있는지는 10분에 한 번만 다시 봅니다. 메뉴를 열면 바로 다시 봅니다.
  if (flag()) dot(saved()?.n ?? 0);
  watch((u) => {
    if (u.state === 'out') return keep(null);
    if (u.state !== 'in' || dlg.open || Date.now() - (saved()?.at ?? 0) < AGAIN) return undefined;
    return store?.alerts().then((xs) => keep(xs.filter((x) => x.fresh).length), (e) => console.warn(e.code ?? e.message));
  });
  document.addEventListener('yeeul-seen', () => keep(0));
  // 로그인한 사람의 출석을 하루에 한 번 셉니다. 화면을 다 그린 뒤에 합니다.
  let day = '';
  try { day = localStorage.getItem('yeeul-day'); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (config && flag() && day !== dayNo()) setTimeout(() => open().catch(() => {}), 2500);
}
