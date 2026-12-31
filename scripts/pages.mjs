// site/*.html 생성기. 화면 구조만 여기에 있고, 글은 모두 문구/*.md에 있습니다.
// 글을 고치려면 문구/*.md를, 구조를 고치려면 이 파일을 고친 뒤: npm run pages
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { protect } from './csp.mjs';
import { loadNotices, loadPosts } from './posts.mjs';
import { inline, open, unused } from './text.mjs';
import { sanitize } from '../site/assets/design.js';
import { GRADES } from '../site/assets/limit.js';
import { ics } from '../site/assets/cal-event.js';
import { photo as ytPhoto } from './yt-post.mjs';

// 문서를 잘못 고쳤을 때 어디가 문제인지만 알려 줍니다.
process.on('uncaughtException', (e) => {
  console.error(e.message.includes('문구') ? `\n${e.message}` : e);
  console.error('화면은 바꾸지 않았습니다.');
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=문구를 확인해 주세요::${e.message}`);
  process.exit(1);
});

const channel = open('공통');
const NAME = channel.text('채널 정보/채널 이름');
const MAIL = channel.text('채널 정보/이메일 주소');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(MAIL)) throw new Error(`문구/1-공통.md: 이메일 주소 "${MAIL}"을(를) 확인해 주세요.`);

// c('구역/항목')은 문서의 글을 넣습니다. .plain은 링크 없는 글, .block은 문단과 목록, .body는 "---" 아래 본문 전체입니다.
const [c, v, m, k, a, p, l, r, b, co, ad, h, w] = ['공통', '영상', '커뮤니티', '내한공연', '채널소개', '저작권', '법적고지', '개인정보', '게시판', '협업문의', '관리자', '회원', '회원활동'].map((x) => open(x, { name: NAME, mail: MAIL }));
const YT = 'https://www.youtube.com/@YeEul_JPOP';
const AVATAR = 'https://yt3.googleusercontent.com/oKDgw5XksEi5yCONNI82DJJCHRZqFTps6FdJHWFSkItruhHkECJ-wocBwqp6_2s_LdZxzDCg=s900-c-k-c0x00ffffff-no-rj';

const ext = (href, text, cls = '') => `<a${cls && ` class="${cls}"`} href="${href}" target="_blank" rel="noopener">${text}</a>`;

// firebase에 값을 모두 넣으면 관리자 페이지 로그인과 협업 문의 저장이 켜집니다. 게시판은 board의 open도 true여야 열립니다. 방법은 firebase/README.md에 있습니다.
const { firebase = {}, board = {}, contact = {}, gif = {}, theme: themeCfg = {} } = JSON.parse(await readFile(new URL('../channel.config.json', import.meta.url), 'utf8'));
const fbConfig = ['apiKey', 'authDomain', 'projectId', 'appId'].every((x) => firebase[x]?.trim()) ? firebase : null;
const boardConfig = board.open === true ? fbConfig : null;
// 비상 글쓰기에 쓰는 Realtime Database의 주소입니다. 비어 있으면 비상 글쓰기와 관리자 페이지의 비상 숨김을 끕니다. 켜는 방법은 firebase/README.md에 있습니다.
if (firebase.databaseURL && !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.firebasedatabase\.app$/.test(firebase.databaseURL)) throw new Error('channel.config.json: firebase의 databaseURL은 https://로 시작하고 .firebasedatabase.app으로 끝나야 합니다. 뒤에 /를 붙이지 않습니다.');
if (board.open === true && !fbConfig) throw new Error('channel.config.json: 게시판을 열려면 firebase의 값 4개를 모두 넣어 주세요.');
// 기본 디자인은 theme에 있습니다. 배포할 때는 관리자 페이지에서 저장한 디자인을 미리 넣어 처음 온 사람에게도 깜박임 없이 보이게 합니다.
// 저장한 디자인은 scripts/board.mjs가 먼저 가져옵니다.
const saved = boardConfig && process.env.GITHUB_ACTIONS ? JSON.parse(await readFile(new URL('../site/data/board.json', import.meta.url), 'utf8')).design : null;
const theme = sanitize(saved ?? themeCfg);
// 협업 문의를 관리자 메일로 바로 보내는 주소입니다. 비어 있으면 방문자의 메일 앱을 엽니다. 켜는 방법은 contact/README.md에 있습니다.
const contactUrl = contact.url?.trim() ?? '';
if (contactUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(contactUrl)) throw new Error('channel.config.json: contact의 url은 https://script.google.com/macros/s/로 시작하고 /exec로 끝나야 합니다.');
// 댓글의 KLIPY 링크를 GIF로 보일 때 쓰는 값입니다. KLIPY가 방문자 브라우저에서 바로 부르도록 정해 두어 홈페이지에 공개됩니다.
const klipyKey = gif.klipyKey?.trim() ?? '';
if (!/^[\w-]*$/.test(klipyKey)) throw new Error('channel.config.json: gif의 klipyKey에는 KLIPY에서 만든 값만 넣어 주세요.');
// 게시판을 열지 않으면 화면에 넣지 않습니다. preview를 true로 바꾸면 내 컴퓨터에서만 모양을 볼 수 있습니다.
const boardOn = !!boardConfig || board.preview === true;
const boardTags = m.text('커뮤니티 게시판/말머리').split(',').slice(1).map((x) => x.trim()).filter(Boolean);
// 없앤 말머리로 쓴 예전 글은 합친 말머리로 보입니다.
const tagNow = Object.fromEntries(m.text('커뮤니티 게시판/합친 말머리').split(',').map((x) => x.split('=').map((y) => y.trim())).filter(([was, now]) => was && now));
for (const x of Object.values(tagNow)) if (!boardTags.includes(x)) throw new Error(`문구/3-커뮤니티.md: "합친 말머리"의 "${x}"이(가) "말머리"에 없습니다.`);
const boardTexts = {
  config: boardConfig,
  tagNow,
  ...(klipyKey && { klipyKey }),
  tags: boardTags,
  hints: Object.fromEntries(b.keys('말머리 추천 단어').map((x) => x.split('/').pop()).filter((x) => boardTags.includes(x)).map((x) => [x, b.text(`말머리 추천 단어/${x}`).split(',').map((w) => w.trim()).filter(Boolean)])),
  words: b.text('안내/막을 단어').split(',').map((w) => w.trim()).filter(Boolean),
  t: Object.fromEntries(['안내/동의', ...b.keys('버튼'), ...b.keys('칸 이름'), ...b.keys('알림').filter((x) => x !== '알림/탈퇴 안내')].map((x) => [x, b.text(x)])),
};
// 회원 등급의 이름과 왼쪽 메뉴. 모든 화면에 들어갑니다. 경험치와 하루 횟수는 limit.js의 GRADES에 있습니다.
const [grades, shorts] = ['단계', '짧은 이름'].map((key) => {
  const list = h.text(`등급/${key}`).split(',').map((x) => x.trim()).filter(Boolean);
  if (list.length !== GRADES.length) throw new Error(`문구/14-회원.md: "${key}"에는 등급 이름을 낮은 등급부터 ${GRADES.length}개 적어 주세요. 쉼표로 나눕니다.`);
  return list;
});
const memberTexts = { config: boardConfig, grades, shorts, t: { ...Object.fromEntries([...h.keys('메뉴'), ...h.keys('회원')].map((x) => [x, h.text(x)])), '알림/운영자 표시': b.text('알림/운영자 표시') } };
const sideButton = boardOn ? `<button class="side-open" id="side-open" type="button" aria-label="${h.plain('메뉴/메뉴 열기')}" aria-haspopup="dialog" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M5 19.5a7 7 0 0 1 14 0"/></svg></button>
    ` : '';
const sideHtml = boardOn ? `<dialog class="side" id="side" aria-label="${h.plain('메뉴/회원 제목')}">
  <div class="side-in">
    <div class="side-head"><h2>${h('메뉴/회원 제목')}</h2><button type="button" class="side-x" id="side-close" aria-label="${h.plain('메뉴/메뉴 닫기')}">✕</button></div>
    <div class="side-me" id="side-me"></div>
  </div>
</dialog>
<script type="application/json" id="member-text">${JSON.stringify(memberTexts).replace(/</g, '\\u003c')}</script>
<script type="module" src="assets/side.js"></script>
` : '';
const boardHtml = `<ul class="bd-news" id="board-news-list" aria-label="${b.plain('버튼/내 글의 댓글')}" hidden></ul>
        <section id="board" class="bd-panel" aria-label="${b.plain('버튼/글 올리기')}" hidden>
          <p class="bd-demo" id="board-demo" hidden>${b('알림/미리보기 안내')}</p>
          <div id="board-view"></div>
          <details class="bd-rules" id="board-rules"><summary>${b('안내/운영 규칙 제목')}</summary>${b.block('안내/운영 규칙')}</details>
          <template id="board-privacy">${b('안내/개인정보 안내')}</template>
          <template id="leave-guide">${b.block('알림/탈퇴 안내')}</template>
        </section>
        <p class="bd-empty" id="board-fail" hidden>${b('알림/회원 글을 불러오지 못했을 때')}</p>
        <p class="bd-note bd-saved" id="board-saved" role="status" hidden>${b('알림/저장해 둔 글을 보일 때')}</p>
        <dialog class="live-dlg nt-dlg why-dlg" id="lyrics-why" aria-labelledby="lyrics-why-title">
          <div class="dlg-body">
            <h2 id="lyrics-why-title">${b('안내/가사 설명 제목')}</h2>
            ${b.block('안내/가사 설명')}
            <div class="dlg-actions"><button type="button" class="nav-btn">${b('버튼/설명 닫기')}</button></div>
          </div>
        </dialog>`;

const escText = (s) => s.replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
const ytPosts = (await loadPosts()).map((x) => ({ ...x, tag: tagNow[x.tag] ?? x.tag }));
const day = (d) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일').replace(/^(\d+)-0?(\d+)$/, '$1년 $2월').replace(/^\d+$/, '$&년');
const [tagAll, ...TAGS] = m.text('커뮤니티 게시판/말머리').split(',').map((x) => x.trim()).filter(Boolean);
const PHOTO = m.text('커뮤니티 게시판/사진만 있는 글');
const photo = (u, size) => escText(ytPhoto(u, size));
const postRow = (x) => {
  const [first] = x.text.split('\n');
  const title = first.length > 60 ? `${first.slice(0, 60)}…` : first;
  const alt = escText(title || PHOTO), src = `https://www.youtube.com/post/${x.id}`;
  // 같은 모양을 site/assets/community.js의 makeRow에서도 만듭니다.
  return `<div class="cb-row" data-key="${x.date}" data-id="${x.id}" data-tag="${escText(x.tag)}"><details><summary>${x.tag ? `<span class="cb-tag">${escText(x.tag)}</span>` : ''}<span class="cb-title">${alt}</span>${x.image ? `<img class="cb-thumb" src="${photo(x.image, 's160-c')}" alt="" width="56" height="56" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="cb-meta"><span class="cb-who">${m('커뮤니티 게시판/출처 표시')}</span><time datetime="${x.date}">${day(x.date)}</time></span></summary>
          <div class="cb-body">${x.text ? `<p>${escText(x.text)}</p>` : ''}${x.image ? `<img src="${photo(x.image, 's1000')}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</div></details><a class="btn btn-ghost btn-sm cb-link" href="${src}" target="_blank" rel="noopener" aria-label="${alt} ${m.plain('커뮤니티 게시판/바로가기 버튼')}">${m('커뮤니티 게시판/바로가기 버튼')}</a></div>`;
};
// 회원 글에만 쓰인 말머리도 고를 수 있게 모두 넣고, 글이 없는 말머리는 숨깁니다.
const usedTags = new Set(ytPosts.map((x) => x.tag));
// 공지는 한 번에 하나씩 보이고 옆으로 넘깁니다. 전체 내용은 누르면 열리는 창에 있습니다. 적은 줄바꿈을 그대로 살립니다.
const notices = await loadNotices();
const noticeOpt = { file: '문구/11-공지사항.md' };
const noticeLine = (s) => inline(s.replace(/(?<![(\[])https?:\/\/[^\s)\]]+/g, '[$&]($&)'), { name: NAME, mail: MAIL }, noticeOpt);
const noticeItem = (x) => {
  const title = noticeLine(x.title).replace(/<[^>]+>/g, ''), body = x.text.split('\n').map(noticeLine).join('\n');
  return `<li>
          <button type="button" class="nt-card" aria-haspopup="dialog"><time datetime="${x.date}">${day(x.date)}</time><strong>${title}</strong><span>${body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')}</span></button>
          <template><time datetime="${x.date}">${day(x.date)}</time><h2 id="nt-dlg-title">${title}</h2><p>${body}</p></template>
        </li>`;
};
const noNotice = `<p class="stage-desc">${m('공지사항/공지가 없을 때')}</p>`;
const noticeHtml = `<section class="stage stage-compact" id="notice">
  <div class="wrap nt">
    <div class="nt-head">
      <div class="stage-eyebrow">${m('공지사항/작은 영문 제목')}</div>
      <h2 class="stage-title">${m('공지사항/제목')}</h2>
    </div>
    ${notices.length ? `<div class="nt-row" role="group" aria-label="${m.plain('공지사항/제목')}">
      <button type="button" class="nt-go" id="nt-prev" aria-label="이전 공지" hidden>‹</button>
      <div class="nt-view">
        <ul class="nt-track" id="nt-track">
        ${notices.map(noticeItem).join('\n        ')}
        </ul>
        <p class="nt-count" id="nt-count" role="status" hidden></p>
      </div>
      <button type="button" class="nt-go" id="nt-next" aria-label="다음 공지" hidden>›</button>
    </div>` : noNotice}
  </div>
</section>
<dialog class="live-dlg nt-dlg" id="nt-dlg" aria-labelledby="nt-dlg-title">
  <div class="dlg-body">
    <div id="nt-full"></div>
    <div class="dlg-actions"><button type="button" class="nav-btn" id="nt-close">${m('공지사항/닫기 버튼')}</button></div>
  </div>
</dialog>`;

const postsHtml = `<section id="posts" aria-label="${m.plain('화면 위쪽/큰 제목')}">
      <div class="tool cb">${boardOn ? `
        <div class="cb-tabs" id="cb-tabs" role="group" aria-label="${b.plain('안내/게시판 고르기')}" data-board hidden>${[['user', '사용자 게시판 이름'], ['news', '아티스트 소식 이름'], ['channel', '유튜브 커뮤니티 이름']].map(([id, k]) => `<button type="button" data-tab="${id}" aria-pressed="${id === 'user'}">${b(`안내/${k}`)}</button>`).join('')}</div>` : ''}
        <div class="cb-guide">
          <p${boardOn ? ' data-noboard' : ''}>${m('커뮤니티 게시판/설명')}</p>${boardOn ? `
          <p data-for="channel" data-guide hidden>${b('안내/유튜브 커뮤니티 설명')}</p>
          <p data-for="news" hidden>${b('안내/아티스트 소식 설명')}</p>
          <p data-for="user" data-guide hidden>${b('안내/사용자 게시판 설명')}</p>` : ''}
        </div>
        <div class="cb-bar">
          <div class="cb-tags" id="cb-tags" role="group" aria-label="${m.plain('글쓰기/말머리 칸 이름')}">${[['', tagAll], ...TAGS.map((x) => [x, x])].map(([val, label], i) => `<button type="button" data-tag="${escText(val)}" aria-pressed="${i === 0}"${val && !usedTags.has(val) ? ' hidden' : ''}>${escText(label)}</button>`).join('')}${boardOn ? `<span class="cb-tag-div" id="board-hidden-div" hidden aria-hidden="true"></span><a class="cb-tag-hidden" id="board-hidden-tab" href="member.html#archive" hidden>${b('버튼/숨긴 글 보기')}</a>` : ''}</div>
          <div class="cb-actions">${boardOn ? `
            <button class="btn btn-ghost btn-sm bd-news-btn" type="button" id="board-news" aria-expanded="false" aria-controls="board-news-list" hidden></button>
            <a class="btn btn-accent btn-sm" id="board-news-go" href="admin.html#news" hidden>${b('버튼/소식 쓰기')}</a>` : ''}
            <button class="btn btn-accent btn-sm" type="button" id="cb-write" aria-expanded="false" aria-controls="cb-form" data-open-label="${m.plain('커뮤니티 게시판/글쓰기 버튼')}" data-close-label="${m.plain('공지사항/닫기 버튼')}">${m('커뮤니티 게시판/글쓰기 버튼')}</button>
            ${ext(YT + '/community', m('커뮤니티 게시판/전체 보기 버튼'), 'btn btn-ghost btn-sm').replace('<a ', '<a data-for="channel" ')}
          </div>
        </div>
        <form id="cb-form" hidden>
          <div class="cb-topic" id="cb-topic" hidden><img id="cb-topic-img" alt="" width="80" height="45" referrerpolicy="no-referrer"><p><small>${m('글쓰기/주제 영상 이름')}</small><strong id="cb-topic-title"></strong></p><button type="button" class="btn btn-ghost btn-sm" id="cb-topic-off">${m('글쓰기/주제 영상 빼기 버튼')}</button></div>
          <label><span>${m('글쓰기/말머리 칸 이름')}</span><select id="cb-tag">${TAGS.map((x) => `<option>${escText(x)}</option>`).join('')}</select></label>
          <label><span>${m('글쓰기/내용 칸 이름')}</span><textarea id="cb-body" rows="4" maxlength="2000" required placeholder="${m.plain('글쓰기/내용 칸 예시')}"></textarea></label>
          <p class="bd-note">${m('글쓰기/안내')}</p>
          <div class="btn-row"><button class="btn btn-accent">${m('글쓰기/복사 버튼')}</button><a class="btn btn-ink" id="cb-go" href="${YT}/community" target="_blank" rel="noopener" hidden>${m('글쓰기/올리기 버튼')}</a></div>
          <div class="out" id="cb-out" role="status"></div>
        </form>${boardOn ? `
        ${boardHtml}
        <p class="bd-solo" id="board-solo" hidden><a class="btn btn-ghost btn-sm" href="community.html">${b('버튼/전체 글 보기')}</a></p>` : ''}
        ${boardOn ? `<section class="bd-hot" id="board-hot" hidden><h3>${b('안내/인기 글 이름')}</h3><ol></ol></section>
        ` : ''}${boardOn ? '<noscript><style>.cb-list[data-wait] { display: block; }</style></noscript>' : ''}<div class="cb-list"${boardOn ? ' data-wait' : ''}>
        ${ytPosts.map(postRow).join('\n        ')}
        </div>
        <p class="bd-empty" id="cb-empty" hidden>${m('커뮤니티 게시판/글이 없을 때')}</p>
        <div class="btn-row cb-more"><button type="button" class="btn btn-ghost btn-sm" id="cb-more" hidden>${b('버튼/더 보기')}</button></div>
        <div class="cb-foot" id="cb-foot">
          <nav class="cb-pages" id="cb-pages" aria-label="게시글 쪽 이동" data-prev="${m.plain('커뮤니티 게시판/이전 쪽 버튼')}" data-next="${m.plain('커뮤니티 게시판/다음 쪽 버튼')}" hidden></nav>
          <input id="cb-q" class="cb-search" type="search" autocomplete="off" aria-label="${m.plain('커뮤니티 게시판/검색 칸 안내')}" placeholder="${m.plain('커뮤니티 게시판/검색 칸 안내')}">
        </div>
      </div>
    </section>`;

// 찢어진 종이의 단색 포인트 선. 같은 모양이 style.css의 --torn-top, --torn-bottom에도 있어 어두운 영역을 그 모양으로 자릅니다.
const tear = (side, d) => `<div class="tear tear-${side}" aria-hidden="true"><svg viewBox="0 0 1440 40" preserveAspectRatio="none"><path d="${d}"/></svg></div>`;
const tearDown = () => tear('down', 'M1440,18 L1422,22 L1405,16 L1384,26 L1366,20 L1347,29 L1328,19 L1305,27 L1284,22 L1266,31 L1245,18 L1224,25 L1202,20 L1182,30 L1160,17 L1138,26 L1118,21 L1094,32 L1073,19 L1051,27 L1030,18 L1008,28 L985,20 L964,29 L941,17 L920,25 L898,21 L874,31 L852,18 L830,27 L808,20 L785,29 L763,16 L740,26 L718,21 L695,30 L674,19 L650,27 L628,18 L606,29 L583,20 L560,28 L538,17 L515,26 L492,20 L468,31 L446,19 L424,27 L401,18 L378,29 L355,21 L332,28 L310,17 L286,25 L264,20 L240,30 L218,18 L195,27 L173,21 L150,30 L127,19 L104,26 L82,18 L58,28 L35,20 L16,25 L0,19 L0,24 L16,30 L35,25 L58,33 L82,23 L104,31 L127,24 L150,35 L173,26 L195,32 L218,23 L240,35 L264,25 L286,30 L310,22 L332,33 L355,26 L378,34 L401,23 L424,32 L446,24 L468,36 L492,25 L515,31 L538,22 L560,33 L583,25 L606,34 L628,23 L650,32 L674,24 L695,35 L718,26 L740,31 L763,21 L785,34 L808,25 L830,32 L852,23 L874,36 L898,26 L920,30 L941,22 L964,34 L985,25 L1008,33 L1030,23 L1051,32 L1073,24 L1094,37 L1118,26 L1138,31 L1160,22 L1182,35 L1202,25 L1224,30 L1245,23 L1266,36 L1284,27 L1305,32 L1328,24 L1347,34 L1366,25 L1384,31 L1405,21 L1422,27 L1440,23 Z');
const tearUp = () => tear('up', 'M1440,21 L1420,16 L1398,24 L1375,14 L1352,22 L1330,12 L1306,21 L1284,15 L1260,23 L1238,11 L1215,20 L1192,15 L1168,24 L1145,13 L1122,22 L1098,14 L1075,23 L1052,12 L1028,21 L1005,15 L982,24 L958,13 L935,22 L912,14 L888,23 L865,11 L842,20 L818,15 L795,24 L772,13 L748,22 L725,14 L702,23 L678,12 L655,21 L632,15 L608,24 L585,13 L562,22 L538,14 L515,23 L492,11 L468,20 L445,15 L422,24 L398,13 L375,22 L352,14 L328,23 L305,12 L282,21 L258,15 L235,24 L212,13 L188,22 L165,14 L142,23 L118,12 L95,21 L72,15 L48,24 L24,14 L0,21 L0,17 L24,10 L48,20 L72,11 L95,17 L118,8 L142,19 L165,10 L188,18 L212,9 L235,20 L258,11 L282,17 L305,8 L328,19 L352,10 L375,18 L398,9 L422,20 L445,11 L468,16 L492,7 L515,19 L538,10 L562,18 L585,9 L608,20 L632,11 L655,17 L678,8 L702,19 L725,10 L748,18 L772,9 L795,20 L818,11 L842,16 L865,7 L888,19 L912,10 L935,18 L958,9 L982,20 L1005,11 L1028,17 L1052,8 L1075,19 L1098,10 L1122,18 L1145,9 L1168,20 L1192,11 L1215,16 L1238,7 L1260,19 L1284,11 L1306,17 L1330,8 L1352,18 L1375,10 L1398,20 L1420,12 L1440,17 Z');


const TABS = [
  {
    key: 'community',
    href: 'community.html',
    label: c('메뉴/커뮤니티'),
    icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  },
  {
    key: 'videos',
    href: './',
    label: c('메뉴/영상'),
    icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor" stroke="none"/></svg>',
  },
  {
    key: 'concerts',
    href: 'concerts.html',
    label: c('메뉴/내한 공연'),
    icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2.5"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor" stroke="none"/></svg>',
  },
  {
    key: 'about',
    href: 'about.html',
    label: c('메뉴/채널 소개'),
    icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>',
  },
];

const themeInit = `<script>(function(){var d=document.documentElement;try{var s=window.name==='design-preview'?{}:JSON.parse(localStorage.getItem('yeeul-design')||'{}');${fbConfig ? 'if(!(s.until>Date.now()))s={};' : ''}['accent','size','back','texture'].forEach(function(k){if(/^[a-z]+$/.test(s[k]||''))d.dataset[k]=s[k];});var t=localStorage.getItem('yeeul-theme');if(t!=='dark'&&t!=='light')t=s.theme||'${theme.theme}';if(t==='auto')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=t==='dark'?'dark':'light';}catch(e){d.dataset.theme='light';}if(window.self!==window.top){d.classList.add('in-mobile-frame');}})();</script>`;

// 관리자 페이지에서 바꾼 디자인을 불러옵니다.

const uiScript = `<script>(function(){var ag=document.getElementById('admin-go');if(ag)try{ag.hidden=!localStorage.getItem('yeeul-admin');}catch(e){}var b=document.getElementById('theme-toggle');var meta=document.querySelector('meta[name="theme-color"]');function sync(){var dark=document.documentElement.dataset.theme==='dark';if(b){b.setAttribute('aria-checked',String(dark));b.setAttribute('aria-label',dark?'라이트 모드로 전환':'다크 모드로 전환');}if(meta)meta.content=dark?'#12141b':'#f6f5f1';}sync();document.addEventListener('yeeul-theme',sync);if(b){b.addEventListener('click',function(){var next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('yeeul-theme',next);}catch(e){}sync();});}
var topBtn=document.getElementById('scroll-top');if(topBtn){var onScroll=function(){topBtn.classList.toggle('show',window.scrollY>360);};window.addEventListener('scroll',onScroll,{passive:true});onScroll();topBtn.addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'});});}
var bar=document.querySelector('.topbar');if(bar){var lastY=window.scrollY;window.addEventListener('scroll',function(){var y=Math.max(0,Math.min(window.scrollY,document.documentElement.scrollHeight-window.innerHeight));if(y<=80){bar.classList.remove('is-away');lastY=y;return;}if(Math.abs(y-lastY)<8)return;bar.classList.toggle('is-away',y>lastY);lastY=y;},{passive:true});}
var mb=document.getElementById('mobile-preview-btn');if(!mb||window.self!==window.top)return;
mb.addEventListener('click',function(){
  if(document.getElementById('mframe-overlay'))return;
  var ov=document.createElement('dialog');ov.id='mframe-overlay';ov.className='mframe-overlay';ov.setAttribute('aria-label','모바일 화면 미리보기');
  ov.innerHTML='<div class="mframe-bar"><div class="mframe-title"><span>📱 모바일 화면 미리보기</span><div class="mframe-sizes" role="group" aria-label="화면 너비"><button type="button" data-w="360" aria-pressed="false">360</button><button type="button" data-w="390" aria-pressed="true">390</button><button type="button" data-w="430" aria-pressed="false">430</button></div></div><button type="button" class="btn btn-accent btn-sm" id="mframe-close">PC 화면으로 돌아가기 ✕</button></div><div class="mframe-stage"><div class="mframe-phone" id="mframe-phone"><iframe id="mframe-iframe" title="모바일 화면 미리보기"></iframe></div></div>';
  document.body.appendChild(ov);
  var prevOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  var ifr=ov.querySelector('#mframe-iframe');var phone=ov.querySelector('#mframe-phone');
  ifr.src=location.href;
  ov.showModal();ov.querySelector('#mframe-close').focus();
  ifr.addEventListener('load',function(){try{ifr.contentWindow.addEventListener('keydown',function(e){if(e.key==='Escape'&&!ifr.contentDocument.querySelector('dialog[open]'))ov.close();});}catch(e){}});
  ov.querySelectorAll('.mframe-sizes button').forEach(function(sb){sb.addEventListener('click',function(){ov.querySelectorAll('.mframe-sizes button').forEach(function(x){x.setAttribute('aria-pressed','false');});sb.setAttribute('aria-pressed','true');phone.style.width=sb.dataset.w+'px';});});
  ov.addEventListener('close',function(){
    var dest='';try{var at=ifr.contentWindow.location;if(at.origin===location.origin&&at.href!==location.href)dest=at.href;}catch(e){}
    try{var t=localStorage.getItem('yeeul-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t;sync();}}catch(e){}
    document.body.style.overflow=prevOverflow;ov.remove();mb.focus();
    if(dest)location.href=dest;
  });
  ov.querySelector('#mframe-close').addEventListener('click',function(){ov.close();});
});})();</script>`;

const liveText = Object.fromEntries(Object.entries({
  large: '크게 보기 버튼', small: '작게 보기 버튼', youtube: 'YouTube 버튼', now: '라이브 중 버튼', bell: '알림 버튼', on: '알림을 켠 뒤 버튼', start: '라이브 알림 제목', video: '영상 알림 제목',
  webOn: '브라우저 알림 켜기 버튼', webOff: '브라우저 알림 끄기 버튼', onDone: '켠 뒤 안내', offDone: '끈 뒤 안내', blocked: '막혀 있을 때 안내',
}).map(([key, item]) => [key, c.text(`라이브/${item}`)]));
const bellButton = (cls) => `<button type="button" class="${cls}" data-live-bell hidden>${c('라이브/알림 버튼')}</button>`;
const liveHtml = `<section class="live" id="live" aria-label="${c.plain('라이브/라이브 표시')}" hidden>
  <div class="live-in">
    <div class="live-bar">
      <button type="button" class="live-title" id="live-title"><span class="live-mark">${c('라이브/라이브 표시')}</span><span id="live-name"></span></button>
      <button type="button" class="nav-btn" id="live-close">${c('라이브/닫기 버튼')}</button>
    </div>
    <div class="live-frame" id="live-frame"></div>
    <div class="live-bar live-more">
      <button type="button" class="nav-btn" id="live-size">${c('라이브/크게 보기 버튼')}</button>
      ${ext(YT + '/live', c('라이브/YouTube 버튼')).replace('<a ', '<a id="live-youtube" ')}
    </div>
  </div>
</section>
<dialog class="live-dlg" id="live-dlg" aria-labelledby="live-dlg-title">
  <div class="dlg-body">
    <h2 id="live-dlg-title">${c('라이브/알림 창 제목')}</h2>
    <section><h3>${c('라이브/YouTube 알림 제목')}</h3><p>${c('라이브/YouTube 알림 설명')}</p>${ext(YT + '?sub_confirmation=1', c('라이브/YouTube 알림 버튼'), 'btn btn-accent')}</section>
    <section id="live-web-part"><h3>${c('라이브/브라우저 알림 제목')}</h3><p>${c('라이브/브라우저 알림 설명')}</p><button type="button" class="btn btn-stage-ghost" id="live-web">${c('라이브/브라우저 알림 켜기 버튼')}</button><p id="live-out" role="status"></p></section>
    <div class="dlg-actions"><button type="button" class="nav-btn" id="live-dlg-close">${c('라이브/닫기 버튼')}</button></div>
  </div>
</dialog>
<script type="application/json" id="live-text">${JSON.stringify({ ...liveText, icon: AVATAR }).replace(/</g, '\\u003c')}</script>`;

// 라이트와 다크를 바꾸는 단추. 홈페이지와 관리자 페이지가 같이 씁니다.
// 해와 달. 홈페이지의 모드 스위치와 관리자 페이지의 모드 단추가 함께 씁니다.
const [sun, moon] = ['<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>', '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'];
const themeSwitch = `<button class="theme-switch" id="theme-toggle" type="button" role="switch" aria-checked="false" aria-label="다크 모드로 전환">
        <span class="sw-track" aria-hidden="true">
          <span class="sw-icon sw-sun">${sun}</span>
          <span class="sw-icon sw-moon">${moon}</span>
          <span class="sw-thumb"></span>
        </span>
        <span class="sw-label"><span class="lbl-light">라이트</span><span class="lbl-dark">다크</span></span>
      </button>`;

// PC에서 휴대폰 크기로 바꿔 보는 단추(uiScript). 휴대폰에서는 나오지 않습니다.
const mobileButton = `<button class="mobile-btn" id="mobile-preview-btn" type="button" aria-label="모바일 화면으로 보기" title="모바일 화면(390px)으로 보기">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
        <span>모바일</span>
      </button>`;

// 모든 화면을 만든 뒤 한꺼번에 저장합니다. 문서에 잘못된 곳이 있으면 아무것도 바꾸지 않습니다.
const pages = [];
const page = ({ file, tab, title, desc, body, texts, script = '', head = '' }) => {
  const cur = (k) => (k === tab ? ' aria-current="page"' : '');
  const desktopNav = TABS.map((t) => `<a href="${t.href}"${cur(t.key)}>${t.label}</a>`).join('');
  const bottomNav = TABS.map((t) => `<a href="${t.href}"${cur(t.key)}>${t.icon}<span>${t.label}</span></a>`).join('');

  const data = texts ? `<script type="application/json" id="page-text">${JSON.stringify(texts).replace(/</g, '\\u003c')}</script>\n` : '';

  pages.push([file, `<!doctype html>
<html lang="ko" data-theme="light" data-accent="${theme.accent}" data-size="${theme.size}" data-back="${theme.back}" data-texture="${theme.texture}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#f6f5f1">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="${AVATAR}">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+JP:wght@700;900&family=Noto+Sans+KR:wght@400;600;700;900&display=swap">
${themeInit}
<link rel="stylesheet" href="assets/style.css">${head}
</head>
<body data-tab="${tab}">
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="topbar">
  <div class="wrap topbar-inner">
    ${sideButton}<a class="brand" href="./">
      <img class="brand-mark" src="${AVATAR}" alt="" width="34" height="34">
      <span class="brand-text">
        <strong>${NAME}</strong>
        <small>${c('위쪽 버튼/로고 아래 작은 글')}</small>
      </span>
    </a>
    <nav class="topnav" aria-label="주 메뉴">${desktopNav}</nav>
    <div class="top-actions">
      ${mobileButton}
      ${themeSwitch}
      ${ext(YT + '?sub_confirmation=1', c('위쪽 버튼/구독 버튼'), 'btn btn-accent btn-sub')}
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="paper-bg paper-footer">
  <div class="wrap">
    <div class="embossed-brand" aria-hidden="true">${NAME}</div>
    <nav class="footer-nav" aria-label="하단 바로가기">
      <a href="community.html">${c('메뉴/커뮤니티')}</a>
      <a href="./">${c('메뉴/영상')}</a>
      <a href="concerts.html">${c('메뉴/내한 공연')}</a>
      <a href="about.html">${c('화면 맨 아래/채널 소개 링크')}</a>
    </nav>
    <p class="footer-copy">${c('화면 맨 아래/저작권 표시')}</p>
    <p class="footer-copy">${c('화면 맨 아래/권리자 안내')}</p>
  </div>
</footer>
<button class="scroll-top" id="scroll-top" type="button" aria-label="맨 위로 이동">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
</button>
<nav class="bottom-nav" aria-label="하단 탭 메뉴">${bottomNav}</nav>
${liveHtml}
${sideHtml}${uiScript}
<script type="module" src="assets/drag.js"></script>
<script type="module" src="assets/live.js"></script>
${data}${script}
</body>
</html>
`]);
};

const ld = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Organization', name: NAME, alternateName: 'YeEul J-POP',
  description: c.text('검색 정보/채널 한 줄 설명'), logo: AVATAR, email: MAIL, foundingDate: '2023-01-29', sameAs: [YT],
});

