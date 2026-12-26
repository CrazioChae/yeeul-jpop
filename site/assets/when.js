// 예약 시각을 눌러서 고르는 칸. 달력에서 날짜를, 단추에서 시간을 고릅니다. 어느 나라에서 열어도 한국 시간입니다.
import { el } from './ui.js';
const MIN = 6e4, HOUR = 60 * MIN, DAY = 24 * HOUR, KST = 9 * HOUR;
const LAST = 30; // 며칠 뒤까지 예약할 수 있는지
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const full = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
const dayText = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' });

// 1분 뒤부터 30일 뒤까지 예약할 수 있습니다.
export const canBook = (at, now = Date.now()) => at > now + MIN && at < now + LAST * DAY;
// from부터 long 동안에 고를 수 있는 시각(5분 간격)이 있는지
export const hasTime = (from, long, now = Date.now()) => from + long - 5 * MIN > now + MIN && from < now + LAST * DAY;
// 날짜는 1970년 1월 1일부터 센 번호로 다룹니다(한국 날짜).
export const dayOf = (at) => Math.floor((at + KST) / DAY);
export const startOf = (day) => day * DAY - KST;
export const timeOf = ({ day, pm, hour, min }) => startOf(day) + ((hour % 12) + (pm ? 12 : 0)) * HOUR + min * MIN;
const monthOf = (day) => { const d = new Date(day * DAY); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

export function whenBox({ t }) {
  const st = { day: null, pm: true, hour: null, min: 0, month: 0 };
  const get = () => (st.day === null || st.hour === null ? null : timeOf(st));
  const btn = (text, className, onclick) => el('button', { type: 'button', className, textContent: text, onclick });
  const open = btn('', 'ad-when-open', () => toggle(panel.hidden));
  const clear = btn(t('버튼/예약 시각 비우기'), 'btn btn-ghost', () => { st.day = st.hour = null; st.month = 0; draw(); open.focus(); });

  // 달력
  const name = el('strong', { ariaLive: 'polite' }), days = el('div', { className: 'ad-when-days' });
  const go = (n) => { st.month += n; draw(); };
  const prev = btn('‹', 'ad-when-turn', () => go(-1)), next = btn('›', 'ad-when-turn', () => go(1));
  prev.ariaLabel = t('버튼/이전 달');
  next.ariaLabel = t('버튼/다음 달');
  let drawn, cells = [];
  const drawMonth = () => {
    if (drawn === st.month) return;
    drawn = st.month;
    const first = Date.UTC(Math.floor(st.month / 12), st.month % 12) / DAY, end = Date.UTC(Math.floor(st.month / 12), st.month % 12 + 1) / DAY;
    name.textContent = `${Math.floor(st.month / 12)}년 ${st.month % 12 + 1}월`;
    cells = Array.from({ length: end - first }, (_, i) => {
      const day = first + i, b = btn(String(i + 1), '', () => { st.day = day; draw(); });
      b.ariaLabel = dayText.format(day * DAY);
      return [b, day];
    });
    days.replaceChildren(...Array.from({ length: new Date(first * DAY).getUTCDay() }, () => el('span')), ...cells.map(([b]) => b));
  };

  // 시간
  const halves = [false, true].map((pm) => [btn(t(`칸 이름/${pm ? '오후' : '오전'}`), '', () => { st.pm = pm; draw(); }), pm]);
  const hours = HOURS.map((h) => [btn(`${h}시`, '', () => { st.hour = h; draw(); }), h]);
  const mins = MINUTES.map((m) => [btn(`${String(m).padStart(2, '0')}분`, '', () => { st.min = m; draw(); }), m]);
  const group = (key, className, list) => { const g = el('div', { className, ariaLabel: t(key) }, ...list.map(([b]) => b)); g.setAttribute('role', 'group'); return g; };
  const panel = el('div', { className: 'ad-when-panel', hidden: true },
    el('div', { className: 'ad-when-cal' },
      el('div', { className: 'ad-when-head' }, prev, name, next),
      el('div', { className: 'ad-when-week', ariaHidden: 'true' }, ...[...'일월화수목금토'].map((x) => el('span', { textContent: x }))),
      days),
    el('div', { className: 'ad-when-time' },
      group('칸 이름/오전 오후', 'seg', halves),
      group('칸 이름/시', 'ad-when-grid', hours),
      group('칸 이름/분', 'ad-when-grid', mins)));

  const mark = (list, now, ok) => list.forEach(([b, v]) => { b.setAttribute('aria-pressed', String(v === now)); b.disabled = !ok(v); });
  function draw() {
    const now = Date.now(), today = dayOf(now), { day } = st;
    const half = (pm) => day === null || hasTime(startOf(day) + (pm ? 12 : 0) * HOUR, 12 * HOUR, now);
    const hour = (h) => day === null || hasTime(timeOf({ ...st, hour: h, min: 0 }), HOUR, now);
    const min = (m) => day === null || st.hour === null || canBook(timeOf({ ...st, min: m }), now);
    // 고른 날짜에 없는 시간이면 가까운 것으로 옮기거나 비웁니다.
    if (!half(st.pm)) st.pm = !st.pm;
    if (st.hour !== null && !hour(st.hour)) st.hour = null;
    if (st.hour !== null && !min(st.min)) st.min = MINUTES.find(min) ?? 0;
    const [low, high] = [monthOf(today), monthOf(dayOf(now + LAST * DAY))];
    st.month = Math.min(high, Math.max(low, st.month));
    prev.disabled = st.month === low;
    next.disabled = st.month === high;
    drawMonth();
    mark(cells, day, (d) => hasTime(startOf(d), DAY, now));
    cells.forEach(([b, d]) => { if (d === today) b.setAttribute('aria-current', 'date'); else b.removeAttribute('aria-current'); });
    mark(halves, st.pm, half);
    mark(hours, st.hour, hour);
    mark(mins, st.hour === null ? null : st.min, min);
    const at = get();
    open.textContent = at !== null ? full.format(at) : day !== null ? `${dayText.format(day * DAY)} · ${t('알림/예약 시간을 고를 때')}` : st.hour !== null ? t('알림/예약 날짜를 고를 때') : t('버튼/날짜와 시간 고르기');
    open.classList.toggle('is-set', at !== null);
    clear.hidden = day === null && st.hour === null;
  }
  const toggle = (on) => {
    panel.hidden = !on;
    open.setAttribute('aria-expanded', String(on));
    if (on && st.day !== null) st.month = monthOf(st.day);
    draw();
  };
  toggle(false);
  const label = el('span', { textContent: t('칸 이름/예약 시각') }), node = el('div', { className: 'ad-field ad-when' }, label, el('div', { className: 'ad-when-bar' }, open, clear), panel);
  node.setAttribute('role', 'group');
  node.ariaLabel = label.textContent;
  return { node, get, open: () => { toggle(true); open.focus(); } };
}
