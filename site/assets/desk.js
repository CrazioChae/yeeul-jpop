// 소식 초안을 만드는 PC와 주고받는 것. 관리자 페이지(admin.js)와 내 정보의 관리자 설정(me-admin.js)이 함께 씁니다. 권한은 firebase/firestore.rules가 정합니다.
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
const hex = (b) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('');

// 브라우저 주소를 초안을 만드는 PC만 풀 수 있게 잠급니다. scripts/push.mjs의 unlock과 같은 방법이어야 합니다.
export async function lock(key, value) {
  const k = await crypto.subtle.importKey('raw', await sha(`push|${key}`), 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(value))));
  return text([...iv, ...box]);
}

const SILENT = 12 * 6e4; // PC는 5분마다 상태를 적습니다. firestore.rules의 newsAsk와 같아야 합니다.
export function desk(F, db) {
  const ref = (id) => F.doc(db, 'settings', id), at = (d, k) => d.data()?.[k]?.toMillis() ?? 0;
  const idOf = async (sub) => hex(await sha(sub.endpoint)).slice(0, 32);
  return {
    // state: ready 요청 가능, asked 요청함, busy 만드는 중, off PC에서 꺼 둠, gone PC가 응답하지 않음
    async pc() {
      const [s, a] = await Promise.all([F.getDocFromServer(ref('newsState')), F.getDocFromServer(ref('newsAsk'))]);
      const x = s.data();
      if (!x) return { state: 'gone' };
      const state = Date.now() - at(s, 'at') > SILENT ? 'gone' : x.state === 'ready' && at(a, 'at') > at(s, 'ask') ? 'asked' : x.state;
      return { state, n: x.n, doneAt: at(s, 'doneAt') ? x.doneAt.toDate() : null, pub: x.pub };
    },
    ask: () => F.setDoc(ref('newsAsk'), { at: F.serverTimestamp() }),
    async savePush(sub) {
      const key = (await F.getDocFromServer(ref('news'))).data()?.key;
      if (!key) throw new Error('noNewsKey');
      const { endpoint, keys } = sub.toJSON();
      await F.setDoc(F.doc(db, 'pushes', await idOf(sub)), { box: await lock(key, { endpoint, keys }), at: F.serverTimestamp() });
    },
    dropPush: async (sub) => F.deleteDoc(F.doc(db, 'pushes', await idOf(sub))),
  };
}
export { bytes };