/* 1. 영상 (메인 홈) */
page({
  file: 'index.html',
  tab: 'videos',
  title: v.plain('검색 정보/브라우저 탭 제목'),
  desc: v.plain('검색 정보/검색 결과 설명'),
  head: `\n<link rel="preconnect" href="https://i.ytimg.com">\n<script type="application/ld+json">${ld}</script>`,
  body: `<section class="paper-bg hero">
  <div class="wrap">
    <div class="kicker">${v('첫 화면/작은 영문 제목')}</div>
    <h1 class="hero-title">
      ${v('첫 화면/큰 제목 윗줄')}<br>
      <span class="line-accent">${v('첫 화면/큰 제목 아랫줄')}</span>
    </h1>
    <div class="sub-stack" aria-label="채널 슬로건">
      <span class="sub-kr">${v('첫 화면/한국어 문구')}</span>
      <span class="sub-jp">${v('첫 화면/일본어 문구')}</span>
    </div>
    <div class="hero-meta">
      <span class="stat-pill">${v('첫 화면/최고 조회수 이름')} <strong id="stat-top">—</strong></span>
      <span class="stat-pill">${v('첫 화면/숏폼 수 이름')} <strong id="stat-shorts">—</strong> · ${v('첫 화면/가사 번역 수 이름')} <strong id="stat-lyrics">—</strong></span>
      ${bellButton('stat-pill')}
    </div>
  </div>
</section>
${tearDown()}
<section class="stage" id="stage">
  <div class="wrap">
    <div class="stage-head">
      <div>
        <div class="stage-eyebrow">${v('인기 숏폼/작은 영문 제목')}</div>
        <h2 class="stage-title">${v('인기 숏폼/제목')}</h2>
      </div>
      <div class="seg" role="group" aria-label="숏폼 정렬">
        <button type="button" id="stage-new" aria-pressed="true">${v('인기 숏폼/최신 버튼')}</button>
        <button type="button" id="stage-top" aria-pressed="false">${v('인기 숏폼/인기 버튼')}</button>
      </div>
    </div>
    <ol class="shorts-rail" id="cues" aria-label="대표 숏폼 영상"></ol>
    <p id="fail" class="fail-box" hidden>영상 목록을 불러오지 못했습니다. ${ext(YT + '/videos', 'YouTube 채널에서 보기')}</p>
    <noscript><p class="fail-box">영상 목록을 보려면 JavaScript가 필요합니다. ${ext(YT + '/videos', 'YouTube 채널에서 보기')}</p></noscript>
  </div>
</section>
${tearUp()}
<section class="paper-bg archive" id="videos">
  <div class="wrap">
    <div class="sec-head">
      <h2>${v('전체 영상/제목')}</h2>
      <p class="sub" id="updated"></p>
    </div>
    <div id="browse">
      <div class="format-bar" id="tabs" role="group" aria-label="영상 형식"></div>
      <div class="toolbar">
        <input id="q" type="search" placeholder="${v.plain('전체 영상/검색 칸 안내')}" aria-label="영상 검색">
        <select id="artist" aria-label="아티스트"><option value="">모든 아티스트</option></select>
        <select id="sort" aria-label="정렬"><option value="new">최신순</option><option value="views">조회수순</option></select>
      </div>
      <div class="topic-chips" id="chips" role="group" aria-label="주제"></div>
      <p id="count" class="skip" role="status"></p>
      <ul class="vgrid" id="grid"></ul>
      <div class="empty" id="empty" hidden>
        <p>${v('전체 영상/결과가 없을 때')}</p>
        <p><button class="btn btn-accent" id="reset" type="button">${v('전체 영상/조건 지우기 버튼')}</button></p>
      </div>
      <div class="more-wrap">
        <button class="btn btn-ink" id="more" type="button" hidden>${v('전체 영상/더 보기 버튼')}</button>
        <span id="older" hidden>${ext(YT + '/shorts', v('전체 영상/YouTube로 가는 버튼'), 'btn btn-ghost')}</span>
      </div>
    </div>
  </div>
</section>

<dialog id="dlg" aria-labelledby="dtitle">
  <div class="dlg-frame" id="frame"></div>
  <div class="dlg-body">
    <span class="dlg-kicker" id="dkicker"></span>
    <h3 id="dtitle"></h3>
    <div class="dlg-info"><p class="dlg-meta" id="dmeta"></p><a class="dlg-write" id="dwrite" href="community.html">${v('영상 창/글쓰기 버튼')}</a></div>
    <div class="dlg-actions">
      <button class="nav-btn" id="dprev" type="button">◀ 이전</button>
      <button class="nav-btn" id="dnext" type="button">다음 ▶</button>
      <span class="spacer"></span>
      ${ext(YT, 'YouTube에서 보기 ↗', 'btn btn-accent btn-sm').replace('<a ', '<a id="dlink" ')}
      <button class="nav-btn" id="dclose" type="button">닫기</button>
    </div>
  </div>
</dialog>`,
  texts: { topics: {
    compare: v.text('주제 이름/음색 비교'),
    cover: v.text('주제 이름/커버·라이브'),
    story: v.text('주제 이름/J-POP 이야기'),
    rank: v.text('주제 이름/순위·투표'),
    playlist: v.text('주제 이름/추천·플레이리스트'),
    news: v.text('주제 이름/공연·방송 소식'),
    lyrics: v.text('주제 이름/가사 번역'),
    vlog: v.text('주제 이름/직찍·V-log'),
  } },
  script: '<script type="module" src="assets/home.js"></script>',
});

