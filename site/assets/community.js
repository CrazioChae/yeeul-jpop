// 커뮤니티 게시판: 목록 거르기와 글쓰기 도우미. 글은 YouTube에 올라가며 홈페이지는 아무것도 저장하지 않습니다.
const $ = (s) => document.querySelector(s);
const TXT = JSON.parse($('#page-text')?.textContent ?? '{}').community ?? {};
const PAGE = 5;
const rows = [...document.querySelectorAll('.cb-row')];
const chips = [...document.querySelectorAll('#cb-tags button')];
const pages = $('#cb-pages');
let tag = '', page = 1;

function draw() {
  const q = $('#cb-q').value.trim().toLowerCase();
  const hit = rows.filter((r) => (!tag || r.dataset.tag === tag) && (!q || r.textContent.toLowerCase().includes(q)));
  const last = Math.max(1, Math.ceil(hit.length / PAGE));
  rows.forEach((r) => { r.hidden = true; });
  hit.slice((page - 1) * PAGE, page * PAGE).forEach((r) => { r.hidden = false; });
  $('#cb-empty').hidden = hit.length > 0;
  pages.hidden = last < 2;
  const button = (label, to, props = {}) => Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: () => turn(to), ...props });
  // 번호는 지금 쪽을 가운데 두고 5개까지 보입니다.
  const from = Math.max(0, Math.min(page - 3, last - 5));
  const nums = Array.from({ length: Math.min(5, last) }, (_, k) => {
    const i = from + k;
    const b = button(String(i + 1), i + 1, { ariaLabel: `${i + 1}쪽` });
    if (i + 1 === page) b.setAttribute('aria-current', 'page');
    return b;
  });
  pages.replaceChildren(button(pages.dataset.prev, page - 1, { disabled: page === 1 }), ...nums, button(pages.dataset.next, page + 1, { disabled: page === last }));
}
// 쪽을 넘기면 펼친 글을 접고 목록의 첫 글로 갑니다.
function turn(to) {
  page = to;
  rows.forEach((r) => { r.open = false; });
  draw();
  rows.find((r) => !r.hidden)?.querySelector('summary').focus({ preventScroll: true });
  $('.cb-bar').scrollIntoView({ block: 'start' });
}
// 유튜브에서 지운 사진은 깨진 그림 대신 숨깁니다.
document.querySelectorAll('.cb-list img').forEach((i) => { i.onerror = () => i.remove(); if (i.complete && !i.naturalWidth && i.currentSrc) i.remove(); });
$('#cb-q').oninput = () => { page = 1; draw(); };
chips.forEach((b) => { b.onclick = () => { tag = b.dataset.tag; page = 1; chips.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }; });
draw();

const form = $('#cb-form'), write = $('#cb-write'), out = $('#cb-out'), go = $('#cb-go');
write.onclick = () => {
  form.hidden = !form.hidden;
  write.setAttribute('aria-expanded', String(!form.hidden));
  if (form.hidden) return;
  $('#cb-body').focus({ preventScroll: true });
  form.scrollIntoView({ block: 'nearest' }); // 단추가 위쪽 영역에 있어, 열린 칸 전체가 보이게 합니다.
};
// 고치면 다시 복사해야 하므로 올리기 단추를 숨깁니다.
form.oninput = () => { go.hidden = true; out.textContent = ''; };
form.onsubmit = async (e) => {
  e.preventDefault();
  const body = $('#cb-body');
  if (!body.value.trim()) return;
  const text = `[${$('#cb-tag').value}] ${body.value.trim()}`;
  try {
    await navigator.clipboard.writeText(text);
    out.textContent = TXT.copied;
  } catch {
    // 복사를 막아 둔 브라우저: 말머리를 붙인 글을 선택해 두어 직접 복사하게 합니다.
    body.value = text;
    body.select();
    out.textContent = TXT.copyFailed;
  }
  go.hidden = false;
  if (out.textContent === TXT.copied) go.focus();
};
