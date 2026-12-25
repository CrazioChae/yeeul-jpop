// 구글 로그인 게시판. 글은 누구나 보고, 로그인한 사람과 운영자가 글과 댓글을 씁니다. 목록은 community.js가 그립니다.
// 저장은 board-firebase.js, 읽기는 board-read.js, 권한은 firebase/firestore.rules가 맡습니다.
import { board, boardOn, el, feed, findVideo, focusIn, makeRow, openPanel, postNo, put, reveal, showTabs, topic } from './community.js';
import { markAdmin } from './design.js';
import { MAX, shrink, tiny } from './photo.js';
import { klipy, splitGifs } from './gif.js';
import { openViewer } from './viewer.js';
const $ = (s) => document.querySelector(s);
const { config, klipyKey = '', words = [], tags = [], t: TXT = {} } = JSON.parse($('#page-text')?.textContent ?? '{}').board ?? {};
const t = (key) => TXT[key] ?? key;
const view = $('#board-view'), out = $('#board-out'), bar = $('#board-bar'), hiddenBox = $('#board-hidden');
const FLAG = 'yeeul-board'; // 전에 로그인한 기기인지. 처음 온 사람에게는 로그인 도구를 불러오지 않습니다.
const flag = (v) => { try { if (v === undefined) return localStorage.getItem(FLAG); if (v) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* 저장소를 막아 둔 브라우저 */ } };
const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const endFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' });
const BAN_DAYS = [1, 3, 7, 14, 30, 0]; // 0은 영구 제한
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium' });

const HOT = 3; // 인기 글: 최근 30일 글 가운데 좋아요가 이만큼 이상인 글을 세 개까지 보입니다. firestore.rules와 같아야 합니다.
const MAX_PINS = 3;
let posts = [], pinned = [], hots = [];
const counts = new Map(); // 글 번호 → 댓글 수
const linkTo = (id) => `${location.pathname}?post=${id}`;
// 목록과 글에 쓰는 하트와 말풍선
const icon = (name) => el('span', { className: `bd-ico is-${name}`, ariaHidden: 'true' });
const hint = (text) => el('span', { className: 'bd-sr', textContent: text });
let store, read, opening, me = null;

const button = (text, onclick, cls = 'btn btn-ghost btn-sm') => el('button', { type: 'button', className: cls, textContent: text, onclick });
let toastTimer = null;
const ERROR_KEYS = new Set([
  '알림/저장하지 못했을 때', '알림/불러오지 못했을 때', '알림/로그인하지 못했을 때',
  '알림/막을 단어가 있을 때', '알림/연락처가 있을 때', '알림/별명을 쓸 수 없을 때',
  '알림/별명이 겹칠 때', '알림/이미 신고했을 때', '알림/아직 제한할 수 없을 때',
  '알림/사진이 너무 많을 때', '알림/사진이 너무 클 때', '알림/사진을 열 수 없을 때',
  '알림/제보를 보내지 못했을 때',
]);
const say = (key) => {
  clearTimeout(toastTimer);
  if (!key) {
    out.classList.remove('is-show', 'is-err');
    out.hidden = true;
    out.replaceChildren();
    return;
  }
  const msg = t(key);
  const isErr = ERROR_KEYS.has(key);
  out.classList.toggle('is-err', isErr);
  out.replaceChildren(
    el('span', { className: 'bd-toast-ico', textContent: isErr ? '!' : '✓', ariaHidden: 'true' }),
    el('span', { className: 'bd-toast-msg', textContent: msg }),
    el('button', { type: 'button', className: 'bd-toast-x', ariaLabel: t('버튼/알림 닫기'), textContent: '✕', onclick: () => say('') }),
  );
  out.hidden = false;
  requestAnimationFrame(() => out.classList.add('is-show'));
  if (key !== '알림/사진을 줄이는 중') {
    toastTimer = setTimeout(() => say(''), Math.max(3400, msg.length * 130)); // 긴 안내는 읽을 시간을 더 둡니다.
  }
};

