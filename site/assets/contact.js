// 협업 문의 작성. 관리자 페이지에 저장하고(firebase) 관리자 메일로도 보냅니다(contact.url). 둘 다 켜지 않았으면 메일 앱을 엽니다.
// 화면에 나오는 글은 문구/12-협업문의.md에서 옵니다.
const $ = (s) => document.querySelector(s);
const TXT = JSON.parse($('#page-text').textContent);
const form = $('#cform'), out = $('#cout'), send = $('#csend'), copy = $('#ccopy');
let mail = !TXT.url && !TXT.db;

// 같은 기기에서는 30분에 한 번만 보냅니다. 로그인하지 않는 양식이라 사람이 아니라 기기로 구분합니다.
// 여러 기기로 한꺼번에 보내는 것은 firebase/firestore.rules가 전체에서 20초에 하나로 막습니다.
const WAIT = 30 * 60e3, KEY = 'yeeul-contact';
const last = (v) => { try { if (v) localStorage.setItem(KEY, v); return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
const clock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });
// 기다려야 하면 보내기 단추를 잠그고 언제 풀리는지 알립니다. 쓰던 내용은 그대로 둡니다.
function hold() {
  const left = Math.min(last() + WAIT - Date.now(), WAIT);
  if (mail || left <= 0) return false;
  send.disabled = true;
  out.textContent = `${TXT.wait} ${clock.format(Date.now() + left)}`;
  setTimeout(() => { if (hold()) return; send.disabled = false; out.textContent = ''; }, left + 500);
  return true;
}

const read = () => Object.fromEntries(['name', 'company', 'email', 'tel', 'type', 'message', 'website'].map((k) => [k, form.elements[k].value.trim()]));
const subject = (v) => `[협업메일] ${v.company || v.name}에서 협업 메일이 왔습니다`;
const body = (v) => [
  `회사·단체: ${v.company || '-'}`, `이름: ${v.name}`, `이메일: ${v.email}`, `전화번호: ${v.tel || '-'}`, `문의 종류: ${v.type || '-'}`, '', v.message.replace(/\r?\n/g, '\r\n'),
].join('\r\n');

// 관리자만 읽을 수 있는 곳에 저장합니다. 막는 규칙은 firebase/firestore.rules에 있습니다.
async function save({ website, ...v }) {
  if (website) return true; // 사람에게 보이지 않는 칸을 채운 자동 프로그램
  const { firestore } = await import('./design.js');
  const base = firestore(TXT.db), root = base.slice(base.indexOf('projects/'));
  const id = [...crypto.getRandomValues(new Uint8Array(20))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  const time = (fieldPath) => [{ fieldPath, setToServerValue: 'REQUEST_TIME' }];
  const fields = Object.fromEntries(Object.entries({ ...v, state: 'new' }).map(([k, stringValue]) => [k, { stringValue }]));
  const res = await fetch(`${base}:commit?key=${TXT.db.apiKey}`, { method: 'POST', body: JSON.stringify({ writes: [
    { update: { name: `${root}/contacts/${id}`, fields }, updateTransforms: time('createdAt'), currentDocument: { exists: false } },
    { update: { name: `${root}/gate/contact`, fields: {} }, updateTransforms: time('at') },
  ] }), signal: AbortSignal.timeout(30000) });
  return res.ok;
}

async function post(v) {
  // text/plain으로 보내야 다른 주소로 보낼 때 필요한 사전 확인 없이 바로 전달됩니다. Apps Script는 그 확인에 답하지 못합니다.
  const res = await fetch(TXT.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...v, agree: $('#cagree').checked }), signal: AbortSignal.timeout(30000) });
  return res.ok && (await res.json()).ok === true;
}

function useMail() {
  mail = true;
  send.textContent = TXT.mailButton;
  copy.hidden = false;
}

form.onsubmit = async (e) => {
  e.preventDefault();
  const v = read();
  if (mail) {
    location.href = `mailto:${TXT.mail}?subject=${encodeURIComponent(subject(v))}&body=${encodeURIComponent(body(v))}`;
    out.textContent = TXT.opened;
    return;
  }
  if (hold()) return; // 다른 탭에서 방금 보냈을 때
  send.disabled = true;
  out.textContent = TXT.sending;
  // 한쪽만 되어도 문의는 전달됩니다.
  const ok = (await Promise.all([TXT.db && save(v), TXT.url && post(v)].map((x) => Promise.resolve(x).catch(() => false)))).some(Boolean);
  send.disabled = false;
  if (ok) {
    last(Date.now());
    form.reset();
    form.hidden = true;
    out.textContent = TXT.sent;
    out.focus();
  } else {
    useMail();
    out.textContent = TXT.failed;
  }
};

copy.onclick = async () => {
  if (!form.reportValidity()) return;
  const v = read(), text = `받는 사람: ${TXT.mail}\r\n제목: ${subject(v)}\r\n\r\n${body(v)}`;
  try { await navigator.clipboard.writeText(text); out.textContent = TXT.copied; } catch { out.textContent = text; }
};

if (mail) useMail(); else hold();
