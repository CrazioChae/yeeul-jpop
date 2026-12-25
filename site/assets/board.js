// 구글 로그인 게시판. 글은 누구나 보고, 로그인한 사람이 글과 댓글을 씁니다. 채널주 게시판에는 운영자만 글을 씁니다. 목록은 community.js가 그립니다.
// 저장은 board-firebase.js, 읽기는 board-read.js, 권한은 firebase/firestore.rules가 맡습니다.
import { board, boardOn, el, feeds, findVideo, focusIn, makeRow, openPanel, put, topic, youtubeRow } from './community.js';
const $ = (s) => document.querySelector(s);
const { config, words = [], tags = [], t: TXT = {} } = JSON.parse($('#page-text')?.textContent ?? '{}').board ?? {};
const t = (key) => TXT[key] ?? key;
const view = $('#board-view'), out = $('#board-out'), bar = $('#board-bar'), hiddenBox = $('#board-hidden');
const FLAG = 'yeeul-board'; // 전에 로그인한 기기인지. 처음 온 사람에게는 로그인 도구를 불러오지 않습니다.
const flag = (v) => { try { if (v === undefined) return localStorage.getItem(FLAG); if (v) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* 저장소를 막아 둔 브라우저 */ } };
const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium' });

const posts = { channel: [], user: [] };
let store, read, opening, me = null;

const button = (text, onclick, cls = 'btn btn-ghost btn-sm') => el('button', { type: 'button', className: cls, textContent: text, onclick });
const say = (key) => { out.textContent = key ? t(key) : ''; };

// 처리하는 동안 단추를 잠그고, 실패하면 알립니다.
async function run(btn, fn, fail = '알림/저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say({ already: '알림/이미 신고했을 때', taken: '알림/별명이 겹칠 때' }[e.message] ?? fail); } finally { btn.disabled = false; }
}

function open() {
  return opening ??= import(config ? './board-firebase.js' : './board-demo.js')
    .then((m) => m.connect(config, onUser)).then((s) => { store = s; read ??= s; })
    .catch((e) => { opening = null; throw e; });
}

