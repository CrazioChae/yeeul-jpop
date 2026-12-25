const $ = (s) => document.querySelector(s);
const PAGE = 8;

const FORMATS = { short: '숏폼', long: '롱폼', all: '전체' };
const TOPICS = {
  compare:  { label: '음색 비교',      color: '#b8008f', ink: '#ffffff' },
  cover:    { label: '커버·라이브',    color: '#cc0e0e', ink: '#ffffff' },
  story:    { label: 'J-POP 이야기',   color: '#0028e8', ink: '#ffffff' },
  rank:     { label: '순위·투표',      color: '#ffe600', ink: '#111111' },
  playlist: { label: '추천·플레이리스트', color: '#c41024', ink: '#ffffff' },
  news:     { label: '공연·방송 소식', color: '#bf102b', ink: '#ffffff' },
  lyrics:   { label: '가사 번역',      color: '#b53c16', ink: '#ffffff' },
  vlog:     { label: '직찍·V-log',     color: '#2d3142', ink: '#ffffff' },
};

// 화면에 나오는 글은 문구/*.md에서 옵니다. 여기 적힌 글은 못 읽었을 때만 씁니다.
const TXT = JSON.parse($('#page-text')?.textContent ?? '{}');
for (const [k, label] of Object.entries(TXT.topics ?? {})) TOPICS[k].label = label;

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

const dateFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'short', day: 'numeric' });
const fmtViews = (n) => {
  if (n == null) return '';
  if (n >= 10000) {
    const man = n / 10000;
    return `${man >= 100 ? Math.round(man) : man.toFixed(1).replace(/\.0$/, '')}만회`;
  }
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}천회`;
  return `${n}회`;
};
const watchUrl = (v) => v.format === 'short' ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;

// 채널에서 설정한 썸네일을 씁니다. 숏폼은 YouTube 숏폼 탭에 나오는 세로 그림(oardefault)이고, 없으면 가로 썸네일의 가운데를 보여 줍니다.
// oar2는 YouTube가 영상에서 자동으로 뽑은 장면이라 설정한 것과 다릅니다.
function thumbImg(v, tall, eager = false) {
  const list = [...(tall ? [`vi_webp/${v.id}/oardefault.webp`] : []), `vi/${v.id}/hq720.jpg`, `vi/${v.id}/hqdefault.jpg`];
  const img = el('img', { alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async' });
  const next = () => { if (list.length) img.src = `https://i.ytimg.com/${list.shift()}`; else img.onload = img.onerror = null; };
  img.onerror = next;
  img.onload = () => { if (img.naturalWidth <= 120) next(); }; // 없는 그림이면 YouTube가 너비 120px 회색 그림을 보냅니다.
  next();
  return img;
}

/* 재생 모달: 9:16 숏폼 세로 플레이어 + 이전/다음 연속 탐색 */
const dlg = $('#dlg');
let queue = [];
let qIdx = 0;

function openPlayer(list, idx) {
  queue = list;
  qIdx = idx;
  renderPlayer();
  document.dispatchEvent(new Event('yeeul:play')); // 라이브가 열려 있으면 멈춥니다.
  if (!dlg.open) {
    dlg.showModal();
    // 플레이어 안에 초점이 있으면 Esc가 듣지 않습니다.
    $('#dclose').focus({ preventScroll: true });
  }
}

function renderPlayer() {
  const v = queue[qIdx];
  if (!v) return;
  const t = TOPICS[v.topic] || { label: v.topic, color: '#0028e8', ink: '#ffffff' };
  dlg.classList.toggle('tall', v.format === 'short');
  const kicker = $('#dkicker');
  kicker.textContent = `${FORMATS[v.format] || '영상'} · ${t.label}`;
  kicker.style.background = t.color;
  kicker.style.color = t.ink;
  $('#dtitle').textContent = v.title;
  $('#dmeta').textContent = [v.date && dateFmt.format(new Date(v.date)), fmtViews(v.views)].filter(Boolean).join(' · ');
  $('#dlink').href = watchUrl(v);
  $('#dwrite').href = `community.html?video=${v.id}#cb-form`;
  $('#dprev').disabled = qIdx <= 0;
  $('#dnext').disabled = qIdx >= queue.length - 1;
  // 자동 재생한 영상은 YouTube 조회수에 들어가지 않아, 방문자가 플레이어의 재생 버튼을 직접 누르게 합니다.
  $('#frame').replaceChildren(el('iframe', {
    src: `https://www.youtube-nocookie.com/embed/${v.id}?playsinline=1&rel=0`,
    title: v.title,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowFullscreen: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
  }));
}

