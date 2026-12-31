// 회원 화면(커뮤니티, 내 정보, 왼쪽 메뉴)이 함께 쓰는 도구. 화면의 글은 문구/10-게시판.md와 문구/14-회원.md에서 옵니다.
import { GRADES } from './limit.js';
export { levelOf } from './limit.js';
export const $ = (s) => document.querySelector(s);
const json = (id) => JSON.parse($(id)?.textContent ?? '{}');
const { board = {} } = json('#page-text');
export const { config = null, grades: names = [], shorts = [], t: MEMBER = {} } = json('#member-text');
export const grades = GRADES.map((g, i) => ({ ...g, name: names[i], short: shorts[i] })); // short는 경험치 게이지(xp.js) 안에 씁니다.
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

// 관리자 이름 옆의 파란 체크 표시. 관리자가 쓴 글인지는 firestore.rules가 확인해 저장합니다.
export const staffMark = () => el('span', { className: 'staff-mark', role: 'img', ariaLabel: t('알림/운영자 표시'), title: t('알림/운영자 표시'), innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12.4 3.4 3.4L17.2 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
export const badge = (lv) => (names[lv - 1] ? el('span', { className: 'lv', textContent: `Lv.${lv} ${names[lv - 1]}` }) : null);
// 별명과 그 아래의 등급. 관리자는 등급 대신 별명 옆에 파란 체크가 붙습니다. 등급이 생기기 전에 쓴 글은 첫 등급으로 보입니다.
// link이면 별명을 눌러 그 사람의 회원 활동 화면(member.html)으로 갑니다. 글 제목 줄 안에 있어도 글이 펼쳐지지 않게 합니다.
export const memberUrl = (x, tab) => `member.html#${new URLSearchParams({ ...(x.uid && { id: x.uid }), ...(x.name && { n: x.name }), ...(tab && { tab }) })}`;
export function nameTag(x, link) {
  const name = el('strong', { textContent: x.name });
  const press = link && el('a', { className: 'who-btn', href: memberUrl(x), title: t('버튼/쓴 글 보기'), onclick: (e) => e.stopPropagation() }, name);
  return el('span', { className: 'who' }, el('span', { className: 'who-name' }, press || name, x.staff ? staffMark() : null), x.staff ? null : badge(x.lv ?? 1));
}
// 하루 한도 안내. 글에 있는 N을 이 사람의 하루 횟수로 바꿉니다.
export const limitText = (key, max) => t(key).replace('(N', `(${max}`);

/* 화면 아래에 잠깐 나오는 알림 */
// 알림과 확인은 모두 여기로 보입니다. 화면에 자리가 없으면 만듭니다.
const out = $('#board-out') ?? document.body.appendChild(el('div', { className: 'bd-toast', id: 'board-out', hidden: true, role: 'status', ariaLive: 'polite' }));
let toastTimer = null;
const ERROR_KEYS = new Set([
  '알림/저장하지 못했을 때', '알림/하루 개수를 넘었을 때', '알림/오늘 글을 다 썼을 때', '알림/오늘 좋아요를 다 눌렀을 때', '알림/오늘 댓글을 다 썼을 때', '알림/글 간격이 모자랄 때', '알림/글쓰기를 멈췄을 때', '알림/불러오지 못했을 때', '알림/로그인하지 못했을 때',
  '알림/막을 단어가 있을 때', '알림/연락처가 있을 때', '알림/보이는 글자가 없을 때', '알림/내용이 너무 길 때', '알림/별명을 쓸 수 없을 때',
  '알림/별명이 겹칠 때', '알림/이미 신고했을 때', '알림/아직 제한할 수 없을 때',
  '알림/사진이 너무 많을 때', '알림/영상이 너무 많을 때', '알림/사진이 너무 클 때', '알림/사진을 열 수 없을 때',
  '알림/제보를 보내지 못했을 때', '알림/말머리를 고르지 않았을 때', '알림/고치지 못했을 때', '알림/앨범을 찾지 못했을 때', '알림/고정한 글이 너무 많을 때', '알림/주소를 복사하지 못했을 때',
  '회원/알림을 너무 자주 바꿨을 때', '회원/별명을 바꾸지 못했을 때', '회원/예전 글의 별명을 다 바꾸지 못했을 때',
  '관리자/알림을 막아 두었을 때', '관리자/알림을 아직 켤 수 없을 때',
]);
// 끄거나 취소한 일은 붉은 색으로 알려, 저장한 일과 헷갈리지 않게 합니다.
const CANCEL_KEYS = new Set(['알림/고정을 푼 뒤', '회원/알림을 끈 뒤', '관리자/알림을 끈 뒤']);
// act는 [단추 글, 누르면 할 일], stay는 닫을 때까지 두는 알림, cancel은 취소를 알리는 색, icon은 앞에 붙는 표시입니다.
export function toast(msg, { err = false, cancel = false, icon = err ? '!' : cancel ? '−' : '✓', act = null, stay = false } = {}) {
  clearTimeout(toastTimer);
  if (!msg) {
    out.classList.remove('is-show', 'is-err', 'is-cancel');
    out.hidden = true;
    out.replaceChildren();
    return;
  }
  out.classList.toggle('is-err', err);
  out.classList.toggle('is-cancel', cancel);
  out.replaceChildren(
    el('span', { className: 'bd-toast-ico', textContent: icon, ariaHidden: 'true' }),
    el('span', { className: 'bd-toast-msg', textContent: msg }),
    ...(act ? [el('button', { type: 'button', className: 'bd-toast-act', textContent: act[0], onclick: () => { toast(''); act[1](); } })] : []),
    el('button', { type: 'button', className: 'bd-toast-x', ariaLabel: t('메뉴/알림 닫기'), textContent: '✕', onclick: () => toast('') }),
  );
  // 창이 열려 있으면 흐려진 화면 뒤에 가리지 않게 그 창 안에 보입니다.
  const over = [...document.querySelectorAll('dialog.bd-modal[open]')].at(-1) ?? document.body;
  if (out.parentElement !== over) over.append(out);
  out.hidden = false;
  requestAnimationFrame(() => out.classList.add('is-show'));
  if (!stay) toastTimer = setTimeout(() => toast(''), Math.max(2600, msg.length * 130, act ? 7000 : 0)); // 긴 안내는 읽을 시간을 더 둡니다.
}
export const say = (key) => toast(key && t(key), { err: ERROR_KEYS.has(key), cancel: CANCEL_KEYS.has(key), stay: key === '알림/사진을 줄이는 중' });

/* 화면 가운데에 띄우고 둘레를 흐리게 하는 창 */
// 바깥을 누르거나 Esc를 누르면 닫힙니다. 닫히면 onclose를 부르고, 누르던 단추로 돌아갑니다.
export function modal(title, body, foot, onclose) {
  toast('');
  const head = el('h2', { className: 'bm-head', id: 'bm-title', textContent: title });
  const dlg = el('dialog', { className: 'bd-modal', onclick: (e) => { if (e.target === dlg) dlg.close(); }, onclose: () => { if (dlg.contains(out)) document.body.append(out); dlg.remove(); onclose?.(); } },
    head, el('div', { className: 'bm-body' }, ...body), el('div', { className: 'bm-foot' }, ...foot));
  dlg.setAttribute('aria-labelledby', 'bm-title');
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
// 되돌리기 어려운 일을 하기 전에 묻습니다. yes를 누르면 true입니다. danger이면 단추가 붉고, 실수로 누르지 않게 취소에 초점을 둡니다.
export function ask(msg, yes = t('메뉴/확인'), { title = yes, danger = false } = {}) {
  return new Promise((done) => {
    let sure = false;
    const no = button(t('메뉴/취소'), () => dlg.close()), ok = button(yes, () => { sure = true; dlg.close(); }, `btn btn-sm ${danger ? 'btn-red' : 'btn-accent'}`);
    const dlg = modal(title, [el('p', { textContent: msg })], [no, ok], () => done(sure));
    (danger ? no : ok).focus({ preventScroll: true });
  });
}

// 처리하는 동안 단추를 잠그고, 실패하면 알립니다.
const KNOWN = { noPost: '알림/오늘 글을 다 썼을 때', noLike: '알림/오늘 좋아요를 다 눌렀을 때', noTalk: '알림/오늘 댓글을 다 썼을 때', daily: '알림/하루 개수를 넘었을 때', gap: '알림/글 간격이 모자랄 때', locked: '알림/글쓰기를 멈췄을 때', already: '알림/이미 신고했을 때', reported: '알림/신고된 글을 고치려 할 때', taken: '알림/별명이 겹칠 때', badName: '알림/별명을 쓸 수 없을 때', noPhoto: '알림/비상 접수에 사진이 있을 때', moved: '알림/비상 접수한 글을 지울 수 없을 때', closed: '알림/비상 접수가 멈췄을 때', full: '알림/비상 접수가 다 찼을 때', back: '알림/게시판이 돌아왔을 때', resting: '알림/게시판이 쉴 때', noKey: '알림/아직 제한할 수 없을 때', photoBig: '알림/사진이 너무 클 때', photoType: '알림/사진을 열 수 없을 때', partly: '회원/예전 글의 별명을 다 바꾸지 못했을 때' };
export function failed(e, fail = '알림/저장하지 못했을 때') {
  console.warn(e.code ?? e.message);
  if (e.max) toast(limitText(KNOWN[e.message], e.max), { err: true }); else if (e.until) toast(`${t(KNOWN[e.message])} ${fmt.format(e.until)}`, { err: true }); else say(KNOWN[e.message] ?? fail);
}
export async function run(btn, fn, fail) {
  if (btn.disabled) return;
  btn.disabled = true;
  say('');
  try { await fn(); } catch (e) { failed(e, fail); } finally { btn.disabled = false; }
}

const squeeze = (s) => s.toLowerCase().replace(/[\s._\-*~!@#0-9]/g, '');
export function problem(text, list = words) {
  if (/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\d{6}[-\s]?[1-8]\d{6}/.test(text)) return '알림/연락처가 있을 때';
  const s = squeeze(text);
  return list.some((w) => s.includes(squeeze(w))) ? '알림/막을 단어가 있을 때' : '';
}
export const okName = (v) => /^[가-힣A-Za-z0-9ぁ-んァ-ヶ一-龥_ ]{2,12}$/.test(v) && !problem(v);