// 처리하는 동안 단추를 잠그고, 실패하면 알립니다.
async function run(btn, fn, fail = '알림/저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say({ already: '알림/이미 신고했을 때', taken: '알림/별명이 겹칠 때', noKey: '알림/아직 제한할 수 없을 때', photoBig: '알림/사진이 너무 클 때', photoType: '알림/사진을 열 수 없을 때' }[e.message] ?? fail); } finally { btn.disabled = false; }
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

// 사진 고르기와 붙여 넣기. 넣는 즉시 줄여서 보여 주고, 올릴 때 줄인 사진을 보냅니다.
function photoPicker(lock) {
  let list = [];
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', multiple: true, hidden: true });
  const countEl = el('span', { className: 'bd-pic-cnt', textContent: `0/${MAX}` });
  const trigger = el('button', { type: 'button', className: 'btn btn-ghost btn-sm bd-pic-btn', onclick: () => input.click() },
    el('span', { textContent: `📷 ${t('칸 이름/사진 이름')}` }), countEl);
  const shown = el('div', { className: 'bd-picks' });
  const draw = () => {
    countEl.textContent = `${list.length}/${MAX}`;
    trigger.disabled = list.length >= MAX;
    shown.replaceChildren(...list.map((x) => el('span', {}, el('img', { src: x.url, alt: '' }), button(t('버튼/사진 빼기'), () => { URL.revokeObjectURL(x.url); list = list.filter((y) => y !== x); draw(); }, 'bd-link'))));
  };
  const add = async (files) => {
    lock(true);
    say('알림/사진을 줄이는 중');
    let note = '';
    for (const file of files) {
      if (list.length >= MAX) { note = '알림/사진이 너무 많을 때'; break; }
      try { const blob = await shrink(file); list.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { note = e.message === 'photoBig' ? '알림/사진이 너무 클 때' : '알림/사진을 열 수 없을 때'; }
    }
    draw();
    say(note);
    lock(false);
  };
  // 줄이는 동안 또 넣어도 차례대로 처리해 3장을 넘지 않게 합니다.
  let last = Promise.resolve();
  const queue = (files) => { last = last.then(() => add(files)); };
  input.onchange = () => { const files = [...input.files]; input.value = ''; if (files.length) queue(files); };
  return {
    // 글자가 함께 복사된 것(문서, 표 등)은 글자로 붙여 넣습니다.
    paste: (e) => {
      const files = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/'));
      if (!files.length || e.clipboardData.getData('text/plain')) return;
      e.preventDefault();
      queue(files);
    },
    trigger,
    input,
    picks: shown,
    note: el('p', { className: 'bd-note bd-pic-note', textContent: t('알림/사진 안내') }),
    thumb: async () => (list.length ? tiny(list[0].blob).catch(() => undefined) : undefined),
    read: () => Promise.all(list.map(async (x) => new Uint8Array(await x.blob.arrayBuffer()))),
    clear: () => { list.forEach((x) => URL.revokeObjectURL(x.url)); list = []; draw(); },
  };
}

// 말머리를 단추로 고릅니다.
function tagPicker(value) {
  const group = el('div', { className: 'bd-tag-chips', role: 'group', ariaLabel: t('칸 이름/말머리') });
  const picker = { group, value, pick(x) { picker.value = x; [...group.children].forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === x))); } };
  group.append(...tags.map((x) => el('button', { type: 'button', className: 'bd-tag-chip', textContent: x, onclick: () => picker.pick(x) })));
  picker.pick(value);
  return picker;
}
const titleInput = (value = '') => el('input', { maxLength: 60, required: true, autocomplete: 'off', placeholder: t('칸 이름/제목'), ariaLabel: t('칸 이름/제목'), className: 'bd-title-in', value });
const bodyInput = (value = '') => el('textarea', { rows: 5, maxLength: 1000, required: true, placeholder: t('칸 이름/내용'), ariaLabel: t('칸 이름/내용'), className: 'bd-body-in', value });

// 내 글 고치기. 제목, 내용, 말머리를 바꿉니다.
function editForm(x, done, cancel) {
  const picker = tagPicker(x.tag ?? ''), title = titleInput(x.title), body = bodyInput(x.body);
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/고친 글 저장') });
  const form = el('form', { className: 'bd-form bd-edit' }, picker.group, title, body, x.photos ? el('p', { className: 'bd-note', textContent: t('알림/사진은 고칠 수 없을 때') }) : null, el('div', { className: 'btn-row' }, button(t('버튼/취소'), cancel), ok));
  form.onsubmit = (e) => {
    e.preventDefault();
    const to = { title: title.value.trim(), body: body.value.trim(), tag: picker.value };
    if (!to.title || !to.body) return;
    const bad = problem(`${to.title} ${to.body}`);
    if (bad) return say(bad);
    run(ok, async () => { await store.edit(x, to); Object.assign(x, to, { editedAt: new Date() }); done(); say('알림/고친 뒤'); }, '알림/고치지 못했을 때');
  };
  return form;
}

