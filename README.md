# 제이팝듣는예을이 홈페이지

유튜브 채널에 영상을 올리면 약 30분 안에 홈페이지에 나타나는 정적 사이트입니다. 설치할 패키지는 없고 Node.js 22 이상만 있으면 됩니다.

## 내 컴퓨터에서 보기

```powershell
npm run dev
```

http://localhost:8090 을 엽니다.

## 새 영상이 등록되는 방식

GitHub Actions([.github/workflows/site.yml](.github/workflows/site.yml))가 30분마다 채널을 확인하고, 바뀐 것이 있으면 목록을 `auto-data` 브랜치에 저장한 뒤 다시 배포합니다. `main`에는 직접 고친 것만 들어갑니다. GitHub의 예약 실행은 늦거나 돌지 않을 때가 있어 [Google Apps Script로 시간을 맞춥니다](auto/README.md). 바로 반영하려면 저장소의 Actions 탭에서 **Run workflow**를 누릅니다.

| | API 키 없음 (지금) | API 키 있음 |
|---|---|---|
| 새 영상 | 자동 등록 | 자동 등록 |
| 옛 영상 | 키 없이 읽을 수 있는 것만 (현재 504개) | 공개 영상 전체 |
| 옛 영상 조회수 | 30일 뒤 숨김 | 매번 갱신 |

## 라이브 표시와 알림

[.github/workflows/live.yml](.github/workflows/live.yml)이 5분마다 채널이 라이브 중인지, 게시판에 바뀐 글이 있는지 확인합니다. 바뀌었으면 다시 배포합니다. 게시판만 바뀌었을 때는 YouTube의 하루 사용량을 아끼려고 영상 목록을 다시 읽지 않습니다. GitHub의 예약 실행만으로는 30분 넘게 늦을 수 있어 [Google Apps Script로 시간을 맞춥니다](auto/README.md). 바로 반영하려면 "새 영상 반영과 홈페이지 배포"를 직접 실행합니다.

방문자가 켜는 브라우저 알림은 새 영상과 라이브 시작을 알립니다. 홈페이지를 탭에 열어 둔 동안에만 오고, 새 영상은 홈페이지에 자동 등록된 뒤에 옵니다. 닫아 두어도 받는 알림은 YouTube 구독 알림으로 안내합니다.

## 아티스트 소식 초안

관리자 PC의 HERMES(QWEN4)가 매일 오후 8시에 소식 초안을 써서 관리자 페이지의 "소식 검수"에 넣습니다. 관리자가 올려야 방문자에게 보입니다. 켜는 방법은 [firebase/README.md](firebase/README.md)의 "아티스트 소식 자동화 켜기"에 있습니다.

## 인터넷에 공개하기

1. GitHub에 **공개** 저장소를 만들고 `main` 브랜치로 올립니다. 무료 계정의 GitHub Pages는 공개 저장소가 필요합니다.
2. 저장소 Settings → Pages → Source를 **GitHub Actions**로 바꿉니다.
3. Actions 탭에서 워크플로를 한 번 실행합니다.

공개 저장소에는 GitHub 아이디와 커밋 이메일이 보입니다. GitHub Settings → Emails에서 이메일을 비공개로 설정하고 `noreply` 주소로 커밋하세요.

### 전체 영상 등록하기 (API 키, 무료)

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 만들고 **YouTube Data API v3**를 사용 설정합니다.
2. 사용자 인증 정보에서 API 키를 만들고, 키 제한을 YouTube Data API v3로만 둡니다.
3. 저장소 Settings → Secrets and variables → Actions에 `YOUTUBE_API_KEY` 이름으로 직접 넣습니다. 코드나 채팅에는 붙여 넣지 마세요.

공개하기 전에 내 컴퓨터에서 한 번 가져오려면 PowerShell에서 실행하고, 물어볼 때 키를 붙여 넣습니다. 키는 파일에 저장되지 않습니다.

```powershell
$env:YOUTUBE_API_KEY = Read-Host "API 키"; npm run update; Remove-Item Env:YOUTUBE_API_KEY
```

## 고친 내용을 공개하기

| 명령 | 하는 일 |
|---|---|
| `npm run sync` | GitHub에서 바뀐 내용 가져오기 |
| `npm run send -- "무엇을 바꿨는지"` | 시험한 뒤 홈페이지에 반영하기 |

