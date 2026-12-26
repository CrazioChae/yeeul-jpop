// 내 정보의 "관리자 설정". 관리자에게만 불러옵니다. 소식 초안이 오면 받을 브라우저 알림을 이 기기에서 켜고 끕니다. 글은 문구/14-회원.md에서 옵니다.
import { store } from './account.js';
import { bytes } from './desk.js';
import { el, run, say, t } from './ui.js';

const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const phone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const same = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((n, i) => n === b[i]);

async function current() {
  const reg = await navigator.serviceWorker.getRegistration('push-sw.js');
  return reg?.active?.scriptURL.endsWith('/push-sw.js') ? reg.pushManager.getSubscription() : null;
}
async function turnOn(desk) {
  if (await Notification.requestPermission() !== 'granted') return '관리자/알림을 막아 두었을 때';
  const { pub } = await desk.pc();
  if (!pub) return '관리자/알림을 아직 켤 수 없을 때';
  const key = bytes(pub);
  await navigator.serviceWorker.register('push-sw.js');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // 초안을 만드는 PC가 바뀌면 다시 받아야 합니다.
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try { await desk.savePush(sub); } catch (e) { await sub.unsubscribe(); if (e.message === 'noNewsKey') return '관리자/알림을 아직 켤 수 없을 때'; throw e; }
  return '';
}

export async function settings() {
  const box = el('input', { type: 'checkbox', role: 'switch', disabled: true });
  const note = el('p', { className: 'bd-note', textContent: t(can ? '관리자/알림 설명' : phone ? '관리자/아이폰에서 켜는 방법' : '관리자/알림을 쓸 수 없는 브라우저') });
  const node = el('details', { className: 'me-more me-admin', open: true }, el('summary', { textContent: t('관리자/설정 제목') }),
    el('label', { className: 'me-switch' }, el('span', { textContent: t('관리자/소식 초안 알림') }), box), note,
    el('a', { className: 'btn btn-ghost btn-sm', href: 'admin.html#news', textContent: t('메뉴/소식 검수') }));
  if (!can) return node;
  const desk = await store.desk();
  box.onchange = () => {
    const on = box.checked;
    return run(box, async () => {
      box.checked = !on; // 끝난 뒤에 바꿉니다.
      if (on) {
        const why = await turnOn(desk);
        if (why) return say(why);
      } else {
        const sub = await current();
        if (sub) { await desk.dropPush(sub).catch((e) => console.warn(e.code ?? e.message)); await sub.unsubscribe(); }
      }
      box.checked = on;
      return say(on ? '관리자/알림을 켠 뒤' : '관리자/알림을 끈 뒤');
    }, '알림/저장하지 못했을 때');
  };
  const sub = await current().catch(() => null);
  box.checked = !!sub && Notification.permission === 'granted';
  box.disabled = false;
  // 열쇠나 PC가 바뀌었을 수 있어 켜 둔 기기는 볼 때마다 다시 저장합니다.
  if (box.checked) turnOn(desk).then((why) => { if (why) box.checked = false; }, (e) => console.warn(e.code ?? e.message));
  return node;
}
