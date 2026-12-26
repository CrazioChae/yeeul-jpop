// 한 사람이 할 수 있는 횟수. 글, 댓글, 고치기, 좋아요, 신고를 저장할 때 회원 기록에 함께 적고, firestore.rules가 확인합니다. 숫자는 firestore.rules와 같아야 합니다.
// 관리자는 제한이 없습니다. 협업 문의와 제보의 하루 한 번은 board-firebase.js의 send에 있습니다.
import { dayNo } from './design.js';
export const DAILY = { write: 60, first: 20, like: 100, report: 10, mute: 30 }; // first는 가입하고 24시간 동안
export const POST_GAP = 36e5; // 글은 한 시간에 하나
const DAY = 864e5;

// 오늘 몇 번째인지. x는 저장된 기록이고, 날이 바뀌었으면 1부터 다시 셉니다.
export const nth = (x, day, dayKey, nKey) => (x?.[dayKey] === day ? x[nKey] + 1 : 1);
export const writeMax = (joined, now = Date.now()) => (now - joined < DAY ? DAILY.first : DAILY.write);
// 다음 글을 쓸 수 있는 때. 지금 쓸 수 있으면 null입니다. at은 마지막으로 글을 올린 때입니다.
export const nextPost = (at, now = Date.now()) => (at && at.getTime() + POST_GAP > now ? new Date(at.getTime() + POST_GAP) : null);

// 가입하고 24시간이 지난 회원의 신고만 글을 숨기는 데 셉니다. 기기의 시계가 조금 틀려도 저장소가 거절하지 않게 1시간을 더 둡니다.
export const trusted = (joined, now = Date.now()) => now - joined > DAY + 36e5;

export function limits(F, db) {
  const today = () => Number(dayNo());
  return {
    // 회원 기록에 적을 것. what은 이번에 쓰는 문서입니다(posts_번호, comments_번호, edit_번호). 하루 개수를 넘으면 daily, 글 간격이 모자라면 gap 오류를 냅니다.
    async write(uid, what, admin) {
      const x = (await F.getDocFromServer(F.doc(db, 'users', uid))).data(), now = F.serverTimestamp();
      const wDay = today(), wN = nth(x, wDay, 'wDay', 'wN'), post = what.startsWith('posts_'), until = post && nextPost(x.postAt?.toDate());
      if (!admin && until) throw Object.assign(new Error('gap'), { until });
      if (!admin && wN > writeMax(x.joinedAt.toMillis())) throw new Error('daily');
      return { lastAt: now, lastId: what, wDay, wN, ...(post && { postAt: now }) };
    },
    // 좋아요를 누를 때 적을 것. x는 지금 회원 기록입니다.
    like(x, id, admin) {
      const lDay = today(), lN = nth(x, lDay, 'lDay', 'lN');
      if (!admin && lN > DAILY.like) throw new Error('daily');
      return { likeAt: F.serverTimestamp(), likeId: id, lDay, lN };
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

// 저장하는 일(save)을 새 규칙의 모양으로 해 보고, 거절되면 글 시각(postAt)을 빼고 한 번 더 합니다.
// 화면을 먼저 공개하고 규칙을 나중에 올리는 동안에만 필요합니다. 규칙을 올린 뒤에는 지워도 됩니다(새 규칙은 postAt이 없는 글을 거절합니다).
export async function either(stamp, save) {
  try { return await save(stamp); } catch (e) {
    if (e.code !== 'permission-denied' || !stamp.postAt) throw e;
    const { postAt, ...old } = stamp;
    return save(old);
  }
}