function composer({ parent, owner, replyTo, replyUid, mention, onCancel, done }) {
  if (parent) {
    const body = el('textarea', {
      rows: 2,
      maxLength: 300,
      required: true,
      placeholder: t(replyTo ? '칸 이름/답글' : '칸 이름/댓글'),
      ariaLabel: t(replyTo ? '칸 이름/답글' : '칸 이름/댓글'),
      value: mention ? `@${mention} ` : '',
    });
    const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t(replyTo ? '버튼/답글 올리기' : '버튼/댓글 올리기') });
    const cancelBtn = onCancel ? button(t('버튼/취소'), onCancel, 'btn btn-ghost btn-sm') : null;
    const form = el('form', { className: `bd-form ${replyTo ? 'bd-reply-inline' : 'bd-reply-form'}` }, body, el('div', { className: 'btn-row' }, cancelBtn, ok));
    form.onsubmit = (e) => {
      e.preventDefault();
      // to: 새 댓글을 알릴 사람. 글쓴이와 답글을 받는 사람입니다.
      const x = { body: body.value.trim(), parent, to: [...new Set([owner, replyUid])].filter((u) => u && u !== me.uid), ...(replyTo && { replyTo }) };
      if (!x.body || (mention && x.body === `@${mention}`)) return;
      const bad = problem(splitGifs(x.body).text);
      if (bad) return say(bad);
      run(ok, async () => { await store.add(x); form.reset(); await done(); say('알림/올린 뒤'); });
    };
    return form;
  }

  // 영상으로 글쓰기에서는 영상 말머리를 먼저 고릅니다. 다른 말머리로 바꿀 수 있습니다.
  const videoTag = tags.find((x) => x === t('칸 이름/영상 말머리'));
  const firstTag = () => (topic.video && videoTag) || (tags[0] ?? '');
  const picker = tagPicker(firstTag());
  topic.changed = () => { if (picker.value === videoTag) picker.pick(firstTag()); };
  const title = titleInput(), body = bodyInput();
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/글 올리기') });
  const photos = photoPicker((on) => { ok.disabled = on; });
  const foot = el('div', { className: 'bd-foot' }, el('div', { className: 'bd-foot-left' }, photos.trigger, photos.input), el('div', { className: 'bd-foot-right' }, ok));
  const form = el('form', { className: 'bd-form bd-composer' }, picker.group, title, body, photos.picks, foot, photos.note);
  form.addEventListener('paste', photos.paste);
  form.onsubmit = (e) => {
    e.preventDefault();
    const x = { body: body.value.trim(), title: title.value.trim(), tag: picker.value, ...(topic.video && { video: topic.video.id }) };
    if (!x.body || !x.title) return;
    const bad = problem(`${x.title} ${x.body}`);
    if (bad) return say(bad);
    run(ok, async () => {
      await store.add({ ...x, photos: await photos.read(), thumb: await photos.thumb() });
      form.reset();
      photos.clear();
      topic.clear();
      picker.pick(firstTag());
      await done();
      say('알림/올린 뒤');
    });
  };
  return form;
}

// 이용 제한: 기간을 골라 제한합니다.
function banTool(x) {
  const days = el('select', { ariaLabel: t('칸 이름/제한 기간') }, ...BAN_DAYS.map((d) => el('option', { value: d, textContent: d ? `${d}일` : t('칸 이름/영구 제한') })));
  const ok = button(t('버튼/제한하기'), () => confirm(`${x.name} · ${days.selectedOptions[0].textContent}\n${t('알림/이용 제한 확인')}`) && run(ok, async () => { await store.ban(x, Number(days.value)); box.hidden = true; open.setAttribute('aria-expanded', 'false'); say('알림/이용을 제한한 뒤'); }));
  const box = el('span', { className: 'bd-ban', hidden: true }, days, ok);
  const open = button(t('버튼/이용 제한'), () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) days.focus(); }, 'bd-link');
  open.setAttribute('aria-expanded', 'false');
  return [open, box];
}

// 관리자가 남의 글의 말머리를 바로잡습니다.
function tagTool(x) {
  const pickTag = el('select', { ariaLabel: t('칸 이름/말머리') }, ...tags.map((v) => el('option', { textContent: v, selected: v === x.tag })));
  const ok = button(t('버튼/바꾸기'), () => run(ok, async () => { await store.retag(x, pickTag.value); x.tag = pickTag.value; show(); say('알림/말머리를 바꾼 뒤'); }));
  const box = el('span', { className: 'bd-ban bd-retag', hidden: true }, pickTag, ok);
  const open = button(t('버튼/말머리 바꾸기'), () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) pickTag.focus(); }, 'bd-link');
  open.setAttribute('aria-expanded', 'false');
  return [open, box];
}

// 신고, 삭제, 관리자 단추. 로그인하지 않으면 나오지 않습니다.
function actions(x, refresh) {
  if (!me) return [];
  const list = [];
  const link = (key, fn, ask) => { const b = button(t(key), () => (!ask || confirm(t(ask))) && fn(b), 'bd-link'); list.push(b); };
  if (x.uid !== me.uid && !x.hidden) link('버튼/신고', (b) => run(b, async () => { await store.report(x); say('알림/신고한 뒤'); b.remove(); }, '알림/이미 신고했을 때'), '알림/신고 확인');
  if (x.uid === me.uid || me.admin) link('버튼/삭제', (b) => run(b, async () => { await store.remove(x); await refresh(); }), '알림/삭제 확인');
  if (me.admin && x.hidden) link('버튼/다시 보이기', (b) => run(b, async () => { await store.restore(x); await refresh(); }));
  if (me.admin && x.col === 'posts' && !x.hidden) {
    link(x.pin ? '버튼/고정 풀기' : '버튼/고정하기', (b) => {
      if (!x.pin && pinned.length >= MAX_PINS) return say('알림/고정한 글이 너무 많을 때');
      return run(b, async () => { await store.pin(x, !x.pin); await load({ first: !x.pin }); say(x.pin ? '알림/고정을 푼 뒤' : '알림/고정한 뒤'); });
    });
  }
  if (me.admin && x.uid !== me.uid) list.push(...(x.col === 'posts' && !x.hidden ? tagTool(x) : []), ...banTool(x));
  return list;
}
const who = (x) => [el('strong', { textContent: x.name }), x.staff ? el('span', { className: 'hub-badge', textContent: t('알림/운영자 표시') }) : null].filter(Boolean);