/* 2. 커뮤니티 */
page({
  file: 'community.html',
  tab: 'community',
  title: m.plain('검색 정보/브라우저 탭 제목'),
  desc: m.plain('검색 정보/검색 결과 설명'),
  body: `<section class="paper-bg hero hero-tab">
  <div class="wrap">
    <div class="kicker">${m('화면 위쪽/작은 영문 제목')}</div>
    <h1 class="hero-title hero-sub"><span class="line-accent">${m('화면 위쪽/큰 제목')}</span></h1>
    <p class="hero-lead">${m('화면 위쪽/소개 글')}</p>
  </div>
</section>
${tearDown()}
${noticeHtml}
${tearUp()}
<section class="paper-bg tab-body">
  <div class="wrap">
    ${postsHtml}
  </div>
</section>`,
  texts: { community: { none: m.text('커뮤니티 게시판/글이 없을 때'), more: m.text('커뮤니티 게시판/긴 글 더보기'), less: m.text('커뮤니티 게시판/긴 글 접기'), copied: m.text('글쓰기/복사한 뒤'), blocked: m.text('글쓰기/YouTube가 열리지 않았을 때'), copyFailed: m.text('글쓰기/복사하지 못했을 때') }, ...(boardOn && { board: { ...boardTexts, t: { ...boardTexts.t, ...Object.fromEntries(['버튼/앨범 찾기', '버튼/앨범 빼기', '칸 이름/앨범 표지', '칸 이름/앨범 찾기 예시', '알림/앨범을 넣지 않았을 때', '알림/앨범을 찾지 못했을 때'].map((x) => [x, ad.text(x)])) } } }) },
  head: '\n<link rel="stylesheet" href="assets/board.css">',
  script: '<script type="module" src="assets/community.js"></script>' + (boardOn ? '\n<script type="module" src="assets/board.js"></script>' : ''),
});

