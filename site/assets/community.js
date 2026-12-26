// 커뮤니티: 공지 넘기기, 목록 거르기, 글쓰기.
// 구글 로그인 게시판을 열면 사용자 게시판(user, 회원 글과 운영자 글), 유튜브 커뮤니티(channel, 유튜브 글), 아티스트 소식(news)을 단추로 바꿔 봅니다(board.js). 열기 전에는 유튜브 글만 나오고, 글을 복사해 YouTube에 붙여 넣게 합니다.
import { el } from './ui.js';
import { day, finds, forget } from './find.js';
export { day, el };
const $ = (s) => document.querySelector(s);
const { community: TXT = {}, board: BOARD } = JSON.parse($('#page-text')?.textContent ?? '{}');
export const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const boardOn = !!BOARD && (!!BOARD.config || local);
const PAGE = 5;
const listEl = $('.cb-list'), empty = $('#cb-empty'), moreBtn = $('#cb-more'), pages = $('#cb-pages'), footEl = $('#cb-foot');
const chips = [...document.querySelectorAll('#cb-tags button[data-tag]')];
const tabs = [...document.querySelectorAll('#cb-tabs button')], HASH = { user: '', news: '#news', channel: '#youtube' };
const groups = { channel: [...document.querySelectorAll('.cb-row')], user: [], news: [] };
const fromHash = () => Object.keys(HASH).find((k) => HASH[k] === location.hash) ?? 'user';
let rows = groups.channel, tag = '', page = 1;
const videoNo = new URLSearchParams(location.search).get('video');
// 글 하나만 여는 주소: community.html?post=글번호
export const postNo = new URLSearchParams(location.search).get('post')?.match(/^[0-9]{13}[A-Za-z0-9]{8}$/)?.[0] ?? '';
// 지금 보는 게시판. 사용자 게시판이 먼저이고, 주소 끝이 #youtube이면 유튜브 커뮤니티를, #news이면 아티스트 소식을 엽니다.
// shown은 목록을 그린 뒤 지금 보이는 줄로 부릅니다.
export const board = { now: !boardOn ? 'channel' : videoNo || postNo ? 'user' : fromHash(), onchange: null, shown: null, signed: false, hiddenMode: false, onExitHidden: null };
// 저장소에서 불러오는 게시판. next는 다음 묶음을 불러오는 함수, oldest는 지금까지 불러온 가장 오래된 글의 시각입니다.
// older는 아직 불러오지 않은 글이 있는지, find는 검색할 글 전부(all)를 불러오는 함수(all은 부르기 전 null, 부르는 중 'wait', 못 불렀으면 false. 다 담지 못했으면 cut), row는 그 글의 줄을 만드는 함수, found는 만들어 둔 줄(글 번호 → 줄)입니다(board.js).
const makeFeed = (none) => ({ next: null, oldest: '', none, posts: [], pinned: [], hots: [], older: false, all: null, find: null, row: null, found: new Map() });
export const feeds = { user: makeFeed('알림/글이 없을 때'), news: makeFeed('알림/소식이 없을 때') };

// 게시판 글 한 줄. 유튜브 글의 모양은 scripts/pages.mjs의 postRow가 만들고, 둘은 같은 모양입니다. key는 순서를 정하는 날짜, at은 날짜에 마우스를 올리면 나오는 시각, edited는 고친 글의 표시입니다.
export function makeRow({ key, id, tag: name, title, who, date, body, pics, thumb, pin, nums, at, edited }) {
  const picture = (src) => el('img', { className: 'cb-thumb', src, alt: pics ?? '', width: 56, height: 56 });
  const dl = el('details', {},
    el('summary', {},
      name ? el('span', { className: 'cb-tag', textContent: name }) : null,
      el('span', { className: 'cb-title' }, pin ? el('span', { className: 'cb-pin', textContent: pin }) : null, title),
      thumb ? picture(thumb) : pics ? el('span', { className: 'cb-pics', textContent: pics }) : null,
      el('span', { className: 'cb-meta' }, el('span', { className: 'cb-who' }, ...[who].flat()), el('time', { dateTime: date, textContent: day(date), title: at ?? '' }), edited ? el('span', { className: 'cb-edited', textContent: edited }) : null, nums ?? null)),
    el('div', { className: 'cb-body' }, ...body.filter(Boolean)));
  const row = el('div', { className: 'cb-row' }, dl);
  Object.assign(row.dataset, { key, id, tag: name });
  if (pin) row.classList.add('is-pin');
  row.picture = (src) => { if (!row.querySelector('.cb-thumb')) row.querySelector('.cb-meta').before(picture(src)); };
  return row;
}

