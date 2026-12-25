#!/bin/bash
# Mac에서 필요할 때 직접 실행한다. VM의 최신 백업을 ~/hj-dashboard-backups 에 날짜 이름으로 저장한다.
# 사용법: bash deploy/mac-backup.sh <사용자@VM주소> [SSH 키 파일]
set -euo pipefail
umask 077
HOST=${1:-} KEY=${2:-$HOME/.ssh/hj-dashboard.key}
if [ -z "$HOST" ]; then sed -n '3p' "$0"; exit 1; fi
DIR=$HOME/hj-dashboard-backups
PART=$DIR/.part.db OUT=$DIR/hj-dashboard-$(date +%Y-%m-%d).db
mkdir -p "$DIR"
scp -q -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 "$HOST:/var/lib/hj-dashboard-export/latest.db" "$PART" \
  || { echo "가져오지 못했습니다. 회사 네트워크에서는 막힐 수 있으니 다른 네트워크에서 다시 해 주세요."; exit 1; }
CHECK=$(/usr/bin/sqlite3 "$PART" "pragma integrity_check; select count(*) from kv where key='state';" 2>&1 | tr '\n' ' ') || true
if [ "$CHECK" != "ok 1 " ]; then echo "실패: 받은 파일이 올바르지 않습니다."; exit 1; fi
mv "$PART" "$OUT"
echo "저장: $OUT"
