// 회원 화면(커뮤니티, 내 정보, 왼쪽 메뉴)이 함께 쓰는 도구. 화면의 글은 문구/10-게시판.md와 문구/14-회원.md에서 옵니다.
export const $ = (s) => document.querySelector(s);
const json = (id) => JSON.parse($(id)?.textContent ?? '{}');
const { board = {} } = json('#page-text');
export const { config = null, grades = [], t: MEMBER = {} } = json('#member-text');
export const { words = [] } = board;
const TXT = { ...MEMBER, ...board.t };
export const t = (key) => TXT[key] ?? key;

export function el(name, props = {}, ...kids) {
  const n = Object.assign(document.createElement(name), props);
  n.append(...kids.filter((k) => k != null));
  return n;
}
export const button = (text, onclick, cls = 'btn btn-ghost btn-sm') => el('button', { type: 'button', className: cls, textContent: text, onclick });

export const fmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const endFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' });

// 전에 로그인한 기기인지. 처음 온 사람에게는 로그인 도구를 불러오지 않습니다.
const FLAG = 'yeeul-board';
export const flag = (v) => { try { if (v === undefined) return localStorage.getItem(FLAG); if (v) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* 저장소를 막아 둔 브라우저 */ } return undefined; };

/* 등급: 출석 일수만 채우면 올라갑니다. 재미로 보는 표시이고 권한은 달라지지 않습니다. */
export const levelOf = (days) => Math.max(1, grades.findLastIndex((g) => days >= g.days) + 1);
// 관리자 이름 옆의 파란 체크 표시. 관리자가 쓴 글인지는 firestore.rules가 확인해 저장합니다.
export const staffMark = () => el('span', { className: 'staff-mark', role: 'img', ariaLabel: t('알림/운영자 표시'), title: t('알림/운영자 표시'), innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12.4 3.4 3.4L17.2 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
export const badge = (lv) => (grades[lv - 1] ? el('span', { className: 'lv', textContent: `Lv.${lv} ${grades[lv - 1].name}` }) : null);

/* 화면 아래에 잠깐 나오는 알림 */
// 알림과 확인은 모두 여기로 보입니다. 화면에 자리가 없으면 만듭니다.
const out = $('#board-out') ?? document.body.appendChild(el('div', { className: 'bd-toast', id: 'board-out', hidden: true, role: 'status', ariaLive: 'polite' }));
let toastTimer = null, answer = null;
const ERROR_KEYS = new Set([
  '알림/저장하지 못했을 때', '알림/하루 개수를 넘었을 때', '알림/오늘 좋아요를 누른 글일 때', '알림/글 간격이 모자랄 때', '알림/글쓰기를 멈췄을 때', '알림/불러오지 못했을 때', '알림/로그인하지 못했을 때',
  '알림/막을 단어가 있을 때', '알림/연락처가 있을 때', '알림/보이는 글자가 없을 때', '알림/내용이 너무 길 때', '알림/별명을 쓸 수 없을 때',
  '알림/별명이 겹칠 때', '알림/이미 신고했을 때', '알림/아직 제한할 수 없을 때',
  '알림/사진이 너무 많을 때', '알림/영상이 너무 많을 때', '알림/사진이 너무 클 때', '알림/사진을 열 수 없을 때',
  '알림/제보를 보내지 못했을 때', '알림/말머리를 고르지 않았을 때', '알림/고치지 못했을 때', '알림/앨범을 찾지 못했을 때', '알림/고정한 글이 너무 많을 때', '알림/주소를 복사하지 못했을 때',
  '회원/알림을 너무 자주 바꿨을 때', '회원/별명을 바꾸지 못했을 때', '회원/예전 글의 별명을 다 바꾸지 못했을 때',
  '관리자/알림을 막아 두었을 때', '관리자/알림을 아직 켤 수 없을 때',
]);
// act는 [단추 글, 누르면 할 일], stay는 닫을 때까지 두는 알림입니다.
export function toast(msg, { err = false, act = null, stay = false } = {}) {
  clearTimeout(toastTimer);
  answer?.(false); // 묻고 있던 것은 취소합니다.
  answer = null;
  if (!msg) {
    out.classList.remove('is-show', 'is-err', 'is-ask');
    out.hidden = true;
    out.replaceChildren();
    return;
  }
  out.classList.remove('is-ask');
  out.classList.toggle('is-err', err);
  out.replaceChildren(
    el('span', { className: 'bd-toast-ico', textContent: err ? '!' : '✓', ariaHidden: 'true' }),
    el('span', { className: 'bd-toast-msg', textContent: msg }),
    ...(act ? [el('button', { type: 'button', className: 'bd-toast-act', textContent: act[0], onclick: () => { toast(''); act[1](); } })] : []),
    el('button', { type: 'button', className: 'bd-toast-x', ariaLabel: t('메뉴/알림 닫기'), textContent: '✕', onclick: () => toast('') }),
  );
  out.hidden = false;
  requestAnimationFrame(() => out.classList.add('is-show'));
  if (!stay) toastTimer = setTimeout(() => toast(''), Math.max(3400, msg.length * 130, act ? 7000 : 0)); // 긴 안내는 읽을 시간을 더 둡니다.
}
export const say = (key) => toast(key && t(key), { err: ERROR_KEYS.has(key), stay: key === '알림/사진을 줄이는 중' });

// 되돌릴 수 없는 일을 하기 전에 묻습니다. 확인을 누르면 true입니다.
export function ask(msg, yes = t('메뉴/확인')) {
  toast('');
  const back = document.activeElement;
  return new Promise((done) => {
    answer = done;
    const end = (v) => { answer = null; toast(''); back?.focus?.({ preventScroll: true }); done(v); };
    const ok = el('button', { type: 'button', className: 'bd-toast-ok', textContent: yes, onclick: () => end(true) });
    const box = el('div', { className: 'bd-toast-ask', role: 'alertdialog', ariaLabel: msg, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } } },
      el('p', { className: 'bd-toast-msg', textContent: msg }),
      el('div', { className: 'bd-toast-btns' }, el('button', { type: 'button', className: 'bd-toast-no', textContent: t('메뉴/취소'), onclick: () => end(false) }), ok));
    out.classList.remove('is-err');
    out.classList.add('is-ask');
    out.replaceChildren(box);
    out.hidden = false;
    requestAnimationFrame(() => out.classList.add('is-show'));
    ok.focus({ preventScroll: true });
  });
}

