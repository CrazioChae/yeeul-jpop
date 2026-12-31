// 관리자 페이지. 협업 문의와 이용 제한을 보고, 아티스트 소식을 검수하고, 홈페이지 디자인을 바꿉니다. 화면의 글은 문구/13-관리자.md에서 옵니다.
import { coverBox } from './cover-box.js';
import { plain } from './letters.js';
import { noSpots } from './spot.js';
import { ask, flag, modal, problem, toast } from './ui.js';
import { visitsBox } from './visits.js';
import { canBook, whenBox } from './when.js';
import { ACCENTS, DEFAULT, OPTIONS, markAdmin, paint, sanitize } from './design.js';
const $ = (s) => document.querySelector(s);
const { config, theme, tags = [], words = [], t: TXT } = JSON.parse($('#page-text').textContent);
const t = (k) => TXT[k] ?? k;
const root = document.documentElement, page = $('#ad-page'), nav = $('#ad-nav'), low = $('#ad-bottom'), tools = $('#ad-tools'), head = $('#ad-top'), main = $('#ad-main');
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
let store = null, turn;

const ERR_KEYS = new Set([
  '저장하지 못했을 때', '다 지우지 못했을 때', '로그인하지 못했을 때', '불러오지 못했을 때', '복사하지 못했을 때',
  '소식 출처가 잘못됐을 때', '소식에 쓸 수 없는 내용이 있을 때', '별명이 없을 때', '권한이 없을 때',
  '신고한 사람을 불러오지 못했을 때', '예약 시각이 잘못됐을 때', '예약 시각을 고르지 않았을 때', '이미 올라간 예약일 때', '앨범을 찾지 못했을 때', '요청 off', '요청 gone', '요청 busy', '요청 asked',
]);

