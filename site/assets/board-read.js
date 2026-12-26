// 게시판 글을 저장소에서 바로 읽습니다. 로그인한 사람만 읽을 수 있습니다. 로그인하지 않은 사람은 board-file.js의 파일을 봅니다.
// 볼 수 있는 글은 firebase/firestore.rules가 정합니다(숨긴 글은 오지 않습니다). 파일을 만드는 scripts/board.mjs도 이 도구로 읽습니다.
import { firestore } from './design.js';
export const PAGE = 20;
const value = (v) => ('mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, value(x)])) : 'integerValue' in v ? Number(v.integerValue) : 'timestampValue' in v ? new Date(v.timestampValue) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(value) : v.stringValue ?? v.booleanValue ?? v.bytesValue ?? null);
// 글 번호는 최신순이라, 예약한 소식은 지금보다 앞 번호입니다. 정한 시각이 될 때까지 건너뜁니다. 기기의 시계가 조금 늦을 수 있어 1분을 더 봅니다.
export const soon = (now = Date.now()) => String(9999999999999 - now - 6e4).padStart(13, '0');

// token은 로그인 증명을 돌려주는 함수입니다.
export function rest(config, token = () => null) {
  const base = firestore(config);
  const call = async (path, body) => {
    const id = await token();
    const res = await fetch(`${base}${path}?key=${config.apiKey}`, { signal: AbortSignal.timeout(10000), cache: 'no-store', ...(id && { headers: { Authorization: `Bearer ${id}` } }), ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`board ${res.status}`);
    return res.json();
  };
  const typed = (v) => (typeof v === 'boolean' ? { booleanValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: v });
  const item = (col, d) => { const x = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, value(v)])); return { ...x, id: d.name.split('/').pop(), col, at: x.createdAt }; };
  // where는 같아야 하는 값. from(그 번호부터), after(그 번호 다음부터), before(그 번호 앞까지), desc(거꾸로)로 범위를 정합니다. edited는 그때보다 나중에 고친 것입니다.
  const query = (col, where, { from, after, before, desc, edited, limit }) => {
    const at = (id) => [{ referenceValue: `projects/${config.projectId}/databases/(default)/documents/${col}/${id}` }];
    const same = Object.entries(where).map(([fieldPath, v]) => ({ fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: typed(v) } }));
    return {
      from: [{ collectionId: col }],
      where: { compositeFilter: { op: 'AND', filters: edited ? [...same, { fieldFilter: { field: { fieldPath: 'editedAt' }, op: 'GREATER_THAN', value: typed(edited) } }] : same } },
      orderBy: [{ field: { fieldPath: edited ? 'editedAt' : '__name__' }, direction: desc ? 'DESCENDING' : 'ASCENDING' }],
      ...((from ?? after) && { startAt: { before: !after, values: at(from ?? after) } }),
      ...(before && { endAt: { before: true, values: at(before) } }),
      ...(limit && { limit }),
    };
  };
  return {
    call,
    item,
    rows: async (col, where, range) => (await call(':runQuery', { structuredQuery: query(col, where, range) })).flatMap(({ document: d }) => (d ? [item(col, d)] : [])),
    async count(col, where, range = {}) {
      const [got] = await call(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: query(col, where, range), aggregations: [{ alias: 'n', count: {} }] } });
      return Number(got.result.aggregateFields.n.integerValue);
    },
    photos: async (x) => (await Promise.all(Array.from({ length: x.photos ?? 0 }, (_, i) => call(`/photos/${x.id}_${i}`)))).map((d) => d?.fields.data.bytesValue),
  };
}

// board-file.js의 filed와 같은 모양입니다.
export function reader(config, token) {
  const { call, item, rows, count, photos } = rest(config, token);
  const of = (board) => ({ hidden: false, board });
  return {
    // 글 번호가 최신순이라 번호 순서대로 읽으면 새 글부터 나옵니다.
    async list(after, board) {
      const got = await rows('posts', of(board), { limit: PAGE, ...(after ? { after } : board === 'news' ? { from: soon() } : {}) });
      return { items: got, last: got.at(-1)?.id, oldest: got.at(-1)?.at, more: got.length === PAGE };
    },
    pins: (board) => rows('posts', { ...of(board), pin: true }, { limit: 3 }),
    // 좋아요가 많은 글. 새 글부터 20개까지 봅니다.
    hots: () => rows('posts', { ...of('user'), hot: true }, { limit: 20 }),
    // 주소로 연 글 하나. 지웠거나 숨긴 글이면 null입니다.
    get: async (id) => { try { const d = await call(`/posts/${id}`); return d && item('posts', d); } catch (e) { if (e.message === 'board 403') return null; throw e; } },
    // 보이는 글의 댓글 수만 셉니다. 100개까지 셉니다.
    count: (parent) => count('comments', { parent, hidden: false }, { limit: 100 }),
    // 사진은 글을 펼칠 때만 읽습니다.
    photos: async (x) => (await photos(x)).filter(Boolean).map((data) => `data:image/jpeg;base64,${data}`),
    comments: (parent) => rows('comments', { parent, hidden: false }, { limit: 100 }),
  };
}
