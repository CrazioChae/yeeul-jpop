// 게시판 글을 저장소에서 바로 읽습니다. 로그인한 사람만 읽을 수 있습니다. 로그인하지 않은 사람은 board-file.js의 파일을 봅니다.
// 볼 수 있는 글은 firebase/firestore.rules가 정합니다(숨긴 글은 오지 않습니다). 파일을 만드는 scripts/board.mjs도 이 도구로 읽습니다.
import { firestore } from './design.js';
export const PAGE = 20;
export const OLDER = 5000; // 게시판마다 검색용 목록(board-search.json)에 최근 글 말고 더 담는 오래된 글
const value = (v) => ('mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, value(x)])) : 'integerValue' in v ? Number(v.integerValue) : 'timestampValue' in v ? new Date(v.timestampValue) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(value) : v.stringValue ?? v.booleanValue ?? v.bytesValue ?? null);
// 글 번호는 최신순이라, 예약한 소식은 지금보다 앞 번호입니다. 정한 시각이 될 때까지 건너뜁니다. 기기의 시계가 조금 늦을 수 있어 1분을 더 봅니다.
export const soon = (now = Date.now()) => String(9999999999999 - now - 6e4).padStart(13, '0');

// photo.js가 만드는 JPEG이고 넓이가 정한 크기 안일 때만 보입니다. 모르는 모양이 나오면 보이지 않습니다.
export const TINY = 128 * 128, LARGE = 17e5; // photo.js의 tiny와 shrink가 만드는 넓이. 큰 사진은 반올림만큼 여유를 둡니다.
export function okPhoto(b, area) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return false;
  for (let i = 2; i + 8 < b.length;) {
    const kind = b[i + 1], size = b[i + 2] * 256 + b[i + 3];
    if (b[i] !== 0xff || size < 2) return false;
    if (kind >= 0xc0 && kind <= 0xc2) { const n = (b[i + 5] * 256 + b[i + 6]) * (b[i + 7] * 256 + b[i + 8]); return n > 0 && n <= area; }
    if (!(kind >= 0xe0 && kind <= 0xef) && ![0xc4, 0xdb, 0xdd, 0xfe].includes(kind)) return false;
    i += 2 + size;
  }
  return false;
}
// 글의 사진 주소. 로그인한 사람도 저장소가 아니라 자동 실행(scripts/board.mjs)이 옮겨 둔 홈페이지 파일에서 봅니다.
// 방금 올린 글의 사진은 다음 배포(보통 10분 안) 뒤에 생기므로 그때까지는 soon, 하루가 지나도 없으면 old라고 알립니다. 파일로 옮기지 않는 아주 오래된 글입니다.
export async function pictures(x) {
  const names = Array.from({ length: x.photos ?? 0 }, (_, i) => `data/board/${x.id}_${i}.jpg`);
  if (!names.length) return [];
  const isNew = Date.now() - x.at < 864e5;
  // "없음"이라는 응답도 10분쯤 남으므로, 새 글은 5분마다 다른 주소로 묻습니다.
  const urls = names.map((name) => (isNew ? `${name}?t=${Math.floor(Date.now() / 3e5)}` : name));
  const got = await Promise.all(urls.map((url) => fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) }).then((res) => { if (!res.ok && res.status !== 404) throw new Error(`file ${res.status}`); return res.ok; })));
  // 새 글의 사진이 일부만 옮겨졌으면 다 옮겨질 때까지 기다립니다. 볼 수 없는 사진은 빈 파일로 있어 여기서 세지 않습니다.
  if (isNew ? got.includes(false) : !got.includes(true)) throw new Error(isNew ? 'soon' : 'old');
  return urls.map((url, i) => (got[i] ? url : ''));
}
const okText = (s, area) => { try { return okPhoto(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), area); } catch { return false; } };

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
  const typed = (v) => (typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: v });
  const item = (col, d) => { const x = Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, value(v)])); if (x.thumb && !okText(x.thumb, TINY)) delete x.thumb; return { ...x, id: d.name.split('/').pop(), col, at: x.createdAt }; };
  // where는 같아야 하는 값. from(그 번호부터), after(그 번호 다음부터), before(그 번호 앞까지), desc(거꾸로)로 범위를 정합니다. edited는 그때보다 나중에 고친 것, made는 나중에 쓴 것입니다. made는 until까지만 봅니다(예약한 소식을 되풀이해 읽지 않게). gone은 그때보다 먼저 삭제한 것입니다.
  const query = (col, where, { from, after, before, desc, edited, made, until, gone, limit }) => {
    const late = edited ? 'editedAt' : gone ? 'goneAt' : made && 'createdAt', on = (op, v) => ({ fieldFilter: { field: { fieldPath: late }, op, value: typed(v) } });
    const at = (id) => [{ referenceValue: `projects/${config.projectId}/databases/(default)/documents/${col}/${id}` }];
    const same = Object.entries(where).map(([fieldPath, v]) => ({ fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: typed(v) } }));
    return {
      from: [{ collectionId: col }],
      ...((late || same.length > 0) && { where: { compositeFilter: { op: 'AND', filters: late ? [...same, gone ? on('LESS_THAN', gone) : on('GREATER_THAN', edited ?? made), ...(until ? [on('LESS_THAN_OR_EQUAL', until)] : [])] : same } } }),
      orderBy: [{ field: { fieldPath: late || '__name__' }, direction: desc ? 'DESCENDING' : 'ASCENDING' }],
      ...((from ?? after) && { startAt: { before: !after, values: at(from ?? after) } }),
      ...(before && { endAt: { before: true, values: at(before) } }),
      ...(limit && { limit }),
    };
  };
  // 사진 하나. 없으면 undefined, 보일 수 없는 사진이면 빈 글자입니다.
  const photo = async (name) => { const data = (await call(`/photos/${name}`))?.fields.data.bytesValue; return data && (okText(data, LARGE) ? data : ''); };
  return {
    call,
    item,
    photo,
    rows: async (col, where, range) => (await call(':runQuery', { structuredQuery: query(col, where, range) })).flatMap(({ document: d }) => (d ? [item(col, d)] : [])),
    async count(col, where, range = {}) {
      const [got] = await call(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: query(col, where, range), aggregations: [{ alias: 'n', count: {} }] } });
      return Number(got.result.aggregateFields.n.integerValue);
    },
  };
}

// board-file.js의 filed와 같은 모양입니다.
export function reader(config, token) {
  const { call, item, rows, count } = rest(config, token);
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
    get: async (id) => { try { const d = await call(`/posts/${id}`); const x = d && item('posts', d); return x?.gone ? null : x; } catch (e) { if (e.message === 'board 403') return null; throw e; } },
    // 보이는 글의 댓글 수만 셉니다. 100개까지 셉니다.
    count: (parent) => count('comments', { parent, hidden: false }, { limit: 100 }),
    photos: pictures,
    comments: (parent) => rows('comments', { parent, hidden: false }, { limit: 100 }),
  };
}