// 사진. 누르면 크게 보고 옆으로 넘깁니다.
async function drawPhotos(box, from, x) {
  const urls = await from.photos(x);
  const label = { photo: t('칸 이름/사진 이름'), prev: t('버튼/이전 사진'), next: t('버튼/다음 사진'), close: t('버튼/사진 닫기') };
  box.replaceChildren(...urls.map((src, i) => {
    const b = el('button', { type: 'button', className: 'bd-pic', ariaHasPopup: 'dialog', onclick: () => openViewer(urls, i, label) }, el('img', { src, alt: `${t('칸 이름/사진 이름')} ${i + 1}`, onerror: () => b.remove() }));
    return b;
  }));
}

// 본문 앞의 @별명을 강조합니다. 별명에 띄어쓰기가 있을 수 있어, 이 글에 댓글을 쓴 사람의 별명과 맞는 만큼만 칠합니다.
function formatCommentBody(text, names = []) {
  const name = text.startsWith('@') && [...names].sort((a, b) => b.length - a.length).find((n) => text.startsWith(`@${n}`) && /^(\s|$)/.test(text.slice(n.length + 1)));
  return name ? [el('span', { className: 'bd-mention', textContent: `@${name}` }), text.slice(name.length + 1)] : [text];
}

// 댓글의 GIF. 불러오지 못하면 링크로 보입니다. 움직임을 줄이도록 설정한 기기에서는 눌러야 보입니다.
function gifBox(g) {
  const link = (text) => el('a', { href: g.link, target: '_blank', rel: 'noopener nofollow ugc', textContent: text });
  const box = el('div', { className: 'bd-gif' }, link(g.link));
  const draw = (src) => box.replaceChildren(el('img', { alt: t('칸 이름/GIF'), loading: 'lazy', referrerPolicy: 'no-referrer', onerror: () => box.replaceChildren(link(g.link)), src }), link(g.site));
  const start = async () => {
    if (g.src) return draw(g.src);
    if (!klipyKey) return undefined;
    const src = await klipy(klipyKey, g).catch((e) => { console.warn(e.message); return null; });
    return src && draw(src);
  };
  if (!g.src && !klipyKey) return box;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) box.replaceChildren(button(t('버튼/GIF 보기'), start, 'btn btn-ghost btn-sm')); else start();
  return box;
}

const avatarOf = (x, small = false) => el('span', {
  className: `bd-ava${small ? ' is-sm' : ''}${x.staff ? ' is-staff' : ''}`,
  textContent: [...(x.name || '?')][0],
  ariaHidden: 'true',
});

