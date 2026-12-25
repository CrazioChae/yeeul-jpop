// 커뮤니티: 공지 넘기기, 목록 거르기, 글쓰기.
// 구글 로그인 게시판을 열면 채널주 게시판(운영자 글과 유튜브 글)과 이용자 게시판을 단추로 바꿔 봅니다(board.js). 열기 전에는 유튜브 글만 나오고, 글을 복사해 YouTube에 붙여 넣게 합니다.
import { photo } from './yt-post.js';
const $ = (s) => document.querySelector(s);
const { community: TXT = {}, board: BOARD } = JSON.parse($('#page-text')?.textContent ?? '{}');
export const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const boardOn = !!BOARD && (!!BOARD.config || local);
const PAGE = 5;
const listEl = $('.cb-list'), empty = $('#cb-empty'), moreBtn = $('#cb-more'), pages = $('#cb-pages');
const chips = [...document.querySelectorAll('#cb-tags button')];
const tabs = [...document.querySelectorAll('#cb-tabs button')], FREE = '#free';
const groups = { page: [...document.querySelectorAll('.cb-row')], youtube: [], channel: [], user: [] };
let rows = groups.page, tag = '', page = 1;
const videoNo = new URLSearchParams(location.search).get('video');
// 지금 보는 게시판. 영상으로 글을 쓰러 왔거나 주소 끝이 #free이면 이용자 게시판을 엽니다.
export const board = { now: boardOn && (videoNo || location.hash === FREE) ? 'user' : 'channel', onchange: null };
// 게시판마다 아직 불러오지 않은 글. next는 다음 묶음을 불러오는 함수, oldest는 지금까지 불러온 가장 오래된 글의 시각입니다.
export const feeds = { channel: { next: null, oldest: '' }, user: { next: null, oldest: '' } };

export function el(name, props = {}, ...kids) {
  const n = Object.assign(document.createElement(name), props);
  n.append(...kids.filter((k) => k != null));
  return n;
}
export const day = (d) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일').replace(/^(\d+)-0?(\d+)$/, '$1년 $2월').replace(/^\d+$/, '$&년');

