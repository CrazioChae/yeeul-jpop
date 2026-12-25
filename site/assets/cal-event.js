// 공연 하나를 캘린더 일정으로 바꿉니다. 화면(Google 캘린더 링크)과 scripts/pages.mjs(.ics 파일)가 함께 씁니다.
const DAY = 86400000, HOURS = 2;
const day = (iso, add = 0) => new Date(Date.parse(`${iso}T00:00:00Z`) + add * DAY).toISOString().slice(0, 10).replaceAll('-', '');
const utc = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');

// 하루 공연이고 시작 시각이 하나로 적혀 있을 때만 시각을 넣습니다. 나머지는 하루 종일 일정입니다.
export function startTime(c) {
  if (c.endDate && c.endDate !== c.startDate) return null;
  const all = [...(c.note ?? '').matchAll(/(오전|오후) (\d{1,2})시(?: (\d{1,2})분)?/g)];
  if (all.length !== 1 || !/^ 시작/.test(c.note.slice(all[0].index + all[0][0].length))) return null;
  const [, half, h, m = '0'] = all[0];
  return { h: (Number(h) % 12) + (half === '오후' ? 12 : 0), m: Number(m) };
}

export function calEvent(c, { timed = '', changed = '' } = {}) {
  const at = startTime(c), link = c.ticketUrl || c.source;
  const from = at && Date.parse(`${c.startDate}T${String(at.h).padStart(2, '0')}:${String(at.m).padStart(2, '0')}:00+09:00`);
  return {
    title: c.title || c.artist,
    place: [c.venue, c.city].filter(Boolean).join(', '),
    text: [c.artist, c.note, /^https?:\/\//i.test(link ?? '') && link, [at && timed, changed].filter(Boolean).join(' ')].filter(Boolean).join('\n'),
    allDay: !at,
    start: at ? utc(from) : day(c.startDate),
    end: at ? utc(from + HOURS * 3600000) : day(c.endDate || c.startDate, 1),
  };
}

export function googleUrl(c, texts) {
  const e = calEvent(c, texts);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${e.start}/${e.end}`, details: e.text, location: e.place })}`;
}

// 한 줄은 75바이트까지입니다. 한글 가운데를 자르지 않도록 글자 단위로 나눕니다.
function fold(line) {
  const size = new TextEncoder(), out = [''];
  let n = 0;
  for (const ch of line) {
    const b = size.encode(ch).length;
    if (n + b > 74) { out.push(' '); n = 1; }
    out[out.length - 1] += ch;
    n += b;
  }
  return out.join('\r\n');
}
const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

export function ics(c, texts) {
  const e = calEvent(c, texts), kind = e.allDay ? ';VALUE=DATE' : '';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YeEul JPOP//KO', 'BEGIN:VEVENT', `UID:${c.id}@yeeul-jpop`,
    `DTSTAMP:${day(c.checkedAt || c.startDate)}T000000Z`, `DTSTART${kind}:${e.start}`, `DTEND${kind}:${e.end}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.place)}`, `DESCRIPTION:${esc(e.text)}`, 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
