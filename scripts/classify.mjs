// 제목으로 주제와 아티스트를 정합니다. 분류를 바꾸고 싶으면 이 파일만 고치면 됩니다.
// 위에서부터 검사해 처음 맞는 주제 하나가 붙습니다.
export const TOPICS = [
  ['vlog', /v-?log|브이로그|직찍|팝업/i],
  ['compare', /음색\s*비교/],
  ['playlist', /playlist|플레이리스트|추천/i],
  ['rank', /순위|TOP\s*\d+|투표|월드컵|평생 한 곡/i],
  ['news', /라인업|세트리스트|내한 (?:공연|일정|확정)|콘서트 일정|티켓|개최/],
  ['lyrics', /가사|해석|번역|자막|한국어|발음/],
  ['cover', /커버|cover|부르는|부른|불러|노래방|콜라보|라이브|\blive\b/i],
];

export const ARTISTS = [
  ['Mrs. GREEN APPLE', /mrs\.?\s*green\s*apple|미세스|오오모리|大森/i],
  ['유우리', /유우리|優里/],
  ['Vaundy', /vaundy|바운디/i],
  ['요루시카', /요루시카|ヨルシカ|yorushika|n-buna|나부나/i],
  ['YOASOBI', /요아소비|yoasobi|이쿠라|幾田/i],
  ['tuki.', /츠키(?!미)|tuki\./i],
  ['Ado', /(?<![a-z])ado(?![a-z])|아도(?=[가의는 ])/i],
  ['Official髭男dism', /히게단|髭男/],
  ['요네즈 켄시', /요네즈|米津/],
  ['아이묭', /아이묭|あいみょん|aimyon/i],
  ['back number', /back\s*number|백넘버/i],
  ['Novelbright', /novelbright|노벨브라이트/i],
  ['이케(IKE)', /이케(?=[가의는 (]|$)|(?<![a-z])ike(?![a-z])/i],
  ['Saucy Dog', /saucy\s*dog|사우시/i],
  ['나토리', /나토리|なとり/],
  ['King Gnu', /king\s*gnu|킹누/i],
  ['RADWIMPS', /radwimps|래드윔프스/i],
  ['아타라요', /아타라요|あたらよ|atarayo/i],
];

export function classify(title, { inTranslationList = false } = {}) {
  // 𝐏𝐥𝐚𝐲𝐥𝐢𝐬𝐭 같은 장식 글자를 일반 글자로 바꿔 비교합니다.
  const t = title.normalize('NFKC');
  let topic = TOPICS.find(([, re]) => re.test(t))?.[0] ?? 'story';
  if (inTranslationList && (topic === 'story' || topic === 'cover')) topic = 'lyrics';
  return { topic, artists: ARTISTS.filter(([, re]) => re.test(t)).map(([n]) => n) };
}
