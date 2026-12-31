// 글과 댓글 하나를 그리는 조각. 게시판(board.js)과 회원 활동 화면(member.js)이 함께 씁니다. 화면의 글은 문구/10-게시판.md에서 옵니다.
import { klipy, splitGifs } from './gif.js';
import { $, button, el, say, t, toast } from './ui.js';
import { openViewer } from './viewer.js';
export { splitGifs };
const { klipyKey = '' } = JSON.parse($('#page-text')?.textContent ?? '{}').board ?? {};

// 글과 영상, 사진을 적은 순서대로 놓습니다. 영상과 사진 자리에 넣을 것은 video와 photos가 만듭니다.
export const inOrder = (parts, { video, photos }, className = '') => parts.map((p) => (p.video ? video(p.video) : p.photos ? photos(p) : el('p', { className, textContent: p.text })));

// 게시글 관리 아이콘 (공유 · 수정 · 삭제 · 고정)
const ACT_ICO = {
  share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  del: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
};
export function iconAction(ico, label, onclick, cls = '') {
  const b = el('button', { type: 'button', className: `bd-ico-btn${cls ? ` ${cls}` : ''}`, ariaLabel: label, innerHTML: ACT_ICO[ico], onclick });
  b.dataset.tip = label;
  return b;
}

// 사진. 누르면 크게 보고 옆으로 넘깁니다. spots는 [넣을 상자, 그 상자에 들어갈 사진 번호들]입니다.
export const photoSpots = () => {
  const spots = [];
  return { spots, photos: ({ photos: nums, stack, align }) => { const box = el('div', { className: `bd-pics${stack ? ' is-stack' : ''}${align ? ` is-${align}` : ''}` }); spots.push([box, nums]); return box; } };
};
export async function drawPhotos(spots, get) {
  let urls;
  try { urls = await get(); } catch (e) { spots.forEach(([box], i) => { box.textContent = i ? '' : t(`알림/${{ soon: '사진을 옮기는 중일 때', old: '사진이 너무 오래됐을 때' }[e.message] ?? '사진을 불러오지 못했을 때'}`); }); throw e; }
  const order = urls.flatMap((src, i) => (src ? [i] : [])), all = order.map((i) => urls[i]);
  const label = { photo: t('칸 이름/사진 이름'), prev: t('버튼/이전 사진'), next: t('버튼/다음 사진'), close: t('버튼/사진 닫기') };
  spots.forEach(([box, nums]) => box.replaceChildren(...nums.filter((i) => urls[i]).map((i) => {
    const src = urls[i];
    const b = el('button', { type: 'button', className: 'bd-pic', ariaHasPopup: 'dialog', onclick: () => openViewer(all, order.indexOf(i), label) }, el('img', { src, alt: `${t('칸 이름/사진 이름')} ${i + 1}`, onerror: () => b.remove() }));
    return b;
  })));
}

// 댓글의 GIF. 불러오지 못하면 링크로 보입니다. 움직임을 줄이도록 설정한 기기에서는 눌러야 보입니다.
export function gifBox(g) {
  const link = (text) => el('a', { href: g.link, target: '_blank', rel: 'noopener nofollow ugc', textContent: text });
  const box = el('div', { className: 'bd-gif' }, link(g.link));
  const draw = (src) => box.replaceChildren(el('img', { alt: t('칸 이름/GIF'), loading: 'lazy', referrerPolicy: 'no-referrer', onerror: () => box.replaceChildren(link(g.link)), src }), link(g.site));
  const start = async () => {
    if (g.src) return draw(g.src);
    if (!klipyKey) return undefined;
    const src = await klipy(klipyKey, g).catch((e) => { console.warn(e.message); return null; });
    return src && draw(src);
  };
  if (!g.src && !klipyKey) return box;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) box.replaceChildren(button(t('버튼/GIF 보기'), start, 'btn btn-ghost btn-sm')); else start();
  return box;
}

// 글 하나의 주소를 보냅니다. 휴대폰에서는 보낼 앱을 고르고, PC에서는 주소를 복사합니다.
export async function share(x) {
  const url = new URL(`community.html?post=${x.id}`, location.href).href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: x.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); say('알림/주소를 복사한 뒤'); } catch { toast(`${t('알림/주소를 복사하지 못했을 때')}\n${url}`, { err: true, stay: true }); }
}