/* 내 정보. 왼쪽 위 메뉴에서 들어갑니다. */
if (boardOn) page({
  file: 'me.html',
  tab: '',
  title: h.plain('검색 정보/브라우저 탭 제목'),
  desc: h.plain('검색 정보/검색 결과 설명'),
  body: `<section class="paper-bg hero hero-tab">
  <div class="wrap">
    <div class="kicker">${h('화면 위쪽/작은 영문 제목')}</div>
    <h1 class="hero-title hero-sub"><span class="line-accent">${h('화면 위쪽/큰 제목')}</span></h1>
    <p class="hero-lead">${h('화면 위쪽/소개 글')}</p>
  </div>
</section>
<section class="paper-bg tab-body">
  <div class="wrap">
    <div class="tool me" id="me-view"></div>
    <template id="board-privacy">${b('안내/개인정보 안내')}</template>
    <template id="leave-guide">${b.block('알림/탈퇴 안내')}</template>
  </div>
</section>`,
  texts: { board: { words: boardTexts.words, t: { ...boardTexts.t, ...Object.fromEntries(h.keys('관리자').map((x) => [x, h.text(x)])) } } },
  // 아이폰은 홈 화면에 추가한 화면에서만 알림을 받을 수 있어 me.webmanifest를 둡니다.
  head: '\n<meta name="robots" content="noindex">\n<link rel="manifest" href="me.webmanifest">\n<link rel="apple-touch-icon" href="assets/icon-192.png">\n<link rel="stylesheet" href="assets/board.css">',
  script: '<script type="module" src="assets/me.js"></script>',
});

