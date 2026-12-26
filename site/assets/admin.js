// 관리자 페이지. 협업 문의와 이용 제한을 보고, 아티스트 소식을 검수하고, 홈페이지 디자인을 바꿉니다. 화면의 글은 문구/13-관리자.md에서 옵니다.
import { coverBox } from './cover-box.js';
import { plain } from './letters.js';
import { noSpots } from './spot.js';
import { flag, problem } from './ui.js';
import { visitsBox } from './visits.js';
import { canBook, whenBox } from './when.js';
import { ACCENTS, DEFAULT, OPTIONS, markAdmin, paint, sanitize } from './design.js';
const $ = (s) => document.querySelector(s);
const { config, theme, tags = [], words = [], t: TXT } = JSON.parse($('#page-text').textContent);
const t = (k) => TXT[k] ?? k;
const nav = $('#ad-nav'), side = $('#ad-side'), main = $('#ad-main'), out = $('#ad-out');
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
let store = null, turn, toastTimer;
// 실수로 누르지 않게 먼저 묻습니다.
const signOut = () => confirm(t('알림/로그아웃 확인')) && store.logout();

const ERR_KEYS = new Set([
  '저장하지 못했을 때', '다 지우지 못했을 때', '로그인하지 못했을 때', '불러오지 못했을 때', '복사하지 못했을 때',
  '소식 출처가 잘못됐을 때', '소식에 쓸 수 없는 내용이 있을 때', '별명이 없을 때', '권한이 없을 때',
  '예약 시각이 잘못됐을 때', '예약 시각을 고르지 않았을 때', '이미 올라간 예약일 때', '앨범을 찾지 못했을 때', '요청 off', '요청 gone', '요청 busy', '요청 asked',
]);

const ICONS = {
  '협업 문의': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  제보: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/></svg>',
  '이용 제한': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 7v5c0 5 3.5 8.5 8 9.5 4.5-1 8-4.5 8-9.5V7z"/><path d="M9.5 9.5 14.5 14.5M14.5 9.5l-5 5"/></svg>',
  '소식 검수': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 9h7M8 13h7M8 17h4"/></svg>',
  '디자인': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9.5" cy="9.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="9.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14" r="1.2" fill="currentColor" stroke="none"/><path d="M9 15.5a2 2 0 0 0 2 2"/></svg>',
};

function el(tag, props = {}, ...kids) {
  const { dataset, ...rest } = props;
  const n = Object.assign(document.createElement(tag), rest);
  if (dataset) Object.assign(n.dataset, dataset);
  n.append(...kids.filter((k) => k != null));
  return n;
}
const button = (key, onclick, cls = 'btn btn-ghost') => el('button', { type: 'button', className: cls, textContent: t(`버튼/${key}`), onclick });
const empty = (key) => el('p', { className: 'ad-empty', textContent: t(key) });
const box = (title, ...kids) => el('div', { className: 'box' }, el('h2', { className: 'sec-title', textContent: t(title) }), ...kids);
const badgeCount = (n) => el('span', { className: 'ad-count', textContent: String(n) });
const panelHead = (titleKey, countNode, action = null, extra = '') => el('header', { className: `ad-head${extra ? ` ${extra}` : ''}` },
  el('div', { className: 'ad-head-left' }, el('h2', { className: 'ad-title', textContent: t(titleKey) }), countNode),
  action);

function say(key) {
  clearTimeout(toastTimer);
  if (!key) {
    out.textContent = '';
    delete out.dataset.tone;
    return;
  }
  const err = ERR_KEYS.has(key);
  out.dataset.tone = err ? 'err' : 'ok';
  out.textContent = t(`알림/${key}`);
  toastTimer = setTimeout(() => {
    out.textContent = '';
    delete out.dataset.tone;
  }, err ? 6500 : 4200);
}

async function run(btn, fn, fail = '저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say(fail); } finally { btn.disabled = false; }
}

function setNavBadge(tabBtn, count) {
  let b = tabBtn.querySelector('.nav-badge');
  if (!count) { b?.remove(); return; }
  if (!b) { b = el('span', { className: 'nav-badge' }); tabBtn.append(b); }
  b.textContent = String(count);
}

/* 로그인 */
function onUser(u) {
  say('');
  if (config && u.state !== 'error') markAdmin(u.state === 'in');
  if (u.state === 'in') {
    if (config) flag(true); // 다른 화면도 로그인한 것을 알게 합니다.
    return showTabs(u.email);
  }
  turn = {};
  nav.replaceChildren();
  main.replaceChildren();
  const leave = button('로그아웃', signOut);
  if (u.state === 'denied') {
    side.replaceChildren(el('div', { className: 'box ad-auth-box' }, el('p', { textContent: t('알림/권한이 없을 때') }), el('p', { className: 'ad-auth-mail', textContent: u.email }), el('pre', { className: 'code', textContent: u.uid }), el('div', { className: 'btn-row' }, leave)));
    return undefined;
  }
  const login = button('로그인', () => run(login, () => store.login(), '로그인하지 못했을 때'), 'btn btn-main');
  side.replaceChildren(el('div', { className: 'box ad-auth-box' }, el('p', { textContent: t('화면 위쪽/로그인 안내') }), el('div', { className: 'btn-row' }, login)));
  if (u.state === 'error') say('불러오지 못했을 때');
  return undefined;
}

