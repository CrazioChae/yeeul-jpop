// 홈페이지 자동 갱신: 5분마다 라이브를, 30분마다 새 영상을 확인하도록 GitHub에 요청합니다.
// GitHub의 예약 실행은 늦거나 돌지 않을 때가 있어 Google Apps Script에서 시간을 맞춥니다.
// 켜는 방법은 auto/README.md에 있습니다. 토큰은 이 글에 적지 말고 "스크립트 속성"의 GITHUB_TOKEN에만 넣습니다.
var REPO = 'CrazioChae/yeeul-jpop';
var SITE_EVERY = 29; // 새 영상을 확인하는 간격(분). 5분마다 도는 때와 맞추려고 30보다 조금 짧게 둡니다.

// 처음 한 번 실행합니다. 다시 실행해도 겹치지 않습니다.
function start() {
  if (!PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN')) throw new Error('스크립트 속성에 GITHUB_TOKEN을 먼저 넣어 주세요.');
  tick(); // 토큰이 맞는지 먼저 확인합니다. 틀리면 여기서 멈추고 알람을 만들지 않습니다.
  stop();
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  console.log('켰습니다. 5분마다 확인합니다.');
}

// 끌 때 실행합니다.
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (x) { if (x.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(x); });
}

function tick() {
  var props = PropertiesService.getScriptProperties(), now = Date.now();
  run('live.yml');
  if (now - Number(props.getProperty('SITE_AT') || 0) < SITE_EVERY * 60000) return;
  run('site.yml', { auto: 'true' });
  props.setProperty('SITE_AT', String(now)); // 실패하면 적지 않아 5분 뒤 다시 합니다.
}

function run(file, inputs) {
  var body = { ref: 'main' };
  if (inputs) body.inputs = inputs;
  var res = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN'), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  if (code >= 200 && code < 300) return;
  // 실패하면 Google이 이 계정으로 메일을 보냅니다.
  if (code === 401) throw new Error('GitHub 토큰이 틀렸거나 기간이 끝났습니다. 새로 만들어 GITHUB_TOKEN을 바꿔 주세요.');
  if (code === 403 || code === 404) throw new Error('GitHub 토큰에 권한이 없습니다. 저장소 ' + REPO + '의 Actions를 Read and write로 해 주세요. (' + code + ')');
  throw new Error(file + '을(를) 실행하지 못했습니다. (' + code + ')');
}