/* 회원 활동. 별명을 누르면 들어갑니다. */
if (boardOn) page({
  file: 'member.html',
  tab: 'community',
  title: w.plain('검색 정보/브라우저 탭 제목'),
  desc: w.plain('검색 정보/검색 결과 설명'),
  body: `<section class="paper-bg hero hero-tab">
  <div class="wrap">
    <div class="mb-top">
      <a class="mb-back" id="member-back" href="community.html"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 12H6m5-5-5 5 5 5"/></svg><span>${w('활동/커뮤니티로')}</span></a>
      <div class="mb-scope" id="member-scope" role="group" aria-label="${w.plain('활동/보기 범위')}" hidden><button type="button" aria-pressed="true">${w('활동/회원 보기')}</button><button type="button" aria-pressed="false">${w('활동/보관함 보기')}</button></div>
    </div>
    <div class="kicker" id="member-kicker">${w('활동/회원 영문 제목')}</div>
    <h1 class="hero-title hero-sub"><span class="line-accent" id="member-title">${w('활동/회원 제목')}</span></h1>
    <p class="hero-lead" id="member-lead">${w('활동/회원 소개')}</p>
  </div>
</section>
<section class="paper-bg tab-body">
  <div class="wrap"><div class="tool me" id="member-view"></div></div>
</section>`,
  texts: { board: { ...(klipyKey && { klipyKey }), tags: boardTags, tagNow, words: boardTexts.words, t: { ...boardTexts.t, ...Object.fromEntries(w.keys('활동').map((x) => [x, w.text(x)])) } } },
  head: '\n<meta name="robots" content="noindex">\n<link rel="stylesheet" href="assets/board.css">',
  script: '<script type="module" src="assets/member.js"></script>',
});

