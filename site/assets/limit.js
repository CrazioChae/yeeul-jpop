// 도배를 막는 하루 개수. 글, 댓글, 고치기, 좋아요, 신고를 저장할 때 회원 기록에 함께 적고, firestore.rules가 확인합니다. 숫자는 firestore.rules와 같아야 합니다.
import { dayNo } from './design.js';
export const DAILY = { write: 60, first: 20, like: 100, report: 10 }; // first는 가입하고 24시간 동안
const DAY = 864e5;

// 오늘 몇 번째인지. x는 저장된 기록이고, 날이 바뀌었으면 1부터 다시 셉니다.
export const nth = (x, day, dayKey, nKey) => (x?.[dayKey] === day ? x[nKey] + 1 : 1);
export const writeMax = (joined, now = Date.now()) => (now - joined < DAY ? DAILY.first : DAILY.write);

// 가입하고 24시간이 지난 회원의 신고만 글을 숨기는 데 셉니다. 기기의 시계가 조금 틀려도 저장소가 거절하지 않게 1시간을 더 둡니다.
export const trusted = (joined, now = Date.now()) => now - joined > DAY + 36e5;

export function limits(F, db) {
  const today = () => Number(dayNo());
  // 새 규칙을 올리기 전에는 예전 모양으로 저장합니다. gate는 새 규칙에서만 읽을 수 있습니다. 새 규칙을 올린 뒤에는 이 확인을 지워도 됩니다.
  const strict = () => F.getDocFromServer(F.doc(db, 'gate', 'contact')).then(() => true, (e) => { if (e.code === 'permission-denied') return false; throw e; });
  return {
    // 회원 기록에 적을 것. what은 이번에 쓰는 문서입니다(posts_번호, comments_번호, edit_번호). 하루 개수를 넘으면 daily 오류를 냅니다.
    async write(uid, what, admin) {
      const [on, d] = await Promise.all([strict(), F.getDocFromServer(F.doc(db, 'users', uid))]), lastAt = F.serverTimestamp();
      if (!on) return { lastAt };
      const x = d.data(), wDay = today(), wN = nth(x, wDay, 'wDay', 'wN');
      if (!admin && wN > writeMax(x.joinedAt.toMillis())) throw new Error('daily');
      return { lastAt, lastId: what, wDay, wN };
    },
    strict,
    // 좋아요를 누를 때 적을 것. x는 지금 회원 기록입니다.
    like(x, id) {
      const lDay = today(), lN = nth(x, lDay, 'lDay', 'lN');
      if (lN > DAILY.like) throw new Error('daily');
      return { likeAt: F.serverTimestamp(), likeId: id, lDay, lN };
    },
    // 신고할 때 적을 것
    report(x, id) {
      const rDay = today(), rN = nth(x, rDay, 'rDay', 'rN');
      if (rN > DAILY.report) throw new Error('daily');
      return { reportAt: F.serverTimestamp(), reportId: id, rDay, rN };
    },
  };
}
