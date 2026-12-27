// 글자 방향을 바꾸는 글자를 빼고, 보이는 글자가 하나도 없으면 빈 글로 봅니다. 이모지를 잇는 글자는 그대로 둡니다. firebase/firestore.rules의 shown과 같아야 합니다.
const TURN = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const SEEN = /[^\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Z}\p{M}\s\u115f\u1160\u3164\uffa0\u2800]/u;
// 운영자로 보이는 별명. 관리자만 씁니다. firebase/firestore.rules의 okName과 같아야 합니다.
export const STAFF = /운영|관리자|매니저|스태프|스탭|공식|채널주|예을|제이팝듣는|運営|管理|公式|yeeul|admin|official|staff/;
export const plain = (s) => { const x = s.replace(TURN, '').trim(); return SEEN.test(x) ? x : ''; };
