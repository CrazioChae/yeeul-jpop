// 게시판 글을 읽습니다. 로그인하지 않아도 볼 수 있어 Firebase 도구 없이 주소로 바로 불러옵니다.
// 볼 수 있는 글은 firebase/firestore.rules가 정합니다(숨긴 글은 오지 않습니다).
import { firestore } from './design.js';
const PAGE = 20;
const value = (v) => ('mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, value(x)])) : 'integerValue' in v ? Number(v.integerValue) : 'timestampValue' in v ? new Date(v.timestampValue) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(value) : v.stringValue ?? v.booleanValue ?? v.bytesValue ?? null);

export function reader(config) {
  const base = firestore(config);
  const call = async (path, body) => {
    const res = await fetch(`${base}${path}?key=${config.apiKey}`, { signal: AbortSignal.timeout(10000), cache: 'no-store', ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`board ${res.status}`);
    return res.json();
  };
  const only = (where) => ({ compositeFilter: { op: 'AND', filters: Object.entries(where).map(([fieldPath, v]) => ({ fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: v } })) } });
  const item = (col, d) => { const x = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, value(v)])); return { ...x, id: d.name.split('/').pop(), col, at: x.createdAt }; };
  const rows = async (col, where, limit, after) => {
    const got = await call(':runQuery', { structuredQuery: {
      from: [{ collectionId: col }],
      where: only(where),
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      ...(after && { startAt: { before: false, values: [{ referenceValue: `projects/${config.projectId}/databases/(default)/documents/${col}/${after}` }] } }),
      limit,
    } });
    return got.flatMap(({ document: d }) => (d ? [item(col, d)] : []));
  };
  // 글 번호는 최신순이라, 예약한 소식은 지금보다 앞 번호입니다. 정한 시각이 될 때까지 건너뜁니다. 기기의 시계가 조금 늦을 수 있어 1분을 더 봅니다.
  const soon = () => String(9999999999999 - Date.now() - 6e4).padStart(13, '0');
  const shown = { hidden: { booleanValue: false } }, of = (board) => ({ ...shown, board: { stringValue: board } });
  return {
    // 글 번호가 최신순이라 번호 순서대로 읽으면 새 글부터 나옵니다.
    async list(after, board) {
      const got = await rows('posts', of(board), PAGE, after ?? (board === 'news' ? soon() : undefined));
      return { items: got, last: got.at(-1)?.id, oldest: got.at(-1)?.at, more: got.length === PAGE };
    },
    pins: (board) => rows('posts', { ...of(board), pin: { booleanValue: true } }, 3),
    // 좋아요가 많은 글. 새 글부터 20개까지 봅니다.
    hots: () => rows('posts', { ...of('user'), hot: { booleanValue: true } }, 20),
    // 주소로 연 글 하나. 지웠거나 숨긴 글이면 null입니다.
    get: async (id) => { try { const d = await call(`/posts/${id}`); return d && item('posts', d); } catch (e) { if (e.message === 'board 403') return null; throw e; } },
    // 보이는 글의 댓글 수만 셉니다. 100개까지 셉니다.
    async count(parent) {
      const [got] = await call(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: 'comments' }], where: only({ parent: { stringValue: parent }, ...shown }), limit: 100 }, aggregations: [{ alias: 'n', count: {} }] } });
      return Number(got.result.aggregateFields.n.integerValue);
    },
    // 사진은 글을 펼칠 때만 읽습니다.
    photos: async (x) => (await Promise.all(Array.from({ length: x.photos ?? 0 }, (_, i) => call(`/photos/${x.id}_${i}`)))).filter(Boolean).map((d) => `data:image/jpeg;base64,${d.fields.data.bytesValue}`),
    comments: (parent) => rows('comments', { parent: { stringValue: parent }, ...shown }, 100),
    // 저장소가 멈췄을 때(무료 한도를 다 썼을 때) 보일 최근 글. 배포할 때 scripts/board.mjs가 만듭니다. 댓글은 없습니다.
    async saved() {
      const res = await fetch('data/board.json', { signal: AbortSignal.timeout(10000), cache: 'no-cache' });
      if (!res.ok) throw new Error(`saved ${res.status}`);
      return (await res.json()).map((x) => ({ ...x, col: 'posts', at: new Date(x.at), ...(x.editedAt && { editedAt: new Date(x.editedAt) }), saved: true }));
    },
  };
}