// 댓글 한 개, 또는 관리자가 보는 숨긴 글 한 개
function card(x, refresh, { onReply, isSub = false, names } = {}) {
  const pics = x.photos ? el('div', { className: 'bd-pics' }) : null;
  if (pics) drawPhotos(pics, store, x).catch((e) => { console.warn(e.code ?? e.message); pics.textContent = t('알림/사진을 불러오지 못했을 때'); });
  const replyBtn = onReply ? button(t('버튼/답글'), onReply, 'bd-link bd-reply-btn') : null;
  const actList = [replyBtn, ...actions(x, refresh)].filter(Boolean);
  const said = x.title ? { text: x.body, gifs: [] } : splitGifs(x.body);
  const content = el('div', { className: 'bd-c-main' },
    x.title ? el('h3', { textContent: x.title }) : null,
    el('div', { className: 'bd-meta' }, ...who(x), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
    said.text ? el('p', { className: 'bd-body' }, ...formatCommentBody(said.text, names)) : null,
    ...said.gifs.map(gifBox),
    pics,
    actList.length ? el('div', { className: 'bd-act' }, ...actList) : null,
  );
  return el('li', { className: `bd-reply${isSub ? ' is-sub' : ''}` },
    el('div', { className: 'bd-c-row' }, avatarOf(x, isSub), content));
}

// 댓글과 답글. 유튜브처럼 답글에 달린 답글이 그 아래에 다시 열립니다. 세 단계까지 들여 쓰고, 더 깊은 답글은 세 번째 단계에 이어서 보입니다.
// kids는 글 번호 → 바로 아래 답글, path는 이 댓글까지 펼쳐야 하는 윗댓글의 번호입니다.
const DEEP = 2;
function renderThread(x, ctx, depth = 0, path = []) {
  const { post, load, expandedSet, names, kids } = ctx;
  let slot = null;
  // 들여 쓰지 않는 깊은 답글에서만 누구에게 쓰는지 @별명으로 적습니다.
  const flat = depth >= DEEP;
  const close = () => { slot?.remove(); slot = null; };
  const openReply = () => {
    if (!me) return openPanel();
    if (slot) return close();
    const form = composer({
      parent: post.id,
      owner: post.uid,
      replyTo: x.id,
      replyUid: x.uid,
      mention: flat ? x.name : '',
      onCancel: close,
      done: async () => {
        [...path, x.id].forEach((id) => expandedSet.add(id));
        await load();
      },
    });
    slot = el('div', { className: 'bd-reply-slot' }, form);
    li.querySelector('.bd-c-row').after(slot);
    const ta = form.querySelector('textarea');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    return undefined;
  };
  const li = card(x, load, { isSub: depth > 0, names, onReply: openReply });
  if (flat) return li;

  const all = (y) => (kids.get(y.id) ?? []).flatMap((k) => [k, ...all(k)]);
  const total = all(x).length;
  if (!total) return li;
  const below = depth + 1 === DEEP ? all(x) : kids.get(x.id);
  const shut = total > 1 && !expandedSet.has(x.id);
  const subList = el('ul', { className: 'bd-sub-replies', hidden: shut }, ...below.map((k) => renderThread(k, ctx, depth + 1, [...path, x.id])));
  if (total < 2) { li.append(el('div', { className: 'bd-thread-wrap' }, subList)); return li; }
  const toggle = el('button', { type: 'button', className: 'bd-thread-toggle' });
  const label = () => {
    const open = !subList.hidden;
    toggle.textContent = open ? `▴ ${t('버튼/답글 접기')}` : `▾ ${t('버튼/답글')} ${total}${t('버튼/답글 더보기')}`;
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.onclick = () => {
    subList.hidden = !subList.hidden;
    expandedSet[subList.hidden ? 'delete' : 'add'](x.id);
    label();
  };
  label();
  li.append(el('div', { className: 'bd-thread-wrap' }, toggle, subList));
  return li;
}

// 좋아요 단추. 남의 글에 한 번 누를 수 있고, 다시 누르면 취소합니다. 로그인하지 않았으면 로그인 칸을 엽니다.
function likeButton(x, redraw) {
  const num = el('span'), mine = me?.uid === x.uid;
  const b = el('button', { type: 'button', className: 'bd-like', disabled: mine, title: mine ? t('알림/내 글에는 좋아요를 누를 수 없을 때') : '' }, icon('heart'), el('span', { textContent: t('버튼/좋아요') }), num);
  const draw = () => { num.textContent = x.likes ? String(x.likes) : ''; b.setAttribute('aria-pressed', String(!!x.liked)); redraw(); };
  b.onclick = () => {
    if (!me) return openPanel();
    const on = !x.liked;
    return run(b, async () => {
      Object.assign(x, { likes: await store.like(x, on), liked: on });
      draw();
      drawHot();
    });
  };
  draw();
  return { button: b, check: async () => { if (me && !mine && x.liked === undefined) { x.liked = await store.liked(x); draw(); } } };
}

// 글 하나의 주소를 보냅니다. 휴대폰에서는 보낼 앱을 고르고, PC에서는 주소를 복사합니다.
async function share(x) {
  const url = new URL(linkTo(x.id), location.href).href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: x.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); say('알림/주소를 복사한 뒤'); } catch { prompt(t('알림/주소를 복사하지 못했을 때'), url); }
}

// 인기 글
const hotBox = $('#board-hot');
let hotOn = false;
function drawHot() {
  const from = Date.now() - 30 * 864e5;
  const top = postNo ? [] : [...new Map([...hots, ...pinned, ...posts].map((x) => [x.id, x])).values()].filter((x) => x.likes >= HOT && x.at > from).sort((a, b) => b.likes - a.likes || b.at - a.at).slice(0, 3);
  hotBox.hidden = !hotOn || !top.length;
  hotBox.querySelector('ol').replaceChildren(...top.map((x) => el('li', {}, el('button', { type: 'button', onclick: () => reveal(x.id) }, el('span', { textContent: x.title }), el('small', {}, icon('heart'), hint(t('버튼/좋아요')), String(x.likes))))));
}

// 지금 보이는 글의 댓글 수만 셉니다.
const drawn = new Map(); // 글 번호 → 숫자를 다시 그리는 함수
feed.shown = (rows, plain) => {
  hotOn = plain;
  drawHot();
  rows.forEach(({ dataset: { id } }) => {
    if (counts.has(id) || !drawn.has(id)) return;
    counts.set(id, 0);
    read.count(id).then((n) => { counts.set(id, n); drawn.get(id)?.(); }, (e) => { console.warn(e.message); });
  });
};

