const $ = (s) => document.querySelector(s);
// 화면에 나오는 글은 문구/*.md에서 옵니다. 여기서 고쳐도 바뀌지 않습니다.
const TXT = JSON.parse($('#page-text')?.textContent ?? '{}');
const MAIL = TXT.mail ?? 'jpopyeeul@gmail.com';

export function videoId(input) {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.split('/')[1]
      : /^youtube(-nocookie)?\.com$/.test(host) ? u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] : null;
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch { return null; }
}

const vform = $('#vform');
if (vform) {
  vform.onsubmit = async (e) => {
    e.preventDefault();
    const out = $('#vout');
    const id = videoId($('#vurl').value);
    if (!id) { out.textContent = TXT.badUrl; return; }
    try {
      const res = await fetch('data/videos.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      const { videos } = await res.json();
      const v = videos.find((x) => x.id === id);
      out.textContent = v
        ? `${TXT.original} "${v.title}"${v.published ? ` · YouTube 게시일 ${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }).format(new Date(v.published))}` : ''}`
        : TXT.notListed;
    } catch {
      out.textContent = '영상 목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    }
  };
}

const rform = $('#rform');
if (rform) {
  const topicValue = () => $('#rtopic').value || '일반 제보';
  const subject = () => `[제보 - ${topicValue()}] 제이팝듣는예을이`;
  const body = () => [
    `제보 주제: ${topicValue()}`,
    $('#rlink').value.trim() ? `관련 주소: ${$('#rlink').value.trim()}` : null,
    `내용:\r\n${$('#rnote').value.trim()}`,
  ].filter(Boolean).join('\r\n');

  rform.onsubmit = (e) => {
    e.preventDefault();
    location.href = `mailto:${MAIL}?subject=${encodeURIComponent(subject())}&body=${encodeURIComponent(body())}`;
    $('#rout').textContent = TXT.opened;
  };

  const rcopy = $('#rcopy');
  if (rcopy) {
    rcopy.onclick = async () => {
      if (!rform.reportValidity()) return;
      const text = `받는 사람: ${MAIL}\r\n제목: ${subject()}\r\n\r\n${body()}`;
      try {
        await navigator.clipboard.writeText(text);
        $('#rout').textContent = TXT.copied;
      } catch {
        $('#rout').textContent = text;
      }
    };
  }

  // community.html?topic=2#report로 들어오면 두 번째 주제를 미리 고릅니다. 게시판이 접힌 뒤 양식 위치로 다시 맞춥니다.
  const topicNo = Number(new URLSearchParams(location.search).get('topic'));
  if (topicNo >= 1 && $('#rtopic')?.options[topicNo]) {
    $('#rtopic').selectedIndex = topicNo;
    if (location.hash === '#report') {
      // 부드럽게 움직이는 도중에 화면 길이가 바뀌면 위치가 어긋나므로, 여는 동안에는 바로 이동합니다.
      const root = document.documentElement;
      root.style.scrollBehavior = 'auto';
      addEventListener('load', () => setTimeout(() => { $('#report').scrollIntoView(); root.style.scrollBehavior = ''; }));
    }
  }

  document.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sel = $('#rtopic');
      if (sel) sel.value = btn.dataset.pick;
      $('#report')?.scrollIntoView({ behavior: 'smooth' });
      $('#rnote')?.focus({ preventScroll: true });
    });
  });
}
