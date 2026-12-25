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