const ICONS = {
  find: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8"/><path d="M10 12h11M17 8l4 4-4 4"/></svg>',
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
const MAIN = 'btn btn-accent', RED = 'btn btn-red-line';
const pill = (key, state = '') => el('span', { className: 'ad-state', dataset: { state }, textContent: t(key) });
const button = (key, onclick, cls = 'btn btn-ghost') => el('button', { type: 'button', className: cls, textContent: t(`버튼/${key}`), onclick });
const empty = (key) => el('p', { className: 'ad-empty', textContent: t(key) });
const box = (title, ...kids) => el('div', { className: 'ad-box' }, el('h2', { className: 'ad-label', textContent: t(title) }), ...kids);
// 왼쪽에 색 줄이 있는 안내. 목록에서 찾는 동안에는 숨깁니다(.ad-aside).
const strip = (key, cls = '', ...acts) => el('div', { className: `ad-strip ad-aside ${cls}` }, el('p', { textContent: t(key) }), ...acts);
const badgeCount = (n) => el('span', { className: 'ad-count', textContent: String(n) });
// 제목과 개수, 오른쪽의 찾는 칸과 단추(acts), 그 아래 내용. sub는 한 화면의 두 번째부터 쓰는 작은 제목입니다.
const part = (title, count, nodes, { sub = false, acts = [] } = {}) => el('section', { className: `ad-part${sub ? ' is-sub' : ''}` },
  el('header', { className: 'ad-head' }, el('div', { className: 'ad-title-row' }, el(sub ? 'h2' : 'h1', { className: 'ad-title', textContent: t(title) }), count),
    acts.length ? el('div', { className: 'ad-acts' }, ...acts) : null), ...nodes);

const say = (key) => toast(key && t(`알림/${key}`), { err: ERR_KEYS.has(key) });
// 되돌리기 어렵거나 방문자에게 보이는 일은 먼저 묻습니다. who는 물을 때 함께 보일 이름이나 시각입니다.
const sure = (key, yes, { who = '', red = false } = {}) => ask(`${who && `${who}\n`}${t(`알림/${key}`)}`, t(`버튼/${yes}`), { danger: red });

async function run(btn, fn, fail = '저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say(fail); } finally { btn.disabled = false; }
}

/* 로그인 */
const card = (...kids) => main.replaceChildren(el('section', { className: 'ad-box ad-auth' }, el('h1', { className: 'ad-title', textContent: t('화면 위쪽/큰 제목') }), ...kids));
function onUser(u) {
  say('');
  if (config && u.state !== 'error') markAdmin(['in', 'spare'].includes(u.state));
  if (u.state === 'in') {
    if (config) flag(true); // 다른 화면도 로그인한 것을 알게 합니다.
    return showTabs(u.email);
  }
  turn = {};
  window.onhashchange = null;
  page.dataset.view = 'auth';
  for (const x of [nav, low, head]) x.replaceChildren();
  tools.querySelectorAll('.ad-visits, .ad-out').forEach((x) => x.remove());
  if (u.state === 'spare') return showSpare(u.email);
  if (u.state === 'denied') return card(el('p', { textContent: t('알림/권한이 없을 때') }), el('p', { className: 'ad-mail', textContent: u.email }), el('pre', { className: 'ad-code', textContent: u.uid }), button('로그아웃', () => signOut(u.email)));
  const login = button('로그인', () => run(login, () => store.login(), '로그인하지 못했을 때'), MAIN);
  card(el('p', { textContent: t('화면 위쪽/소개 글') }), el('p', { textContent: t('화면 위쪽/로그인 안내') }), login);
  if (u.state === 'error') say('불러오지 못했을 때');
  return undefined;
}
// 저장소가 쉴 때: 다른 메뉴 대신 비상 숨김만 보입니다.
async function showSpare(email) {
  page.dataset.view = 'spare';
  lockNote.firstChild.textContent = t('알림/비상 화면에서 잠겨 있을 때');
  head.replaceChildren(lockNote);
  tools.append(outButton(email));
  main.replaceChildren(empty('알림/불러오는 중'));
  const mine = turn = {};
  try { const { hideDesk } = await import('./admin-hide.js'); await hideDesk(store.spare, () => mine === turn, { badgeCount, button, el, empty, line, lockBox, main, pages, part, pill, run, say, seeker, strip, sure, t, RED }); } catch (e) { console.warn(e.message); if (mine === turn) { main.replaceChildren(); say('불러오지 못했을 때'); } }
}
const outButton = (email) => el('button', { type: 'button', className: 'btn btn-ghost ad-out', title: email, ariaLabel: t('버튼/로그아웃'), innerHTML: ICONS.out, onclick: () => signOut(email) });
// 실수로 누르지 않게 먼저 묻습니다.
const signOut = async (email) => await sure('로그아웃 확인', '로그아웃', { who: email }) && store.logout();

/* 메뉴: PC는 위쪽, 휴대폰은 아래쪽에 같은 메뉴를 보입니다. 주소의 # 뒤가 메뉴입니다. */
const MENUS = { '#contacts': ['협업 문의', contacts], '#tips': ['제보', tips], '#bans': ['이용 제한', bans], '#news': ['소식 검수', news], '#design': ['디자인', design] };
let accent = root.dataset.accent; // 홈페이지에 적용한 색. 디자인 메뉴에서 고르는 동안만 바뀝니다.
const now = () => (MENUS[location.hash] ? location.hash : !config && !local ? '#design' : '#contacts');
function open(hash) {
  say('');
  root.dataset.accent = accent;
  page.dataset.view = hash.slice(1);
  document.querySelectorAll('.nav-tab').forEach((x) => { if (x.hash === hash) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  main.replaceChildren(empty('알림/불러오는 중'));
  scrollTo(0, 0);
  const mine = turn = {};
  MENUS[hash][1](() => mine === turn).catch((e) => { console.warn(e.code ?? e.message); if (mine === turn) { main.replaceChildren(); say('불러오지 못했을 때'); } });
}

// 메뉴에 새로 온 수를 보입니다. 제보와 신고는 한 메뉴에 더해 보입니다.
const waits = { 제보: 0, 신고: 0 };
function navBadge(key, n) {
  if (key in waits) { waits[key] = n; key = '제보'; n = waits.제보 + waits.신고; }
  document.querySelectorAll(`.nav-tab[data-key="${key}"]`).forEach((x) => { x.querySelector('.nav-badge')?.remove(); if (n) x.append(el('span', { className: 'nav-badge', textContent: String(n) })); });
}

// 잠근 것을 잊지 않게 어느 메뉴에서나 보입니다.
const lockNote = strip('알림/잠겨 있을 때', 'is-warn');
lockNote.hidden = true;
const showLock = (at) => { lockNote.hidden = !at; };

function showTabs(email) {
  for (const bar of [nav, low]) bar.replaceChildren(...Object.entries(MENUS).map(([hash, [key]]) => el('a', { href: hash, className: 'nav-tab', dataset: { key }, onclick: () => { if (location.hash === hash) open(hash); } },
    el('span', { className: 'nav-ico', innerHTML: ICONS[key] }), el('span', { textContent: t(`버튼/${key}`) }))));
  lockNote.firstChild.textContent = t('알림/잠겨 있을 때');
  head.replaceChildren(lockNote);
  if (store) {
    // 방문자 수는 PC에서는 위쪽 막대에, 휴대폰에서는 본문 위에 둡니다.
    const visits = visitsBox(store.visits, t, (body) => { const shut = button('닫기', () => dlg.close()), dlg = modal(t('칸 이름/방문자'), body, [shut]); shut.focus({ preventScroll: true }); });
    const small = matchMedia('(max-width: 980px)'), place = () => (small.matches ? head : tools).prepend(visits);
    small.onchange = () => visits.isConnected && place();
    place();
    tools.append(outButton(email));
    // 새 제보와 소식 초안을 놓치지 않게 메뉴에 수를 보입니다.
    store.contacts.fresh().then((n) => navBadge('협업 문의', n), () => {});
    store.tips.fresh().then((n) => navBadge('제보', n), () => {});
    store.flagged().then((xs) => navBadge('신고', xs.length), () => {});
    store.bans().then((xs) => navBadge('이용 제한', xs.filter((x) => x.appeal).length), () => {});
    store.drafts().then((xs) => navBadge('소식 검수', xs.length), () => {});
    store.locked().then(showLock, () => {});
  }
  window.onhashchange = () => open(now());
  open(now());
}

/* 긴급 잠금: 도배가 일어나면 관리자 말고는 아무도 쓰지 못하게 합니다. 저장소가 쉴 때는 비상 통로(api)를 잠급니다. */
function lockBox(at, api = store) {
  const lock = button('긴급 잠금', async () => await sure('긴급 잠금 확인', '긴급 잠금', { red: true }) && run(lock, async () => { await api.lock(); redraw(new Date()); say('잠근 뒤'); }), RED);
  const free = button('잠금 풀기', async () => await sure('잠금 풀기 확인', '잠금 풀기') && run(free, async () => { await api.unlock(); redraw(null); say('잠금을 푼 뒤'); }), MAIN);
  const when = el('p', { className: 'ad-lock-at' }), node = el('div', { className: 'ad-strip ad-aside is-lock' }, el('div', {}, el('h2', { textContent: t('칸 이름/긴급 잠금') }), el('p', { textContent: t('화면 위쪽/긴급 잠금 안내') }), when), lock, free);
  const redraw = (x) => {
    showLock(x);
    when.textContent = x ? `${t('칸 이름/잠근 때')} · ${fmt.format(x)}` : '';
    lock.hidden = !!x;
    free.hidden = !x;
  };
  redraw(at);
  return node;
}

/* 찾기: 메뉴마다 하나씩 두고, 그 메뉴의 목록을 모두 함께 찾습니다. 찾는 동안에는 목록이 아닌 것(.ad-aside)과 찾은 것이 없는 묶음을 숨깁니다(admin.css의 .is-finding). join에 넣는 것은 { find: 다시 찾기, count: 찾은 수, more: 더 있는지 }입니다. */
const flat = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
function seeker(menu) {
  const hint = t(`칸 이름/찾기 ${menu}`), word = el('input', { type: 'search', maxLength: 60, placeholder: hint, ariaLabel: hint });
  const found = el('p', { className: 'ad-found', role: 'status' }), lists = []; // found는 제목 아래에 찾은 수를 보입니다.
  const sync = () => {
    const on = !!word.value.trim(), n = lists.reduce((sum, x) => sum + x.count(), 0);
    if (word.isConnected) main.classList.toggle('is-finding', on); // 다른 메뉴로 옮긴 뒤 늦게 불러온 것은 넘어갑니다.
    found.textContent = !on ? '' : n ? `${t('칸 이름/찾은 결과')} ${n}개${lists.some((x) => x.more?.()) ? '+' : ''}` : t('알림/찾은 것이 없을 때');
  };
  const again = () => { lists.forEach((x) => x.find()); sync(); };
  word.oninput = again;
  main.classList.remove('is-finding');
  return {
    node: el('label', { className: 'ad-find' }, el('span', { className: 'ad-find-ico', innerHTML: ICONS.find }), word),
    found,
    word: () => flat(word.value),
    join: (x) => { lists.push(x); },
    clear: () => { if (word.value) { word.value = ''; again(); } },
    sync,
  };
}

/* 목록: 한 줄씩 다섯 개를 보이고 넘깁니다. 줄(.ad-row)마다 words에 찾을 글을 돌려주는 함수를 둡니다. 줄을 넣고 빼는 것은 저절로 알아챕니다. rest는 아직 불러오지 않은 것이 있을 때 더 불러오는 함수이고, kinds는 상태로 골라 보는 단추입니다([data-state, 이름]). */
const PER = 5;
function pages(list, seek, { rest = null, kinds = null } = {}) {
  const at = el('span', { className: 'ad-page', ariaLive: 'polite' }), nothing = empty('알림/찾은 것이 없을 때');
  const rows = () => [...list.children].filter((x) => x.classList.contains('ad-row'));
  const hits = () => { const q = seek.word(); return rows().filter((x) => (!kind || x.dataset.state === kind) && (!q || flat(x.words()).includes(q))); };
  let page = 0, kind = '';
  const draw = () => {
    const all = rows(), got = hits(), last = Math.max(0, Math.ceil(got.length / PER) - 1);
    page = Math.min(page, last);
    const shown = new Set(got.slice(page * PER, (page + 1) * PER));
    all.forEach((x) => { x.hidden = !shown.has(x); });
    nothing.hidden = !all.length || got.length > 0;
    at.textContent = `${page + 1} / ${last + 1}${rest?.more() ? '+' : ''}`;
    prev.disabled = !page;
    next.disabled = page === last && !rest?.more();
    turn.hidden = got.length <= PER && !rest?.more();
    seek.sync();
  };
  const prev = button('이전 목록', () => { page -= 1; draw(); });
  const next = button('다음 목록', () => run(next, async () => { if ((page + 1) * PER >= hits().length && rest?.more()) await rest.load(); page += 1; draw(); }, '불러오지 못했을 때').then(draw));
  const turn = el('div', { className: 'ad-turn' }, prev, at, next);
  // 찾거나 고를 때는 아직 불러오지 않은 것까지 모두 불러옵니다.
  let loading = null;
  const pick = () => {
    page = 0;
    draw();
    if ((kind || seek.word()) && rest?.more()) loading ??= (async () => { while (rest.more()) await rest.load(); })().catch(() => say('불러오지 못했을 때')).finally(() => { loading = null; draw(); });
  };
  const chips = kinds && el('div', { className: 'ad-chips', role: 'group', ariaLabel: t('칸 이름/상태') }, ...[['', t('버튼/전체')], ...kinds].map(([v, text]) => el('button', { type: 'button', className: 'ad-chip', textContent: text, ariaPressed: String(!v), onclick: (e) => { kind = v; [...chips.children].forEach((x) => { x.ariaPressed = String(x === e.currentTarget); }); pick(); } })));
  seek.join({ find: pick, count: () => hits().length, more: () => rest?.more() });
  new MutationObserver(draw).observe(list, { childList: true });
  draw();
  return {
    chips,
    nodes: [list, nothing, turn],
    hits, // 찾은 줄. 찾는 말이 없으면 모든 줄입니다.
    // 새로 넣은 줄이 보이게 찾던 것을 비우고 그 줄이 있는 쪽으로 갑니다.
    show(node) { seek.clear(); page = Math.floor(rows().indexOf(node) / PER); node.open = true; draw(); },
  };
}

/* 받은 글 목록: 협업 문의와 제보. 열면 확인한 것으로 표시하고, 처리 끝과 지우기를 누를 수 있습니다. head는 접힌 줄에, body는 펼친 칸에 보일 것입니다. */
async function inbox(api, tab, seek, { fresh, head, body, words, extra = () => null, none: noneKey }) {
  const STATES = { new: fresh, read: '확인함', done: '처리 끝' };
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
      badge.textContent = t(`상태/${STATES[x.state]}`);
      badge.dataset.state = x.state;
      node.dataset.state = x.state;
      done.textContent = t(x.state === 'done' ? '버튼/다시 열기' : '버튼/처리 끝');
      syncCount();
    };
    const set = async (state) => { await api.mark(x.id, state); x.state = state; show(); };
    const done = button('처리 끝', () => run(done, () => set(x.state === 'done' ? 'read' : 'done')));
    const del = button('지우기', async () => await sure('지우기 확인', '지우기', { red: true }) && run(del, async () => { await api.remove(x.id); node.remove(); none(); }), RED);
    const node = el('details', { className: 'ad-row' },
      sum(...head(x), x.at, [badge]),
      el('div', { className: 'ad-row-in' }, ...body(x), el('div', { className: 'btn-row' }, extra(x), done, del)));
    node.words = () => words(x).join(' ');
    node.ontoggle = () => { if (node.open && x.state === 'new') set('read').catch(() => say('저장하지 못했을 때')); };
    show();
    return node;
  };
  list.append(...first.items.map(row));
  none();
  const { chips, nodes } = pages(list, seek, {
    rest: { more: () => !!next, load: async () => { const got = await api.list(next); next = got.next; list.append(...got.items.map(row)); syncCount(); } },
    kinds: Object.entries(STATES).map(([v, name]) => [v, t(`상태/${name}`)]),
  });
  // 처리방침에 적은 대로 처리한 지 1년이 지난 글을 지웁니다.
  const clear = button('오래된 문의 지우기', async () => await sure('오래된 문의 지우기 확인', '오래된 문의 지우기', { red: true }) && run(clear, async () => { await api.clearOld(); open(location.hash || '#contacts'); }), RED);
  return { countNode, chips, nodes: [
    seek.found,
    ...(config ? [] : [strip('화면 위쪽/견본 안내')]),
    ...(old ? [strip('알림/오래된 문의가 있을 때', 'is-warn', clear)] : []),
    ...nodes] };
}

// 접힌 한 줄. 상태, 제목과 작은 글, 시각을 차례로 보입니다. 누르면 펼쳐집니다.
const names = (title, note) => el('span', { className: 'ad-sum-title' }, el('strong', { textContent: title }), note && el('small', { textContent: note }));
const sum = (title, note, at, marks) => el('summary', {}, ...marks, names(title, note), at && el('time', { dateTime: at.toISOString(), textContent: fmt.format(at) }));
const line = (marks, title, note, at, body, cls) => el('details', { className: `ad-row ${cls}` }, sum(title, note, at, marks), el('div', { className: 'ad-row-in' }, ...body));

// 신고한 사람들. 글을 펼칠 때 불러옵니다. 허위 신고를 되풀이하는 사람은 여기서 이용을 제한합니다.
const BAN_DAYS = [1, 3, 7, 14, 30, 0]; // board.js와 같습니다. 0은 영구 제한
function reporter(x) {
  const marks = [x.old && pill('상태/전에 지운 신고'), x.fresh && pill('상태/새 계정', 'new')], stopped = pill('상태/이용 제한 중', 'perm');
  stopped.hidden = !x.banned;
  const days = el('select', { ariaLabel: t('칸 이름/제한 기간') }, ...BAN_DAYS.map((d) => el('option', { value: d, textContent: d ? `${d}일` : t('칸 이름/영구 제한') })));
  const ok = button('제한하기', async () => await sure('신고한 사람 제한 확인', '제한하기', { who: `${x.name} · ${days.selectedOptions[0].textContent}`, red: true }) && run(ok, async () => { await store.ban(x, Number(days.value)); stopped.hidden = false; tool.hidden = true; say('신고한 사람을 제한한 뒤'); }), RED);
  const tool = el('div', { className: 'ad-pick ad-ban-tool', hidden: !x.key || x.me || x.banned }, days, ok);
  return el('li', {}, el('div', { className: 'ad-told-who' }, el('strong', { textContent: x.name || t('칸 이름/탈퇴한 회원') }), ...marks.filter(Boolean), stopped,
    el('small', { textContent: `${fmt.format(x.at)} · ${t('칸 이름/신고한 횟수')} ${x.n}` })), tool);
}
function reporters(x) {
  const list = el('ul', {}, el('li', { textContent: t('알림/불러오는 중') }));
  let done = false;
  const open = async () => {
    if (done) return;
    done = true;
    try { const xs = await store.reporters(x); list.replaceChildren(...(xs.length ? xs.map(reporter) : [el('li', { textContent: t('알림/신고한 사람이 없을 때') })])); } catch (e) { console.warn(e.code ?? e.message); done = false; list.replaceChildren(el('li', { textContent: t('알림/신고한 사람을 불러오지 못했을 때') })); }
  };
  return { open, node: el('div', { className: 'ad-told' }, el('h3', { className: 'ad-label', textContent: t('칸 이름/신고한 사람') }), list) };
}

// 커뮤니티에서 그 사람이 쓴 글과 삭제한 글을 봅니다(member.js).
const writer = (x) => x.uid && el('a', { className: 'btn btn-ghost', href: `community.html#member=${x.uid}`, target: '_blank', rel: 'noopener', textContent: t('버튼/쓴 글 보기') });
const toWiped = () => el('a', { className: 'btn btn-ghost', href: 'community.html#hidden', target: '_blank', rel: 'noopener', textContent: t('버튼/삭제한 글 보기') });

/* 협업 문의 */
async function contacts(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const kv = (key, value) => (value ? [el('div', { className: 'ad-kv' }, el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value }))] : []);
  const seek = seeker('협업 문의'), got = await inbox(store.contacts, '협업 문의', seek, {
    fresh: '새 문의',
    none: '알림/문의가 없을 때',
    words: (x) => [x.name, x.company, x.email, x.tel, x.type, x.message],
    head: (x) => [x.company || x.name, x.type],
    body: (x) => [el('dl', { className: 'ad-dl' }, ...kv('이름', x.name), ...kv('회사', x.company), ...kv('이메일', x.email), ...kv('전화번호', x.tel)), el('p', { className: 'ad-body', textContent: x.message })],
    extra: (x) => el('a', { className: MAIN, textContent: t('버튼/답장'), href: `mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(t('협업 문의/답장 제목'))}` }),
  });
  if (!live()) return undefined;
  main.replaceChildren(part('버튼/협업 문의', got.countNode, got.nodes, { acts: [seek.node, got.chips] }));
  return undefined;
}

