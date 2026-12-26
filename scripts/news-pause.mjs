// 소식 초안 요청을 잠시 끄거나 다시 켭니다. "소식-요청-켜고끄기.cmd"를 두 번 누르거나 npm run news:pause로 실행합니다.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { OFF } from './news-watch.mjs';
if (existsSync(OFF)) {
  rmSync(OFF);
  console.log('소식 요청을 켰습니다. 관리자 페이지에서 요청하면 이 PC가 초안을 만듭니다.');
} else {
  writeFileSync(OFF, '');
  console.log('소식 요청을 껐습니다. 다시 켤 때까지 초안을 만들지 않습니다. 만들던 것이 있으면 몇 초 안에 멈춥니다.');
}
