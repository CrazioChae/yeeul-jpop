// YouTube 게시물 주소와 사진 주소를 확인합니다.
export const TAG_MAX = 10;
export const postId = (url) => String(url).trim().match(/^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:post\/|channel\/[\w-]+\/community\?lb=)([\w-]{10,60})(?:[?&].*)?$/)?.[1] ?? '';
export const okImage = (u) => /^https:\/\/(yt3\.ggpht\.com|(yt3|lh3)\.googleusercontent\.com|i\.ytimg\.com)\/\S+$/.test(u);
// 유튜브 사진 주소에 크기를 붙여 필요한 만큼만 받습니다.
export const photo = (u, size) => (/^https:\/\/i\.ytimg/.test(u) ? u : `${u.split('=')[0]}=${size}`);
