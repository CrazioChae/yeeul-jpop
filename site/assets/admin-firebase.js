// 관리자 페이지 저장소(Firebase). 볼 수 있는 사람은 firebase/firestore.rules가 정합니다.
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

import { mergePost, sanitizePosts } from './yt-post.js';

export async function connect(config, onUser) {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map((x) => import(`${CDN}${x}.js`)));
  const { emulator, ...keys } = config;
  const app = initializeApp(keys);
  const auth = A.getAuth(app), db = F.getFirestore(app);
  if (emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.languageCode = 'ko';
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const col = F.collection(db, 'contacts'), ref = (id) => F.doc(db, 'contacts', id), design = F.doc(db, 'settings', 'design'), youtube = F.doc(db, 'settings', 'youtube');
  const posts = (snap) => sanitizePosts(JSON.parse(snap.data()?.json ?? '[]'));
  const PAGE = 30, YEAR = 365 * 864e5;
  const old = () => F.query(col, F.where('doneAt', '<', F.Timestamp.fromMillis(Date.now() - YEAR)), F.limit(100));

  A.onAuthStateChanged(auth, async (u) => {
    if (!u) return onUser({ state: 'out' });
    try {
      const ok = (await F.getDoc(F.doc(db, 'admins', u.uid))).exists();
      onUser({ state: ok ? 'in' : 'denied', email: u.email, uid: u.uid });
    } catch { onUser({ state: 'error' }); }
  });
  return {
    login: () => A.signInWithPopup(auth, provider),
    logout: () => A.signOut(auth),
    async contacts(after) {
      const { docs } = await F.getDocs(F.query(col, F.orderBy('createdAt', 'desc'), ...(after ? [F.startAfter(after)] : []), F.limit(PAGE)));
      return { items: docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })), next: docs.length === PAGE ? docs.at(-1) : null };
    },
    mark: (id, state) => F.updateDoc(ref(id), { state, doneAt: state === 'done' ? F.serverTimestamp() : F.deleteField() }),
    remove: (id) => F.deleteDoc(ref(id)),
    old: async () => (await F.getDocs(old())).size,
    async clearOld() { const b = F.writeBatch(db); (await F.getDocs(old())).forEach((d) => b.delete(d.ref)); await b.commit(); },
    youtube: async () => posts(await F.getDocFromServer(youtube)),
    // 두 사람이 함께 고쳐도 서로 지우지 않게 최신 목록을 읽고 저장합니다.
    savePost: (x, drop) => F.runTransaction(db, async (tx) => { const next = mergePost(posts(await tx.get(youtube)), x, drop); tx.set(youtube, { json: JSON.stringify(next), at: F.serverTimestamp() }); return next; }),
    async design() { const d = (await F.getDocFromServer(design)).data(); return { now: d && JSON.parse(d.json), prev: d?.prev ? JSON.parse(d.prev) : null }; },
    saveDesign: (now, prev) => F.setDoc(design, { json: JSON.stringify(now), prev: JSON.stringify(prev), at: F.serverTimestamp() }),
  };
}
