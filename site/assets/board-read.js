// 게시판 글을 읽습니다. 로그인하지 않아도 볼 수 있어 Firebase 도구 없이 주소로 바로 불러옵니다.
// 볼 수 있는 글은 firebase/firestore.rules가 정합니다(숨긴 글은 오지 않습니다).
import { firestore } from './design.js';
import { sanitizePosts } from './yt-post.js';
const PAGE = 20;
const value = (v) => ('integerValue' in v ? Number(v.integerValue) : 'timestampValue' in v ? new Date(v.timestampValue) : v.stringValue ?? v.booleanValue ?? null);

export function reader(config) {
  const base = firestore(config);
  const call = async (path, body) => {
    const res = await fetch(`${base}${path}?key=${config.apiKey}`, { signal: AbortSignal.timeout(10000), cache: 'no-store', ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`board ${res.status}`);
    return res.json();
  };
  const rows = async (col, where, limit, after) => {
    const filters = Object.entries(where).map(([fieldPath, v]) => ({ fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: v } }));
    const got = await call(':runQuery', { structuredQuery: {
      from: [{ collectionId: col }],
      where: { compositeFilter: { op: 'AND', filters } },
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      ...(after && { startAt: { before: false, values: [{ referenceValue: `projects/${config.projectId}/databases/(default)/documents/${col}/${after}` }] } }),
      limit,
    } });
    return got.flatMap(({ document: d }) => {
      if (!d) return [];
      const x = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, value(v)]));
      return [{ ...x, id: d.name.split('/').pop(), col, at: x.createdAt }];
    });
  };
  const shown = { hidden: { booleanValue: false } };
  return {
    // 글 번호가 최신순이라 번호 순서대로 읽으면 새 글부터 나옵니다.
    // 게시판을 나누기 전에 운영자가 쓴 글에는 board가 없어, 채널주 게시판은 운영자 글에서 이용자 게시판 글을 뺍니다.
    async list(board, after) {
      const got = await rows('posts', { ...(board === 'user' ? { board: { stringValue: 'user' } } : { staff: { booleanValue: true } }), ...shown }, PAGE, after);
      return { items: got.filter((x) => board === 'user' || x.board !== 'user'), last: got.at(-1)?.id, oldest: got.at(-1)?.at, more: got.length === PAGE };
    },
    comments: (parent) => rows('comments', { parent: { stringValue: parent }, ...shown }, 100),
    async youtube() { const d = await call('/settings/youtube'); return d ? sanitizePosts(JSON.parse(d.fields.json.stringValue)) : []; },
  };
}
