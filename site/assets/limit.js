// 한 사람이 할 수 있는 횟수. 글, 댓글, 고치기, 좋아요, 신고를 저장할 때 회원 기록에 함께 적고, firestore.rules가 확인합니다. 숫자는 firestore.rules와 같아야 합니다.
// 좋아요는 같은 글에 하루에 한 번입니다. 취소했다가 같은 날 다시 누를 수 없습니다. 관리자는 제한이 없습니다. 협업 문의와 제보의 하루 한 번은 board-firebase.js의 send에 있습니다.
import { dayNo } from './design.js';
export const DAILY = { write: 60, first: 20, report: 10, mute: 30 }; // first는 가입하고 24시간 동안
// 등급. 출석 일수(days)를 채우면 오르고, 하루에 누를 수 있는 좋아요(like)와 올릴 수 있는 글(post)이 늘어납니다. 이름은 문구/14-회원.md에서 옵니다.
export const GRADES = [{ days: 0, like: 5, post: 1 }, { days: 7, like: 10, post: 2 }, { days: 30, like: 15, post: 3 }, { days: 100, like: 20, post: 4 }, { days: 365, like: 25, post: 5 }];
export const levelOf = (days) => Math.max(1, GRADES.findLastIndex((g) => days >= g.days) + 1);
export const POST_GAP = 36e5; // 글은 한 시간에 하나
const DAY = 864e5;

// 오늘 몇 번째인지. x는 저장된 기록이고, 날이 바뀌었으면 1부터 다시 셉니다.
export const nth = (x, day, dayKey, nKey) => (x?.[dayKey] === day ? x[nKey] + 1 : 1);
export const writeMax = (joined, now = Date.now()) => (now - joined < DAY ? DAILY.first : DAILY.write);
// 오늘 남은 횟수(left)와 하루 횟수(max). x는 회원 기록입니다. 취소한 좋아요와 지운 글도 쓴 것으로 셉니다.
export function quota(x) {
  const { like, post } = GRADES[levelOf(x?.days ?? 0) - 1], day = Number(dayNo());
  const rest = (max, dayKey, nKey) => ({ left: Math.max(0, max + 1 - nth(x, day, dayKey, nKey)), max });
  return { like: rest(like, 'lDay', 'lN'), post: rest(post, 'pDay', 'pN') };
}
// 다음 글을 쓸 수 있는 때. 지금 쓸 수 있으면 null입니다. at은 마지막으로 글을 올린 때입니다.
export const nextPost = (at, now = Date.now()) => (at && at.getTime() + POST_GAP > now ? new Date(at.getTime() + POST_GAP) : null);

// 가입하고 24시간이 지난 회원의 신고만 글을 숨기는 데 셉니다. 기기의 시계가 조금 틀려도 저장소가 거절하지 않게 1시간을 더 둡니다.
export const trusted = (joined, now = Date.now()) => now - joined > DAY + 36e5;

export function limits(F, db) {
  const today = () => Number(dayNo());
  return {
    // 회원 기록에 적을 것. what은 이번에 쓰는 문서입니다(posts_번호, comments_번호, edit_번호). 하루 개수를 넘으면 daily, 오늘 올릴 수 있는 글을 다 올렸으면 noPost, 글 간격이 모자라면 gap 오류를 냅니다.
    async write(uid, what, admin) {
      const x = (await F.getDocFromServer(F.doc(db, 'users', uid))).data(), now = F.serverTimestamp();
      const wDay = today(), wN = nth(x, wDay, 'wDay', 'wN'), post = what.startsWith('posts_'), until = post && nextPost(x.postAt?.toDate());
      if (!admin && post && !quota(x).post.left) throw new Error('noPost');
      if (!admin && until) throw Object.assign(new Error('gap'), { until });
      if (!admin && wN > writeMax(x.joinedAt.toMillis())) throw new Error('daily');
      return { lastAt: now, lastId: what, wDay, wN, ...(post && { postAt: now, pDay: wDay, pN: nth(x, wDay, 'pDay', 'pN') }) };
    },
    // 좋아요를 누를 때 적을 것. x는 지금 회원 기록이고, lIds는 오늘 누른 글입니다. 오늘 이미 누른 글이면 again, 하루 횟수를 다 썼으면 noLike 오류를 냅니다.
    like(x, id, admin) {
      const lDay = today(), lN = nth(x, lDay, 'lDay', 'lN'), ids = (x?.lDay === lDay && x.lIds) || [];
      if (!admin && ids.includes(id)) throw new Error('again');
      if (!admin && !quota(x).like.left) throw new Error('noLike');
      return { likeAt: F.serverTimestamp(), likeId: id, lDay, lN, ...(!admin && { lIds: [...ids, id] }) };
    },
    // 신고할 때 적을 것
    report(x, id, admin) {
      const rDay = today(), rN = nth(x, rDay, 'rDay', 'rN');
      if (!admin && rN > DAILY.report) throw new Error('daily');
      return { reportAt: F.serverTimestamp(), reportId: id, rDay, rN };
    },
    // 알림을 끄거나 켤 때 적을 것
    mute(x) {
      const mDay = today(), mN = nth(x, mDay, 'mDay', 'mN');
      if (mN > DAILY.mute) throw new Error('daily');
      return { mDay, mN };
    },
  };
}
