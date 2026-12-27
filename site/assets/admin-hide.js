// 관리자 페이지의 비상 숨김. 게시판 저장소가 쉬어 다른 메뉴를 쓸 수 없을 때만 나옵니다. 화면의 조각(ui)은 admin.js가 넘겨줍니다.
// 숨긴 번호는 비상 통로(spare.js)에 적고, 자동 실행(scripts/board.mjs)이 5분 안에 홈페이지 파일에서 뺍니다. 저장소가 돌아오면 저장소에서도 숨깁니다(scripts/spare.mjs).
import { noSpots } from './spot.js';
import { colOf } from './spare.js';

export async function hideDesk(spare, live, { badgeCount, button, el, empty, line, lockBox, main, pages, part, pill, run, say, seeker, strip, sure, t, RED }) {
  const file = async (name) => { const res = await fetch(`data/${name}.json`, { cache: 'no-cache', signal: AbortSignal.timeout(10000) }); if (!res.ok) throw new Error(`file ${res.status}`); return res.json(); };
  // 검색용 목록에는 오래된 글까지 있습니다. 없으면 최근 글만 보입니다.
  const [{ posts, pins }, talk, search, off, lockedAt] = await Promise.all([file('board'), file('board-talk'), file('board-search').catch((e) => { console.warn(e.message); return []; }), spare.hidden(), spare.locked()]);
  if (!live()) return undefined;
  const xs = [...new Map([...search, ...pins, ...posts, ...talk].map((x) => [x.id, { ...x, at: new Date(x.at) }])).values()], known = new Set(xs.map((x) => x.id));
  // 이미 파일에서 빠진 글은 내용을 볼 수 없어 쓴 때만 보입니다.
  const lost = [...off].filter((id) => !known.has(id)).map((id) => { const ms = Number(id.slice(0, 13)); return { id, name: '', at: new Date(colOf(id) === 'posts' ? 9999999999999 - ms : ms) }; });
  const seek = seeker('비상 숨김'), shown = el('div', { className: 'ad-list' }), gone = el('div', { className: 'ad-list' }), many = badgeCount(0), few = badgeCount(0);
  const sync = () => {
    for (const [list, count, none] of [[shown, many, '알림/숨길 글이 없을 때'], [gone, few, '알림/비상 숨긴 글이 없을 때']]) {
      const n = list.querySelectorAll('.ad-row').length;
      count.textContent = String(n);
      if (!n) list.replaceChildren(empty(none)); else list.querySelector('.ad-empty')?.remove();
    }
  };
  // 새로 쓴 것부터 보이게 끼워 넣습니다.
  const put = (list, node) => { const next = [...list.querySelectorAll('.ad-row')].find((y) => y.at < node.at); if (next) next.before(node); else list.append(node); };
  for (const x of [...xs, ...lost].sort((a, b) => b.at - a.at)) {
    const post = colOf(x.id) === 'posts', state = pill('상태/숨김', 'perm'), words = x.body ? noSpots(x.body, x.photos) : t('알림/비상 숨긴 글의 내용');
    const hide = button('숨기기', async () => await sure('비상 숨김 확인', '숨기기', { who: x.title ?? words.slice(0, 60), red: true }) && run(hide, async () => { await spare.hide(x.id); move(true); say('비상 숨긴 뒤'); }), RED);
    const show = button('다시 보이기', () => run(show, async () => { await spare.show(x.id); move(false); say('비상 숨김을 푼 뒤'); }));
    const node = line([state], x.title || words.split('\n')[0].slice(0, 60), [t(`칸 이름/${post ? '글' : '댓글'}`), x.name].filter(Boolean).join(' · '), x.at, [el('p', { className: 'ad-body', textContent: words }), el('div', { className: 'btn-row' }, hide, show)], 'ad-spare');
    const mark = (on) => { state.hidden = !on; hide.hidden = on; show.hidden = !on; }, move = (on) => { mark(on); put(on ? gone : shown, node); sync(); };
    node.at = x.at;
    node.words = () => `${x.name} ${x.title ?? ''} ${words}`;
    mark(off.has(x.id));
    (off.has(x.id) ? gone : shown).append(node);
  }
  sync();
  main.replaceChildren(
    part('칸 이름/비상 숨김', many, [seek.found, strip('화면 위쪽/비상 숨김 안내', 'is-warn'), ...pages(shown, seek).nodes], { acts: [seek.node] }),
    part('칸 이름/비상 숨긴 글', few, pages(gone, seek).nodes, { sub: true }),
    lockBox(lockedAt, spare));
  return undefined;
}
