// 문구/*.md를 읽어 홈페이지에 넣을 글로 바꿉니다. 문서 쓰는 법은 문구/README.md에 있습니다.
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../문구/', import.meta.url);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// "## 구역"과 "### 항목"으로 나눕니다. "---" 아래는 자유롭게 쓰는 본문입니다. ">" 줄은 안내라서 화면에 나오지 않습니다.
export function parse(md, file = '문서') {
  const lines = md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => !/^\s*>/.test(l));
  const cut = lines.findIndex((l) => /^-{3,}\s*$/.test(l));
  const items = new Map();
  let section = '', key = null;
  for (const l of cut < 0 ? lines : lines.slice(0, cut)) {
    const h = l.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (h?.[1].length === 3) {
      key = `${section}/${h[2]}`;
      if (items.has(key)) throw new Error(`${file}: "## ${section}" 아래에 "### ${h[2]}"이(가) 두 번 있습니다.`);
      items.set(key, '');
    } else if (h) { section = h[2]; key = null; }
    else if (key) items.set(key, `${items.get(key)}${l}\n`);
  }
  for (const [k, v] of items) items.set(k, v.trim());
  return { items, body: cut < 0 ? '' : lines.slice(cut + 1).join('\n').trim() };
}

// 글 안의 {채널명}, {이메일}, {이메일:메일 제목}, [글자](주소), **굵게**를 바꿉니다.
export function inline(s, vars, { file = '문서', plain = false } = {}) {
  const out = esc(s.replace(/\s*\n\s*/g, ' ').trim()).replace(/\{([^{}:]+)(?::([^{}]+))?\}/g, (m, name, subject) => {
    if (name === '채널명') return esc(vars.name);
    if (name !== '이메일') throw new Error(`${file}: ${m}은(는) 쓸 수 없는 표시입니다. {채널명}, {이메일}만 쓸 수 있습니다.`);
    if (plain) return vars.mail;
    return `<a href="mailto:${vars.mail}${subject ? `?subject=${encodeURIComponent(`[${subject}] `)}` : ''}">${vars.mail}</a>`;
  });
  if (plain) return out;
  return out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
    if (/^https?:\/\//.test(url)) return `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
    if (/^[\w./?=#-]+$/.test(url)) return `<a href="${url}">${text}</a>`;
    throw new Error(`${file}: 링크 주소 "${url}"을(를) 확인해 주세요. https://로 시작해야 합니다.`);
  }).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

// 빈 줄로 나뉜 문단, "- " 목록, "### " 작은 제목, "***" 나누는 줄
export function block(s, vars, opt) {
  const out = [];
  let para = [], list = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join('\n'), vars, opt)}</p>`);
    if (list.length) out.push(`<ul>${list.map((x) => `<li>${inline(x, vars, opt)}</li>`).join('')}</ul>`);
    para = []; list = [];
  };
  for (const l of s.split('\n')) {
    const h = l.match(/^#{3,}\s*(.+)/), li = l.match(/^\s*[-*]\s+(.+)/);
    if (!l.trim()) flush();
    else if (/^\s*\*{3,}\s*$/.test(l)) { flush(); out.push('<hr>'); }
    else if (h) { flush(); out.push(`<h3>${inline(h[1], vars, opt)}</h3>`); }
    else if (li) { if (para.length) flush(); list.push(li[1]); }
    else if (list.length) list[list.length - 1] += `\n${l}`;
    else para.push(l);
  }
  flush();
  return out.join('\n');
}

// 본문을 "## 제목"마다 나눕니다. name은 문서에 적은 제목 그대로이고, title과 html은 화면에 넣는 글입니다.
export function sections(s, vars, opt) {
  return s.split(/^##\s+(?=\S)/m).slice(1).map((part) => {
    const [title, ...rest] = part.split('\n');
    return { name: title.trim(), title: inline(title, vars, opt), html: block(rest.join('\n'), vars, opt) };
  });
}

// name은 파일 이름에서 번호를 뺀 것입니다. 예: "영상" → 문구/2-영상.md
const used = new Map();
export function open(name, vars = {}) {
  const file = readdirSync(DIR).map((f) => f.normalize('NFC')).find((f) => f.replace(/^\d+-|\.md$/g, '') === name);
  if (!file) throw new Error(`문구 폴더에 "${name}" 문서가 없습니다.`);
  const opt = { file: `문구/${file}` };
  const { items, body } = parse(readFileSync(new URL(encodeURIComponent(file), DIR), 'utf8'), opt.file);
  const seen = used.get(opt.file)?.seen ?? new Set();
  used.set(opt.file, { items, seen });
  const raw = (key) => {
    seen.add(key);
    const [section, item] = key.split('/');
    if (!items.has(key)) throw new Error(`${opt.file}: "## ${section}" 아래에 "### ${item}"이(가) 없습니다. 이름표를 지우거나 바꿨는지 확인해 주세요.`);
    if (!items.get(key)) throw new Error(`${opt.file}: "### ${item}" 아래가 비어 있습니다. 글을 적어 주세요.`);
    return items.get(key);
  };
  return Object.assign((key) => inline(raw(key), vars, opt), {
    plain: (key) => inline(raw(key), vars, { ...opt, plain: true }), // 탭 제목, 입력칸 안내처럼 링크를 넣을 수 없는 곳
    text: (key) => inline(raw(key), vars, { ...opt, plain: true }).replace(/&(amp|lt|gt|quot);/g, (_, c) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[c]), // 화면 스크립트로 보내는 글
    keys: (section) => [...items.keys()].filter((x) => x.startsWith(`${section}/`)),
    block: (key) => block(raw(key), vars, opt),
    body: () => {
      if (!/^##\s+\S/m.test(body)) throw new Error(`${opt.file}: "---" 아래에 "## 제목"으로 시작하는 본문이 없습니다.`);
      return sections(body, vars, opt);
    },
  });
}

export const unused = () => [...used].flatMap(([file, { items, seen }]) => [...items.keys()].filter((k) => !seen.has(k)).map((k) => `${file}: ${k.replace('/', ' > ')}`));
