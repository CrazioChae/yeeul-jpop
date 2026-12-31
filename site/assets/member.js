// 별명을 누르면 나오는 창. 그 사람이 쓴 글과 댓글을 모아 봅니다. 관리자에게는 숨긴 글과 삭제한 글, 탈퇴와 이용 제한 상태가 더 나옵니다.
// 화면의 글은 문구/10-게시판.md에서 옵니다. 삭제한 글을 관리자만 볼 수 있는 것은 firestore.rules가 정합니다.
import { badge, button, el, endFmt, failed, fmt, modal, run, staffMark, t } from './ui.js';

// x는 { uid, name, lv, staff }입니다. get(종류, 이어 읽을 곳)은 글이나 댓글을 읽습니다.
// boss는 관리자에게만 있습니다: member(상태), wiped(숨긴 글과 삭제한 글), card(글 하나를 그림), ban(이용 제한 단추).
export async function openMember(x, { get, boss }) {
  const info = el('div', { className: 'mb-info' }), tabs = el('div', { className: 'me-tabs', role: 'group', ariaLabel: t('칸 이름/쓴 글 종류') }), list = el('ul', { className: 'me-list mb-list' }), more = button(t('버튼/삭제한 글 더 보기'), () => run(more, () => load(turn), '알림/불러오지 못했을 때'));
  const foot = el('div', { className: 'btn-row mb-more' }, more);
  const none = (key) => el('li', { className: 'bd-empty', textContent: t(key) });
  const line = (post, text, tag, sub, at) => {
    const kids = [el('span', { className: 'me-main' }, tag ? el('span', { className: 'cb-tag', textContent: tag }) : null, el('span', { className: 'me-text', textContent: text })),
      el('small', {}, sub ? el('span', { textContent: sub }) : null, el('time', { dateTime: at.toISOString(), textContent: fmt.format(at) }))];
    return el('li', {}, post ? el('a', { href: `community.html?post=${post}` }, ...kids) : el('div', {}, ...kids));
  };
  const KINDS = {
    posts: { name: '칸 이름/쓴 글', none: '알림/이 사람이 쓴 글이 없을 때', get: (after) => get('posts', after), row: (y) => line(y.id, y.title, y.tag, '', y.at) },
    comments: { name: '칸 이름/쓴 댓글', none: '알림/이 사람이 쓴 댓글이 없을 때', get: (after) => get('comments', after), row: (y) => line(y.title && y.parent, y.body, '', y.title || t('칸 이름/볼 수 없는 글'), y.at) },
    ...(boss && { wiped: { name: '버튼/숨긴 글 보기', none: '알림/이 사람의 삭제한 글이 없을 때', get: async (next) => { const got = await boss.wiped(next); return { items: got.items, last: got.next, more: !!got.next }; }, row: (y) => boss.card(y, () => pick('wiped')) } }),
  };
  let turn = {}, last, now;
  const load = async (mine) => {
    const got = await KINDS[now].get(last);
    if (mine !== turn) return; // 그 사이에 다른 것을 골랐습니다.
    list.querySelector('.bd-empty')?.remove();
    last = got.last;
    list.append(...got.items.map(KINDS[now].row));
    if (!list.children.length) list.append(none(KINDS[now].none));
    foot.hidden = !got.more;
  };
  const pick = async (kind) => {
    const mine = turn = {};
    now = kind;
    last = undefined;
    foot.hidden = true;
    [...tabs.children].forEach((b) => b.setAttribute('aria-pressed', String(b.value === kind)));
    list.replaceChildren(none('알림/불러오는 중'));
    try { await load(mine); } catch (e) { console.warn(e.code ?? e.message); if (mine === turn) list.replaceChildren(none('알림/불러오지 못했을 때')); }
  };
  tabs.append(...Object.entries(KINDS).map(([kind, k]) => Object.assign(button(t(k.name), () => pick(kind), 'me-tab'), { value: kind })));
  const shut = button(t('버튼/창 닫기'), () => dlg.close());
  const dlg = modal(x.name || t('칸 이름/회원'), [info, tabs, list, foot], [shut]);
  dlg.classList.add('is-wide');
  shut.focus({ preventScroll: true });
  const tell = (...kids) => info.replaceChildren(...kids.filter(Boolean));
  tell(x.staff ? staffMark() : x.lv && badge(x.lv));
  // 관리자: 지금 상태와 이용 제한 단추
  const look = async () => {
    const m = await boss.member();
    if (m.name) dlg.querySelector('.bm-head').textContent = m.name;
    const pill = (key, at) => el('span', { className: 'mb-pill', textContent: [t(key), at && endFmt.format(at)].filter(Boolean).join(' · ') });
    tell(m.staff ? staffMark() : m.lv && badge(m.lv), m.away && pill('칸 이름/탈퇴한 사람', m.left), m.stop && pill(m.stop === 'ever' ? '칸 이름/영구 제한 중' : '칸 이름/제한 중', m.stop !== 'ever' && m.stop),
      m.key && !m.staff && el('span', { className: 'mb-ban' }, ...boss.ban({ ...x, name: m.name ?? x.name }, { away: m.away, done: () => { look().catch(failed); return pick(now); } })),
      !m.key && el('p', { className: 'bd-note', textContent: t('알림/제한할 기록이 없을 때') }));
  };
  if (boss) look().catch((e) => failed(e, '알림/불러오지 못했을 때'));
  await pick(boss && x.wiped ? 'wiped' : 'posts');
}
