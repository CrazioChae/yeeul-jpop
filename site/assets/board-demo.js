// 내 컴퓨터에서 게시판 모양을 볼 때만 씁니다. 저장하지 않고, 공개한 홈페이지에서는 불러오지 않습니다.
export async function connect(_, onUser) {
  const me = { uid: 'me', name: '', admin: true };
  let n = 0;
  const make = (x) => ({ id: String(++n), col: x.parent ? 'comments' : 'posts', staff: false, hidden: false, reports: 0, at: new Date(Date.now() - (9 - n) * 36e5), ...x });
  let all = [
    make({ uid: 'a', name: '견본 이용자 1', title: '견본 글입니다', tag: '일상', body: '게시판이 어떻게 보이는지 확인하는 글입니다.\n줄을 바꿔도 그대로 나옵니다.' }),
    make({ uid: 'b', name: '견본 이용자 2', title: '댓글이 있는 견본 글', tag: '곡 추천', body: '아래에 견본 댓글이 있습니다.' }),
    make({ uid: 'a', name: '견본 이용자 1', parent: '2', body: '견본 댓글입니다. 아래에서 대댓글을 펼쳐 볼 수 있어요!' }),
    make({ uid: 'b', name: '견본 이용자 2', parent: '2', replyTo: '3', body: '저도 이 곡 진짜 좋아해요!' }),
    make({ uid: 'a', name: '견본 이용자 1', parent: '2', replyTo: '3', body: '@견본 이용자 2 라이브 버전도 꼭 들어보세요 🙌' }),
    make({ uid: 'd', name: '예을이팬', parent: '2', replyTo: '3', body: '추천 감사합니다! 플레이리스트에 바로 넣었어요.' }),
    make({ uid: 'c', name: '견본 이용자 3', title: '신고로 숨긴 견본 글', body: '운영자에게만 보입니다.', hidden: true, reports: 3 }),
  ];
  const reported = new Set();
  const show = (f) => all.filter(f).map((x) => ({ ...x }));
  setTimeout(() => onUser({ state: 'out' }));
  return {
    login: async () => onUser(me.name ? { state: 'in', me } : { state: 'new' }),
    logout: async () => onUser({ state: 'out' }),
    join: async (name) => { if (all.some((x) => x.name.replace(/[ _]/g, '') === name.replace(/[ _]/g, ''))) throw new Error('taken'); me.name = name; onUser({ state: 'in', me }); },
    list: async () => ({ items: show((x) => !x.parent && !x.hidden).reverse(), more: false }),
    photos: async (x) => (x.pics ?? []).map((u) => URL.createObjectURL(new Blob([u], { type: 'image/jpeg' }))),
    comments: async (parent) => show((x) => x.parent === parent && !x.hidden),
    hidden: async () => show((x) => x.hidden),
    add: async ({ photos = [], ...x }) => { all.push(make({ ...x, ...(photos.length && { photos: photos.length, pics: photos }), uid: 'me', name: me.name, staff: true, at: new Date() })); },
    remove: async (x) => { all = all.filter((y) => y.id !== x.id && y.parent !== x.id); },
    report: async (x) => { if (reported.has(x.id)) throw new Error('already'); reported.add(x.id); },
    restore: async (x) => { all.find((y) => y.id === x.id).hidden = false; },
    ban: async () => {},
    leave: async () => { all = all.filter((x) => x.uid !== 'me'); me.name = ''; onUser({ state: 'out' }); },
  };
}
