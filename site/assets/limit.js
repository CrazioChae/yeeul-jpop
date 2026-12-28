// 한 사람이 할 수 있는 횟수와 경험치. 글, 댓글, 고치기, 좋아요, 신고, 출석을 저장할 때 회원 기록에 함께 적고, firestore.rules가 확인합니다. 숫자는 firestore.rules와 같아야 합니다.
// 관리자는 횟수 제한이 없습니다. 협업 문의와 제보의 하루 한 번은 board-firebase.js의 send에 있습니다.
import { dayNo } from './design.js';
export const DAILY = { write: 100, first: 20, report: 10, mute: 30 }; // write는 글, 댓글, 고치기를 합친 수, first는 가입하고 24시간 동안
// 등급. 경험치(xp)를 채우면 오르고, 하루에 누를 수 있는 좋아요(like), 올릴 수 있는 글(post)과 댓글(talk)이 늘어납니다. gap은 다음 글까지 기다리는 분입니다. 이름은 문구/14-회원.md에서 옵니다.
export const GRADES = [
  { xp: 0, like: 3, post: 1, gap: 60, talk: 10 },
  { xp: 50, like: 5, post: 2, gap: 60, talk: 15 },
  { xp: 240, like: 7, post: 5, gap: 30, talk: 30 },
  { xp: 800, like: 10, post: 10, gap: 20, talk: 40 },
  { xp: 1600, like: 15, post: 15, gap: 10, talk: 50 },
  { xp: 3000, like: 20, post: 20, gap: 10, talk: 60 },
];
// 한 번에 얻는 경험치(GIVE)와, 하루에 경험치를 주는 횟수(PAID). 출석은 하루에 한 번입니다.
export const GIVE = { day: 8, post: 3, talk: 1, like: 1 }, PAID = { post: 1, talk: 2, like: 2 };
const KEYS = { like: ['lDay', 'lN'], post: ['pDay', 'pN'], talk: ['cDay', 'cN'] }; // 회원 기록에서 날짜와 횟수를 적는 칸
const DAY = 864e5, today = () => Number(dayNo());

export const levelOf = (xp) => Math.max(1, GRADES.findLastIndex((g) => xp >= g.xp) + 1);
// 회원 기록의 경험치. 경험치를 두기 전에 가입한 사람은 출석 하루를 8로 바꿔 셉니다.
export const xpOf = (x) => x?.xp ?? (x?.days ?? 0) * GIVE.day;
// 오늘 몇 번째인지. x는 저장된 기록이고, 날이 바뀌었으면 1부터 다시 셉니다.
export const nth = (x, day, dayKey, nKey) => (x?.[dayKey] === day ? (x[nKey] ?? 0) + 1 : 1);
export const writeMax = (joined, now = Date.now()) => (now - joined < DAY ? DAILY.first : DAILY.write);
// 오늘 남은 횟수(left)와 하루 횟수(max). x는 회원 기록입니다. 취소한 좋아요와 지운 글, 댓글도 쓴 것으로 셉니다.
export function quota(x) {
  const g = GRADES[levelOf(xpOf(x)) - 1], day = today();
  return Object.fromEntries(Object.entries(KEYS).map(([k, keys]) => [k, { left: Math.max(0, g[k] + 1 - nth(x, day, ...keys)), max: g[k] }]));
}
// 일일 퀘스트. 오늘 경험치를 얻은 횟수(n)와 하루에 얻을 수 있는 횟수(max), 다 하면 얻는 경험치(xp)입니다. x는 회원 기록입니다.
export function quests(x) {
  const day = today(), one = (kind, n, max) => ({ kind, n: Math.min(n, max), max, xp: GIVE[kind] * max });
  return [one('day', x?.day === day ? 1 : 0, 1), ...['post', 'like', 'talk'].map((k) => one(k, nth(x, day, ...KEYS[k]) - 1, PAID[k]))];
}
// 다음 글을 쓸 수 있는 때. 지금 쓸 수 있으면 null입니다. at은 마지막으로 글을 올린 때, gap은 등급마다 기다리는 분입니다.
export const nextPost = (at, gap = GRADES[0].gap, now = Date.now()) => (at && at.getTime() + gap * 6e4 > now ? new Date(at.getTime() + gap * 6e4) : null);

// 가입하고 24시간이 지난 회원의 신고만 글을 숨기는 데 셉니다. 기기의 시계가 조금 틀려도 저장소가 거절하지 않게 1시간을 더 둡니다.
export const trusted = (joined, now = Date.now()) => now - joined > DAY + 36e5;

export function limits(F, db) {
  // 얻은 경험치를 더해 적을 것. 등급이 오르면 그때(lvAt)를 함께 적습니다. 왼쪽 메뉴의 알림에 보입니다.
  const grow = (x, gain) => {
    const xp = xpOf(x) + gain;
    return { xp, ...(levelOf(xp) > levelOf(xp - gain) && { lvAt: F.serverTimestamp() }) };
  };
  // 횟수를 하나 쓸 때 적을 것과 얻는 경험치. 하루 횟수를 다 썼으면 오류를 냅니다.
  const spend = (x, kind, admin) => {
    const { left, max } = quota(x)[kind], day = today(), n = nth(x, day, ...KEYS[kind]), [dayKey, nKey] = KEYS[kind];
    if (!admin && !left) throw Object.assign(new Error({ like: 'noLike', post: 'noPost', talk: 'noTalk' }[kind]), { max });
    return { gain: n <= PAID[kind] ? GIVE[kind] : 0, stamp: { [dayKey]: day, [nKey]: n } };
  };
  // 아래의 write, like, attend는 회원 기록에 적을 것(stamp)과 이번에 얻는 경험치(gain)를 돌려줍니다.
  return {
    // what은 이번에 쓰는 문서입니다(posts_번호, comments_번호, edit_번호). 하루 개수를 넘으면 daily, 등급의 글이나 댓글을 다 썼으면 noPost나 noTalk, 글 간격이 모자라면 gap 오류를 냅니다.
    async write(uid, what, admin) {
      const x = (await F.getDocFromServer(F.doc(db, 'users', uid))).data(), now = F.serverTimestamp();
      const wDay = today(), wN = nth(x, wDay, 'wDay', 'wN'), kind = what.startsWith('posts_') ? 'post' : what.startsWith('comments_') ? 'talk' : null;
      const { gain, stamp } = kind ? spend(x, kind, admin) : { gain: 0, stamp: {} };
      const until = kind === 'post' && nextPost(x.postAt?.toDate(), GRADES[levelOf(xpOf(x)) - 1].gap);
      if (!admin && until) throw Object.assign(new Error('gap'), { until });
      if (!admin && wN > writeMax(x.joinedAt.toMillis())) throw new Error('daily');
      return { gain, stamp: { lastAt: now, lastId: what, wDay, wN, ...stamp, ...(kind === 'post' && { postAt: now }), ...grow(x, gain) } };
    },
    // 어떤 글에 처음 좋아요를 누를 때. x는 지금 회원 기록입니다. 취소했다가 다시 누르는 것은 세지 않습니다(likes.js).
    like(x, id, admin) {
      const { gain, stamp } = spend(x, 'like', admin);
      return { gain, stamp: { likeAt: F.serverTimestamp(), likeId: id, ...stamp, ...grow(x, gain) } };
    },
    // 출석. 하루에 한 번입니다.
    attend: (x) => ({ gain: GIVE.day, stamp: { days: (x.days ?? 0) + 1, day: today(), ...grow(x, GIVE.day) } }),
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
