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
// 저장한 적이 없으면 null입니다.
export async function readDesign(config) {
  const res = await fetch(`${firestore(config)}/settings/design?key=${config.apiKey}`, { signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`design ${res.status}`);
  return sanitize(JSON.parse((await res.json()).fields.json.stringValue));
}

// 관리자로 로그인한 기기인지 적어 둡니다. 방문자로 세지 않고, 별명을 정하기 전에도 왼쪽 메뉴에 관리자 페이지를 보입니다. 권한은 Firebase가 따로 확인합니다.
const ADMIN = 'yeeul-admin';
export function markAdmin(on) {
  try { if (on) localStorage.setItem(ADMIN, '1'); else localStorage.removeItem(ADMIN); } catch { /* 저장소를 막아 둔 브라우저 */ }
}
export const adminMark = () => { try { return !!localStorage.getItem(ADMIN); } catch { return false; } };

// 하루 방문자 수. 한국 날짜마다 숫자 하나만 저장하고, 누가 무엇을 봤는지는 남기지 않습니다.
export const dayNo = (ms = Date.now()) => String(Math.floor((ms + 324e5) / 864e5));
export async function countVisit(config) {
  const KEY = 'yeeul-visit', day = dayNo();
  // 기기마다 하루에 한 번만 셉니다. 저장소를 막아 두었으면 겹쳐 세게 되므로 세지 않습니다.
  try { if (localStorage.getItem(ADMIN) || localStorage.getItem(KEY) === day) return; localStorage.setItem(KEY, day); } catch { return; }
  const res = await fetch(`${firestore(config)}:commit?key=${config.apiKey}`, { method: 'POST', keepalive: true, body: JSON.stringify({ writes: [{ transform: { document: `projects/${config.projectId}/databases/(default)/documents/visits/${day}`, fieldTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] } }] }) }).catch(() => null);
  if (!res?.ok) localStorage.removeItem(KEY); // 다음 화면에서 다시 셉니다.
}
