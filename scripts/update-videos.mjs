// 채널의 새 영상을 site/data/videos.json에 반영합니다. 외부 패키지가 필요 없습니다.
//  - 기본: YouTube 공개 RSS (키 불필요). 새 영상을 계속 쌓아 갑니다.
//  - YOUTUBE_API_KEY가 있으면: YouTube Data API로 전체 영상을 매번 새로 읽습니다.
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { classify } from './classify.mjs';

const DAY = 864e5;
const STATS_MAX_AGE = 30 * DAY; // YouTube 정책: 조회수는 30일 넘게 보관하지 않음
const STATS_REFRESH = 6 * 36e5; // 새 영상이 없을 때 조회수만 갱신하는 간격
const CHECKS_PER_RUN = 40;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok || i >= tries) return res;
    } catch (e) {
      if (i >= tries) throw e;
    }
    await sleep(1500 * i);
  }
}

// 여러 요청을 6개씩 나란히 처리합니다.
async function pool(items, fn, size = 6) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

const decode = (s) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, h, d, n) =>
    n ? { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n.toLowerCase()]
      : String.fromCodePoint(h ? parseInt(h, 16) : +d));

export function parseFeed(xml, channelId) {
  return xml.split('<entry>').slice(1).flatMap((e) => {
    const pick = (re) => e.match(re)?.[1];
    const id = pick(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    // 재생목록에 남의 영상이 섞여 있어도 우리 채널 것만 등록합니다.
    if (!id || pick(/<yt:channelId>([^<]+)</) !== channelId) return [];
    return [{
      id,
      title: decode(pick(/<title>([^<]*)</) ?? '').trim(),
      published: new Date(pick(/<published>([^<]+)</)).toISOString(),
      format: /href="[^"]*\/shorts\//.test(e) ? 'short' : 'long',
      views: Number(pick(/<media:statistics views="(\d+)"/) ?? 0),
    }];
  });
}

