// 구글 로그인 게시판. 글은 누구나 보고, 로그인한 사람과 운영자가 글과 댓글을 씁니다. 목록은 community.js가 그립니다.
// 아티스트 소식도 같은 모양으로 보입니다. 소식은 관리자 페이지에서 검수한 뒤 올립니다(admin.js).
// 로그인은 account.js, 저장은 board-firebase.js, 권한은 firebase/firestore.rules가 맡습니다.
// 읽기는 로그인하면 저장소(board-read.js), 로그인하지 않으면 홈페이지 파일(board-file.js)입니다.
import { board, boardOn, draw, feeds, findVideo, focusIn, makeRow, openPanel, postNo, put, reveal, setHiddenMode, showTabs, topic } from './community.js';
import { gate, gone, me, open, start, store, watch } from './account.js';
import { MAX, shrink, tiny } from './photo.js';
import { klipy, splitGifs } from './gif.js';
import { plain } from './letters.js';
import { suggestTag } from './tag.js';
import { nextPost } from './limit.js';
import { coverBox } from './cover-box.js';
import { $, ask, button, config, el, endFmt, failed, flag, fmt, grades, levelOf, limitText, nameTag, problem, run, say, t, toast } from './ui.js';
import { appleBadge, musicLinks } from './music.js';
import { openMember } from './member.js';
import { openViewer } from './viewer.js';
import { playerUrl, splitVideos } from './youtube.js';
import { withPhotos } from './spot.js'; // 비상 글쓰기(spare.js)는 board-firebase.js가 맡습니다.
import { OLDER } from './board-read.js';
import { MAX_BODY, writer } from './writer.js';
import { KEEP } from './sweep.js';
const { klipyKey = '', hints = {}, tags = [], tagNow = {} } = JSON.parse($('#page-text')?.textContent ?? '{}').board ?? {};
const view = $('#board-view'), hiddenBox = $('#board-hidden'), hiddenTab = $('#board-hidden-tab'), hiddenDiv = $('#board-hidden-div'), rulesEl = $('#board-rules');

const BAN_DAYS = [1, 3, 7, 14, 30, 0]; // 0은 영구 제한
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium' });

const HOT = 3; // 인기 글: 최근 30일 글 가운데 좋아요가 이만큼 이상인 글을 세 개까지 보입니다. firestore.rules와 같아야 합니다.
const MAX_PINS = 3;
// 삭제한 글(sweep.js)을 누가 지웠는지와 완전히 지울 날
const GONE = { self: '쓴 사람', left: '탈퇴', admin: '관리자', post: '글과 함께' };
const dayOnly = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
const counts = new Map(); // 글 번호 → 댓글 수
const boardOf = (x) => (x.board === 'news' && !postNo ? 'news' : 'user');
const linkTo = (id) => `${location.pathname}?post=${id}`;
// 목록과 글에 쓰는 하트와 말풍선
const icon = (name) => el('span', { className: `bd-ico is-${name}`, ariaHidden: 'true' });
const hint = (text) => el('span', { className: 'bd-sr', textContent: text });
let read, live, file; // read는 지금 읽는 곳: live(저장소) 또는 file(홈페이지 파일)
let known; // 로그인했는지 알게 되면 끝나는 약속
const settled = new Promise((ok) => { known = ok; });
// 글과 댓글에 지금 등급을 함께 적습니다. 오늘 쓸 수 있는 마지막 것을 썼으면 한도에 닿았다고 알릴 글을 돌려줍니다.
const add = async (x) => {
  await store.add({ ...x, lv: levelOf(me?.xp ?? 0) });
  return usedUp(x.parent ? 'talk' : 'post');
};
const LIMIT = { like: '알림/오늘 좋아요를 다 눌렀을 때', post: '알림/오늘 글을 다 썼을 때', talk: '알림/오늘 댓글을 다 썼을 때' };
const usedUp = (kind) => { const now = me && store.quota()?.[kind]; return now && !now.left ? limitText(LIMIT[kind], now.max) : ''; };
// 저장소가 쉴 때(me.spare)는 홈페이지 파일을 보이고, 비상 접수한 내 글과 댓글을 거기에 더합니다. 다른 사람에게는 다음 배포 뒤에 보입니다.
const withMine = (xs, col, test = () => true) => {
  const own = new Map((me?.spare ? store.spared() : []).filter((x) => x.col === col && test(x)).map((x) => [x.id, { ...x, saved: true }]));
  if (!me?.spare) return xs;
  const rest = xs.filter((x) => !own.has(x.id) && !store.dropped(x.id));
  return own.size ? [...rest, ...own.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) : rest;
};
const added = (end) => (me?.spare ? say('알림/비상 접수한 뒤') : toast([t('알림/올린 뒤'), end].filter(Boolean).join(' ')));
const field = (label, input) => el('label', {}, el('span', { textContent: label }), input);

const note = (key) => el('p', { className: 'bd-note bd-pic-note', textContent: t(key) });

// 사진 고르기와 붙여 넣기. 넣는 즉시 줄여서 글을 쓰던 자리에 보여 주고(writer.js), 올릴 때 줄인 사진을 놓인 순서대로 보냅니다.
function photoPicker(body, lock) {
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', multiple: true, hidden: true });
  const countEl = el('span', { className: 'bd-pic-cnt', textContent: `0/${MAX}` });
  const trigger = el('button', { type: 'button', className: 'btn btn-ghost btn-sm bd-pic-btn', onclick: () => input.click() },
    el('span', { textContent: `📷 ${t('칸 이름/사진 이름')}` }), countEl);
  body.box.addEventListener('input', () => { countEl.textContent = `${body.count()}/${MAX}`; trigger.disabled = body.count() >= MAX; });
  const add = async (files) => {
    lock(true);
    say('알림/사진을 줄이는 중');
    let said = '';
    for (const file of files) {
      if (body.count() >= MAX) { said = '알림/사진이 너무 많을 때'; break; }
      try { const blob = await shrink(file); body.insert({ blob, url: URL.createObjectURL(blob) }); } catch (e) { said = e.message === 'photoBig' ? '알림/사진이 너무 클 때' : '알림/사진을 열 수 없을 때'; }
    }
    say(said);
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
    note: note('알림/사진 안내'),
    thumb: async () => (body.count() ? tiny(body.items()[0].blob).catch(() => undefined) : undefined),
    read: () => Promise.all(body.items().map(async (x) => new Uint8Array(await x.blob.arrayBuffer()))),
  };
}

// 말머리를 단추로 고릅니다.
function tagPicker(value, onPick) {
  const group = el('div', { className: 'bd-tag-chips', role: 'group', ariaLabel: t('칸 이름/말머리') });
  const picker = { group, value, pick(x) { picker.value = x; [...group.children].forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === x))); } };
  group.append(...tags.map((x) => el('button', { type: 'button', className: 'bd-tag-chip', textContent: x, onclick: () => { picker.pick(x); onPick?.(); } })));
  picker.pick(value);
  return picker;
}
const titleInput = (value = '') => el('input', { maxLength: 60, required: true, autocomplete: 'off', placeholder: t('칸 이름/제목'), ariaLabel: t('칸 이름/제목'), className: 'bd-title-in', value });

