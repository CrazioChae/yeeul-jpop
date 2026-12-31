import { LARGE, okPhoto, soon } from './board-read.js';
import { dayNo } from './design.js';
import { STAFF } from './letters.js';
import { likeSaver } from './likes.js';
import { levelOf, limits, quests, quota, trusted, xpOf } from './limit.js';
import { booth, isOpen, line } from './spare.js';
import { sweeper } from './sweep.js';
// 게시판 로그인과 저장(Firebase). 읽기는 board-read.js가 합니다. 이용자가 동의 칸을 누르거나 전에 로그인한 적이 있을 때만 불러옵니다.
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

  const WAIT = 7 * 864e5; // 탈퇴하거나 가입한 뒤 다시 가입할 수 없는 기간. firestore.rules와 같아야 합니다.
  let blocked = false;
  let record = {}; // 회원 기록에 적힌 경험치(xp)와 오늘의 출석(day), 좋아요(lDay, lN), 글(pDay, pN), 댓글(cDay, cN). 오늘 남은 횟수를 저장소를 읽지 않고 알려 줍니다.
  let me = null; // { uid, name, admin, seen, joined, days, xp, nameAt, postAt, lvAt, mute, spare }
  let likes = null, flushed = Promise.resolve(); // 내 좋아요를 적는 도구(likes.js)와, 어제까지 미룬 것을 적는 일
  const ref = (col, id) => F.doc(db, col, id);
  const own = () => auth.currentUser.uid;
  const now = F.serverTimestamp;
  const limit = limits(F, db);
  // 띄어쓰기, 밑줄, 대소문자만 다른 별명은 같은 별명으로 봅니다. firestore.rules의 nameKey와 같아야 합니다.
  const nameKey = (name) => name.replace(/[ _]/g, '').toLowerCase(), nameRef = (name) => ref('names', nameKey(name));
  const taken = async (used, name, e) => (await used().catch(() => false) ? new Error('taken') : e.code === 'permission-denied' && !me?.admin && STAFF.test(nameKey(name)) ? new Error('badName') : e);
  // 탈퇴하면 계정 번호(uid)가 새로 생기므로, 이용 제한과 탈퇴 기록은 Google 계정을 되돌릴 수 없게 바꾼 값으로 구분합니다. firestore.rules의 myKey와 같아야 합니다.
  const keyOf = async (u) => {
    const id = u.providerData.find((p) => p.providerId === 'google.com').uid;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
    return [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, '0')).join('');
  };
  const shots = new Map(); // 이 화면에서 방금 올린 사진. 홈페이지 파일로 옮기기 전에 쓴 사람에게 바로 보입니다.
  const rand = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  const item = (col) => (d) => ({ id: d.id, col, ...d.data(), at: d.data().createdAt?.toDate() ?? new Date() });
  const rows = async (col, ...where) => (await F.getDocs(F.query(F.collection(db, col), ...where))).docs.map(item(col));
  const trash = sweeper(F, db);
  // 비상 글쓰기(spare.js): 저장소가 쉬는 동안 자동 실행이 열어 두면, 글과 댓글을 비상 통로에 씁니다. room은 내 자리입니다. 새로 고칠 때까지 그대로 씁니다.
  const spare = config.databaseURL ? line(config.databaseURL, () => auth.currentUser?.getIdToken()) : null;
  let room = null;
  const within = (job, ms = 12000) => { let timer; return Promise.race([job, new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), ms); })]).finally(() => clearTimeout(timer)); };
  // 비상 통로에는 별명이 띄어쓰기와 밑줄을 뺀 소문자로 있습니다. 이 기기에 남은 별명(account.js)이 같으면 그 모양으로 씁니다.
  const detour = async (uid, was) => {
    if (!spare) return null;
    const [open, key, boss] = await Promise.all(['now/open', `who/${uid}`, `admins/${uid}`].map((x) => spare('GET', x)));
    if (!isOpen(open) || !key) return null;
    const admin = boss === true, name = was && nameKey(was) === key ? was : key, next = booth(spare, { uid, name, admin });
    await next.look();
    room = next;
    return { name, admin };
  };
  // 저장소가 거절하면 긴급 잠금 때문인지 보고, 그렇다면 그 까닭을 알립니다.
  const guarded = (fn) => async (...args) => {
    try { return await fn(...args); } catch (e) {
      if (e.code === 'permission-denied' && await F.getDocFromServer(ref('settings', 'guard')).then((d) => d.exists(), () => false)) throw new Error('locked');
      throw e;
    }
  };

  // 출석: 한국 날짜로 하루에 한 번 1을 더하고, 그날의 방문자 수도 함께 1 올립니다. 관리자는 방문자로 세지 않습니다. 기기의 날짜가 틀리면 저장소가 거절하고, 다음에 다시 셉니다.
  // 적은 것({ gain, stamp })을 돌려주고, 이미 셌거나 적지 못했으면 null입니다.
  const attend = async (uid, x, admin) => {
    const day = Number(dayNo()), batch = F.writeBatch(db);
    if (x.day >= day) return null;
    const got = limit.attend(x);
    batch.update(ref('users', uid), got.stamp);
    if (!admin) batch.set(ref('visits', String(day)), { n: F.increment(1) }, { merge: true });
    try { await batch.commit(); return got; } catch (e) { console.warn(e.code); return null; }
  };
  // 저장한 것을 이 화면의 내 기록에도 더합니다. 경험치를 얻었으면 게이지를 보이게 알립니다(side.js, xp.js).
  const earn = ({ gain, stamp }) => {
    record = { ...record, ...stamp };
    me.xp = stamp.xp;
    if (stamp.days) me.days = stamp.days;
    if (stamp.lvAt) me.lvAt = new Date();
    if (stamp.postAt) me.postAt = new Date();
    if (gain) document.dispatchEvent(new CustomEvent('yeeul-xp', { detail: { from: stamp.xp - gain, to: stamp.xp, gain } }));
  };
  // 한 사람이 쓴 글이나 댓글. 새것부터 n개씩 나옵니다. 글 번호는 최신순, 댓글 번호는 시각순입니다. off이면 숨긴 것과 삭제한 것이고, 관리자만 볼 수 있습니다.
  const wrote = (uid, col, after, n, off = false) => rows(col, F.where('uid', '==', uid), F.where('hidden', '==', off), F.orderBy(F.documentId(), col === 'posts' ? 'asc' : 'desc'), ...(after ? [F.startAfter(after)] : []), F.limit(n));
  const leftOf = async (uid) => (await F.getDocs(F.query(F.collection(db, 'left'), F.where('uid', '==', uid), F.limit(1)))).docs[0];
  const minePosts = () => [F.where('uid', '==', me.uid), F.where('hidden', '==', false)];
  // 댓글에 그 글의 제목과 내 글인지를 붙입니다. 지웠거나 숨긴 글이면 제목이 없습니다.
  const titled = async (xs) => {
    const titles = new Map();
    await Promise.all([...new Set(xs.map((x) => x.parent))].map(async (id) => { const d = await F.getDoc(ref('posts', id)).catch(() => null); if (d?.exists()) titles.set(id, { title: d.data().title, mine: d.data().uid === me.uid }); }));
    return xs.map((x) => ({ ...x, ...titles.get(x.parent) }));
  };

  // 내 글에 달린 댓글과 내 댓글에 달린 답글을 나눕니다. 끈 알림은 뺍니다.
  const kind = (x) => (x.mine ? 'comment' : 'reply');
  const wanted = (k) => !me.mute.includes(k);
  const toMe = () => [F.where('to', 'array-contains', me.uid), F.where('hidden', '==', false)];

  A.onAuthStateChanged(auth, async (u) => {
    me = room = null;
    record = {};
    if (!u) { if (blocked) { blocked = false; return undefined; } return onUser({ state: 'out' }); }
    try {
      const key = await keyOf(u);
      const [user, ban, admin] = await within(Promise.all([F.getDoc(ref('users', u.uid)), F.getDoc(ref('bans', key)), F.getDoc(ref('admins', u.uid))]));
      if (user.exists()) me = { uid: u.uid, name: user.data().name, admin: admin.exists(), seen: (user.data().seenAt ?? user.data().joinedAt)?.toMillis() ?? 0, joined: user.data().joinedAt.toDate(), nameAt: user.data().nameAt?.toDate() ?? null, postAt: user.data().postAt?.toDate() ?? null, days: user.data().days ?? 0, xp: xpOf(user.data()), lvAt: user.data().lvAt?.toDate() ?? null, mute: user.data().mute ?? [] };
      if (me && !user.data().key) await F.updateDoc(user.ref, { key });
      // 별명을 겹치지 않게 하기 전에 가입한 사람은 이때 별명을 맡아 둡니다.
      if (me) F.getDoc(nameRef(me.name)).then((d) => d.exists() || F.setDoc(d.ref, { uid: u.uid })).catch(() => {});
      // 기간이 지난 제한은 저장소가 이미 풀었으므로 기록만 지웁니다.
      const stop = ban.exists() && (ban.data().until?.toDate() ?? 'ever');
      const banned = stop === 'ever' || stop > new Date();
      if (stop && !banned) await F.deleteDoc(ban.ref).catch(() => {});
      if (!me && !banned) {
        // 탈퇴한 때(left)와 가입한 때(joins). 둘 가운데 늦은 때부터 셉니다.
        const past = (await Promise.all(['left', 'joins'].map((col) => F.getDoc(ref(col, key))))).filter((d) => d.exists());
        const until = new Date(Math.max(0, ...past.map((d) => d.data().at.toMillis() + WAIT)));
        if (until > new Date()) {
          onUser({ state: 'left', until });
          // 방금 로그인하면서 다시 생긴 계정 정보를 남기지 않습니다.
          blocked = true;
          await A.deleteUser(u).catch(() => A.signOut(auth));
          return undefined;
        }
        // 탈퇴한 기록은 30일 보관합니다. 규칙(firestore.rules의 over)이 아직 받지 않으면 그대로 둡니다.
        await Promise.all(past.map((d) => F.deleteDoc(d.ref).catch((e) => { if (d.ref.parent.id !== 'left') throw e; })));
      }
      let came = null;
      if (me && !banned) {
        record = user.data();
        came = await attend(u.uid, record, me.admin);
        if (came) { record = { ...record, ...came.stamp }; Object.assign(me, { days: came.stamp.days, xp: came.stamp.xp, ...(came.stamp.lvAt && { lvAt: new Date() }) }); }
        likes = likeSaver(F, db, limit, { uid: u.uid, admin: me.admin, earn: (got) => { if (me?.uid === u.uid) earn(got); } });
        flushed = likes.flush().catch((e) => console.warn(e.message));
      }
      onUser(banned ? { state: 'banned', until: stop === 'ever' ? null : stop, sent: 'appeal' in ban.data(), joined: user.exists() } : me ? { state: 'in', me } : { state: 'new' });
      if (came && me) earn(came);
    } catch (e) {
      console.warn(e.code ?? e.message);
      let was = null;
      try { was = JSON.parse(localStorage.getItem('yeeul-me')); } catch { /* 저장소를 막아 둔 브라우저 */ }
      const got = await detour(u.uid, was?.name).catch((x) => { console.warn(x.message); return null; });
      if (!got || auth.currentUser?.uid !== u.uid) return onUser({ state: 'error' });
      me = { uid: u.uid, ...got, spare: true, seen: Date.now(), joined: null, nameAt: null, postAt: null, days: 0, xp: Number(xpOf(was)) || 0, lvAt: null, mute: [] };
      onUser({ state: 'in', me });
    }
  });

  const store = {
    login: () => A.signInWithPopup(auth, provider),
    logout: () => A.signOut(auth),
    token: () => auth.currentUser?.getIdToken(),
    async join(name) {
      const used = async () => (await F.getDocFromServer(nameRef(name))).exists();
      if (await used()) throw new Error('taken');
      const batch = F.writeBatch(db), key = await keyOf(auth.currentUser);
      batch.set(ref('users', own()), { name, key, joinedAt: now(), lastAt: now() });
      batch.set(nameRef(name), { uid: own() });
      batch.set(ref('joins', key), { at: now() });
      // 확인하는 사이에 다른 사람이 먼저 쓴 별명이면 저장소가 거절합니다.
      try { await batch.commit(); } catch (e) { throw await taken(used, name, e); }
      const admin = (await F.getDoc(ref('admins', own()))).exists();
      const came = await attend(own(), {}, admin);
      me = { uid: own(), name, admin, seen: Date.now(), joined: new Date(), nameAt: null, postAt: null, days: came?.stamp.days ?? 0, xp: came?.stamp.xp ?? 0, lvAt: null, mute: [] };
      record = came?.stamp ?? {};
      likes = likeSaver(F, db, limit, { uid: me.uid, admin, earn });
      onUser({ state: 'in', me });
      if (came) earn(came);
    },
    // 오늘 남은 좋아요, 글, 댓글. 관리자는 제한이 없어 null입니다.
    quota: () => (me.admin || room ? null : quota(record)),
    // 일일 퀘스트. 저장소가 쉴 때는 알 수 없습니다.
    quests: () => (room ? null : quests(record)),
    // 비상 접수한 내 글과 댓글
    spared: () => room?.mine() ?? [],
    dropped: (id) => !!room?.dropped(id),
    // 예약한 소식(booked)은 관리자 페이지에서 봅니다. 번호가 앞날이라 지금부터 읽으면 나오지 않습니다.
    // 삭제한 글도 숨긴 것으로 저장되어 있어, 섞여 있으면 정한 개수가 찰 때까지 더 읽습니다.
    async hidden() {
      const some = async (col, ...from) => {
        const got = [];
        for (let last = from, i = 0; i < 5 && got.length < 50; i++) {
          const xs = await rows(col, F.where('hidden', '==', true), F.orderBy(F.documentId()), ...last, F.limit(100));
          got.push(...xs.filter((x) => !x.booked && !x.gone));
          if (xs.length < 100) break;
          last = [F.startAfter(xs.at(-1).id)];
        }
        return got.slice(0, 50);
      };
      const [posts, comments] = await Promise.all([some('posts', F.startAt(soon())), some('comments')]);
      return [...posts, ...await titled(comments)].sort((a, b) => b.at - a.at);
    },
    // 삭제하고 30일이 지나지 않은 글과 댓글. 나중에 삭제한 것부터 보이고, next로 이어서 읽습니다. 관리자만 볼 수 있습니다.
    async gone(next = {}) {
      const got = await Promise.all(['posts', 'comments'].map(async (col) => (next[col] === null ? [] : rows(col, F.where('gone', '==', true), F.orderBy('goneAt', 'desc'), ...(next[col] ? [F.startAfter(next[col])] : []), F.limit(30)))));
      const [posts, comments] = got.map((xs) => (xs.length === 30 ? xs.at(-1).goneAt : null));
      return { items: [...got[0], ...await titled(got[1])].map((x) => ({ ...x, goneAt: x.goneAt.toDate() })).sort((a, b) => b.goneAt - a.goneAt), next: posts || comments ? { posts, comments } : null };
    },
    async add(x) {
      if (room) return room.add(x);
      const { parent, replyTo, to = [], title, body, tag, video, photos = [], thumb, lv } = x;
      const col = parent ? 'comments' : 'posts', t = Date.now();
      const id = `${String(parent ? t : 9999999999999 - t).padStart(13, '0')}${rand()}`;
      let got;
      try { got = await within(limit.write(me.uid, `${col}_${id}`, me.admin)); } catch (e) {
        // 저장소가 쉬면 비상 통로로 보냅니다. 아직 아무것도 저장하지 않았으므로 같은 글이 두 번 올라가지 않습니다.
        if (['noPost', 'noTalk', 'gap', 'daily'].includes(e.message) || e.code === 'permission-denied' || !await detour(me.uid, me.name).catch(() => null)) throw e;
        me.spare = true;
        return room.add(x);
      }
      const batch = F.writeBatch(db);
      batch.set(ref(col, id), { uid: me.uid, name: me.name, staff: me.admin, ...(lv && { lv }), ...(parent ? { parent, ...(replyTo && { replyTo }), ...(to.length && { to }) } : { board: 'user', title, tag, ...(video && { video }), ...(photos.length && { photos: photos.length, ...(thumb && { thumb: F.Bytes.fromUint8Array(thumb) }) }) }), body, createdAt: now(), hidden: false, reports: 0 });
      photos.forEach((x, i) => batch.set(ref('photos', `${id}_${i}`), { uid: me.uid, data: F.Bytes.fromUint8Array(x), createdAt: now() }));
      batch.update(ref('users', me.uid), got.stamp);
      await batch.commit();
      earn(got);
      if (photos.length) shots.set(id, photos.map((x) => URL.createObjectURL(new Blob([x], { type: 'image/jpeg' }))));
      return undefined;
    },
    // 협업 문의(contact)와 제보(tip). 한 사람이 종류마다 하루에 한 번 보냅니다. 관리자는 제한이 없습니다. 별명을 정하지 않아도 보낼 수 있습니다.
    // 다시 가입해도 이어서 세도록 Google 계정을 되돌릴 수 없게 바꾼 값으로 기록합니다.
    async sentToday(kind) {
      if (me?.admin ?? (await F.getDoc(ref('admins', own()))).exists()) return false;
      return (await F.getDocFromServer(ref('gate', `${kind}_${await keyOf(auth.currentUser)}`))).data()?.day >= Number(dayNo());
    },
    async send(kind, values) {
      const id = rand() + rand() + rand(), batch = F.writeBatch(db);
      batch.set(ref(`${kind}s`, id), { ...values, state: 'new', createdAt: now() });
      batch.set(ref('gate', `${kind}_${await keyOf(auth.currentUser)}`), { at: now(), id, day: Number(dayNo()) });
      await batch.commit();
    },
    shots: (id) => shots.get(id),
    // 숨긴 글의 사진은 관리자만 볼 수 있어 저장소에서 읽습니다. 볼 수 없는 사진은 빈 글자입니다.
    photos: async (x) => (await Promise.all(Array.from({ length: x.photos ?? 0 }, (_, i) => F.getDoc(ref('photos', `${x.id}_${i}`))))).map((d) => (d.exists() && okPhoto(d.data().data.toUint8Array(), LARGE) ? `data:image/jpeg;base64,${d.data().data.toBase64()}` : '')),
    async remove(x) {
      if (x.mine) return room.remove(x);
      return trash.bin(x, x.uid === me.uid ? 'self' : 'admin', me.admin);
    },
    // 관리자: 숨기기, 삭제한 것 되살리기, 30일을 기다리지 않고 완전히 지우기
    hide: (x) => F.updateDoc(ref(x.col, x.id), { hidden: true }),
    revive: trash.restore,
    erase: trash.erase,
    // 이 기기에만 적어 둔 내 좋아요. on은 마지막으로 누른 상태, shift는 저장된 좋아요 수와의 차이입니다. 없으면 undefined입니다.
    heldLike: (id) => likes?.held(id),
    liked: async (x) => { await flushed; return likes?.liked(x) ?? false; },
    like: (x, on) => likes.like(x, on),
    // 글을 고치는 것도 글쓰기처럼 20초에 한 번입니다.
    async edit(x, { title, body, tag, cover }) {
      const { stamp } = await limit.write(me.uid, `edit_${x.id}`, me.admin), batch = F.writeBatch(db);
      batch.update(ref('posts', x.id), { title, body, tag, editedAt: now(), ...(cover !== undefined && { cover: cover ?? F.deleteField() }) });
      batch.update(ref('users', me.uid), stamp);
      // 글을 연 뒤에 신고됐으면 저장소가 거절하므로, 그 까닭을 알립니다.
      try { await batch.commit(); } catch (e) {
        if (e.code === 'permission-denied' && !me.admin && await F.getDoc(ref('posts', x.id)).then((d) => d.data()?.reports > 0, () => false)) throw new Error('reported');
        throw e;
      }
    },
    retag: (x, tag) => F.updateDoc(ref('posts', x.id), { tag }),
    pin: (x, on) => F.updateDoc(ref('posts', x.id), { pin: on }),
    count: async (col, uid = me.uid) => (await F.getCountFromServer(F.query(F.collection(db, col), F.where('uid', '==', uid), F.where('hidden', '==', false), F.limit(100)))).data().count,
    mine: (col, after) => store.wrote(me.uid, col, after, 20),
    // 별명을 누르면 나오는 회원 활동 화면(member.js)에 씁니다. 다른 사람에게도 보이는 글과 댓글만 나옵니다.
    async wrote(uid, col, after, n = 10) {
      const xs = await wrote(uid, col, after, n);
      return { items: col === 'posts' ? xs : await titled(xs), last: xs.at(-1)?.id, more: xs.length === n };
    },
    // 별명으로 계정 번호를 찾습니다. 홈페이지 파일에서 읽은 글에는 번호가 없습니다.
    uidOf: async (name) => (await F.getDoc(nameRef(name))).data()?.uid ?? null,
    // 관리자: 한 사람의 숨긴 글과 삭제한 글. next로 이어서 읽습니다. 댓글에는 원글의 제목을 붙입니다.
    async wiped(uid, next = {}) {
      const got = await Promise.all(['posts', 'comments'].map((col) => (next[col] === null ? [] : wrote(uid, col, next[col], 30, true))));
      const [posts, comments] = got.map((xs) => (xs.length === 30 ? xs.at(-1).id : null));
      return { items: [...got[0], ...await titled(got[1])].filter((x) => !x.booked).map((x) => ({ ...x, ...(x.gone && { goneAt: x.goneAt.toDate() }) })).sort((a, b) => b.at - a.at), next: posts || comments ? { posts, comments } : null };
    },
    // 관리자: 이 사람의 지금 별명과 등급, 가입한 때, 출석 일수, 경험치, 탈퇴한 때(left), 이용 제한(stop: 끝나는 때, 영구 제한이면 'ever'). key가 없으면 제한할 수 없습니다.
    async member(uid) {
      const [user, boss] = await Promise.all(['users', 'admins'].map((col) => F.getDoc(ref(col, uid)))), u = user.data(), gone = u ? null : (await leftOf(uid));
      const key = u?.key ?? gone?.id, ban = key && (await F.getDoc(ref('bans', key))).data(), until = ban && (ban.until?.toDate() ?? 'ever');
      return { uid, key, name: u?.name ?? gone?.data().name, joined: u?.joinedAt.toDate() ?? null, days: u?.days ?? 0, xp: u ? xpOf(u) : 0, staff: boss.exists(), left: gone?.data().at.toDate() ?? null, away: !u, stop: until === 'ever' || until > new Date() ? until : null };
    },
    // 별명을 바꾸고, 이미 쓴 글과 댓글의 별명도 바꿉니다. 같은 별명이면 예전 글에 남은 전 별명만 바꿉니다.
    async rename(name) {
      if (name !== me.name) {
        const was = nameRef(me.name), next = nameRef(name), same = was.path === next.path;
        const used = async () => !same && (await F.getDocFromServer(next)).exists();
        if (await used()) throw new Error('taken');
        const old = await F.getDocFromServer(was), batch = F.writeBatch(db);
        batch.update(ref('users', me.uid), { name, nameAt: now() });
        if (!same) { batch.set(next, { uid: me.uid }); if (old.data()?.uid === me.uid) batch.delete(was); }
        try { await batch.commit(); } catch (e) { throw await taken(used, name, e); }
        Object.assign(me, { name, nameAt: new Date() });
      }
      try {
        for (const col of ['posts', 'comments']) {
          for (let last; ;) {
            const { docs } = await F.getDocs(F.query(F.collection(db, col), F.where('uid', '==', me.uid), F.orderBy(F.documentId()), ...(last ? [F.startAfter(last)] : []), F.limit(20)));
            const left = docs.filter((d) => d.data().name !== name), batch = F.writeBatch(db);
            left.forEach((d) => batch.update(d.ref, { name }));
            if (left.length) await batch.commit();
            if (docs.length < 20) break;
            last = docs.at(-1);
          }
        }
      } catch (e) { console.warn(e.code ?? e.message); throw new Error('partly'); }
    },
    // 내 글과 내 댓글에 달린 새 댓글. 댓글 번호가 시각순이라 확인한 때 뒤의 것만 읽습니다. 쓴 사람의 시계가 늦을 수 있어 1시간 앞부터 봅니다.
    async news() {
      const on = ['comment', 'reply'].filter(wanted);
      if (!on.length) return [];
      const xs = (await rows('comments', ...toMe(), F.where(F.documentId(), '>', String(me.seen - 36e5).padStart(13, '0')), F.orderBy(F.documentId()), F.limit(50))).filter((x) => x.at > me.seen);
      return on.length === 2 ? xs : (await titled(xs)).filter((x) => x.title && wanted(kind(x)));
    },
    // 왼쪽 메뉴의 알림. 최근 댓글 10개, 내 최근 글 10개의 좋아요, 등급이 오른 때를 새것부터 모읍니다. 누가 좋아요를 눌렀는지는 알 수 없습니다.
    async alerts() {
      const [talk, posts] = await Promise.all([
        wanted('comment') || wanted('reply') ? rows('comments', ...toMe(), F.orderBy(F.documentId(), 'desc'), F.limit(10)).then(titled) : [],
        wanted('like') ? rows('posts', ...minePosts(), F.orderBy(F.documentId()), F.limit(10)) : [],
      ]);
      return [
        ...talk.filter((x) => x.title).map((x) => ({ kind: kind(x), post: x.parent, name: x.name, text: x.body, at: x.at })),
        ...posts.filter((x) => x.likedAt && x.likes > 0).map((x) => ({ kind: 'like', post: x.id, likes: x.likes, text: x.title, at: x.likedAt.toDate() })),
        ...(me.lvAt && levelOf(me.xp) > 1 ? [{ kind: 'level', at: me.lvAt }] : []),
      ].filter((x) => wanted(x.kind)).sort((a, b) => b.at - a.at).map((x) => ({ ...x, fresh: x.at > me.seen }));
    },
    // 끈 알림의 목록을 저장합니다. 다른 기기에도 그대로 적용됩니다.
    async mute(list) {
      const user = ref('users', me.uid);
      await F.updateDoc(user, { mute: list, ...limit.mute((await F.getDocFromServer(user)).data()) });
      me.mute = list;
    },
    // 관리자 설정에서만 씁니다.
    desk: async () => (await import('./desk.js')).desk(F, db),
    // 최근에 온 댓글과 그 글의 제목. 지웠거나 숨긴 글은 뺍니다.
    async inbox() {
      const xs = await titled(await rows('comments', ...toMe(), F.orderBy(F.documentId(), 'desc'), F.limit(20)));
      return xs.filter((x) => x.title).map((x) => ({ ...x, fresh: x.at > me.seen }));
    },
    // 확인한 때는 5분에 한 번만 저장됩니다. 그 안에 다시 확인하면 저장소가 거절하므로 이 화면에서만 확인한 것으로 둡니다.
    async seen() { me.seen = Date.now(); document.dispatchEvent(new Event('yeeul-seen')); await F.updateDoc(ref('users', me.uid), { seenAt: now() }).catch((e) => { if (e.code !== 'permission-denied') throw e; }); },
    async report(x) {
      const id = `${x.col}_${x.id}_${me.uid}`, target = ref(x.col, x.id), user = ref('users', me.uid);
      const [was, mine] = (await Promise.all([target, user].map((r) => F.getDocFromServer(r)))).map((d) => d.data());
      const stamp = limit.report(mine, id, me.admin), batch = F.writeBatch(db);
      // valid는 글을 숨기는 데 세는 신고입니다. 새 계정의 신고는 관리자에게만 보입니다.
      const counts = trusted(mine.joinedAt.toMillis()), valid = (was.valid ?? 0) + (counts ? 1 : 0);
      batch.set(ref('reports', id), { col: x.col, target: x.id, uid: me.uid, createdAt: now() });
      batch.update(target, { reports: was.reports + 1, valid, hidden: counts && valid >= 3 && !x.staff });
      batch.update(user, stamp);
      await batch.commit();
    },
    // valid를 늘 0으로 적습니다. 홈페이지 파일을 만들 때 이 값으로 다시 보인 글을 찾습니다(scripts/board.mjs).
    restore: (x) => F.updateDoc(ref(x.col, x.id), { hidden: false, reports: 0, valid: 0 }),
    // days가 0이면 영구 제한입니다. 이미 제한한 사람이면 새 기간으로 바꾸고, 전에 보낸 제보는 지워집니다.
    async ban(x, days) {
      // 탈퇴한 사람은 30일 보관하는 탈퇴 기록에서 찾습니다.
      const here = (await F.getDoc(ref('users', x.uid))).data()?.key, key = here ?? (await leftOf(x.uid))?.id;
      if (!key) throw new Error('noKey');
      const until = days && Date.now() + days * 864e5;
      await F.setDoc(ref('bans', key), { at: now(), name: x.name, ...(until && { until: F.Timestamp.fromMillis(until) }) });
      // 비상 글쓰기도 막습니다. 실패하면 관리자 페이지의 "이용 제한"을 열 때 맞춥니다.
      if (here) await spare?.('PUT', `stop/${x.uid}`, { k: key, until: until || 0 }).catch((e) => console.warn(e.message));
    },
    // 관리자: 이용 제한을 풉니다(admin-firebase.js의 unban과 같습니다). 비상 글쓰기의 제한도 함께 풉니다.
    async unban({ uid, key }) {
      await F.deleteDoc(ref('bans', key));
      await spare?.('DELETE', `stop/${uid}`).catch((e) => console.warn(e.message));
    },
    // 관리자가 한 회원의 글과 댓글을 모두 삭제합니다.
    sweep: (x) => trash.member(x.uid, 'admin'),
    // 제한된 사람의 제보. 제한 기록에 한 번만 붙일 수 있고, 제한이 풀리면 함께 지워집니다.
    appeal: async (text) => F.updateDoc(ref('bans', await keyOf(auth.currentUser)), { appeal: text, appealAt: now() }),
    async leave() {
      // 최근에 로그인한 상태여야 계정을 지울 수 있어 한 번 더 확인합니다.
      await A.reauthenticateWithPopup(auth.currentUser, provider);
      const mine = F.where('uid', '==', own());
      // 좋아요를 거두고, 남의 댓글에 알림용으로 남은 내 번호를 지웁니다.
      for (;;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'likes'), mine, F.limit(20)));
        if (!docs.length) break;
        for (const d of docs) {
          const batch = F.writeBatch(db);
          batch.delete(d.ref);
          if (!d.data().off) batch.update(ref('posts', d.id.slice(0, 21)), { likes: F.increment(-1) });
          await batch.commit().catch(() => F.deleteDoc(d.ref)); // 글이 이미 지워졌으면 기록만 지웁니다.
        }
      }
      for (;;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'comments'), F.where('to', 'array-contains', own()), F.where('hidden', '==', false), F.limit(20)));
        if (!docs.length) break;
        await Promise.all(docs.map((d) => F.updateDoc(d.ref, { to: F.arrayRemove(own()) })));
      }
      // 글과 댓글은 삭제한 것과 똑같이 30일 뒤에 완전히 지워집니다.
      await trash.member(own(), 'left', me?.admin);
      const user = await F.getDoc(ref('users', own())), batch = F.writeBatch(db);
      if (user.exists()) {
        const name = await F.getDoc(nameRef(user.data().name));
        if (name.exists() && name.data().uid === own()) batch.delete(name.ref);
        batch.delete(user.ref);
        batch.set(ref('left', await keyOf(auth.currentUser)), { at: now(), name: user.data().name, uid: own() });
      }
      await batch.commit();
      likes?.clear();
      // 비상 통로에 옮겨 둔 별명. 지우지 못해도 자동 실행이 명단을 새로 옮길 때 지워집니다.
      await spare?.('DELETE', `who/${own()}`).catch((e) => console.warn(e.message));
      await A.deleteUser(auth.currentUser);
    },
  };
  for (const key of ['join', 'add', 'edit', 'like', 'rename', 'report']) store[key] = guarded(store[key]);
  // 비상 통로에서는 글과 댓글만 씁니다. 나머지는 저장소가 돌아온 뒤에 할 수 있습니다.
  for (const key of ['edit', 'like', 'rename', 'report', 'mute', 'alerts', 'news', 'inbox', 'mine', 'wrote', 'wiped', 'member', 'count', 'hidden', 'gone', 'hide', 'unban', 'leave']) { const fn = store[key]; store[key] = async (...args) => { if (room) throw new Error('resting'); return fn(...args); }; }
  return store;
}