// 긴 글은 앞부분만 보이고 "더보기"로 펼칩니다. 처음부터 접어 두었다가(board.css의 .is-fold), 짧은 글이면 풀어 줍니다.
listEl.classList.add('is-fold');
listEl.addEventListener('toggle', ({ target: box }) => {
  // 글에 영상이 있으면 영상의 위와 아래 글을 따로 접습니다(board.js의 .bd-flow).
  if (box.open) box.querySelectorAll(':scope > .cb-body > p:first-of-type:not(.bd-src), :scope > .cb-body > .bd-flow > p').forEach((text) => fold(text, box));
}, true);
function fold(text, box) {
  if (text.hidden || text.dataset.fold) return;
  text.dataset.fold = 'on';
  // 조금만 넘치면 단추를 두지 않고 그냥 다 보입니다.
  if (text.scrollHeight <= text.clientHeight * 1.25) { text.classList.add('is-full'); return; }
  const more = el('button', { type: 'button', className: 'btn btn-ghost btn-sm cb-fold', textContent: TXT.more, ariaExpanded: 'false', onclick: () => {
    const open = text.classList.toggle('is-full');
    more.textContent = open ? TXT.less : TXT.more;
    more.ariaExpanded = String(open);
    const top = text.parentElement.matches('.bd-flow') ? text : box;
    if (!open && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' }); // 접으면 글의 처음으로 돌아갑니다.
  } });
  text.after(more);
}

export function draw() {
  if (board.hiddenMode) {
    listEl.hidden = empty.hidden = moreBtn.hidden = true;
    if (footEl) footEl.hidden = true;
    board.shown?.([], false);
    return;
  }
  listEl.hidden = false;
  if (footEl) footEl.hidden = !!postNo;
  const q = $('#cb-q').value.trim().toLowerCase(), feed = feeds[board.now], mine = !!feed;
  const hit = rows.filter((r) => (!tag || r.dataset.tag === tag) && (!q || (r.post ? finds(r.post, q) : r.textContent.toLowerCase().includes(q))));
  // 거를 때는 아직 불러오지 않은 글도 검색용 목록에서 찾습니다. 줄은 보이는 것만 만듭니다.
  const wide = mine && !!(tag || q) && feed.older && !!feed.find;
  if (wide && feed.all === null) feed.find();
  // 목록에 다 담지 못했거나, 목록이 늦어 지금까지 불러온 글과 이어지지 않으면 "글 더 보기"를 함께 둡니다.
  const gap = wide && Array.isArray(feed.all) && (feed.cut || !feed.all.length || feed.all[0].id > feed.last);
  if (wide && Array.isArray(feed.all)) { const ids = new Set(rows.map((r) => r.dataset.id)); hit.push(...feed.all.filter((x) => x.id > feed.last && !ids.has(x.id) && finds(x, q, tag))); }
  const last = Math.max(1, Math.ceil(hit.length / PAGE));
  page = Math.min(page, last);
  const now = hit.slice((page - 1) * PAGE, page * PAGE).map((x) => (x instanceof Node ? x : feed.row(x)));
  rows.forEach((r) => { r.hidden = !now.includes(r); });
  const more = now.filter((r) => !rows.includes(r)), had = [...listEl.children].slice(rows.length);
  if (more.length !== had.length || more.some((r, i) => r !== had[i])) { had.forEach((r) => r.remove()); more.forEach(guard); listEl.append(...more); }
  // 이 쪽에 들어갈 글이 더 있으면 불러옵니다. 거르는 중에는 전부 뒤지지 않도록 단추로 묻습니다.
  const wants = mine && !!feed.next && page === last;
  moreBtn.hidden = !(wants && (tag || q) && (!wide || feed.all === false || gap));
  if (mine && feed.next && !tag && !q && (now.length < PAGE || now.at(-1).dataset.key <= feed.oldest)) feed.next();
  empty.hidden = hit.length > 0 || (mine && !!feed.failed);
  empty.textContent = wide && feed.all === 'wait' ? BOARD.t['알림/불러오는 중'] : rows.length || !mine ? TXT.none : BOARD.t[feed.ready ? feed.none : '알림/불러오는 중'];
  const fail = $('#board-fail');
  if (fail) fail.hidden = !mine || !feed.failed;
  const saved = $('#board-saved');
  if (saved) saved.hidden = !mine || !feed.saved;
  pages.hidden = last < 2;
  const button = (label, to, props = {}) => el('button', { type: 'button', textContent: label, onclick: () => turn(to), ...props });
  // 번호는 지금 쪽을 가운데 두고 5개까지 보입니다.
  const from = Math.max(0, Math.min(page - 3, last - 5));
  const nums = Array.from({ length: Math.min(5, last) }, (_, k) => {
    const i = from + k;
    const b = button(String(i + 1), i + 1, { ariaLabel: `${i + 1}쪽` });
    if (i + 1 === page) b.setAttribute('aria-current', 'page');
    return b;
  });
  board.shown?.(mine ? now : [], board.now === 'user' && page === 1 && !tag && !q, !!q);
  pages.replaceChildren(button(pages.dataset.prev, page - 1, { disabled: page === 1 }), ...nums, button(pages.dataset.next, page + 1, { disabled: page === last }));
}
// 쪽을 넘기면 펼친 글을 접고 목록의 첫 글로 갑니다.
function turn(to) {
  page = to;
  const each = () => [...listEl.children];
  each().forEach((r) => { r.firstElementChild.open = false; });
  draw();
  each().find((r) => !r.hidden)?.querySelector('summary').focus({ preventScroll: true });
  $('.cb-bar').scrollIntoView({ block: 'start' });
}
// 목록에 있는 글을 찾아 그 쪽으로 넘기고 펼칩니다.
export function reveal(id) {
  reset();
  const i = rows.findIndex((r) => r.dataset.id === id);
  if (i < 0) { location.assign(`${location.pathname}?post=${id}`); return; } // 아직 불러오지 않은 글
  page = Math.floor(i / PAGE) + 1;
  draw();
  rows[i].firstElementChild.open = true;
  rows[i].scrollIntoView({ block: 'start' });
  rows[i].querySelector('summary').focus({ preventScroll: true });
}
// 유튜브에서 지운 사진은 깨진 그림 대신 숨깁니다.
const guard = (root) => root.querySelectorAll('img').forEach((i) => { i.onerror = () => i.remove(); if (i.complete && !i.naturalWidth && i.currentSrc) i.remove(); });
const press = () => chips.forEach((x) => x.setAttribute('aria-pressed', String(!board.hiddenMode && x.dataset.tag === tag)));
export function setHiddenMode(on) {
  board.hiddenMode = !!on;
  if (on) openPanel(false);
  press();
  draw();
}
const reset = () => { page = 1; tag = ''; $('#cb-q').value = ''; press(); };
// 게시판의 글을 바꿔 넣고, 지금 보는 게시판이면 다시 그립니다.
export function put(name, nodes, { first = false } = {}) {
  groups[name] = nodes;
  if (board.now !== name) return;
  if (first) reset();
  arrange();
}
function arrange() {
  rows = groups[board.now];
  forget();
  listEl.replaceChildren(...rows);
  guard(listEl);
  // 아직 불러오지 않은 글이 있으면 그 글에만 있는 말머리도 고를 수 있게 모두 보입니다.
  chips.forEach((b) => { b.hidden = !!b.dataset.tag && !feeds[board.now]?.older && !rows.some((r) => r.dataset.tag === b.dataset.tag); });
  draw();
}
export const showTabs = () => {
  tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === board.now)));
  document.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !boardOn || x.dataset.for !== board.now || (board.signed && 'guide' in x.dataset); });
};
export function openBoard(name) {
  board.now = name;
  if (board.hiddenMode) { board.hiddenMode = false; board.onExitHidden?.(); }
  history.replaceState(null, '', location.pathname + HASH[name]);
  openPanel(false);
  showTabs();
  reset();
  arrange();
  board.onchange?.();
}
// 메뉴에서 같은 화면의 다른 게시판을 눌렀을 때
addEventListener('hashchange', () => { const name = fromHash(); if (boardOn && !postNo && [...Object.values(HASH), '#talk'].includes(location.hash) && name !== board.now) openBoard(name); });
tabs.forEach((b) => { b.onclick = () => { if (b.dataset.tab !== board.now) openBoard(b.dataset.tab); }; });
guard(listEl);
$('#cb-q').oninput = () => { page = 1; draw(); };
chips.forEach((b) => { b.onclick = () => { if (board.hiddenMode) { board.hiddenMode = false; board.onExitHidden?.(); } tag = b.dataset.tag; page = 1; press(); draw(); }; });
moreBtn.onclick = () => feeds[board.now]?.next?.();
delete listEl.dataset.wait;
if (boardOn) { showTabs(); arrange(); } else draw();