// 글과 영상, 사진을 적은 순서대로 놓습니다. 영상과 사진 자리에 넣을 것은 video와 photos가 만듭니다.
const inOrder = (parts, { video, photos }, className = '') => parts.map((p) => (p.video ? video(p.video) : p.photos ? photos(p) : el('p', { className, textContent: p.text })));
const canCover = (x) => x.board === 'news' && me.admin; // 앨범 표지를 고칠 수 있는 글
// 내 글 고치기. 제목, 내용, 말머리를 바꿉니다. 관리자가 올린 소식은 앨범 표지도 바꿉니다.
function editForm(x, done, cancel, getPhotos) {
  const picker = tagPicker(x.tag ?? ''), title = titleInput(x.title), body = writer({ value: x.body, count: x.photos });
  if (x.photos) getPhotos().then(body.show, (e) => console.warn(e.message));
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/고친 글 저장') });
  const pic = canCover(x) ? coverBox(x.cover, { t, run: (btn, fn) => run(btn, fn, '알림/앨범을 찾지 못했을 때'), none: () => say('알림/앨범을 찾지 못했을 때') }) : null;
  const form = el('form', { className: 'bd-form bd-edit' }, picker.group, title, body.box, body.arrange, note('알림/영상 넣기 안내'), pic?.node, x.photos ? el('p', { className: 'bd-note', textContent: t('알림/사진은 고칠 수 없을 때') }) : null, el('div', { className: 'btn-row' }, button(t('버튼/취소'), cancel), ok));
  form.onsubmit = (e) => {
    e.preventDefault();
    const to = { title: plain(title.value), body: plain(body.value), tag: picker.value };
    const said = plain(body.text); // 저장할 글자 그대로 확인합니다.
    if (!to.title || !said) return say('알림/보이는 글자가 없을 때');
    if (to.body.length > MAX_BODY) return say('알림/내용이 너무 길 때');
    if (pic && pic.get()?.img !== x.cover?.img) to.cover = pic.get(); // 바꾸지 않았으면 보내지 않습니다. 뺐으면 null입니다.
    const bad = problem(`${to.title} ${splitVideos(said).text}`);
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
      const x = { body: plain(body.value), parent, to: [...new Set([owner, replyUid])].filter((u) => u && u !== me.uid), ...(replyTo && { replyTo }) };
      if (!x.body) return say('알림/보이는 글자가 없을 때');
      if (mention && x.body === `@${mention}`) return;
      const bad = problem(splitGifs(x.body).text);
      if (bad) return say(bad);
      run(ok, async () => { const end = await add(x); form.reset(); await done(); added(end); });
    };
    return form;
  }

  // 말머리는 쓰는 내용에 맞춰 고릅니다. 영상으로 글쓰기에서는 영상 말머리입니다. 직접 고른 뒤에는 바꾸지 않습니다.
  const videoTag = tags.find((x) => x === t('칸 이름/영상 말머리'));
  const title = titleInput(), body = writer();
  const hint = el('p', { className: 'bd-note bd-tag-hint', role: 'status' });
  let byHand = false;
  const picker = tagPicker('', () => { byHand = true; hint.hidden = true; });
  const suggest = () => {
    if (byHand) return;
    picker.pick((topic.video && videoTag) || suggestTag(title.value, body.text, hints));
    const text = t(picker.value ? '알림/말머리를 추천한 뒤' : '알림/말머리 추천 안내');
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = false;
  };
  title.addEventListener('input', suggest);
  body.box.addEventListener('input', suggest);
  // 영상을 빼면, 영상이라서 고른 말머리도 다시 고릅니다.
  topic.changed = () => { if (picker.value === videoTag) byHand = false; suggest(); };
  suggest();
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/글 올리기') });
  const cancel = button(t('버튼/취소'), () => openPanel(false), 'btn btn-ghost btn-sm');
  const photos = photoPicker(body, (on) => { ok.disabled = on; });
  const rulesTitle = rulesEl?.querySelector('summary')?.textContent ?? '';
  let rulesBtn = null;
  if (rulesEl) {
    rulesEl.dataset.inline = '1';
    rulesEl.open = false;
    rulesBtn = el('button', {
      type: 'button',
      className: 'bd-rules-btn',
      textContent: `▸ ${rulesTitle}`,
      ariaExpanded: 'false',
      onclick: () => {
        rulesEl.open = !rulesEl.open;
        rulesBtn.setAttribute('aria-expanded', String(rulesEl.open));
        rulesBtn.textContent = `${rulesEl.open ? '▾' : '▸'} ${rulesTitle}`;
      },
    });
  }
  // 오늘 남은 글 수를 보입니다. 다 올렸거나 다음 글까지 기다려야 하면 언제 다시 올릴 수 있는지 미리 알리고, 그때가 되면 안내를 지웁니다.
  const wait = el('p', { className: 'bd-note', hidden: true });
  let timer;
  const tell = () => {
    clearTimeout(timer);
    photos.trigger.hidden = photos.note.hidden = !!me.spare;
    if (me.spare) { wait.hidden = false; wait.textContent = t('알림/비상 접수 안내'); return; }
    const now = store.quota();
    wait.hidden = !now;
    if (!now) return;
    const { left, max } = now.post, lv = levelOf(me.xp), until = left && nextPost(me.postAt, grades[lv - 1].gap);
    wait.replaceChildren(el('strong', { textContent: `${t('알림/오늘 남은 글')} ${left}/${max}` }), ` · Lv.${lv} ${grades[lv - 1].name}`, ...(left && !until ? [] : [el('br'), left ? `${t('알림/글 간격이 모자랄 때')} ${fmt.format(until)}` : limitText(LIMIT.post, max)]));
    if (until) timer = setTimeout(tell, until - Date.now() + 500);
  };
  tell();
  const topRow = el('div', { className: 'bd-composer-top' }, picker.group, hint);
  const foot = el('div', { className: 'bd-foot' },
    el('div', { className: 'bd-foot-left' }, photos.trigger, photos.input, rulesBtn),
    el('div', { className: 'bd-foot-right' }, cancel, ok));
  const form = el('form', { className: 'bd-form bd-composer' }, wait, topRow, title, body.box, body.arrange, el('p', { className: 'bd-lyrics' }, `${t('알림/가사 안내')} `, el('a', { href: '#lyrics-why', textContent: t('버튼/가사 설명 보기') })), foot, note('알림/영상 넣기 안내'), photos.note);
  form.addEventListener('paste', photos.paste);
  form.onsubmit = (e) => {
    e.preventDefault();
    const x = { body: plain(body.value), title: plain(title.value), tag: picker.value, ...(topic.video && { video: topic.video.id }) };
    const said = plain(body.text); // 저장할 글자 그대로 확인합니다.
    if (!x.title || !said) return say('알림/보이는 글자가 없을 때');
    if (x.body.length > MAX_BODY) return say('알림/내용이 너무 길 때');
    const bad = problem(`${x.title} ${splitVideos(said).text}`);
    if (bad) return say(bad);
    if (!x.tag) { say('알림/말머리를 고르지 않았을 때'); picker.group.firstChild?.focus(); return; }
    run(ok, async () => {
      const end = await add({ ...x, photos: await photos.read(), thumb: await photos.thumb() });
      form.reset();
      body.clear();
      topic.clear();
      byHand = false;
      suggest();
      tell();
      await done();
      added(end);
    });
  };
  return form;
}