$('#dprev').onclick = () => { if (qIdx > 0) { qIdx--; renderPlayer(); } };
$('#dnext').onclick = () => { if (qIdx < queue.length - 1) { qIdx++; renderPlayer(); } };
$('#dclose').onclick = () => dlg.close();
dlg.addEventListener('close', () => $('#frame').replaceChildren());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

function makeCard(v, list, idx, { tall = true, rank = null, onPaper = false } = {}) {
  const t = TOPICS[v.topic] || { label: '영상', color: '#0028e8', ink: '#ffffff' };
  const btn = el('button', {
    type: 'button',
    className: `short-card${onPaper ? ' paper-card' : ''}`,
    onclick: () => openPlayer(list, idx),
  });
  btn.style.setProperty('--card-accent', t.color);
  btn.style.setProperty('--card-ink', t.ink);

  const poster = el('span', { className: 'short-poster' },
    thumbImg(v, tall, idx < 5),
    el('span', { className: 'badge-top', textContent: rank != null ? `TOP ${rank}` : t.label }),
  );
  if (v.views != null) {
    poster.append(el('span', { className: 'badge-views', textContent: fmtViews(v.views) }));
  }
  const orb = el('span', { className: 'play-orb' });
  orb.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  poster.append(orb);

  const meta = el('span', { className: 'meta' },
    el('span', { className: 'dot-tag' }),
    [t.label, v.date && dateFmt.format(new Date(v.date))].filter(Boolean).join(' · '),
  );
  const cap = el('span', { className: 'short-caption' },
    el('b', { textContent: v.title }),
    meta,
  );

  btn.append(poster, cap);
  return el('li', {}, btn);
}

/* 9:16 대표 숏폼 무대 (최신 5 / 인기 TOP 5 전환) */
function mountStage(videos) {
  const shorts = videos.filter((v) => v.format === 'short');
  const lyrics = videos.filter((v) => v.topic === 'lyrics');
  const topShorts = [...shorts].sort((a, b) => (b.views ?? -1) - (a.views ?? -1));

  $('#stat-top').textContent = fmtViews(topShorts[0]?.views) || '—';
  $('#stat-shorts').textContent = `${shorts.length}편`;
  $('#stat-lyrics').textContent = `${lyrics.length}편`;

  let mode = 'new';
  const rail = $('#cues');
  const draw = () => {
    const list = (mode === 'top' ? topShorts : shorts).slice(0, 5);
    const source = list.length ? list : videos.slice(0, 5);
    rail.replaceChildren(...source.map((v, i) =>
      makeCard(v, source, i, { tall: v.format === 'short', rank: mode === 'top' ? i + 1 : null }),
    ));
  };

  $('#stage-top').onclick = () => {
    mode = 'top';
    $('#stage-top').setAttribute('aria-pressed', 'true');
    $('#stage-new').setAttribute('aria-pressed', 'false');
    draw();
  };
  $('#stage-new').onclick = () => {
    mode = 'new';
    $('#stage-new').setAttribute('aria-pressed', 'true');
    $('#stage-top').setAttribute('aria-pressed', 'false');
    draw();
  };
  draw();
}

