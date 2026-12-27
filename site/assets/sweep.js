// 글과 댓글을 지웁니다. 게시판(board-firebase.js)과 관리자 페이지(admin-firebase.js)가 함께 씁니다.
// 삭제하면 바로 지우지 않고, 숨기고 삭제한 때(goneAt)를 적어 둡니다. 관리자만 보고 되살릴 수 있고, KEEP일이 지나면 자동 실행(scripts/board.mjs의 purge)이 사진과 함께 완전히 지웁니다.
// goneBy: self(쓴 사람), left(탈퇴하면서), admin(관리자), post(글을 삭제해 함께 삭제된 댓글). firestore.rules의 binned와 같아야 합니다.
export const KEEP = 30; // firestore.rules의 expired와 같아야 합니다.
export function sweeper(F, db) {
  const ref = (col, id) => F.doc(db, col, id), under = (id) => F.where('parent', '==', id), seen = F.where('hidden', '==', false);
  const mark = (goneBy, x = {}) => ({ hidden: true, gone: true, goneAt: F.serverTimestamp(), goneBy, ...(x.booked && { booked: F.deleteField() }) });
  // 조건에 맞는 것을 모두 삭제 표시합니다. 이미 표시한 것은 처음 삭제한 때를 그대로 둡니다. first는 한 묶음을 표시하기 전에 할 일입니다.
  const bin = async (col, by, where, first) => {
    for (let last; ;) {
      const { docs } = await F.getDocs(F.query(F.collection(db, col), ...where, F.orderBy(F.documentId()), ...(last ? [F.startAfter(last)] : []), F.limit(10)));
      const left = docs.filter((d) => !d.data().gone), batch = F.writeBatch(db);
      if (first) await Promise.all(left.map(first));
      left.forEach((d) => batch.update(d.ref, mark(by(d.data()), d.data())));
      if (left.length) await batch.commit();
      if (docs.length < 10) return;
      last = docs.at(-1);
    }
  };
  // 글에 달린 댓글. 전에 숨긴 댓글은 글을 되살릴 때 함께 나오지 않게 따로 적습니다. 숨긴 댓글은 관리자만 볼 수 있습니다.
  const talk = (id, admin) => bin('comments', (x) => (x.hidden ? 'admin' : 'post'), [under(id), ...(admin ? [] : [seen])]);
  const back = { hidden: false, reports: 0, valid: 0, gone: F.deleteField(), goneAt: F.deleteField(), goneBy: F.deleteField() };
  return {
    // 글이나 댓글 하나를 삭제합니다. 글이면 달린 댓글도 함께 삭제합니다. by는 self나 admin입니다.
    async bin({ col, id }, by, admin = by === 'admin') {
      if (col === 'posts') await talk(id, admin);
      await F.updateDoc(ref(col, id), mark(by));
    },
    // 한 회원이 쓴 글, 그 글에 달린 댓글, 쓴 댓글을 모두 삭제합니다. by는 admin이나 left입니다. 도중에 끊기면 다시 눌러 이어서 합니다.
    async member(uid, by, admin = by === 'admin') {
      const mine = [F.where('uid', '==', uid)];
      await bin('comments', () => by, mine);
      await bin('posts', () => by, mine, (d) => talk(d.id, admin));
    },
    // 되살립니다. 글이면 함께 삭제된 댓글도 되살립니다. 탈퇴한 사람의 것은 저장소가 거절합니다. 삭제한 글에 달린 댓글은 글을 먼저 되살려야 합니다.
    async restore({ col, id, parent }) {
      if (col !== 'posts') { const post = await F.getDoc(ref('posts', parent)); if (!post.exists() || post.data().gone) throw new Error('noParent'); }
      await F.updateDoc(ref(col, id), back);
      if (col !== 'posts') return;
      // 하나씩 되살려, 탈퇴한 사람의 댓글이 섞여 있어도 나머지는 돌아오게 합니다.
      for (let last; ;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'comments'), under(id), F.where('goneBy', '==', 'post'), F.orderBy(F.documentId()), ...(last ? [F.startAfter(last)] : []), F.limit(20)));
        await Promise.all(docs.map((d) => F.updateDoc(d.ref, back).catch((e) => console.warn(e.code ?? e.message))));
        if (docs.length < 20) return;
        last = docs.at(-1);
      }
    },
    // 30일을 기다리지 않고 완전히 지웁니다. 관리자만 할 수 있습니다. 규칙은 한 번에 다른 문서를 20개까지만 확인하므로 나눠 지웁니다.
    async erase({ col, id, photos = 0 }) {
      if (col === 'posts') for (;;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'comments'), under(id), F.limit(10)));
        if (!docs.length) break;
        const batch = F.writeBatch(db);
        docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      const batch = F.writeBatch(db);
      batch.delete(ref(col, id));
      for (let i = 0; i < photos; i++) batch.delete(ref('photos', `${id}_${i}`));
      await batch.commit();
    },
  };
}