// 별명을 누르면 그 사람이 쓴 글과 댓글을 봅니다. 로그인하지 않았거나 저장소가 쉴 때는 홈페이지 파일에서 별명으로 찾습니다.
async function seeMember(x) {
  let { uid } = x;
  const on = me && !me.spare;
  try { if (on) uid ??= await store.uidOf(x.name); } catch (e) { console.warn(e.code ?? e.message); }
  const boss = on && me.admin && uid && {
    member: () => store.member(uid),
    wiped: (next) => store.wiped(uid, next),
    card: (y, redraw) => card(y, async () => { await redraw(); await load(boardOf(y)); if (!hiddenBox.hidden) await showHidden(); }, { plain: true }),
    ban: (who, { away, done }) => (uid === me.uid ? [] : banTool({ ...who, uid }, async () => { await load('user'); }, { away, done })),
  };
  return openMember({ ...x, uid }, { get: (col, after) => (on && uid ? store.wrote(uid, col, after) : (file ?? read).by(x.name, col, after)), boss });
}
const who = (x) => nameTag(x, (y) => seeMember(y));

// 이용 제한: 기간을 골라 제한합니다. 칸을 표시하면 그 사람의 글과 댓글도 모두 지웁니다. away는 탈퇴한 사람이라 글이 이미 삭제된 것이고, done은 제한한 뒤에 할 일입니다.
function banTool(x, refresh, { away = false, done } = {}) {
  const days = el('select', { ariaLabel: t('칸 이름/제한 기간') }, ...BAN_DAYS.map((d) => el('option', { value: d, selected: away && !d, textContent: d ? `${d}일` : t('칸 이름/영구 제한') })));
  const all = el('input', { type: 'checkbox' });
  const ok = button(t('버튼/제한하기'), async () => await ask(`${x.name} · ${days.selectedOptions[0].textContent}\n${t(all.checked ? '알림/제한하고 글 지우기 확인' : '알림/이용 제한 확인')}`, t('버튼/제한하기'), { title: t('버튼/이용 제한'), danger: true }) && run(ok, async () => {
    const wipe = all.checked;
    await store.ban(x, Number(days.value));
    if (wipe) { await store.sweep(x); await refresh(); }
    box.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    await done?.();
    say(wipe ? '알림/제한하고 글을 지운 뒤' : '알림/이용을 제한한 뒤');
  }));
  const box = el('span', { className: 'bd-ban', hidden: true }, days, away ? null : el('label', { className: 'bd-check' }, all, el('span', { textContent: t('칸 이름/글 모두 지우기') })), ok);
  const open = button(t(away ? '버튼/블랙 등록' : '버튼/이용 제한'), () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) days.focus(); }, 'bd-link');
  open.setAttribute('aria-expanded', 'false');
  return [open, box];
}

// 관리자가 남의 글의 말머리를 바로잡습니다.
function tagTool(x) {
  const pickTag = el('select', { ariaLabel: t('칸 이름/말머리') }, ...tags.map((v) => el('option', { textContent: v, selected: v === x.tag })));
  const ok = button(t('버튼/바꾸기'), () => run(ok, async () => { await store.retag(x, pickTag.value); x.tag = pickTag.value; show(boardOf(x)); say('알림/말머리를 바꾼 뒤'); }));
  const box = el('span', { className: 'bd-ban bd-retag', hidden: true }, pickTag, ok);
  const open = button(t('버튼/말머리 바꾸기'), () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) pickTag.focus(); }, 'bd-link');
  open.setAttribute('aria-expanded', 'false');
  return [open, box];
}

// 게시글 관리 아이콘 (공유 · 수정 · 삭제 · 고정)
const ACT_ICO = {
  share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  del: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
};
function iconAction(ico, label, onclick, cls = '') {
  const b = el('button', { type: 'button', className: `bd-ico-btn${cls ? ` ${cls}` : ''}`, ariaLabel: label, innerHTML: ACT_ICO[ico], onclick });
  b.dataset.tip = label;
  return b;
}

