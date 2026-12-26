// 자동 실행이 게시판을 읽을 때 쓰는 계정. 누구나 보는 글, 댓글, 사진과 디자인만 읽을 수 있고 아무것도 쓰지 못합니다(firebase/firestore.rules의 robot).
// 계정은 npm run board:on(scripts/board-on.mjs)이 한 번 만듭니다. 로그인을 이어 가는 값은 GitHub의 비밀 값 BOARD_SYNC_TOKEN에만 있습니다.
export const robotMail = (projectId) => `board-sync@${projectId}.firebaseapp.com`;
const host = (emulator, name) => (emulator ? `http://127.0.0.1:${process.env.AUPORT ?? 9099}/${name}` : `https://${name}`);
const ask = async (url, body, type = 'application/json') => {
  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': type }, body });
  const got = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(got.error?.message ?? `로그인 ${res.status}`);
  return got;
};
// 새 계정을 만들고, 로그인을 이어 갈 값을 돌려줍니다.
export const createRobot = async ({ apiKey, projectId, emulator }, password) => (await ask(`${host(emulator, 'identitytoolkit.googleapis.com')}/v1/accounts:signUp?key=${apiKey}`, JSON.stringify({ email: robotMail(projectId), password, returnSecureToken: true }))).refreshToken;
// 이어 갈 값으로 한 시간 동안 쓸 로그인 증명을 받습니다.
export const robotToken = async ({ apiKey, emulator }, refresh) => (await ask(`${host(emulator, 'securetoken.googleapis.com')}/v1/token?key=${apiKey}`, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }), 'application/x-www-form-urlencoded')).id_token;
