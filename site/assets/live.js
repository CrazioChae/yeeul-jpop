// 채널이 라이브 중이면 구석에 작은 라이브 화면을 띄웁니다. 영상 알림을 켜 둔 사람에게는 새 영상과 라이브 시작을 알립니다.
// 라이브 상태는 data/live.json에서 1분마다, 새 영상은 알림을 켠 사람만 data/videos.json에서 10분마다 읽습니다. 방문자 정보는 어디에도 보내지 않습니다.
const $ = (s) => document.querySelector(s);
const T = JSON.parse($('#live-text').textContent);
const root = document.documentElement;
const box = $('#live'), frame = $('#live-frame'), size = $('#live-size'), dlg = $('#live-dlg'), web = $('#live-web'), out = $('#live-out');
const EVERY = 60e3;
const LONGEST = 12 * 36e5; // 자동 확인이 멈춰도 끝난 라이브가 계속 보이지 않게 합니다.
const framed = window.self !== window.top; // PC의 "모바일 화면 미리보기" 안
const canNotify = 'Notification' in window && window.isSecureContext && !framed && matchMedia('(hover: hover) and (pointer: fine)').matches;
const kept = (area, key) => ({ get: () => { try { return area()[key] ?? ''; } catch { return ''; } }, set: (v) => { try { area()[key] = v; } catch { /* 저장소를 막아 둔 브라우저 */ } } });
const bell = kept(() => localStorage, 'yeeul-live-bell'); // 알림을 켰는지
const told = kept(() => localStorage, 'yeeul-live-told'); // 마지막으로 알린 라이브. 여러 화면에서 거듭 알리지 않습니다.
const seen = kept(() => localStorage, 'yeeul-video-told'); // 마지막으로 알린 영상을 올린 때
const shut = kept(() => sessionStorage, 'yeeul-live-shut'); // 이번에 닫은 라이브
const bellOn = () => canNotify && bell.get() === '1' && Notification.permission === 'granted';
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;

let live = null, big = false, back = null;

const tell = (func, args = []) => frame.querySelector('iframe')?.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com');

function open() {
  if (frame.dataset.id !== live.id) {
    frame.dataset.id = live.id;
    if (live.embed === false) {
      // 다른 사이트에서 재생을 막아 둔 라이브는 그림을 누르면 YouTube로 갑니다.
      const a = Object.assign(document.createElement('a'), { href: watch(live.id), target: '_blank', rel: 'noopener', ariaLabel: T.youtube });
      a.append(Object.assign(new Image(), { src: `https://i.ytimg.com/vi/${live.id}/hqdefault.jpg`, alt: '' }));
      frame.replaceChildren(a);
    } else {
      // 누르지 않아도 저절로 열리므로 맞춤 광고에 시청 정보를 쓰지 않는 개인정보 보호 강화 모드를 씁니다. 처리방침에도 그렇게 적었습니다.
      const q = new URLSearchParams({ autoplay: 1, mute: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin: location.origin });
      frame.replaceChildren(Object.assign(document.createElement('iframe'), {
        src: `https://www.youtube-nocookie.com/embed/${live.id}?${q}`, title: live.title,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin',
      }));
    }
  }
  $('#live-name').textContent = live.title;
  $('#live-youtube').href = watch(live.id);
  box.hidden = false;
  root.classList.add('has-live');
}

function close() {
  resize(false);
  box.hidden = true;
  root.classList.remove('has-live');
  frame.replaceChildren();
  delete frame.dataset.id;
}

// 화면을 옮기면 영상이 처음부터 다시 열리므로, 같은 자리에서 크기만 바꿉니다.
function resize(to) {
  if (big === to) return;
  big = to;
  box.classList.toggle('is-big', big);
  size.textContent = big ? T.small : T.large;
  for (const n of document.body.children) if (n !== box && !n.matches('script, dialog')) n.inert = big;
  document.body.style.overflow = big ? 'hidden' : '';
  if (big) {
    back = document.activeElement;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    tell('unMute');
    setTimeout(() => { if (big) tell('playVideo'); }, 400); // 작은 영상을 눌러 멈췄을 때 다시 틉니다.
    size.focus({ preventScroll: true });
  } else {
    box.removeAttribute('role');
    box.removeAttribute('aria-modal');
    if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
  }
}

