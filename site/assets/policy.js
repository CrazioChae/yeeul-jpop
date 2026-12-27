// 저작권 정책, 법적 고지, 개인정보 처리방침을 조항별로 읽는 화면. 글은 모두 화면 파일에 있고, 여기서는 어느 조항을 보일지만 정합니다.
// 넓은 화면은 왼쪽 목차에서 고른 조항 하나를 오른쪽에 보이고, 좁은 화면은 누른 조항만 펼칩니다. 두 모양을 나누는 너비는 style.css의 .rd에도 있습니다.
const $ = (s) => document.querySelector(s), all = (s, at = document) => [...at.querySelectorAll(s)];
const TXT = JSON.parse($('#page-text').textContent);
const box = $('#reader'), items = all('.rd-item'), links = all('.rd-toc a'), wide = matchMedia('(min-width: 821px)');
const prev = $('#rd-prev'), next = $('#rd-next');
let now = 0, folded = false, full = false, kind = '';

// "외부 서비스로 전달되는 정보"처럼 작은 제목이 여러 개인 조항은 단추로 하나씩 봅니다.
const tabs = items.map((item) => {
  const parts = all('.rd-part', item);
  if (parts.length < 2) return null;
  const bar = document.createElement('div');
  bar.className = 'rd-tabs';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', item.querySelector('h2').textContent);
  const buttons = parts.map((x, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = x.querySelector('h3').textContent.replace(/\s*\([^)]*\)$/, '');
    b.onclick = () => { at = i; draw(); };
    return b;
  });
  let at = 0;
  bar.append(...buttons);
  parts[0].before(bar);
  return () => {
    bar.hidden = full;
    parts.forEach((x, i) => { x.hidden = !full && i !== at; });
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
  };
});

const shown = () => items.map((_, i) => i).filter((i) => !kind || items[i].dataset.kind === kind);
function draw() {
  const list = shown();
  if (!list.includes(now)) now = list[0];
  const at = list.indexOf(now), one = wide.matches && !full;
  box.dataset.mode = full ? 'all' : 'one';
  items.forEach((x, i) => {
    x.hidden = !list.includes(i);
    x.open = full || (i === now && (one || !folded));
    x.querySelector('summary').tabIndex = one ? -1 : 0; // 넓은 화면에서는 제목일 뿐이라 누를 수 없습니다.
    links[i].parentElement.hidden = x.hidden;
    if (i === now) links[i].setAttribute('aria-current', 'true'); else links[i].removeAttribute('aria-current');
    tabs[i]?.();
  });
  $('#rd-count').textContent = `${list.length}${TXT.count}`;
  $('#rd-where').textContent = `${TXT.name} · ${TXT.clause} ${links[now].querySelector('.rd-no').textContent}`;
  $('#rd-kind').textContent = items[now].dataset.kind;
  $('#rd-at').textContent = `${at + 1} / ${list.length}`;
  prev.setAttribute('aria-disabled', String(at === 0));
  next.setAttribute('aria-disabled', String(at === list.length - 1));
  all('[data-mode]', $('.sub-side')).forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.mode === 'all') === full)));
  all('[data-kind]', $('.rd-kinds') ?? document.createElement('i')).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  // 고른 조항이 목차 안에서 가려지지 않게 합니다.
  const toc = $('.rd-toc ol'), row = links[now].parentElement;
  if (one) toc.scrollTop = Math.max(Math.min(toc.scrollTop, row.offsetTop - 6), row.offsetTop + row.offsetHeight + 6 - toc.clientHeight);
}

// 긴 조항을 읽다가 다른 조항을 고르면 그 조항의 처음부터 보이게 합니다.
const toTop = () => box.getBoundingClientRect().top < 0 && box.scrollIntoView({ behavior: 'instant' });
function go(i) {
  now = i;
  folded = false;
  draw();
  history.replaceState(history.state, '', `#${items[i].id}`);
  if (wide.matches) toTop();
}

const step = (by) => { const list = shown(), i = list[list.indexOf(now) + by]; if (i !== undefined) go(i); };
prev.onclick = () => step(-1);
next.onclick = () => step(1);
links.forEach((a, i) => { a.onclick = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go(i); }; });
items.forEach((x, i) => {
  const top = x.querySelector('summary');
  top.onclick = (e) => {
    if (full) return;
    e.preventDefault();
    if (wide.matches) return;
    // 위에 있던 조항이 접히며 화면이 밀리지 않게, 누른 제목을 제자리에 둡니다.
    const y = top.getBoundingClientRect().top;
    if (i === now && !folded) { folded = true; draw(); } else go(i);
    scrollBy({ top: top.getBoundingClientRect().top - y, behavior: 'instant' });
  };
});
all('[data-mode]', $('.sub-side')).forEach((b) => { b.onclick = () => { full = b.dataset.mode === 'all'; folded = false; draw(); toTop(); }; });
all('.rd-kinds [data-kind]').forEach((b) => { b.onclick = () => { ({ kind } = b.dataset); folded = false; draw(); }; });

// copyright.html#owners처럼 조항의 주소로 들어오면 그 조항을 엽니다.
function byHash() {
  const i = items.findIndex((x) => `#${x.id}` === location.hash);
  if (i < 0) return;
  kind = '';
  now = i;
  folded = false;
  draw();
  if (!wide.matches) items[i].scrollIntoView({ behavior: 'instant' });
}
addEventListener('hashchange', byHash);
wide.addEventListener('change', draw);
// 인쇄할 때는 모든 조항이 나오게 합니다.
let was;
addEventListener('beforeprint', () => { was ??= { full, kind }; full = true; kind = ''; draw(); });
addEventListener('afterprint', () => { ({ full, kind } = was ?? { full, kind }); was = undefined; draw(); });

all('.rd-mode, .rd-kinds').forEach((x) => { x.hidden = false; });
draw();
byHash();
