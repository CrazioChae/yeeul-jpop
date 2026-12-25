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

/* 등급: 출석 일수와 쓴 글 수를 모두 채우면 올라갑니다. 재미로 보는 표시이고 권한은 달라지지 않습니다. */
export const levelOf = (days, posts) => Math.max(1, grades.findLastIndex((g) => days >= g.days && posts >= g.posts) + 1);
export const badge = (lv) => (grades[lv - 1] ? el('span', { className: 'lv', textContent: `Lv.${lv} ${grades[lv - 1].name}` }) : null);

/* 화면 아래에 잠깐 나오는 알림 */
const out = $('#board-out');
let toastTimer = null;
const ERROR_KEYS = new Set([
  '알림/저장하지 못했을 때', '알림/불러오지 못했을 때', '알림/로그인하지 못했을 때',
  '알림/막을 단어가 있을 때', '알림/연락처가 있을 때', '알림/별명을 쓸 수 없을 때',
  '알림/별명이 겹칠 때', '알림/이미 신고했을 때', '알림/아직 제한할 수 없을 때',
  '알림/사진이 너무 많을 때', '알림/사진이 너무 클 때', '알림/사진을 열 수 없을 때',
  '알림/제보를 보내지 못했을 때', '알림/말머리를 고르지 않았을 때', '알림/고치지 못했을 때',
  '회원/별명을 바꾸지 못했을 때', '회원/예전 글의 별명을 다 바꾸지 못했을 때',
]);
export const say = (key) => {
  if (!out) return;
  clearTimeout(toastTimer);
  if (!key) {
    out.classList.remove('is-show', 'is-err');
    out.hidden = true;
    out.replaceChildren();
    return;
  }
  const msg = t(key);
  const isErr = ERROR_KEYS.has(key);
  out.classList.toggle('is-err', isErr);
  out.replaceChildren(
    el('span', { className: 'bd-toast-ico', textContent: isErr ? '!' : '✓', ariaHidden: 'true' }),
    el('span', { className: 'bd-toast-msg', textContent: msg }),
    el('button', { type: 'button', className: 'bd-toast-x', ariaLabel: t('버튼/알림 닫기'), textContent: '✕', onclick: () => say('') }),
  );
  out.hidden = false;
  requestAnimationFrame(() => out.classList.add('is-show'));
  if (key !== '알림/사진을 줄이는 중') {
    toastTimer = setTimeout(() => say(''), Math.max(3400, msg.length * 130)); // 긴 안내는 읽을 시간을 더 둡니다.
  }
};

// 처리하는 동안 단추를 잠그고, 실패하면 알립니다.
const KNOWN = { already: '알림/이미 신고했을 때', taken: '알림/별명이 겹칠 때', noKey: '알림/아직 제한할 수 없을 때', photoBig: '알림/사진이 너무 클 때', photoType: '알림/사진을 열 수 없을 때', partly: '회원/예전 글의 별명을 다 바꾸지 못했을 때' };
export async function run(btn, fn, fail = '알림/저장하지 못했을 때') {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { console.warn(e.code ?? e.message); say(KNOWN[e.message] ?? fail); } finally { btn.disabled = false; }
}

const squeeze = (s) => s.toLowerCase().replace(/[\s._\-*~!@#0-9]/g, '');
export function problem(text, list = words) {
  if (/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\d{6}[-\s]?[1-8]\d{6}/.test(text)) return '알림/연락처가 있을 때';
  const s = squeeze(text);
  return list.some((w) => s.includes(squeeze(w))) ? '알림/막을 단어가 있을 때' : '';
}
export const okName = (v) => /^[가-힣A-Za-z0-9ぁ-んァ-ヶ一-龥_ ]{2,12}$/.test(v) && !problem(v);