// 목록의 한 줄. 모양은 scripts/pages.mjs의 postRow와 같습니다. key는 순서를 정하는 날짜입니다.
export function makeRow({ key, id, tag: name, title, who, date, image, link, body }) {
  const dl = el('details', {},
    el('summary', {},
      name ? el('span', { className: 'cb-tag', textContent: name }) : null,
      el('span', { className: 'cb-title', textContent: title }),
      image ? el('img', { className: 'cb-thumb', src: image, alt: '', width: 56, height: 56, loading: 'lazy', referrerPolicy: 'no-referrer' }) : null,
      el('span', { className: 'cb-meta' }, el('span', { className: 'cb-who' }, ...[who].flat()), el('time', { dateTime: date, textContent: day(date) }))),
    el('div', { className: 'cb-body' }, ...body));
  const row = el('div', { className: 'cb-row' }, dl, link ? el('a', { className: 'btn btn-ghost btn-sm cb-link', href: link, target: '_blank', rel: 'noopener', textContent: TXT.go, ariaLabel: `${title} ${TXT.go}` }) : null);
  Object.assign(row.dataset, { key, id, tag: name });
  return row;
}
export const youtubeRow = (x) => {
  const first = x.text.split('\n')[0], title = first.length > 60 ? `${first.slice(0, 60)}…` : first;
  return makeRow({
    key: x.date, id: x.id, tag: x.tag, title: title || TXT.photo, who: TXT.source, date: x.date, image: x.image && photo(x.image, 's160-c'), link: `https://www.youtube.com/post/${x.id}`,
    body: [x.text ? el('p', { textContent: x.text }) : null, x.image ? el('img', { src: photo(x.image, 's1000'), alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : null],
  });
};

function draw() {
  const q = $('#cb-q').value.trim().toLowerCase(), feed = feeds[board.now];
  const hit = rows.filter((r) => (!tag || r.dataset.tag === tag) && (!q || r.textContent.toLowerCase().includes(q)));
  const last = Math.max(1, Math.ceil(hit.length / PAGE));
  page = Math.min(page, last);
  const now = hit.slice((page - 1) * PAGE, page * PAGE);
  rows.forEach((r) => { r.hidden = !now.includes(r); });
  // 이 쪽에 들어갈 글이 더 있으면 불러옵니다. 거르는 중에는 전부 뒤지지 않도록 단추로 묻습니다.
  const wants = !!feed.next && page === last;
  moreBtn.hidden = !(wants && (tag || q));
  if (feed.next && !tag && !q && (now.length < PAGE || now.at(-1).dataset.key <= feed.oldest)) feed.next();
  empty.hidden = hit.length > 0 || !!feed.failed;
  empty.textContent = rows.length || board.now === 'channel' ? TXT.none : BOARD.t[feed.ready ? '알림/글이 없을 때' : '알림/불러오는 중'];
  const fail = $('#board-fail');
  if (fail) fail.hidden = !feed.failed;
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
  pages.replaceChildren(button(pages.dataset.prev, page - 1, { disabled: page === 1 }), ...nums, button(pages.dataset.next, page + 1, { disabled: page === last }));
}
// 쪽을 넘기면 펼친 글을 접고 목록의 첫 글로 갑니다.
function turn(to) {
  page = to;
  rows.forEach((r) => { r.firstElementChild.open = false; });
  draw();
  rows.find((r) => !r.hidden)?.querySelector('summary').focus({ preventScroll: true });
  $('.cb-bar').scrollIntoView({ block: 'start' });
}
// 유튜브에서 지운 사진은 깨진 그림 대신 숨깁니다.
const guard = (root) => root.querySelectorAll('img').forEach((i) => { i.onerror = () => i.remove(); if (i.complete && !i.naturalWidth && i.currentSrc) i.remove(); });
const press = () => chips.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tag === tag)));
const reset = () => { page = 1; tag = ''; $('#cb-q').value = ''; press(); };
// 한 묶음을 바꿔 넣고 지금 보는 게시판을 다시 그립니다.
export function put(kind, nodes, { first = false } = {}) {
  groups[kind] = nodes;
  if (first) reset();
  arrange();
}
// 채널주 게시판은 운영자 글과 유튜브 글을 날짜순으로 섞습니다.
function arrange() {
  const seen = new Set(groups.youtube.map((r) => r.dataset.id));
  const next = board.now === 'user' ? [...groups.user] : [...groups.channel, ...groups.youtube, ...groups.page.filter((r) => !seen.has(r.dataset.id))];
  if (groups.channel.length || groups.youtube.length) next.sort((a, b) => (a.dataset.key < b.dataset.key ? 1 : a.dataset.key > b.dataset.key ? -1 : 0));
  rows = next;
  listEl.replaceChildren(...rows);
  guard(listEl);
  chips.forEach((b) => { b.hidden = !!b.dataset.tag && !rows.some((r) => r.dataset.tag === b.dataset.tag); });
  draw();
}
const showTabs = () => {
  tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === board.now)));
  document.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !boardOn || x.dataset.for !== board.now; });
};
export function openBoard(name) {
  board.now = name;
  history.replaceState(null, '', location.pathname + (name === 'user' ? FREE : ''));
  openPanel(false);
  showTabs();
  reset();
  arrange();
  board.onchange?.();
}
tabs.forEach((b) => { b.onclick = () => { if (b.dataset.tab !== board.now) openBoard(b.dataset.tab); }; });
guard(listEl);
$('#cb-q').oninput = () => { page = 1; draw(); };
chips.forEach((b) => { b.onclick = () => { tag = b.dataset.tag; page = 1; press(); draw(); }; });
moreBtn.onclick = () => feeds[board.now].next?.();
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

// 글쓰기 단추는 게시판을 열었으면 게시판 글쓰기를, 아니면 복사용 글쓰기를 펼칩니다.
const form = $('#cb-form'), write = $('#cb-write'), out = $('#cb-out'), go = $('#cb-go');
const panel = boardOn ? $('#board') : form;
export const focusIn = () => panel.querySelector(boardOn ? '#board-view :is(input, textarea, select)' : '#cb-body')?.focus({ preventScroll: true });
export function openPanel(on = true) {
  panel.hidden = !on;
  write.setAttribute('aria-expanded', String(on));
  if (!on) return;
  focusIn();
  panel.scrollIntoView({ block: 'nearest' });
}
write.setAttribute('aria-controls', panel.id);
write.onclick = () => openPanel(panel.hidden);

// 영상 창에서 "이 영상으로 글쓰기"를 누르면 community.html?video=영상번호로 들어옵니다. 제목은 영상 목록에서 찾습니다.
export const topic = { video: null, clear: null };
let videos;
export const findVideo = (id) => (videos ??= fetch('data/videos.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => d.videos)).then((xs) => xs.find((x) => x.id === id) ?? null).catch(() => null);
const topicBox = $('#cb-topic');
topic.clear = () => { topic.video = null; topicBox.hidden = true; history.replaceState(null, '', location.pathname + (board.now === 'user' ? FREE : '')); };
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
