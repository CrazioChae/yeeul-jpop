// 협업 문의(contact.js)와 제보(report.js) 양식을 어떻게 보낼지 정합니다. 로그인한 사람은 종류마다 하루에 한 번 양식으로 보내고, 로그인하지 않은 사람은 메일 앱으로 보냅니다.
// 저장은 board-firebase.js의 send, 막는 규칙은 firebase/firestore.rules에 있습니다.
import { open, store, watch } from './account.js';
import { config, el, flag } from './ui.js';

// form은 양식으로 보낼 수 있을 때, sent는 오늘 이미 보냈을 때입니다. 관리자는 늘 form입니다.
export const stateOf = async (kind) => (await store.sentToday(kind).catch(() => false) ? 'sent' : 'form');
export const sendForm = (kind, values) => store.send(kind, values);

// 상태가 정해질 때마다 draw를 부릅니다. wait 로그인을 확인하는 중, form, sent, mail 로그인하지 않아 메일 앱으로 보냄, fail 로그인했지만 양식으로 보낼 수 없음(이용 제한, 저장 실패)
export function sender(kind, draw) {
  if (!config || !flag()) return draw('mail');
  let turn = 0;
  draw('wait');
  watch(async (u) => {
    const now = ++turn, state = ['in', 'new'].includes(u.state) ? (await open(), await stateOf(kind)) : u.state === 'banned' ? 'fail' : 'mail';
    if (now === turn) draw(state);
  });
  return open().catch(() => draw('fail'));
}

// 보내기 단추 옆의 안내. 로그인하면 바로 보낼 수 있다는 것과, 오늘 이미 보냈다는 것을 알립니다.
export function noteFor(form, TXT) {
  const note = form.querySelector('.form-foot').appendChild(el('p', { className: 'form-note', role: 'status', hidden: true }));
  return (state) => {
    note.replaceChildren(...({
      wait: [TXT.checking], sent: [TXT.already],
      mail: config ? [`${TXT.login} `, el('a', { href: 'me.html', textContent: TXT.loginLink })] : [],
    }[state] ?? []));
    note.hidden = !note.childNodes.length;
  };
}
