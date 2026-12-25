// 채널이 지금 라이브 중인지 확인해 site/data/live.json에 적습니다. 외부 패키지가 필요 없습니다.
//  - 기본: 채널의 공개 라이브 주소(/live)를 한 번 엽니다.
//  - YOUTUBE_API_KEY가 있으면: YouTube Data API로 확인합니다.
//  - --check: 저장하지 않고, 바뀌었는지만 GitHub Actions에 알립니다.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

async function get(url, headers = {}) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (res.ok) return res;
      if (i >= 3 || res.status < 500) throw Object.assign(new Error(`응답 ${res.status}`), { status: res.status });
    } catch (e) { if (i >= 3 || e.status) throw e; }
    await new Promise((r) => setTimeout(r, 1500 * i));
  }
}

// 라이브 주소는 방송 중이면 그 영상 화면을, 아니면 채널 화면이나 예약된 방송을 보여 줍니다.
export function parseLivePage(html, channelId) {
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical) throw new Error('YouTube 화면을 읽지 못했습니다.');
  const id = canonical.match(/[?&]v=([\w-]{11})/)?.[1];
  if (!id) return null;
  const raw = html.match(/"videoDetails":(\{[\s\S]*?\}),"(?:playerConfig|microformat|annotations|storyboards|responseContext)"/)?.[1];
  if (!raw) throw new Error('라이브 정보를 읽지 못했습니다.');
  const v = JSON.parse(raw);
  // isLiveContent가 아니면 미리 만든 영상의 "최초 공개"입니다.
  if (v.videoId !== id || v.channelId !== channelId || !v.isLive || !v.isLiveContent) return null;
  return { id, title: v.title, embed: !/"playableInEmbed":false/.test(html) };
}

export function pickLive(items, channelId) {
  const v = items.find((x) => x.snippet.channelId === channelId && x.snippet.liveBroadcastContent === 'live'
    && x.status.privacyStatus === 'public' && /^P0D$|^PT0S$/.test(x.contentDetails.duration ?? 'P0D')); // 길이가 정해져 있으면 "최초 공개"
  return v ? { id: v.id, title: v.snippet.title.trim(), embed: v.status.embeddable !== false } : null;
}

async function fromApi(channelId, key) {
  const api = async (path, params) => {
    try { return await (await get(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`)).json(); } catch (e) {
      // 오류 문구에 요청 주소(키 포함)가 찍히지 않도록 상태만 남깁니다.
      throw Object.assign(new Error(`YouTube API 오류 ${e.status ?? '연결 실패'} (${path})`), { status: e.status });
    }
  };
  const list = async (prefix) => {
    try { return (await api('playlistItems', { part: 'contentDetails', playlistId: prefix + channelId.slice(2), maxResults: 25 })).items; } catch (e) { if (e.status === 404) return []; throw e; }
  };
  const ids = [...new Set((await Promise.all([list('UULV'), list('UU')])).flat().map((x) => x.contentDetails.videoId))];
  if (!ids.length) return null;
  return pickLive((await api('videos', { part: 'snippet,status,contentDetails', id: ids.join(','), maxResults: 50 })).items, channelId);
}

async function main() {
  const root = new URL('../', import.meta.url);
  const file = new URL('site/data/live.json', root);
  const { channelId } = JSON.parse(await readFile(new URL('channel.config.json', root), 'utf8'));
  let prev = null;
  try { prev = JSON.parse(await readFile(file, 'utf8')).live; } catch (e) { if (e.code !== 'ENOENT') throw e; }

  const key = process.env.YOUTUBE_API_KEY?.trim();
  const now = key ? await fromApi(channelId, key)
    : parseLivePage(await (await get(`https://www.youtube.com/channel/${channelId}/live`, { 'accept-language': 'ko' })).text(), channelId);
  const live = now && { ...now, since: prev?.id === now.id ? prev.since : new Date().toISOString() };
  const changed = JSON.stringify(live) !== JSON.stringify(prev);
  const check = process.argv.includes('--check');
  if (changed && !check) await writeFile(file, `${JSON.stringify({ live })}\n`);
  console.log(`${live ? `라이브 중: ${live.title}` : '라이브 아님'} · ${changed ? (check ? '바뀜' : '저장함') : '바뀐 것 없음'}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
