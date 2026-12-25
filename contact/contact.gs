// 협업 문의를 관리자 메일로 보내는 프로그램입니다. 채널 Google 계정의 Apps Script에 붙여 넣어 씁니다.
// 설치 방법은 README.md에 있습니다. 문의 내용은 메일로만 보내고 다른 곳에 저장하지 않습니다.
const TO = 'jpopyeeul@gmail.com';
const PER_HOUR = 20; // 한 시간에 받는 문의 수. 장난 문의로 메일함이 차는 것을 막습니다.
const MAX = { name: 50, company: 80, email: 120, tel: 30, type: 30, message: 3000 };

function doPost(e) {
  let result;
  try {
    result = receive(JSON.parse(e.postData.contents));
  } catch (err) {
    console.error(err);
    result = { ok: false, error: 'failed' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// 주소를 브라우저로 열었을 때 켜져 있는지 확인하는 글입니다.
function doGet() {
  return ContentService.createTextOutput('협업 문의를 받는 중입니다.');
}

function receive(data) {
  if (data.website) return { ok: true }; // 사람에게 보이지 않는 칸을 채운 자동 프로그램
  const v = {};
  for (const key of Object.keys(MAX)) {
    v[key] = String(data[key] == null ? '' : data[key]).trim();
    if (key !== 'message') v[key] = v[key].replace(/\s+/g, ' ');
    if (v[key].length > MAX[key]) return { ok: false, error: 'invalid' };
  }
  if (!v.name || !v.message || data.agree !== true || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(v.email)) return { ok: false, error: 'invalid' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    // 답을 받지 못해 다시 누른 경우 같은 메일을 두 번 보내지 않습니다.
    const same = 'm' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(v), Utilities.Charset.UTF_8));
    if (cache.get(same)) return { ok: true };
    const hour = 'h' + Math.floor(Date.now() / 3600000);
    const count = Number(cache.get(hour) || 0);
    if (count >= PER_HOUR || MailApp.getRemainingDailyQuota() < 1) return { ok: false, error: 'limit' };
    MailApp.sendEmail(toMail(v));
    cache.put(hour, String(count + 1), 3600);
    cache.put(same, '1', 600);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function toMail(v) {
  const from = v.company || v.name;
  return {
    to: TO,
    replyTo: v.email, // 답장을 누르면 문의한 사람에게 갑니다.
    name: '제이팝듣는예을이 홈페이지',
    subject: '[협업메일] ' + from + '에서 협업 메일이 왔습니다',
    body: [
      '홈페이지에서 협업 문의가 들어왔습니다.',
      '답장을 누르면 문의한 사람에게 보내집니다.',
      '',
      '회사·단체: ' + (v.company || '(적지 않음)'),
      '이름: ' + v.name,
      '이메일: ' + v.email,
      '전화번호: ' + (v.tel || '(적지 않음)'),
      '문의 종류: ' + (v.type || '(고르지 않음)'),
      '받은 시각: ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'),
      '',
      '내용',
      '----------',
      v.message,
      '----------',
      '',
      '보낸 사람의 이메일 주소는 확인된 것이 아닙니다. 모르는 링크나 첨부 파일은 조심해 주세요.',
    ].join('\n'),
  };
}

// 처음 한 번 실행합니다. 권한을 허용하면 관리자 메일로 시험 메일이 옵니다.
function test() {
  MailApp.sendEmail(toMail({ company: '시험 회사', name: '시험', email: TO, tel: '', type: '기타', message: '협업 문의 메일이 잘 오는지 보는 시험입니다.' }));
}