const squeeze = (s) => s.toLowerCase().replace(/[\s._\-*~!@#0-9]/g, '');
export function problem(text, list = words) {
  if (/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\d{6}[-\s]?[1-8]\d{6}/.test(text)) return '알림/연락처가 있을 때';
  const s = squeeze(text);
  return list.some((w) => s.includes(squeeze(w))) ? '알림/막을 단어가 있을 때' : '';
}

/* 화면 */
function showOut() {
  const login = el('button', { type: 'button', className: 'btn btn-accent', textContent: t('버튼/로그인'), disabled: true });
  const agree = el('input', { type: 'checkbox' });
  // 로그인 창이 막히지 않도록 동의할 때 미리 불러옵니다.
  agree.onchange = async () => {
    login.disabled = true;
    say('');
    if (!agree.checked) return;
    try { await open(); login.disabled = !agree.checked; } catch { agree.checked = false; say('알림/불러오지 못했을 때'); }
  };
  login.onclick = () => run(login, async () => { await store.login(); flag(true); }, '알림/로그인하지 못했을 때');
  view.replaceChildren(el('div', { className: 'bd-gate' },
    el('p', { className: 'bd-note', innerHTML: $('#board-privacy').innerHTML }),
    el('label', { className: 'bd-check' }, agree, el('span', { textContent: t('안내/동의') })),
    login));
}

function showJoin() {
  const name = el('input', { maxLength: 12, required: true, autocomplete: 'off', id: 'bd-name' });
  const ok = el('button', { className: 'btn btn-accent', textContent: t('버튼/시작') });
  const form = el('form', { className: 'bd-gate' },
    el('label', {}, el('span', { textContent: `${t('칸 이름/별명')} ` }, el('small', { textContent: t('칸 이름/별명 설명') })), name),
    el('div', { className: 'btn-row' }, ok, button(t('버튼/로그아웃'), signOut)));
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = name.value.trim();
    if (!/^[가-힣A-Za-z0-9ぁ-んァ-ヶ一-龥_ ]{2,12}$/.test(v) || problem(v)) return say('알림/별명을 쓸 수 없을 때');
    run(ok, () => store.join(v), '알림/별명을 쓸 수 없을 때');
  };
  view.replaceChildren(form);
}

async function signOut() { flag(false); say(''); await store.logout(); }

function field(label, input) { return el('label', {}, el('span', { textContent: label }), input); }

function composer({ parent, done }) {
  const body = el('textarea', { rows: parent ? 2 : 4, maxLength: parent ? 300 : 1000, required: true });
  const title = parent ? null : el('input', { maxLength: 60, required: true, autocomplete: 'off' });
  const tag = parent ? null : el('select', {}, ...tags.map((x) => el('option', { textContent: x })));
  const ok = el('button', { className: `btn btn-accent${parent ? ' btn-sm' : ''}`, textContent: t(parent ? '버튼/댓글 올리기' : '버튼/글 올리기') });
  const form = el('form', { className: 'bd-form' }, tag && field(t('칸 이름/말머리'), tag), title && field(t('칸 이름/제목'), title), field(t(parent ? '칸 이름/댓글' : '칸 이름/내용'), body), el('div', { className: 'btn-row' }, ok));
  form.onsubmit = (e) => {
    e.preventDefault();
    const x = { body: body.value.trim(), ...(parent ? { parent } : { board: board.now, title: title.value.trim(), tag: tag.value, ...(topic.video && { video: topic.video.id }) }) };
    if (!x.body || (!parent && !x.title)) return;
    const bad = problem(`${x.title ?? ''} ${x.body}`);
    if (bad) return say(bad);
    run(ok, async () => { await store.add(x); form.reset(); if (!parent) topic.clear(); await done(); say('알림/올린 뒤'); });
  };
  return form;
}

// 신고, 삭제, 관리자 단추. 로그인하지 않으면 나오지 않습니다.
function actions(x, refresh) {
  if (!me) return [];
  const list = [];
  const link = (key, fn, ask) => { const b = button(t(key), () => (!ask || confirm(t(ask))) && fn(b), 'bd-link'); list.push(b); };
  if (x.uid !== me.uid && !x.hidden) link('버튼/신고', (b) => run(b, async () => { await store.report(x); say('알림/신고한 뒤'); b.remove(); }, '알림/이미 신고했을 때'), '알림/신고 확인');
  if (x.uid === me.uid || me.admin) link('버튼/삭제', (b) => run(b, async () => { await store.remove(x); await refresh(); }), '알림/삭제 확인');
  if (me.admin && x.hidden) link('버튼/다시 보이기', (b) => run(b, async () => { await store.restore(x); await refresh(); }));
  if (me.admin && x.uid !== me.uid) link('버튼/이용 제한', (b) => run(b, async () => { await store.ban(x.uid); b.remove(); }), '알림/이용 제한 확인');
  return list;
}
const who = (x) => [el('strong', { textContent: x.name }), x.staff ? el('span', { className: 'hub-badge', textContent: t('알림/운영자 표시') }) : null].filter(Boolean);

// 댓글 한 개, 또는 관리자가 보는 숨긴 글 한 개
function card(x, refresh) {
  return el('li', { className: 'bd-reply' }, x.title ? el('h3', { textContent: x.title }) : null,
    el('div', { className: 'bd-meta' }, ...who(x), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
    el('p', { className: 'bd-body', textContent: x.body }), el('div', { className: 'bd-act' }, ...actions(x, refresh)));
}

// 글 한 줄. 영상과 댓글은 글을 펼칠 때 불러옵니다.
function postRow(x) {
  const video = el('div', { className: 'bd-video' }), comments = el('ul', { className: 'bd-list' });
  const load = async () => {
    const xs = await read.comments(x.id);
    comments.replaceChildren(...(xs.length ? xs.map((c) => card(c, load)) : [el('li', { className: 'bd-empty', textContent: t('알림/댓글이 없을 때') })]));
  };
  const reply = me ? composer({ parent: x.id, done: load }) : button(t('버튼/댓글 로그인'), () => openPanel());
  const node = makeRow({
    key: dayKey.format(x.at), id: x.id, tag: x.tag ?? '', title: x.title, who: who(x), date: dayKey.format(x.at).slice(0, 10),
    body: [el('p', { textContent: x.body }), video, el('div', { className: 'bd-act' }, el('time', { className: 'bd-meta', dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }), ...actions(x, async () => { for (const k in posts) posts[k] = posts[k].filter((y) => y.id !== x.id); show(board.now); })),
      el('div', { className: 'bd-replies' }, el('h3', { textContent: t('버튼/댓글 보기') }), comments, reply)],
  });
  const box = node.firstElementChild;
  let done = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || done) return;
    done = true;
    comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
    if (x.video) findVideo(x.video).then((v) => v && video.replaceChildren(el('a', { href: `https://youtu.be/${v.id}`, target: '_blank', rel: 'noopener' }, el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', width: 80, height: 45 }), el('span', { textContent: v.title }))));
    try { await load(); } catch (e) { console.warn(e.message); done = false; comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오지 못했을 때') })); }
  });
  return node;
}

const show = (name, first = false) => put(name, posts[name].map(postRow), { first });
async function load(name = board.now, { append = false, first = false } = {}) {
  const feed = feeds[name];
  if (feed.loading) return;
  feed.loading = true;
  try {
    const got = await read.list(name, append ? feed.last : null);
    posts[name] = append ? [...posts[name], ...got.items] : got.items;
    feed.last = got.last;
    feed.oldest = got.oldest ? dayKey.format(got.oldest) : '';
    feed.next = got.more ? () => load(name, { append: true }) : null;
    feed.failed = false;
  } catch (e) {
    // 게시판 글을 못 불러와도 유튜브 글은 그대로 볼 수 있습니다.
    console.warn(e.message);
    feed.next = null;
    feed.failed = true;
  }
  feed.loading = false;
  feed.ready = true;
  show(name, first);
}
// 읽는 양을 아끼려고 한 번도 보지 않은 게시판은 불러오지 않습니다.
const reload = () => Promise.all(Object.keys(feeds).filter((k) => feeds[k].ready).map((k) => load(k)));
// 채널주 게시판의 글쓰기 단추는 운영자에게만 보입니다.
const canWrite = () => board.now === 'user' || !!me?.admin;
const showWrite = () => { $('#cb-write').hidden = !canWrite(); };
board.onchange = () => { say(''); showWrite(); if (!feeds[board.now].ready) load(); };

async function showHidden() {
  const xs = await store.hidden();
  hiddenBox.replaceChildren(...(xs.length ? xs.map((x) => card(x, async () => { await showHidden(); await reload(); })) : [el('li', { className: 'bd-empty', textContent: t('알림/숨긴 글이 없을 때') })]));
  hiddenBox.hidden = false;
}

function showMember() {
  const leave = button(t('버튼/탈퇴'), () => confirm(t('알림/탈퇴 확인')) && run(leave, async () => { await store.leave(); flag(false); await reload(); say('알림/탈퇴한 뒤'); }), 'bd-link');
  bar.replaceChildren(el('strong', { textContent: me.name }));
  if (me.admin) {
    const h = button(t('버튼/숨긴 글 보기'), () => run(h, async () => { if (hiddenBox.hidden) await showHidden(); else hiddenBox.hidden = true; h.setAttribute('aria-expanded', String(!hiddenBox.hidden)); }, '알림/불러오지 못했을 때'), 'bd-link');
    h.setAttribute('aria-expanded', 'false');
    bar.append(h);
  }
  bar.append(button(t('버튼/로그아웃'), signOut, 'bd-link'), leave);
  bar.hidden = false;
  // 새 글이 맨 위에 보이도록 첫 쪽으로 돌아갑니다.
  view.replaceChildren(composer({ done: async () => { await load(board.now, { first: true }); openPanel(false); } }));
  // 댓글을 쓰려고 로그인했으면 글쓰기 칸을 닫습니다.
  if (!canWrite()) openPanel(false); else if (!$('#board').hidden) focusIn();
}

function onUser(u) {
  const was = me;
  me = u.state === 'in' ? u.me : null;
  if (!me) { bar.hidden = hiddenBox.hidden = true; bar.replaceChildren(); }
  showWrite();
  if (!!was !== !!me && posts[board.now].length) show(board.now); // 단추가 달라지므로 다시 그립니다.
  if (config && (u.state === 'in' || u.state === 'new')) flag(true);
  if (u.state === 'in') return showMember();
  if (u.state === 'new') { showJoin(); return focusIn(); }
  if (u.state === 'banned') { view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/이용이 제한됐을 때') }), button(t('버튼/로그아웃'), signOut)); return undefined; }
  if (u.state === 'error') { showOut(); return say('알림/불러오지 못했을 때'); }
  if (!view.querySelector('.bd-check')) showOut(); // 동의 칸을 누른 직후에는 다시 그리지 않습니다.
  return undefined;
}

if (boardOn) {
  document.querySelectorAll('[data-board]').forEach((x) => { x.hidden = false; });
  document.querySelectorAll('[data-noboard]').forEach((x) => { x.hidden = true; });
  if (!config) $('#board-demo').hidden = false;
  showWrite();
  showOut();
  if (config) {
    read = (await import('./board-read.js')).reader(config);
    read.youtube().then((xs) => { if (xs.length) put('youtube', xs.map(youtubeRow)); }, (e) => console.warn(e.message));
    if (flag()) { view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/불러오는 중') })); open().catch(() => { showOut(); say('알림/불러오지 못했을 때'); }); }
  } else await open();
  load();
}
