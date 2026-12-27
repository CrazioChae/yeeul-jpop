# 아티스트 소식 초안을 매일 정한 시각과 관리자가 요청할 때 이 PC에서 저절로 만들게 합니다(news-watch.mjs). npm run news:on / npm run news:off 로 실행합니다.
# -Keep: 이미 넣은 열쇠를 묻지 않고 그대로 씁니다.
param([switch]$Off, [switch]$Keep)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$name = 'YeEulJPOP 소식 초안'
$envFile = Join-Path $root '.env'

# 켜 둔 프로그램을 끕니다. 번호가 다른 프로그램의 것으로 바뀌었을 수 있어 이름을 확인합니다.
function Stop-NewsWatch {
  if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
  $file = Join-Path $root '.news-work\watch.pid'
  if (-not (Test-Path $file)) { return }
  $id = [int](Get-Content $file -Raw)
  if ((Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine -like '*news-watch.mjs*') { taskkill /PID $id /T /F | Out-Null }
  Remove-Item $file
}

if ($Off) {
  Stop-NewsWatch
  Write-Host '껐습니다. 이제 저절로 실행되지 않습니다. 열쇠는 .env 파일에 남아 있습니다.'
  exit 0
}

foreach ($c in 'node', 'hermes') { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { Write-Host "$c 명령을 찾지 못했습니다."; exit 1 } }
$has = (Test-Path $envFile) -and (Select-String -Path $envFile -Pattern '^NEWS_KEY=[0-9a-f]{64}$' -Quiet)
$key = ''
if (-not ($Keep -and $has)) {
  Write-Host '관리자 페이지의 "소식 검수"에서 "열쇠 복사"를 누른 뒤 여기에 붙여 넣고 Enter를 누르세요. 글자는 보이지 않습니다.'
  if ($has) { Write-Host '이미 넣은 열쇠를 그대로 쓰려면 Enter만 누르세요.' }
  $secure = Read-Host '열쇠' -AsSecureString
  $key = ([Net.NetworkCredential]::new('', $secure).Password).Trim()
}
if ($key -or -not $has) {
  if ($key -notmatch '^[0-9a-f]{64}$') { Write-Host '열쇠 모양이 아닙니다. 다시 복사해서 실행해 주세요.'; exit 1 }
  $lines = @(if (Test-Path $envFile) { Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -notmatch '^NEWS_KEY=' } }) + "NEWS_KEY=$key"
  [IO.File]::WriteAllLines($envFile, [string[]]$lines, [Text.UTF8Encoding]::new($false))
}

# 창이 뜨지 않게 conhost로 실행합니다. 5분마다 살펴서 꺼져 있을 때만 다시 켭니다.
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" scripts\news-watch.mjs" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$set = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
Stop-NewsWatch
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $set -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Host '켰습니다. 관리자 페이지에서 요청할 때와 매일 정한 시각에 초안을 만듭니다.'
Write-Host 'PC를 쓰는 동안 쉬게 하려면 "소식-요청-켜고끄기.cmd"를 두 번 누르세요.'
Write-Host '지금 한 번 만들어 보려면 npm run news 를 실행하세요.'
