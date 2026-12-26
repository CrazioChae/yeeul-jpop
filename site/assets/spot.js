// 글 속 사진의 자리. 본문에 "⟦사진 1⟧"을 한 줄로 적어 두고, 글을 보일 때 그 줄에 사진을 놓습니다.
// 적지 않은 사진은 글의 끝에 차례대로 보입니다. 그래서 예전에 쓴 글과 사진 밑에 글이 없는 글에는 표시가 없습니다.
// 한 줄에 한 장씩 놓거나 가운데, 오른쪽으로 맞춘 사진은 "⟦사진 1·줄바꿈·가운데⟧"처럼 적습니다. 배치(look)는 { stack: 한 장씩, align: 'center'나 'right' }이고, 기본(나란히, 왼쪽)이면 비어 있습니다.
const LINE = /^⟦사진 ([1-9])(·줄바꿈)?(?:·(가운데|오른쪽))?⟧$/;
const ALIGN = { 가운데: 'center', 오른쪽: 'right' };
const readLine = (s) => { const [, n, stack, align] = LINE.exec(s.trim()) ?? []; return { i: n ? n - 1 : -1, look: { ...(stack && { stack: true }), ...(align && { align: ALIGN[align] }) } }; };
export const spot = (i, { stack, align } = {}) => `⟦사진 ${i + 1}${stack ? '·줄바꿈' : ''}${align ? `·${Object.keys(ALIGN).find((k) => ALIGN[k] === align)}` : ''}⟧`;
// 사진 자리 표시를 뺀 글자. 사진이 실제로 놓이는 줄만 빼고, 표시처럼 적은 다른 글자는 남깁니다.
export const noSpots = (text, count) => (count ? withPhotos([{ text }], count).filter((p) => p.text).map((p) => p.text).join('\n') : text);

// 글 조각(youtube.js의 parts)을 글자({ text }), 영상({ video }), 사진({ photos: [번호], 배치 })으로 다시 나눕니다. count는 글의 사진 수입니다. 배치가 같은 사진이 이어지면 한 묶음입니다.
export function withPhotos(parts, count = 0) {
  const out = [], left = new Set(Array.from({ length: count }, (_, i) => i));
  const put = (i, { stack, align } = {}) => {
    left.delete(i);
    const last = out.at(-1);
    if (last?.photos && last.stack === stack && last.align === align) last.photos.push(i); else out.push({ photos: [i], ...(stack && { stack }), ...(align && { align }) });
  };
  for (const p of parts) {
    if (p.text === undefined) { out.push(p); continue; }
    let said = [];
    const flush = () => { const text = trimLines(said.join('\n')); if (text) out.push({ text }); said = []; };
    for (const line of p.text.split('\n')) {
      const { i, look } = readLine(line);
      if (left.has(i)) { flush(); put(i, look); } else said.push(line);
    }
    flush();
  }
  [...left].forEach((i) => put(i));
  return out;
}
// 앞의 빈 줄과 뒤의 빈칸을 뺍니다.
export const trimLines = (s) => s.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();

// 글과 사진을 적은 순서대로 본문 하나로 만듭니다. 글자는 문자열, 사진은 번호입니다. look은 글의 모든 사진에 쓸 배치입니다.
export function joinSpots(list, look = {}) {
  const out = list.map((x) => (typeof x === 'string' ? trimLines(x) : x)).filter((x) => x !== '');
  // 맨 끝에 차례대로 놓인 사진은 적지 않아도 끝에 보입니다. 배치를 바꿨으면 모두 적습니다.
  if (!look.stack && !look.align) for (let i = list.filter((x) => typeof x === 'number').length - 1; i >= 0 && out.at(-1) === i; i -= 1) out.pop();
  return out.map((x) => (typeof x === 'number' ? spot(x, look) : x)).join('\n');
}
