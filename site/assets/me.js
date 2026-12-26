// 내 정보 화면. 출석 등급, 내가 쓴 글과 댓글, 받은 댓글을 보고 별명과 알림 설정을 바꿉니다. 글은 문구/14-회원.md에서 옵니다.
import { gate, leaveButton, signOut, start, store, watch } from './account.js';
import { $, badge, button, el, endFmt, fmt, grades, levelOf, okName, run, say, staffMark, t } from './ui.js';
const view = $('#me-view');
const RENAME = 30 * 864e5; // 별명을 다시 바꿀 수 있는 간격. firestore.rules와 같아야 합니다.
const dayFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });
const count = (n) => (n >= 100 ? '100개 이상' : `${n}개`);

function gradeCard(me) {
  const lv = levelOf(me.days), next = grades[lv];
  // 지난번보다 오르면 한 번 축하합니다.
  try {
    const was = Number(localStorage.getItem('yeeul-lv'));
    localStorage.setItem('yeeul-lv', lv);
    if (was && lv > was) say('회원/등급이 오른 뒤');
  } catch { /* 저장소를 막아 둔 브라우저 */ }
  const bar = (label, now, max, unit) => el('label', { className: 'me-bar' }, el('span', { textContent: `${label} ${Math.min(now, max)}/${max}${unit}` }), el('progress', { value: Math.min(now, max), max }));
  return el('div', { className: 'me-grade' },
    next ? el('p', {}, `${t('회원/다음 등급까지')} · `, el('strong', { textContent: `Lv.${lv + 1} ${next.name}` })) : el('p', { textContent: t('회원/가장 높은 등급일 때') }),
    ...(next ? [bar(t('회원/출석 일수'), me.days, next.days, '일')] : []),
    el('details', {}, el('summary', { textContent: t('회원/등급 안내 제목') }), el('p', { className: 'bd-note', textContent: t('회원/등급 안내') }),
      el('ol', { className: 'me-grades' }, ...grades.map((g, i) => {
        const li = el('li', {}, badge(i + 1), el('span', { textContent: `${t('회원/출석 일수')} ${g.days}일` }));
        if (i + 1 === lv) li.setAttribute('aria-current', 'true');
        return li;
      }))));
}

// 글과 댓글 목록. 눌러서 그 글로 갑니다.
const LISTS = {
  posts: { name: '회원/내가 쓴 글', none: '회원/쓴 글이 없을 때', get: (after) => store.mine('posts', after), row: (x) => [x.id, x.title, x.tag] },
  comments: { name: '회원/내가 쓴 댓글', none: '회원/쓴 댓글이 없을 때', get: (after) => store.mine('comments', after), row: (x) => [x.title && x.parent, x.body, x.title || t('회원/지워진 글')] },
  inbox: { name: '회원/받은 댓글', none: '알림/온 댓글이 없을 때', get: async () => { const items = await store.inbox(); if (items.some((x) => x.fresh)) store.seen().catch(() => {}); return { items }; }, row: (x) => [x.parent, x.body, `${x.name} · ${x.title}`] },
};
function lists() {
  const list = el('ul', { className: 'me-list' }), more = button(t('회원/더 보기'), () => run(more, () => load(last), '알림/불러오지 못했을 때'));
  let now = '', last = null;
  async function load(after) {
    const name = now, { get, row, none } = LISTS[name], got = await get(after);
    if (name !== now) return;
    last = got.last;
    more.hidden = !got.more;
    const rows = got.items.map((x) => {
      const [post, text, sub] = row(x);
      const kids = [el('span', { className: 'me-text', textContent: text }), el('small', {}, x.fresh ? el('span', { className: 'bd-new', textContent: t('알림/새 댓글 표시') }) : null, sub, ' · ', el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }))];
      return el('li', {}, post ? el('a', { href: `community.html?post=${post}` }, ...kids) : el('div', {}, ...kids));
    });
    if (after) list.append(...rows); else list.replaceChildren(...(rows.length ? rows : [el('li', { className: 'bd-empty', textContent: t(none) })]));
  }
  const pick = (name) => {
    now = name;
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.value === name)));
    more.hidden = true;
    list.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
    load(null).catch((e) => { console.warn(e.code ?? e.message); if (now === name) list.replaceChildren(el('li', { className: 'bd-empty', textContent: t('알림/불러오지 못했을 때') })); });
  };
  const tabs = Object.entries(LISTS).map(([value, x]) => Object.assign(button(t(x.name), () => pick(value), ''), { value }));
  const fromHash = () => { const name = location.hash.slice(1); return LISTS[name] ? name : ''; };
  onhashchange = () => { toAlerts(); if (fromHash()) { pick(fromHash()); list.scrollIntoView({ block: 'center' }); } };
  pick(fromHash() || 'posts');
  return el('section', { className: 'me-lists' }, el('div', { className: 'seg', role: 'group' }, ...tabs), list, more);
}