// 글 한 줄. 영상과 댓글은 글을 펼칠 때 불러옵니다.
function postRow(x) {
  const video = el('div', { className: 'bd-video' }), comments = el('ul', { className: 'bd-list bd-c-list' }), pics = x.photos ? el('div', { className: 'bd-pics' }) : null;
  const countBadge = el('span', { className: 'bd-c-count' }), nums = el('span', { className: 'cb-nums' });
  const drawNums = () => {
    const n = counts.get(x.id);
    nums.replaceChildren(...[['heart', '버튼/좋아요', x.likes], ['talk', '칸 이름/댓글', n > 99 ? '99+' : n]].flatMap(([name, key, v]) => (v ? [el('span', {}, icon(name), hint(t(key)), String(v))] : [])));
  };
  drawn.set(x.id, drawNums);
  drawNums();
  const like = likeButton(x, drawNums), shareBtn = button(t('버튼/공유'), () => share(x), 'bd-link');
  const expandedSet = new Set();

  const load = async () => {
    const xs = await read.comments(x.id);
    countBadge.textContent = xs.length ? String(xs.length) : '';
    counts.set(x.id, xs.length);
    drawNums();
    if (!xs.length) {
      comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/댓글이 없을 때') }));
      return;
    }
    // 윗댓글이 지워졌으면 남은 답글을 댓글로 보입니다.
    const ids = new Set(xs.map((c) => c.id)), names = new Set(xs.map((c) => c.name)), kids = new Map(), roots = [];
    for (const c of xs) {
      if (!ids.has(c.replyTo)) roots.push(c);
      else kids.set(c.replyTo, [...(kids.get(c.replyTo) ?? []), c]);
    }
    comments.replaceChildren(...roots.map((c) => renderThread(c, { post: x, load, expandedSet, names, kids })));
  };
  const reply = me ? composer({ parent: x.id, owner: x.uid, done: load }) : button(t('버튼/댓글 로그인'), () => openPanel());
  // 고치는 동안에는 글과 단추 대신 고치는 칸을 보입니다.
  const text = el('p', { textContent: x.body });
  const startEdit = () => {
    const act = text.parentElement.querySelector(':scope > .bd-act');
    const back = () => { form.remove(); text.hidden = act.hidden = false; };
    const form = editForm(x, () => show(), back);
    text.hidden = act.hidden = true;
    text.before(form);
    form.querySelector('.bd-title-in').focus();
  };
  const editBtn = me?.uid === x.uid ? button(t('버튼/고치기'), startEdit, 'bd-link') : null;
  const node = makeRow({
    key: dayKey.format(x.at), id: x.id, tag: x.tag ?? '', title: x.title, pics: x.photos ? `${t('칸 이름/사진 이름')} ${x.photos}` : '', who: who(x), date: dayKey.format(x.at).slice(0, 10),
    pin: x.pin ? t('알림/고정 표시') : '', thumb: x.thumb && `data:image/jpeg;base64,${x.thumb}`, nums,
    body: [text, pics, video, el('div', { className: 'bd-act' }, el('time', { className: 'bd-meta', dateTime: x.at.toISOString(), textContent: `${fmt.format(x.at)}${x.editedAt ? ` (${t('알림/고친 표시')})` : ''}` }), like.button, shareBtn, ...(editBtn ? [editBtn] : []), ...actions(x, async () => { posts = posts.filter((y) => y.id !== x.id); pinned = pinned.filter((y) => y.id !== x.id); hots = hots.filter((y) => y.id !== x.id); show(); })),
      el('div', { className: 'bd-replies' }, el('div', { className: 'bd-replies-head' }, el('h3', { textContent: t('버튼/댓글 보기') }), countBadge), comments, reply)],
  });
  // 채널 영상으로 쓴 글은 영상 그림을 목록에 보입니다.
  if (x.video && !x.photos) findVideo(x.video).then((v) => v && node.picture(`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`));
  const box = node.firstElementChild;
  let done = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || done) return;
    done = true;
    comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
    like.check().catch((e) => console.warn(e.code ?? e.message));
    if (pics) drawPhotos(pics, read, x).catch((e) => { console.warn(e.message); done = false; pics.textContent = t('알림/사진을 불러오지 못했을 때'); });
    if (x.video) findVideo(x.video).then((v) => v && video.replaceChildren(el('a', { href: `https://youtu.be/${v.id}`, target: '_blank', rel: 'noopener' }, el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', width: 80, height: 45 }), el('span', { textContent: v.title }))));
    try { await load(); } catch (e) { console.warn(e.message); done = false; comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오지 못했을 때') })); }
  });
  return node;
}

// 다시 그려도 펼쳐 둔 글은 그대로 둡니다.
const show = (first = false) => {
  const opened = new Set(first ? [] : [...document.querySelectorAll('.cb-list details[open]')].map((d) => d.parentElement.dataset.id));
  if (postNo) posts.forEach((x) => opened.add(x.id));
  drawn.clear();
  const nodes = [...pinned, ...posts.filter((x) => !pinned.some((y) => y.id === x.id))].map(postRow);
  nodes.forEach((n) => { if (opened.has(n.dataset.id)) n.firstElementChild.open = true; });
  put(nodes, { first });
};
async function load({ append = false, first = false } = {}) {
  if (feed.loading) return;
  feed.loading = true;
  try {
    // 글 하나만 여는 주소면 그 글만 불러옵니다.
    const one = async () => { const x = await read.get(postNo); feed.none = '알림/글을 볼 수 없을 때'; if (x) document.title = `${x.title} | ${document.title.split(' | ').at(-1)}`; return { items: x ? [x] : [] }; };
    const [got, pins, top] = await Promise.all([postNo ? one() : read.list(append ? feed.last : null), append || postNo ? pinned : read.pins(), append || postNo ? hots : read.hots()]);
    pinned = pins;
    hots = top;
    if (!append) counts.clear();
    posts = append ? [...posts, ...got.items] : got.items;
    feed.last = got.last;
    feed.oldest = got.oldest ? dayKey.format(got.oldest) : '';
    feed.next = got.more ? () => load({ append: true }) : null;
    feed.failed = false;
  } catch (e) {
    // 게시판 글을 못 불러와도 유튜브 글은 그대로 볼 수 있습니다.
    console.warn(e.message);
    feed.next = null;
    feed.failed = true;
  }
  feed.loading = false;
  const opening = postNo && !feed.ready;
  feed.ready = true;
  show(first);
  if (opening) $('#posts').scrollIntoView({ block: 'start', behavior: 'instant' }); // 주소로 연 글이 바로 보이게 합니다.
}
// 유튜브 커뮤니티에서는 글을 쓰지 않으므로 단추를 숨기고, 읽는 양을 아끼려고 사용자 게시판을 열 때만 글을 불러옵니다.
const change = () => {
  say('');
  const isUser = board.now === 'user';
  $('#cb-write').hidden = !isUser;
  if (bar) bar.hidden = !isUser || !me;
  if (!isUser && hiddenBox) hiddenBox.hidden = true;
  newsBtn.hidden = !isUser || !me || !fresh;
  if (!isUser) newsBox.hidden = true;
  if (isUser && !feed.ready) load();
};
board.onchange = change;

// 내 글과 내 댓글에 달린 새 댓글. 새 것이 있을 때만 단추가 보이고, 지난 것은 계정 메뉴에서 봅니다.
const newsBtn = $('#board-news'), newsBox = $('#board-news-list');
let fresh = 0;
const drawNews = () => { newsBtn.textContent = `${t('버튼/새 댓글')} ${fresh >= 50 ? '50+' : fresh}`; newsBtn.hidden = !fresh || !me || board.now !== 'user'; };
async function checkNews() {
  try { fresh = (await store.news()).length; } catch (e) { fresh = 0; console.warn(e.code ?? e.message); }
  drawNews();
}
async function openNews() {
  if (!newsBox.hidden) { newsBox.hidden = true; newsBtn.setAttribute('aria-expanded', 'false'); return drawNews(); }
  const xs = await store.inbox();
  newsBox.replaceChildren(...(xs.length ? xs.map((x) => el('li', { className: x.fresh ? 'is-new' : '' }, el('a', { href: linkTo(x.parent) },
    el('span', { className: 'bd-meta' }, ...who(x), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }), x.fresh ? el('span', { className: 'bd-new', textContent: t('알림/새 댓글 표시') }) : null),
    el('span', { className: 'bd-news-body', textContent: x.body }), el('small', { textContent: x.title })))) : [el('li', { className: 'bd-empty', textContent: t('알림/온 댓글이 없을 때') })]));
  newsBox.hidden = false;
  newsBtn.setAttribute('aria-expanded', 'true');
  if (fresh) { fresh = 0; await store.seen(); }
  return undefined;
}
newsBtn.onclick = () => run(newsBtn, openNews, '알림/불러오지 못했을 때');

