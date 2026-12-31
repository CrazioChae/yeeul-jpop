import { googleUrl } from './cal-event.js';

const $ = (s) => document.querySelector(s);

// 화면에 나오는 글은 문구/*.md에서 옵니다. 여기 적힌 글은 못 읽었을 때만 씁니다.
const TXT = JSON.parse($('#page-text')?.textContent ?? '{}');

function showEmpty([title, desc]) {
  $('#cal-empty-title').textContent = title;
  $('#cal-empty-desc').textContent = desc;
}

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
const norm = (s) => (s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');

function todaySeoul() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year').value);
  const m = Number(parts.find((p) => p.type === 'month').value) - 1;
  const d = Number(parts.find((p) => p.type === 'day').value);
  return { y, m, d, iso: isoOf(y, m, d) };
}

function diffDays(fromIso, toIso) {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

function coversDate(c, iso) {
  const start = c.startDate;
  const end = c.endDate || c.startDate;
  return Boolean(start && iso >= start && iso <= end);
}

function coversMonth(c, y, m) {
  const first = isoOf(y, m, 1);
  const last = isoOf(y, m, new Date(y, m + 1, 0).getDate());
  const start = c.startDate;
  const end = c.endDate || c.startDate;
  return Boolean(start && start <= last && end >= first);
}

// 검색하거나 상태를 골랐을 때 지금 달에 맞는 공연이 없으면, 가장 가까운 앞으로의 공연(없으면 마지막 지난 공연)이 있는 달로 옮깁니다.
function goToHit() {
  const hits = filtered().filter((c) => c.startDate);
  if (!hits.length || hits.some((c) => coversMonth(c, st.year, st.month))) return;
  const [y, m] = (hits.find((c) => !isDone(c)) ?? hits.at(-1)).startDate.split('-').map(Number);
  st.year = y; st.month = m - 1;
}

const now = todaySeoul();
const st = {
  year: now.y,
  month: now.m,
  selectedIso: null,
  q: '',
  status: 'all',
  concerts: [],
  updatedAt: null,
  loadFailed: false,
};

const isDone = (c) => {
  const end = c.endDate || c.startDate || '';
  return Boolean(end && end < now.iso);
};

function filtered() {
  const needle = norm(st.q);
  return st.concerts.filter((c) => {
    if (st.status === 'upcoming' && isDone(c)) return false;
    if (st.status === 'done' && !isDone(c)) return false;
    if (needle) {
      const hay = norm(`${c.artist || ''}${c.title || ''}${c.venue || ''}${c.city || ''}${c.note || ''}`);
      if (!hay.includes(needle)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (!a.startDate && !b.startDate) return (a.title || '').localeCompare(b.title || '', 'ko');
    if (!a.startDate) return 1;
    if (!b.startDate) return -1;
    return a.startDate.localeCompare(b.startDate);
  });
}

function renderCard(c) {
  const start = c.startDate || '';
  const end = c.endDate && c.endDate !== start ? c.endDate : '';
  const isMultiDay = Boolean(end);
  const dateText = end ? `${start} ~ ${end}` : (start || '날짜 미정');
  const dStart = start ? diffDays(now.iso, start) : null;
  const dEnd = (c.endDate || start) ? diffDays(now.iso, c.endDate || start) : null;

  let badge = '일정 미정';
  let done = false;
  if (dEnd != null && dEnd < 0) { badge = TXT.done ?? '마감'; done = true; }
  else if (dStart === 0 && !isMultiDay) badge = '오늘';
  else if (dStart != null && dStart <= 0) badge = '공연 중';
  else if (dStart != null) badge = `D-${dStart}`;

  // 제목을 누르면 예매처나 공지로 갑니다. 마감한 공연은 예매처 대신 확인한 자료로 이어 줍니다.
  const url = done ? c.source || c.ticketUrl : c.ticketUrl;
  const name = c.title || '공연명 미정';
  const title = /^https?:\/\//i.test(url ?? '')
    ? el('a', {
      href: url,
      target: '_blank',
      rel: 'noopener',
      title: done ? TXT.doneLink ?? '공연 정보 페이지 열기' : TXT.link ?? '예매·공지 페이지 열기',
    }, name, el('span', { className: 'cal-go', textContent: '\u00a0↗', ariaHidden: 'true' }))
    : name;

  const li = el('li', { className: `cal-item${done ? ' done' : ''}` },
    el('div', { className: 'cal-item-top' },
      el('span', { className: `cal-dday${done ? ' done' : ''}`, textContent: badge }),
      el('span', { className: 'cal-item-date', textContent: dateText }),
    ),
    el('h4', {}, title),
  );
  if (c.artist) li.append(el('div', { className: 'cal-artist', textContent: c.artist }));
  const loc = [c.city, c.venue].filter(Boolean).join(' · ');
  if (loc) li.append(el('div', { className: 'cal-venue', textContent: loc }));
  if (c.ticketDate && !done) li.append(el('div', { className: 'cal-venue', textContent: `티켓 오픈: ${c.ticketDate}` }));
  if (c.note) li.append(el('div', { className: 'cal-venue', textContent: c.note }));
  // 등록 창과 일정 파일을 여는 것뿐이라 로그인이나 캘린더 권한이 필요 없습니다.
  if (start && !done && TXT.cal) {
    li.append(el('details', { className: 'cal-add' },
      el('summary', { textContent: TXT.cal.add }),
      el('div', { className: 'cal-add-way' },
        el('a', { href: googleUrl(c, TXT.cal), target: '_blank', rel: 'noopener', textContent: TXT.cal.google }),
        el('a', { href: `cal/${c.id}.ics`, textContent: TXT.cal.file }),
      ),
    ));
  }
  return li;
}

// 이전·다음 일정: 고른 날짜가 있으면 그 날짜, 없으면 오늘(이번 달) 또는 보고 있는 달을 기준으로 가장 가까운 공연일을 찾습니다.
function neighbors(all) {
  const dates = [...new Set(all.map((c) => c.startDate).filter(Boolean))];
  const inThisMonth = st.year === now.y && st.month === now.m;
  const from = st.selectedIso ?? (inThisMonth ? now.iso : isoOf(st.year, st.month, 1));
  return {
    prev: dates.filter((d) => d < from).at(-1),
    next: dates.find((d) => (st.selectedIso ? d > from : d >= from)),
  };
}

function drawJump(all) {
  const near = neighbors(all);
  for (const way of ['prev', 'next']) {
    const iso = near[way];
    const btn = $(`#cal-jump-${way}`);
    btn.dataset.iso = iso ?? '';
    btn.setAttribute('aria-disabled', String(!iso));
    const out = btn.querySelector('.cal-jump-info');
    if (!iso) { out.textContent = TXT.noJump ?? '더 없습니다'; continue; }
    const hits = all.filter((c) => coversDate(c, iso)).sort((x, y) => (y.startDate === iso) - (x.startDate === iso));
    const [y, m, d] = iso.split('-').map(Number);
    out.textContent = `${y === st.year ? '' : `${y}년 `}${m}월 ${d}일 · ${hits[0].artist || hits[0].title}${hits.length > 1 ? ` 외 ${hits.length - 1}건` : ''}`;
  }
}

function draw() {
  const daysEl = $('#cal-days');
  const focusedIso = daysEl.contains(document.activeElement) ? document.activeElement?.dataset?.iso : null;

  $('#cal-month').textContent = `${st.year}년 ${st.month + 1}월`;
  const all = filtered();
  drawJump(all);

  // Calendar grid (Sunday first, 35 or 42 cells)
  const firstDow = new Date(st.year, st.month, 1).getDay();
  const daysInMonth = new Date(st.year, st.month + 1, 0).getDate();
  const totalCells = firstDow + daysInMonth > 35 ? 42 : 35;
  const cells = [];

  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(st.year, st.month, 1 - firstDow + i);
    const cy = dt.getFullYear();
    const cm = dt.getMonth();
    const cd = dt.getDate();
    const iso = isoOf(cy, cm, cd);
    const dow = dt.getDay();
    const outside = cm !== st.month;
    const dayHits = all.filter((c) => coversDate(c, iso));
    const selected = iso === st.selectedIso;

    const cls = ['cal-cell'];
    if (outside) cls.push('outside');
    if (dow === 0) cls.push('sun');
    if (dow === 6) cls.push('sat');
    if (iso === now.iso) cls.push('today');
    if (selected) cls.push('selected');

    const btn = el('button', {
      type: 'button',
      className: cls.join(' '),
      onclick: () => {
        st.selectedIso = st.selectedIso === iso ? null : iso;
        if (outside) { st.year = cy; st.month = cm; }
        draw();
        // 휴대폰에서는 공연 정보가 달력 아래에 있어 그쪽으로 내려갑니다.
        if (st.selectedIso && matchMedia('(max-width: 960px)').matches) $('#cal-side').scrollIntoView({ block: 'start' });
      },
    }, el('span', { className: 'cal-num', textContent: String(cd) }));
    const closed = dayHits.length > 0 && dayHits.every(isDone);
    if (closed) btn.append(el('span', { className: 'cal-closed', textContent: TXT.done ?? '마감' }));
    btn.dataset.iso = iso;
    btn.setAttribute('aria-pressed', String(selected));
    btn.setAttribute('aria-label', `${cm + 1}월 ${cd}일, ${dayHits.length ? `공연 ${dayHits.length}건${closed ? `, ${TXT.done ?? '마감'}` : ''}` : '공연 없음'}`);

    dayHits.slice(0, 2).forEach((c) => {
      btn.append(el('span', { className: `cal-pill${isDone(c) ? ' done' : ''}`, textContent: c.artist || c.title }));
    });
    if (dayHits.length > 2) {
      btn.append(el('span', { className: 'cal-more', textContent: `+${dayHits.length - 2}건` }));
    }
    cells.push(btn);
  }
  daysEl.replaceChildren(...cells);

  if (focusedIso) {
    daysEl.querySelector(`button[data-iso="${focusedIso}"]`)?.focus();
  }

  // 고른 날짜의 공연 정보. 날짜를 고르기 전에는 안내만 보입니다.
  const inView = st.selectedIso ? all.filter((c) => coversDate(c, st.selectedIso)) : [];
  // 아직 볼 수 있는 공연을 먼저, 마감한 공연을 뒤에 둡니다.
  const listHits = [...inView.filter((c) => !isDone(c)), ...inView.filter(isDone)];
  const tbdHits = all.filter((c) => !c.startDate);

  const missing = st.loadFailed || !st.concerts.length || (!st.selectedIso && !all.length);
  $('#cal-day').hidden = !st.selectedIso || missing;
  if (st.selectedIso) {
    const [y, m, d] = st.selectedIso.split('-').map(Number);
    $('#cal-list-title').textContent = `${y}년 ${m}월 ${d}일`;
  }
  const picking = st.q.trim() || st.status !== 'all';
  $('#cal-pick').hidden = !!st.selectedIso || missing;
  $('#cal-pick').textContent = picking ? `공연 ${all.length}건을 찾았습니다. ${TXT.found ?? ''}` : TXT.pick ?? '';
  $('#cal-count').textContent = `${listHits.length}건`;
  $('#cal-list').replaceChildren(...listHits.map(renderCard));

  const tbdWrap = $('#cal-tbd');
  if (tbdWrap) {
    tbdWrap.hidden = tbdHits.length === 0;
    $('#cal-tbd-count').textContent = `${tbdHits.length}건`;
    $('#cal-tbd-list').replaceChildren(...tbdHits.map(renderCard));
  }

  const empty = $('#cal-empty');
  empty.hidden = !missing && (!st.selectedIso || listHits.length > 0);
  if (!empty.hidden) {
    if (st.loadFailed) {
      showEmpty(TXT.failed ?? ['일정을 불러오지 못했습니다', '잠시 뒤 페이지를 새로 고쳐 다시 시도해 주세요.']);
    } else if (st.concerts.length === 0) {
      showEmpty(TXT.none ?? ['내한 공연 일정을 준비 중입니다', '곧 J-POP 아티스트의 내한 공연과 예매 일정이 업데이트됩니다. 놓친 공연 소식이 있다면 제보해 주세요.']);
    } else if (st.selectedIso) {
      showEmpty(TXT.noneOnDay ?? ['선택한 날짜에 등록된 공연이 없습니다', '공연 이름이 적힌 날짜를 눌러 주세요.']);
    } else {
      showEmpty(TXT.noneInList ?? ['조건에 맞는 공연 일정이 없습니다', '검색어나 공연 상태를 바꿔 확인해 보세요.']);
    }
  }

  const notice = TXT.note ?? '예매 전 공식 공지를 꼭 확인해 주세요.';
  $('#cal-updated').textContent = st.updatedAt
    ? `마지막 갱신 ${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long' }).format(new Date(st.updatedAt))} · ${notice}`
    : `공연 일정 데이터는 수시로 업데이트됩니다. ${notice}`;
  $('#cal-source').hidden = !st.concerts.some((c) => c.source?.includes('kopis.or.kr'));
}

$('#cal-prev').onclick = () => {
  st.month--;
  if (st.month < 0) { st.month = 11; st.year--; }
  st.selectedIso = null;
  draw();
};
$('#cal-next').onclick = () => {
  st.month++;
  if (st.month > 11) { st.month = 0; st.year++; }
  st.selectedIso = null;
  draw();
};
for (const way of ['prev', 'next']) {
  $(`#cal-jump-${way}`).onclick = (e) => {
    const btn = e.currentTarget;
    const { iso } = btn.dataset;
    if (!iso) return;
    const top = btn.getBoundingClientRect().top;
    const [y, m] = iso.split('-').map(Number);
    st.year = y; st.month = m - 1; st.selectedIso = iso;
    draw();
    // 휴대폰에서는 달력이 위에 있어, 달의 줄 수가 바뀌어도 단추가 손가락 밑에 그대로 있게 합니다.
    scrollBy({ top: btn.getBoundingClientRect().top - top, behavior: 'instant' });
  };
}
$('#cal-today').onclick = () => {
  st.year = now.y; st.month = now.m; st.selectedIso = null;
  draw();
};
$('#cal-q').oninput = (e) => { st.q = e.target.value; st.selectedIso = null; goToHit(); draw(); };
$('#cal-status').onchange = (e) => { st.status = e.target.value; st.selectedIso = null; goToHit(); draw(); };

try {
  const res = await fetch('data/concerts.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  st.concerts = Array.isArray(data.concerts) ? data.concerts : [];
  st.updatedAt = data.updatedAt || null;
} catch (e) {
  console.error(e);
  st.loadFailed = true;
}
draw();
