// YouTube 게시물 주소와 사진 주소를 확인합니다. 화면(관리자, 커뮤니티)과 scripts/posts.mjs가 함께 씁니다.
export const TAG_MAX = 10;
export const postId = (url) => String(url).trim().match(/^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:post\/|channel\/[\w-]+\/community\?lb=)([\w-]{10,60})(?:[?&].*)?$/)?.[1] ?? '';
export const okImage = (u) => /^https:\/\/(yt3\.ggpht\.com|(yt3|lh3)\.googleusercontent\.com|i\.ytimg\.com)\/\S+$/.test(u);
// 유튜브 사진 주소에 크기를 붙여 필요한 만큼만 받습니다.
export const photo = (u, size) => (/^https:\/\/i\.ytimg/.test(u) ? u : `${u.split('=')[0]}=${size}`);
const real = (d) => /^\d{4}(-\d\d){0,2}$/.test(d) && !Number.isNaN(Date.parse(d));
// 글을 하나 넣거나(같은 게시물이면 바꿈) 뺍니다. 새 글 50개까지만 둡니다.
export const mergePost = (list, x, drop) => [...(x ? [x] : []), ...list.filter((y) => y.id !== (x?.id ?? drop))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
// 저장된 글 가운데 모양이 맞는 것만 씁니다.
export const sanitizePosts = (xs) => (Array.isArray(xs) ? xs : []).flatMap((x) => {
  const { id = '', date = '', tag = '', text = '', image = '' } = x ?? {};
  if ([id, date, tag, text, image].some((v) => typeof v !== 'string') || !/^[\w-]{10,60}$/.test(id) || !real(date) || !(text || image)) return [];
  return [{ id, date, tag: tag.slice(0, TAG_MAX), text, image: okImage(image) ? image : '' }];
});