let byKey = {}; // 메뉴 이름 → 단추
// 메뉴에 새로 온 수를 보입니다. 제보와 신고는 한 메뉴에 더해 보입니다.
const waits = { 제보: 0, 신고: 0 };
function navBadge(key, n) {
  if (key in waits) { waits[key] = n; setNavBadge(byKey.제보, waits.제보 + waits.신고); } else setNavBadge(byKey[key], n);
}

// 잠근 것을 잊지 않게 어느 메뉴에서나 보입니다.
const lockNote = el('div', { className: 'box box-warn', hidden: true }, el('p', { textContent: t('알림/잠겨 있을 때') }));
const showLock = (at) => { lockNote.hidden = !at; };

/* 긴급 잠금: 도배가 일어나면 관리자 말고는 아무도 쓰지 못하게 합니다. */
function lockBox(at) {
  const lock = button('긴급 잠금', () => confirm(t('알림/긴급 잠금 확인')) && run(lock, async () => { await store.lock(); redraw(new Date()); say('잠근 뒤'); }), 'btn btn-danger');
  const free = button('잠금 풀기', () => confirm(t('알림/잠금 풀기 확인')) && run(free, async () => { await store.unlock(); redraw(null); say('잠금을 푼 뒤'); }), 'btn btn-main');
  const node = box('칸 이름/긴급 잠금', el('p', { textContent: t('화면 위쪽/긴급 잠금 안내') }), el('p', { className: 'ad-lock-at' }), el('div', { className: 'btn-row' }, lock, free));
  const redraw = (when) => {
    showLock(when);
    node.querySelector('.ad-lock-at').textContent = when ? `${t('칸 이름/잠근 때')} · ${fmt.format(when)}` : '';
    lock.hidden = !!when;
    free.hidden = !when;
  };
  redraw(at);
  return node;
}

function showTabs(email) {
  const tabs = [['협업 문의', contacts], ['제보', tips], ['이용 제한', bans], ['소식 검수', news], ['디자인', design]].map(([key, draw]) => {
    const ico = el('span', { className: 'nav-ico', innerHTML: ICONS[key] ?? '' });
    const lbl = el('span', { className: 'nav-lbl', textContent: t(`버튼/${key}`) });
    const b = el('button', {
      type: 'button',
      className: 'nav-tab',
      onclick: () => {
        tabs.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        say('');
        side.replaceChildren();
        main.replaceChildren(empty('알림/불러오는 중'));
        const mine = turn = {};
        draw(() => mine === turn).catch((e) => { console.warn(e.code ?? e.message); if (mine === turn) { main.replaceChildren(); say('불러오지 못했을 때'); } });
      },
    }, ico, lbl);
    byKey[key] = b;
    return b;
  });
  const visits = store ? [visitsBox(store.visits, t)] : [];
  const who = email ? [el('div', { className: 'ad-who' },
    el('div', { className: 'ad-who-id' }, el('span', { className: 'ad-avatar', textContent: email[0]?.toUpperCase() || 'A', ariaHidden: 'true' }), el('span', { className: 'ad-who-mail', textContent: email })),
    button('로그아웃', signOut, 'btn btn-ghost btn-sm'))] : [];
  nav.replaceChildren(lockNote, ...visits, el('nav', { className: 'ad-nav-list', ariaLabel: t('화면 위쪽/큰 제목') }, ...tabs), ...who);
  // 새 제보와 소식 초안을 놓치지 않게 메뉴에 수를 보입니다.
  if (store) {
    store.contacts.fresh().then((n) => navBadge('협업 문의', n), () => {});
    store.tips.fresh().then((n) => navBadge('제보', n), () => {});
    store.flagged().then((xs) => navBadge('신고', xs.length), () => {});
    store.bans().then((xs) => navBadge('이용 제한', xs.filter((x) => x.appeal).length), () => {});
    store.drafts().then((xs) => navBadge('소식 검수', xs.length), () => {});
    store.locked().then(showLock, () => {});
  }
  byKey[!config && !local ? '디자인' : { '#tips': '제보', '#bans': '이용 제한', '#news': '소식 검수' }[location.hash] ?? '협업 문의'].click();
}

/* 목록: 한 줄씩 다섯 개를 보이고, 넘기고 찾습니다. 줄(.ad-row)마다 words에 찾을 글을 돌려주는 함수를 둡니다. 줄을 넣고 빼는 것은 저절로 알아챕니다. rest는 아직 불러오지 않은 것이 있을 때 더 불러오는 함수입니다. */
const PER = 5;
function pages(list, rest = null) {
  const word = el('input', { type: 'search', maxLength: 60, placeholder: t('칸 이름/목록 찾기'), ariaLabel: t('칸 이름/목록 찾기') });
  const at = el('span', { className: 'ad-page', ariaLive: 'polite' }), nothing = empty('알림/찾은 것이 없을 때');
  const flat = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const rows = () => [...list.children].filter((x) => x.classList.contains('ad-row'));
  const hits = () => { const q = flat(word.value); return rows().filter((x) => !q || flat(x.words()).includes(q)); };
  let page = 0;
  const draw = () => {
    const all = rows(), got = hits(), last = Math.max(0, Math.ceil(got.length / PER) - 1);
    page = Math.min(page, last);
    const shown = new Set(got.slice(page * PER, (page + 1) * PER));
    all.forEach((x) => { x.hidden = !shown.has(x); });
    find.hidden = !all.length;
    nothing.hidden = !all.length || got.length > 0;
    at.textContent = `${page + 1} / ${last + 1}${rest?.more() ? '+' : ''}`;
    prev.disabled = !page;
    next.disabled = page === last && !rest?.more();
    turn.hidden = got.length <= PER && !rest?.more();
  };
  const prev = button('이전 목록', () => { page -= 1; draw(); }, 'btn btn-ghost btn-sm');
  const next = button('다음 목록', () => run(next, async () => { if ((page + 1) * PER >= hits().length && rest?.more()) await rest.load(); page += 1; draw(); }, '불러오지 못했을 때').then(draw), 'btn btn-ghost btn-sm');
  const find = el('div', { className: 'ad-find' }, word), turn = el('div', { className: 'ad-turn' }, prev, at, next);
  // 찾을 때는 아직 불러오지 않은 것까지 모두 불러와 찾습니다.
  let loading = null;
  word.oninput = () => {
    page = 0;
    draw();
    if (word.value.trim() && rest?.more()) loading ??= (async () => { while (rest.more()) await rest.load(); })().catch(() => say('불러오지 못했을 때')).finally(() => { loading = null; draw(); });
  };
  new MutationObserver(draw).observe(list, { childList: true });
  draw();
  return {
    nodes: [find, list, nothing, turn],
    hits, // 찾은 줄. 찾는 말이 없으면 모든 줄입니다.
    // 새로 넣은 줄이 보이게 찾던 것을 비우고 그 줄이 있는 쪽으로 갑니다.
    show(node) { word.value = ''; page = Math.floor(rows().indexOf(node) / PER); node.open = true; draw(); },
  };
}