// 신고, 삭제, 관리자 단추. 로그인하지 않으면 나오지 않습니다.
function actions(x, refresh) {
  if (!me || (x.saved && !x.mine)) return [];
  const list = [], isPost = x.col === 'posts';
  const link = (key, fn, why) => { const b = button(t(key), async () => (!why || await ask(t(why), t(key))) && fn(b), 'bd-link'); list.push(b); };
  const icoBtn = (ico, key, fn, cls = '') => { const b = iconAction(ico, t(key), () => fn(b), cls); list.push(b); };
  const sure = () => ask(t(isPost ? '알림/삭제 확인' : '알림/댓글 삭제 확인'), t('버튼/삭제하기'), { title: t(isPost ? '칸 이름/글 삭제' : '칸 이름/댓글 삭제'), danger: true });
  if (x.uid !== me.uid && !x.hidden) link('버튼/신고', (b) => run(b, async () => { await store.report(x); say('알림/신고한 뒤'); b.remove(); }, '알림/이미 신고했을 때'), '알림/신고 확인');
  // 삭제한 글과 댓글(숨긴 글 목록에서만 보입니다). 탈퇴한 사람의 것은 되살릴 수 없고, 글과 함께 삭제된 댓글은 글을 되살리면 돌아옵니다.
  if (x.gone) {
    if (!['left', 'post'].includes(x.goneBy)) link('버튼/되살리기', (b) => run(b, async () => { await store.revive(x); await refresh(); say('알림/되살린 뒤'); }, '알림/되살리지 못했을 때'), '알림/되살리기 확인');
    list.push(button(t('버튼/완전히 지우기'), async (e) => { const b = e.currentTarget; if (await ask(t('알림/완전히 지우기 확인'), t('버튼/완전히 지우기'), { danger: true })) run(b, async () => { await store.erase(x); await refresh(); say('알림/완전히 지운 뒤'); }); }, 'bd-link is-danger'));
    return list;
  }
  if (x.mine) { icoBtn('del', '버튼/삭제', async (b) => await sure() && run(b, async () => { await store.remove(x); await refresh(); say('알림/삭제한 뒤'); }), 'is-danger'); return list; }
  if (x.uid === me.uid || me.admin) icoBtn('del', '버튼/삭제', async (b) => await sure() && run(b, async () => { await store.remove(x); await refresh(); say('알림/삭제한 뒤'); }), 'is-danger');
  if (me.admin && !me.spare && !x.hidden) link('버튼/숨기기', (b) => run(b, async () => { await store.hide(x); await refresh(); say('알림/숨긴 뒤'); }), '알림/숨기기 확인');
  if (me.admin && x.hidden) link('버튼/다시 보이기', (b) => run(b, async () => { await store.restore(x); await refresh(); say('알림/다시 보인 뒤'); }));
  if (me.admin && isPost && !x.hidden) {
    icoBtn('pin', x.pin ? '버튼/고정 풀기' : '버튼/고정하기', (b) => {
      if (!x.pin && feeds[boardOf(x)].pinned.length >= MAX_PINS) return say('알림/고정한 글이 너무 많을 때');
      return run(b, async () => { await store.pin(x, !x.pin); await load(boardOf(x), { first: !x.pin }); say(x.pin ? '알림/고정을 푼 뒤' : '알림/고정한 뒤'); });
    }, x.pin ? 'is-on' : '');
  }
  if (me.admin && x.uid !== me.uid) list.push(...(isPost && !x.hidden ? tagTool(x) : []), ...banTool(x, refresh));
  return list;
}
// 사진. 누르면 크게 보고 옆으로 넘깁니다. spots는 [넣을 상자, 그 상자에 들어갈 사진 번호들]입니다.
const photoSpots = () => {
  const spots = [];
  return { spots, photos: ({ photos: nums, stack, align }) => { const box = el('div', { className: `bd-pics${stack ? ' is-stack' : ''}${align ? ` is-${align}` : ''}` }); spots.push([box, nums]); return box; } };
};
async function drawPhotos(spots, get) {
  let urls;
  try { urls = await get(); } catch (e) { spots.forEach(([box], i) => { box.textContent = i ? '' : t(`알림/${{ soon: '사진을 옮기는 중일 때', old: '사진이 너무 오래됐을 때' }[e.message] ?? '사진을 불러오지 못했을 때'}`); }); throw e; }
  const order = urls.flatMap((src, i) => (src ? [i] : [])), all = order.map((i) => urls[i]);
  const label = { photo: t('칸 이름/사진 이름'), prev: t('버튼/이전 사진'), next: t('버튼/다음 사진'), close: t('버튼/사진 닫기') };
  spots.forEach(([box, nums]) => box.replaceChildren(...nums.filter((i) => urls[i]).map((i) => {
    const src = urls[i];
    const b = el('button', { type: 'button', className: 'bd-pic', ariaHasPopup: 'dialog', onclick: () => openViewer(all, order.indexOf(i), label) }, el('img', { src, alt: `${t('칸 이름/사진 이름')} ${i + 1}`, onerror: () => b.remove() }));
    return b;
  })));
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
function card(x, refresh, { onReply, isSub = false, names, plain: still = false } = {}) {
  const { spots, photos } = photoSpots(), post = x.title ? inOrder(withPhotos([{ text: x.body }], x.photos), { photos }, 'bd-body') : [];
  if (spots.length) drawPhotos(spots, () => store.photos(x)).catch((e) => console.warn(e.code ?? e.message));
  const replyBtn = onReply ? button(t('버튼/답글'), onReply, 'bd-link bd-reply-btn') : null;
  const actList = [replyBtn, ...actions(x, refresh)].filter(Boolean);
  const said = x.title ? { text: '', gifs: [] } : splitGifs(x.body);
  const content = el('div', { className: 'bd-c-main' },
    x.gone ? el('p', { className: 'bd-gone' }, el('strong', { textContent: t(`칸 이름/삭제 ${GONE[x.goneBy]}`) }), ` · ${fmt.format(x.goneAt)} · ${dayOnly.format(x.goneAt.getTime() + KEEP * 864e5)}${t('칸 이름/완전히 지울 날')}`) : null,
    x.title ? el('h3', { textContent: x.title }) : null,
    el('div', { className: 'bd-meta' }, still ? nameTag(x) : who(x), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
    said.text ? el('p', { className: 'bd-body' }, ...formatCommentBody(said.text, names)) : null,
    ...said.gifs.map(gifBox),
    ...post,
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
  const li = card(x, load, { isSub: depth > 0, names, onReply: x.saved && !me?.spare ? null : openReply });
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

// 좋아요 단추. 내 글에도 누를 수 있고, 다시 누르면 취소합니다. 로그인하지 않았으면 로그인 칸을 엽니다.
// 몇 번을 다시 눌러도 저장소에는 글마다 하루에 한 번만 적습니다(likes.js). 하루 횟수는 처음 누르는 글에만 씁니다.
function likeButton(x, redraw) {
  const num = el('span');
  const b = el('button', { type: 'button', className: 'bd-like' }, icon('heart'), el('span', { textContent: t('버튼/좋아요') }), num);
  const draw = () => { num.textContent = x.likes ? String(x.likes) : ''; b.setAttribute('aria-pressed', String(!!x.liked)); redraw(); };
  b.onclick = () => {
    if (!me) return openPanel();
    return run(b, async () => {
      const on = !x.liked, before = store.quota()?.like.left, likes = await store.like(x, on), now = store.quota()?.like;
      Object.assign(x, { liked: on, likes });
      draw();
      drawHot();
      // 눌렀는지 취소했는지 바로 알립니다. 취소는 다른 색입니다. 하루 횟수를 썼으면 남은 횟수도 알립니다.
      const spent = now && now.left < before;
      toast([t(on ? '알림/좋아요를 누른 뒤' : '알림/좋아요를 취소한 뒤'), spent && (usedUp('like') || `${t('알림/오늘 남은 좋아요')} ${now.left}/${now.max}`)].filter(Boolean).join(' '), { cancel: !on, icon: on ? '♥' : '♡' });
    });
  };
  draw();
  return { button: b, check: async () => { if (me && x.liked === undefined) { x.liked = await store.liked(x); draw(); } } };
}

// 글 하나의 주소를 보냅니다. 휴대폰에서는 보낼 앱을 고르고, PC에서는 주소를 복사합니다.
async function share(x) {
  const url = new URL(linkTo(x.id), location.href).href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: x.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); say('알림/주소를 복사한 뒤'); } catch { toast(`${t('알림/주소를 복사하지 못했을 때')}\n${url}`, { err: true, stay: true }); }
}

// 인기 글
const hotBox = $('#board-hot');
let hotOn = false;
function drawHot() {
  const from = Date.now() - 30 * 864e5;
  const { hots, pinned, posts } = feeds.user;
  const top = postNo ? [] : [...new Map([...hots, ...pinned, ...posts].map((x) => [x.id, x])).values()].filter((x) => x.likes >= HOT && x.at > from).sort((a, b) => b.likes - a.likes || b.at - a.at).slice(0, 3);
  hotBox.hidden = !hotOn || !top.length;
  hotBox.querySelector('ol').replaceChildren(...top.map((x) => el('li', {}, el('button', { type: 'button', onclick: () => reveal(x.id) }, el('span', { textContent: x.title }), el('small', {}, icon('heart'), hint(t('버튼/좋아요')), String(x.likes))))));
}

// 지금 보이는 글의 댓글 수만 셉니다.
const drawn = new Map(); // 글 번호 → 숫자를 다시 그리는 함수
let counting;
board.shown = (rows, plain, typing) => {
  hotOn = plain;
  drawHot();
  const go = () => rows.forEach(({ dataset: { id } }) => {
    if (counts.has(id) || !drawn.has(id)) return;
    counts.set(id, 0);
    drawn.get(id).from.count(id).then((n) => { counts.set(id, n); drawn.get(id)?.(); }, (e) => { console.warn(e.message); });
  });
  clearTimeout(counting);
  if (typing) counting = setTimeout(go, 500); else go(); // 검색어를 치는 동안 스쳐 가는 글은 세지 않습니다.
};

// 목록에 보이는 한 줄. 좋아요와 댓글 수가 바뀌면 drawNums로 다시 그립니다.
function headOf(x) {
  // 아직 저장소에 적지 않은 내 좋아요가 있으면 좋아요 수에 더해 보입니다.
  const mine = me && !x.shifted && store.heldLike(x.id);
  if (mine) Object.assign(x, { liked: mine.on, likes: Math.max(0, (x.likes ?? 0) + mine.shift), shifted: true });
  const nums = el('span', { className: 'cb-nums' });
  const drawNums = () => {
    const n = counts.get(x.id);
    nums.replaceChildren(...[['heart', '버튼/좋아요', x.likes], ['talk', '칸 이름/댓글', n > 99 ? '99+' : n]].flatMap(([name, key, v]) => (v ? [el('span', {}, icon(name), hint(t(key)), String(v))] : [])));
  };
  drawNums.from = x.saved ? file : read;
  drawn.set(x.id, drawNums);
  drawNums();
  return { drawNums, head: {
    key: dayKey.format(x.at), id: x.id, tag: x.tag ?? '', title: x.title, pics: x.photos ? `${t('칸 이름/사진 이름')} ${x.photos}` : '', who: who(x), date: dayKey.format(x.at).slice(0, 10), at: endFmt.format(x.at), edited: x.editedAt ? t('알림/고친 표시') : '',
    pin: x.pin ? t('알림/고정 표시') : '', thumb: x.thumb && `data:image/jpeg;base64,${x.thumb}`, nums,
  } };
}
// 채널 영상으로 쓴 글은 영상 그림을 목록에 보입니다.
function addPicture(node, x, videos) {
  const pictureOf = (id) => node.picture(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`);
  if (!x.photos && videos.length) pictureOf(videos[0].id);
  else if (x.video && !x.photos) findVideo(x.video).then((v) => v && pictureOf(v.id));
}

// 글 한 줄. 영상과 댓글은 글을 펼칠 때 불러옵니다.
function postRow(x) {
  const video = el('div', { className: 'bd-video' }), comments = el('ul', { className: 'bd-list bd-c-list' });
  const countBadge = el('span', { className: 'bd-c-count' }), { head, drawNums } = headOf(x);
  const like = likeButton(x, drawNums), shareBtn = iconAction('share', t('버튼/공유'), () => share(x));
  const expandedSet = new Set(), from = x.saved ? file : read;

  const load = async () => {
    const xs = withMine(await (me?.spare ? file : from).comments(x.id), 'comments', (c) => c.parent === x.id);
    if (x.saved || me?.spare) xs.forEach((c) => { c.saved = true; }); // 홈페이지 파일에서 읽은 댓글에는 답글과 신고 단추를 두지 않습니다.
    countBadge.textContent = xs.length ? String(xs.length) : '';
    counts.set(x.id, xs.length);
    drawNums();
    // 오래된 글은 홈페이지 파일에 예전 댓글이 없습니다(board-file.js).
    const none = (key) => el('li', { className: 'bd-empty', textContent: t(key) }), tail = x.part ? [none(x.saved ? '알림/불러오지 못했을 때' : '알림/오래된 글을 볼 때')] : [];
    if (!xs.length) {
      comments.replaceChildren(...(x.part ? tail : [none('알림/댓글이 없을 때')]));
      return;
    }
    // 윗댓글이 지워졌으면 남은 답글을 댓글로 보입니다.
    const ids = new Set(xs.map((c) => c.id)), names = new Set(xs.map((c) => c.name)), kids = new Map(), roots = [];
    for (const c of xs) {
      if (!ids.has(c.replyTo)) roots.push(c);
      else kids.set(c.replyTo, [...(kids.get(c.replyTo) ?? []), c]);
    }
    comments.replaceChildren(...roots.map((c) => renderThread(c, { post: x, load, expandedSet, names, kids })), ...tail);
  };
  const reply = x.saved && !me?.spare ? null : me ? composer({ parent: x.id, owner: x.uid, done: load }) : button(t('버튼/댓글 로그인'), () => openPanel());
  // 고치는 동안에는 글과 단추 대신 고치는 칸을 보입니다.
  // 유튜브 링크는 그 자리에 영상으로 보입니다. 접으면 플레이어를 없애 소리가 계속 나지 않게 합니다.
  const said = splitVideos(x.body), players = new Map(said.videos.map((v) => [v, el('div', { className: 'bd-players' })]));
  // 사진도 글에 적어 둔 자리에 놓습니다(spot.js). 같은 사진을 글을 고칠 때도 씁니다.
  const { spots, photos } = photoSpots(), rich = players.size || x.photos;
  const text = rich ? el('div', { className: 'bd-flow' }, ...inOrder(withPhotos(players.size ? said.parts : [{ text: said.text }], x.photos), { video: (v) => players.get(v), photos })) : el('p', { textContent: said.text, hidden: !said.text });
  let urls = null;
  // 방금 올린 내 사진은 홈페이지 파일로 옮기기 전에도 이 화면에서 바로 보입니다.
  // 관리자는 파일에 없는 사진도 저장소에서 봅니다.
  const filePhotos = () => from.photos(x).catch((e) => { if (me?.admin && ['soon', 'old'].includes(e.message)) return store.photos(x); throw e; });
  const getPhotos = () => { urls ??= Promise.resolve(store?.shots?.(x.id) ?? filePhotos()).catch((e) => { urls = null; throw e; }); return urls; };
  const play = (on) => players.forEach((spot, v) => spot.replaceChildren(...(on ? [el('iframe', { className: v.short ? 'is-short' : '', src: playerUrl(v), title: t('칸 이름/유튜브 영상'), loading: 'lazy', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin' })] : [])));
  const startEdit = () => {
    if (x.reports > 0 && !me.admin) return say('알림/신고된 글을 고치려 할 때'); // firestore.rules의 isEdit와 같습니다.
    const act = text.parentElement.querySelector(':scope > .bd-act');
    const old = canCover(x) ? cover : null; // 고치는 칸에 표지가 나오므로 글의 표지는 잠깐 숨깁니다.
    const back = () => { form.remove(); act.hidden = false; text.hidden = !rich && !said.text; play(box.open); if (old) old.style.display = ''; };
    const form = editForm(x, () => show(boardOf(x)), back, getPhotos);
    text.hidden = act.hidden = true;
    play(false);
    if (old) old.style.display = 'none';
    text.before(form);
    return form.querySelector('.bd-title-in').focus();
  };
  const sources = x.sources?.length ? el('p', { className: 'bd-src' }, el('span', { textContent: t('칸 이름/출처') }), ...x.sources.map((href) => el('a', { href, target: '_blank', rel: 'noopener nofollow', textContent: new URL(href).hostname.replace(/^www\./, '') }))) : null;
  // 소식의 앨범 표지(cover.js)와 음원 서비스(music.js). 맨 위는 Apple Music 공식 배지이고, 나머지는 배지와 같은 모양으로 만든 칸입니다.
  const go = { target: '_blank', rel: 'noopener noreferrer nofollow' };
  const listen = ({ name, href, icon: src }) => {
    const label = name + t('버튼/다른 곳에서 듣기');
    return el('a', { ...go, className: 'bd-tile', href, title: label, ariaLabel: label }, el('img', { src, alt: '', width: 32, height: 32, loading: 'lazy' }), el('span', { textContent: name }));
  };
  const cover = x.cover ? el('figure', { className: 'bd-cover' }, el('img', { src: x.cover.img, alt: x.cover.name, width: 600, height: 600, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: () => cover.remove() }),
    el('div', { className: 'bd-listen' },
      el('a', { ...go, className: 'bd-apple', href: x.cover.link }, el('img', { src: appleBadge, alt: `Apple Music${t('버튼/앨범 듣기')}`, width: 121, height: 41, loading: 'lazy' })),
      ...musicLinks(x.cover).map(listen)),
    el('figcaption', { textContent: x.cover.name })) : null;
  const editBtn = me && me.uid === x.uid && !x.saved ? iconAction('edit', t('버튼/고치기'), startEdit) : null;
  const node = makeRow({
    ...head,
    body: [cover, text, video, sources, el('div', { className: 'bd-act' }, x.saved ? null : like.button, shareBtn, ...(editBtn ? [editBtn] : []), ...actions(x, async () => { const f = feeds[boardOf(x)]; for (const k of ['posts', 'pinned', 'hots', 'all']) if (Array.isArray(f[k])) f[k] = f[k].filter((y) => y.id !== x.id); show(boardOf(x)); })),
      el('div', { className: 'bd-replies' }, el('div', { className: 'bd-replies-head' }, el('h3', { textContent: t('버튼/댓글 보기') }), countBadge), comments, reply)],
  });
  node.post = x; // 검색할 때 봅니다(community.js).
  addPicture(node, x, said.videos);
  const box = node.firstElementChild;
  if (players.size) box.addEventListener('toggle', () => play(box.open && !text.hidden));
  let done = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || done) return;
    done = true;
    comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
    if (!x.saved) like.check().catch((e) => console.warn(e.code ?? e.message));
    if (spots.length) drawPhotos(spots, getPhotos).catch((e) => { console.warn(e.message); done = false; });
    if (x.video && !said.videos.some((v) => v.id === x.video)) findVideo(x.video).then((v) => v && video.replaceChildren(el('a', { href: `https://youtu.be/${v.id}`, target: '_blank', rel: 'noopener' }, el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', width: 80, height: 45 }), el('span', { textContent: v.title }))));
    try { await load(); } catch (e) { console.warn(e.message); done = false; comments.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오지 못했을 때') })); }
  });
  return node;
}

// 검색용 목록에서 찾은 글 한 줄. 로그인했으면 펼칠 때 저장소에서 지금 글을 읽어(한 번) 바꿔 놓습니다. 그 사이에 고치거나 지웠을 수 있고, 목록에는 회원 번호가 없어 고치기와 신고를 할 수 없습니다.
function foundRow(x, feed) {
  const wait = el('p', { className: 'bd-empty', textContent: t('알림/불러오는 중') }), node = makeRow({ ...headOf(x).head, body: [wait] }), box = node.firstElementChild;
  addPicture(node, x, splitVideos(x.body).videos);
  let busy = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || busy) return;
    busy = true;
    wait.textContent = t('알림/불러오는 중');
    let now = null;
    // 저장소가 멈췄으면 홈페이지 파일에 있는 글을 읽기만 하게 보입니다.
    try { now = await live.get(x.id); } catch (e) { console.warn(e.message); now = await file.get(x.id).catch(() => null); if (now) now.saved = true; }
    busy = false;
    if (feed.found.get(x.id) !== node) return; // 그 사이에 목록을 다시 그렸습니다.
    if (!now) { wait.textContent = t('알림/글을 볼 수 없을 때'); return; }
    Object.assign(now, { tag: tagNow[now.tag] ?? now.tag, now: true });
    feed.all = feed.all.map((y) => (y.id === now.id ? now : y));
    const full = postRow(now), focused = node.contains(document.activeElement);
    full.hidden = node.hidden;
    full.firstElementChild.open = box.open;
    feed.found.set(x.id, full);
    node.replaceWith(full);
    if (focused) full.querySelector('summary').focus({ preventScroll: true });
  });
  return node;
}
for (const [name, feed] of Object.entries(feeds)) {
  feed.row = (x) => {
    if (!feed.found.has(x.id)) {
      const node = feed.from === live && !x.saved && !x.now ? foundRow(x, feed) : postRow(x);
      if (feed.opened?.delete(x.id)) node.firstElementChild.open = true;
      feed.found.set(x.id, node);
    }
    return feed.found.get(x.id);
  };
  // 검색할 글 전부. 홈페이지 파일에서 받으므로 저장소의 무료 한도를 쓰지 않습니다. 받지 못하면 "글 더 보기"로 찾습니다.
  feed.find = async () => {
    const turn = {};
    Object.assign(feed, { all: 'wait', turn });
    const all = await file[feed.from === live && !feed.saved ? 'words' : 'search'](name).catch((e) => { console.warn(e.message); return false; });
    if (feed.turn !== turn) return; // 그 사이에 목록을 다시 불러왔습니다.
    if (all) all.forEach((x) => { x.tag = tagNow[x.tag] ?? x.tag; x.saved = !!(feed.saved || me?.spare); });
    feed.all = all;
    feed.cut = !!all && all.length >= OLDER; // 목록에 다 담지 못한 더 오래된 글은 "글 더 보기"로 찾습니다.
    if (board.now === name) draw();
  };
}