async function showHidden() {
  const xs = await store.hidden();
  hiddenBox.replaceChildren(...(xs.length ? xs.map((x) => card(x, async () => { await showHidden(); await load(); })) : [el('li', { className: 'bd-empty', textContent: t('알림/숨긴 글이 없을 때') })]));
}

// 이용이 제한된 사람: 끝나는 때를 알리고, 운영자에게 한 번 제보할 수 있게 합니다. 제보는 관리자 페이지의 이용 제한에 나옵니다.
function showBanned(u) {
  const kids = [el('p', { className: 'bd-empty', textContent: t('알림/이용이 제한됐을 때') }), el('p', { className: 'bd-note', textContent: u.until ? `${t('칸 이름/제한 끝')}: ${endFmt.format(u.until)}` : t('칸 이름/영구 제한') })];
  if (u.sent) kids.push(el('p', { className: 'bd-note', textContent: t('알림/제보를 보낸 뒤') }));
  else {
    const body = el('textarea', { rows: 4, maxLength: 500, required: true });
    const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/제보 보내기') });
    const form = el('form', { className: 'bd-form bd-appeal' }, field(t('칸 이름/제보'), body), el('p', { className: 'bd-note', textContent: t('알림/제보 안내') }), el('div', { className: 'btn-row' }, ok));
    form.onsubmit = (e) => { e.preventDefault(); if (body.value.trim() && confirm(t('알림/제보 확인'))) run(ok, async () => { await store.appeal(body.value.trim()); showBanned({ ...u, sent: true }); }, '알림/제보를 보내지 못했을 때'); };
    kids.push(form);
  }
  view.replaceChildren(...kids, el('div', { className: 'btn-row' }, button(t('버튼/로그아웃'), signOut), u.joined ? leaveButton() : null));
}

// 이용이 제한된 사람도 자기 정보를 지울 수 있습니다. 제한은 Google 계정에 붙어 있어 탈퇴해도 남습니다.
function leaveButton() {
  const leave = button(t('버튼/탈퇴'), () => confirm(t('알림/탈퇴 확인')) && run(leave, async () => { await store.leave(); flag(false); await load(); say('알림/탈퇴한 뒤'); }), 'bd-link');
  return leave;
}

let closeAccMenu = null;
document.addEventListener('click', (e) => { if (closeAccMenu && !bar.contains(e.target)) closeAccMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeAccMenu) closeAccMenu(); });

