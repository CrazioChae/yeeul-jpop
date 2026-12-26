// 회원 로그인과 가입 화면. 커뮤니티(board.js), 내 정보(me.js), 왼쪽 메뉴(side.js)가 로그인 하나를 함께 씁니다.
import { dayNo, markAdmin } from './design.js';
import { plain } from './letters.js';
import { $, ask, button, config, el, endFmt, flag, levelOf, okName, run, say, t } from './ui.js';

export let store = null, me = null;
let opening, last = null;
const watchers = new Set();
// 로그인 상태가 바뀔 때마다 fn(상태, 바뀌기 전의 나)를 부릅니다.
export const watch = (fn) => { watchers.add(fn); if (last) fn(last, null); };

function onUser(u) {
  const was = me;
  last = u;
  me = u.state === 'in' ? u.me : null;
  // 별명을 정하기 전(new)에는 관리자인지 아직 모르므로 그대로 둡니다.
  if (config && u.state !== 'error' && u.state !== 'new') markAdmin(!!me?.admin);
  if (config && (u.state === 'in' || u.state === 'new')) flag(true);
  if (u.state === 'left') flag(false);
  // 출석은 로그인할 때 저장소가 셉니다. 오늘은 다른 화면에서 다시 세지 않습니다.
  if (config && me) try { localStorage.setItem('yeeul-day', dayNo()); } catch { /* 저장소를 막아 둔 브라우저 */ }
  watchers.forEach((fn) => fn(u, was));
}

export function open() {
  return opening ??= import(config ? './board-firebase.js' : './board-demo.js')
    .then((m) => m.connect(config, onUser)).then((s) => { store = s; return s; })
    .catch((e) => { opening = null; throw e; });
}
// 지금 등급. 출석 일수만으로 계산합니다.
export async function level() {
  return { lv: levelOf(me?.days ?? 0) };
}
// 실수로 누르지 않게 먼저 묻습니다.
export async function signOut() {
  if (!await ask(t('회원/로그아웃 확인'), t('메뉴/로그아웃'))) return;
  flag(false);
  await store.logout();
  say('회원/로그아웃한 뒤');
}

function showOut(view) {
  const login = el('button', { type: 'button', className: 'btn btn-accent', textContent: t('버튼/로그인'), disabled: true });
  const agree = el('input', { type: 'checkbox' });
  // 로그인 창이 막히지 않도록 동의할 때 미리 불러옵니다.
  agree.onchange = async () => {
    login.disabled = true;
    say('');
    if (!agree.checked) return;
    try { await open(); login.disabled = !agree.checked; } catch { agree.checked = false; say('알림/불러오지 못했을 때'); }
  };
  login.onclick = () => run(login, async () => { await store.login(); flag(true); say('회원/로그인한 뒤'); }, '알림/로그인하지 못했을 때');
  view.replaceChildren(el('div', { className: 'bd-gate' },
    el('p', { className: 'bd-note', innerHTML: $('#board-privacy').innerHTML }),
    el('label', { className: 'bd-check' }, agree, el('span', { textContent: t('안내/동의') })),
    login));
}

function showJoin(view) {
  const name = el('input', { maxLength: 12, required: true, autocomplete: 'off', id: 'bd-name' });
  const ok = el('button', { className: 'btn btn-accent', textContent: t('버튼/시작') });
  const form = el('form', { className: 'bd-gate' },
    el('label', {}, el('span', { textContent: `${t('칸 이름/별명')} ` }, el('small', { textContent: t('칸 이름/별명 설명') })), name),
    el('div', { className: 'btn-row' }, ok, button(t('버튼/로그아웃'), signOut)));
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = name.value.trim();
    if (!okName(v)) return say('알림/별명을 쓸 수 없을 때');
    return run(ok, () => store.join(v), '알림/별명을 쓸 수 없을 때');
  };
  view.replaceChildren(form);
}

// 이용이 제한된 사람: 끝나는 때를 알리고, 운영자에게 한 번 제보할 수 있게 합니다. 제보는 관리자 페이지의 이용 제한에 나옵니다.
function showBanned(view, u) {
  const kids = [el('p', { className: 'bd-empty', textContent: t('알림/이용이 제한됐을 때') }), el('p', { className: 'bd-note', textContent: u.until ? `${t('칸 이름/제한 끝')}: ${endFmt.format(u.until)}` : t('칸 이름/영구 제한') })];
  if (u.sent) kids.push(el('p', { className: 'bd-note', textContent: t('알림/제보를 보낸 뒤') }));
  else {
    const body = el('textarea', { rows: 4, maxLength: 500, required: true });
    const ok = el('button', { className: 'btn btn-accent btn-sm', textContent: t('버튼/제보 보내기') });
    const form = el('form', { className: 'bd-form bd-appeal' }, el('label', {}, el('span', { textContent: t('칸 이름/제보') }), body), el('p', { className: 'bd-note', textContent: t('알림/제보 안내') }), el('div', { className: 'btn-row' }, ok));
    form.onsubmit = async (e) => { e.preventDefault(); const text = plain(body.value); if (!text) say('알림/보이는 글자가 없을 때'); else if (await ask(t('알림/제보 확인'), t('버튼/제보 보내기'))) run(ok, async () => { await store.appeal(text); u.sent = true; showBanned(view, u); say('알림/제보를 보낸 뒤'); }, '알림/제보를 보내지 못했을 때'); };
    kids.push(form);
  }
  view.replaceChildren(...kids, el('div', { className: 'btn-row' }, button(t('버튼/로그아웃'), signOut), u.joined ? leaveButton() : null));
}

// 이용이 제한된 사람도 자기 정보를 지울 수 있습니다. 제한은 Google 계정에 붙어 있어 탈퇴해도 남습니다.
export const gone = { after: null }; // 탈퇴한 뒤 화면을 다시 그리는 함수
export function leaveButton() {
  const leave = button(t('버튼/탈퇴'), async () => await ask(t('알림/탈퇴 확인'), t('버튼/탈퇴')) && run(leave, async () => { await store.leave(); flag(false); await gone.after?.(); say('알림/탈퇴한 뒤'); }), 'bd-link');
  return leave;
}

// 로그인하지 않았거나 가입하지 않은 사람에게 보이는 화면
export function gate(view, u) {
  if (u.state === 'new') return showJoin(view);
  if (u.state === 'banned') return showBanned(view, u);
  if (u.state === 'left') return view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/다시 가입할 수 없을 때') }), el('p', { className: 'bd-note', textContent: `${t('칸 이름/다시 가입할 수 있는 때')}: ${endFmt.format(u.until)}` }));
  if (u.state === 'error') { showOut(view); return say('알림/불러오지 못했을 때'); }
  if (!view.querySelector('.bd-check')) showOut(view); // 동의 칸을 누른 직후에는 다시 그리지 않습니다.
  return undefined;
}
export const waiting = (view) => view.replaceChildren(el('p', { className: 'bd-empty', textContent: t('알림/불러오는 중') }));
// 전에 로그인한 기기면 이어서 로그인하고, 아니면 로그인 안내를 보입니다.
export function start(view) {
  if (last) return undefined; // 다른 화면에서 먼저 로그인을 확인했으면 watch가 이미 그렸습니다.
  if (config && !flag()) return showOut(view);
  waiting(view);
  return open().catch(() => { showOut(view); say('알림/불러오지 못했을 때'); });
}
