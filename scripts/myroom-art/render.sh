#!/bin/bash
# 마이룸 그림을 처음부터 다시 만든다: ./render.sh [동시에 돌릴 개수] [작업 이름...]
# 작업 이름을 주지 않으면 jobs.py의 전부. 원본 PNG는 raw/에 두고(커밋하지 않음),
# 끝나면 export.py가 public/myroom/과 src/myroom/sprites.ts를 새로 쓴다(이름을 주었을 때는 직접 부른다).
set -e
cd "$(dirname "$0")"
P=${1:-3}; shift || true
mkdir -p raw/log
{ if [ $# -gt 0 ]; then printf '%s\n' "$@"; else python jobs.py; fi; } | tr '\n' '\0' | xargs -0 -n 1 -P "$P" sh -c '
  set -- $1
  log=raw/log/$(echo "$1" | tr ":/," "___").log
  python app.py "$@" > "$log" 2>&1; [ "$(grep -c "^OK" "$log")" = $# ] && echo "OK $1 ($#)" || { echo "FAIL $1 ($log)"; exit 1; }' sh
[ $# -gt 0 ] || python export.py
