// 관리자 페이지에서 고르는 디자인. 고른 값은 <html>의 data-accent, data-size, data-back, data-texture가 되고 모양은 style.css에 있습니다.
export const ACCENTS = { cobalt: '#0028e8', crimson: '#cc0e24', magenta: '#a80d82', vermilion: '#c2360a', emerald: '#09755f', violet: '#5218d9', amber: '#995c00', ink: '#181a22' };
export const OPTIONS = {
  accent: Object.keys(ACCENTS),
  size: ['small', 'normal', 'large'],
  back: ['paper', 'white', 'cream', 'sky', 'pink'],
  texture: ['none', 'normal', 'strong'],
  theme: ['light', 'dark', 'auto'],
};
export const DEFAULT = { accent: 'cobalt', size: 'normal', back: 'paper', texture: 'normal', theme: 'light' };

// 정해진 값만 받고 나머지는 기본값으로 둡니다.
export const sanitize = (d) => Object.fromEntries(Object.entries(OPTIONS).map(([k, list]) => [k, list.includes(d?.[k]) ? d[k] : DEFAULT[k]]));
export const paint = (root, d) => { for (const k of ['accent', 'size', 'back', 'texture']) root.dataset[k] = d[k]; };

export const firestore = ({ projectId, emulator }) => `${emulator ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com'}/v1/projects/${projectId}/databases/(default)/documents`;

// 관리자로 로그인한 기기인지 적어 둡니다. 방문자로 세지 않고, 별명을 정하기 전에도 왼쪽 메뉴에 관리자 페이지를 보입니다. 권한은 Firebase가 따로 확인합니다.
const ADMIN = 'yeeul-admin';
export function markAdmin(on) {
  try { if (on) localStorage.setItem(ADMIN, '1'); else localStorage.removeItem(ADMIN); } catch { /* 저장소를 막아 둔 브라우저 */ }
}
export const adminMark = () => { try { return !!localStorage.getItem(ADMIN); } catch { return false; } };

// 한국 날짜를 1970년부터 센 번호. 출석, 방문자 수, 하루 횟수를 셀 때 씁니다.
export const dayNo = (ms = Date.now()) => String(Math.floor((ms + 324e5) / 864e5));
