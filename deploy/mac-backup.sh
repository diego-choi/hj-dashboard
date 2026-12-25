#!/bin/bash
# Mac에서 실행한다. VM의 최신 백업을 ~/hj-dashboard-backups 에 날짜별로 모은다.
# 매일 12시 40분 자동 실행: bash deploy/mac-backup.sh install <사용자@VM주소> [SSH 키 파일]
# 자동 실행 해제:           bash deploy/mac-backup.sh uninstall
set -euo pipefail
umask 077
DIR=$HOME/hj-dashboard-backups NAME=local.hj-dashboard-backup
PLIST=$HOME/Library/LaunchAgents/$NAME.plist

case ${1:-} in
install)
  HOST=${2:?VM 주소를 적어 주세요. 예: ubuntu@1.2.3.4} KEY=${3:-$HOME/.ssh/hj-dashboard.key}
  mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
  # 프로젝트 폴더를 옮겨도 계속 돌도록 복사해 둔다.
  cp "$0" "$DIR/mac-backup.sh"
  bash "$DIR/mac-backup.sh" pull "$HOST" "$KEY"
  cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$NAME</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/mac-backup.sh</string><string>pull</string><string>$HOST</string><string>$KEY</string></array>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>40</integer></dict>
<key>StandardOutPath</key><string>$DIR/log.txt</string>
<key>StandardErrorPath</key><string>$DIR/log.txt</string>
</dict></plist>
XML
  launchctl bootout "gui/$(id -u)/$NAME" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "매일 12시 40분에 자동으로 가져옵니다. Mac이 잠들어 있었으면 깨어난 뒤에 가져옵니다."
  ;;
pull)
  HOST=$2 KEY=$3 PART=$DIR/.part.db OUT=$DIR/hj-dashboard-$(date +%Y-%m-%d).db
  scp -q -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 "$HOST:/var/lib/hj-dashboard-export/latest.db" "$PART"
  CHECK=$(/usr/bin/sqlite3 "$PART" "pragma integrity_check; select count(*) from kv where key='state';" 2>&1 | tr '\n' ' ') || true
  if [ "$CHECK" != "ok 1 " ]; then echo "$(date '+%F %T') 실패: 받은 파일이 올바르지 않습니다."; exit 1; fi
  mv "$PART" "$OUT"
  echo "$(date '+%F %T') 저장: $OUT"
  ;;
uninstall)
  launchctl bootout "gui/$(id -u)/$NAME" 2>/dev/null || true
  [ ! -f "$PLIST" ] || rm "$PLIST"
  echo "해제했습니다. 백업 파일은 $DIR 에 그대로 있습니다."
  ;;
*) sed -n '2,4p' "$0"; exit 1 ;;
esac
