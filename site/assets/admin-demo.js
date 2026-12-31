// 내 컴퓨터에서 관리자 페이지 모양을 볼 때만 씁니다. 저장하지 않고, 공개한 홈페이지에서는 불러오지 않습니다.

export async function connect(_, onUser) {
  const ago = (h) => new Date(Date.now() - h * 36e5);
  const inbox = (all) => ({
    list: async () => ({ items: all.map((x) => ({ ...x })), next: null }),
    fresh: async () => all.filter((x) => x.state === 'new').length,
    mark: async (id, state) => { all.find((x) => x.id === id).state = state; },
    remove: async (id) => { all = all.filter((x) => x.id !== id); },
    old: async () => all.filter((x) => x.at < ago(366 * 24)).length,
    clearOld: async () => { all = all.filter((x) => x.at >= ago(366 * 24)); },
  });
  const contacts = inbox([
    { id: '1', name: '견본 담당자', company: '견본 공연기획', email: 'sample1@example.com', tel: '02-000-0000', type: '공연·행사', message: '내년 봄 공연 소개 영상을 함께 만들고 싶습니다.\n일정과 방식을 상의드리고 싶습니다.', state: 'new', at: ago(2) },
    { id: '2', name: '견본 개인', company: '', email: 'sample2@example.com', tel: '', type: '콘텐츠 제작', message: '가사 해석 콘텐츠를 함께 만들어 보고 싶습니다.', state: 'read', at: ago(30) },
    { id: '3', name: '견본 매니저', company: '견본 레이블', email: 'sample3@example.com', tel: '', type: '아티스트·음원 소개', message: '신곡 소개를 문의드립니다.', state: 'done', at: ago(400 * 24) },
  ]);
  const tips = inbox([
    { id: '1', topic: '내한 공연·방송 소식 제보', link: 'https://example.com/live', note: '견본 제보입니다. 공연 일정이 바뀐 것 같습니다.', state: 'new', at: ago(4) },
    { id: '2', topic: '번역·자막 오류 제보', link: '', note: '견본 제보입니다. 두 번째 줄 번역을 확인해 주세요.', state: 'done', at: ago(50) },
  ]);
  let flagged = [
    { id: '9', col: 'posts', name: '견본 이용자 3', uid: 'c', title: '신고된 견본 글', body: '견본 글입니다.', reports: 3, hidden: true, at: ago(9) },
    { id: '8', col: 'comments', parent: '7', name: '견본 이용자 4', body: '신고된 견본 댓글입니다.', reports: 1, hidden: false, at: ago(12) },
  ];
  let bad = [{ id: '6', col: 'posts', name: '견본 이용자 5', title: '사진을 볼 수 없는 견본 글', body: '견본 글입니다.', photos: 1, hidden: false, at: ago(7) }];
  let bans = [
    { key: 'a', name: '견본 이용자 1', at: ago(5), until: ago(-67), appeal: '견본 제보입니다. 다른 사람이 먼저 쓴 글을 확인해 주세요.', appealAt: ago(1) },
    { key: 'b', name: '견본 이용자 2', at: ago(50), until: null, appeal: '' },
  ];
  let lockedAt = null;
  let drafts = [{ id: 'n1', title: '견본 아티스트, 내년 봄 새 앨범 발매', body: '견본 소식입니다.\n실제 기사가 아닙니다.', tag: '정보', sources: ['https://example.com/news'], at: ago(3) }], key = null, booked = [], pc = { state: 'ready', n: 1, doneAt: ago(3) };
  setTimeout(() => onUser({ state: 'in', email: '', uid: '' }));
  return {
    contacts,
    tips,
    flagged: async () => flagged,
    badPhotos: async () => bad,
    removePost: async ({ id }) => { bad = bad.filter((x) => x.id !== id); },
    reporters: async (x) => [
      { uid: 'r1', key: 'r1', name: '견본 신고자 1', at: ago(1), n: 9 }, { uid: 'r2', key: 'r2', name: '견본 신고자 2', at: ago(2), n: 1, fresh: true },
      { uid: 'r3', name: '', at: ago(3), n: 2 }, { uid: 'r4', key: 'r4', name: '견본 신고자 4', at: ago(200), n: 3, old: true, banned: true },
    ].slice(x.reports > 1 ? 0 : 3),
    ban: async (x, days) => { bans = [{ key: x.key, name: x.name, at: new Date(), until: days ? ago(-24 * days) : null, appeal: '' }, ...bans]; },
    clearFlag: async (x) => { flagged = flagged.filter((y) => y !== x); },
    hide: async (x) => { x.hidden = true; },
    drafts: async () => drafts,
    publish: async (x, draft, when) => { drafts = drafts.filter((y) => y !== draft); if (when) booked = [...booked, { ...x, id: String(when), at: new Date(when) }].sort((a, b) => a.at - b.at); },
    booked: async () => booked,
    unbook: async (x) => { booked = booked.filter((y) => y.id !== x.id); const back = { ...x, at: new Date() }; drafts = [back, ...drafts]; return back; },
    desk: { pc: async () => pc, ask: async () => { pc = { ...pc, state: 'busy' }; setTimeout(() => { pc = { state: 'ready', n: 0, doneAt: new Date() }; }, 25000); } },
    dropDraft: async (draft) => { drafts = drafts.filter((x) => x !== draft); },
    newsKey: async () => key,
    makeNewsKey: async () => { key = { key: '0'.repeat(64), at: new Date() }; },
    bans: async () => bans,
    unban: async (key) => { bans = bans.filter((x) => x.key !== key); },
    sweep: async () => {},
    locked: async () => lockedAt,
    lock: async () => { lockedAt = new Date(); },
    unlock: async () => { lockedAt = null; },
    lefts: async () => [{ key: 'c', uid: 'e', name: '견본 탈퇴자', at: ago(20) }],
    black: async (x) => { bans = [{ ...x, at: new Date(), until: null, appeal: '' }, ...bans]; },
    visits: async () => [...Array(30)].map((_, i) => ({ day: Math.floor((Date.now() + 324e5) / 864e5) - 29 + i, n: i < 4 ? null : i === 29 ? 12 : 18 + ((i * 17) % 29) })),
  };
}