function notify() {
  if (told.get() === live.id) return;
  told.set(live.id);
  if (!bellOn() || document.hasFocus()) return; // 보고 있는 화면에는 작은 라이브 화면이 이미 있습니다.
  try {
    const n = new Notification(T.start, { body: live.title, icon: T.icon, tag: `yeeul-live-${live.id}` });
    n.onclick = () => { window.focus(); n.close(); shut.set(''); if (live) { open(); resize(true); } };
  } catch { /* 이 방식을 지원하지 않는 브라우저 */ }
}

// 새 영상이 목록에 들어오면 알립니다. 처음 켰을 때는 지금 있는 영상을 기준으로만 삼습니다.
let videoAt = 0;
async function checkVideos() {
  if (!bellOn() || Date.now() - videoAt < 10 * EVERY - 5e3) return;
  videoAt = Date.now();
  try {
    const { videos } = await (await fetch('data/videos.json', { cache: 'no-cache' })).json();
    const at = (v) => Date.parse(v.published) || 0;
    const newest = Math.max(...videos.map(at)), before = Number(seen.get());
    if (!before) { seen.set(newest); return; }
    if (newest <= before) return;
    seen.set(newest);
    const fresh = videos.filter((v) => at(v) > before && v.format !== 'live').sort((a, b) => at(b) - at(a)); // 라이브는 따로 알립니다.
    if (!fresh.length) return;
    const n = new Notification(T.video, { body: fresh[0].title + (fresh.length > 1 ? ` 외 ${fresh.length - 1}편` : ''), icon: T.icon, tag: `yeeul-video-${fresh[0].id}` });
    n.onclick = () => { n.close(); window.open(watch(fresh[0].id), '_blank', 'noopener'); };
  } catch { /* 다음에 다시 확인합니다. */ }
}

function label() {
  document.querySelectorAll('[data-live-bell]').forEach((b) => {
    b.textContent = live ? T.now : bellOn() ? T.on : T.bell;
    b.classList.toggle('is-live', !!live);
  });
  web.textContent = bellOn() ? T.webOff : T.webOn;
}

function show(next) {
  if (next && !(Date.now() - Date.parse(next.since) < LONGEST && /^[\w-]{11}$/.test(next.id))) next = null;
  const changed = next?.id !== live?.id;
  live = next;
  if (!live) { if (changed) close(); } else {
    if (shut.get() !== live.id) open();
    notify();
  }
  label();
}

async function check() {
  checkVideos();
  if (document.hidden && !bellOn()) return;
  try {
    const res = await fetch('data/live.json', { cache: 'no-cache' });
    if (res.ok) show((await res.json()).live);
  } catch { /* 다음에 다시 확인합니다. */ }
}

size.onclick = () => resize(!big);
$('#live-title').onclick = () => resize(true);
$('#live-close').onclick = () => { shut.set(live?.id ?? ''); close(); };
box.addEventListener('click', (e) => { if (e.target === box) resize(false); }); // 큰 화면의 바깥
addEventListener('keydown', (e) => { if (e.key === 'Escape' && big) resize(false); });
// 작은 영상을 누르면 영상 쪽으로 초점이 넘어갑니다. 영상 위에 다른 것을 덮지 않고 이것으로 누른 것을 압니다.
addEventListener('blur', () => setTimeout(() => { if (!big && !box.hidden && frame.contains(document.activeElement)) resize(true); }));
// 다른 영상을 열면 라이브를 멈춥니다.
document.addEventListener('yeeul:play', () => tell('pauseVideo'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

document.querySelectorAll('[data-live-bell]').forEach((b) => {
  b.hidden = false;
  b.onclick = () => {
    if (live) { shut.set(''); open(); resize(true); return; }
    out.textContent = '';
    dlg.showModal();
  };
});
$('#live-web-part').hidden = !canNotify;
web.onclick = async () => {
  if (bellOn()) { bell.set(''); seen.set(''); out.textContent = T.offDone; } else {
    const ok = await Notification.requestPermission() === 'granted';
    bell.set(ok ? '1' : '');
    out.textContent = ok ? T.onDone : T.blocked;
    videoAt = 0;
    checkVideos();
  }
  label();
};
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
$('#live-dlg-close').onclick = () => dlg.close();

label();
check();
setInterval(check, EVERY);
