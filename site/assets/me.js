// 내 정보 화면. 위에는 가입일, 출석, 등급과 오늘 남은 횟수가 나오고, 아래는 단추로 고른 화면 하나만 나옵니다(내가 쓴 글, 내가 쓴 댓글, 받은 댓글, 알림 설정, 계정과 별명). 글은 문구/14-회원.md에서 옵니다.
import { gate, leaveButton, signOut, start, store, watch } from './account.js';
import { goal, gradeGuide, quotaLine, ring } from './grade.js';
import { $, badge, button, el, endFmt, fmt, levelOf, okName, run, say, staffMark, t } from './ui.js';
const view = $('#me-view');
const RENAME = 30 * 864e5; // 별명을 다시 바꿀 수 있는 간격. firestore.rules와 같아야 합니다.
const PAGE = 5; // 목록은 다섯 줄씩 보입니다.
const dayFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });

// 지난번보다 등급이 오르면 한 번 축하합니다.
function cheer(lv) {
  try {
    const was = Number(localStorage.getItem('yeeul-lv'));
    localStorage.setItem('yeeul-lv', lv);
    if (was && lv > was) say('회원/등급이 오른 뒤');
  } catch { /* 저장소를 막아 둔 브라우저 */ }
}
const emptyRow = (key) => el('li', { className: 'bd-empty', textContent: t(key) });

// 글과 댓글 목록. row는 [이동할 글 번호, 보일 글, 앞에 붙는 표시, 오른쪽에 붙는 글]입니다.
const LISTS = {
  posts: { name: '회원/내가 쓴 글', none: '회원/쓴 글이 없을 때', get: (after) => store.mine('posts', after), row: (x) => [x.id, x.title, x.tag, ''] },
  comments: { name: '회원/내가 쓴 댓글', none: '회원/쓴 댓글이 없을 때', get: (after) => store.mine('comments', after), row: (x) => [x.title && x.parent, x.body, '', x.title || t('회원/지워진 글')] },
  inbox: { name: '회원/받은 댓글', none: '알림/온 댓글이 없을 때', get: async () => { const items = await store.inbox(); if (items.some((x) => x.fresh)) store.seen().catch(() => {}); return { items }; }, row: (x) => [x.parent, x.body, x.name, x.title] },
};
// 저장소에서는 20개씩 불러와 두고 다섯 줄씩 넘깁니다. 불러온 것을 다 보면 다음 20개를 불러옵니다.
function listStage(kind, counted) {
  const { get, row, none } = LISTS[kind], list = el('ul', { className: 'me-list' }, emptyRow('알림/불러오는 중')), pager = el('div', { className: 'me-pager', role: 'group' });
  let items = [], last = null, more = false, page = 1;
  const load = async () => {
    const got = await get(last);
    items = [...items, ...got.items];
    last = got.last;
    more = !!got.more;
    if (!more) counted(items.length);
  };
  const line = (x) => {
    const [post, text, tag, sub] = row(x);
    const kids = [
      el('span', { className: 'me-main' }, x.fresh ? el('span', { className: 'bd-new', textContent: t('알림/새 댓글 표시') }) : null, tag ? el('span', { className: 'cb-tag', textContent: tag }) : null, el('span', { className: 'me-text', textContent: text })),
      el('small', {}, sub ? el('span', { textContent: sub }) : null, el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }))];
    return el('li', {}, post ? el('a', { href: `community.html?post=${post}` }, ...kids) : el('div', {}, ...kids));
  };
  const draw = () => {
    const pages = Math.max(1, Math.ceil(items.length / PAGE)), from = Math.max(0, Math.min(page - 3, pages - 5));
    list.replaceChildren(...(items.length ? items.slice((page - 1) * PAGE, page * PAGE).map(line) : [emptyRow(none)]));
    pager.hidden = pages < 2 && !more;
    const go = (text, to, props = {}) => { const b = Object.assign(button(text, () => run(b, () => turn(to), '알림/불러오지 못했을 때'), ''), props); return b; };
    pager.replaceChildren(go(t('회원/이전 쪽'), page - 1, { disabled: page === 1 }),
      ...Array.from({ length: Math.min(5, pages) }, (_, i) => { const n = from + i + 1, b = go(String(n), n, { ariaLabel: `${n}쪽` }); if (n === page) b.setAttribute('aria-current', 'page'); if (Math.abs(n - page) > 1) b.className = 'is-far'; return b; }),
      go(t('회원/다음 쪽'), page + 1, { disabled: page === pages && !more }));
  };
  async function turn(to) {
    if ((to - 1) * PAGE >= items.length) await load();
    page = Math.min(to, Math.max(1, Math.ceil(items.length / PAGE)));
    draw();
    (pager.querySelector('[aria-current]') ?? list).focus?.({ preventScroll: true });
  }
  load().then(draw, (e) => { console.warn(e.code ?? e.message); list.replaceChildren(emptyRow('알림/불러오지 못했을 때')); });
  return [el('p', { className: 'bd-note', textContent: t('회원/목록 안내') }), list, pager];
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
  const grid = el('div', { className: 'me-boxes' }, el('section', { className: 'me-box', id: 'me-alerts' }, el('h3', { textContent: t('회원/활동 알림') }), ...boxes.map((x) => x.row), el('p', { className: 'bd-note', textContent: t('회원/알림 설정 안내') })));
  if (me.admin) import('./me-admin.js').then((m) => m.settings()).then((node) => grid.append(node), (e) => console.warn(e.code ?? e.message));
  return [grid];
}