function showMember() {
  const menu = el('div', { className: 'bd-acc-menu', role: 'menu', hidden: true });
  const trigger = el('button', {
    type: 'button',
    className: 'bd-acc-btn',
    ariaHasPopup: 'menu',
    ariaExpanded: 'false',
    onclick: () => {
      const openNow = menu.hidden;
      menu.hidden = !openNow;
      trigger.setAttribute('aria-expanded', String(openNow));
    },
  },
    el('span', { className: 'bd-acc-dot', ariaHidden: 'true' }),
    el('strong', { textContent: me.name }),
    me.admin ? el('span', { className: 'hub-badge', textContent: t('알림/운영자 표시') }) : null,
    el('span', { className: 'bd-acc-caret', textContent: '▾', ariaHidden: 'true' }),
  );

  closeAccMenu = () => {
    if (!menu.hidden) {
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }
  };

  if (me.admin) {
    const b = el('button', {
      type: 'button',
      className: 'bd-menu-item',
      role: 'menuitem',
      textContent: t('버튼/숨긴 글 보기'),
      onclick: () => run(b, async () => {
        const on = hiddenBox.hidden;
        if (on) await showHidden();
        hiddenBox.hidden = !on;
        b.setAttribute('aria-expanded', String(on));
        closeAccMenu();
      }, '알림/불러오지 못했을 때'),
    });
    b.setAttribute('aria-expanded', 'false');
    hiddenBox.hidden = true;
    menu.append(
      b,
      el('a', { className: 'bd-menu-item', role: 'menuitem', href: 'admin.html#bans', textContent: t('버튼/제한 목록 보기') }),
      el('hr', { className: 'bd-menu-sep' }),
    );
  }

  const newsItem = el('button', { type: 'button', className: 'bd-menu-item', role: 'menuitem', textContent: t('버튼/내 글의 댓글'), onclick: () => run(newsItem, async () => { closeAccMenu(); newsBox.hidden = true; await openNews(); newsBox.scrollIntoView({ block: 'nearest' }); }, '알림/불러오지 못했을 때') });
  const outBtn = el('button', {
    type: 'button',
    className: 'bd-menu-item',
    role: 'menuitem',
    textContent: t('버튼/로그아웃'),
    onclick: () => { closeAccMenu(); signOut(); },
  });
  const leaveBtn = leaveButton();
  leaveBtn.className = 'bd-menu-item bd-menu-danger';
  leaveBtn.setAttribute('role', 'menuitem');
  menu.append(newsItem, outBtn, leaveBtn);

  bar.replaceChildren(trigger, menu);
  bar.hidden = board.now !== 'user';
  // 새 글이 맨 위에 보이도록 첫 쪽으로 돌아갑니다.
  view.replaceChildren(composer({ done: async () => { if (postNo) return location.assign(location.pathname); await load({ first: true }); return openPanel(false); } }));
  if (!$('#board').hidden) focusIn();
}

function onUser(u) {
  const was = me;
  me = u.state === 'in' ? u.me : null;
  board.signed = !!me || u.state === 'banned'; // 로그인한 사람에게는 로그인 안내를 보이지 않습니다.
  showTabs();
  if (config && u.state !== 'error') markAdmin(!!me?.admin);
  if (!me) { bar.hidden = hiddenBox.hidden = newsBtn.hidden = newsBox.hidden = true; bar.replaceChildren(); }
  if (was?.uid !== me?.uid) [...pinned, ...posts].forEach((x) => { delete x.liked; });
  if (!!was !== !!me && (posts.length || pinned.length)) show(); // 단추가 달라지므로 다시 그립니다.
  if (config && (u.state === 'in' || u.state === 'new')) flag(true);
  if (u.state === 'in') { checkNews(); return showMember(); }
  if (u.state === 'new') { showJoin(); return focusIn(); }
  if (u.state === 'banned') return showBanned(u);
  if (u.state === 'left') { flag(false); view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/다시 가입할 수 없을 때') }), el('p', { className: 'bd-note', textContent: `${t('칸 이름/다시 가입할 수 있는 때')}: ${endFmt.format(u.until)}` })); return undefined; }
  if (u.state === 'error') { showOut(); return say('알림/불러오지 못했을 때'); }
  if (!view.querySelector('.bd-check')) showOut(); // 동의 칸을 누른 직후에는 다시 그리지 않습니다.
  return undefined;
}

if (boardOn) {
  document.querySelectorAll('[data-board]').forEach((x) => { x.hidden = false; });
  document.querySelectorAll('[data-noboard]').forEach((x) => { x.hidden = true; });
  if (postNo) { $('#posts').classList.add('is-solo'); $('#board-solo').hidden = false; }
  if (!config) $('#board-demo').hidden = false;
  board.signed = !!config && !!flag();
  showTabs();
  showOut();
  if (config) {
    read = (await import('./board-read.js')).reader(config);
    if (flag()) { view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/불러오는 중') })); open().catch(() => { showOut(); say('알림/불러오지 못했을 때'); }); }
  } else await open();
  change();
}