// 공지: 손가락이나 마우스로 밀거나 양 옆 화살표로 넘깁니다. 끄는 동작은 drag.js가 합니다.
const track = $('#nt-track');
if (track) {
  const prev = $('#nt-prev'), next = $('#nt-next'), count = $('#nt-count');
  const total = track.children.length;
  const at = () => Math.round(track.scrollLeft / track.clientWidth);
  const show = () => {
    const i = at();
    count.textContent = `${i + 1} / ${total}`;
    prev.disabled = i === 0;
    next.disabled = i === total - 1;
  };
  const go = (step) => track.scrollTo({ left: (at() + step) * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  prev.onclick = () => go(-1);
  next.onclick = () => go(1);
  if (total > 1) {
    prev.hidden = next.hidden = count.hidden = false;
    track.addEventListener('scroll', show, { passive: true });
    show();
  }
  const dlg = $('#nt-dlg');
  track.querySelectorAll('.nt-card').forEach((b) => { b.onclick = () => { $('#nt-full').replaceChildren(b.nextElementSibling.content.cloneNode(true)); dlg.showModal(); }; });
  $('#nt-close').onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
}

// 가사를 왜 다 올리면 안 되는지 설명하는 창. 운영 규칙과 글쓰기 화면의 링크가 함께 엽니다.
const why = $('#lyrics-why');
if (why) {
  document.addEventListener('click', (e) => { if (e.target.closest?.('a[href="#lyrics-why"]')) { e.preventDefault(); why.showModal(); why.querySelector('.dlg-body').scrollTop = 0; } });
  why.querySelector('.nav-btn').onclick = () => why.close();
  why.onclick = (e) => { if (e.target === why) why.close(); };
}

// 글쓰기 단추는 게시판을 열었으면 게시판 글쓰기를, 아니면 복사용 글쓰기를 펼칩니다.
const form = $('#cb-form'), write = $('#cb-write'), out = $('#cb-out'), go = $('#cb-go');
const panel = boardOn ? $('#board') : form;
export const focusIn = () => panel.querySelector(boardOn ? '#board-view :is(input, textarea, select)' : '#cb-body')?.focus({ preventScroll: true });
export function openPanel(on = true) {
  if (on && board.hiddenMode) { board.hiddenMode = false; board.onExitHidden?.(); press(); draw(); }
  panel.hidden = !on;
  write.setAttribute('aria-expanded', String(on));
  if (write.dataset.openLabel) {
    write.textContent = on ? write.dataset.closeLabel : write.dataset.openLabel;
    write.classList.toggle('btn-accent', !on);
    write.classList.toggle('btn-ghost', on);
  }
  if (!on) return;
  focusIn();
  panel.scrollIntoView({ block: 'nearest' });
}
write.setAttribute('aria-controls', panel.id);
write.onclick = () => openPanel(panel.hidden);

// 영상 창에서 "이 영상으로 글쓰기"를 누르면 community.html?video=영상번호로 들어옵니다. 제목은 영상 목록에서 찾습니다.
export const topic = { video: null, clear: null, changed: null };
let videos;
export const findVideo = (id) => (videos ??= fetch('data/videos.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => d.videos)).then((xs) => xs.find((x) => x.id === id) ?? null).catch(() => null);
const topicBox = $('#cb-topic');
topic.clear = () => { topic.video = null; topicBox.hidden = true; history.replaceState(null, '', location.pathname + (boardOn ? HASH[board.now] : '')); topic.changed?.(); };
if (/^[\w-]{11}$/.test(videoNo ?? '')) {
  const found = await findVideo(videoNo);
  if (found) {
    topic.video = found;
    $('#cb-topic-title').textContent = found.title;
    $('#cb-topic-img').src = `https://i.ytimg.com/vi/${found.id}/mqdefault.jpg`;
    topicBox.hidden = false;
  }
  if (boardOn) panel.prepend(topicBox);
  panel.hidden = false;
  write.setAttribute('aria-expanded', 'true');
  // 부드럽게 움직이는 도중에 화면 길이가 바뀌면 위치가 어긋나므로 바로 이동합니다.
  const show = () => { panel.scrollIntoView({ block: 'start', behavior: 'instant' }); focusIn(); };
  if (document.readyState === 'complete') show(); else addEventListener('load', () => setTimeout(show));
}
$('#cb-topic-off').onclick = () => { topic.clear(); go.hidden = true; out.textContent = ''; focusIn(); };

// 게시판을 열기 전: YouTube에는 방문자 글을 대신 올리는 공식 기능이 없어, 글을 복사하고 커뮤니티를 여는 것까지 한 번에 합니다.
// 고치면 다시 복사해야 하므로 다시 열기 단추를 숨깁니다.
form.oninput = () => { go.hidden = true; out.textContent = ''; };
form.onsubmit = async (e) => {
  e.preventDefault();
  const body = $('#cb-body'), v = topic.video;
  if (!body.value.trim()) return;
  const text = `[${$('#cb-tag').value}] ${body.value.trim()}${v ? `\n\n${v.title}\nhttps://youtu.be/${v.id}` : ''}`;
  try {
    await navigator.clipboard.writeText(text);
    // 복사가 끝난 뒤에 열어야 새 창으로 넘어가면서 복사가 취소되지 않습니다.
    const tab = window.open(go.href, '_blank');
    if (tab) tab.opener = null;
    out.textContent = tab ? TXT.copied : TXT.blocked;
  } catch {
    // 복사를 막아 둔 브라우저: 말머리를 붙인 글을 선택해 두어 직접 복사하게 합니다.
    body.value = text;
    body.select();
    out.textContent = TXT.copyFailed;
  }
  go.hidden = false;
  if (out.textContent === TXT.blocked) go.focus();
};