// 다시 그려도 펼쳐 둔 글은 그대로 둡니다.
const show = (name, first = false) => {
  const { posts, pinned, nodes: old = [], found } = feeds[name];
  const opened = new Set(first ? [] : [...old, ...found.values()].filter((n) => n.firstElementChild.open).map((n) => n.dataset.id));
  found.clear();
  feeds[name].opened = opened;
  if (postNo) posts.forEach((x) => opened.add(x.id));
  const nodes = [...pinned, ...posts.filter((x) => !pinned.some((y) => y.id === x.id))].map(postRow);
  nodes.forEach((n) => { if (opened.has(n.dataset.id)) n.firstElementChild.open = true; });
  feeds[name].nodes = nodes;
  put(name, nodes, { first });
};
async function load(name, { append = false, first = false } = {}) {
  const feed = feeds[name];
  if (feed.loading) return undefined;
  feed.loading = true;
  await settled;
  if (me?.spare) { read = file; reader = me.uid; } // 보고 있는 동안 저장소가 쉬었습니다.
  const from = read, who = reader;
  // 글 하나만 여는 주소면 그 글만 불러옵니다. 파일에 없으면 방금 올라온 글일 수 있습니다.
  const one = async (src) => { const [x] = withMine([await src.get(postNo)].filter(Boolean), 'posts', (y) => y.id === postNo); feed.none = src === file ? '알림/파일에 글이 없을 때' : '알림/글을 볼 수 없을 때'; if (x) document.title = `${x.title} | ${document.title.split(' | ').at(-1)}`; return { items: x ? [x] : [] }; };
  const fetchFrom = async (src) => {
    const got = await Promise.all([postNo ? one(src) : src.list(append ? feed.last : null, name), append || postNo ? feed.pinned : src.pins(name), append || postNo || name !== 'user' ? feed.hots : src.hots()]);
    if (me?.spare && name === 'user' && !append && !postNo) got[0].items = withMine(got[0].items, 'posts');
    [...got[0].items, ...got[1], ...got[2]].forEach((x) => { x.tag = tagNow[x.tag] ?? x.tag; x.saved = !!me?.spare; });
    return got;
  };
  try {
    const [got, pins, top] = await fetchFrom(from);
    feed.pinned = pins;
    feed.hots = top;
    if (!append) { counts.clear(); Object.assign(feed, { all: null, turn: null }); }
    feed.posts = append ? [...feed.posts, ...got.items] : got.items;
    feed.last = got.last;
    feed.oldest = got.oldest ? dayKey.format(got.oldest) : '';
    feed.next = got.more ? () => load(name, { append: true }) : null;
    feed.older = !!(got.more || got.older);
    feed.failed = false;
    feed.saved = !!me?.spare;
    $('#board-saved').textContent = t(me?.spare ? '알림/비상 접수 중일 때' : '알림/저장해 둔 글을 보일 때');
    feed.from = from;
  } catch (e) {
    // 게시판 글을 못 불러와도 유튜브 글은 그대로 볼 수 있습니다.
    console.warn(e.message);
    feed.next = null;
    // 저장소가 멈췄으면 홈페이지 파일에 있는 글을 읽기만 하게 보입니다. 저장소에서 읽어 둔 글이 있으면 그대로 둡니다.
    if (live && from === live && feed.from !== live) {
      const [got, pins, top] = await fetchFrom(file).catch((err) => { console.warn(err.message); return [{ items: [] }, [], []]; });
      [...got.items, ...pins, ...top].forEach((x) => { x.saved = true; });
      Object.assign(feed, { posts: got.items, pinned: pins, hots: top, saved: got.items.length > 0, last: got.last, older: !!(got.more || got.older), all: null, turn: null });
    }
    feed.failed = !feed.saved;
  }
  feed.loading = false;
  if (from !== read || who !== reader) return load(name, { first }); // 읽는 사이에 로그인 상태가 바뀌었으면 다시 읽습니다.
  const opening = postNo && !feed.ready;
  feed.ready = true;
  show(name, first);
  if (opening) $('#posts').scrollIntoView({ block: 'start', behavior: 'instant' }); // 주소로 연 글이 바로 보이게 합니다.
  return undefined;
}
// 로그인하면 저장소에서, 로그아웃하면 홈페이지 파일에서 다시 읽습니다.
// 비상 접수 중에는 내 글을 더해 보이므로(withMine), 같은 파일을 보더라도 사람이 바뀌면 다시 읽습니다.
let reader = '';
function readFrom(src) {
  const who = me?.spare ? me.uid : '', moved = read !== src || reader !== who;
  read = src;
  reader = who;
  known();
  if (moved) for (const name of Object.keys(feeds)) if (feeds[name].ready) load(name);
}
const syncHiddenTab = () => {
  const showTab = !!me?.admin && !me.spare && board.now === 'user' && !postNo;
  if (hiddenTab) hiddenTab.hidden = !showTab;
  if (hiddenDiv) hiddenDiv.hidden = !showTab;
  if (!showTab) {
    hiddenBox.hidden = true;
    hiddenTab?.setAttribute('aria-pressed', 'false');
    if (board.hiddenMode) setHiddenMode(false);
  }
};

