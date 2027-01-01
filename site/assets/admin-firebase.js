// 관리자 페이지 저장소(Firebase). 볼 수 있는 사람은 firebase/firestore.rules가 정합니다.
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

import { desk } from './desk.js';
import { dayNo } from './design.js';
import { limits } from './limit.js';
import { NOW, line } from './spare.js';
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

  // 처리방침에 적은 대로 30일이 지난 탈퇴 기록(left)과 7일이 지난 가입 기록(joins), 하루가 지난 문의 횟수 기록(gate), 90일이 지난 신고 기록(reports)을 지웁니다.
  const clean = async (col, days, field = 'at') => { const b = F.writeBatch(db); (await F.getDocs(F.query(F.collection(db, col), F.where(field, '<', F.Timestamp.fromMillis(Date.now() - days * 864e5)), F.limit(100)))).forEach((d) => b.delete(d.ref)); await b.commit(); };
  // 계정 번호(uid)가 없는 탈퇴 기록은 7일만 보관한다고 알리던 때의 것이라 7일 뒤에 지웁니다. 2027년 1월 10일부터는 모두 30일이므로 이 줄을 빼도 됩니다.
  const cleanOld = async () => { const b = F.writeBatch(db); (await F.getDocs(F.query(F.collection(db, 'left'), F.where('at', '<', F.Timestamp.fromMillis(Date.now() - 7 * 864e5)), F.limit(100)))).docs.filter((d) => !d.data().uid).forEach((d) => b.delete(d.ref)); await b.commit(); };

  // 예약한 소식. 정한 시각이 지난 것은 보이게 하고, 남은 것을 먼저 올라갈 것부터 돌려줍니다. 보통은 자동 실행(scripts/board.mjs)이 먼저 보이게 합니다.
  const booked = async () => {
    const posts = F.collection(db, 'posts'), read = async (...q) => (await F.getDocs(F.query(posts, ...q, F.limit(100)))).docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })), late = (x) => x.at <= new Date();
    // 글 번호가 최신순이라 거꾸로 읽으면 먼저 올라갈 것부터 나옵니다. 뒤의 것은 숨겨 두지 않던 예전 방식의 예약입니다. 31일 안에 모두 올라가므로 2027년 2월부터는 빼도 됩니다.
    const [xs, before] = await Promise.all([read(F.where('booked', '==', true), F.orderBy(F.documentId(), 'desc')), read(F.where('hidden', '==', false), F.where('board', '==', 'news'), F.orderBy(F.documentId()), F.endAt(String(9999999999999 - Date.now()).padStart(13, '0')))]);
    // 보이게 하지 못한 것은 목록에 남깁니다. 자동 실행이 먼저 했으면 뺍니다.
    const up = await Promise.all(xs.filter(late).map(async ({ id }) => { const ref = F.doc(db, 'posts', id); return [id, await F.updateDoc(ref, { hidden: false, booked: F.deleteField() }).then(() => true, async () => !(await F.getDoc(ref)).data()?.booked)]; })), done = new Set(up.filter(([, ok]) => ok).map(([id]) => id));
    return [...xs.filter((x) => !done.has(x.id)), ...before.filter((x) => !late(x))].sort((x, y) => x.at - y.at);
  };

  // 비상 통로(spare.js). 저장소가 쉴 때 비상 숨김과 잠금에 쓰고, 평소에는 잠금과 이용 제한을 똑같이 맞춰 둡니다.
  const spare = config.databaseURL ? line(config.databaseURL, () => auth.currentUser?.getIdToken()) : null;
  const quiet = (job) => job?.catch((e) => console.warn(e.message));
  const spareLock = async () => { const at = await spare('GET', 'lock'); return at ? new Date(at) : null; };
  // 비상 통로의 이용 제한을 지금 목록(list)과 맞춥니다. 거기에는 계정 번호로 적어야 해서 회원 기록에서 찾습니다. 탈퇴한 사람은 없습니다.
  const mirror = async (list) => {
    const has = await spare('GET', 'stop') ?? {}, want = new Map(list.map((x) => [x.key, x.until?.getTime() ?? 0])), done = new Set(), change = {};
    for (const [uid, { k, until }] of Object.entries(has)) if (want.get(k) === until) done.add(k); else change[uid] = null;
    for (const [k, until] of want) if (!done.has(k)) for (const d of (await F.getDocs(F.query(F.collection(db, 'users'), F.where('key', '==', k), F.limit(10)))).docs) change[d.id] = { k, until };
    if (Object.keys(change).length) await spare('PATCH', 'stop', change);
  };

  // 그때(at) 쓴 글. 지웠거나 같은 번호로 다시 쓴 글이면 null입니다.
  const written = async (id, at) => { const d = await F.getDoc(F.doc(db, 'posts', id)), x = d.exists() && { id, ...d.data(), at: d.data().createdAt.toDate() }; return x && !x.gone && x.at.getTime() === new Date(at).getTime() ? x : null; };

  A.onAuthStateChanged(auth, async (u) => {
    if (!u) return onUser({ state: 'out' });
    try {
      const ok = (await Promise.race([F.getDoc(F.doc(db, 'admins', u.uid)), new Promise((_, no) => { setTimeout(() => no(new Error('slow')), 12000); })])).exists();
      if (ok) { cleanOld().catch(() => {}); for (const [col, days, field] of [['left', 30], ['joins', 7], ['gate', 1], ['reports', 90, 'createdAt']]) clean(col, days, field).catch(() => {}); booked().catch(() => {}); }
      onUser({ state: ok ? 'in' : 'denied', email: u.email, uid: u.uid });
    } catch (e) {
      console.warn(e.code ?? e.message);
      const boss = await quiet(spare?.('GET', `admins/${u.uid}`));
      if (auth.currentUser?.uid === u.uid) onUser(boss === true ? { state: 'spare', email: u.email } : { state: 'error' });
    }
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
    // 신고된 글과 댓글. 신고가 많은 것부터 보입니다. 삭제한 것은 커뮤니티의 "숨긴·삭제한 글"에서 봅니다.
    flagged: async () => (await Promise.all(['posts', 'comments'].map((name) => F.getDocs(F.query(F.collection(db, name), F.where('reports', '>', 0), F.orderBy('reports', 'desc'), F.limit(50))))))
      .flatMap(({ docs }, i) => docs.map((d) => ({ id: d.id, col: ['posts', 'comments'][i], ...d.data(), at: d.data().createdAt.toDate() }))).filter((x) => !x.gone).sort((a, b) => b.reports - a.reports || b.at - a.at),
    // 신고한 사람. 나중에 신고한 사람부터 보입니다. 앞의 x.reports명이 지금 남은 신고이고, 나머지(old)는 전에 신고를 지운 뒤에도 기록이 남은 것입니다. n은 최근 90일 동안 신고한 횟수입니다.
    async reporters(x) {
      const reports = F.collection(db, 'reports'), { docs } = await F.getDocs(F.query(reports, F.where('target', '==', x.id), F.limit(100)));
      const xs = docs.map((d) => ({ uid: d.data().uid, at: d.data().createdAt.toDate() })).sort((a, b) => b.at - a.at);
      return Promise.all(xs.slice(0, 20).map(async ({ uid, at }, i) => {
        const [user, all] = await Promise.all([F.getDoc(F.doc(db, 'users', uid)), F.getCountFromServer(F.query(reports, F.where('uid', '==', uid)))]), u = user.data();
        const ban = u?.key && (await F.getDoc(F.doc(db, 'bans', u.key))).data();
        // 가입하고 하루가 지나기 전의 신고는 글을 숨기는 데 세지 않습니다(board-firebase.js의 trusted).
        return { uid, at, old: i >= x.reports, n: all.data().count, name: u?.name ?? '', key: u?.key, fresh: !!u && at - u.joinedAt.toMillis() < 864e5, banned: !!ban && (!ban.until || ban.until.toDate() > new Date()), me: uid === auth.currentUser.uid };
      }));
    },
    // 이용 제한. days가 0이면 영구 제한입니다. board-firebase.js의 ban과 같습니다.
    async ban({ uid, key, name }, days) {
      const until = days && Date.now() + days * 864e5;
      await F.setDoc(F.doc(db, 'bans', key), { at: F.serverTimestamp(), name, ...(until && { until: F.Timestamp.fromMillis(until) }) });
      await quiet(spare?.('PUT', `stop/${uid}`, { k: key, until: until || 0 }));
    },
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
      const now = list.filter((x) => !over(x));
      if (spare) quiet(mirror(now));
      return now;
    },
    // 최근 30일 안에 탈퇴한 사람. 삭제한 글을 보고, 다시 가입하지 못하게 블랙(영구 제한)으로 등록할 수 있습니다.
    lefts: async () => (await F.getDocs(F.query(F.collection(db, 'left'), F.where('at', '>', F.Timestamp.fromMillis(Date.now() - 30 * 864e5)), F.orderBy('at', 'desc'), F.limit(100)))).docs.map((d) => ({ key: d.id, uid: d.data().uid, name: d.data().name ?? '', at: d.data().at.toDate() })),
    black: (x) => F.setDoc(F.doc(db, 'bans', x.key), { at: F.serverTimestamp(), name: x.name }),
    async unban(key) {
      await F.deleteDoc(F.doc(db, 'bans', key));
      if (spare) await quiet(spare('GET', 'stop').then((x) => Promise.all(Object.entries(x ?? {}).filter(([, { k }]) => k === key).map(([uid]) => spare('DELETE', `stop/${uid}`)))));
    },
    // 제한한 사람의 글과 댓글을 모두 삭제합니다. 제한 기록에는 계정 번호가 없어 회원 기록에서 찾습니다. 탈퇴했으면 글도 이미 삭제되어 있습니다.
    async sweep(key) { for (const d of (await F.getDocs(F.query(F.collection(db, 'users'), F.where('key', '==', key), F.limit(10)))).docs) await sweeper(F, db).member(d.id, 'admin'); },
    // 긴급 잠금: 잠근 때를 돌려줍니다. 잠그지 않았으면 null입니다.
    // 저장소가 쉴 때 비상 통로만 잠갔으면 저장소도 잠급니다.
    async locked() {
      const at = (await F.getDocFromServer(guard)).data()?.at.toDate() ?? null, also = spare ? await quiet(spareLock()) : undefined;
      if (at && also === null) await quiet(spare('PUT', 'lock', NOW));
      if (!at && also) await F.setDoc(guard, { at: F.serverTimestamp() });
      return at ?? also ?? null;
    },
    async lock() { await F.setDoc(guard, { at: F.serverTimestamp() }); await quiet(spare?.('PUT', 'lock', NOW)); },
    // 비상 통로를 풀지 못하면 저장소도 그대로 둡니다. 한쪽만 풀면 다음에 열 때 다시 잠깁니다(locked).
    async unlock() { if (spare && await spareLock()) await spare('DELETE', 'lock'); await F.deleteDoc(guard); },
    // 저장소가 쉴 때 쓰는 것(admin-hide.js)
    spare: spare && {
      hidden: async () => new Set(Object.keys(await spare('GET', 'now/hide') ?? {})),
      hide: (id) => spare('PUT', `now/hide/${id}`, NOW),
      show: (id) => spare('DELETE', `now/hide/${id}`),
      locked: spareLock,
      lock: () => spare('PUT', 'lock', NOW),
      unlock: () => spare('DELETE', 'lock'),
    },
    // 아티스트 소식 초안. 새것부터 보입니다.
    drafts: async () => (await F.getDocs(F.query(F.collection(db, 'drafts'), F.where('state', '==', 'new'), F.limit(100)))).docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().createdAt.toDate() })).sort((a, b) => b.at - a.at),
    desk: desk(F, db),
    // 소식을 게시판에 올립니다. draft가 없으면 직접 쓴 소식입니다. 글의 모양은 board-firebase.js의 add와 같아야 합니다.
    // when이 있으면 예약입니다. 글 번호와 쓴 시각을 그때로 적고 숨겨 둡니다.
    async publish({ title, body, tag, sources, cover }, draft, when) {
      const uid = auth.currentUser.uid, user = await F.getDoc(F.doc(db, 'users', uid)), now = F.serverTimestamp();
      if (!user.exists()) throw new Error('noName');
      const id = `${String(9999999999999 - (when ?? Date.now())).padStart(13, '0')}${[...crypto.getRandomValues(new Uint8Array(8))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('')}`;
      const { stamp } = await limits(F, db).write(uid, `posts_${id}`, true), batch = F.writeBatch(db);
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
    removePost: async (x) => { if (await written(x.id, x.at)) await sweeper(F, db).bin({ col: 'posts', id: x.id }, 'admin'); },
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