/* 받은 글 목록: 협업 문의와 제보. 열면 확인한 것으로 표시하고, 처리 끝과 지우기를 누를 수 있습니다. head는 접힌 줄에, body는 펼친 칸에 보일 것입니다. */
async function inbox(api, tab, { head, body, words, extra = () => null, none: noneKey }) {
  const [first, old] = await Promise.all([api.list(), api.old()]);
  let { next } = first;
  const list = el('div', { className: 'ad-list' }), countNode = badgeCount(0);
  const syncCount = () => {
    const rows = [...list.querySelectorAll('.ad-row')];
    countNode.textContent = `${rows.length}${next ? '+' : ''}`;
    navBadge(tab, rows.filter((r) => r.dataset.state === 'new').length);
  };
  const none = () => {
    if (!list.querySelector('.ad-row')) list.replaceChildren(empty(noneKey));
    syncCount();
  };
  const row = (x) => {
    const badge = el('span', { className: 'ad-state' });
    const show = () => {
      badge.textContent = t(`상태/${{ new: '새 문의', read: '확인함', done: '처리 끝' }[x.state]}`);
      badge.dataset.state = x.state;
      node.dataset.state = x.state;
      done.textContent = t(x.state === 'done' ? '버튼/다시 열기' : '버튼/처리 끝');
      syncCount();
    };
    const set = async (state) => { await api.mark(x.id, state); x.state = state; show(); };
    const done = button('처리 끝', () => run(done, () => set(x.state === 'done' ? 'read' : 'done')));
    const del = button('지우기', () => confirm(t('알림/지우기 확인')) && run(del, async () => { await api.remove(x.id); node.remove(); none(); }), 'btn btn-danger');
    const node = el('details', { className: 'ad-row' },
      el('summary', {}, badge, el('span', { className: 'ad-sum-title' }, ...head(x)), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
      el('div', { className: 'ad-row-in' }, ...body(x), el('div', { className: 'btn-row' }, extra(x), done, del)));
    node.words = () => words(x).join(' ');
    node.ontoggle = () => { if (node.open && x.state === 'new') set('read').catch(() => say('저장하지 못했을 때')); };
    show();
    return node;
  };
  list.append(...first.items.map(row));
  none();
  const { nodes } = pages(list, { more: () => !!next, load: async () => { const got = await api.list(next); next = got.next; list.append(...got.items.map(row)); syncCount(); } });
  // 처리방침에 적은 대로 처리한 지 1년이 지난 글을 지웁니다.
  const clear = button('오래된 문의 지우기', () => confirm(t('알림/오래된 문의 지우기 확인')) && run(clear, async () => { await api.clearOld(); byKey[tab].click(); }), 'btn btn-danger');
  return { nodes, countNode, side: [
    ...(config ? [] : [el('div', { className: 'box box-demo' }, el('p', { textContent: t('화면 위쪽/견본 안내') }))]),
    ...(old ? [el('div', { className: 'box box-warn' }, el('p', { textContent: t('알림/오래된 문의가 있을 때') }), el('div', { className: 'btn-row' }, clear))] : [])] };
}

// 접힌 한 줄. 누르면 펼쳐집니다.
const line = (marks, title, note, at, body, cls) => el('details', { className: `ad-row ${cls}` },
  el('summary', {}, ...marks, el('span', { className: 'ad-sum-title' }, el('strong', { textContent: title }), note ? el('span', { className: 'ad-type', textContent: note }) : null), at ? el('time', { dateTime: at.toISOString(), textContent: fmt.format(at) }) : null),
  el('div', { className: 'ad-row-in' }, ...body));

/* 협업 문의 */
async function contacts(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const kv = (key, value) => (value ? [el('div', { className: 'ad-kv' }, el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value }))] : []);
  const got = await inbox(store.contacts, '협업 문의', {
    none: '알림/문의가 없을 때',
    words: (x) => [x.name, x.company, x.email, x.tel, x.type, x.message],
    head: (x) => [el('strong', { textContent: x.company || x.name }), ...(x.type ? [el('span', { className: 'ad-type', textContent: x.type })] : [])],
    body: (x) => [el('dl', { className: 'ad-dl' }, ...kv('이름', x.name), ...kv('회사', x.company), ...kv('이메일', x.email), ...kv('전화번호', x.tel)), el('p', { className: 'ad-body', textContent: x.message })],
    extra: (x) => el('a', { className: 'btn btn-main', textContent: t('버튼/답장'), href: `mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(t('협업 문의/답장 제목'))}` }),
  });
  if (!live()) return undefined;
  side.replaceChildren(...got.side);
  main.replaceChildren(el('div', { className: 'ad-contacts' }, panelHead('버튼/협업 문의', got.countNode), ...got.nodes));
  return undefined;
}

