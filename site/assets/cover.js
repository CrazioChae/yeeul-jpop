// 아티스트 소식에 넣는 앨범 표지. Apple이 공개한 iTunes 검색으로 찾습니다. 초안을 쓰는 PC(scripts/news.mjs)와 관리자 페이지가 함께 씁니다.
// 이미지는 저장하지 않고 Apple의 주소를 그대로 씁니다. Apple의 조건에 따라 그 앨범의 Apple Music 링크와 함께 보입니다.
const norm = (s) => (s ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
const call = async (path, params) => {
  const res = await fetch(`https://itunes.apple.com/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`itunes ${res.status}`);
  return (await res.json()).results;
};
const search = (term, entity, limit) => call('search', { term, entity, limit, media: 'music', country: 'JP', lang: 'ja_jp' });
// 규칙(firestore.rules)의 okCover와 같은 모양만 씁니다.
const shape = (x) => ({
  id: x.collectionId,
  img: x.artworkUrl100?.replace(/\/\d+x\d+bb\./, '/600x600bb.') ?? '',
  link: x.collectionViewUrl?.replace(/\?.*$/, '') ?? '',
  name: `${x.artistName} - ${(x.collectionName ?? '').replace(/ - (Single|EP)$/, '')}`.slice(0, 150),
});
const fine = (x) => /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\/[^\s?#"]+$/.test(x.img) && x.img.length <= 400 && /^https:\/\/music\.apple\.com\/[a-z]{2}\/album\/[^\s"]+$/.test(x.link) && x.link.length <= 600;
const unique = (xs) => [...new Map(xs.map(shape).filter(fine).map((x) => [x.id, x])).values()];

// 관리자가 직접 찾을 때: 가수, 곡, 앨범 이름으로 여섯 장까지
export const covers = async (term) => unique((await Promise.all([search(term, 'album', 6), search(term, 'song', 6)])).flat()).slice(0, 6);

// 초안: 소식에 나온 곡이나 앨범의 표지. 없으면 그 가수의 가장 최근 앨범입니다. 이름이 맞지 않으면 넣지 않습니다.
export async function findCover(artist, title) {
  const who = norm(artist), what = norm(title);
  if (!who) return null;
  const mine = (x) => norm(x.artistName) === who;
  if (what) {
    const xs = (await search(`${artist} ${title}`, 'song', 25)).concat(await search(`${artist} ${title}`, 'album', 10)).filter(mine);
    // 이름이 똑같은 것, 그 곡의 싱글, 라이브 음반이 아닌 것 순서로 고릅니다.
    const score = (x) => { const c = norm(x.collectionName), k = norm(x.trackName); return (c.startsWith(what) ? 4 : 0) + (k === what ? 2 : k.startsWith(what) ? 1 : 0) - (/live|ライブ/i.test(`${x.collectionName} ${x.trackName}`) && !/live|ライブ/i.test(title) ? 3 : 0); };
    const [best] = xs.filter((x) => norm(x.collectionName).startsWith(what) || norm(x.trackName).startsWith(what)).sort((a, b) => score(b) - score(a));
    const got = best && unique([best])[0];
    if (got) return local(got);
  }
  const [last] = (await search(artist, 'album', 50)).filter((x) => mine(x) && new Date(x.releaseDate) <= new Date()).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  const got = last && unique([last])[0];
  return got ? local(got) : null;
}
// 한국 Apple Music에도 있는 앨범이면 한국 주소로 바꿉니다.
export async function local({ id, ...x }) {
  try { const [kr] = await call('lookup', { id, country: 'KR' }); const link = kr && shape(kr).link; if (link && fine({ ...x, link })) return { ...x, link }; } catch { /* 일본 주소를 그대로 씁니다 */ }
  return x;
}