// 별명을 바꾸는 칸과 로그아웃, 탈퇴
function accountForm(me) {
  const until = !me.admin && me.nameAt && new Date(me.nameAt.getTime() + RENAME), name = el('input', { maxLength: 12, required: true, autocomplete: 'off', value: me.name });
  const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('회원/별명 저장') });
  const form = el('form', { className: 'bd-form me-rename' }, el('label', {}, el('span', { textContent: `${t('칸 이름/별명')} ` }, el('small', { textContent: t('칸 이름/별명 설명') })), name), el('p', { className: 'bd-note', textContent: t('회원/별명 바꾸기 안내') }),
    until > new Date() ? el('p', { className: 'bd-note', textContent: `${t('회원/별명을 바꿀 수 있는 때')}: ${endFmt.format(until)}` }) : null, el('div', { className: 'btn-row' }, ok));
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = name.value.trim();
    if (!okName(v)) return say('알림/별명을 쓸 수 없을 때');
    // 같은 별명으로 다시 저장하면 예전 글에 남은 전 별명만 바꿉니다.
    return run(ok, async () => { await store.rename(v); drawMe(me); say('회원/별명을 바꾼 뒤'); }, '회원/별명을 바꾸지 못했을 때');
  };
  return [el('div', { className: 'me-boxes' },
    el('section', { className: 'me-box' }, el('h3', { textContent: t('회원/별명 바꾸기') }), form),
    el('section', { className: 'me-box' }, el('h3', { textContent: t('회원/계정 관리') }), el('p', { className: 'bd-note', textContent: t('회원/계정 관리 안내') }), el('div', { className: 'btn-row' }, button(t('버튼/로그아웃'), signOut), leaveButton('btn btn-sm btn-red-line'))))];
}

// 아래에 하나씩 나오는 화면. 주소 끝(#alerts)으로 바로 열 수 있습니다.
const GROUPS = { '회원/활동': ['posts', 'comments', 'inbox'], '회원/설정': ['alerts', 'account'] };
const SETTINGS = { alerts: ['회원/알림 설정', alertForm], account: ['회원/계정과 별명', accountForm] };
const nameOf = (id) => t(LISTS[id]?.name ?? SETTINGS[id][0]);
let pick = () => {}; // 지금 화면을 바꾸는 함수
const fromHash = () => { const id = location.hash.slice(1); return LISTS[id] || SETTINGS[id] ? id : ''; };
addEventListener('hashchange', () => pick(fromHash() || 'posts'));

function drawMe(me) {
  const lv = levelOf(me.days), posts = el('span', { textContent: '…' }), stage = el('section', { className: 'me-stage' });
  const stat = (key, value) => el('div', {}, el('dt', { textContent: t(key) }), el('dd', {}, value));
  const pills = {}, many = (n) => (n >= 100 ? '100+' : String(n));
  const tabs = Object.values(GROUPS).flat().map((id) => {
    pills[id] = LISTS[id] ? el('span', { className: 'me-cnt', hidden: true }) : null;
    return Object.assign(button('', () => pick(id), 'me-tab'), { value: id });
  });
  tabs.forEach((b) => b.append(nameOf(b.value), ...(pills[b.value] ? [pills[b.value]] : [])));
  const pill = (id, n) => { pills[id].textContent = many(n); pills[id].hidden = false; };
  pick = (id) => {
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.value === id)));
    // 뒤로 가기를 눌렀을 때 화면마다 멈추지 않게 주소만 바꿉니다.
    if (location.hash.slice(1) !== id && (location.hash || id !== 'posts')) history.replaceState(null, '', `#${id}`);
    stage.setAttribute('aria-label', nameOf(id));
    stage.replaceChildren(el('h2', { textContent: nameOf(id) }), ...(LISTS[id] ? listStage(id, (n) => pill(id, n)) : SETTINGS[id][1](me)));
  };
  view.replaceChildren(el('div', { className: 'me-card' },
    el('div', { className: 'me-hero' },
      el('div', { className: 'me-top' }, el('span', { className: 'me-ava', textContent: [...me.name][0], ariaHidden: 'true' }), el('div', {}, el('h2', {}, me.name, me.admin ? staffMark() : null), badge(lv))),
      el('dl', { className: 'me-stats' }, stat('회원/가입일', dayFmt.format(me.joined)), stat('회원/출석 일수', `${me.days}일`), stat('회원/쓴 글', posts)),
      el('div', { className: 'me-grade' }, ring(me.days), el('div', { className: 'me-goal' }, ...goal(me.days), button(t('회원/등급 안내 보기'), () => gradeGuide(me.days), 'bd-link')))),
    quotaLine(),
    el('nav', { className: 'me-nav', ariaLabel: t('메뉴/내 정보') }, ...Object.entries(GROUPS).map(([key, ids]) => el('div', { className: 'me-tabs', role: 'group', ariaLabel: t(key) }, el('span', { textContent: t(key), ariaHidden: 'true' }), ...tabs.filter((b) => ids.includes(b.value))))),
    stage));
  cheer(lv);
  pick(fromHash() || 'posts');
  store.count('posts').then((n) => { posts.textContent = n >= 100 ? '100개 이상' : `${n}개`; pill('posts', n); }, (e) => { console.warn(e.code ?? e.message); posts.textContent = '-'; });
  store.count('comments').then((n) => pill('comments', n), (e) => console.warn(e.code ?? e.message));
}

watch((u) => {
  // 저장소가 쉴 때는 내 정보를 불러올 수 없습니다.
  if (u.state === 'in' && u.me.spare) { pick = () => {}; return view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/게시판이 쉴 때') }), el('div', { className: 'btn-row' }, button(t('버튼/로그아웃'), signOut))); }
  if (u.state === 'in') return drawMe(u.me);
  pick = () => {};
  gate(view, u);
  if (u.state === 'new') view.querySelector('input')?.focus({ preventScroll: true });
  return undefined;
});
start(view);