// 라이브는 예약 등록일이 방송일보다 몇 달 빠를 수 있어, 제목 앞 YYMMDD를 방송일로 씁니다.
export function displayDate(v) {
  const m = v.format === 'live' && v.title.match(/^(\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/);
  return m ? `20${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z` : v.published;
}

async function fromRss(cfg, old, now) {
  const base = cfg.channelId.slice(2);
  const feeds = [
    ...['UULV', 'UU', 'UULF', 'UUSH', 'UULP', 'UUPS'].map((p) => ({ list: p + base, live: p === 'UULV' })),
    ...cfg.translationPlaylists.map((list) => ({ list, translation: true })),
    ...cfg.otherPlaylists.map((list) => ({ list })),
  ];
  const found = new Map();
  let uploadsOk = false;
  const bodies = await pool(feeds, async (f) => {
    try {
      const res = await get(`https://www.youtube.com/feeds/videos.xml?playlist_id=${f.list}`);
      if (res.ok) return await res.text();
      console.warn(`건너뜀: ${f.list} (${res.status})`);
    } catch { console.warn(`건너뜀: ${f.list} (연결 실패)`); }
  });
  for (const [i, f] of feeds.entries()) {
    if (bodies[i] == null) continue;
    if (f.list.startsWith('UU')) uploadsOk = true;
    for (const v of parseFeed(bodies[i], cfg.channelId)) {
      const prev = found.get(v.id);
      if (f.live) v.format = 'live';
      if (prev?.format === 'live') v.format = 'live';
      found.set(v.id, { ...v, viewsAt: now, checkedAt: now, tr: !!(prev?.tr || f.translation) });
    }
  }
  if (!uploadsOk) throw new Error('업로드 목록을 하나도 읽지 못했습니다. 기존 목록을 그대로 둡니다.');

  const all = new Map(old.map((v) => [v.id, v]));
  for (const [id, v] of found) {
    const o = all.get(id);
    all.set(id, { ...v, tr: v.tr || !!o?.tr, format: o?.format === 'live' ? 'live' : v.format });
  }

  // RSS에서 밀려난 옛 영상은 돌아가며 확인해, 삭제·비공개된 것은 홈페이지에서도 내립니다.
  const stale = [...all.values()].filter((v) => !found.has(v.id))
    .sort((a, b) => a.checkedAt - b.checkedAt).slice(0, CHECKS_PER_RUN);
  await pool(stale, async (v) => {
    try {
      const r = await get(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${v.id}`, 1);
      if (r.ok) { v.title = (await r.json()).title; v.checkedAt = now; }
      else if ([400, 401, 403, 404].includes(r.status)) {
        v.misses = (v.misses ?? 0) + 1; // 일시 오류일 수 있어 세 번 연속일 때만 내림
        v.checkedAt = now;
        if (v.misses >= 3) all.delete(v.id);
        return;
      }
      delete v.misses;
    } catch { /* 다음 실행에서 다시 확인 */ }
  });
  return [...all.values()];
}

async function fromApi(cfg, key, now) {
  const api = async (path, params) => {
    const res = await get(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`);
    // 오류 문구에 요청 주소(키 포함)가 찍히지 않도록 상태 코드만 남깁니다.
    if (!res.ok) throw Object.assign(new Error(`YouTube API 오류 ${res.status} (${path})`), { status: res.status });
    return res.json();
  };
  const listIds = async (playlistId) => {
    const ids = [];
    let pageToken = '';
    do {
      const r = await api('playlistItems', { part: 'contentDetails', playlistId, maxResults: 50, ...(pageToken && { pageToken }) });
      ids.push(...r.items.map((i) => i.contentDetails.videoId));
      pageToken = r.nextPageToken;
    } while (pageToken);
    return ids;
  };
  const optional = async (id) => {
    try { return new Set(await listIds(id)); } catch (e) { if (e.status === 404) return null; throw e; }
  };
  const base = cfg.channelId.slice(2);
  const ids = [...new Set(await listIds('UU' + base))];
  const shorts = await optional('UUSH' + base);
  const translated = new Set();
  for (const p of cfg.translationPlaylists) for (const id of (await optional(p)) ?? []) translated.add(id);

  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await api('videos', { part: 'snippet,contentDetails,statistics,status,liveStreamingDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const it of r.items) {
      if (it.status.privacyStatus !== 'public' || it.snippet.channelId !== cfg.channelId) continue;
      const [, h = 0, m = 0, s = 0] = it.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ?? [];
      const seconds = h * 3600 + m * 60 + +s;
      const isShort = shorts ? shorts.has(it.id) : seconds > 0 && seconds <= 180;
      out.push({
        id: it.id, title: it.snippet.title.trim(), published: new Date(it.snippet.publishedAt).toISOString(),
        // 최초 공개(프리미어)도 liveStreamingDetails가 있어, 숏폼을 먼저 가립니다.
        format: isShort ? 'short' : it.liveStreamingDetails && /노래방|라이브 방송|생방송/.test(it.snippet.title) ? 'live' : 'long',
        views: Number(it.statistics?.viewCount ?? 0), viewsAt: now, checkedAt: now, tr: translated.has(it.id),
      });
    }
  }
  if (!out.length) throw new Error('API가 영상을 하나도 돌려주지 않았습니다. 기존 목록을 그대로 둡니다.');
  return out;
}

// 게시일을 모르는 옛 영상은 date가 없습니다. near는 목록에서 바로 앞 영상의 날짜로, 순서를 정할 때만 쓰고 화면에는 보이지 않습니다.
const sortKey = (v) => v.date ?? v.near ?? '';

async function main() {
  const root = new URL('../', import.meta.url);
  const file = new URL('site/data/videos.json', root);
  const cfg = JSON.parse(await readFile(new URL('channel.config.json', root), 'utf8'));
  let prev = { videos: [] };
  try { prev = JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

  const now = Date.now();
  const key = process.env.YOUTUBE_API_KEY?.trim();
  const list = key ? await fromApi(cfg, key, now) : await fromRss(cfg, structuredClone(prev.videos), now);
  const videos = list.map((v) => {
    const o = { ...v, ...classify(v.title, { inTranslationList: v.tr }), date: displayDate(v) };
    if (o.viewsAt && now - o.viewsAt > STATS_MAX_AGE) { delete o.views; delete o.viewsAt; }
    return o;
  }).sort((a, b) => sortKey(b).localeCompare(sortKey(a)));

  const sig = (vs) => JSON.stringify(vs.map((v) => [v.id, v.title, v.format, v.topic, v.artists, v.date]));
  const listChanged = sig(videos) !== sig(prev.videos);
  const changed = listChanged || now - (prev.updatedAt ?? 0) > STATS_REFRESH;
  if (changed) await writeFile(file, JSON.stringify({ updatedAt: now, complete: !!key, videos }, null, 1) + '\n');

  const had = new Set(prev.videos.map((v) => v.id));
  const added = videos.filter((v) => !had.has(v.id)).length;
  console.log(`${key ? 'API' : 'RSS'} · 전체 ${videos.length}개 · 새 영상 ${added}개 · ${changed ? '저장함' : '바뀐 것 없음'}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\nadded=${added}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
