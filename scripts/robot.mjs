// 프로그램이 저장소에 로그인할 때 쓰는 계정. 할 수 있는 일은 firebase/firestore.rules가 정합니다.
// board-sync(robot): 자동 실행이 게시판을 읽고, 때가 된 예약 소식을 보이게 합니다. npm run board:on이 한 번 만들고, 로그인을 이어 가는 값은 GitHub의 비밀 값 BOARD_SYNC_TOKEN에만 있습니다.
// news-pc(newsPc): 소식 초안을 쓰는 PC. npm run news:pc가 한 번 만들고, 로그인을 이어 가는 값은 그 PC의 .env에만 있습니다.
export const NEWS_PC = 'news-pc';
export const robotMail = (projectId, who = 'board-sync') => `${who}@${projectId}.firebaseapp.com`;
const host = (emulator, name) => (emulator ? `http://127.0.0.1:${process.env.AUPORT ?? 9099}/${name}` : `https://${name}`);
const ask = async (url, body, type = 'application/json') => {
  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': type }, body });
  const got = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(got.error?.message ?? `로그인 ${res.status}`);
  return got;
};
// 새 계정을 만들고, 로그인을 이어 갈 값을 돌려줍니다.
export const createRobot = async ({ apiKey, projectId, emulator }, password, who) => (await ask(`${host(emulator, 'identitytoolkit.googleapis.com')}/v1/accounts:signUp?key=${apiKey}`, JSON.stringify({ email: robotMail(projectId, who), password, returnSecureToken: true }))).refreshToken;
// 이어 갈 값으로 한 시간 동안 쓸 로그인 증명을 받습니다.
export const robotToken = async ({ apiKey, emulator }, refresh) => (await ask(`${host(emulator, 'securetoken.googleapis.com')}/v1/token?key=${apiKey}`, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }), 'application/x-www-form-urlencoded')).id_token;
// 요청에 붙일 로그인 증명. 한 시간짜리라 50분마다 새로 받습니다. 이어 갈 값이 없으면 붙이지 않습니다.
export const signed = (config, refresh) => { let id, until = 0; return async () => { if (!refresh) return {}; if (Date.now() > until) { id = await robotToken(config, refresh); until = Date.now() + 3e6; } return { Authorization: `Bearer ${id}` }; }; };
