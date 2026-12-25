// 내 컴퓨터에서 관리자 페이지 모양을 볼 때만 씁니다. 저장하지 않고, 공개한 홈페이지에서는 불러오지 않습니다.

export async function connect(_, onUser) {
  const ago = (h) => new Date(Date.now() - h * 36e5);
  let all = [
    { id: '1', name: '견본 담당자', company: '견본 공연기획', email: 'sample1@example.com', tel: '02-000-0000', type: '공연·행사', message: '내년 봄 공연 소개 영상을 함께 만들고 싶습니다.\n일정과 방식을 상의드리고 싶습니다.', state: 'new', at: ago(2) },
    { id: '2', name: '견본 개인', company: '', email: 'sample2@example.com', tel: '', type: '콘텐츠 제작', message: '가사 해석 콘텐츠를 함께 만들어 보고 싶습니다.', state: 'read', at: ago(30) },
    { id: '3', name: '견본 매니저', company: '견본 레이블', email: 'sample3@example.com', tel: '', type: '아티스트·음원 소개', message: '신곡 소개를 문의드립니다.', state: 'done', at: ago(400 * 24) },
  ];
  let bans = [
    { key: 'a', name: '견본 이용자 1', at: ago(5), until: ago(-67), appeal: '견본 제보입니다. 다른 사람이 먼저 쓴 글을 확인해 주세요.', appealAt: ago(1) },
    { key: 'b', name: '견본 이용자 2', at: ago(50), until: null, appeal: '' },
  ];
  let old = 1;
  setTimeout(() => onUser({ state: 'in', email: '', uid: '' }));
  return {
    contacts: async () => ({ items: all.map((x) => ({ ...x })), next: null }),
    mark: async (id, state) => { all.find((x) => x.id === id).state = state; },
    remove: async (id) => { all = all.filter((x) => x.id !== id); if (id === '3') old = 0; },
    old: async () => old,
    bans: async () => bans,
    unban: async (key) => { bans = bans.filter((x) => x.key !== key); },
    lefts: async () => [{ key: 'c', name: '견본 탈퇴자', at: ago(20) }],
    black: async (x) => { bans = [{ ...x, at: new Date(), until: null, appeal: '' }, ...bans]; },
    visits: async () => 12,
    clearOld: async () => { all = all.filter((x) => x.id !== '3'); old = 0; },
  };
}
