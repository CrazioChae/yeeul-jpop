// 관리자 페이지 저장소(Firebase). 볼 수 있는 사람은 firebase/firestore.rules가 정합니다.
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

import { desk } from './desk.js';
import { dayNo } from './design.js';
import { limits } from './limit.js';
import { sweeper } from './sweep.js';

export async function connect(config, onUser) {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map((x) => import(`${CDN}${x}.js`)));
  const { emulator, ...keys } = config;
  const app = initializeApp(keys);
  const auth = A.getAuth(app), db = F.getFirestore(app);
  if (emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.languageCode = 'ko';
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const design = F.doc(db, 'settings', 'design'), guard = F.doc(db, 'settings', 'guard');
  const PAGE = 30, YEAR = 365 * 864e5;
  // 받은 글: 협업 문의(contacts)와 제보(tips)
  const inbox = (name) => {
    const col = F.collection(db, name), ref = (id) => F.doc(db, name, id);
    const old = () => F.query(col, F.where('doneAt', '<', F.Timestamp.fromMillis(Date.now() - YEAR)), F.limit(100));
    return {
      async list(after) {
        const { docs } = await F.getDocs(F.query(col, F.orderBy('createdAt', 'desc'), ...(after ? [F.startAfter(after)] : []), F.limit(PAGE)));
        return { items: docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })), next: docs.length === PAGE ? docs.at(-1) : null };
      },
      fresh: async () => (await F.getDocs(F.query(col, F.where('state', '==', 'new'), F.limit(100)))).size,
      mark: (id, state) => F.updateDoc(ref(id), { state, doneAt: state === 'done' ? F.serverTimestamp() : F.deleteField() }),
      remove: (id) => F.deleteDoc(ref(id)),
      old: async () => (await F.getDocs(old())).size,
      async clearOld() { const b = F.writeBatch(db); (await F.getDocs(old())).forEach((d) => b.delete(d.ref)); await b.commit(); },
    };
  };

  // 처리방침에 적은 대로 7일이 지난 탈퇴 기록(left)과 가입 기록(joins), 하루가 지난 문의 횟수 기록(gate)을 지웁니다.
  const clean = async (col, days) => { const b = F.writeBatch(db); (await F.getDocs(F.query(F.collection(db, col), F.where('at', '<', F.Timestamp.fromMillis(Date.now() - days * 864e5)), F.limit(100)))).forEach((d) => b.delete(d.ref)); await b.commit(); };

  // 예약한 소식. 정한 시각이 지난 것은 보이게 하고, 남은 것을 먼저 올라갈 것부터 돌려줍니다. 보통은 자동 실행(scripts/board.mjs)이 먼저 보이게 합니다.
  const booked = async () => {
    const posts = F.collection(db, 'posts'), read = async (...q) => (await F.getDocs(F.query(posts, ...q, F.limit(100)))).docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })), late = (x) => x.at <= new Date();
    // 글 번호가 최신순이라 거꾸로 읽으면 먼저 올라갈 것부터 나옵니다. 뒤의 것은 숨겨 두지 않던 예전 방식의 예약입니다. 31일 안에 모두 올라가므로 2027년 2월부터는 빼도 됩니다.
    const [xs, before] = await Promise.all([read(F.where('booked', '==', true), F.orderBy(F.documentId(), 'desc')), read(F.where('hidden', '==', false), F.where('board', '==', 'news'), F.orderBy(F.documentId()), F.endAt(String(9999999999999 - Date.now()).padStart(13, '0')))]);
    // 보이게 하지 못한 것은 목록에 남깁니다. 자동 실행이 먼저 했으면 뺍니다.
    const up = await Promise.all(xs.filter(late).map(async ({ id }) => { const ref = F.doc(db, 'posts', id); return [id, await F.updateDoc(ref, { hidden: false, booked: F.deleteField() }).then(() => true, async () => !(await F.getDoc(ref)).data()?.booked)]; })), done = new Set(up.filter(([, ok]) => ok).map(([id]) => id));
    return [...xs.filter((x) => !done.has(x.id)), ...before.filter((x) => !late(x))].sort((x, y) => x.at - y.at);
  };

  // 그때(at) 쓴 글. 지웠거나 같은 번호로 다시 쓴 글이면 null입니다.
  const written = async (id, at) => { const d = await F.getDoc(F.doc(db, 'posts', id)), x = d.exists() && { id, ...d.data(), at: d.data().createdAt.toDate() }; return x && x.at.getTime() === new Date(at).getTime() ? x : null; };

  A.onAuthStateChanged(auth, async (u) => {
    if (!u) return onUser({ state: 'out' });
    try {
      const ok = (await F.getDoc(F.doc(db, 'admins', u.uid))).exists();
      if (ok) { for (const [col, days] of [['left', 7], ['joins', 7], ['gate', 1]]) clean(col, days).catch(() => {}); booked().catch(() => {}); }
      onUser({ state: ok ? 'in' : 'denied', email: u.email, uid: u.uid });
    } catch { onUser({ state: 'error' }); }
  });
  return {
    login: () => A.signInWithPopup(auth, provider),
    logout: () => A.signOut(auth),
    // 오늘까지 30일의 방문자 수. 그날 기록이 없으면 null입니다.
    visits: () => Promise.all([...Array(30)].map(async (_, i) => {
      const day = Number(dayNo()) - 29 + i;
      return { day, n: (await F.getDocFromServer(F.doc(db, 'visits', String(day)))).data()?.n ?? null };
    })),
    contacts: inbox('contacts'),
    tips: inbox('tips'),
    // 신고된 글과 댓글. 신고가 많은 것부터 보입니다.
    flagged: async () => (await Promise.all(['posts', 'comments'].map((name) => F.getDocs(F.query(F.collection(db, name), F.where('reports', '>', 0), F.orderBy('reports', 'desc'), F.limit(50))))))
      .flatMap(({ docs }, i) => docs.map((d) => ({ id: d.id, col: ['posts', 'comments'][i], ...d.data(), at: d.data().createdAt.toDate() }))).sort((a, b) => b.reports - a.reports || b.at - a.at),
    // 신고를 지우고 다시 보이게 하거나, 바로 숨깁니다.
    clearFlag: (x) => F.updateDoc(F.doc(db, x.col, x.id), { hidden: false, reports: 0, valid: 0 }), // board-firebase.js의 restore와 같습니다.
    hide: (x) => F.updateDoc(F.doc(db, x.col, x.id), { hidden: true }),
    // 이용 제한 목록. 기간이 지난 기록은 이때 지웁니다.
    async bans() {
      const list = [];
      for (let last; ;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'bans'), F.orderBy('at', 'desc'), ...(last ? [F.startAfter(last)] : []), F.limit(100)));
        list.push(...docs.map((d) => { const x = d.data(); return { key: d.id, name: x.name ?? '', at: x.at.toDate(), until: x.until?.toDate() ?? null, appeal: x.appeal ?? '', appealAt: x.appealAt?.toDate() }; }));
        if (docs.length < 100) break;
        last = docs.at(-1);
      }
      const over = (x) => x.until && x.until < new Date();
      await Promise.all(list.filter(over).map((x) => F.deleteDoc(F.doc(db, 'bans', x.key))));
      return list.filter((x) => !over(x));
    },
    // 최근 7일 안에 탈퇴한 사람. 다시 가입하지 못하게 블랙(영구 제한)으로 등록할 수 있습니다.
    lefts: async () => (await F.getDocs(F.query(F.collection(db, 'left'), F.where('at', '>', F.Timestamp.fromMillis(Date.now() - 7 * 864e5)), F.orderBy('at', 'desc'), F.limit(100)))).docs.map((d) => ({ key: d.id, name: d.data().name ?? '', at: d.data().at.toDate() })),
    black: (x) => F.setDoc(F.doc(db, 'bans', x.key), { at: F.serverTimestamp(), name: x.name }),
    unban: (key) => F.deleteDoc(F.doc(db, 'bans', key)),
    // 제한한 사람의 글과 댓글을 모두 지웁니다. 제한 기록에는 계정 번호가 없어 회원 기록에서 찾습니다. 탈퇴했으면 글도 이미 지워져 있습니다.
    async sweep(key) { for (const d of (await F.getDocs(F.query(F.collection(db, 'users'), F.where('key', '==', key), F.limit(10)))).docs) await sweeper(F, db).member(d.id); },
    // 긴급 잠금: 잠근 때를 돌려줍니다. 잠그지 않았으면 null입니다.
    locked: async () => (await F.getDocFromServer(guard)).data()?.at.toDate() ?? null,
    lock: () => F.setDoc(guard, { at: F.serverTimestamp() }),
    unlock: () => F.deleteDoc(guard),
    // 아티스트 소식 초안. 새것부터 보입니다.
    drafts: async () => (await F.getDocs(F.query(F.collection(db, 'drafts'), F.where('state', '==', 'new'), F.limit(100)))).docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })).sort((a, b) => b.at - a.at),
    desk: desk(F, db),
    // 소식을 게시판에 올립니다. draft가 없으면 직접 쓴 소식입니다. 글의 모양은 board-firebase.js의 add와 같아야 합니다.
    // when이 있으면 예약입니다. 글 번호와 쓴 시각을 그때로 적고 숨겨 둡니다.
    async publish({ title, body, tag, sources, cover }, draft, when) {
      const uid = auth.currentUser.uid, user = await F.getDoc(F.doc(db, 'users', uid)), now = F.serverTimestamp();
      if (!user.exists()) throw new Error('noName');
      const id = `${String(9999999999999 - (when ?? Date.now())).padStart(13, '0')}${[...crypto.getRandomValues(new Uint8Array(8))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('')}`;
      const stamp = await limits(F, db).write(uid, `posts_${id}`, true), batch = F.writeBatch(db);
      batch.set(F.doc(db, 'posts', id), { uid, name: user.data().name, staff: true, board: 'news', title, tag, body, sources, ...(cover && { cover }), createdAt: when ? F.Timestamp.fromMillis(when) : now, hidden: !!when, ...(when && { booked: true }), reports: 0 });
      batch.update(user.ref, stamp);
      if (draft?.id) batch.update(F.doc(db, 'drafts', draft.id), { state: 'posted', doneAt: now, ...(when && { post: id }) });
      await batch.commit();
    },
    booked,
    // 볼 수 없는 사진이 있는 글. 홈페이지 파일을 만들 때 찾아 둔 목록에서 아직 있는 글만 봅니다.
    async badPhotos() {
      const res = await fetch('data/board/bad.json', { cache: 'no-store' });
      const ids = res.ok ? (await res.json()).slice(0, 50) : [];
      return (await Promise.all(ids.map(([id, at]) => written(id, at)))).filter(Boolean);
    },
    removePost: async (x) => { if (await written(x.id, x.at)) await sweeper(F, db).post(x.id); },
    // 예약을 취소하고 다시 검수할 수 있게 초안으로 돌려놓습니다. 직접 쓴 소식은 초안이 없어 화면에만 남습니다.
    async unbook(x) {
      const [draft] = (await F.getDocs(F.query(F.collection(db, 'drafts'), F.where('post', '==', x.id), F.limit(1)))).docs, batch = F.writeBatch(db);
      batch.delete(F.doc(db, 'posts', x.id));
      const back = { title: x.title, body: x.body, tag: x.tag, sources: x.sources, cover: x.cover ?? null };
      if (draft) batch.update(draft.ref, { ...back, cover: x.cover ?? F.deleteField(), state: 'new', doneAt: F.deleteField(), post: F.deleteField() });
      await batch.commit();
      return draft ? { id: draft.id, ...draft.data(), ...back, at: draft.data().createdAt.toDate() } : back;
    },
    dropDraft: (x) => F.updateDoc(F.doc(db, 'drafts', x.id), { state: 'dropped', doneAt: F.serverTimestamp() }),
    // 초안 자동화 열쇠
    async newsKey() { const d = (await F.getDocFromServer(F.doc(db, 'settings', 'news'))).data(); return d ? { key: d.key, at: d.at.toDate() } : null; },
    async makeNewsKey() { const key = [...crypto.getRandomValues(new Uint8Array(32))].map((n) => n.toString(16).padStart(2, '0')).join(''); await F.setDoc(F.doc(db, 'settings', 'news'), { key, at: F.serverTimestamp() }); },
    async design() { const d = (await F.getDocFromServer(design)).data(); return { now: d && JSON.parse(d.json), prev: d?.prev ? JSON.parse(d.prev) : null }; },
    saveDesign: (now, prev) => F.setDoc(design, { json: JSON.stringify(now), prev: JSON.stringify(prev), at: F.serverTimestamp() }),
  };
}
