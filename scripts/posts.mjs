// 커뮤니티 화면의 공지사항(문구/11-공지사항.md)과 YouTube 게시물.
//  - 기본: 채널주가 문구/9-유튜브게시물.md에 적은 글
//  - 자동: YouTube 공식 게시물 API(posts.list)가 열리면 site/data/posts.json에 저장하고 이것을 먼저 씁니다.
//    2026년 12월 현재 Google이 승인한 곳만 쓸 수 있고, 일반 공개는 2027년 예정입니다. 거절되면 조용히 문서를 씁니다.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TAG_MAX, okImage, postId } from '../site/assets/yt-post.js';

const DAY = 864e5;
const FILE = '문구/9-유튜브게시물.md';
const NOTICES = '문구/11-공지사항.md';
const root = new URL('../', import.meta.url);

// "## 날짜"마다 나눕니다. ">" 줄은 안내라서 화면에 나오지 않습니다.
const entries = (md, file) => md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^\s*>/.test(l)).join('\n')
  .split(/^##\s+(?=\S)/m).slice(1).map((part) => {
    const [head, ...lines] = part.split('\n');
    const date = head.trim(), at = `${file}: "## ${date}"`;
    if (!/^\d{4}(-\d\d){0,2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error(`${at}은(는) 날짜가 아닙니다. "## 2026-12-25"처럼 적어 주세요.`);
    return { date, at, lines };
  });

export const parseNotices = (md) => entries(md, NOTICES).map(({ date, at, lines }) => {
  const [title, ...rest] = lines.join('\n').trim().split('\n');
  if (!title) throw new Error(`${at} 아래에 제목이 없습니다.`);
  return { date, title: title.trim(), text: rest.join('\n').trim() };
});

export function parsePosts(md) {
  return entries(md, FILE).map(({ date, at, lines }) => {
    const take = (name) => {
      const i = lines.findIndex((l) => l.startsWith(`${name}:`));
      return i < 0 ? '' : lines.splice(i, 1)[0].slice(name.length + 1).trim();
    };
    const id = postId(take('주소'));
    if (!id) throw new Error(`${at}의 "주소:"를 확인해 주세요. https://www.youtube.com/post/로 시작해야 합니다.`);
    const tag = take('말머리');
    if (tag.length > TAG_MAX) throw new Error(`${at}의 "말머리:"는 10자 안쪽으로 적어 주세요.`);
    const image = take('사진');
    if (image && !okImage(image)) throw new Error(`${at}의 "사진:"을 확인해 주세요. YouTube에서 복사한 이미지 주소만 쓸 수 있습니다.`);
    const body = lines.join('\n').trim();
    if (!body && !image) throw new Error(`${at} 아래에 글이 없습니다.`);
    return { id, date, tag, text: body, image };
  });
}

export function fromResponse(items, channelId) {
  return items.flatMap((it) => {
    const s = it.snippet ?? {};
    if (!/^[\w-]{10,60}$/.test(it.id ?? '') || s.channelId !== channelId || !Date.parse(s.publishTime)) return [];
    if (it.status && (it.status.publishingStatus === 'scheduled' || it.status.archiveState === 'archived')) return [];
    const url = it.attachments?.imageAttachments?.[0]?.imagePreview?.url ?? '';
    // 한국 날짜로 바꿉니다.
    return [{ id: it.id, date: new Date(Date.parse(s.publishTime) + 9 * 36e5).toISOString().slice(0, 10), text: (s.textDisplay ?? '').trim(), image: okImage(url) ? url : '' }];
  });
}

// 말머리는 API에 없어서, 문서에 같은 게시물이 있으면 거기 적은 것을 씁니다.
const tagged = (posts, manual) => posts.map((x) => ({ ...x, tag: manual.find((y) => y.id === x.id)?.tag ?? '' }));

// YouTube 정책에 따라 30일 넘게 갱신하지 못한 자료는 쓰지 않습니다.
export const pick = (auto, manual, now = Date.now()) =>
  (auto?.posts?.length && now - auto.updatedAt < 30 * DAY ? tagged(auto.posts, manual).sort((a, b) => b.date.localeCompare(a.date)) : manual);

const readAuto = async () => { try { return JSON.parse(await readFile(new URL('site/data/posts.json', root), 'utf8')); } catch { return null; } };
export const loadPosts = async () => pick(await readAuto(), parsePosts(await readFile(new URL(encodeURI(FILE), root), 'utf8')));
export const loadNotices = async () => parseNotices(await readFile(new URL(encodeURI(NOTICES), root), 'utf8'));

async function main() {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) return console.log('API 키가 없어 문서에 적은 게시물을 씁니다.');
  const { channelId } = JSON.parse(await readFile(new URL('channel.config.json', root), 'utf8'));
  const res = await fetch(`https://youtube.googleapis.com/youtube/v3/posts?${new URLSearchParams({ part: 'id,snippet,attachments,status', channelId, maxResults: 50, key })}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) return console.log(`YouTube 게시물 API를 아직 쓸 수 없습니다(${res.status}). 문서에 적은 게시물을 씁니다.`);
  const posts = fromResponse((await res.json()).items ?? [], channelId);
  const prev = await readAuto();
  const sig = (ps) => JSON.stringify((ps ?? []).map((x) => [x.id, x.text, !!x.image]));
  if (sig(posts) === sig(prev?.posts) && Date.now() - (prev?.updatedAt ?? 0) < DAY) return console.log('새 게시물이 없습니다.');
  await writeFile(new URL('site/data/posts.json', root), JSON.stringify({ updatedAt: Date.now(), posts }, null, 1) + '\n');
  console.log(`YouTube 게시물 ${posts.length}개를 저장했습니다.`);
}

// 게시물을 못 가져와도 영상 등록과 배포는 계속합니다. 주소(키 포함)가 찍히지 않게 이름만 남깁니다.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => console.log(`YouTube 게시물을 가져오지 못했습니다(${e.name}).`));
