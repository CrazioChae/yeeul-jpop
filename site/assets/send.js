// 로그인하지 않고 관리자에게 보내는 양식(협업 문의, 제보)을 저장합니다. 막는 규칙은 firebase/firestore.rules에 있습니다.
import { firestore } from './design.js';
// col에 새 문서를 만들고, gate에 보낸 때를 적어 전체에서 20초에 하나만 받게 합니다.
export async function sendForm(config, col, gate, values) {
  const base = firestore(config), root = base.slice(base.indexOf('projects/'));
  const id = [...crypto.getRandomValues(new Uint8Array(20))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  const time = (fieldPath) => [{ fieldPath, setToServerValue: 'REQUEST_TIME' }];
  const fields = Object.fromEntries(Object.entries({ ...values, state: 'new' }).map(([k, stringValue]) => [k, { stringValue }]));
  const res = await fetch(`${base}:commit?key=${config.apiKey}`, { method: 'POST', body: JSON.stringify({ writes: [
    { update: { name: `${root}/${col}/${id}`, fields }, updateTransforms: time('createdAt'), currentDocument: { exists: false } },
    { update: { name: `${root}/gate/${gate}`, fields: {} }, updateTransforms: time('at') },
  ] }), signal: AbortSignal.timeout(30000) });
  return res.ok;
}
