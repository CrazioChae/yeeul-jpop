// 댓글에 적은 GIF 사이트 링크를 그림으로 바꿉니다. 정한 사이트의 주소만 바꾸고, 그림은 그 사이트에서 바로 불러옵니다.
// GIPHY, Tenor, Gifer는 글 주소만으로 되고 Imgur는 그림 주소(i.imgur.com/….gif)만 됩니다. KLIPY의 글 주소는 공식 API로 그림을 찾아야 해서 channel.config.json의 gif.klipyKey가 있을 때만 됩니다.
// Tenor는 2026년에 API를 닫았지만 글 주소 끝에 .gif를 붙이면 그림으로 이어 줍니다.
const MAX = 3; // 댓글 하나에 보일 GIF 수
const LINK = /https:\/\/[^\s<>"']+/g;
const SLUG = '([A-Za-z0-9][\\w-]{0,150})';
const KLIPY = new RegExp(`^https://(?:www\\.)?klipy\\.com/(?:[a-z]{2}(?:-[A-Za-z]{2})?/)?(gif|sticker)s?/${SLUG}/?$`);

// 링크 하나를 읽습니다. { site, src } 또는 KLIPY의 { site, kind, slug }이고, 아는 주소가 아니면 null입니다.
export function readGif(link) {
  let url;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.port) return null;
  const at = `https://${url.hostname}${url.pathname}`;
  const giphy = at.match(/^https:\/\/(?:www\.)?giphy\.com\/(?:gifs|stickers|clips|embed)\/(?:[^/]*-)?([A-Za-z0-9]{8,40})\/?$/)
    ?? at.match(/^https:\/\/(?:media\d?|i)\.giphy\.com\/(?:media\/)?(?:v1\.[\w=-]+\/)?([A-Za-z0-9]{8,40})(?:\/[\w.-]+|\.(?:gif|webp))$/);
  if (giphy) return { site: 'GIPHY', src: `https://i.giphy.com/media/${giphy[1]}/giphy.webp` };
  if (/^https:\/\/(?:static\d*)\.klipy\.com\/[\w/.-]+\.(?:gif|webp)$/.test(at)) return { site: 'KLIPY', src: url.href };
  if (/^https:\/\/(?:media\d?|c)\.tenor\.com\/[\w/.-]+\.(?:gif|webp)$/.test(at)) return { site: 'Tenor', src: at };
  const tenor = at.match(/^https:\/\/(?:www\.)?tenor\.com\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?view\/([\w%.~-]*-)?(\d{3,25})(?:\.gif)?\/?$/);
  if (tenor) return { site: 'Tenor', src: `https://tenor.com/view/${tenor[1] ?? 'gif-'}${tenor[2]}.gif` };
  const gifer = at.match(/^https:\/\/(?:www\.)?gifer\.com\/(?:[a-z]{2}\/)?([A-Za-z0-9]{3,8})\/?$/) ?? at.match(/^https:\/\/i\.gifer\.com\/([A-Za-z0-9]{3,8})\.gif$/);
  if (gifer) return { site: 'Gifer', src: `https://i.gifer.com/${gifer[1]}.gif` };
  const imgur = at.match(/^https:\/\/i\.imgur\.com\/([A-Za-z0-9]{5,10})\.gifv?$/);
  if (imgur) return { site: 'Imgur', src: `https://i.imgur.com/${imgur[1]}.gif` };
  const klipy = at.match(KLIPY);
  return klipy ? { site: 'KLIPY', kind: `${klipy[1]}s`, slug: klipy[2] } : null;
}

// 글을 글자와 GIF로 나눕니다.
export function splitGifs(text) {
  const gifs = [];
  const rest = text.replace(LINK, (link) => {
    const gif = gifs.length < MAX && readGif(link);
    if (!gif) return link;
    gifs.push({ ...gif, link });
    return '';
  });
  return { text: gifs.length ? rest.replace(/[ \t]+\n/g, '\n').trim() : text, gifs };
}

// KLIPY 글 주소의 그림을 찾습니다. 같은 때에 물은 것은 한 번에 묶어 보냅니다.
const found = new Map();
let waiting = {};
export function klipy(key, { kind, slug }) {
  const id = `${kind}/${slug}`;
  if (found.has(id)) return found.get(id);
  const batch = waiting[kind] ??= { slugs: [], got: null };
  batch.slugs.push(slug);
  batch.got ??= Promise.resolve().then(async () => {
    waiting[kind] = undefined;
    const res = await fetch(`https://api.klipy.com/api/v1/${key}/${kind}/items?slugs=${batch.slugs.map(encodeURIComponent).join(',')}`, { signal: AbortSignal.timeout(10000), referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!res.ok) throw new Error(`klipy ${res.status}`);
    return (await res.json()).data.data;
  });
  const one = batch.got.then((xs) => {
    const file = xs.find((x) => x.slug === slug)?.file ?? {};
    // 중간 크기가 큰 크기보다 무거울 때가 있어, 두 크기 가운데 가벼운 webp를 먼저 씁니다.
    const ok = (...list) => list.filter((x) => readGif(x?.url ?? '')?.src).sort((a, b) => (a.size ?? 0) - (b.size ?? 0));
    const pic = [...ok(file.hd?.webp, file.md?.webp), ...ok(file.md?.gif, file.sm?.webp, file.sm?.gif, file.hd?.gif)][0];
    return pic?.url ?? null;
  });
  found.set(id, one);
  one.catch(() => found.delete(id));
  return one;
}
