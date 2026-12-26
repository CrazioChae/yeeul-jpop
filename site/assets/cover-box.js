// 소식의 앨범 표지를 찾아 고르는 칸. 관리자 페이지의 초안(admin.js)과 올린 소식을 고치는 칸(board.js)이 함께 씁니다. 화면의 글은 문구/13-관리자.md에서 옵니다.
import { covers, local } from './cover.js';
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// now: 지금 표지, t: 문구 찾기, run: 누른 단추를 잠그고 실행, none: 찾지 못했다고 알리기
export function coverBox(now, { t, run, none }) {
  if (!document.querySelector('#cover-css')) document.head.append(el('link', { id: 'cover-css', rel: 'stylesheet', href: new URL('cover.css', import.meta.url).href }));
  let cover = now ?? null;
  const button = (key, onclick, cls) => el('button', { type: 'button', className: cls, textContent: t(`버튼/${key}`), onclick });
  const pic = (x) => el('img', { src: x.img, alt: '', width: 120, height: 120, loading: 'lazy', referrerPolicy: 'no-referrer' });
  const shown = el('div', { className: 'cov-now' }), found = el('div', { className: 'cov-found' });
  const draw = () => shown.replaceChildren(...(cover
    ? [pic(cover), el('div', {}, el('a', { href: cover.link, target: '_blank', rel: 'noopener noreferrer', textContent: cover.name }), button('앨범 빼기', () => { cover = null; draw(); }, 'btn btn-ghost btn-sm'))]
    : [el('p', { textContent: t('알림/앨범을 넣지 않았을 때') })]));
  const word = el('input', { type: 'search', maxLength: 100, placeholder: t('칸 이름/앨범 찾기 예시'), ariaLabel: t('칸 이름/앨범 찾기 예시') });
  const go = button('앨범 찾기', () => word.value.trim() && run(go, async () => {
    const xs = await covers(word.value.trim());
    found.replaceChildren(...xs.map((x) => el('button', { type: 'button', title: x.name, onclick: async () => { found.replaceChildren(); cover = await local(x); draw(); } }, pic(x), el('span', { textContent: x.name }))));
    if (!xs.length) none();
  }), 'btn btn-ghost');
  word.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
  draw();
  return { get: () => cover, node: el('div', { className: 'ad-field cov' }, el('span', { className: 'cov-name', textContent: t('칸 이름/앨범 표지') }), shown, el('div', { className: 'cov-find' }, word, go), found) };
}
