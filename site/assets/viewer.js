// 사진 크게 보기. 화살표 단추, 방향키, 손가락으로 밀기로 넘기고 Esc나 바깥을 눌러 닫습니다.
import { el } from './community.js';
let box, img, prev, next, count, srcs = [], at = 0;

function show(i) {
  at = Math.max(0, Math.min(srcs.length - 1, i));
  img.src = srcs[at];
  img.alt = `${box.ariaLabel} ${at + 1}`;
  count.textContent = `${at + 1} / ${srcs.length}`;
  prev.disabled = at === 0;
  next.disabled = at === srcs.length - 1;
}

function build(label) {
  const button = (cls, name, text, onclick) => el('button', { type: 'button', className: `vw-btn ${cls}`, ariaLabel: name, textContent: text, onclick });
  prev = button('vw-prev', label.prev, '‹', () => show(at - 1));
  next = button('vw-next', label.next, '›', () => show(at + 1));
  img = el('img', { draggable: false });
  count = el('span', { className: 'vw-count', ariaLive: 'polite' });
  box = el('dialog', { className: 'vw', ariaLabel: label.photo }, img, prev, next, count, button('vw-x', label.close, '✕', () => box.close()));
  let from = null, moved = false;
  box.onpointerdown = (e) => { from = e.clientX; moved = false; };
  box.onpointerup = (e) => {
    const far = from === null ? 0 : e.clientX - from;
    from = null;
    moved = Math.abs(far) > 40;
    if (moved) show(at + (far < 0 ? 1 : -1));
  };
  box.onpointercancel = () => { from = null; };
  box.onclick = (e) => { if (e.target === box && !moved) box.close(); };
  // 끝 사진에서 누르던 단추가 잠기면 창 밖으로 초점이 나가므로 화면 전체에서 듣습니다.
  document.addEventListener('keydown', (e) => { if (!box.open) return; if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
  document.body.append(box);
}

export function openViewer(list, i, label) {
  if (!box) build(label);
  srcs = list;
  prev.hidden = next.hidden = count.hidden = list.length < 2;
  show(i);
  box.showModal();
}