/* 제보와 신고: 제보하기 양식으로 온 글과, 게시판에서 신고된 글과 댓글을 봅니다. */
async function tips(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const seek = seeker('제보'), [got, xs, bad] = await Promise.all([inbox(store.tips, '제보', seek, {
    fresh: '새 제보',
    none: '알림/제보가 없을 때',
    words: (x) => [x.topic, x.link, x.note, x.at && fmt.format(x.at)],
    head: (x) => [x.note.split('\n')[0].slice(0, 60), x.topic],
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
    const state = pill('상태/숨김', 'perm');
    state.hidden = !x.hidden;
    const clear = button('신고 지우기', async () => await sure('신고 지우기 확인', '신고 지우기') && run(clear, async () => { await store.clearFlag(x); node.remove(); sync(); say('신고를 지운 뒤'); }));
    const hide = button('숨기기', async () => await sure('숨기기 확인', '숨기기', { red: true }) && run(hide, async () => { await store.hide(x); state.hidden = false; hide.hidden = see.hidden = true; say('글을 숨긴 뒤'); }), RED);
    const see = el('a', { className: 'btn btn-ghost', href: `community.html?post=${x.col === 'posts' ? x.id : x.parent}`, target: '_blank', rel: 'noopener', textContent: t('버튼/글 보기') });
    hide.hidden = see.hidden = x.hidden;
    const by = writer(x);
    const told = reporters(x);
    const node = line([el('span', { className: 'ad-state', dataset: { state: 'new' }, textContent: `${t('칸 이름/신고 수')} ${x.reports}` }), state], x.title || x.body.split('\n')[0].slice(0, 60), `${t(`칸 이름/${x.col === 'posts' ? '글' : '댓글'}`)} · ${x.name}`, x.at, [
      el('p', { className: 'ad-body', textContent: noSpots(x.body, x.photos) }),
      told.node, el('div', { className: 'btn-row' }, see, by, clear, hide)], 'ad-flag');
    node.addEventListener('toggle', () => node.open && told.open());
    node.words = () => `${x.name} ${x.title ?? ''} ${x.body}`;
    return node;
  }));
  sync();
  main.replaceChildren(part('칸 이름/받은 제보', got.countNode, got.nodes, { acts: [seek.node, got.chips] }),
    part('칸 이름/신고된 글', countNode, [strip('화면 위쪽/제보 안내'), ...pages(list, seek).nodes], { sub: true, acts: [toWiped()] }), ...badBox(bad, seek));
  return undefined;
}

// 볼 수 없는 사진이 있는 글(scripts/board.mjs가 찾음). 있을 때만 나오고, 하나씩 또는 한 번에 지웁니다.
function badBox(xs, seek) {
  if (!xs.length) return [];
  const list = el('div', { className: 'ad-list' }), countNode = badgeCount(xs.length);
  const drop = async (x, node) => { await store.removePost(x); node.remove(); countNode.textContent = String(list.querySelectorAll('.ad-bad').length); if (!list.querySelector('.ad-bad')) { list.replaceChildren(empty('알림/볼 수 없는 사진이 없을 때')); all.hidden = true; } };
  const rows = xs.map((x) => {
    const del = button('글 지우기', async () => await sure('글 지우기 확인', '글 지우기', { red: true }) && run(del, async () => { await drop(x, node); say('글을 지운 뒤'); }), RED);
    const node = line([], x.title, x.name, x.at, [
      el('p', { className: 'ad-body', textContent: noSpots(x.body, x.photos) }),
      el('div', { className: 'btn-row' }, x.hidden ? null : el('a', { className: 'btn btn-ghost', href: `community.html?post=${x.id}`, target: '_blank', rel: 'noopener', textContent: t('버튼/글 보기') }), del)], 'ad-bad');
    node.words = () => `${x.name} ${x.title} ${x.body}`;
    return [x, node];
  });
  const all = button('모두 지우기', async () => picked().length && await sure('모두 지우기 확인', '모두 지우기', { who: `${t('칸 이름/볼 수 없는 사진')}: ${picked().length}`, red: true }) && run(all, async () => { for (const [x, node] of picked()) await drop(x, node); say('글을 지운 뒤'); }, '다 지우지 못했을 때'), RED);
  list.append(...rows.map(([, node]) => node));
  // 목록에서 찾고 있으면 찾은 글만 지웁니다.
  const view = pages(list, seek), picked = () => { const seen = new Set(view.hits()); return rows.filter(([, node]) => seen.has(node)); };
  return [part('칸 이름/볼 수 없는 사진', countNode, [strip('화면 위쪽/볼 수 없는 사진 안내'), ...view.nodes], { sub: true, acts: [all] })];
}

/* 이용 제한: 제한한 사람과 그 사람이 보낸 제보를 보고 풉니다. 제한은 커뮤니티의 글과 댓글에서 합니다. */
async function bans(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, gone, lockedAt] = await Promise.all([store.bans(), store.lefts(), store.locked().catch(() => null)]);
  if (!live()) return undefined;
  const seek = seeker('이용 제한'), list = el('div', { className: 'ad-list' });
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
    const free = button('제한 풀기', async () => await sure('제한 풀기 확인', '제한 풀기', { who: x.name || x.key }) && run(free, async () => { await store.unban(x.key); node.remove(); none(); say('제한을 푼 뒤'); }));
    const wipe = button('쓴 글 모두 지우기', async () => await sure('쓴 글 모두 지우기 확인', '쓴 글 모두 지우기', { who: x.name || x.key, red: true }) && run(wipe, async () => { await store.sweep(x.key); say('쓴 글을 모두 지운 뒤'); }, '다 지우지 못했을 때'), RED);
    const kv = (key, value) => el('div', { className: 'ad-kv' }, el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value }));
    const node = el('article', { className: `ad-row ad-ban${x.appeal ? ' has-appeal' : ''}` },
      el('div', { className: 'ad-ban-top' }, el('strong', { textContent: x.name || x.key }), x.appeal ? pill('상태/제보 도착', 'new') : null, x.until ? null : pill('칸 이름/영구 제한', 'perm')),
      el('dl', { className: 'ad-dl' }, kv('제한한 때', fmt.format(x.at)), kv('제한 끝', x.until ? fmt.format(x.until) : t('칸 이름/영구 제한')), x.appeal ? kv('제보 시각', fmt.format(x.appealAt)) : kv('제보', t('칸 이름/제보 없음'))),
      x.appeal ? el('p', { className: 'ad-body ad-appeal-body', textContent: x.appeal }) : null,
      el('div', { className: 'btn-row' }, free, wipe));
    node.words = () => `${x.name} ${x.key} ${x.appeal ?? ''}`;
    return node;
  }));
  none();
  // 악성 글을 쓰고 탈퇴한 사람
  const left = gone.filter((x) => !xs.some((y) => y.key === x.key)).map((x) => {
    const black = button('블랙 등록', async () => await sure('블랙 확인', '블랙 등록', { who: x.name || x.key, red: true }) && run(black, async () => { await store.black(x); await bans(live); say('블랙으로 등록한 뒤'); }), RED);
    const node = el('div', { className: 'ad-row ad-left-row' },
      names(x.name || x.key, `${t('칸 이름/탈퇴한 때')} · ${fmt.format(x.at)}`),
      el('div', { className: 'btn-row' }, writer(x), black));
    node.words = () => `${x.name} ${x.key}`;
    return node;
  });
  main.replaceChildren(
    part('버튼/이용 제한', countNode, [seek.found, strip('화면 위쪽/이용 제한 안내'), ...pages(list, seek).nodes], { acts: [seek.node] }),
    part('칸 이름/최근 탈퇴', badgeCount(left.length), pages(el('div', { className: 'ad-list' }, ...(left.length ? left : [empty('알림/탈퇴한 사람이 없을 때')])), seek).nodes, { sub: true, acts: [toWiped()] }),
    lockBox(lockedAt));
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
  const call = button('소식 불러오기', () => run(call, async () => {
    // 누른 순간의 상태를 다시 봅니다.
    const pc = await look();
    if (pc.state !== 'ready') return say(`요청 ${pc.state}`);
    if (!await sure('소식 불러오기 확인', '소식 불러오기')) return undefined;
    await store.desk.ask();
    await look();
    return say('소식을 요청한 뒤');
  }), MAIN);
  state.textContent = t('알림/불러오는 중');
  look().catch((e) => { console.warn(e.code ?? e.message); state.textContent = t('알림/불러오지 못했을 때'); });
  const timer = setInterval(() => { if (!live()) clearInterval(timer); else if (!document.hidden) look().catch(() => {}); }, 20000);
  return box('칸 이름/소식 불러오기', el('p', { textContent: t('화면 위쪽/소식 불러오기 안내') }), state, last, call);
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
  const more = button('출처 추가', () => add().focus());
  (now.length ? now.slice(0, 3) : ['']).forEach((u) => add(u));
  return { get: () => [...box.querySelectorAll('input')].map((x) => x.value.trim()).filter(Boolean), node: el('div', { className: 'ad-field' }, el('span', { textContent: t('칸 이름/소식 출처') }), box, more) };
}