/* 3. 내한 공연 */
const calTexts = { add: k.text('달력/내 캘린더 버튼'), google: k.text('달력/구글 캘린더 버튼'), file: k.text('달력/다른 캘린더 버튼'), timed: k.text('달력/캘린더에 적는 끝나는 시각 안내'), changed: k.text('달력/캘린더에 적는 변경 안내') };

page({
  file: 'concerts.html',
  tab: 'concerts',
  title: k.plain('검색 정보/브라우저 탭 제목'),
  desc: k.plain('검색 정보/검색 결과 설명'),
  body: `<section class="paper-bg hero hero-tab hub">
  <div class="wrap">
    <div class="kicker">${k('화면 위쪽/작은 영문 제목')}</div>
    <h1 class="hero-title hero-sub"><span class="line-accent">${k('화면 위쪽/큰 제목')}</span></h1>
    <p class="hero-lead">${k('화면 위쪽/소개 글')}</p>
  </div>
  <div class="wrap cal-sec">
    <div class="cal-toolbar">
      <div class="cal-nav" role="group" aria-label="월 이동">
        <button class="btn btn-ghost btn-sm" id="cal-prev" type="button" aria-label="이전 달">◀</button>
        <h2 class="cal-month" id="cal-month">—</h2>
        <button class="btn btn-ghost btn-sm" id="cal-next" type="button" aria-label="다음 달">▶</button>
        <button class="btn btn-ghost btn-sm" id="cal-today" type="button">오늘</button>
      </div>
      <div class="cal-search">
        <input id="cal-q" type="search" placeholder="${k.plain('달력/검색 칸 안내')}" aria-label="공연 검색">
        <select id="cal-status" aria-label="공연 상태">
          <option value="all">모든 일정</option>
          <option value="upcoming">예정·예매 중</option>
          <option value="done">${k.plain('달력/마감 표시')}된 공연</option>
        </select>
      </div>
    </div>

    <div class="cal-layout">
      <div class="cal-board">
        <div class="cal-weekdays" aria-hidden="true">
          <span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span class="sat">토</span>
        </div>
        <div class="cal-days" id="cal-days" role="group" aria-label="월간 내한 공연 달력"></div>
      </div>

      <aside class="cal-side" id="cal-side" aria-label="고른 날짜의 공연 정보">
        <div class="cal-jump" role="group" aria-label="공연 일정 이동">
          <button type="button" id="cal-jump-prev"><span class="cal-jump-way">◀ ${k('달력/이전 일정 버튼')}</span><span class="cal-jump-info"></span></button>
          <button type="button" id="cal-jump-next"><span class="cal-jump-way">${k('달력/다음 일정 버튼')} ▶</span><span class="cal-jump-info"></span></button>
        </div>
        <p class="cal-pick" id="cal-pick" role="status">${k('달력/날짜 고르기 안내')}</p>
        <div id="cal-day" hidden>
          <div class="cal-side-head">
            <h3 id="cal-list-title" aria-live="polite"></h3>
            <span class="cal-count" id="cal-count">0건</span>
          </div>
          <ul class="cal-list" id="cal-list"></ul>
        </div>
        <div class="cal-empty" id="cal-empty" hidden>
          <p class="cal-empty-title" id="cal-empty-title">${k('일정이 없을 때/등록된 공연이 하나도 없을 때 제목')}</p>
          <p class="cal-empty-desc" id="cal-empty-desc">${k('일정이 없을 때/등록된 공연이 하나도 없을 때 설명')}</p>
          <div class="btn-row">
            <a class="btn btn-accent btn-sm" href="report.html?topic=2">${k('달력/제보 버튼')}</a>
          </div>
        </div>
        <details class="cal-tbd" id="cal-tbd" hidden>
          <summary class="cal-tbd-head">
            <h4>${k('달력/날짜 미정 묶음 제목')}</h4>
            <span class="cal-count" id="cal-tbd-count">0건</span>
          </summary>
          <ul class="cal-list" id="cal-tbd-list"></ul>
        </details>
        <p class="cal-note" id="cal-updated"></p>
        <p class="cal-source" id="cal-source" hidden>${k('달력/지난 공연 자료 안내')}</p>
      </aside>
    </div>
  </div>
</section>`,
  texts: {
    failed: [k.text('일정이 없을 때/일정을 불러오지 못했을 때 제목'), k.text('일정이 없을 때/일정을 불러오지 못했을 때 설명')],
    note: k.text('달력/예매 전 안내'),
    done: k.text('달력/마감 표시'),
    pick: k.text('달력/날짜 고르기 안내'),
    found: k.text('달력/검색한 뒤'),
    link: k.text('달력/공연 제목 링크 설명'),
    doneLink: k.text('달력/마감한 공연 제목 링크 설명'),
    noJump: k.text('달력/이전·다음 일정이 없을 때'),
    cal: calTexts,
    none: [k.text('일정이 없을 때/등록된 공연이 하나도 없을 때 제목'), k.text('일정이 없을 때/등록된 공연이 하나도 없을 때 설명')],
    noneOnDay: [k.text('일정이 없을 때/고른 날짜에 공연이 없을 때 제목'), k.text('일정이 없을 때/고른 날짜에 공연이 없을 때 설명')],
    noneInList: [k.text('일정이 없을 때/검색 결과에 공연이 없을 때 제목'), k.text('일정이 없을 때/검색 결과에 공연이 없을 때 설명')],
  },
  script: '<script type="module" src="assets/concerts.js"></script>',
});