// 유튜브 커뮤니티와 아티스트 소식은 일반 회원이 글을 쓰지 않으므로 글쓰기 단추를 숨깁니다.
const change = () => {
  say('');
  const isUser = board.now === 'user';
  $('#cb-write').hidden = !isUser;
  syncHiddenTab();
  $('#board-news-go').hidden = board.now !== 'news' || !me?.admin;
  newsBtn.hidden = !isUser || !me || !fresh;
  if (!isUser) newsBox.hidden = true;
  if (feeds[board.now] && !feeds[board.now].ready) load(board.now);
};
board.onchange = change;
board.onExitHidden = () => {
  hiddenBox.hidden = true;
  hiddenTab?.setAttribute('aria-pressed', 'false');
};

// 내 글과 내 댓글에 달린 새 댓글. 새 것이 있을 때만 단추가 보이고, 지난 것은 내 정보에서 봅니다.
const newsBtn = $('#board-news'), newsBox = $('#board-news-list');
let fresh = 0;
const drawNews = () => { newsBtn.textContent = `${t('버튼/새 댓글')} ${fresh >= 50 ? '50+' : fresh}`; newsBtn.hidden = !fresh || !me || board.now !== 'user'; };
async function checkNews() {
  try { fresh = (await store.news()).length; } catch (e) { fresh = 0; console.warn(e.code ?? e.message); }
  drawNews();
  // 새 댓글이 늘었을 때만 알립니다. 화면을 옮길 때마다 되풀이하지 않습니다.
  let told = 0;
  try { told = Number(sessionStorage.getItem('yeeul-news')) || 0; sessionStorage.setItem('yeeul-news', fresh); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (fresh > told) toast(`${t('알림/새 댓글이 왔을 때')} ${fresh >= 50 ? '50+' : fresh}개`, { act: [t('버튼/댓글 확인'), () => location.assign('me.html#inbox')] });
}
async function openNews() {
  if (!newsBox.hidden) { newsBox.hidden = true; newsBtn.setAttribute('aria-expanded', 'false'); return drawNews(); }
  const xs = await store.inbox();
  newsBox.replaceChildren(...(xs.length ? xs.map((x) => el('li', { className: x.fresh ? 'is-new' : '' }, el('a', { href: linkTo(x.parent) },
    el('span', { className: 'bd-meta' }, nameTag(x), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }), x.fresh ? el('span', { className: 'bd-new', textContent: t('알림/새 댓글 표시') }) : null),
    el('span', { className: 'bd-news-body', textContent: x.body }), el('small', { textContent: x.title })))) : [el('li', { className: 'bd-empty', textContent: t('알림/온 댓글이 없을 때') })]));
  newsBox.hidden = false;
  newsBtn.setAttribute('aria-expanded', 'true');
  if (fresh) { fresh = 0; await store.seen(); }
  return undefined;
}
newsBtn.onclick = () => run(newsBtn, openNews, '알림/불러오지 못했을 때');
// 왼쪽 메뉴에서 알림을 확인했으면 이 단추도 지웁니다.
document.addEventListener('yeeul-seen', () => { if (newsBox.hidden) { fresh = 0; drawNews(); } });

