// 관리자 페이지. 협업 문의와 이용 제한을 보고, 아티스트 소식을 검수하고, 홈페이지 디자인을 바꿉니다. 화면의 글은 문구/13-관리자.md에서 옵니다.
import { flag, problem } from './ui.js';
import { ACCENTS, DEFAULT, OPTIONS, markAdmin, paint, sanitize } from './design.js';
const $ = (s) => document.querySelector(s);
const { config, theme, tags = [], words = [], t: TXT } = JSON.parse($('#page-text').textContent);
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
  if (config && u.state !== 'error') markAdmin(u.state === 'in');
  if (u.state === 'in') {
    if (config) flag(true); // 다른 화면도 로그인한 것을 알게 합니다.
    return showTabs(u.email);
  }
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
  const tabs = [['협업 문의', contacts], ['이용 제한', bans], ['소식 검수', news], ['디자인', design]].map(([key, draw]) => {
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
  const today = el('strong', { textContent: '…' });
  if (store) store.visits().then((n) => { today.textContent = n >= 10000 ? '10,000명 이상' : `${n.toLocaleString('ko-KR')}명`; }, (e) => { console.warn(e.code ?? e.message); today.textContent = '-'; });
  const visits = store ? [el('div', { className: 'ad-visits' }, el('span', { textContent: t('화면 위쪽/오늘 방문자') }), today, el('small', { textContent: t('화면 위쪽/오늘 방문자 설명') }))] : [];
  nav.replaceChildren(...visits, el('div', { className: 'seg' }, ...tabs), ...(email ? [el('div', { className: 'ad-who' }, el('span', { textContent: email }), button('로그아웃', () => store.logout()))] : []));
  // 새 제보를 놓치지 않게 메뉴에 제보 수를 보입니다.
  if (store) store.bans().then((xs) => { const n = xs.filter((x) => x.appeal).length; if (n) tabs[1].append(` (${n})`); }, () => {});
  if (store) store.drafts().then((xs) => { if (xs.length) tabs[2].append(` (${xs.length})`); }, () => {});
  tabs[!config && !local ? 3 : { '#bans': 1, '#news': 2 }[location.hash] ?? 0].click();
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

/* 이용 제한: 제한한 사람과 그 사람이 보낸 제보를 보고 풉니다. 제한은 커뮤니티의 글과 댓글에서 합니다. */
async function bans(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, gone] = await Promise.all([store.bans(), store.lefts()]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' });
  const none = () => { if (!list.childElementCount) list.append(empty('알림/제한한 사람이 없을 때')); };
  list.append(...xs.sort((a, b) => !!b.appeal - !!a.appeal).map((x) => {
    const free = button('제한 풀기', () => confirm(`${x.name || x.key}\n${t('알림/제한 풀기 확인')}`) && run(free, async () => { await store.unban(x.key); node.remove(); none(); say('제한을 푼 뒤'); }));
    const line = (key, value) => [el('dt', { textContent: t(`칸 이름/${key}`) }), el('dd', { textContent: value })];
    const node = el('div', { className: 'ad-row ad-ban' },
      el('strong', { textContent: x.name || x.key }),
      el('dl', {}, ...line('제한한 때', fmt.format(x.at)), ...line('제한 끝', x.until ? fmt.format(x.until) : t('칸 이름/영구 제한')), ...line('제보', x.appeal ? fmt.format(x.appealAt) : t('칸 이름/제보 없음'))),
      x.appeal ? el('p', { className: 'ad-body', textContent: x.appeal }) : null,
      el('div', { className: 'btn-row' }, free));
    return node;
  }));
  none();
  // 악성 글을 쓰고 탈퇴한 사람
  const left = gone.filter((x) => !xs.some((y) => y.key === x.key)).map((x) => {
    const black = button('블랙 등록', () => confirm(`${x.name || x.key}\n${t('알림/블랙 확인')}`) && run(black, async () => { await store.black(x); await bans(live); say('블랙으로 등록한 뒤'); }));
    return el('div', { className: 'ad-row ad-ban' }, el('strong', { textContent: x.name || x.key }), el('dl', {}, el('dt', { textContent: t('칸 이름/탈퇴한 때') }), el('dd', { textContent: fmt.format(x.at) })), el('div', { className: 'btn-row' }, black));
  });
  side.replaceChildren(el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/이용 제한 안내') })));
  main.replaceChildren(el('div', { className: 'ad-contacts' }, el('h2', { className: 'sec-title', textContent: t('버튼/이용 제한') }), list,
    el('h2', { className: 'sec-title ad-left', textContent: t('칸 이름/최근 탈퇴') }), ...(left.length ? left : [empty('알림/탈퇴한 사람이 없을 때')])));
  return undefined;
}

/* 아티스트 소식: AI가 쓴 초안(scripts/news.mjs)을 확인하고 고쳐서 올립니다. 직접 쓸 수도 있습니다. */
async function news(live) {
  if (!store) return main.replaceChildren(empty('화면 위쪽/켜지 않았을 때'));
  const [xs, key] = await Promise.all([store.drafts(), store.newsKey()]);
  if (!live()) return undefined;
  const list = el('div', { className: 'ad-list' });
  const none = () => { if (!list.childElementCount) list.append(empty('알림/소식 초안이 없을 때')); };
  const field = (name, input) => el('label', { className: 'ad-field' }, el('span', { textContent: t(`칸 이름/${name}`) }), input);
  const row = (x) => {
    const title = el('input', { maxLength: 60, required: true, value: x?.title ?? '' }), body = el('textarea', { rows: 9, maxLength: 1000, required: true, value: x?.body ?? '' });
    const tag = el('select', {}, ...tags.map((v) => el('option', { textContent: v, selected: v === (x?.tag ?? '정보') })));
    const sources = el('textarea', { rows: 2, required: true, placeholder: 'https://', value: (x?.sources ?? []).join('\n') });
    const ok = el('button', { className: 'btn btn-main', textContent: t('버튼/소식 올리기') });
    const drop = button('소식 버리기', () => (x ? confirm(t('알림/소식 버리기 확인')) && run(drop, async () => { await store.dropDraft(x); node.remove(); none(); say('소식을 버린 뒤'); }) : node.remove()));
    const open = (x?.sources ?? []).filter((u) => /^https?:\/\//.test(u)).map((href) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: href }));
    const node = el('form', { className: 'ad-row ad-draft' }, x ? el('time', { dateTime: x.at.toISOString(), textContent: fmt.format(x.at) }) : null,
      field('소식 제목', title), field('소식 내용', body), field('소식 말머리', tag), open.length ? el('p', { className: 'ad-links' }, ...open) : null, field('소식 출처', sources), el('div', { className: 'btn-row' }, ok, drop));
    node.onsubmit = (e) => {
      e.preventDefault();
      const v = { title: title.value.trim(), body: body.value.trim(), tag: tag.value, sources: sources.value.split(/\s+/).filter(Boolean) };
      if (!v.title || !v.body) return undefined;
      if (!v.sources.length || v.sources.length > 3 || !v.sources.every((u) => URL.canParse(u) && /^https?:\/\/.+/.test(u) && u.length <= 500)) return say('소식 출처가 잘못됐을 때');
      if (problem(`${v.title} ${v.body}`, words)) return say('소식에 쓸 수 없는 내용이 있을 때');
      return confirm(t('알림/소식 올리기 확인')) && run(ok, async () => {
        try { await store.publish(v, x); } catch (err) { if (err.message === 'noName') return say('별명이 없을 때'); throw err; }
        node.remove();
        none();
        return say('소식을 올린 뒤');
      });
    };
    return node;
  };
  const write = button('소식 직접 쓰기', () => { list.querySelector('.ad-empty')?.remove(); const node = row(null); list.prepend(node); node.querySelector('input').focus(); });
  list.append(...xs.map(row));
  none();
  const make = button(key ? '열쇠 다시 만들기' : '열쇠 만들기', () => (!key || confirm(t('알림/열쇠를 바꿀 때 확인'))) && run(make, async () => { await store.makeNewsKey(); if (live()) await news(live); say('열쇠를 만든 뒤'); }));
  const copy = key && button('열쇠 복사', () => navigator.clipboard.writeText(key.key).then(() => say('열쇠를 복사한 뒤'), () => say('복사하지 못했을 때')), 'btn btn-main');
  side.replaceChildren(el('div', { className: 'box' }, el('p', { textContent: t('화면 위쪽/소식 안내') }), write),
    box('칸 이름/소식 자동화', el('p', { textContent: t('화면 위쪽/소식 자동화 안내') }), key ? el('p', { textContent: `${t('칸 이름/열쇠를 만든 때')}: ${fmt.format(key.at)}` }) : null, el('div', { className: 'btn-row' }, copy, make)));
  main.replaceChildren(el('div', { className: 'ad-contacts' }, list));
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
    const git = el('a', { className: 'btn btn-ghost', href: 'https://github.com/CrazioChae/yeeul-jpop/edit/main/channel.config.json', target: '_blank', rel: 'noopener', textContent: t('버튼/GitHub 열기') });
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
