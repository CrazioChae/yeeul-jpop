// 관리자 페이지. 협업 문의를 보고, 유튜브 글을 커뮤니티에 올리고, 홈페이지 디자인을 바꿉니다. 화면의 글은 문구/13-관리자.md에서 옵니다.
import { ACCENTS, DEFAULT, OPTIONS, paint, sanitize } from './design.js';
import { okImage, photo, postId } from './yt-post.js';
const $ = (s) => document.querySelector(s);
const { config, theme, tags, t: TXT } = JSON.parse($('#page-text').textContent);
const t = (k) => TXT[k] ?? k;
const nav = $('#ad-nav'), side = $('#ad-side'), main = $('#ad-main'), out = $('#ad-out');
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
let store = null, turn;

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
}
const button = (key, onclick, cls = 'btn btn-ghost') => el('button', { type: 'button', className: cls, textContent: t(`버튼/${key}`), onclick });
const empty = (key) => el('p', { className: 'ad-empty', textContent: t(key) });
const box = (title, ...kids) => el('div', { className: 'box' }, el('h2', { className: 'sec-title', textContent: t(title) }), ...kids);
const say = (key) => { out.textContent = key ? t(`알림/${key}`) : ''; };
async function run(btn, fn, fail = '저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say(fail); } finally { btn.disabled = false; }
}