// 숨긴 글과, 그 아래에 삭제한 글(30일 보관). 관리자만 봅니다.
async function showHidden() {
  const [xs, first] = await Promise.all([store.hidden(), store.gone()]);
  const one = (x) => card(x, async () => { await showHidden(); await load(boardOf(x)); });
  const head = (key, n) => { const count = el('span', { className: 'bd-c-count', textContent: n }); return [el('li', { className: 'bd-hidden-head' }, el('strong', { textContent: t(key) }), count), count]; };
  const none = (key) => el('li', { className: 'bd-empty', textContent: t(key) });
  let { next } = first, n = first.items.length;
  const many = () => `${n}${next ? '+' : ''}`, [goneHead, goneCount] = head('칸 이름/삭제한 글', many());
  const more = button(t('버튼/삭제한 글 더 보기'), () => run(more, async () => {
    const got = await store.gone(next);
    ({ next } = got);
    n += got.items.length;
    goneCount.textContent = many();
    moreRow.before(...got.items.map(one));
    moreRow.hidden = !next;
  }, '알림/불러오지 못했을 때'));
  const moreRow = el('li', { className: 'bd-gone-more', hidden: !next }, more);
  hiddenBox.replaceChildren(head('칸 이름/숨긴 글', String(xs.length))[0], ...(xs.length ? xs.map(one) : [none('알림/숨긴 글이 없을 때')]),
    goneHead, el('li', { className: 'bd-gone-note', textContent: t('알림/삭제한 글 안내') }), ...(n ? first.items.map(one) : [none('알림/삭제한 글이 없을 때')]), moreRow);
}

