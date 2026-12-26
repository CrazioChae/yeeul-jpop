// 글 내용을 쓰는 칸. 사진이나 유튜브 링크를 넣으면 글을 쓰던 자리에 그림이 놓이고, 그 위와 아래에 글을 이어서 씁니다.
// 글 칸(textarea)과 그림(사진, 영상)을 번갈아 놓습니다. 처음과 끝, 그림과 그림 사이에는 늘 글 칸이 있습니다.
import { button, el, say, t } from './ui.js';
import { joinSpots, withPhotos } from './spot.js';
import { MAX_VIDEOS, findVideos } from './youtube.js';
export const MAX_BODY = 1000; // firestore.rules와 같아야 합니다.
const grows = CSS.supports('field-sizing', 'content'); // 글에 맞춰 칸이 저절로 늘어나는 브라우저인지

// count: 이미 올린 글의 사진 수(글을 고칠 때). 올린 사진은 빼거나 더할 수 없습니다.
export function writer({ value = '', count = 0 } = {}) {
  const box = el('div', { className: 'bd-write' });
  const areas = () => [...box.querySelectorAll('textarea')], pics = () => [...box.querySelectorAll('.bd-write-pic:not(.is-video)')], films = () => [...box.querySelectorAll('.is-video')];
  const area = (text = '') => el('textarea', { rows: 1, className: 'bd-body-in', value: text, ariaLabel: t('칸 이름/내용') });
  let last = null; // 마지막으로 글을 쓰던 칸
  let order = []; // 이미 올린 사진이 놓인 순서(사진 번호)
  let look = {}; // 사진 배치(spot.js). 글의 모든 사진에 함께 씁니다.

  // 사진 배치와 정렬을 고르는 줄. 사진을 넣으면 나오고, 배치는 사진이 두 장부터 나옵니다.
  const choice = (key, prop, values) => {
    const buttons = values.map(([label, value]) => { const b = button(t(label), () => { look = { ...look, [prop]: value }; changed(); }, ''); b.pick = value; return b; });
    const node = el('div', { className: 'bd-look-row', role: 'group', ariaLabel: t(key) }, el('span', { textContent: t(key), ariaHidden: 'true' }), el('span', { className: 'seg' }, ...buttons));
    return { node, draw: () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.pick === look[prop]))) };
  };
  const looks = [choice('칸 이름/사진 배치', 'stack', [['버튼/사진 나란히', undefined], ['버튼/사진 한 장씩', true]]), choice('칸 이름/사진 정렬', 'align', [['버튼/사진 왼쪽', undefined], ['버튼/사진 가운데', 'center'], ['버튼/사진 오른쪽', 'right']])];
  const arrange = el('div', { className: 'bd-look', hidden: true }, ...looks.map((x) => x.node));

  const cross = (key, pic) => el('button', { type: 'button', className: 'bd-write-x', textContent: '✕', title: t(key), ariaLabel: t(key), onclick: () => drop(pic) });
  // 유튜브 영상 하나. 저장할 때는 적은 링크를 그대로 씁니다.
  const film = ({ link, video }) => {
    const pic = el('span', { className: 'bd-write-pic is-video' }, el('img', { src: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`, alt: t('칸 이름/유튜브 영상'), width: 320, height: 180 }));
    pic.append(cross('버튼/영상 빼기', pic));
    return Object.assign(pic, { link, film: video.id });
  };
  // 사진 하나. item은 { blob, url }이고, 이미 올린 사진이면 없습니다.
  const picture = (item) => {
    const pic = el('span', { className: 'bd-write-pic' }, el('img', item ? { src: item.url } : { hidden: true }));
    if (!item) return pic;
    pic.append(cross('버튼/사진 빼기', pic));
    pic.item = item;
    return pic;
  };
  const read = () => { let n = 0; return joinSpots([...box.children].map((x) => (x.matches('textarea') ? x.value : x.link ?? order[n++] ?? n - 1)), look); };
  const fit = (x) => { if (grows) return; x.style.height = 'auto'; x.style.height = `${x.scrollHeight}px`; };
  const sync = () => {
    const list = areas(), shots = pics(), size = read().length, none = !films().length && !list.some((x) => x.value.trim());
    list.forEach((x, i) => {
      const end = i === list.length - 1;
      x.maxLength = Math.max(0, MAX_BODY - size + x.value.length);
      x.required = end && none;
      x.placeholder = end && i ? t('칸 이름/사진 밑 내용') : i ? '' : t('칸 이름/내용');
      x.was = x.value.length;
      fit(x);
    });
    arrange.hidden = !shots.length;
    looks[0].node.hidden = shots.length < 2;
    looks.forEach((x) => x.draw());
    box.dataset.align = look.align ?? '';
    shots.forEach((x, i) => { x.firstChild.alt = `${t('칸 이름/사진 이름')} ${i + 1}`; });
  };
  const changed = () => box.dispatchEvent(new Event('input'));

  // 글을 쓰던 자리에 사진을 넣습니다. 그 뒤의 글은 사진 밑으로 내려갑니다.
  const insert = (item) => {
    const up = last?.isConnected ? last : areas().at(-1), cut = up === last ? up.selectionEnd : up.value.length;
    if (document.activeElement === up) up.blur(); // 쓰고 있던 한글을 마무리합니다.
    const pic = picture(item), down = area(up.value.slice(cut).replace(/^\n/, ''));
    up.value = up.value.slice(0, cut).replace(/\n$/, '');
    up.after(pic, down);
    last = down;
    down.setSelectionRange(0, 0);
    changed();
    if (!document.activeElement?.matches('input, textarea, select')) down.focus();
  };
  // 글 칸에 적은 유튜브 링크를 그 자리의 영상으로 바꿉니다. typing이면 커서가 끝에 있는 링크는 아직 치는 중이라 기다립니다. tell이면 영상이 너무 많을 때 알립니다.
  const turn = (x, { typing = false, tell = false } = {}) => {
    const text = x.value, at = x.selectionEnd, have = new Set(films().map((f) => f.film)), found = [];
    let over = false;
    for (const v of findVideos(text)) {
      const more = typing && at >= v.to && /^[.?:&#]*$/.test(text.slice(v.to, at)); // "?t=30"처럼 더 칠 수 있습니다.
      if (more || have.has(v.video.id)) continue; // 같은 영상은 글에서도 한 번만 보입니다.
      if (have.size >= MAX_VIDEOS) { over = true; break; }
      have.add(v.video.id);
      found.push(v);
    }
    if (over && tell) say('알림/영상이 너무 많을 때');
    if (!found.length) return false;
    // 링크 사이의 글을 나눕니다. 링크에 붙은 빈칸과 줄 바꿈 하나는 뺍니다.
    const parts = [...found, { from: text.length }].map((v, i) => {
      const from = i ? found[i - 1].to : 0, said = text.slice(from, v.from), rest = i ? said.replace(/^[^\S\n]*\n?/, '') : said;
      return { start: from + said.length - rest.length, from, text: i < found.length ? rest.replace(/\n?[^\S\n]*$/, '') : rest };
    });
    // 커서가 있던 글 칸은 옮기지 않고 그대로 써서, 휴대폰 자판이 닫히지 않습니다.
    const here = parts.findLastIndex((p) => p.from <= at), nodes = parts.map((p, i) => (i === here ? x : area(p.text)));
    x.before(...nodes.slice(0, here).flatMap((n, i) => [n, film(found[i])]));
    x.after(...nodes.slice(here + 1).flatMap((n, i) => [film(found[here + i]), n]));
    x.value = parts[here].text;
    if (document.activeElement === x) {
      const to = Math.min(Math.max(0, at - parts[here].start), x.value.length);
      x.setSelectionRange(to, to);
      requestAnimationFrame(() => x.scrollIntoView({ block: 'nearest' }));
    }
    return true;
  };
  // 사진이나 영상을 빼고 위아래 글을 잇습니다.
  function drop(pic) {
    const up = pic.previousElementSibling, down = pic.nextElementSibling, gap = up.value && down.value && !up.value.endsWith('\n') ? '\n' : '', at = up.value.length + gap.length;
    up.value += gap + down.value;
    pic.remove();
    down.remove();
    if (pic.item) URL.revokeObjectURL(pic.item.url);
    last = up;
    up.focus();
    up.setSelectionRange(at, at);
    changed();
  }

  // 링크를 붙여 넣으면 바로, 손으로 치면 띄어쓰기나 줄 바꿈을 할 때나 다른 곳을 누를 때 영상으로 바꿉니다.
  box.addEventListener('input', (e) => {
    const x = e.target;
    if (x !== box && !e.isComposing) {
      const typing = !/^insertFrom/.test(e.inputType) && x.value.length - (x.was ?? 0) < 20;
      turn(x, { typing, tell: !typing });
    }
    sync();
  });
  box.addEventListener('focusin', (e) => { if (e.target.matches('textarea')) last = e.target; });
  // 단추를 누르는 중에 화면이 밀리지 않게 조금 뒤에 바꿉니다.
  box.addEventListener('focusout', ({ target: x }) => { if (x.matches('textarea') && findVideos(x.value).length) setTimeout(() => { if (x.isConnected && turn(x, { typing: document.activeElement === x })) changed(); }, 300); });
  box.addEventListener('click', (e) => { if (e.target === box) areas().at(-1).focus(); });
  // 방향키로 그림 위아래의 글 칸을 오가고, 그림 바로 밑에서 지우기를 누르면 그 그림을 뺄 수 있게 고릅니다.
  box.addEventListener('keydown', (e) => {
    const x = e.target;
    if (e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    if (x.matches('.bd-write-x')) { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); drop(x.parentElement); } return; }
    if (!x.matches('textarea') || x.selectionStart !== x.selectionEnd) return;
    const list = areas(), i = list.indexOf(x), top = x.selectionStart === 0, bottom = x.selectionEnd === x.value.length;
    const to = (y, at) => { e.preventDefault(); y.focus(); y.setSelectionRange(at, at); };
    if (top && i && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) to(list[i - 1], list[i - 1].value.length);
    else if (bottom && list[i + 1] && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) to(list[i + 1], 0);
    else if (top && i && e.key === 'Backspace') { const del = x.previousElementSibling.querySelector('.bd-write-x'); if (del) { e.preventDefault(); del.focus(); } }
  });
  if (!grows) { let wide = 0; new ResizeObserver(([x]) => { if (x.contentRect.width !== wide) { wide = x.contentRect.width; areas().forEach(fit); } }).observe(box); }

  // 처음 내용. 사진이나 영상이 있는 글이면 그 자리마다 나눠 놓습니다.
  const fill = (text) => {
    const parts = count ? withPhotos([{ text }], count) : [{ text }], nodes = [area()];
    order = [];
    const { stack, align } = parts.find((p) => p.photos) ?? {};
    look = { stack, align };
    for (const p of parts) {
      if (p.photos) p.photos.forEach((i) => { order.push(i); nodes.push(picture(), area()); }); else nodes.at(-1).value = p.text;
    }
    box.replaceChildren(...nodes);
    areas().forEach((x) => turn(x));
    last = null;
    sync();
  };
  fill(value);
  return {
    box,
    arrange,
    insert,
    count: () => pics().length,
    items: () => pics().map((x) => x.item),
    // 저장할 본문과, 사진 자리 표시를 뺀 글자(영상 링크는 들어 있습니다)
    get value() { return read(); },
    get text() { return [...box.children].map((x) => x.link ?? x.value).filter((x) => x !== undefined).join('\n'); },
    // 이미 올린 사진을 제자리에 보입니다. 볼 수 없는 사진은 비워 둡니다.
    show: (urls) => pics().forEach((x, i) => { const src = urls[order[i]]; if (src) Object.assign(x.firstChild, { src, hidden: false }); }),
    clear: () => { pics().forEach((x) => URL.revokeObjectURL(x.item.url)); fill(''); changed(); },
  };
}
