// 회원 활동 화면(member.html). 별명을 누르면 옵니다. 내 정보(me.js)와 같은 모양으로 그 사람이 쓴 글과 댓글을 모아 보입니다.
// 관리자에게는 가입일과 등급, 이용 제한, 숨긴 글과 삭제한 글이 더 나오고, 주소가 #archive이면 모든 사람의 숨긴 글과 삭제한 글을 봅니다.
// 주소는 #id=계정 번호&n=별명&tab=화면 모양입니다(ui.js의 memberUrl). 로그인하지 않으면 홈페이지 파일에서 별명으로 찾습니다.
// 화면의 글은 문구/16-회원활동.md에서 옵니다. 삭제한 글을 관리자만 볼 수 있는 것은 firestore.rules가 정합니다.
import { me, open, store, watch } from './account.js';
import { reader } from './board-read.js';
import { filed } from './board-file.js';
import { goal, gradeGuide, ring } from './grade.js';
import { drawPhotos, gifBox, iconAction, inOrder, photoSpots, share, splitGifs } from './item.js';
import { withPhotos } from './spot.js';
import { KEEP } from './sweep.js';
import { $, ask, badge, button, config, el, endFmt, flag, fmt, levelOf, memberUrl, okName, run, say, staffMark, t as text } from './ui.js';

const { tags = [], tagNow = {} } = JSON.parse($('#page-text').textContent).board;
const t = (key) => text(`활동/${key}`);
const view = $('#member-view'), scope = $('#member-scope'), back = $('#member-back');
const PAGE = 5, LOADS = 5; // 다섯 줄씩 보이고, 찾을 때는 한 번에 다섯 묶음까지만 더 불러옵니다.
const BAN_DAYS = [1, 3, 7, 14, 30, 0]; // 0은 영구 제한
const MAX_PINS = 3, REPORTS = 3; // firestore.rules와 같아야 합니다.
const DAY = 864e5;
const dayFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' }), dayOnly = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
const file = config ? filed() : null, live = config ? reader(config, () => store?.token()) : null;

const pill = (label, tone = '') => el('span', { className: `mb-pill ${tone}`, textContent: label });
const note = (label) => el('p', { className: 'bd-note', textContent: label });
const many = (n) => (n >= 100 ? '100+' : String(n));
const byReport = (x) => (x.valid ?? x.reports ?? 0) >= REPORTS;

// 목록 하나가 읽는 곳. get(이어 읽을 곳)은 { items, last, more }를 돌려줍니다.
const feed = (get) => ({ items: [], more: true, async load() {
  const got = await get(this.last);
  this.items.push(...got.items.map((x) => ({ ...x, tag: tagNow[x.tag] ?? x.tag })));
  this.last = got.last;
  this.more = !!got.more;
} });
const paged = (fn) => feed(async (next) => { const got = await fn(next); return { items: got.items, last: got.next, more: !!got.next }; });

const address = () => {
  const at = new URLSearchParams(location.hash.slice(1)), n = at.get('n') ?? '';
  return { archive: at.has('archive'), uid: /^[\w~-]+$/.test(at.get('id') ?? '') ? at.get('id') : null, name: okName(n) ? n : '', tab: at.get('tab') };
};
// 뒤로 가기를 눌렀을 때 화면마다 멈추지 않게 주소만 바꿉니다.
const keepTab = (who, tab) => history.replaceState(null, '', who.archive ? `#archive=&tab=${tab}` : memberUrl(who, tab));

