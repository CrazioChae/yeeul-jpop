// 마우스로 끌면 휴대폰에서 손가락으로 미는 것처럼 화면이 움직입니다. 터치와 휠은 원래대로 둡니다.
// 글자 위에서 끌면 화면 대신 글자가 선택되어 복사할 수 있습니다. 링크와 단추, 옆으로 미는 줄에서는 화면이 움직입니다.
// 입력칸 안에서는 끌어도 화면이 움직이지 않습니다.
const root = document.documentElement;
const START = 6; // 이만큼(px) 움직여야 끌기로 봅니다. 그보다 작으면 누르기입니다.
const GLIDE = 325; // 손을 뗀 뒤 미끄러지는 정도(ms)
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const NEAR = 6; // 글자에서 이만큼(px) 벗어난 곳까지는 글자로 봅니다.
let drag, pick, glide = 0, block = false;

function scroller(from, axis) {
  const [over, full, seen] = axis === 'x' ? ['overflowX', 'scrollWidth', 'clientWidth'] : ['overflowY', 'scrollHeight', 'clientHeight'];
  for (let n = from; n && n !== document.body && n !== root; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n)[over]) && n[full] > n[seen] + 1) return n;
    if (n.matches('dialog')) return null; // 열린 창 뒤의 화면은 움직이지 않습니다.
  }
  return axis === 'y' ? root : null;
}

function onText(el, x, y) {
  if (el.closest('a, button') || scroller(el, 'x')) return false;
  const range = document.createRange();
  return [...el.childNodes].some((n) => {
    if (n.nodeType !== Node.TEXT_NODE || !n.data.trim()) return false;
    range.selectNodeContents(n);
    return [...range.getClientRects()].some((b) => x > b.left - NEAR && x < b.right + NEAR && y > b.top - NEAR && y < b.bottom + NEAR);
  });
}

const stop = () => { cancelAnimationFrame(glide); glide = 0; };
const at = (d) => (d.axis === 'x' ? d.box.scrollLeft : d.box.scrollTop);
const move = (d, to) => d.box.scrollTo({ [d.axis === 'x' ? 'left' : 'top']: to, behavior: 'instant' });

// 숏폼 줄처럼 카드에 맞춰 멈추는 곳은 가장 가까운 카드로 보냅니다.
function settle(box, to) {
  const pad = parseFloat(getComputedStyle(box).paddingLeft) || 0;
  const left = box.getBoundingClientRect().left + pad - box.scrollLeft;
  const max = box.scrollWidth - box.clientWidth;
  const stops = [...box.children].map((c) => Math.min(max, c.getBoundingClientRect().left - left));
  const near = stops.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a), max);
  const done = () => { clearTimeout(timer); box.removeEventListener('scrollend', done); if (drag?.box !== box) box.style.scrollSnapType = ''; };
  const timer = setTimeout(done, 700);
  box.addEventListener('scrollend', done);
  box.scrollTo({ left: near, behavior: calm.matches ? 'instant' : 'smooth' });
}

function end() {
  const d = drag;
  drag = null;
  if (!d?.axis) return;
  root.classList.remove('is-dragging');
  block = true; // 끌고 나서 놓은 자리의 단추나 링크가 눌리지 않게 합니다.
  setTimeout(() => { block = false; });
  const now = performance.now(), old = d.trail.find((p) => now - p.t < 90);
  const last = d.trail.at(-1);
  let v = old && last.t > old.t ? Math.max(-4, Math.min(4, (old.p - last.p) / (last.t - old.t))) : 0; // 너무 빨리 튕겨도 화면 한두 개만큼만 갑니다.
  if (d.snap) { settle(d.box, at(d) + v * GLIDE); return; }
  if (calm.matches || Math.abs(v) < 0.05) return;
  let t = now, pos = at(d);
  const step = (n) => {
    const dt = Math.max(0, n - t);
    t = n;
    pos += v * dt;
    v *= Math.exp(-dt / GLIDE);
    move(d, pos);
    glide = Math.abs(v) > 0.02 && Math.abs(at(d) - pos) < 2 ? requestAnimationFrame(step) : 0;
  };
  glide = requestAnimationFrame(step);
}

addEventListener('mousedown', (e) => {
  const gliding = glide !== 0;
  stop();
  drag = pick = null;
  block = false;
  if (e.button !== 0 || e.detail > 1 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.clientX >= root.clientWidth || !(e.target instanceof Element) || e.target.closest('input, textarea, select, option, iframe, [contenteditable]')) return;
  if (!gliding && onText(e.target, e.clientX, e.clientY)) { pick = { x: e.clientX, y: e.clientY }; return; }
  drag = { x: e.clientX, y: e.clientY, from: e.target, gliding, trail: [] };
}, true);

addEventListener('mousemove', (e) => {
  if (!drag) return;
  if (!(e.buttons & 1)) { end(); return; } // 창 밖에서 손을 뗀 경우
  if (!drag.axis) {
    const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
    if (Math.max(dx, dy) < START) return;
    drag.axis = dx > dy ? 'x' : 'y';
    drag.box = scroller(drag.from, drag.axis);
    if (!drag.box) { drag = null; return; }
    drag.snap = drag.axis === 'x' && getComputedStyle(drag.box).scrollSnapType !== 'none';
    if (drag.snap) drag.box.style.scrollSnapType = 'none';
    drag.base = at(drag) + (drag.axis === 'x' ? e.clientX : e.clientY);
    root.classList.add('is-dragging');
  }
  const p = drag.axis === 'x' ? e.clientX : e.clientY;
  move(drag, drag.base - p);
  drag.trail.push({ p, t: performance.now() });
  if (drag.trail.length > 30) drag.trail.shift();
});

addEventListener('mouseup', (e) => {
  // 게시글 제목처럼 누르면 펼쳐지는 글자는, 글자를 고른 것만으로 펼쳐지지 않게 합니다.
  if (pick && Math.hypot(e.clientX - pick.x, e.clientY - pick.y) >= START && !getSelection().isCollapsed) { block = true; setTimeout(() => { block = false; }); }
  pick = null;
  if (drag && !drag.axis && drag.gliding) { block = true; setTimeout(() => { block = false; }); } // 미끄러지는 화면을 눌러 멈춘 경우
  end();
  drag = null;
}, true);
addEventListener('blur', end);
addEventListener('wheel', stop, { passive: true });
addEventListener('keydown', stop);
addEventListener('click', (e) => { if (block) { block = false; e.preventDefault(); e.stopPropagation(); } }, true);
for (const type of ['selectstart', 'dragstart']) addEventListener(type, (e) => { if (drag) e.preventDefault(); });
