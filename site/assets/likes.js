// 좋아요. 같은 글의 좋아요는 하루에 한 번만 저장소에 적고, 그날 또 바꾼 것은 이 기기에만 두었다가 다음 날 적습니다. 하루 한 번은 firestore.rules도 확인합니다.
import { dayNo } from './design.js';

// 이 기기에 적어 두는 것.
// 글 번호마다 { day: 저장소에 적은 날, kept: 저장소에 적힌 상태, on: 이 사람이 마지막으로 누른 상태 }를 둡니다.
const KEY = 'yeeul-likes';
export function heldLikes(uid, box = () => localStorage) {
  let items = {};
  try { const x = JSON.parse(box().getItem(KEY)); if (x?.uid === uid) items = x.items; } catch { /* 저장소를 막아 둔 브라우저 */ }
  const save = () => { try { if (Object.keys(items).length) box().setItem(KEY, JSON.stringify({ uid, items })); else box().removeItem(KEY); } catch { /* 이 화면을 닫을 때까지만 기억합니다. */ } };
  return {
    get: (id) => items[id],
    put(id, x) { items[id] = x; save(); },
    drop(id) { delete items[id]; save(); },
    clear() { items = {}; save(); },
    // 어제까지 누른 것. 저장된 것과 같으면 적을 것이 없으므로 지웁니다.
    due(day) {
      for (const [id, x] of Object.entries(items)) if (x.day < day && x.on === x.kept) delete items[id];
      save();
      return Object.entries(items).filter(([, x]) => x.day < day).map(([id, x]) => [id, x.on]);
    },
  };
}

// 한 사람의 좋아요를 저장소에 적습니다. earn은 얻은 경험치를 알릴 함수입니다. box와 day는 시험할 때만 바꿉니다.
export function likeSaver(F, db, limit, { uid, admin, earn, box, day = () => Number(dayNo()) }) {
  const held = heldLikes(uid, box), likeRef = (id) => F.doc(db, 'likes', `${id}_${uid}`);
  // 바뀐 좋아요 수를 돌려줍니다. 오늘 이미 적은 글이면 이 기기에만 적습니다.
  const save = async (x, on) => {
    const today = day(), post = F.doc(db, 'posts', x.id), like = likeRef(x.id), user = F.doc(db, 'users', uid);
    // 여러 사람이 동시에 눌러도 숫자가 맞게, 지금 숫자를 읽고 바꿉니다.
    const { n, kept, late, first } = await F.runTransaction(db, async (tx) => {
      const n = (await tx.get(post)).data()?.likes ?? 0, was = (await tx.get(like)).data(), kept = !!was && !was.off;
      if (kept === on || was?.day >= today) return { n: n + on - kept, kept, late: was?.day >= today };
      const first = was ? null : limit.like((await tx.get(user)).data(), x.id, admin), sum = n + (on ? 1 : -1);
      if (first) { tx.update(user, first.stamp); tx.set(like, { uid, createdAt: F.serverTimestamp(), off: false, day: today }); } else tx.update(like, { off: !on, day: today });
      // likedAt은 글쓴이에게 알릴 때 씁니다. 처음 누를 때만 알리고, 자기 글에 누른 것은 알리지 않습니다.
      tx.update(post, { likes: sum, hot: sum >= 3, ...(first && x.uid !== uid && { likedAt: F.serverTimestamp() }) }); // 3은 board.js의 HOT, firestore.rules와 같아야 합니다.
      return { n: sum, kept: on, late: true, first };
    });
    if (late) held.put(x.id, { day: today, kept, on }); else held.drop(x.id);
    if (first) earn(first);
    return n;
  };
  return {
    held(id) { const mine = held.get(id); return mine && { on: mine.on, shift: mine.on - mine.kept }; },
    clear: held.clear,
    async liked(x) {
      const mine = held.get(x.id), like = mine ? null : (await F.getDoc(likeRef(x.id))).data();
      return mine ? mine.on : !!like && !like.off;
    },
    async like(x, on) {
      const mine = held.get(x.id);
      if (mine?.day !== day()) return save(x, on);
      held.put(x.id, { ...mine, on });
      return (x.likes ?? 0) + (on ? 1 : -1);
    },
    // 어제까지 미룬 것을 적습니다. 그 사이에 지우거나 숨긴 글이면 잊습니다. 인터넷이 끊겼으면 두었다가 다음에 다시 적습니다.
    async flush() {
      for (const [id, on] of held.due(day())) {
        try { await save({ id, uid }, on); } catch (e) { console.warn(e.code ?? e.message); if (!e.code || e.code === 'permission-denied') held.drop(id); }
      }
    },
  };
}