let turn = {}, last = null; // turn은 지금 그리는 화면, last는 마지막으로 본 회원
async function show() {
  const mine = turn = {}, who = address(), boss = !!me?.admin && !me.spare, on = !config ? !!store : !!me && !me.spare;
  const stale = () => mine !== turn;
  scope.hidden = !boss;
  head(who, boss);
  view.replaceChildren(el('p', { className: 'bd-empty', textContent: text('알림/불러오는 중') }));
  if (who.archive) return boss ? archive(who, stale) : view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('관리자만 볼 때') }));
  try {
    if (on && !who.uid && who.name) who.uid = await store.uidOf(who.name);
    if (stale()) return undefined;
    const known = on && who.uid;
    if (!known && !who.name) return view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('회원을 찾지 못했을 때') }));
    // 파일은 한 번에 받으므로 모두 읽습니다. 저장소에서는 20개씩 읽습니다.
    const read = (col) => feed((after) => (known ? store.wrote(who.uid, col, after, 20) : (file ?? store).by(who.name, col, 0, 1000)));
    const feeds = { posts: read('posts'), comments: read('comments'), wiped: paged((next) => store.wiped(who.uid, next)) };
    const [m] = await Promise.all([boss && known ? store.member(who.uid) : null, feeds.posts.load(), ...(known ? [] : [feeds.comments.load()]), ...(boss && known ? [feeds.wiped.load()] : [])]);
    if (stale()) return undefined;
    return member(who, { m, feeds, known, stale });
  } catch (e) {
    console.warn(e.code ?? e.message);
    return stale() ? undefined : view.replaceChildren(el('p', { className: 'bd-empty', textContent: text('알림/불러오지 못했을 때') }));
  }
}

// 맨 위: 돌아가기, 보는 범위, 제목
function head(who, boss) {
  if (!who.archive && (who.uid || who.name)) last = who;
  const [one, every] = scope.children;
  one.setAttribute('aria-pressed', String(!who.archive));
  every.setAttribute('aria-pressed', String(who.archive));
  one.disabled = !last;
  back.href = who.archive && boss ? 'admin.html' : 'community.html';
  back.lastElementChild.textContent = t(who.archive && boss ? '관리자 페이지로' : '커뮤니티로');
  $('#member-kicker').textContent = t(who.archive ? '보관함 영문 제목' : '회원 영문 제목');
  $('#member-title').textContent = who.archive ? t('보관함 제목') : who.name ? (boss ? `${who.name} ${t('회원 제목')}` : who.name) : t('회원 제목');
  $('#member-lead').textContent = t(who.archive ? '보관함 소개' : boss ? '관리자 회원 소개' : '회원 소개');
}
scope.children[0].onclick = () => { if (address().archive && last) location.hash = memberUrl(last).split('#')[1]; };
scope.children[1].onclick = () => { if (!address().archive) location.hash = 'archive'; };

/* 회원 한 사람 */
function member(who, { m, feeds, known, stale }) {
  const latest = feeds.posts.items[0] ?? feeds.comments.items[0];
  who.name = m?.name ?? latest?.name ?? who.name;
  head(who, !!m);
  const staff = m ? m.staff : !!latest?.staff, lv = m ? levelOf(m.xp) : who.uid && who.uid === me?.uid ? levelOf(me.xp) : latest?.lv ?? 1;
  const stat = (key, value) => el('div', {}, el('dt', { textContent: key }), el('dd', {}, value));
  const said = { posts: el('span', { textContent: '…' }), comments: el('span', { textContent: '…' }) };
  const hero = el('div', { className: 'me-hero' }), xp = m && el('div', { className: 'me-xp' });
  const gone = () => feeds.wiped.items.filter((x) => x.gone).length, plus = () => (feeds.wiped.more ? '+' : '');

  const draw = () => {
    const state = m && (m.stop ? pill(m.stop === 'ever' ? t('영구 제한') : `${t('제한 중')} · ${endFmt.format(m.stop)}까지`, 'is-danger') : m.away ? pill(t('탈퇴한 회원'), 'is-danger') : pill(t('활동 중'), 'is-ok'));
    const stats = m?.away ? [stat(t('탈퇴일'), m.left ? dayFmt.format(m.left) : '-'), stat(t('삭제 보관'), `${gone()}${plus()}개`), stat(t('보관 기한'), `${KEEP}일`)]
      : m ? [stat(text('회원/가입일'), m.joined ? dayFmt.format(m.joined) : '-'), stat(text('회원/출석 일수'), `${m.days}일`), stat(text('회원/쓴 글'), said.posts)]
        : [stat(t('등급'), staff ? t('관리자') : `Lv.${lv}`), stat(t('작성한 글'), said.posts), stat(t('작성한 댓글'), said.comments)];
    hero.replaceChildren(el('div', { className: 'me-top' }, el('span', { className: `me-ava${m?.away ? ' is-away' : ''}`, textContent: [...(who.name || '?')][0], ariaHidden: 'true' }),
      el('div', {}, el('div', { className: 'mb-name' }, el('h2', {}, who.name || t('회원 제목'), staff ? staffMark() : null), state), staff || m?.away ? null : badge(lv))),
    el('dl', { className: 'me-stats' }, ...stats));
    xp?.replaceChildren(gradeBox(m), banBox(m, who, { gone: () => `${t('숨긴 글')} ${feeds.wiped.items.length - gone()}${plus()} · ${t('삭제 보관')} ${gone()}${plus()}`, refresh: async (wipe) => { if (wipe) return show(); Object.assign(m, await store.member(who.uid)); return stale() ? undefined : draw(); } }));
  };
  draw();
  const views = {
    posts: { name: t('작성한 글'), feed: feeds.posts, chips: tagChips, about: t(m ? '관리자 글 안내' : '글 안내') },
    comments: { name: t('작성한 댓글'), feed: feeds.comments, chips: () => [], about: known ? t(m ? '관리자 글 안내' : '글 안내') : t('로그인 전 댓글 안내') },
    ...(m && wipedViews(feeds.wiped, feeds.wiped)),
  };
  const board = stage(who, views, [['활동 묶음', ['posts', 'comments']], ...(m ? [['관리 묶음', ['hidden', 'gone']]] : [])], { boss: !!m, stale });
  view.replaceChildren(el('div', { className: 'me-card' }, hero, ...(xp ? [xp] : []), ...board.nodes));
  board.start(m?.away ? 'gone' : 'posts');
  for (const col of ['posts', 'comments']) {
    const tell = (n) => { said[col].textContent = n >= 100 ? '100개 이상' : `${n}개`; board.count(col, many(n)); };
    if (known) store.count(col, who.uid).then(tell, (e) => { console.warn(e.code ?? e.message); said[col].textContent = '-'; }); else tell(feeds[col].items.length);
  }
}

