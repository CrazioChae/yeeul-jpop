// 하루 방문자 수를 세고, 관리자 페이지에서 저장한 디자인을 불러와 적용합니다. 다음 방문 때 깜박이지 않게 이 기기에 남겨 둡니다.
import { countVisit, paint, readDesign } from './design.js';
const root = document.documentElement;
const config = JSON.parse(document.querySelector('#design-load').dataset.config);
// 내 컴퓨터에서 볼 때는 세지 않습니다.
if (window.name !== 'design-preview' && (config.emulator || !['localhost', '127.0.0.1'].includes(location.hostname))) countVisit(config);
if (window.name !== 'design-preview') {
  try {
    const d = await readDesign(config);
    let picked = null;
    try {
      picked = localStorage.getItem('yeeul-theme');
      if (d) localStorage.setItem('yeeul-design', JSON.stringify(d)); else localStorage.removeItem('yeeul-design');
    } catch { /* 저장소를 막아 둔 브라우저 */ }
    if (d) {
      paint(root, d);
      // 방문자가 직접 고른 화면 모드가 먼저입니다.
      if (picked !== 'dark' && picked !== 'light') {
        root.dataset.theme = d.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : d.theme;
        document.dispatchEvent(new Event('yeeul-theme'));
      }
    }
  } catch (e) { console.warn(e.message); } // 불러오지 못하면 지금 디자인 그대로 둡니다.
}