/* 로그인 */
function onUser(u) {
  say('');
  if (u.state === 'in') return showTabs(u.email);
  turn = {};
  nav.replaceChildren();
  main.replaceChildren();
  const leave = button('로그아웃', () => store.logout());
  if (u.state === 'denied') {
    side.replaceChildren(el('div', { className: 'box' }, el('p', { textContent: t('알림/권한이 없을 때') }), el('p', { textContent: u.email }), el('pre', { className: 'code', textContent: u.uid }), leave));
    return undefined;
  }
  const login = button('로그인', () => run(login, () => store.login(), '로그인하지 못했을 때'), 'btn btn-main');
  side.replaceChildren(el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/로그인 안내') }), login));
  if (u.state === 'error') say('불러오지 못했을 때');
  return undefined;
}

function showTabs(email) {
  const tabs = [['협업 문의', contacts], ['유튜브 글', youtube], ['디자인', design]].map(([key, draw]) => {
    const b = button(key, () => {
      tabs.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      say('');
      side.replaceChildren();
      main.replaceChildren(empty('알림/불러오는 중'));
      const mine = turn = {};
      draw(() => mine === turn).catch((e) => { console.warn(e.code ?? e.message); if (mine === turn) { main.replaceChildren(); say('불러오지 못했을 때'); } });
    }, '');
    return b;
  });
  nav.replaceChildren(el('div', { className: 'seg' }, ...tabs), ...(email ? [el('div', { className: 'ad-who' }, el('span', { textContent: email }), button('로그아웃', () => store.logout()))] : []));
  tabs[config || local ? 0 : 2].click();
}

/* 협업 문의 */
async function contacts(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [first, old] = await Promise.all([store.contacts(), store.old()]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' });
  const none = () => { if (!list.childElementCount) list.append(empty('알림/문의가 없을 때')); };
  const row = (x) => {
    const badge = el('span', { className: 'ad-state' });
    const show = () => { badge.textContent = t(`상태/${{ new: '새 문의', read: '확인함', done: '처리 끝' }[x.state]}`); badge.dataset.state = x.state; done.textContent = t(x.state === 'done' ? '버튼/다시 열기' : '버튼/처리 끝'); };
    const set = async (state) => { await store.mark(x.id, state); x.state = state; show(); };
    const done = button('처리 끝', () => run(done, () => set(x.state === 'done' ? 'read' : 'done')));
    const del = button('지우기', () => confirm(t('알림/지우기 확인')) && run(del, async () => { await store.remove(x.id); node.remove(); none(); }));
    const line = (key, value) => (value ? [el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value })] : []);
    const reply = el('a', { className: 'btn btn-main', textContent: t('버튼/답장'), href: `mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(t('협업 문의/답장 제목'))}` });
    const node = el('details', { className: 'ad-row' },
      el('summary', {}, badge, el('strong', { textContent: x.company || x.name }), el('span', { className: 'ad-type', textContent: x.type }), el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) })),
      el('dl', {}, ...line('이름', x.name), ...line('회사', x.company), ...line('이메일', x.email), ...line('전화번호', x.tel)),
      el('p', { className: 'ad-body', textContent: x.message }),
      el('div', { className: 'btn-row' }, reply, done, del));
    node.ontoggle = () => { if (node.open && x.state === 'new') set('read').catch(() => say('저장하지 못했을 때')); };
    show();
    return node;
  };
  let next = first.next;
  const more = button('더 보기', () => run(more, async () => { const got = await store.contacts(next); next = got.next; list.append(...got.items.map(row)); more.hidden = !next; }, '불러오지 못했을 때'));
  more.hidden = !next;
  list.append(...first.items.map(row));
  none();
  // 처리방침에 적은 대로 처리한 지 1년이 지난 문의를 지웁니다.
  const clear = button('오래된 문의 지우기', () => confirm(t('알림/오래된 문의 지우기 확인')) && run(clear, async () => { await store.clearOld(); await contacts(live); }));
  side.replaceChildren(...(config ? [] : [el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/견본 안내') }))]), ...(old ? [el('div', { className: 'box' }, el('p', { textContent: t('알림/오래된 문의가 있을 때') }), clear)] : []));
  main.replaceChildren(el('div', { className: 'ad-contacts' }, list, more));
  return undefined;
}

/* 유튜브 글. 유튜브가 글을 자동으로 불러오는 기능을 공개하기 전까지 관리자가 주소와 내용을 넣습니다. */
async function youtube(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  let posts = await store.youtube();
  if (!live()) return undefined;
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const url = el('input', { type: 'url', required: true, placeholder: 'https://www.youtube.com/post/…' }), date = el('input', { type: 'date', required: true, value: today(), max: today() });
  const tag = el('select', {}, ...tags.map((x) => el('option', { textContent: x }))), text = el('textarea', { rows: 7, maxLength: 5000 }), image = el('input', { type: 'url', placeholder: 'https://yt3.ggpht.com/…' });
  const pick = (key, input, hint) => el('label', { className: 'ad-field' }, el('span', { textContent: t(`칸 이름/${key}`) }), input, hint ? el('small', { textContent: t(hint) }) : null);
  const ok = el('button', { className: 'btn btn-main', textContent: t('버튼/유튜브 글 올리기') });
  const form = el('form', { className: 'box' }, el('h2', { className: 'sec-title', textContent: t('유튜브 글/올리기 제목') }), el('p', { textContent: t('유튜브 글/올리기 안내') }), pick('게시물 주소', url), pick('날짜', date), pick('말머리', tag), pick('글', text), pick('사진 주소', image, '유튜브 글/사진 안내'), ok);
  const list = el('div', { className: 'ad-list' });
  const draw = () => list.replaceChildren(...(posts.length ? posts.map((x) => {
    const del = button('지우기', () => confirm(t('알림/유튜브 글 지우기 확인')) && run(del, async () => { posts = await store.savePost(null, x.id); draw(); }));
    return el('div', { className: 'ad-row ad-yt' }, x.image ? el('img', { src: photo(x.image, 's160-c'), alt: '', width: 56, height: 56, referrerPolicy: 'no-referrer' }) : null,
      el('div', {}, el('strong', { textContent: x.text.split('\n')[0] || t('칸 이름/사진 주소') }), el('small', { textContent: `${x.date} · ${x.tag}` })), del);
  }) : [empty('알림/유튜브 글이 없을 때')]));
  form.onsubmit = (e) => {
    e.preventDefault();
    const x = { id: postId(url.value), date: date.value, tag: tag.value, text: text.value.trim(), image: image.value.trim() };
    if (!x.id) return say('게시물 주소가 잘못됐을 때');
    if (x.image && !okImage(x.image)) return say('사진 주소가 잘못됐을 때');
    if (!x.text && !x.image) return say('글과 사진이 없을 때');
    run(ok, async () => { posts = await store.savePost(x); url.value = text.value = image.value = ''; draw(); say('유튜브 글을 올린 뒤'); });
  };
  side.replaceChildren(...(config ? [] : [el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/견본 안내') }))]), form);
  main.replaceChildren(el('div', { className: 'ad-contacts' }, el('h2', { className: 'sec-title', textContent: t('유튜브 글/목록 제목') }), list));
  draw();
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
  const state = el('p');
  const reset = button('기본 디자인', () => { d = { ...DEFAULT }; draw(); if (config) say('기본 디자인을 불러온 뒤'); });
  const act = config ? online() : offline();
  function draw() {
    [...swatches.children].forEach((x) => { x.ariaPressed = String(x.value === d.accent); });
    picks.forEach((x) => { x.value = d[x.name]; });
    document.documentElement.style.setProperty('--accent', d.accent === 'ink' ? '#4a5168' : ACCENTS[d.accent]);
    state.textContent = t(same() ? '알림/바꾼 것이 없을 때' : '알림/적용하지 않은 것이 있을 때');
    say('');
    act.draw();
    show();
  }
  function online() {
    const save = button('적용', () => confirm(t('알림/적용 확인')) && run(save, async () => { await store.saveDesign(d, base); prev = base; base = { ...d }; }).then(() => { if (!same()) return; draw(); say('적용한 뒤'); }), 'btn btn-main');
    const undo = button('이전 디자인', () => { d = sanitize(prev); draw(); say('이전 디자인을 불러온 뒤'); });
    return { kids: [el('p', { textContent: t('디자인/적용 안내') }), state, el('div', { className: 'btn-row' }, save), el('div', { className: 'btn-row' }, undo, reset)], draw: () => { save.disabled = same(); undo.disabled = !prev; } };
  }
  function offline() {
    const code = el('pre', { className: 'code' });
    const here = button('이 기기에서 보기', () => { try { localStorage.setItem('yeeul-design', JSON.stringify(d)); say('이 기기에 적용한 뒤'); } catch { say('저장하지 못했을 때'); } });
    const copy = button('설정 복사', () => navigator.clipboard.writeText(code.textContent).then(() => say('설정을 복사한 뒤'), () => say('복사하지 못했을 때')), 'btn btn-main');
    const git = el('a', { className: 'btn btn-ghost', href: 'https://github.com/YeEul95/YeEul95.github.io/edit/main/channel.config.json', target: '_blank', rel: 'noopener', textContent: t('버튼/GitHub 열기') });
    return { kids: [state, el('div', { className: 'btn-row' }, here, reset), el('p', { textContent: t('디자인/직접 적용 안내') }), code, el('div', { className: 'btn-row' }, copy, git)], draw: () => { code.textContent = `"theme": ${JSON.stringify(d, null, 2)}`; } };
  }
  side.replaceChildren(el('div', {}, el('h2', { className: 'sec-title', textContent: t('디자인/색 제목') }), swatches),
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
