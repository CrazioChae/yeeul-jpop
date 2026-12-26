// 소식 초안을 쓰는 PC의 계정을 만들고, 로그인을 이어 갈 값을 이 PC의 .env에 넣습니다. PC마다 한 번만 실행합니다: npm run news:pc
// 먼저 Firebase 콘솔의 Authentication에서 "이메일/비밀번호" 로그인을 켜고, 끝나면 다시 끕니다. 방법은 firebase/README.md에 있습니다.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { env, root } from './news.mjs';
import { NEWS_PC, createRobot, robotMail, robotToken } from './robot.mjs';

const { firebase } = JSON.parse(await readFile(new URL('channel.config.json', root), 'utf8'));
const mail = robotMail(firebase.projectId, NEWS_PC), file = new URL('.env', root), OFF = 'Firebase 콘솔 → Authentication → 로그인 방법에서 "이메일/비밀번호"를 다시 꺼 주세요.';
const stop = (text) => { console.error(text); process.exit(1); };
const HELP = {
  OPERATION_NOT_ALLOWED: 'Firebase 콘솔 → Authentication → 로그인 방법에서 "이메일/비밀번호"를 켠 뒤 다시 실행해 주세요.',
  EMAIL_EXISTS: `이미 만든 계정이 있습니다. Firebase 콘솔 → Authentication → 사용자에서 ${mail}을 지운 뒤 다시 실행해 주세요.`,
};
const key = env();
// 이미 넣은 값이 되면 새로 만들지 않습니다.
if (process.env.NEWS_PC_TOKEN && await robotToken(firebase, process.env.NEWS_PC_TOKEN).catch(() => null)) stop(`이미 연결되어 있습니다. 켜 두었다면 ${OFF}`);
// 비밀번호는 아무도 모르게 버립니다. 로그인은 이어 가는 값으로만 합니다.
const refresh = await createRobot(firebase, randomBytes(32).toString('base64url'), NEWS_PC).catch((e) => stop(HELP[Object.keys(HELP).find((k) => e.message.startsWith(k))] ?? `계정을 만들지 못했습니다: ${e.message}`));
const old = await readFile(file, 'utf8').catch(() => '');
await writeFile(file, `${[...old.split(/\r?\n/).filter((x) => x && !x.startsWith('NEWS_PC_TOKEN=')), `NEWS_PC_TOKEN=${refresh}`].join('\n')}\n`);
await robotToken(firebase, refresh);
console.log(`소식 PC의 계정을 만들고 이 PC에 저장했습니다.\n${OFF}`);
// 켜 둔 프로그램이 새 계정을 쓰게 다시 켭니다.
if (key) spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('scripts/news-on.ps1', root)), '-Keep'], { stdio: 'inherit' });