/* 4. 채널 소개. 프로필과, 거기서 들어가는 화면 다섯 개(제보하기, 협업 문의, 정책 문서 셋)의 카드가 있습니다. */
const icon = (d, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const contactOn = !!(contactUrl || boardConfig); // 게시판을 켜야 로그인할 수 있고, 로그인한 사람의 문의만 저장합니다.

// 정책 문서의 조항. 목차에 나오는 짧은 설명과 분류는 문서의 "목차 설명"과 "조항 분류"에서 찾고, 없으면 비워 둡니다. 제목으로 바로 가는 주소(#owners 등)는 ids에 적습니다.
const clauses = (x, list, ids = {}) => {
  const kinds = x.keys('조항 분류').map((key) => [key.slice(key.indexOf('/') + 1), x.text(key).split(',').map((s) => s.trim())]);
  const notes = x.keys('목차 설명');
  return list.map((it, i) => ({
    ...it,
    id: ids[it.name] ?? `c${i + 1}`,
    no: String(i + 1).padStart(2, '0'),
    note: notes.includes(`목차 설명/${it.name}`) ? x(`목차 설명/${it.name}`) : '',
    kind: kinds.find(([, names]) => names.includes(it.name))?.[0] ?? '',
  }));
};
const pair = (part, cls) => `<div class="split${cls}">
<div><h3>${p(`${part}/왼쪽 제목`)}</h3>${p.block(`${part}/왼쪽 내용`)}</div>
<div><h3>${p(`${part}/오른쪽 제목`)}</h3>${p.block(`${part}/오른쪽 내용`)}</div>
</div>`;
const clause = (part, html) => ({ name: p.text(`${part}/제목`), title: p(`${part}/제목`), html });
const DOCS = [
  { file: 'copyright.html', x: p, about: '저작권 설명', icon: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.5a3.5 3.5 0 1 0 0 5"/>', intro: p('화면 위쪽/소개 글'), list: clauses(p, [
    clause('권리 구분', pair('권리 구분', ' is-owner')),
    clause('이용 범위', `${pair('이용 범위', '')}\n${p.block('이용 범위/아래 설명')}`),
    clause('권리자 안내', p.block('권리자 안내/내용')),
  ], { [p.text('권리자 안내/제목')]: 'owners' }) },
  { file: 'legal.html', x: l, about: '법적 고지 설명', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>', intro: l('화면 위쪽/소개 글'), list: clauses(l, l.body(), { '협업 문의': 'sponsor' }) },
  // 게시판을 열면 "회원가입과 댓글이 없다"는 소개 글이 사실과 달라지므로 바꿉니다.
  { file: 'privacy.html', x: r, about: '개인정보 설명', icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', intro: [r('화면 위쪽/소개 글'), b('안내/처리방침 소개 글')][boardConfig ? 1 : 0], chips: true, list: clauses(r, [...(contactOn ? co.body() : []), ...(fbConfig ? ad.body() : []), ...(boardConfig ? b.body() : []), ...r.body()], { '협업 문의로 받는 정보': 'contact', '제보하기로 받는 정보': 'tip', '게시판에서 받는 정보': 'board' }) },
].map((d) => ({ ...d, name: d.x('화면 위쪽/큰 제목'), date: d.x('시행일/시행일') }));
const TALK = [['report.html', a('제보하기/제목')], ['contact.html', co('화면 위쪽/큰 제목')]];

const roleCard = ({ href, draw, go, name, text, meta }) => `<a class="role-card" href="${href}">
          <span class="role-top"><span class="role-ico">${icon(draw)}</span><span class="role-go">${go}</span></span>
          <strong>${name}</strong>
          <span class="role-text">${text}</span>
          <span class="role-meta">${meta.map((x) => `<span>${x}</span>`).join('')}</span>
        </a>`;
const hubGroup = (part, cls, cards) => `<section class="hub-group">
      <div class="hub-label"><h2>${a(`${part}/제목`)}</h2><p>${a(`${part}/설명`)}</p></div>
      <div class="role-grid ${cls}">
        ${cards.map((x) => roleCard({ go: a(`${part}/이동 표시`), ...x })).join('\n        ')}
      </div>
    </section>`;

// 예전 주소로 들어온 사람을 제보하기 화면으로 보냅니다. 예: about.html?topic=2#report
const toReport = '\n<script>if(location.hash===\'#report\')location.replace(\'report.html\'+location.search);</script>';
page({
  file: 'about.html',
  tab: 'about',
  title: a.plain('검색 정보/브라우저 탭 제목'),
  desc: a.plain('검색 정보/검색 결과 설명'),
  head: toReport,
  body: `<section class="paper-bg hero hero-tab hub">
  <div class="wrap">
    <div class="kicker">${a('화면 위쪽/작은 영문 제목')}</div>
    <h1 class="hero-title hero-sub"><span class="line-accent">${a('화면 위쪽/큰 제목')}</span></h1>
    <p class="hero-lead">${a('화면 위쪽/소개 글')}</p>
  </div>
  <div class="wrap hub-main">
    <section class="ap">
      <div class="ap-main">
        <div class="polaroid"><img src="${AVATAR}" alt="카메라를 들고 있는 채널 프로필 사진" width="110" height="110"></div>
        <div>
          <p class="ap-eyebrow">${a('채널 소개 카드/이름 옆 작은 글')}</p>
          <h2>${NAME}</h2>
          <div class="ap-text">${a.block('채널 소개 카드/소개 글')}</div>
          <div class="btn-row">
            ${ext(YT, a('채널 소개 카드/YouTube 버튼'), 'btn btn-accent btn-sm')}
            <a class="btn btn-stage-ghost btn-sm" href="mailto:${MAIL}">${a('채널 소개 카드/이메일 버튼')}</a>
            ${bellButton('btn btn-stage-ghost btn-sm')}
          </div>
        </div>
      </div>
      <p class="ap-official"><span class="ap-i" aria-hidden="true">i</span><span><strong>${a('공식 계정/제목')}</strong> · ${a('공식 계정/안내')}</span></p>
    </section>
    ${hubGroup('소통 안내', 'is-two', [
      { href: TALK[0][0], name: TALK[0][1], text: a('소통 안내/제보 설명'), meta: [a('소통 안내/제보 덧붙임')], draw: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>' },
      { href: TALK[1][0], name: TALK[1][1], text: a('소통 안내/협업 설명'), meta: [a('소통 안내/협업 덧붙임')], draw: '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>' },
    ])}
    ${hubGroup('정책 안내', 'is-three', DOCS.map((d) => ({ href: d.file, name: d.name, text: a(`정책 안내/${d.about}`), draw: d.icon, meta: [`${d.list.length}${a('정책 읽기 화면/조항 수')}`, d.date.replace(/^(\d+)년 (\d+)월 (\d+)일$/, (_, y, m1, d1) => `${y}.${m1.padStart(2, '0')}.${d1.padStart(2, '0')}`)] })))}
  </div>
</section>`,
});

/* 채널 소개에서 들어가는 화면들. 맨 위 띠에 돌아가기와 같은 묶음의 다른 화면이 있고, 그 아래 제목 칸과 본문이 옵니다. */
const subPage = ({ tabs, group, name, intro, side = '', main, ...rest }) => page({
  ...rest,
  tab: 'about',
  body: `<div class="sub-bar">
  <div class="wrap">
    <a class="sub-back" href="about.html"><span>${icon('<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>', 14)}</span>${a('정책 읽기 화면/돌아가기 버튼')}</a>
    <nav class="sub-tabs" aria-label="${a.plain(`${group}/제목`)}">${tabs.map(([file, label, count]) => `<a href="${file}"${file === rest.file ? ' aria-current="page"' : ''}>${label}${count ? ` <small>${count}</small>` : ''}</a>`).join('')}</nav>
  </div>
</div>
<section class="paper-bg sub-body">
  <div class="wrap">
    <header class="sub-head">
      <div><h1>${name}</h1><p>${intro}</p></div>${side}
    </header>
${main}
  </div>
</section>`,
});

const must = `<em class="must">${co('양식/필수 표시')}</em>`;
const TOPICS = [1, 2, 3, 4, 5].map((n) => c.plain(`제보 양식/주제 ${n}`));
subPage({
  file: 'report.html',
  tabs: TALK,
  group: '소통 안내',
  name: TALK[0][1],
  intro: a('제보하기/설명'),
  title: a.plain('제보하기/브라우저 탭 제목'),
  desc: a.plain('제보하기/검색 결과 설명'),
  main: `<div class="tool"><form id="rform">
<div class="quick"><strong id="quick-name">${a('빠른 제보/이름')}</strong>
<div class="quick-pills" role="group" aria-labelledby="quick-name">${['🎵', '🎤', '✏️', '🚨'].map((x, i) => `<button class="quick-pill" type="button" data-pick="${TOPICS[i]}" aria-pressed="false">${x} ${a(`빠른 제보/카드 ${i + 1} 제목`)}</button>`).join('')}</div></div>
<div class="f-two">
<label><span>${c('제보 양식/주제 칸 이름')} ${must}</span><select id="rtopic" required><option value="">${c.plain('제보 양식/주제 고르기 안내')}</option>${TOPICS.map((x) => `<option value="${x}">${x}</option>`).join('')}</select></label>
<label><span>${c('제보 양식/주소 칸 이름')} <small>${c('제보 양식/주소 칸 설명')}</small></span><input id="rlink" type="url" autocomplete="off" maxlength="500" placeholder="https://"></label>
</div>
<label><span>${c('제보 양식/내용 칸 이름')} ${must}</span><textarea id="rnote" rows="5" maxlength="1000" required placeholder="${c.plain('제보 양식/내용 칸 예시')}"></textarea></label>
<div class="form-foot"><div class="btn-row"><button class="btn btn-accent" id="rsend">${c(boardConfig ? '제보 양식/보내기 버튼' : '제보 양식/메일 보내기 버튼')}</button><button class="btn btn-ghost" type="button" id="rcopy" hidden>${c('제보 양식/복사 버튼')}</button></div></div>
</form><div class="out" id="rout" role="status"></div></div>`,
  texts: {
    mail: MAIL,
    db: !!boardConfig, // 로그인한 사람만 양식으로 보내므로, 게시판을 켰을 때만 씁니다.
    sendButton: c.text('제보 양식/보내기 버튼'),
    mailButton: c.text('제보 양식/메일 보내기 버튼'),
    checking: c.text('제보 양식/로그인을 확인하는 중'), login: c.text('제보 양식/로그인 안내'), loginLink: c.text('제보 양식/로그인 버튼'), already: c.text('제보 양식/오늘 이미 보냈을 때'),
    sent: c.text('제보 양식/보낸 뒤 안내'),
    failed: c.text('제보 양식/보내지 못했을 때'),
    opened: c.text('제보 양식/메일 앱을 연 뒤 안내'),
    copied: c.text('제보 양식/복사한 뒤 안내'),
  },
  script: '<script type="module" src="assets/report.js"></script>',
});

subPage({
  file: 'contact.html',
  tabs: TALK,
  group: '소통 안내',
  name: TALK[1][1],
  intro: co('화면 위쪽/소개 글'),
  title: co.plain('검색 정보/브라우저 탭 제목'),
  desc: co.plain('검색 정보/검색 결과 설명'),
  main: `<div class="tool"><form id="cform">
<div class="f-two">
<label><span>${co('양식/이름')} ${must}</span><input name="name" autocomplete="name" maxlength="50" required></label>
<label><span>${co('양식/회사')} <small>${co('양식/회사 안내')}</small></span><input name="company" autocomplete="organization" maxlength="80"></label>
<label><span>${co('양식/이메일')} ${must}</span><input name="email" type="email" autocomplete="email" maxlength="120" required placeholder="name@example.com"></label>
<label><span>${co('양식/전화번호')}</span><input name="tel" type="tel" autocomplete="tel" maxlength="30"></label>
</div>
<label><span>${co('양식/문의 종류')}</span><select name="type"><option value="">${co.plain('양식/종류 고르기 안내')}</option>${co.plain('양식/종류 목록').split(',').map((x) => x.trim()).filter(Boolean).map((x) => `<option>${x}</option>`).join('')}</select></label>
<label><span>${co('양식/내용')} ${must}</span><textarea name="message" rows="6" maxlength="3000" required placeholder="${co.plain('양식/내용 예시')}"></textarea></label>
<label class="skip" aria-hidden="true">website<input name="website" tabindex="-1" autocomplete="off"></label>
${contactOn ? `<div class="cagree"><p>${co('양식/동의 안내')}</p><label><input type="checkbox" id="cagree" required><span>${co('양식/동의')} ${must}</span></label></div>` : ''}
<div class="form-foot"><div class="btn-row"><button class="btn btn-accent" id="csend">${co('양식/보내기 버튼')}</button><button class="btn btn-ghost" type="button" id="ccopy" hidden>${co('양식/복사 버튼')}</button></div></div>
</form><div class="out" id="cout" role="status" tabindex="-1"></div></div>`,
  texts: {
    mail: MAIL, url: contactUrl, db: !!boardConfig, sendButton: co.text('양식/보내기 버튼'), mailButton: co.text('양식/메일 앱 버튼'),
    checking: co.text('알림/로그인을 확인하는 중'), login: co.text('알림/로그인 안내'), loginLink: co.text('알림/로그인 버튼'), already: co.text('알림/오늘 이미 보냈을 때'),
    sending: co.text('알림/보내는 중'), sent: co.text('알림/보낸 뒤'), failed: co.text('알림/보내지 못했을 때'), opened: co.text('알림/메일 앱을 연 뒤'), copied: co.text('알림/복사한 뒤'),
  },
  script: '<script type="module" src="assets/contact.js"></script>',
});

/* 정책 문서. 글은 모두 화면에 들어 있고, 조항을 골라 보는 일은 policy.js가 합니다. 스크립트가 없으면 조항을 하나씩 펼쳐 읽습니다. */
const t5 = (x) => a(`정책 읽기 화면/${x}`);
// "### 제목"이 여러 개인 조항은 제목마다 칸으로 묶어 단추로 골라 보게 합니다. "***" 아래는 늘 보입니다.
const inParts = (html) => {
  const [head, ...rest] = html.split(/(?=<h3>)/);
  if (rest.length < 2 || html.includes('class="split')) return html;
  const [last, tail = ''] = rest.pop().split('\n<hr>\n');
  return `${head}${[...rest, last].map((x) => `<div class="rd-part">${x.trim()}</div>`).join('\n')}\n${tail}`;
};
for (const d of DOCS) {
  const kinds = d.chips ? [...new Set(d.list.map((x) => x.kind).filter(Boolean))] : [];
  subPage({
    file: d.file,
    tabs: DOCS.map((x) => [x.file, x.name, x.list.length]),
    group: '정책 안내',
    name: d.name,
    intro: d.intro,
    title: d.x.plain('검색 정보/브라우저 탭 제목'),
    desc: d.x.plain('검색 정보/검색 결과 설명'),
    ...(d.file === 'copyright.html' && { head: toReport }),
    side: `
      <div class="sub-side"><span class="sub-date">시행일 ${d.date}</span><div class="rd-mode" role="group" aria-label="읽는 방법" hidden><button type="button" data-mode="one" aria-pressed="true">${t5('항목별 보기 버튼')}</button><button type="button" data-mode="all" aria-pressed="false">${t5('전체 보기 버튼')}</button></div></div>`,
    main: `${kinds.length > 1 ? `<div class="rd-kinds" hidden><div role="group" aria-label="조항 분류"><button type="button" data-kind="" aria-pressed="true">${t5('전체 분류')} ${d.list.length}</button>${kinds.map((x) => `<button type="button" data-kind="${x}" aria-pressed="false">${x} ${d.list.filter((y) => y.kind === x).length}</button>`).join('')}</div><p>${t5('안내')}</p></div>
` : ''}<div class="rd" id="reader">
<nav class="rd-toc" aria-label="${a.plain('정책 읽기 화면/목차 제목')}">
<p class="rd-toc-head"><span>${t5('목차 제목')}</span><span id="rd-count">${d.list.length}${t5('조항 수')}</span></p>
<ol>${d.list.map((x, i) => `<li><a href="#${x.id}"${i ? '' : ' aria-current="true"'}><span class="rd-no">${x.no}</span><span><strong>${x.title}</strong>${x.note ? `<small>${x.note}</small>` : ''}</span></a></li>`).join('\n')}</ol>
</nav>
<div class="rd-pane">
<p class="rd-meta"><span id="rd-where" role="status">${d.name} · ${t5('조항')} ${d.list[0].no}</span><span class="rd-kind" id="rd-kind">${d.list[0].kind}</span></p>
${d.list.map((x, i) => `<details class="rd-item" id="${x.id}" data-kind="${x.kind}"${i ? '' : ' open'}>
<summary><span class="rd-no" aria-hidden="true">${x.no}</span><h2>${x.title}</h2><span class="rd-chev" aria-hidden="true">${icon('<polyline points="6 9 12 15 18 9"/>', 16)}</span></summary>
<div class="rd-body">
${inParts(x.html)}
</div></details>`).join('\n')}
<div class="rd-foot"><button type="button" class="btn btn-ghost btn-sm" id="rd-prev">${t5('이전 버튼')}</button><span id="rd-at">1 / ${d.list.length}</span><button type="button" class="btn btn-ghost btn-sm" id="rd-next">${t5('다음 버튼')}</button></div>
</div>
</div>
<script>document.getElementById('reader').dataset.mode='one';</script>${d.file === 'copyright.html' ? `
<p class="rd-link"><span>${p('제보 연결/안내')}</span><a class="btn btn-accent btn-sm" href="report.html">${p('제보 연결/버튼')}</a></p>` : ''}`,
    texts: { name: d.x.text('화면 위쪽/큰 제목'), clause: a.text('정책 읽기 화면/조항'), count: a.text('정책 읽기 화면/조항 수') },
    script: '<script type="module" src="assets/policy.js"></script>',
  });
}

/* 관리자 페이지. 메뉴에 넣지 않고 검색에도 나오지 않게 합니다. 협업 문의는 로그인한 관리자에게만 Firebase가 보내 줍니다. */
const adTexts = { config: fbConfig, theme, tags: boardTags, words: boardTexts.words, t: Object.fromEntries(['화면 위쪽/큰 제목', '화면 위쪽/소개 글', '화면 위쪽/로그인 안내', '화면 위쪽/오늘 방문자', '화면 위쪽/오늘 방문자 설명', '화면 위쪽/제보 안내', '화면 위쪽/볼 수 없는 사진 안내', '화면 위쪽/이용 제한 안내', '화면 위쪽/긴급 잠금 안내', '화면 위쪽/비상 숨김 안내', '화면 위쪽/소식 불러오기 안내', '화면 위쪽/소식 자동화 안내', '화면 위쪽/켜지 않았을 때', '화면 위쪽/견본 안내', ...['버튼', '상태', '협업 문의', '디자인', '칸 이름', '고르기', '알림'].flatMap((x) => ad.keys(x))].map((x) => [x, ad.text(x)])) };
const adName = ad.plain('화면 위쪽/큰 제목');
pages.push(['admin.html', `<!doctype html>
<html lang="ko" data-theme="light" data-accent="${theme.accent}" data-size="${theme.size}" data-back="${theme.back}" data-texture="${theme.texture}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#f6f5f1">
<title>${ad.plain('검색 정보/브라우저 탭 제목')}</title>
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700;900&display=swap">
${themeInit}
<link rel="stylesheet" href="assets/style.css">
<link rel="stylesheet" href="assets/admin.css">
</head>
<body class="ad">
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="admin.html">
      <span class="ad-mark" aria-hidden="true">${ad('화면 위쪽/로고 글자')}</span>
      <span class="brand-text"><strong>${ad('화면 위쪽/큰 제목')}</strong><small>${ad('화면 위쪽/작은 영문 제목')}</small></span>
    </a>
    <nav class="topnav" id="ad-nav" aria-label="${adName}"></nav>
    <div class="top-actions" id="ad-tools">
      ${mobileButton}
      <button class="ad-mode" id="theme-toggle" type="button" role="switch" aria-checked="false" aria-label="다크 모드로 전환"><span class="ad-to-light">${sun}라이트</span><span class="ad-to-dark">${moon}다크</span></button>
      <a class="btn btn-ghost ad-home" href="./" title="${ad.plain('화면 위쪽/돌아가기')}" aria-label="${ad.plain('화면 위쪽/돌아가기')}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>${ad('화면 위쪽/홈페이지')}</span></a>
    </div>
  </div>
</header>
<main class="ad-paper" id="ad-page" data-view="auth">
  <div class="ad-wrap">
    <div id="ad-top"></div>
    <div id="ad-main"></div>
  </div>
</main>
<nav class="bottom-nav" id="ad-bottom" aria-label="${adName}"></nav>
<script type="application/json" id="member-text">${JSON.stringify({ t: Object.fromEntries(['메뉴/확인', '메뉴/취소', '메뉴/알림 닫기'].map((x) => [x, h.text(x)])) }).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="page-text">${JSON.stringify(adTexts).replace(/</g, '\\u003c')}</script>
${uiScript}
<script type="module" src="assets/admin.js"></script>
</body>
</html>
`]);

// 끝나지 않은 공연의 일정 파일. iPhone은 이 파일을 열면 바로 캘린더에 넣는 화면이 나옵니다.
const calDir = new URL('../site/cal/', import.meta.url);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const { concerts } = JSON.parse(await readFile(new URL('../site/data/concerts.json', import.meta.url), 'utf8'));
await rm(calDir, { recursive: true, force: true });
await mkdir(calDir, { recursive: true });
await Promise.all(concerts.filter((x) => x.startDate && (x.endDate || x.startDate) >= today).map((x) => writeFile(new URL(`${x.id}.ics`, calDir), ics(x, calTexts))));

await Promise.all(pages.map(([file, html]) => writeFile(new URL(`../site/${file}`, import.meta.url), protect(html, { authDomain: fbConfig?.authDomain, contactUrl, spareUrl: fbConfig?.databaseURL }))));
console.log(`화면 ${pages.length}개를 만들었습니다.`);
for (const x of unused()) console.warn(`쓰이지 않는 항목: ${x}`);