// 등급과 경험치. 관리자에게만 보입니다.
function gradeBox(m) {
  if (!m.away) return el('div', { className: 'me-grade' }, ring(m.xp), el('div', { className: 'me-goal' }, ...goal(m.xp), button(text('회원/등급 안내 보기'), () => gradeGuide(m.xp), 'bd-link')));
  return el('div', { className: 'me-grade' }, el('div', { className: 'ring', ariaHidden: 'true', innerHTML: '<svg viewBox="0 0 64 64"><circle class="ring-bg" cx="32" cy="32" r="26"/></svg>' }, el('div', { className: 'ring-in' }, el('strong', { className: 'mb-left', textContent: t('탈퇴 게이지') }))),
    el('div', { className: 'me-goal' }, el('span', { textContent: t('탈퇴한 계정') }), el('strong', { textContent: t('탈퇴 기록 안내') }), el('span', { textContent: t('탈퇴 글 안내') })));
}

// 이용 제한과 풀기. refresh(true)는 글까지 다시 읽습니다.
function banBox(m, who, { gone, refresh }) {
  const target = { uid: who.uid, key: m.key, name: who.name }, label = who.name;
  const box = (title, mark, about, ...tools) => el('section', { className: 'mb-panel' }, el('div', { className: 'mb-panel-head' }, el('h3', { textContent: title }), mark), note(about), tools.length ? el('div', { className: 'mb-tools' }, ...tools) : null);
  const act = (key, fn, cls, yes) => { const b = button(t(key), async () => await yes() && run(b, fn), `btn btn-sm ${cls}`); return b; };
  const title = t(m.away ? '탈퇴 회원 관리' : '관리자 조치');
  if (m.staff) return box(title, null, t('관리자 계정 안내'));
  if (!m.key) return box(title, null, t('기록이 없을 때'));
  const wipe = async () => { await store.sweep(target); };
  if (m.stop) {
    return box(title, null, t(m.away ? '블랙 등록됨' : '제한 중 안내'),
      act('제한 풀기', async () => { await store.unban(target); await refresh(); say('활동/제한을 푼 뒤'); }, 'btn-ghost', () => ask(`${label} · ${t('제한 풀기 확인')}`, t('제한 풀기'))),
      m.away ? null : act('모두 지우기', async () => { await wipe(); await refresh(true); say('활동/모두 지운 뒤'); }, 'btn-red', () => ask(`${label} · ${t('모두 지우기 확인')}`, text('버튼/삭제하기'), { title: t('모두 지우기'), danger: true })));
  }
  if (m.away) return box(title, null, t('탈퇴 회원 안내'), act('블랙 등록', async () => { await store.ban(target, 0); await refresh(); say('알림/이용을 제한한 뒤'); }, 'btn-red', () => ask(`${label} · ${t('블랙 확인')}`, t('블랙 등록'), { danger: true })));
  const days = el('select', { ariaLabel: text('칸 이름/제한 기간') }, ...BAN_DAYS.map((d) => el('option', { value: d, selected: d === 7, textContent: d ? `${d}일` : t('영구 제한') }))), all = el('input', { type: 'checkbox' });
  const ok = button(text('버튼/이용 제한'), async () => await ask(`${label} · ${days.selectedOptions[0].textContent}\n${text(all.checked ? '알림/제한하고 글 지우기 확인' : '알림/이용 제한 확인')}`, text('버튼/제한하기'), { title: text('버튼/이용 제한'), danger: true }) && run(ok, async () => {
    const also = all.checked;
    await store.ban(target, Number(days.value));
    if (also) await wipe();
    await refresh(also);
    say(also ? '알림/제한하고 글을 지운 뒤' : '알림/이용을 제한한 뒤');
  }), 'btn btn-sm btn-red');
  return box(title, pill(gone()), t('조치 안내'), days, el('label', { className: 'bd-check' }, all, el('span', { textContent: text('칸 이름/글 모두 지우기') })), ok);
}

