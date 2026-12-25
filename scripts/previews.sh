#!/usr/bin/env bash
# 승인을 기다리는 수정안을 홈페이지주소/preview/번호/ 에서 볼 수 있게 합니다. GitHub Actions에서만 씁니다.
# 수정안의 코드는 실행하지 않고 site 폴더만 복사합니다. 다른 사람이 복사한 저장소에서 보낸 것은 뺍니다.
set -euo pipefail
rm -rf site/preview
list=$(gh pr list --state open --base main --limit 5 --json number,headRefOid,isCrossRepository \
  --jq '.[] | select(.isCrossRepository | not) | "\(.number) \(.headRefOid)"' | tr -d '\r')
work=$(mktemp -d)
while read -r number oid; do
  [ -n "$number" ] || continue
  dir="$work/$number"
  mkdir -p "$dir"
  git fetch -q --depth 1 origin "$oid"
  git archive "$oid" site | tar -x --strip-components=1 -C "$dir"
  find "$dir" -type l -delete
  for f in videos posts live; do
    if [ -f "site/data/$f.json" ]; then cp "site/data/$f.json" "$dir/data/"; fi
  done
  for page in "$dir"/*.html; do
    sed -i -E \
      -e 's|<head>|<head><meta name="robots" content="noindex,nofollow">|' \
      -e "s|(<body[^>]*>)|\1<p style=\"margin:0;padding:10px 16px;background:#FFE600;color:#111;font:700 15px/1.5 sans-serif;text-align:center\">확인용 화면입니다. 채널주가 승인하면 홈페이지에 반영됩니다. (수정안 $number)</p>|" "$page"
  done
  echo "수정안 $number 확인 화면을 만들었습니다."
done <<< "$list"
if [ -n "$(ls -A "$work")" ]; then mkdir -p site/preview; cp -r "$work"/. site/preview/; fi
