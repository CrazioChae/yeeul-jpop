// 게시판 저장소(Firebase). 이용자가 동의 칸을 누르거나 전에 로그인한 적이 있을 때만 불러옵니다.
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

export async function connect(config, onUser) {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map((x) => import(`${CDN}${x}.js`)));
  const { emulator, ...keys } = config;
  const app = initializeApp(keys);
  const auth = A.getAuth(app), db = F.getFirestore(app);
  if (emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.languageCode = 'ko';
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const PAGE = 20;
  let me = null; // { uid, name, admin }
  const ref = (col, id) => F.doc(db, col, id);
  const own = () => auth.currentUser.uid;
  const now = F.serverTimestamp;
  const rand = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  const item = (col) => (d) => ({ id: d.id, col, ...d.data(), at: d.data().createdAt?.toDate() ?? new Date() });
  const rows = async (col, ...where) => (await F.getDocs(F.query(F.collection(db, col), ...where))).docs.map(item(col));
  const wipe = async (col, ...where) => {
    for (;;) {
      const { docs } = await F.getDocs(F.query(F.collection(db, col), ...where, F.limit(10)));
      if (!docs.length) return;
      const batch = F.writeBatch(db);
      docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  };

  A.onAuthStateChanged(auth, async (u) => {
    me = null;
    if (!u) return onUser({ state: 'out' });
    try {
      const [user, ban, admin] = await Promise.all([F.getDoc(ref('users', u.uid)), F.getDoc(ref('bans', u.uid)), F.getDoc(ref('admins', u.uid))]);
      if (user.exists()) me = { uid: u.uid, name: user.data().name, admin: admin.exists() };
      onUser(ban.exists() ? { state: 'banned' } : me ? { state: 'in', me } : { state: 'new' });
    } catch { onUser({ state: 'error' }); }
  });

  return {
    login: () => A.signInWithPopup(auth, provider),
    logout: () => A.signOut(auth),
    async join(name) {
      await F.setDoc(ref('users', own()), { name, joinedAt: now(), lastAt: now() });
      me = { uid: own(), name, admin: (await F.getDoc(ref('admins', own()))).exists() };
      onUser({ state: 'in', me });
    },
    async list(after) {
      const got = await rows('posts', F.where('hidden', '==', false), F.orderBy(F.documentId()), ...(after ? [F.startAfter(after)] : []), F.limit(PAGE));
      return { items: got, more: got.length === PAGE };
    },
    comments: (parent) => rows('comments', F.where('parent', '==', parent), F.where('hidden', '==', false), F.limit(100)),
    hidden: async () => [...await rows('posts', F.where('hidden', '==', true), F.limit(50)), ...await rows('comments', F.where('hidden', '==', true), F.limit(50))],
    async add({ parent, title, body }) {
      const col = parent ? 'comments' : 'posts', t = Date.now();
      const id = `${String(parent ? t : 9999999999999 - t).padStart(13, '0')}${rand()}`;
      const batch = F.writeBatch(db);
      batch.set(ref(col, id), { uid: me.uid, name: me.name, staff: me.admin, ...(parent ? { parent } : { title }), body, createdAt: now(), hidden: false, reports: 0 });
      batch.update(ref('users', me.uid), { lastAt: now() });
      await batch.commit();
    },
    async remove(x) {
      if (x.col === 'posts') {
        await wipe('comments', F.where('parent', '==', x.id), ...(me.admin ? [] : [F.where('hidden', '==', false)]));
      }
      await F.deleteDoc(ref(x.col, x.id));
    },
    async report(x) {
      const batch = F.writeBatch(db);
      batch.set(ref('reports', `${x.col}_${x.id}_${me.uid}`), { col: x.col, target: x.id, uid: me.uid, createdAt: now() });
      const n = (await F.getDocFromServer(ref(x.col, x.id))).data().reports + 1;
      batch.update(ref(x.col, x.id), { reports: n, hidden: n >= 3 && !x.staff });
      await batch.commit();
    },
    restore: (x) => F.updateDoc(ref(x.col, x.id), { hidden: false, reports: 0 }),
    ban: (uid) => F.setDoc(ref('bans', uid), { at: now() }),
    async leave() {
      // 최근에 로그인한 상태여야 계정을 지울 수 있어 한 번 더 확인합니다.
      await A.reauthenticateWithPopup(auth.currentUser, provider);
      const mine = F.where('uid', '==', own());
      await wipe('comments', mine);
      await wipe('posts', mine);
      await F.deleteDoc(ref('users', own()));
      await A.deleteUser(auth.currentUser);
    },
  };
}