/* 모든 사람의 숨긴 글과 삭제한 글 */
async function archive(who, stale) {
  const hidden = feed(async () => ({ items: await store.hidden() })), gone = paged((next) => store.gone(next ?? undefined));
  try { await Promise.all([hidden.load(), gone.load()]); } catch (e) { console.warn(e.code ?? e.message); if (!stale()) view.replaceChildren(el('p', { className: 'bd-empty', textContent: text('알림/불러오지 못했을 때') })); return; }
  if (stale()) return;
  const views = wipedViews(hidden, gone), board = stage(who, views, [['관리 묶음', ['hidden', 'gone']]], { boss: true, stale });
  view.replaceChildren(el('div', { className: 'me-card' }, el('div', { className: 'mb-banner' }, el('h2', { textContent: t('보관함 안내 제목') }), note(t('보관함 안내'))), ...board.nodes));
  board.start('hidden');
}

/* 아래 목록: 묶음 단추, 거르는 단추, 검색, 다섯 줄 목록 */
const kinds = [['글', (x) => x.col === 'posts'], ['댓글', (x) => x.col !== 'posts']];
const tagChips = (xs) => tags.filter((tag) => xs.some((x) => x.tag === tag)).map((tag) => [tag, (x) => x.tag === tag]);
const wipedViews = (hidden, gone) => ({
  hidden: { name: t('숨긴 글'), tone: 'is-warn', feed: hidden, has: (x) => !x.gone, chips: () => [...kinds.map(([k, f]) => [t(k), f]), null, [t('신고 숨김'), byReport], [t('관리자 숨김'), (x) => !byReport(x)]], about: t('숨긴 글 안내') },
  gone: { name: t('삭제한 글'), tone: 'is-danger', feed: gone, has: (x) => x.gone, chips: () => [...kinds.map(([k, f]) => [t(k), f]), null, ...['self', 'left', 'admin', 'post'].map((by) => [t(`삭제 ${by}`), (x) => x.goneBy === by])], about: t('삭제한 글 안내') },
});

