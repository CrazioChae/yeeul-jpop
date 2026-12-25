// 관리자 페이지 저장소(Firebase). 볼 수 있는 사람은 firebase/firestore.rules가 정합니다.
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

import { dayNo } from './design.js';

export async function connect(config, onUser) {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map((x) => import(`${CDN}${x}.js`)));
  const { emulator, ...keys } = config;
  const app = initializeApp(keys);
  const auth = A.getAuth(app), db = F.getFirestore(app);
  if (emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.languageCode = 'ko';
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const col = F.collection(db, 'contacts'), ref = (id) => F.doc(db, 'contacts', id), design = F.doc(db, 'settings', 'design');
  const PAGE = 30, YEAR = 365 * 864e5;
  const old = () => F.query(col, F.where('doneAt', '<', F.Timestamp.fromMillis(Date.now() - YEAR)), F.limit(100));

  // 처리방침에 적은 대로 7일이 지난 탈퇴 기록을 지웁니다.
  const clean = async () => { const b = F.writeBatch(db); (await F.getDocs(F.query(F.collection(db, 'left'), F.where('at', '<', F.Timestamp.fromMillis(Date.now() - 7 * 864e5)), F.limit(100)))).forEach((d) => b.delete(d.ref)); await b.commit(); };

  A.onAuthStateChanged(auth, async (u) => {
    if (!u) return onUser({ state: 'out' });
    try {
      const ok = (await F.getDoc(F.doc(db, 'admins', u.uid))).exists();
      if (ok) clean().catch(() => {});
      onUser({ state: ok ? 'in' : 'denied', email: u.email, uid: u.uid });
    } catch { onUser({ state: 'error' }); }
  });
  return {
    login: () => A.signInWithPopup(auth, provider),
    logout: () => A.signOut(auth),
    visits: async () => (await F.getDocFromServer(F.doc(db, 'visits', dayNo()))).data()?.n ?? 0,
    async contacts(after) {
      const { docs } = await F.getDocs(F.query(col, F.orderBy('createdAt', 'desc'), ...(after ? [F.startAfter(after)] : []), F.limit(PAGE)));
      return { items: docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })), next: docs.length === PAGE ? docs.at(-1) : null };
    },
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
    mark: (id, state) => F.updateDoc(ref(id), { state, doneAt: state === 'done' ? F.serverTimestamp() : F.deleteField() }),
    remove: (id) => F.deleteDoc(ref(id)),
    old: async () => (await F.getDocs(old())).size,
    async clearOld() { const b = F.writeBatch(db); (await F.getDocs(old())).forEach((d) => b.delete(d.ref)); await b.commit(); },
    async design() { const d = (await F.getDocFromServer(design)).data(); return { now: d && JSON.parse(d.json), prev: d?.prev ? JSON.parse(d.prev) : null }; },
    saveDesign: (now, prev) => F.setDoc(design, { json: JSON.stringify(now), prev: JSON.stringify(prev), at: F.serverTimestamp() }),
  };
}
