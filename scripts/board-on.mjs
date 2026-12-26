// 게시판 동기화 계정을 만들고, 로그인을 이어 갈 값을 GitHub의 비밀 값에 넣습니다. 한 번만 실행합니다: npm run board:on
// 먼저 Firebase 콘솔의 Authentication에서 "이메일/비밀번호" 로그인을 켜고, 끝나면 다시 끕니다. 방법은 firebase/README.md에 있습니다.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRobot, robotMail, robotToken } from './robot.mjs';

const { firebase } = JSON.parse(await readFile(new URL('../channel.config.json', import.meta.url), 'utf8'));
const mail = robotMail(firebase.projectId);
const stop = (text) => { console.error(text); process.exit(1); };
const gh = (args, input) => spawnSync('gh', args, { input, encoding: 'utf8' });
if (gh(['auth', 'status']).status !== 0) stop('GitHub에 로그인되어 있지 않습니다. gh auth login 을 먼저 실행해 주세요.');

const HELP = {
  OPERATION_NOT_ALLOWED: 'Firebase 콘솔 → Authentication → 로그인 방법에서 "이메일/비밀번호"를 켠 뒤 다시 실행해 주세요.',
  EMAIL_EXISTS: `이미 만든 계정이 있습니다. Firebase 콘솔 → Authentication → 사용자에서 ${mail}을 지운 뒤 다시 실행해 주세요.`,
};
// 비밀번호는 아무도 모르게 버립니다. 로그인은 이어 가는 값으로만 합니다.
const refresh = await createRobot(firebase, randomBytes(32).toString('base64url')).catch((e) => stop(HELP[Object.keys(HELP).find((k) => e.message.startsWith(k))] ?? `계정을 만들지 못했습니다: ${e.message}`));
await robotToken(firebase, refresh);
const saved = gh(['secret', 'set', 'BOARD_SYNC_TOKEN', '--repo', 'CrazioChae/yeeul-jpop'], refresh);
if (saved.status !== 0) stop(`GitHub에 저장하지 못했습니다: ${saved.stderr.trim()}\n${HELP.EMAIL_EXISTS}`);
console.log(`동기화 계정을 만들고 GitHub에 저장했습니다.\n이제 Firebase 콘솔 → Authentication → 로그인 방법에서 "이메일/비밀번호"를 다시 꺼 주세요.`);