/* 전체 목록 (기본값: 숏폼 우선) */
function mountArchive({ videos, complete }) {
  const q = new URLSearchParams(location.search);
  const st = {
    format: q.get('format') ?? 'short',
    topic: q.get('topic') ?? 'all',
    artist: q.get('artist') ?? '',
    sort: q.get('sort') ?? 'new',
    q: q.get('q') ?? '',
  };
  if (!(st.format in FORMATS)) st.format = 'short';
  if (!(st.topic in TOPICS)) st.topic = 'all';
  if (st.sort !== 'views') st.sort = 'new';
  let limit = PAGE;

  const count = (list, key) => list.reduce((m, v) => m.set(key(v), (m.get(key(v)) ?? 0) + 1), new Map());
  const byFormat = count(videos, (v) => v.format);
  if (st.format !== 'all' && !byFormat.has(st.format)) st.format = 'all';

  const artists = new Map();
  for (const v of videos) for (const a of v.artists) artists.set(a, (artists.get(a) ?? 0) + 1);
  $('#artist').append(...[...artists].sort((a, b) => b[1] - a[1]).map(([a, c]) => el('option', { value: a, textContent: `${a} (${c})` })));
  if (!artists.has(st.artist)) st.artist = '';
  $('#artist').value = st.artist;
  $('#sort').value = st.sort;
  $('#q').value = st.q;

  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

  function set(change) {
    Object.assign(st, change);
    if ('format' in change) st.topic = 'all';
    limit = PAGE;
    draw();
  }

  function draw() {
    const box = document.activeElement?.closest?.('#tabs, #chips');
    const pos = box ? [...box.children].indexOf(document.activeElement) : -1;

    const inFormat = videos.filter((v) => st.format === 'all' || v.format === st.format);
    const topics = count(inFormat, (v) => v.topic);

    $('#tabs').replaceChildren(...Object.entries(FORMATS)
      .filter(([k]) => k === 'all' || byFormat.has(k))
      .map(([k, label]) => {
        const b = el('button', { type: 'button', className: 'ftab', onclick: () => set({ format: k }) },
          label, el('small', { textContent: k === 'all' ? videos.length : byFormat.get(k) }));
        b.setAttribute('aria-pressed', st.format === k);
        return b;
      }));

    const allChip = el('button', { type: 'button', className: 'tchip', onclick: () => set({ topic: 'all' }) }, '전체 주제');
    allChip.setAttribute('aria-pressed', st.topic === 'all');
    $('#chips').replaceChildren(allChip, ...Object.entries(TOPICS)
      .filter(([k]) => topics.has(k))
      .map(([k, info]) => {
        const b = el('button', { type: 'button', className: 'tchip', onclick: () => set({ topic: st.topic === k ? 'all' : k }) },
          el('span', { className: 'swatch' }), info.label);
        b.style.setProperty('--chip-c', info.color);
        b.style.setProperty('--chip-ink', info.ink);
        b.setAttribute('aria-pressed', st.topic === k);
        return b;
      }));

    if (box) (box.children[pos] ?? box.querySelector('[aria-pressed=true]'))?.focus();

    const needle = norm(st.q);
    let hit = inFormat.filter((v) =>
      (st.topic === 'all' || v.topic === st.topic)
      && (!st.artist || v.artists.includes(st.artist))
      && (!needle || norm(v.title + v.artists.join('')).includes(needle)),
    );
    if (st.sort === 'views') hit = [...hit].sort((a, b) => (b.views ?? -1) - (a.views ?? -1));

    const tall = st.format === 'short';
    const grid = $('#grid');
    grid.classList.toggle('wide', !tall);
    grid.replaceChildren(...hit.slice(0, limit).map((v, i) =>
      makeCard(v, hit, i, { tall, onPaper: true }),
    ));

    $('#count').textContent = `${hit.length}개`;
    $('#empty').hidden = hit.length > 0;
    $('#more').hidden = hit.length <= limit;

    const p = new URLSearchParams();
    if (st.format !== 'short') p.set('format', st.format);
    if (st.topic !== 'all') p.set('topic', st.topic);
    if (st.artist) p.set('artist', st.artist);
    if (st.sort !== 'new') p.set('sort', st.sort);
    if (st.q) p.set('q', st.q);
    history.replaceState(null, '', (p.size ? `?${p}` : location.pathname) + location.hash);
  }

  $('#artist').onchange = (e) => set({ artist: e.target.value });
  $('#sort').onchange = (e) => set({ sort: e.target.value });
  $('#q').oninput = (e) => set({ q: e.target.value });
  $('#reset').onclick = () => {
    $('#q').value = $('#artist').value = '';
    set({ format: 'short', topic: 'all', artist: '', q: '' });
  };
  $('#more').onclick = () => {
    const from = limit;
    limit += PAGE;
    draw();
    $('#grid').children[from]?.querySelector('button')?.focus();
  };
  $('#older').hidden = complete;
  draw();
}

try {
  const res = await fetch('data/videos.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  // 라이브는 따로 나누지 않고 롱폼에 넣습니다. 자료의 'live' 표시는 방송일을 계산할 때 씁니다.
  for (const v of data.videos) if (v.format === 'live') v.format = 'long';
  mountStage(data.videos);
  mountArchive(data);
  $('#updated').textContent = `마지막 갱신 ${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }).format(data.updatedAt)}`;
} catch (e) {
  console.error(e);
  $('#fail').hidden = false;
  $('#cues').hidden = $('#browse').hidden = true;
}