// 알림 설정. 끈 종류는 왼쪽 메뉴와 커뮤니티에서 알리지 않습니다. 받은 댓글 목록에는 그대로 있습니다.
const KINDS = { comment: '회원/댓글 알림 받기', reply: '회원/답글 알림 받기', like: '회원/좋아요 알림 받기', level: '회원/등급 알림 받기' };
function alertForm(me) {
  const boxes = Object.entries(KINDS).map(([kind, key]) => {
    const box = el('input', { type: 'checkbox', role: 'switch', checked: !me.mute.includes(kind) });
    box.onchange = async () => {
      const on = box.checked;
      boxes.forEach((x) => { x.input.disabled = true; });
      box.checked = !on; // 저장한 뒤에 바꿉니다.
      try {
        await store.mute([...me.mute.filter((x) => x !== kind), ...(on ? [] : [kind])]);
        box.checked = on;
        try { localStorage.removeItem('yeeul-alerts'); } catch { /* 저장소를 막아 둔 브라우저 */ } // 새 알림 수를 다시 셉니다.
        say(on ? '회원/알림을 켠 뒤' : '회원/알림을 끈 뒤');
      } catch (e) { console.warn(e.code ?? e.message); say(e.message === 'daily' ? '회원/알림을 너무 자주 바꿨을 때' : '알림/저장하지 못했을 때'); }
      boxes.forEach((x) => { x.input.disabled = false; });
      box.focus({ preventScroll: true });
    };
    return { input: box, row: el('label', { className: 'me-switch' }, el('span', { textContent: t(key) }), box) };
  });
  return el('details', { className: 'me-more', id: 'me-alerts', open: location.hash === '#alerts' }, el('summary', { textContent: t('회원/알림 설정') }), el('p', { className: 'bd-note', textContent: t('회원/알림 설정 안내') }), ...boxes.map((x) => x.row));
}

function renameForm(me) {
  const until = !me.admin && me.nameAt && new Date(me.nameAt.getTime() + RENAME), name = el('input', { maxLength: 12, required: true, autocomplete: 'off', value: me.name });
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('회원/별명 저장') });
  const form = el('form', { className: 'bd-form me-rename' }, el('label', {}, el('span', { textContent: `${t('칸 이름/별명')} ` }, el('small', { textContent: t('칸 이름/별명 설명') })), name), el('p', { className: 'bd-note', textContent: t('회원/별명 바꾸기 안내') }),
    until > new Date() ? el('p', { className: 'bd-note', textContent: `${t('회원/별명을 바꿀 수 있는 때')}: ${endFmt.format(until)}` }) : null, el('div', { className: 'btn-row' }, ok));
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = name.value.trim();
    if (!okName(v)) return say('알림/별명을 쓸 수 없을 때');
    // 같은 별명으로 다시 저장하면 예전 글에 남은 전 별명만 바꿉니다.
    return run(ok, async () => { await store.rename(v); await drawMe(me); say('회원/별명을 바꾼 뒤'); }, '회원/별명을 바꾸지 못했을 때');
  };
  return el('details', { className: 'me-more' }, el('summary', { textContent: t('회원/별명 바꾸기') }), form);
}

function toAlerts() {
  const box = $('#me-alerts');
  if (location.hash !== '#alerts' || !box) return;
  box.open = true;
  box.scrollIntoView({ block: 'center' });
}

async function drawMe(me) {
  const card = el('div', { className: 'me-card' }), lv = levelOf(me.days);
  const stat = (key, value) => el('div', {}, el('dt', { textContent: t(key) }), el('dd', {}, value));
  const posts = el('span', { textContent: '…' });
  card.append(
    el('div', { className: 'me-top' }, el('span', { className: 'me-ava', textContent: [...me.name][0], ariaHidden: 'true' }), el('div', {}, el('h2', {}, me.name, me.admin ? staffMark() : null), badge(lv))),
    el('dl', { className: 'me-stats' }, stat('회원/가입일', dayFmt.format(me.joined)), stat('회원/출석 일수', `${me.days}일`), stat('회원/쓴 글', posts)),
    gradeCard(me));
  const admin = el('div', { hidden: true });
  if (me.admin) import('./me-admin.js').then((m) => m.settings()).then((node) => { admin.replaceWith(node); }, (e) => console.warn(e.code ?? e.message));
  view.replaceChildren(card, admin, lists(), alertForm(me), renameForm(me),
    el('details', { className: 'me-more' }, el('summary', { textContent: t('회원/계정 관리') }), el('div', { className: 'btn-row' }, button(t('버튼/로그아웃'), signOut), leaveButton())));
  toAlerts();
  store.count('posts').then((n) => { posts.textContent = count(n); }, (e) => { console.warn(e.code ?? e.message); posts.textContent = '-'; });
}

watch((u) => {
  if (u.state === 'in') return drawMe(u.me);
  gate(view, u);
  if (u.state === 'new') view.querySelector('input')?.focus({ preventScroll: true });
  return undefined;
});
start(view);
