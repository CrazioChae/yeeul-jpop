// 로그인하지 않고 관리자에게 보내는 양식(협업 문의, 제보)을 저장합니다. 막는 규칙은 firebase/firestore.rules에 있습니다.
import { dayNo, firestore } from './design.js';
import { nth } from './limit.js';
// col에 새 문서를 만들고, gate에 보낸 때와 문서 번호, 오늘 몇 번째인지를 적어 전체에서 20초에 하나, 하루 100개만 받게 합니다.
export async function sendForm(config, col, gate, values) {
  const base = firestore(config), root = base.slice(base.indexOf('projects/'));
  const id = [...crypto.getRandomValues(new Uint8Array(20))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  const time = (fieldPath) => [{ fieldPath, setToServerValue: 'REQUEST_TIME' }];
  const fields = Object.fromEntries(Object.entries({ ...values, state: 'new' }).map(([k, stringValue]) => [k, { stringValue }]));
  // gate를 읽을 수 없으면(403) 새 규칙을 올리기 전이므로 예전처럼 때만 적습니다.
  const was = await fetch(`${base}/gate/${gate}?key=${config.apiKey}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!was.ok && was.status !== 403 && was.status !== 404) return false;
  const x = was.ok ? (await was.json()).fields : {}, day = Number(dayNo());
  const n = nth({ day: Number(x.day?.integerValue), n: Number(x.n?.integerValue) }, day, 'day', 'n');
  const mark = was.status === 403 ? {} : { id: { stringValue: id }, day: { integerValue: String(day) }, n: { integerValue: String(n) } };
  const res = await fetch(`${base}:commit?key=${config.apiKey}`, { method: 'POST', body: JSON.stringify({ writes: [
    { update: { name: `${root}/${col}/${id}`, fields }, updateTransforms: time('createdAt'), currentDocument: { exists: false } },
    { update: { name: `${root}/gate/${gate}`, fields: mark }, updateTransforms: time('at') },
  ] }), signal: AbortSignal.timeout(30000) });
  return res.ok;
}