보내면 승인 없이 몇 분 뒤 바로 공개됩니다. 보내기 전에 `npm run dev`로 화면을 확인하세요. 새 영상과 라이브 표시는 자동으로 반영됩니다.

## 고치고 싶을 때

- 주제·아티스트 분류: [scripts/classify.mjs](scripts/classify.mjs)
- **홈페이지의 글: [문구](문구/) 폴더의 문서.** 저장하면 홈페이지에 반영됩니다.
- 커뮤니티의 공지사항: [문구/11-공지사항.md](문구/11-공지사항.md)
- 커뮤니티의 YouTube 게시물: [문구/9-유튜브게시물.md](문구/9-유튜브게시물.md)
- 화면 구조: [scripts/pages.mjs](scripts/pages.mjs)를 고친 뒤 `npm run pages`
- 대표 색, 글자 크기, 배경: `admin.html`에서 고릅니다. 기본값은 [channel.config.json](channel.config.json)의 `theme`입니다.
- 그 밖의 색과 모양: [site/assets/style.css](site/assets/style.css)
- 분류에 쓰는 재생목록: [channel.config.json](channel.config.json)
- 다른 사이트의 그림, 영상, 코드를 새로 쓸 때: [scripts/csp.mjs](scripts/csp.mjs)의 목록에 그 주소를 더한 뒤 `npm run pages`. 목록에 없는 곳의 것은 브라우저가 막습니다. 화면에 `style="…"`과 `onclick="…"`도 쓸 수 없으니 [style.css](site/assets/style.css)와 `site/assets`의 파일에 씁니다.

### 자동 실행 도구 업데이트

GitHub의 Dependabot이 한 달에 한 번, 자동 실행에 쓰는 도구의 새 버전을 찾아 "자동 실행 도구 업데이트"로 시작하는 풀 리퀘스트를 만듭니다([.github/dependabot.yml](.github/dependabot.yml)). 저절로 바뀌지는 않습니다.

1. 저장소의 **Pull requests** 탭에서 열고, 바뀐 파일이 `.github/workflows`의 버전뿐인지 봅니다.
2. **Merge pull request**를 누릅니다. 홈페이지가 한 번 다시 배포됩니다.
3. Actions 탭에서 "새 영상 반영과 홈페이지 배포"가 성공하는지 봅니다. 실패하면 그 풀 리퀘스트의 **Revert**로 되돌립니다.

## 관리자 페이지

`홈페이지주소/admin.html`에서 협업 문의를 보고, 디자인을 바꿉니다. 켜는 방법은 [firebase/README.md](firebase/README.md)에 있습니다.

## 구글 로그인 게시판

[관리자 페이지](firebase/README.md)를 켠 뒤 [channel.config.json](channel.config.json)에서 `board`의 `open`을 `true`로 바꾸면 열립니다. 열기 전에는 글을 복사해 유튜브에 붙여 넣는 글쓰기가 나옵니다. 지금은 `preview`가 `true`라서 내 컴퓨터에서만 견본 게시판이 보입니다. 이 값은 홈페이지에 공개되는 값이라 저장소에 넣어도 됩니다. 글을 읽고 쓰는 권한은 [firebase/firestore.rules](firebase/firestore.rules)가 막습니다.

### 게시판 권한 시험하기

규칙을 고쳤을 때만 합니다. Java 21 이상이 필요합니다. 저장소 밖에 새 폴더를 만들고 그 안에서 아래 명령을 실행합니다.

```powershell
npm install firebase-tools@14 firebase @firebase/rules-unit-testing
```

```powershell
'{"emulators":{"firestore":{"port":8080}},"firestore":{"rules":"firestore.rules"}}' | Set-Content firebase.json; Copy-Item 저장소경로\firebase\firestore.rules .
```

```powershell
npx firebase emulators:exec --project demo-yeeul --only firestore "node 저장소경로/firebase/rules-check.mjs"
```

저장소가 쉴 때 쓰는 비상 통로의 규칙([firebase/database.rules.json](firebase/database.rules.json))을 고쳤으면 이어서 실행합니다.

```powershell
'{"emulators":{"auth":{"port":9099},"database":{"port":9000}},"database":{"rules":"database.rules.json"}}' | Set-Content firebase.json; Copy-Item 저장소경로\firebase\database.rules.json .
```

```powershell
npx firebase emulators:exec --project demo-yeeul --only auth,database "node 저장소경로/firebase/spare-check.mjs"
```