/* 아티스트 소식: AI가 쓴 초안(scripts/news.mjs)을 확인하고 고쳐서 올립니다. 직접 쓸 수도 있습니다. */
async function news(live, showKey = false) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, key, booked] = await Promise.all([store.drafts(), store.newsKey(), store.booked()]);
  if (!live()) return undefined;
  const seek = seeker('소식 검수'), list = el('div', { className: 'ad-list' });
  const countNode = badgeCount(0);
  const syncDrafts = () => {
    const n = list.querySelectorAll('.ad-draft').length;
    countNode.textContent = String(n);
    navBadge('소식 검수', n);
  };
  const none = () => {
    const top = list.querySelector('.ad-draft');
    if (!top) list.replaceChildren(empty('알림/소식 초안이 없을 때'));
    else if (!list.querySelector('.ad-draft[open]')) top.open = true; // 맨 위 초안은 펼쳐 둡니다.
    syncDrafts();
  };
  const field = (name, input) => el('label', { className: 'ad-field' }, el('span', { textContent: t(`칸 이름/${name}`) }), input);
  const row = (x) => {
    const title = el('input', { maxLength: 60, required: true, value: x?.title ?? '' }), body = el('textarea', { rows: 7, maxLength: 1000, required: true, value: x?.body ?? '' });
    const tag = el('select', {}, ...tags.map((v) => el('option', { textContent: v, selected: v === (x?.tag ?? '정보') })));
    const sources = links(x?.sources);
    const ok = el('button', { className: MAIN, textContent: t('버튼/소식 올리기') });
    const pic = coverBox(x?.cover, { t, run: (btn, fn) => run(btn, fn, '앨범을 찾지 못했을 때'), none: () => say('앨범을 찾지 못했을 때') });
    const when = whenBox({ t }), book = button('소식 예약', () => { if (!form.reportValidity()) return; if (when.get() === null) { when.open(); say('예약 시각을 고르지 않았을 때'); return; } send(book, when.get()); });
    const drop = button('소식 버리기', async () => (x?.id ? await sure('소식 버리기 확인', '소식 버리기', { red: true }) && run(drop, async () => { await store.dropDraft(x); node.remove(); none(); say('소식을 버린 뒤'); }) : (node.remove(), none())), RED);
    const form = el('form', { className: 'ad-draft-in' },
      el('div', { className: 'ad-field-row' }, field('소식 말머리', tag), field('소식 제목', title)),
      field('소식 내용', body),
      sources.node,
      pic.node,
      el('div', { className: 'ad-draft-foot' }, el('div', { className: 'btn-row' }, ...when.nodes, book), el('div', { className: 'btn-row' }, drop, ok)),
      when.panel);
    // 펼치면 제목은 아래 칸에 있으므로 접혀 있을 때만 보입니다(admin.css).
    const node = line([pill(x ? '상태/초안' : '칸 이름/새로 쓰는 소식', 'read')], title.value, '', x?.at, [form], 'ad-draft');
    title.oninput = () => { node.querySelector('strong').textContent = title.value.trim(); };
    node.words = () => `${title.value} ${body.value} ${tag.value} ${sources.get().join(' ')}`;
    if (x?.id) node.dataset.id = x.id;
    // at이 있으면 그 시각에 올라가게 예약합니다.
    const send = async (btn, at) => {
      const v = { title: plain(title.value), body: plain(body.value), tag: tag.value, sources: sources.get(), cover: pic.get() };
      if (!v.title || !v.body) return undefined;
      if (!v.sources.length || v.sources.length > 3 || !v.sources.every((u) => URL.canParse(u) && /^https?:\/\/.+/.test(u) && u.length <= 500)) return say('소식 출처가 잘못됐을 때');
      if (problem(`${v.title} ${v.body}`, words)) return say('소식에 쓸 수 없는 내용이 있을 때');
      if (at !== undefined && !canBook(at)) return say('예약 시각이 잘못됐을 때');
      return await sure(at ? '소식 예약 확인' : '소식 올리기 확인', at ? '소식 예약' : '소식 올리기', { who: at ? fmt.format(at) : '' }) && run(btn, async () => {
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
  const write = button('소식 직접 쓰기', () => { list.querySelector('.ad-empty')?.remove(); const node = row(null); list.prepend(node); syncDrafts(); view.show(node); node.querySelector('input').focus(); }, MAIN);
  list.append(...xs.map(row));
  none();
  const view = pages(list, seek), bookList = el('div', { className: 'ad-list' }), bookCount = badgeCount(0);
  const drawBooked = (all) => {
    bookCount.textContent = String(all.length);
    bookList.replaceChildren(...(all.length ? all.map((x) => {
      const undo = button('예약 취소', async () => await sure('예약 취소 확인', '예약 취소') && run(undo, async () => {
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
      const node = line([pill('상태/예약됨', 'read')], x.title, '', x.at, [el('p', { className: 'ad-body', textContent: x.body }), el('div', { className: 'btn-row' }, undo)], 'ad-booked');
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
  const make = button(key ? '열쇠 다시 만들기' : '열쇠 만들기', async () => (!key || await sure('열쇠를 바꿀 때 확인', '열쇠 다시 만들기')) && run(make, async () => { await store.makeNewsKey(); if (live()) await news(live, true); say('열쇠를 만든 뒤'); }));
  const copy = key && button('열쇠 복사', () => navigator.clipboard.writeText(key.key).then(() => say('열쇠를 복사한 뒤'), () => say('복사하지 못했을 때')), MAIN);
  // 열쇠는 가끔만 쓰므로 접어 둡니다.
  const keys = el('details', { className: 'ad-box ad-keys', open: !key || showKey }, el('summary', { className: 'ad-label', textContent: t('칸 이름/소식 자동화') }),
    el('p', { textContent: t('화면 위쪽/소식 자동화 안내') }), key ? el('p', { className: 'ad-key-at', textContent: `${t('칸 이름/열쇠를 만든 때')}: ${fmt.format(key.at)}` }) : null, el('div', { className: 'btn-row' }, copy, make));
  main.replaceChildren(part('버튼/소식 검수', countNode, [seek.found, el('div', { className: 'ad-news' },
    el('div', { className: 'ad-col' }, ...view.nodes, part('칸 이름/예약한 소식', bookCount, pages(bookList, seek).nodes, { sub: true })),
    el('aside', { className: 'ad-rail' }, callBox(live, (n) => arrived(n).catch(() => say('불러오지 못했을 때'))), keys))], { acts: [seek.node, write] }));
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
  const screen = el('div', { className: 'ad-screen' }, frame), stage = el('div', { className: 'ad-stage' }, screen);
  const show = () => { const doc = frame.contentDocument?.documentElement; if (doc?.querySelector('main')) { paint(doc, d); doc.dataset.theme = mode; } };
  frame.onload = show;
  // PC 화면은 폭이 좁아도 1200px로 그린 뒤 줄여서 보여 줍니다.
  const fit = () => {
    const pc = !stage.classList.contains('mob'), scale = pc ? Math.min(1, screen.clientWidth / 1200) : 1;
    Object.assign(frame.style, scale < 1 ? { width: '1200px', height: `${screen.clientHeight / scale}px`, transform: `scale(${scale})` } : { width: '', height: '', transform: '' });
  };
  new ResizeObserver(fit).observe(screen);
  const bar = el('div', { className: 'ad-studio-bar' },
    seg(opts('화면', ['index', 'community', 'concerts', 'about']), 'index', (v) => { frame.src = `${v}.html`; }, t('칸 이름/화면')),
    el('div', { className: 'ad-studio-right' },
      seg(opts('모드', ['light', 'dark']), mode, (v) => { mode = v; show(); }, t('칸 이름/모드')),
      seg(opts('크기', ['pc', 'phone']), 'pc', (v) => { stage.classList.toggle('mob', v === 'phone'); fit(); }, t('칸 이름/크기'))));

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
    root.dataset.accent = d.accent;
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
    const save = button('적용', async () => await sure('적용 확인', '적용') && run(save, async () => { await store.saveDesign(d, base); early(d); prev = base; base = { ...d }; accent = d.accent; }).then(() => { if (!same()) return; draw(); say('적용한 뒤'); }), MAIN);
    const undo = button('이전 디자인', () => { d = sanitize(prev); draw(); say('이전 디자인을 불러온 뒤'); });
    return { kids: [state, save, el('div', { className: 'btn-row' }, undo, reset)], draw: () => { save.disabled = same(); undo.disabled = !prev; } };
  }
  function offline() {
    const code = el('pre', { className: 'ad-code' });
    const here = button('이 기기에서 보기', () => { try { localStorage.setItem('yeeul-design', JSON.stringify(d)); say('이 기기에 적용한 뒤'); } catch { say('저장하지 못했을 때'); } });
    const copy = button('설정 복사', () => navigator.clipboard.writeText(code.textContent).then(() => say('설정을 복사한 뒤'), () => say('복사하지 못했을 때')), MAIN);
    const git = el('a', { className: 'btn btn-ghost', href: 'https://github.com/CrazioChae/yeeul-jpop/edit/main/channel.config.json', target: '_blank', rel: 'noopener', textContent: t('버튼/GitHub 열기') });
    return { kids: [state, el('div', { className: 'btn-row' }, here, reset), el('p', { textContent: t('디자인/직접 적용 안내') }), code, el('div', { className: 'btn-row' }, copy, git)], draw: () => { code.textContent = `"theme": ${JSON.stringify(d, null, 2)}`; } };
  }
  const looks = picks.map((x) => el('label', { className: 'ad-pick' }, el('span', { textContent: t(`칸 이름/${x.name}`) }), x));
  // 색 이름이나 고를 수 있는 모양의 이름으로 찾습니다.
  const seek = seeker('디자인'), choices = [...swatches.children, ...looks];
  seek.join({ count: () => choices.filter((x) => !x.hidden).length, find: () => { const q = seek.word(); choices.forEach((x) => { x.hidden = !!q && !flat(x.textContent).includes(q); }); } });
  const shape = box('디자인/모양 제목', ...looks);
  shape.classList.add('ad-opts');
  main.replaceChildren(el('div', { className: 'ad-studio' },
    el('div', { className: 'ad-inspect' }, el('div', { className: 'ad-seek' }, seek.node, seek.found),
      el('section', { className: 'ad-opts' }, el('h2', { className: 'ad-kicker', textContent: t('디자인/색 제목') }), swatches), shape, box('디자인/적용 제목', ...act.kids)),
    el('div', { className: 'ad-canvas' }, bar, stage)));
  draw();
}

if (!config && !local) showTabs('');
else {
  main.replaceChildren(empty('알림/불러오는 중'));
  import(config ? './admin-firebase.js' : './admin-demo.js').then((m) => m.connect(config, (u) => setTimeout(onUser, 0, u))).then((s) => { store = s; })
    .catch((e) => { console.warn(e.message); main.replaceChildren(); say('불러오지 못했을 때'); });
}