function stage(who, views, groups, { boss, stale }) {
  let now, page = 1, test = null, query = '', drawing = {}, typing;
  const cnt = {}, tabs = {};
  for (const [id, v] of Object.entries(views)) {
    cnt[id] = el('span', { className: 'me-cnt', hidden: true });
    tabs[id] = button('', () => pick(id), `me-tab ${v.tone ?? ''}`);
    tabs[id].append(v.name, cnt[id]);
  }
  const count = (id, n) => { cnt[id].textContent = n; cnt[id].hidden = false; };
  const recount = () => { for (const [id, v] of Object.entries(views)) if (v.has) count(id, `${v.feed.items.filter(v.has).length}${v.feed.more ? '+' : ''}`); };
  const nav = el('nav', { className: 'me-nav' }, ...groups.map(([key, ids]) => el('div', { className: 'me-tabs', role: 'group', ariaLabel: t(key) }, el('span', { textContent: t(key), ariaHidden: 'true' }), ...ids.map((id) => tabs[id]))));
  const title = el('h2'), chips = el('div', { className: 'mb-chips', role: 'group', ariaLabel: t('세부 필터') }), about = el('p', { className: 'mb-strip' }), list = el('ul', { className: 'me-list mb-list' }), pager = el('div', { className: 'me-pager', role: 'group' });
  const find = el('input', { type: 'search', placeholder: t('찾기'), ariaLabel: t('찾기'), autocomplete: 'off' });
  find.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { query = find.value.trim().toLowerCase(); go(1); }, 300); };
  const hits = () => { const { feed: f, has = () => true } = views[now]; return f.items.filter((x) => has(x) && (!test || test(x)) && (!query || `${x.title ?? ''} ${x.body} ${who.archive ? x.name : ''}`.toLowerCase().includes(query))); };

  // 보일 줄이 모자라면 더 불러옵니다. 찾는 글이 드물어도 한 번에 LOADS묶음까지만 읽습니다.
  async function go(to) {
    const mine = drawing = {}, f = views[now].feed, kept = now;
    try { for (let i = 0; i < LOADS && f.more && hits().length < to * PAGE; i++) { await f.load(); if (mine !== drawing || stale()) return; } } catch (e) {
      console.warn(e.code ?? e.message);
      if (mine === drawing) list.replaceChildren(el('li', { className: 'bd-empty', textContent: text('알림/불러오지 못했을 때') }));
      return;
    }
    if (kept !== now) return;
    const xs = hits(), pages = Math.max(1, Math.ceil(xs.length / PAGE)), from = Math.max(0, Math.min(to - 3, pages - 5));
    page = Math.min(to, pages);
    recount();
    drawChips();
    list.replaceChildren(...(xs.length ? xs.slice((page - 1) * PAGE, page * PAGE).map((x, i) => row(x, !i)) : [el('li', { className: 'bd-empty', textContent: t(f.more ? '더 찾을 수 있을 때' : test || query ? '찾지 못했을 때' : '없을 때') })]));
    pager.hidden = pages < 2 && !f.more;
    const step = (label, n, props = {}) => { const b = Object.assign(button(label, async () => { b.disabled = true; await go(n); (pager.querySelector('[aria-current]') ?? list).focus?.({ preventScroll: true }); }, ''), props); return b; };
    pager.replaceChildren(step(text('회원/이전 쪽'), page - 1, { disabled: page === 1 }),
      ...Array.from({ length: Math.min(5, pages) }, (_, i) => { const n = from + i + 1, b = step(String(n), n, { ariaLabel: `${n}쪽` }); if (n === page) b.setAttribute('aria-current', 'page'); if (Math.abs(n - page) > 1) b.className = 'is-far'; return b; }),
      step(text('회원/다음 쪽'), page + 1, { disabled: page === pages && !f.more }));
  }
  let chip = '';
  function drawChips() {
    const { feed: f, has = () => true, chips: make } = views[now], xs = make(f.items.filter(has));
    const one = (label, fn) => { const b = button(label, () => { chip = fn ? label : ''; test = fn; go(1); }, 'mb-chip'); b.setAttribute('aria-pressed', String(chip === (fn ? label : ''))); return b; };
    chips.replaceChildren(...(xs.length ? [one(t('전체'), null), ...xs.map((x) => (x ? one(...x) : el('span', { className: 'cb-tag-div', ariaHidden: 'true' })))] : []));
  }
  const pick = (id) => {
    now = id;
    test = null;
    chip = query = find.value = '';
    clearTimeout(typing);
    Object.entries(tabs).forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === id)));
    keepTab(who, id);
    title.textContent = views[id].name;
    about.textContent = views[id].about;
    about.className = `mb-strip ${views[id].tone === 'is-warn' ? 'is-warn' : ''}`;
    list.replaceChildren(el('li', { className: 'bd-empty', textContent: text('알림/불러오는 중') }));
    pager.hidden = true;
    return go(1);
  };

  // 한 줄. 누르면 내용과 단추가 펼쳐집니다. 사진은 펼칠 때 불러옵니다.
  const row = (x, first) => {
    const post = x.col === 'posts', off = x.hidden || x.gone, origin = post ? x.id : x.title && x.parent;
    const tagOf = (label, cls = '') => el('span', { className: `cb-tag ${cls}`, textContent: label });
    const marks = x.gone ? [tagOf(t(post ? '글' : '댓글')), pill(t(`삭제 ${x.goneBy}`), 'is-danger'), pill(`D-${Math.max(0, Math.ceil((x.goneAt.getTime() + KEEP * DAY - Date.now()) / DAY))}`)]
      : x.hidden ? [tagOf(t(post ? '글' : '댓글')), pill(byReport(x) ? `${t('신고')} ${x.reports}건 ${t('신고 수')}` : t('관리자 숨김'), 'is-warn')]
        : post ? [x.pin ? tagOf(t('고정'), 'is-pin') : null, x.tag ? tagOf(x.tag) : null] : [tagOf(t('댓글'))];
    const nums = post && !off ? el('span', { className: 'cb-nums' }) : null;
    const drawNums = (n) => nums.replaceChildren(...[['heart', '버튼/좋아요', x.likes], ['talk', '칸 이름/댓글', n]].flatMap(([name, key, v]) => (v ? [el('span', {}, el('span', { className: `bd-ico is-${name}`, ariaHidden: 'true' }), el('span', { className: 'bd-sr', textContent: text(key) }), String(v))] : [])));
    if (nums) { drawNums(0); (file ?? store).count(x.id).then(drawNums, () => {}); } // 댓글 수는 홈페이지 파일에서 셉니다.
    const body = el('div', { className: 'mb-body' }), box = el('details', { className: `mb-item${x.gone ? ' is-gone' : x.hidden ? ' is-off' : ''}` },
      el('summary', {}, who.archive ? el('a', { className: 'mb-who', href: memberUrl(x), textContent: x.name }) : null, ...marks.filter(Boolean), el('span', { className: 'mb-title', textContent: post ? x.title : x.body }),
        post ? null : el('span', { className: 'mb-sub', textContent: `${t('원글')}: ${x.title || t('볼 수 없는 글')}` }), nums, el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })), body);
    box.addEventListener('toggle', () => { if (box.open && !body.children.length) body.append(...inside(x, { post, off, origin })); });
    box.open = first;
    return el('li', {}, box);
  };
  const inside = (x, { post, off, origin }) => {
    const strip = off && el('p', { className: 'mb-meta' }, el('strong', { textContent: x.gone ? t(`삭제 ${x.goneBy}`) : t('숨김 상태') }), x.gone
      ? ` · ${t('삭제한 때')} ${fmt.format(x.goneAt)} · ${dayOnly.format(x.goneAt.getTime() + KEEP * DAY)} ${t('지울 날')}`
      : ` · ${byReport(x) ? `${t('신고')} ${x.reports}건 ${t('신고 수')}` : t('관리자 숨김')} · ${t('쓴 때')} ${fmt.format(x.at)}`);
    const { spots, photos } = photoSpots(), said = post ? null : splitGifs(x.body);
    const words = post ? inOrder(withPhotos([{ text: x.body }], x.photos), { photos }) : [said.text ? el('p', { textContent: said.text }) : null, ...said.gifs.map(gifBox)].filter(Boolean);
    // 누구나 보는 글의 사진은 홈페이지 파일에서, 숨긴 글의 사진은 관리자만 볼 수 있어 저장소에서 읽습니다.
    if (spots.length) drawPhotos(spots, () => (off || !live ? store.photos(x) : live.photos(x).catch((e) => { if (boss) return store.photos(x); throw e; }))).catch((e) => console.warn(e.code ?? e.message));
    const link = origin && !off ? el('a', { className: `btn btn-sm ${boss ? 'btn-ghost' : 'btn-accent'}`, href: `community.html?post=${origin}`, textContent: t(boss ? '원글 열기' : '원글 보기'), ...(boss && { target: '_blank', rel: 'noopener' }) }) : null;
    const [left, right] = boss ? tools(x, { post, off }) : [[], []];
    return [strip || null, post ? null : el('p', { className: 'mb-origin' }, `${t('원글')}: `, el('strong', { textContent: x.title || t('볼 수 없는 글') })), el('div', { className: 'mb-text' }, ...words),
      el('div', { className: 'mb-acts' }, el('div', {}, link, ...left), el('div', {}, post && !off ? iconAction('share', text('버튼/공유'), () => share(x)) : null, ...right))].filter(Boolean);
  };
  // 관리자 단추. 글이 다른 목록으로 옮겨 가는 일은 처음부터 다시 읽고, 말머리와 고정은 이 줄만 다시 그립니다.
  const tools = (x, { post, off }) => {
    const act = (label, fn, after, { cls = 'btn btn-sm btn-ghost', why, fail, danger, ico } = {}) => {
      const press = async (b) => (!why || await ask(text(why), label, { danger })) && run(b, async () => { await fn(); if (!stale()) await show(); say(after); }, fail);
      const b = ico ? iconAction(ico, label, () => press(b), cls) : button(label, () => press(b), cls);
      return b;
    };
    const bin = (props) => act(ico(props), () => store.remove(x), '알림/삭제한 뒤', { why: post ? '알림/삭제 확인' : '알림/댓글 삭제 확인', danger: true, ...props }), ico = (p) => (p.ico ? text('버튼/삭제') : t('삭제'));
    const erase = () => act(text('버튼/완전히 지우기'), () => store.erase(x), '알림/완전히 지운 뒤', { cls: 'btn btn-sm btn-red', why: '알림/완전히 지우기 확인', danger: true });
    if (x.gone) {
      const why = { left: '탈퇴 글 되살리기', post: '함께 되살리기' }[x.goneBy];
      return [[why ? el('span', { className: 'mb-lock', textContent: t(why) }) : act(text('버튼/되살리기'), () => store.revive(x), '알림/되살린 뒤', { cls: 'btn btn-sm btn-accent', why: '알림/되살리기 확인', fail: '알림/되살리지 못했을 때' })], [erase()]];
    }
    if (off) return [[act(text('버튼/다시 보이기'), () => store.restore(x), '알림/다시 보인 뒤', { cls: 'btn btn-sm btn-accent' }), bin({})], [erase()]];
    const hide = act(text('버튼/숨기기'), () => store.hide(x), '알림/숨긴 뒤', { why: '알림/숨기기 확인' }), del = bin({ ico: 'del', cls: 'is-danger' });
    if (!post || (x.board ?? 'user') !== 'user') return [[], [hide, del]];
    const tag = el('select', { ariaLabel: text('칸 이름/말머리') }, ...tags.map((v) => el('option', { textContent: v, selected: v === x.tag })));
    const retag = button(text('버튼/말머리 바꾸기'), () => run(retag, async () => { await store.retag(x, tag.value); x.tag = tag.value; await go(page); say('알림/말머리를 바꾼 뒤'); }));
    const pin = iconAction('pin', text(x.pin ? '버튼/고정 풀기' : '버튼/고정하기'), () => run(pin, async () => {
      if (!x.pin && (await (live ?? store).pins('user')).length >= MAX_PINS) return say('알림/고정한 글이 너무 많을 때');
      await store.pin(x, !x.pin);
      x.pin = !x.pin;
      await go(page);
      return say(x.pin ? '알림/고정한 뒤' : '알림/고정을 푼 뒤');
    }), x.pin ? 'is-on' : '');
    return [[el('span', { className: 'mb-retag' }, tag, retag)], [pin, hide, del]];
  };

  return {
    count,
    start: (id) => { recount(); return pick(views[who.tab] ? who.tab : id); },
    nodes: [nav, el('section', { className: 'me-stage' }, el('div', { className: 'mb-head' }, title, pill(t(boss ? '관리자 권한' : '공개 내역'), boss ? 'is-accent' : '')), el('div', { className: 'mb-bar' }, chips, find), about, list, pager)],
  };
}

addEventListener('hashchange', show);
let ready = false;
const once = () => { if (!ready) { ready = true; show(); } };
watch(() => { ready = true; show(); });
// 전에 로그인한 기기면 로그인을 확인한 뒤에 그립니다. 오래 걸리면 홈페이지 파일을 먼저 보입니다.
if (config && !flag()) once();
else { view.replaceChildren(el('p', { className: 'bd-empty', textContent: text('알림/불러오는 중') })); if (config) setTimeout(once, 5000); open().catch(once); }
