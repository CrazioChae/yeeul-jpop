// 내 컴퓨터에서 게시판 모양을 볼 때만 씁니다. 저장하지 않고, 공개한 홈페이지에서는 불러오지 않습니다.
// 관리자로 보입니다. 회원 화면을 보려면 localStorage의 yeeul-demo에 경험치(예: 128)를 적고 다시 엽니다.
import { heldLikes } from './likes.js';
import { limits, quests, quota } from './limit.js';
export async function connect(_, onUser) {
  const xp = Number(localStorage.getItem('yeeul-demo') ?? NaN), old = new Date(Date.now() - 40 * 864e5);
  const me = { uid: 'me', name: '', admin: Number.isNaN(xp), joined: old, days: 4, xp: xp || 0, nameAt: null, postAt: null, mute: [] };
  let record = { xp: me.xp, days: 4, joinedAt: { toMillis: () => +old } };
  const limit = limits({ doc: () => 0, getDocFromServer: async () => ({ data: () => record }), serverTimestamp: () => ({ toDate: () => new Date() }) }), held = heldLikes('me', () => sessionStorage);
  held.clear();
  const earn = ({ gain, stamp }) => {
    record = { ...record, ...stamp, ...(stamp.postAt && { postAt: { toDate: () => me.postAt } }) };
    Object.assign(me, { xp: stamp.xp, days: record.days, ...(stamp.postAt && { postAt: new Date() }) });
    if (gain) document.dispatchEvent(new CustomEvent('yeeul-xp', { detail: { from: stamp.xp - gain, to: stamp.xp, gain } }));
  };
  const enter = () => { const got = record.day ? null : limit.attend(record); if (got) { record = { ...record, ...got.stamp }; me.xp = got.stamp.xp; } onUser({ state: 'in', me }); if (got) earn(got); };
  let n = 0;
  const make = (x) => ({ id: String(++n), col: x.parent ? 'comments' : 'posts', staff: false, hidden: false, reports: 0, at: new Date(Date.now() - (9 - n) * 36e5), ...x });
  let all = [
    make({ uid: 'a', name: '견본 이용자 1', title: '견본 글입니다', likes: 4, tag: '자유', body: '게시판이 어떻게 보이는지 확인하는 글입니다.\n줄을 바꿔도 그대로 나옵니다.' }),
    make({ uid: 'b', name: '견본 이용자 2', title: '댓글이 있는 견본 글', tag: '곡·영상', body: '아래에 견본 댓글이 있습니다.' }),
    make({ uid: 'a', name: '견본 이용자 1', parent: '2', body: '견본 댓글입니다. 아래에서 대댓글을 펼쳐 볼 수 있어요!' }),
    make({ uid: 'b', name: '견본 이용자 2', parent: '2', replyTo: '3', body: '저도 이 곡 진짜 좋아해요!' }),
    make({ uid: 'a', name: '견본 이용자 1', parent: '2', replyTo: '3', body: '@견본 이용자 2 라이브 버전도 꼭 들어보세요 🙌' }),
    make({ uid: 'd', name: '예을이팬', parent: '2', replyTo: '3', body: '추천 감사합니다! 플레이리스트에 바로 넣었어요.' }),
    make({ uid: 'c', name: '견본 이용자 3', title: '신고로 숨긴 견본 글', body: '운영자에게만 보입니다.', hidden: true, reports: 3 }),
    make({ uid: 'd', name: '견본 이용자 4', title: '작성자가 삭제한 견본 글', tag: '자유', body: '삭제한 뒤 30일 동안 운영자에게만 보입니다.', hidden: true, gone: true, goneBy: 'self', goneAt: new Date(Date.now() - 2 * 864e5) }),
    make({ uid: 'e', name: '견본 탈퇴자', title: '탈퇴하면서 삭제된 견본 글', tag: '자유', body: '되살릴 수 없습니다.', hidden: true, gone: true, goneBy: 'left', goneAt: new Date(Date.now() - 9 * 864e5) }),
  ];
  const reported = new Set(), ever = new Set(), stops = new Map();
  const find = (x) => all.find((y) => y.id === x.id);
  const show = (f) => all.filter(f).map((x) => ({ ...x }));
  setTimeout(() => onUser({ state: 'out' }));
  return {
    login: async () => (me.name ? enter() : onUser({ state: 'new' })),
    logout: async () => onUser({ state: 'out' }),
    join: async (name) => { if (all.some((x) => x.name.replace(/[ _]/g, '') === name.replace(/[ _]/g, ''))) throw new Error('taken'); me.name = name; enter(); },
    pins: async (board) => show((x) => board === 'user' && x.pin && !x.hidden),
    get: async (id) => show((x) => x.id === id && !x.hidden)[0] ?? null,
    heldLike: (id) => { const mine = held.get(id); return mine && { on: mine.on, shift: mine.on - mine.kept }; },
    liked: async (x) => !!held.get(x.id)?.on,
    like: async (x, on) => {
      if (ever.has(x.id)) { held.put(x.id, { ...held.get(x.id), on }); return (x.likes ?? 0) + (on ? 1 : -1); }
      const got = limit.like(record, x.id, me.admin);
      ever.add(x.id);
      held.put(x.id, { day: got.stamp.lDay, kept: true, on: true });
      find(x).likes = (find(x).likes ?? 0) + 1;
      earn(got);
      return find(x).likes;
    },
    hots: async () => show((x) => x.likes >= 3 && !x.hidden),
    edit: async (x, to) => { Object.assign(find(x), to, { editedAt: new Date() }); },
    retag: async (x, tag) => { find(x).tag = tag; },
    pin: async (x, on) => { find(x).pin = on; },
    count: async (arg, uid = 'me') => ['posts', 'comments'].includes(arg) ? show((x) => x.uid === uid && x.col === arg && !x.hidden).length : show((x) => x.parent === arg && !x.hidden).length,
    mine: async (col) => ({ items: show((x) => x.uid === 'me' && x.col === col).map((x) => ({ ...x, title: x.title ?? show((y) => y.id === x.parent)[0]?.title })) }),
    async by(name, col) { return this.wrote(show((x) => x.name === name)[0]?.uid, col); },
    wrote: async (uid, col) => ({ items: show((x) => x.uid === uid && x.col === col && !x.hidden).reverse().map((x) => ({ ...x, title: x.title ?? show((y) => y.id === x.parent)[0]?.title })) }),
    uidOf: async () => null,
    wiped: async (uid) => ({ items: show((x) => x.uid === uid && x.hidden), next: null }),
    member: async (uid) => { const [x] = show((y) => y.uid === uid); return { uid, key: uid, name: x?.name, joined: old, days: 34, xp: uid === 'me' ? me.xp : 520, staff: uid === 'me' && me.admin, left: uid === 'e' ? new Date(Date.now() - 9 * 864e5) : null, away: uid === 'e', stop: stops.get(uid) ?? null }; },
    rename: async (name) => { me.name = name; all.forEach((x) => { if (x.uid === 'me') x.name = name; }); },
    news: async () => [],
    quota: () => (me.admin ? null : quota(record)),
    quests: () => quests(record),
    alerts: async () => [
      { kind: 'reply', post: '2', name: '예을이팬', text: '저도 그 노래 좋아해요!', at: new Date(Date.now() - 6e5), fresh: true }, { kind: 'like', post: '1', likes: 4, text: '견본 글입니다', at: new Date(Date.now() - 36e5), fresh: true },
      { kind: 'level', at: new Date(Date.now() - 864e5) }, { kind: 'comment', post: '1', name: '견본 이용자 2', text: '견본 댓글입니다.', at: new Date(Date.now() - 2 * 864e5) },
    ].filter((x) => !me.mute.includes(x.kind)),
    mute: async (list) => { me.mute = list; },
    inbox: async () => [],
    seen: async () => {},
    desk: async () => ({ pc: async () => ({ state: 'gone' }), savePush: async () => {}, dropPush: async () => {} }),
    list: async (_after, board) => ({ items: show((x) => !x.parent && !x.hidden && board === 'user').reverse(), more: false }),
    photos: async (x) => (x.pics ?? []).map((u) => URL.createObjectURL(new Blob([u], { type: 'image/jpeg' }))),
    comments: async (parent) => show((x) => x.parent === parent && !x.hidden),
    hidden: async () => show((x) => x.hidden && !x.gone),
    gone: async () => ({ items: show((x) => x.gone).sort((a, b) => b.goneAt - a.goneAt), next: null }),
    hide: async (x) => { find(x).hidden = true; },
    revive: async (x) => { for (const y of all) if (y.id === x.id || (y.parent === x.id && y.goneBy === 'post')) Object.assign(y, { hidden: false, gone: false }); },
    erase: async (x) => { all = all.filter((y) => y.id !== x.id && y.parent !== x.id); },
    add: async ({ photos = [], thumb, ...x }) => { earn(await limit.write('me', x.parent ? 'comments_1' : 'posts_1', me.admin)); all.push(make({ ...x, ...(photos.length && { photos: photos.length, pics: photos, thumb: btoa(String.fromCharCode(...thumb)) }), uid: 'me', name: me.name, staff: me.admin, at: new Date() })); },
    remove: async (x) => { for (const y of all) if (!y.gone && (y.id === x.id || y.parent === x.id)) Object.assign(y, { hidden: true, gone: true, goneAt: new Date(), goneBy: y.id !== x.id ? 'post' : x.uid === 'me' ? 'self' : 'admin' }); },
    report: async (x) => { if (reported.has(x.id)) throw new Error('already'); reported.add(x.id); },
    restore: async (x) => { all.find((y) => y.id === x.id).hidden = false; },
    unban: async ({ uid }) => { stops.delete(uid); },
    ban: async (x, days) => { stops.set(x.uid, days ? new Date(Date.now() + days * 864e5) : 'ever'); },
    sweep: async (x) => { for (const y of all) if (!y.gone && y.uid === x.uid) Object.assign(y, { hidden: true, gone: true, goneAt: new Date(), goneBy: 'admin' }); },
    leave: async () => { all = all.filter((x) => x.uid !== 'me'); me.name = ''; onUser({ state: 'out' }); },
  };
}
