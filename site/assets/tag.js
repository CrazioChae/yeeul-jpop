// 제목과 내용의 단어를 보고 말머리를 고릅니다. 단어는 문구/10-게시판.md의 "말머리 추천 단어"에서 옵니다.
// 맞는 단어가 제목에 있으면 2점, 내용에 있으면 1점입니다. 단어 수는 세지 않습니다. 점수가 같으면 문구 파일에 먼저 적은 말머리입니다. 맞는 단어가 없으면 빈 글자입니다.
const plain = (text) => text.toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/안내한|내한테/g, ' ').replace(/\s+/g, '');

export function suggestTag(title, body, hints) {
  const head = plain(title), rest = plain(body);
  let best = '', top = 0;
  for (const [tag, words] of Object.entries(hints)) {
    const has = (text) => words.some((word) => text.includes(plain(word)));
    const score = (has(head) ? 2 : 0) + (has(rest) ? 1 : 0);
    if (score > top) { best = tag; top = score; }
  }
  return best;
}
