// 협업 문의 작성. 로그인한 사람의 문의는 관리자 페이지에 저장하고(firebase) 관리자 메일로도 보냅니다(contact.url). 로그인하지 않았거나 둘 다 켜지 않았으면 메일 앱을 엽니다.
// 화면에 나오는 글은 문구/12-협업문의.md에서 옵니다.
import { plain } from './letters.js';
import { noteFor, sender, sendForm, stateOf } from './send.js';
const $ = (s) => document.querySelector(s);
const TXT = JSON.parse($('#page-text').textContent);
const form = $('#cform'), out = $('#cout'), send = $('#csend'), copy = $('#ccopy');
const agree = $('#cagree'), note = noteFor(form, TXT);
let mail = false;

const read = () => Object.fromEntries(['name', 'company', 'email', 'tel', 'type', 'message', 'website'].map((k) => [k, plain(form.elements[k].value)]));
const subject = (v) => `[협업메일] ${v.company || v.name}에서 협업 메일이 왔습니다`;
const body = (v) => [
  `회사·단체: ${v.company || '-'}`, `이름: ${v.name}`, `이메일: ${v.email}`, `전화번호: ${v.tel || '-'}`, `문의 종류: ${v.type || '-'}`, '', v.message.replace(/\r?\n/g, '\r\n'),
].join('\r\n');

// 관리자만 읽을 수 있는 곳에 저장합니다. 로그인한 사람이 하루에 한 번 보낼 수 있습니다. 막는 규칙은 firebase/firestore.rules에 있습니다.
async function save({ website, ...v }) {
  if (!website) await sendForm('contact', v); // website는 사람에게 보이지 않는 칸입니다. 채웠으면 자동 프로그램이므로 저장하지 않습니다.
  return true;
}

async function post(v) {
  // text/plain으로 보내야 다른 주소로 보낼 때 필요한 사전 확인 없이 바로 전달됩니다. Apps Script는 그 확인에 답하지 못합니다.
  const res = await fetch(TXT.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...v, agree: agree.checked }), signal: AbortSignal.timeout(30000) });
  return res.ok && (await res.json()).ok === true;
}

// 보내는 방법에 맞춰 단추와 안내를 바꿉니다. 메일 앱으로 보낼 때는 홈페이지가 받는 정보가 없어 동의 칸을 보이지 않습니다.
function draw(state) {
  mail = !['form', 'wait'].includes(state);
  send.disabled = state === 'wait';
  send.textContent = mail ? TXT.mailButton : TXT.sendButton;
  copy.hidden = !mail;
  if (agree) { agree.required = !mail; agree.closest('.cagree').hidden = mail; }
  note(state);
}

form.onsubmit = async (e) => {
  e.preventDefault();
  const v = read();
  if (mail) {
    location.href = `mailto:${TXT.mail}?subject=${encodeURIComponent(subject(v))}&body=${encodeURIComponent(body(v))}`;
    out.textContent = TXT.opened;
    return;
  }
  send.disabled = true;
  out.textContent = TXT.sending;
  // 한쪽만 되어도 문의는 전달됩니다.
  const ok = (await Promise.all([TXT.db && save(v), TXT.url && post(v)].map((x) => Promise.resolve(x).catch(() => false)))).some(Boolean);
  send.disabled = false;
  if (ok) {
    form.reset();
    form.hidden = true;
    out.textContent = TXT.sent;
    out.focus();
  } else {
    // 다른 탭에서 이미 보냈으면 그렇다고 알립니다.
    const state = TXT.db ? await stateOf('contact') : 'form';
    draw(state === 'sent' ? 'sent' : 'fail');
    out.textContent = state === 'sent' ? '' : TXT.failed;
  }
};

copy.onclick = async () => {
  if (!form.reportValidity()) return;
  const v = read(), text = `받는 사람: ${TXT.mail}\r\n제목: ${subject(v)}\r\n\r\n${body(v)}`;
  try { await navigator.clipboard.writeText(text); out.textContent = TXT.copied; } catch { out.textContent = text; }
};

if (TXT.db) sender('contact', draw); else draw(TXT.url ? 'form' : 'mail');
