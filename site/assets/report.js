// 제보하기 화면(report.html). 로그인한 사람은 하루에 한 번 관리자 페이지로 보내고, 그 밖에는 메일 앱을 엽니다.
import { plain } from './letters.js';
import { noteFor, sender, sendForm, stateOf } from './send.js';
import { toast } from './ui.js';
const $ = (s) => document.querySelector(s);
// 화면에 나오는 글은 문구/*.md에서 옵니다. 여기서 고쳐도 바뀌지 않습니다.
const TXT = JSON.parse($('#page-text')?.textContent ?? '{}');
const MAIL = TXT.mail ?? 'jpopyeeul@gmail.com';

const rform = $('#rform');
const topicValue = () => $('#rtopic').value || '일반 제보';
const subject = () => `[제보 - ${topicValue()}] 제이팝듣는예을이`;
const body = () => [
  `제보 주제: ${topicValue()}`,
  $('#rlink').value.trim() ? `관련 주소: ${$('#rlink').value.trim()}` : null,
  `내용:\r\n${plain($('#rnote').value)}`,
].filter(Boolean).join('\r\n');

const out = $('#rout'), send = $('#rsend'), rcopy = $('#rcopy');
let mail = false;
const note = noteFor(rform, TXT);
const draw = (state) => {
  mail = !['form', 'wait'].includes(state);
  send.disabled = state === 'wait';
  send.textContent = mail ? TXT.mailButton : TXT.sendButton;
  rcopy.hidden = !mail;
  note(state);
};
if (TXT.db) sender('tip', draw); else draw('mail');
rform.onsubmit = async (e) => {
  e.preventDefault();
  const text = plain($('#rnote').value);
  if (!text) return;
  if (mail) {
    location.href = `mailto:${MAIL}?subject=${encodeURIComponent(subject())}&body=${encodeURIComponent(body())}`;
    toast(TXT.opened);
    return;
  }
  if (send.disabled) return;
  send.disabled = true;
  const ok = await sendForm('tip', { topic: topicValue(), link: $('#rlink').value.trim(), note: text }).then(() => true, () => false), state = await stateOf('tip');
  draw(ok || state === 'sent' ? state : 'fail');
  if (ok) { rform.reset(); syncPicks(); toast(TXT.sent); } else toast(state === 'sent' ? TXT.already : TXT.failed, { err: true }); // 다른 탭에서 이미 보냈으면 그렇다고 알립니다.
};
rcopy.onclick = async () => {
  if (!rform.reportValidity()) return;
  const text = `받는 사람: ${MAIL}\r\n제목: ${subject()}\r\n\r\n${body()}`;
  try { await navigator.clipboard.writeText(text); toast(TXT.copied); } catch { out.textContent = text; }
};

const picks = [...document.querySelectorAll('[data-pick]')];
const syncPicks = () => {
  picks.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === $('#rtopic').value)));
};
// report.html?topic=2로 들어오면 두 번째 주제를 미리 고릅니다.
const topicNo = Number(new URLSearchParams(location.search).get('topic'));
if ($('#rtopic').options[topicNo]) $('#rtopic').selectedIndex = topicNo;
syncPicks();
$('#rtopic').addEventListener('change', syncPicks);

picks.forEach((btn) => {
  btn.addEventListener('click', () => {
    $('#rtopic').value = btn.dataset.pick;
    syncPicks();
    $('#rnote').focus({ preventScroll: true });
  });
});