// 처리하는 동안 단추를 잠그고, 실패하면 알립니다.
const KNOWN = { daily: '알림/하루 개수를 넘었을 때', again: '알림/오늘 좋아요를 누른 글일 때', gap: '알림/글 간격이 모자랄 때', locked: '알림/글쓰기를 멈췄을 때', already: '알림/이미 신고했을 때', taken: '알림/별명이 겹칠 때', noKey: '알림/아직 제한할 수 없을 때', photoBig: '알림/사진이 너무 클 때', photoType: '알림/사진을 열 수 없을 때', partly: '회원/예전 글의 별명을 다 바꾸지 못했을 때' };
export async function run(btn, fn, fail = '알림/저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); if (e.until) toast(`${t(KNOWN[e.message])} ${fmt.format(e.until)}`, { err: true }); else say(KNOWN[e.message] ?? fail); } finally { btn.disabled = false; }
}

const squeeze = (s) => s.toLowerCase().replace(/[\s._\-*~!@#0-9]/g, '');
export function problem(text, list = words) {
  if (/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\d{6}[-\s]?[1-8]\d{6}/.test(text)) return '알림/연락처가 있을 때';
  const s = squeeze(text);
  return list.some((w) => s.includes(squeeze(w))) ? '알림/막을 단어가 있을 때' : '';
}
export const okName = (v) => /^[가-힣A-Za-z0-9ぁ-んァ-ヶ一-龥_ ]{2,12}$/.test(v) && !problem(v);
