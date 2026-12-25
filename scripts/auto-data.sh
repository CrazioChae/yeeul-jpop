#!/usr/bin/env bash
# 자동으로 모은 목록(영상, 게시물, 라이브)을 auto-data 브랜치에 따로 둡니다.
# main은 채널주가 승인한 것만 들어가므로 자동 실행이 main에 쓰지 않습니다.
#   bash scripts/auto-data.sh load   마지막으로 저장한 목록 가져오기
#   bash scripts/auto-data.sh save   바뀌었으면 저장하고 GITHUB_OUTPUT에 changed=true
set -euo pipefail
FILES=(site/data/videos.json site/data/posts.json site/data/live.json)
REF=refs/remotes/origin/auto-data

fetch() {
  # 브랜치가 아직 없는 것과 연결 실패를 구분합니다. 연결에 실패하면 멈춥니다.
  local found
  found=$(git ls-remote origin refs/heads/auto-data) || exit 1
  if [ -z "$found" ]; then return 1; fi
  git fetch -q --depth 1 origin "+refs/heads/auto-data:$REF" || exit 1
}

case "${1:-}" in
  load)
    if ! fetch; then echo '저장한 목록이 아직 없습니다.'; exit 0; fi
    for f in "${FILES[@]}"; do
      if git cat-file -e "$REF:$f" 2>/dev/null; then git show "$REF:$f" > "$f"; fi
    done
    echo '마지막으로 저장한 목록을 가져왔습니다.'
    ;;
  save)
    parent=()
    old=''
    if git rev-parse -q --verify "$REF" >/dev/null; then
      parent=(-p "$REF")
      old=$(git rev-parse "$REF^{tree}")
    fi
    # 작업 중인 파일을 건드리지 않도록 임시 목록에서 저장할 것만 모읍니다.
    GIT_INDEX_FILE=$(mktemp -u)
    export GIT_INDEX_FILE
    trap 'rm -f "$GIT_INDEX_FILE"' EXIT
    git read-tree --empty
    for f in "${FILES[@]}"; do if [ -f "$f" ]; then git add -f "$f"; fi; done
    tree=$(git write-tree)
    if [ "$tree" = "$old" ]; then echo '목록이 바뀌지 않았습니다.'; exit 0; fi
    commit=$(git commit-tree "$tree" ${parent[@]+"${parent[@]}"} -m '목록 자동 갱신')
    git push -q origin "$commit:refs/heads/auto-data"
    echo '바뀐 목록을 저장했습니다.'
    if [ -n "${GITHUB_OUTPUT:-}" ]; then echo 'changed=true' >> "$GITHUB_OUTPUT"; fi
    ;;
  *) echo '사용법: auto-data.sh load|save' >&2; exit 2 ;;
esac
