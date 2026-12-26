// 내 컴퓨터에서 미리 보기: node scripts/serve.mjs → http://localhost:8090
// 켜 두면 문구/*.md를 저장할 때마다 화면을 다시 만듭니다. 브라우저는 새로 고침해 주세요.
import { execFile } from 'node:child_process';
import { watch } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from './push.mjs';
const root = fileURLToPath(new URL('../site', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.ics': 'text/calendar' };
let timer;
const build = () => execFile(process.execPath, [fileURLToPath(new URL('pages.mjs', import.meta.url))], (_, out, err) => console.log(`${out}${err}`.trim()));
watch(new URL('../문구/', import.meta.url), () => { clearTimeout(timer); timer = setTimeout(build, 300); });
build();

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(root, path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(root + sep)) throw 0;
    // 게시판 글은 이 컴퓨터에 없으므로 지금 홈페이지에 있는 것을 보입니다.
    const data = await readFile(file).catch(async (e) => {
      if (!/^\/data\/board[\w./-]*$/.test(path)) throw e;
      const live = await fetch(new URL(path.slice(1), SITE), { signal: AbortSignal.timeout(10000) });
      if (!live.ok) throw e;
      return Buffer.from(await live.arrayBuffer());
    });
    res.writeHead(200, { 'content-type': `${types[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' }).end(data);
  } catch { res.writeHead(404).end('404'); }
}).listen(8090, '127.0.0.1', () => console.log('http://localhost:8090'));