/* 제보와 신고: 제보하기 양식으로 온 글과, 게시판에서 신고된 글과 댓글을 봅니다. */
async function tips(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [got, xs, bad] = await Promise.all([inbox(store.tips, '제보', {
    none: '알림/제보가 없을 때',
    words: (x) => [x.topic, x.link, x.note, x.at && fmt.format(x.at)],
    head: (x) => [el('strong', { textContent: x.note.split('\n')[0].slice(0, 60) }), el('span', { className: 'ad-type', textContent: x.topic })],
    body: (x) => [el('p', { className: 'ad-body', textContent: x.note }), ...(/^https?:\/\//.test(x.link) ? [el('div', { className: 'ad-links' }, el('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer nofollow', textContent: x.link }))] : [])],
  }), store.flagged(), store.badPhotos().catch(() => [])]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' }), countNode = badgeCount(0);
  const sync = () => {
    const n = list.querySelectorAll('.ad-flag').length;
    countNode.textContent = String(n);
    navBadge('신고', n);
    if (!n) list.replaceChildren(empty('알림/신고된 글이 없을 때'));
  };
  list.append(...xs.map((x) => {
    const state = el('span', { className: 'ad-state', dataset: { state: 'perm' }, textContent: t('상태/숨김'), hidden: !x.hidden });
    const clear = button('신고 지우기', () => confirm(t('알림/신고 지우기 확인')) && run(clear, async () => { await store.clearFlag(x); node.remove(); sync(); say('신고를 지운 뒤'); }));
    const hide = button('숨기기', () => confirm(t('알림/숨기기 확인')) && run(hide, async () => { await store.hide(x); state.hidden = false; hide.hidden = open.hidden = true; say('글을 숨긴 뒤'); }), 'btn btn-danger');
    const open = el('a', { className: 'btn btn-ghost', href: `community.html?post=${x.col === 'posts' ? x.id : x.parent}`, target: '_blank', rel: 'noopener', textContent: t('버튼/글 보기') });
    hide.hidden = open.hidden = x.hidden;
    const node = line([el('span', { className: 'ad-state', dataset: { state: 'new' }, textContent: `${t('칸 이름/신고 수')} ${x.reports}` }), state], x.title || x.body.split('\n')[0].slice(0, 60), `${t(`칸 이름/${x.col === 'posts' ? '글' : '댓글'}`)} · ${x.name}`, x.at, [
      el('p', { className: 'ad-body', textContent: noSpots(x.body, x.photos) }),
      el('div', { className: 'btn-row' }, open, clear, hide)], 'ad-flag');
    node.words = () => `${x.name} ${x.title ?? ''} ${x.body}`;
    return node;
  }));
  sync();
  side.replaceChildren(el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/제보 안내') })), ...(bad.length ? [box('칸 이름/볼 수 없는 사진', el('p', { textContent: t('화면 위쪽/볼 수 없는 사진 안내') }))] : []), ...got.side);
  main.replaceChildren(el('div', { className: 'ad-contacts' }, panelHead('칸 이름/받은 제보', got.countNode), ...got.nodes, panelHead('칸 이름/신고된 글', countNode, null, 'ad-head-sub'), ...pages(list).nodes, ...badBox(bad)));
  return undefined;
}

// 볼 수 없는 사진이 있는 글(scripts/board.mjs가 찾음). 있을 때만 나오고, 하나씩 또는 한 번에 지웁니다.
function badBox(xs) {
  if (!xs.length) return [];
  const list = el('div', { className: 'ad-list' }), countNode = badgeCount(xs.length);
  const drop = async (x, node) => { await store.removePost(x); node.remove(); countNode.textContent = String(list.querySelectorAll('.ad-bad').length); if (!list.querySelector('.ad-bad')) { list.replaceChildren(empty('알림/볼 수 없는 사진이 없을 때')); all.hidden = true; } };
  const rows = xs.map((x) => {
    const del = button('글 지우기', () => confirm(t('알림/글 지우기 확인')) && run(del, async () => { await drop(x, node); say('글을 지운 뒤'); }), 'btn btn-danger');
    const node = line([], x.title, x.name, x.at, [
      el('p', { className: 'ad-body', textContent: noSpots(x.body, x.photos) }),
      el('div', { className: 'btn-row' }, x.hidden ? null : el('a', { className: 'btn btn-ghost', href: `community.html?post=${x.id}`, target: '_blank', rel: 'noopener', textContent: t('버튼/글 보기') }), del)], 'ad-bad');
    node.words = () => `${x.name} ${x.title} ${x.body}`;
    return [x, node];
  });
  const all = button('모두 지우기', () => picked().length && confirm(`${t('칸 이름/볼 수 없는 사진')}: ${picked().length}\n${t('알림/모두 지우기 확인')}`) && run(all, async () => { for (const [x, node] of picked()) await drop(x, node); say('글을 지운 뒤'); }, '다 지우지 못했을 때'), 'btn btn-danger');
  list.append(...rows.map(([, node]) => node));
  // 목록에서 찾고 있으면 찾은 글만 지웁니다.
  const view = pages(list), picked = () => { const seen = new Set(view.hits()); return rows.filter(([, node]) => seen.has(node)); };
  return [panelHead('칸 이름/볼 수 없는 사진', countNode, all, 'ad-head-sub'), ...view.nodes];
}

/* 이용 제한: 제한한 사람과 그 사람이 보낸 제보를 보고 풉니다. 제한은 커뮤니티의 글과 댓글에서 합니다. */
async function bans(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, gone, lockedAt] = await Promise.all([store.bans(), store.lefts(), store.locked().catch(() => null)]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' });
  const countNode = badgeCount(0);
  const syncBans = () => {
    const rows = [...list.querySelectorAll('.ad-ban')];
    countNode.textContent = String(rows.length);
    navBadge('이용 제한', rows.filter((r) => r.classList.contains('has-appeal')).length);
  };
  const none = () => {
    if (!list.querySelector('.ad-ban')) list.replaceChildren(empty('알림/제한한 사람이 없을 때'));
    syncBans();
  };
  list.append(...xs.sort((a, b) => !!b.appeal - !!a.appeal).map((x) => {
    const free = button('제한 풀기', () => confirm(`${x.name || x.key}\n${t('알림/제한 풀기 확인')}`) && run(free, async () => { await store.unban(x.key); node.remove(); none(); say('제한을 푼 뒤'); }));
    const wipe = button('쓴 글 모두 지우기', () => confirm(`${x.name || x.key}\n${t('알림/쓴 글 모두 지우기 확인')}`) && run(wipe, async () => { await store.sweep(x.key); say('쓴 글을 모두 지운 뒤'); }, '다 지우지 못했을 때'), 'btn btn-danger');
    const kv = (key, value) => el('div', { className: 'ad-kv' }, el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value }));
    const pills = [
      x.appeal ? el('span', { className: 'ad-state', dataset: { state: 'new' }, textContent: t('칸 이름/제보') }) : null,
      !x.until ? el('span', { className: 'ad-state', dataset: { state: 'perm' }, textContent: t('칸 이름/영구 제한') }) : null,
    ].filter(Boolean);
    const node = line(pills, x.name || x.key, x.until ? `${t('칸 이름/제한 끝')} · ${fmt.format(x.until)}` : '', x.at, [
      el('dl', { className: 'ad-dl' }, kv('제한한 때', fmt.format(x.at)), kv('제한 끝', x.until ? fmt.format(x.until) : t('칸 이름/영구 제한')), kv('제보', x.appeal ? fmt.format(x.appealAt) : t('칸 이름/제보 없음'))),
      x.appeal ? el('p', { className: 'ad-body ad-appeal-body', textContent: x.appeal }) : null,
      el('div', { className: 'btn-row' }, free, wipe)], `ad-ban${x.appeal ? ' has-appeal' : ''}`);
    node.words = () => `${x.name} ${x.key} ${x.appeal ?? ''}`;
    return node;
  }));
  none();
  // 악성 글을 쓰고 탈퇴한 사람
  const left = gone.filter((x) => !xs.some((y) => y.key === x.key)).map((x) => {
    const black = button('블랙 등록', () => confirm(`${x.name || x.key}\n${t('알림/블랙 확인')}`) && run(black, async () => { await store.black(x); await bans(live); say('블랙으로 등록한 뒤'); }), 'btn btn-danger');
    const node = el('div', { className: 'ad-row ad-left-row' },
      el('span', { className: 'ad-sum-title' }, el('strong', { textContent: x.name || x.key }), el('span', { className: 'ad-type', textContent: `${t('칸 이름/탈퇴한 때')} · ${fmt.format(x.at)}` })),
      black);
    node.words = () => `${x.name} ${x.key}`;
    return node;
  });
  side.replaceChildren(lockBox(lockedAt), el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/이용 제한 안내') })));
  main.replaceChildren(el('div', { className: 'ad-contacts' },
    panelHead('버튼/이용 제한', countNode),
    ...pages(list).nodes,
    panelHead('칸 이름/최근 탈퇴', badgeCount(left.length), null, 'ad-head-sub'),
    ...pages(el('div', { className: 'ad-list' }, ...(left.length ? left : [empty('알림/탈퇴한 사람이 없을 때')]))).nodes));
  return undefined;
}

/* 소식 불러오기: 초안을 만드는 PC에 요청합니다. 만드는 중이거나 PC에서 꺼 두었으면 요청할 수 없습니다. */
function callBox(live, arrived) {
  const state = el('p', { className: 'ad-pc', role: 'status' }), last = el('p', { className: 'ad-key-at' });
  let was = '';
  const show = (pc) => {
    state.dataset.state = pc.state;
    state.textContent = t(`알림/요청 ${pc.state}`);
    last.textContent = pc.doneAt ? `${t('칸 이름/마지막 불러오기')}: ${fmt.format(pc.doneAt)} · ${pc.n < 0 ? t('칸 이름/불러오지 못함') : `${pc.n}개`}` : '';
    if (['asked', 'busy'].includes(was) && pc.state === 'ready') arrived(pc.n);
    was = pc.state;
  };
  const look = async () => { const pc = await store.desk.pc(); show(pc); return pc; };
  const ask = button('소식 불러오기', () => run(ask, async () => {
    // 누른 순간의 상태를 다시 봅니다.
    const pc = await look();
    if (pc.state !== 'ready') return say(`요청 ${pc.state}`);
    if (!confirm(t('알림/소식 불러오기 확인'))) return undefined;
    await store.desk.ask();
    await look();
    return say('소식을 요청한 뒤');
  }), 'btn btn-main');
  state.textContent = t('알림/불러오는 중');
  look().catch((e) => { console.warn(e.code ?? e.message); state.textContent = t('알림/불러오지 못했을 때'); });
  const timer = setInterval(() => { if (!live()) clearInterval(timer); else if (!document.hidden) look().catch(() => {}); }, 20000);
  return box('칸 이름/소식 불러오기', el('p', { textContent: t('화면 위쪽/소식 불러오기 안내') }), state, last, el('div', { className: 'btn-row' }, ask));
}

/* 출처 주소: 고치는 칸 옆에서 바로 엽니다. 세 개까지입니다. */
function links(now = []) {
  const box = el('div', { className: 'ad-urls' });
  const add = (value = '') => {
    const input = el('input', { inputMode: 'url', maxLength: 500, required: !box.children.length, placeholder: 'https://', value, ariaLabel: t('칸 이름/소식 출처') });
    const open = el('a', { className: 'btn btn-ghost', target: '_blank', rel: 'noopener noreferrer', textContent: t('버튼/출처 열기') });
    const sync = () => { const u = input.value.trim(); open.hidden = !(/^https?:\/\/./.test(u) && URL.canParse(u)); if (open.hidden) open.removeAttribute('href'); else open.href = u; };
    input.oninput = sync;
    sync();
    box.append(el('div', { className: 'ad-url' }, input, open));
    more.hidden = box.children.length >= 3;
    return input;
  };
  const more = button('출처 추가', () => add().focus(), 'btn btn-ghost btn-sm');
  (now.length ? now.slice(0, 3) : ['']).forEach((u) => add(u));
  return { get: () => [...box.querySelectorAll('input')].map((x) => x.value.trim()).filter(Boolean), node: el('div', { className: 'ad-field' }, el('span', { textContent: t('칸 이름/소식 출처') }), box, more) };
}

/* 아티스트 소식: AI가 쓴 초안(scripts/news.mjs)을 확인하고 고쳐서 올립니다. 직접 쓸 수도 있습니다. */
async function news(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, key, booked] = await Promise.all([store.drafts(), store.newsKey(), store.booked()]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' });
  const countNode = badgeCount(0);
  const syncDrafts = () => {
    const n = list.querySelectorAll('.ad-draft').length;
    countNode.textContent = String(n);
    navBadge('소식 검수', n);
  };
  const none = () => {
    if (!list.querySelector('.ad-draft')) list.replaceChildren(empty('알림/소식 초안이 없을 때'));
    syncDrafts();
  };
  const field = (name, input, cls = '') => el('label', { className: `ad-field${cls ? ` ${cls}` : ''}` }, el('span', { textContent: t(`칸 이름/${name}`) }), input);
  const row = (x) => {
    const title = el('input', { maxLength: 60, required: true, value: x?.title ?? '' }), body = el('textarea', { rows: 8, maxLength: 1000, required: true, value: x?.body ?? '' });
    const tag = el('select', {}, ...tags.map((v) => el('option', { textContent: v, selected: v === (x?.tag ?? '정보') })));
    const sources = links(x?.sources);
    const ok = el('button', { className: 'btn btn-main', textContent: t('버튼/소식 올리기') });
    const pic = coverBox(x?.cover, { t, run: (btn, fn) => run(btn, fn, '앨범을 찾지 못했을 때'), none: () => say('앨범을 찾지 못했을 때') });
    const when = whenBox({ t }), book = button('소식 예약', () => { if (!form.reportValidity()) return; if (when.get() === null) { when.open(); say('예약 시각을 고르지 않았을 때'); return; } send(book, when.get()); });
    const drop = button('소식 버리기', () => (x?.id ? confirm(t('알림/소식 버리기 확인')) && run(drop, async () => { await store.dropDraft(x); node.remove(); none(); say('소식을 버린 뒤'); }) : (node.remove(), none())), 'btn btn-danger');
    const form = el('form', { className: 'ad-draft-in' },
      el('div', { className: 'ad-field-row' }, field('소식 말머리', tag, 'ad-field-tag'), field('소식 제목', title, 'ad-field-title')),
      field('소식 내용', body),
      sources.node,
      pic.node,
      when.node,
      el('div', { className: 'btn-row' }, ok, book, drop));
    const node = line([el('span', { className: 'ad-state', textContent: tag.value })], title.value || t('칸 이름/새로 쓰는 소식'), '', x?.at, [form], 'ad-draft');
    const [mark, name] = [node.querySelector('.ad-state'), node.querySelector('strong')];
    title.oninput = () => { name.textContent = title.value.trim() || t('칸 이름/새로 쓰는 소식'); };
    tag.onchange = () => { mark.textContent = tag.value; };
    node.words = () => `${title.value} ${body.value} ${tag.value} ${sources.get().join(' ')}`;
    if (x?.id) node.dataset.id = x.id;
    // at이 있으면 그 시각에 올라가게 예약합니다.
    const send = (btn, at) => {
      const v = { title: plain(title.value), body: plain(body.value), tag: tag.value, sources: sources.get(), cover: pic.get() };
      if (!v.title || !v.body) return undefined;
      if (!v.sources.length || v.sources.length > 3 || !v.sources.every((u) => URL.canParse(u) && /^https?:\/\/.+/.test(u) && u.length <= 500)) return say('소식 출처가 잘못됐을 때');
      if (problem(`${v.title} ${v.body}`, words)) return say('소식에 쓸 수 없는 내용이 있을 때');
      if (at !== undefined && !canBook(at)) return say('예약 시각이 잘못됐을 때');
      return confirm(at ? `${fmt.format(at)}\n${t('알림/소식 예약 확인')}` : t('알림/소식 올리기 확인')) && run(btn, async () => {
        try { await store.publish(v, x, at); } catch (err) { if (err.message === 'noName') return say('별명이 없을 때'); throw err; }
        node.remove();
        none();
        if (at) await drawBooked(await store.booked());
        return say(at ? '소식을 예약한 뒤' : '소식을 올린 뒤');
      });
    };
    form.onsubmit = (e) => { e.preventDefault(); send(ok); };
    return node;
  };
  const write = button('소식 직접 쓰기', () => { list.querySelector('.ad-empty')?.remove(); const node = row(null); list.prepend(node); syncDrafts(); view.show(node); node.querySelector('input').focus(); }, 'btn btn-main');
  list.append(...xs.map(row));
  none();
  const view = pages(list), bookList = el('div', { className: 'ad-list' }), bookCount = badgeCount(0);
  const drawBooked = (all) => {
    bookCount.textContent = String(all.length);
    bookList.replaceChildren(...(all.length ? all.map((x) => {
      const undo = button('예약 취소', () => confirm(t('알림/예약 취소 확인')) && run(undo, async () => {
        if (x.at <= new Date()) { await drawBooked(await store.booked()); return say('이미 올라간 예약일 때'); }
        const back = await store.unbook(x);
        await drawBooked(await store.booked());
        list.querySelector('.ad-empty')?.remove();
        const node = row(back);
        list.prepend(node);
        syncDrafts();
        view.show(node);
        return say('예약을 취소한 뒤');
      }));
      const node = line([], x.title, '', x.at, [el('p', { className: 'ad-body', textContent: x.body }), el('div', { className: 'btn-row' }, undo)], 'ad-booked');
      node.words = () => `${x.title} ${x.body} ${x.tag}`;
      return node;
    }) : [empty('알림/예약한 소식이 없을 때')]));
  };
  drawBooked(booked);
  // 요청한 초안이 오면 고치던 글은 두고 새것만 더합니다.
  const arrived = async (n) => {
    if (n < 0) return say('소식을 불러오지 못했을 때');
    const has = new Set([...list.querySelectorAll('.ad-draft')].map((r) => r.dataset.id)), fresh = (await store.drafts()).filter((x) => !has.has(x.id));
    if (!live()) return undefined;
    if (fresh.length) { list.querySelector('.ad-empty')?.remove(); list.prepend(...fresh.map(row)); syncDrafts(); }
    return say(fresh.length ? '새 초안이 온 뒤' : '새 소식이 없을 때');
  };
  const make = button(key ? '열쇠 다시 만들기' : '열쇠 만들기', () => (!key || confirm(t('알림/열쇠를 바꿀 때 확인'))) && run(make, async () => { await store.makeNewsKey(); if (live()) await news(live); say('열쇠를 만든 뒤'); }));
  const copy = key && button('열쇠 복사', () => navigator.clipboard.writeText(key.key).then(() => say('열쇠를 복사한 뒤'), () => say('복사하지 못했을 때')), 'btn btn-main');
  side.replaceChildren(
    el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/소식 안내') })),
    callBox(live, (n) => arrived(n).catch(() => say('불러오지 못했을 때'))),
    box('칸 이름/소식 자동화', el('p', { textContent: t('화면 위쪽/소식 자동화 안내') }), key ? el('p', { className: 'ad-key-at', textContent: `${t('칸 이름/열쇠를 만든 때')}: ${fmt.format(key.at)}` }) : null, el('div', { className: 'btn-row' }, copy, make)));
  main.replaceChildren(el('div', { className: 'ad-contacts' }, panelHead('버튼/소식 검수', countNode, write), ...view.nodes, panelHead('칸 이름/예약한 소식', bookCount, null, 'ad-head-sub'), ...pages(bookList).nodes));
  return undefined;
}

/* 디자인. 로그인을 켜기 전에는 channel.config.json에 넣을 내용을 만들어 줍니다. */
async function design(live) {
  const saved = config ? await store.design() : {};
  if (!live()) return;
  let base = sanitize(saved.now ?? theme), prev = saved.prev;
  let d = { ...base };
  const same = () => JSON.stringify(d) === JSON.stringify(base);
  const seg = (items, value, pick, label) => {
    const wrap = el('div', { className: 'seg', role: 'group', ariaLabel: label });
    wrap.append(...items.map(([v, text]) => el('button', { type: 'button', textContent: text, ariaPressed: String(v === value), onclick: (e) => { [...wrap.children].forEach((x) => { x.ariaPressed = String(x === e.currentTarget); }); pick(v); } })));
    return wrap;
  };
  const opts = (key, list) => list.map((v) => [v, t(`고르기/${key} ${v}`)]);

  // 미리 보기
  let mode = 'light';
  const frame = el('iframe', { name: 'design-preview', title: t('디자인/미리 보기'), src: 'index.html' });
  const stage = el('div', { className: 'stage' }, frame);
  const show = () => { const root = frame.contentDocument?.documentElement; if (root?.querySelector('main')) { paint(root, d); root.dataset.theme = mode; } };
  frame.onload = show;
  // PC 화면은 폭이 좁아도 1200px로 그린 뒤 줄여서 보여 줍니다.
  const fit = () => {
    const pc = !stage.classList.contains('mob'), scale = pc ? Math.min(1, stage.clientWidth / 1200) : 1;
    Object.assign(frame.style, scale < 1 ? { width: '1200px', height: `${stage.clientHeight / scale}px`, transform: `scale(${scale})` } : { width: '', height: '', transform: '' });
  };
  new ResizeObserver(fit).observe(stage);
  main.replaceChildren(el('header', { className: 'bar' },
    seg(opts('화면', ['index', 'community', 'concerts', 'about']), 'index', (v) => { frame.src = `${v}.html`; }, t('칸 이름/화면')),
    el('div', { className: 'bar-right' },
      seg(opts('모드', ['light', 'dark']), mode, (v) => { mode = v; show(); }, t('칸 이름/모드')),
      seg(opts('크기', ['pc', 'phone']), 'pc', (v) => { stage.classList.toggle('mob', v === 'phone'); fit(); }, t('칸 이름/크기')))), stage);

  // 고르는 칸
  const swatches = el('div', { className: 'swatches', role: 'group', ariaLabel: t('디자인/색 제목') }, ...OPTIONS.accent.map((v) => {
    const [name, sub = ''] = t(`고르기/accent ${v}`).split(' / ');
    const b = el('button', { type: 'button', className: 'sw', value: v, onclick: () => { d.accent = v; draw(); } }, el('span', { className: 'sw-dot' }), el('span', { className: 'sw-info' }, el('strong', { textContent: name }), el('small', { textContent: sub })));
    b.style.setProperty('--c', ACCENTS[v]);
    return b;
  }));
  const picks = ['size', 'back', 'texture', 'theme'].map((k) => el('select', { name: k, onchange: (e) => { d[k] = e.target.value; draw(); } }, ...opts(k, OPTIONS[k]).map(([value, textContent]) => el('option', { value, textContent }))));
  const state = el('p', { className: 'ad-design-state' });
  const reset = button('기본 디자인', () => { d = { ...DEFAULT }; draw(); if (config) say('기본 디자인을 불러온 뒤'); });
  const act = config ? online() : offline();
  function draw() {
    [...swatches.children].forEach((x) => { x.ariaPressed = String(x.value === d.accent); });
    picks.forEach((x) => { x.value = d[x.name]; });
    document.documentElement.style.setProperty('--accent', d.accent === 'ink' ? '#4a5168' : ACCENTS[d.accent]);
    const dirty = !same();
    state.dataset.dirty = String(dirty);
    state.textContent = t(dirty ? '알림/적용하지 않은 것이 있을 때' : '알림/바꾼 것이 없을 때');
    say('');
    act.draw();
    show();
  }
  // 방문자에게는 다음 배포 때 보입니다. 이 기기에는 그때까지 먼저 보입니다.
  const early = (x) => { try { localStorage.setItem('yeeul-design', JSON.stringify({ ...x, until: Date.now() + 15 * 6e4 })); } catch { /* 저장소를 막아 둔 브라우저 */ } };
  function online() {
    const save = button('적용', () => confirm(t('알림/적용 확인')) && run(save, async () => { await store.saveDesign(d, base); early(d); prev = base; base = { ...d }; }).then(() => { if (!same()) return; draw(); say('적용한 뒤'); }), 'btn btn-main');
    const undo = button('이전 디자인', () => { d = sanitize(prev); draw(); say('이전 디자인을 불러온 뒤'); });
    return { kids: [el('p', { textContent: t('디자인/적용 안내') }), state, el('div', { className: 'btn-row' }, save), el('div', { className: 'btn-row' }, undo, reset)], draw: () => { save.disabled = same(); undo.disabled = !prev; } };
  }
  function offline() {
    const code = el('pre', { className: 'code' });
    const here = button('이 기기에서 보기', () => { try { localStorage.setItem('yeeul-design', JSON.stringify(d)); say('이 기기에 적용한 뒤'); } catch { say('저장하지 못했을 때'); } });
    const copy = button('설정 복사', () => navigator.clipboard.writeText(code.textContent).then(() => say('설정을 복사한 뒤'), () => say('복사하지 못했을 때')), 'btn btn-main');
    const git = el('a', { className: 'btn btn-ghost', href: 'https://github.com/CrazioChae/yeeul-jpop/edit/main/channel.config.json', target: '_blank', rel: 'noopener', textContent: t('버튼/GitHub 열기') });
    return { kids: [state, el('div', { className: 'btn-row' }, here, reset), el('p', { textContent: t('디자인/직접 적용 안내') }), code, el('div', { className: 'btn-row' }, copy, git)], draw: () => { code.textContent = `"theme": ${JSON.stringify(d, null, 2)}`; } };
  }
  side.replaceChildren(
    el('div', { className: 'ad-sec' }, el('h2', { className: 'sec-title', textContent: t('디자인/색 제목') }), swatches),
    box('디자인/모양 제목', ...picks.map((x) => el('label', { className: 'ad-pick' }, el('span', { textContent: t(`칸 이름/${x.name}`) }), x))),
    box('디자인/적용 제목', ...act.kids));
  draw();
}

if (!config && !local) showTabs('');
else {
  main.replaceChildren(empty('알림/불러오는 중'));
  import(config ? './admin-firebase.js' : './admin-demo.js').then((m) => m.connect(config, (u) => setTimeout(onUser, 0, u))).then((s) => { store = s; })
    .catch((e) => { console.warn(e.message); main.replaceChildren(); say('불러오지 못했을 때'); });
}