async function toggleHidden(forceOn) {
  if (!me?.admin || board.now !== 'user') return;
  const on = forceOn ?? !board.hiddenMode;
  if (!on) {
    hiddenBox.hidden = true;
    hiddenTab?.setAttribute('aria-pressed', 'false');
    setHiddenMode(false);
    return;
  }
  hiddenTab?.setAttribute('aria-pressed', 'true');
  setHiddenMode(true);
  hiddenBox.hidden = false;
  hiddenBox.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
  try { await showHidden(); } catch (e) { console.warn(e.code ?? e.message); hiddenBox.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오지 못했을 때') })); }
}
if (hiddenTab) hiddenTab.onclick = () => toggleHidden();

function onUser(u, was) {
  board.signed = !!me || u.state === 'banned'; // 로그인한 사람에게는 로그인 안내를 보이지 않습니다.
  if (config) readFrom(['out', 'left'].includes(u.state) || me?.spare ? file : live);
  showTabs();
  syncHiddenTab();
  $('#board-news-go').hidden = board.now !== 'news' || !me?.admin;
  if (!me) { hiddenBox.hidden = newsBtn.hidden = newsBox.hidden = true; if (rulesEl) delete rulesEl.dataset.inline; }
  const all = Object.values(feeds);
  if (was?.uid !== me?.uid) all.forEach((f) => [...f.pinned, ...f.posts, ...Array.isArray(f.all) ? f.all : []].forEach((x) => { delete x.liked; }));
  if (!!was !== !!me) for (const name of Object.keys(feeds)) if (feeds[name].posts.length || feeds[name].pinned.length) show(name); // 단추가 달라지므로 다시 그립니다.
  if (u.state === 'in') {
    if (!me.spare) checkNews();
    // 새 글이 맨 위에 보이도록 첫 쪽으로 돌아갑니다.
    view.replaceChildren(composer({ done: async () => { if (postNo) return location.assign(location.pathname); await load('user', { first: true }); return openPanel(false); } }));
    if (!$('#board').hidden) focusIn();
    return openHidden();
  }
  if (rulesEl) delete rulesEl.dataset.inline;
  gate(view, u);
  if (u.state === 'new') focusIn();
  return undefined;
}

// 주소에 #hidden이 들어오면 관리자 숨긴 글 칩을 켭니다(community.html#hidden)
// #member=계정 번호이면 그 사람의 창을 엽니다(관리자 페이지의 "쓴 글 보기").
function openHidden() {
  if (!me?.admin || me.spare) return;
  const uid = location.hash.match(/^#member=([\w~-]+)$/)?.[1];
  if (uid) { history.replaceState(null, '', location.pathname + location.search); seeMember({ uid, wiped: true }); return; }
  if (location.hash !== '#hidden') return;
  toggleHidden(true).then(() => hiddenBox.scrollIntoView({ block: 'nearest' }));
}
addEventListener('hashchange', openHidden);

if (boardOn) {
  document.querySelectorAll('[data-board]').forEach((x) => { x.hidden = false; });
  document.querySelectorAll('[data-noboard]').forEach((x) => { x.hidden = true; });
  if (postNo) { $('#posts').classList.add('is-solo'); $('#board-solo').hidden = false; }
  if (!config) $('#board-demo').hidden = false;
  board.signed = !!config && !!flag();
  showTabs();
  gone.after = () => load('user');
  if (config) {
    const [{ reader }, { filed }] = await Promise.all([import('./board-read.js'), import('./board-file.js')]);
    live = reader(config, () => store?.token());
    read = file = filed();
    // 전에 로그인한 기기면 로그인을 확인할 때까지 기다립니다. 오래 걸리면 파일을 먼저 보입니다.
    if (flag()) setTimeout(known, 5000); else known();
  } else { read = await open(); known(); }
  watch(onUser);
  start(view);
  change();
}
