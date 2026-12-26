// 앨범 표지 옆에 보이는 음원 서비스 링크. Apple Music은 그 앨범으로, 나머지는 가수와 앨범 이름으로 찾은 화면으로 이어집니다.
// 아이콘은 각 회사의 파일입니다. 모양과 색은 바꾸지 않습니다(Apple Music만 크기를 줄여 저장함). 받은 곳:
// - Apple Music: marketing.services.apple/apple-music-identity-guidelines의 Apple Music Icon. 밝은 화면에는 검은 아이콘을 씁니다.
// - Spotify: developer.spotify.com/documentation/design의 Icon. 초록 아이콘은 흰색이나 검은색 바탕에만, 21px 이상으로 써야 합니다.
// - YouTube Music, 멜론, 지니: 따로 나눠 주는 아이콘이 없어 각 공식 사이트가 쓰는 아이콘을 씁니다.
const pic = (file) => new URL(`music/${file}`, import.meta.url).href;
// 표지는 Apple의 검색에서 오므로 공식 배지를 가까이에 하나만 둡니다. 높이는 30px 이상이고 둘레를 비워야 합니다(performance-partners.apple.com/search-api).
export const appleBadge = pic('apple-badge-ko.svg');
const SERVICES = [
  { name: 'Apple Music', icon: pic('apple.png'), light: pic('apple-black.png') },
  { name: 'YouTube Music', icon: pic('youtube-music.png'), find: (q) => `https://music.youtube.com/search?q=${q}` },
  { name: 'Spotify', icon: pic('spotify.svg'), find: (q) => `https://open.spotify.com/search/${q}` },
  { name: '멜론', icon: pic('melon.png'), find: (q) => `https://www.melon.com/search/total/index.htm?q=${q}` },
  { name: '지니', icon: pic('genie.png'), find: (q) => `https://www.genie.co.kr/search/searchMain?query=${q}` },
];

// "가수 - 앨범 (feat. …)"에서 찾을 말을 만듭니다. 괄호 설명은 앨범 이름에서만 뺍니다.
export function term(name) {
  const at = name.indexOf(' - ');
  if (at < 0) return name.trim();
  const album = name.slice(at + 3);
  return `${name.slice(0, at)} ${album.replace(/\s*[([（【][^)\]）】]*[)\]）】]/g, '').trim() || album}`.trim();
}
export const musicLinks = ({ name, link }) => SERVICES.map(({ find, ...x }) => ({ ...x, exact: !find, href: find ? find(encodeURIComponent(term(name))) : link }));
