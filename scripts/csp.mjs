// 화면마다 "허락한 곳의 코드만 실행하고, 허락한 곳에만 연결한다"는 규칙(CSP)을 넣습니다. pages.mjs가 화면을 저장할 때 부릅니다.
// 새 사이트의 그림, 영상, 코드를 쓰려면 아래 목록에 그 주소를 더합니다. 빠뜨리면 브라우저가 막아 화면에 나오지 않습니다.
// 화면 안에 적은 <script>와 <style>은 내용의 확인값을 여기서 계산해 넣으므로, 고쳐도 따로 할 일이 없습니다. style="…"과 onclick="…"은 막히니 쓰지 않습니다.
import { createHash } from 'node:crypto';

export const ALLOW = {
  script: ['https://www.gstatic.com/firebasejs/', 'https://apis.google.com/js/', 'https://apis.google.com/_/scs/'], // Firebase와 Google 로그인
  style: ['https://fonts.googleapis.com'],
  font: ['https://fonts.gstatic.com'],
  img: [
    'https://i.ytimg.com', 'https://yt3.ggpht.com', 'https://yt3.googleusercontent.com', // 유튜브
    'https://*.mzstatic.com', // Apple 앨범 표지(cover.js)
    'https://tenor.com', 'https://*.tenor.com', 'https://*.giphy.com', 'https://*.klipy.com', 'https://i.gifer.com', 'https://i.imgur.com', // 댓글의 GIF(gif.js)
  ],
  connect: ['https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://itunes.apple.com', 'https://api.klipy.com'],
  frame: ['https://www.youtube.com', 'https://www.youtube-nocookie.com'],
};

// 브라우저는 줄바꿈을 \n으로 바꾼 뒤 확인하므로 똑같이 바꿔서 계산합니다. 글 묶음(JSON)은 실행하는 코드가 아니라서 뺍니다.
const hashes = (html, tag) => [...html.replace(/\r\n?/g, '\n').matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))]
  .filter(([, attrs = '', body]) => body && !/\ssrc=|type="application\/(ld\+)?json"/.test(attrs))
  .map(([, , body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`);

export function rules(html, { authDomain, contactUrl, spareUrl } = {}) {
  const list = (...xs) => [...new Set(xs.flat())].join(' ');
  return [
    "default-src 'none'",
    `script-src ${list("'self'", hashes(html, 'script'), ALLOW.script)}`,
    `style-src ${list("'self'", hashes(html, 'style'), ALLOW.style)}`,
    `font-src ${list(ALLOW.font)}`,
    `img-src ${list("'self'", 'data:', 'blob:', ALLOW.img)}`, // data와 blob은 글에 넣은 사진
    // 문의를 Google 시트로 받을 때(contact/README.md)는 script.google.com이 답을 다른 주소로 넘깁니다.
    // 비상 글쓰기(site/assets/spare.js)의 주소는 channel.config.json의 databaseURL입니다.
    `connect-src ${list("'self'", ALLOW.connect, spareUrl ? [new URL(spareUrl).origin] : [], contactUrl ? ['https://script.google.com', 'https://script.googleusercontent.com'] : [])}`,
    `frame-src ${list("'self'", ALLOW.frame, authDomain ? [`https://${authDomain}`] : [])}`, // self는 모바일 화면 미리보기와 디자인 미리 보기
    "manifest-src 'self'",
    "worker-src 'self'", // 관리자 알림(push-sw.js)
    "base-uri 'none'",
    "form-action 'none'", // 양식은 모두 화면의 코드가 보냅니다.
  ].join('; ');
}

// 규칙은 화면의 맨 앞에 있어야 그 뒤의 모든 것에 적용됩니다.
export function protect(html, options) {
  const head = '<meta charset="utf-8">\n';
  if (html.split(head).length !== 2) throw new Error('화면의 머리 부분을 찾지 못해 CSP를 넣지 못했습니다.');
  return html.replace(head, () => `${head}<meta http-equiv="Content-Security-Policy" content="${rules(html, options)}">\n`);
}
