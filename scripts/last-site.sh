#!/usr/bin/env bash
# 지난 배포에 담은 게시판 사진을 LAST_SITE 폴더에 풉니다. 배포할 때마다 홈페이지에서 모든 사진을 다시 받지 않게 합니다.
# 배포 묶음은 하루만 남습니다. 없으면 scripts/board.mjs가 홈페이지에서 받습니다. 다른 저장소(fork)에서 만든 묶음은 쓰지 않습니다.
set -euo pipefail
id=$(gh api "repos/$GH_REPO/actions/artifacts?name=github-pages&per_page=50" -q '[.artifacts[] | select(.expired == false and .workflow_run.head_branch == "main" and .workflow_run.head_repository_id == .workflow_run.repository_id)] | max_by(.created_at) | .id // empty')
if [ -z "$id" ]; then echo '지난 배포 묶음이 없습니다.'; exit 0; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh api "repos/$GH_REPO/actions/artifacts/$id/zip" > "$work/last.zip"
unzip -q "$work/last.zip" artifact.tar -d "$work"
mkdir "$work/site"
tar -xf "$work/artifact.tar" -C "$work/site" --no-same-owner ./data/board.json ./data/board-search.json ./data/board
# 끝까지 풀었을 때만 씁니다. 받다가 끊긴 사진이 계속 남지 않게 합니다.
rm -rf "$LAST_SITE"
mv "$work/site" "$LAST_SITE"
echo "지난 배포의 사진 $(find "$LAST_SITE/data/board" -name '*.jpg' | wc -l)장을 이어 씁니다."
