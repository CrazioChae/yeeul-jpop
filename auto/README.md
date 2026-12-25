# 자동 갱신 켜기

새 영상과 라이브 표시가 저절로 바뀌게 합니다. GitHub의 예약 실행은 늦거나 돌지 않을 때가 있어, Google Apps Script가 5분마다 라이브를, 30분마다 새 영상을 확인하도록 GitHub에 요청합니다. 컴퓨터를 꺼도 돕니다.

## 1. GitHub 토큰 만들기

1. 저장소를 관리하는 GitHub 계정으로 https://github.com/settings/personal-access-tokens/new 를 엽니다.
2. **Token name**: `yeeul-auto`, **Expiration**: 1년 안에서 고릅니다. 끝나기 전에 새로 만들어야 합니다.
3. **Repository access**: **Only select repositories**에서 `yeeul-jpop`만 고릅니다.
4. **Permissions**에서 **Actions**를 더하고 **Read and write**로 바꿉니다. 다른 권한은 넣지 않습니다.
5. **Generate token**을 누르고 나온 값을 복사합니다. **비밀번호와 같으니 아무에게도 보내지 않습니다.** AI에게도 보여 주지 않습니다.

## 2. Google Apps Script에 넣기

1. https://script.new 를 열고, 원래 있던 글을 모두 지운 뒤 [auto.gs](auto.gs)의 내용을 붙여 넣고 저장합니다.
2. 왼쪽 톱니바퀴(**프로젝트 설정**) 맨 아래 **스크립트 속성 추가**를 누릅니다. 속성에 `GITHUB_TOKEN`, 값에 복사한 토큰을 넣고 저장합니다.
3. 왼쪽 **편집기**로 돌아와 위쪽 함수 목록에서 `start`를 고르고 **실행**을 누릅니다.
4. 권한을 물으면 허용합니다. 필요한 권한은 **외부 서비스에 연결**과 **내가 없을 때 실행** 두 가지입니다. 직접 만든 프로그램이라 "Google에서 확인하지 않은 앱"이 나올 수 있습니다. 위 파일을 붙여 넣은 것이 맞으면 **고급**을 눌러 계속합니다.
5. 아래에 **켰습니다. 5분마다 확인합니다.** 가 나오면 끝입니다.

## 알아 둘 것

- 실패하면 Google이 메일로 알려 줍니다. 대부분 토큰 기간이 끝난 때입니다. 새 토큰을 만들어 스크립트 속성의 값만 바꾸면 됩니다.
- 끄려면 `stop`을 실행합니다.
- 토큰이 새어 나간 것 같으면 https://github.com/settings/personal-access-tokens 에서 바로 지웁니다. 이 토큰으로는 이 저장소의 자동 실행을 켜고 끄고 다시 돌리는 것만 할 수 있습니다.
