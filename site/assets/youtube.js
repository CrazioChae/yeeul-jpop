// 글에 적은 유튜브 링크를 찾아 영상으로 보이게 합니다. 보통 영상, 쇼츠, 라이브, 짧은 주소(youtu.be)를 알아봅니다.
export const MAX_VIDEOS = 3; // 글 하나에 보일 영상 수. 넘는 링크는 글자로 남습니다.
const LINK = /(?<![\w.@/-])(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\/[\w\-./?=&%#~+:]+/gi;

// 1h2m3s, 2m, 90, 90s를 초로 바꿉니다.
const seconds = (v) => { const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(v ?? ''); return m ? (m[1] | 0) * 3600 + (m[2] | 0) * 60 + (m[3] | 0) : 0; };

// 링크 하나를 읽습니다. 영상 주소가 아니면(채널, 재생목록 등) null입니다.
export function readVideo(link) {
  let url;
  try { url = new URL(/^https?:/i.test(link) ? link : `https://${link}`); } catch { return null; }
  const [, first, second] = url.pathname.split('/');
  const id = url.hostname === 'youtu.be' ? first : ['shorts', 'live', 'embed'].includes(first) ? second : first === 'watch' ? url.searchParams.get('v') : '';
  if (!/^[\w-]{11}$/.test(id ?? '')) return null;
  return { id, short: first === 'shorts', start: Math.min(seconds(url.searchParams.get('t') ?? url.searchParams.get('start')), 86400) };
}

// 글에 적은 영상 링크를 모두 찾습니다. from과 to는 글에서 뺄 자리이고, 괄호 안에 링크만 있으면 괄호까지입니다.
export function findVideos(text) {
  const found = [];
  for (const { 0: raw, index } of text.matchAll(LINK)) {
    const link = raw.replace(/[.?:&#]+$/, ''), video = readVideo(link), end = index + link.length;
    if (!video) continue;
    const wrapped = text[index - 1] === '(' && text[end] === ')';
    found.push({ link, video, from: index - wrapped, to: end + wrapped });
  }
  return found;
}

// 링크를 뺀 자리에 남는 빈 괄호와 빈 줄을 지웁니다.
const tidy = (s) => s.replace(/\(\)/g, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

// 글을 글자와 영상으로 나눕니다. 같은 영상은 한 번만 보입니다.
// text: 링크를 뺀 글자 전체, parts: 적은 순서대로 놓은 글자({ text })와 영상({ video })
export function splitVideos(text) {
  const videos = [], parts = [];
  let rest = '', said = '', from = 0;
  const put = () => { const s = tidy(said); if (/[^\s.,()]/.test(s)) parts.push({ text: s }); said = ''; };
  const take = (to) => { const s = text.slice(from, to); rest += s; said += s; };
  for (const { video, from: start, to } of findVideos(text)) {
    const seen = videos.some((x) => x.id === video.id);
    if (!seen && videos.length >= MAX_VIDEOS) continue;
    take(start);
    from = to;
    if (seen) continue;
    put();
    videos.push(video);
    parts.push({ video });
  }
  take();
  put();
  return { text: videos.length ? tidy(rest) : text, videos, parts };
}

// 저절로 재생한 영상은 YouTube 조회수에 들어가지 않아, 방문자가 재생 단추를 직접 누르게 합니다(home.js와 같음).
export const playerUrl = ({ id, start }) => `https://www.youtube.com/embed/${id}?playsinline=1&rel=0${start ? `&start=${start}` : ''}`;
