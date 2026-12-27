// 관리자 페이지의 방문자 칸. 오늘 숫자, 최근 30일 막대그래프, 날짜별 표를 보입니다.
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
export const people = (n) => `${n.toLocaleString('ko-KR')}명`;
const date = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric' });
// day는 한국 날짜를 센 번호입니다(design.js의 dayNo).
const name = (day) => date.format(new Date(day * 864e5));

// 하루 평균. 아직 끝나지 않은 오늘과, 세기 시작하기 전 날은 넣지 않습니다.
export function average(list) {
  const past = list.slice(0, -1), from = past.findIndex((x) => x.n !== null);
  if (from < 0) return null;
  const xs = past.slice(from);
  return Math.round(xs.reduce((sum, x) => sum + (x.n ?? 0), 0) / xs.length);
}

function chart(list, t) {
  const top = Math.max(1, ...list.map((x) => x.n ?? 0)), avg = average(list);
  const value = (x) => (x.n === null ? t('칸 이름/방문 기록 없음') : people(x.n));
  const rest = avg === null ? '' : `${t('칸 이름/하루 평균')} ${people(avg)}`;
  const read = make('span', { className: 'vs-read', textContent: rest });
  const bars = list.map((x) => {
    const b = make('i');
    if (x.n) b.style.height = `max(2px, ${(x.n / top) * 100}%)`;
    return make('span', { className: 'vs-day' }, b);
  });
  const plot = make('div', { className: 'vs-plot', tabIndex: 0 }, ...bars);
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${t('칸 이름/최근 30일')}. ${rest}`);
  let at = -1;
  const show = (i) => {
    bars[at]?.classList.remove('on');
    at = i;
    bars[at]?.classList.add('on');
    read.replaceChildren(...(at < 0 ? [rest] : [make('b', { textContent: value(list[at]) }), ` ${name(list[at].day)}`]));
  };
  // 막대가 가늘어 정확히 누르기 어려우므로 가장 가까운 날을 고릅니다.
  const near = (e) => { const r = plot.getBoundingClientRect(); show(Math.max(0, Math.min(list.length - 1, Math.floor(((e.clientX - r.left) / r.width) * list.length)))); };
  plot.addEventListener('pointermove', near);
  plot.addEventListener('pointerdown', near);
  plot.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(-1));
  plot.addEventListener('focus', () => at < 0 && show(list.length - 1));
  plot.addEventListener('blur', () => show(-1));
  plot.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(Math.max(0, Math.min(list.length - 1, to)));
  });
  const row = (x) => make('tr', {}, make('th', { scope: 'row', textContent: name(x.day) }), make('td', { textContent: value(x) }));
  return [
    make('div', { className: 'vs-head' }, make('span', { textContent: t('칸 이름/최근 30일') }), read),
    make('div', { className: 'vs-top', ariaHidden: 'true' }, make('span', { textContent: people(top) })),
    plot,
    make('div', { className: 'vs-ends', ariaHidden: 'true' }, make('span', { textContent: name(list[0].day) }), make('span', { textContent: t('칸 이름/오늘') })),
    make('details', { className: 'vs-table' }, make('summary', { textContent: t('칸 이름/날짜별로 보기') }),
      make('div', { className: 'vs-scroll', tabIndex: 0 }, make('table', {},
        make('thead', {}, make('tr', {}, make('th', { scope: 'col', textContent: t('칸 이름/방문 날짜') }), make('th', { scope: 'col', textContent: t('칸 이름/방문자') }))),
        make('tbody', {}, ...[...list].reverse().map(row))))),
  ];
}

// 오늘 숫자를 보이는 단추. 누르면 show(그래프)로 창을 띄웁니다.
export function visitsBox(load, t, show) {
  const today = make('strong', { textContent: '…' });
  let list = null;
  const node = make('button', { type: 'button', className: 'ad-visits', disabled: true, onclick: () => show([make('div', { className: 'vs' }, ...chart(list, t)), make('p', { className: 'vs-note', textContent: t('화면 위쪽/오늘 방문자 설명') })]) },
    make('span', { textContent: t('화면 위쪽/오늘 방문자') }), today, make('span', { className: 'ad-visits-more', textContent: t('칸 이름/최근 30일') }));
  load().then((xs) => { list = xs; today.textContent = people(list.at(-1).n ?? 0); node.disabled = false; }).catch((e) => { console.warn(e.code ?? e.message); today.textContent = '-'; });
  return node;
}
