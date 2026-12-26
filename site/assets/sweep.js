// 글과 댓글을 한꺼번에 지웁니다. 게시판(board-firebase.js)과 관리자 페이지(admin-firebase.js)가 함께 씁니다.
export function sweeper(F, db) {
  // 글에 넣은 사진은 photos 저장소에 "글 번호_순서"로 둡니다.
  const drop = (batch, id, n = 0) => { for (let i = 0; i < n; i++) batch.delete(F.doc(db, 'photos', `${id}_${i}`)); };
  // 규칙은 한 번에 다른 문서를 20개까지만 확인합니다. 글마다 사진 3장을 확인하므로 글은 4개씩 지웁니다.
  const wipe = async (col, ...where) => {
    for (;;) {
      const { docs } = await F.getDocs(F.query(F.collection(db, col), ...where, F.limit(col === 'posts' ? 4 : 10)));
      if (!docs.length) return;
      const batch = F.writeBatch(db);
      docs.forEach((d) => { batch.delete(d.ref); drop(batch, d.id, d.data().photos); });
      await batch.commit();
    }
  };
  return {
    drop,
    wipe,
    // 글 하나와 그 글에 달린 댓글, 사진을 지웁니다.
    async post(id) {
      await wipe('comments', F.where('parent', '==', id));
      await wipe('posts', F.where(F.documentId(), '==', id));
    },
    // 한 회원이 쓴 글, 그 글에 달린 댓글, 쓴 댓글을 모두 지웁니다. 관리자만 할 수 있습니다. 도중에 끊기면 다시 눌러 이어서 지웁니다.
    async member(uid) {
      const mine = F.where('uid', '==', uid);
      await wipe('comments', mine);
      for (let last; ;) {
        const { docs } = await F.getDocs(F.query(F.collection(db, 'posts'), mine, F.orderBy(F.documentId()), ...(last ? [F.startAfter(last)] : []), F.limit(50)));
        await Promise.all(docs.map((d) => wipe('comments', F.where('parent', '==', d.id))));
        if (docs.length < 50) break;
        last = docs.at(-1);
      }
      await wipe('posts', mine);
    },
  };
}
