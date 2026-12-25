#!/bin/bash
# Mac에서 실행한다. 커밋된 파일만 VM에 올리고 설치한다. 고친 뒤 다시 올릴 때도 같은 명령을 쓴다.
# 사용법: bash deploy/deploy.sh <사용자@VM주소> <도메인> [SSH 키 파일]
set -euo pipefail
HOST=${1:-} DOMAIN=${2:-} KEY=${3:-$HOME/.ssh/hj-dashboard.key}
if [ -z "$HOST" ] || [ -z "$DOMAIN" ]; then sed -n '3p' "$0"; exit 1; fi
[[ $DOMAIN =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "도메인은 영어 소문자, 숫자, -로 적어 주세요."; exit 1; }
cd "$(dirname "$0")/.."

# 주소가 틀린 채 설치하면 인증서 발급이 거듭 실패해 한동안 막힐 수 있다.
IP=${HOST#*@}
FOUND=$(dig +short "$DOMAIN" A | tail -1)
if [ "$FOUND" != "$IP" ]; then
  echo "$DOMAIN 주소가 VM($IP)을 가리키지 않습니다. 지금 값: ${FOUND:-없음}"
  echo "DuckDNS의 current ip 칸을 고치고 몇 분 뒤 다시 실행해 주세요."
  exit 1
fi
[ -z "$(git status --porcelain)" ] || echo "주의: 커밋하지 않은 변경은 올라가지 않습니다."

SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o ConnectTimeout=10)
DIR=hj-dashboard-upload-$(git rev-parse --short HEAD)
echo "== 파일 올리기 ($DIR)"
git archive HEAD server public deploy package.json | "${SSH[@]}" "$HOST" "mkdir -p $DIR && tar -xf - -C $DIR"
"${SSH[@]}" -t "$HOST" "sudo bash $DIR/deploy/install.sh $DOMAIN"

echo
echo "== 밖에서 접속 확인 (인증서를 받느라 1~2분 걸릴 수 있습니다)"
for _ in $(seq 24); do
  if curl -fsS -m 5 -o /dev/null "https://$DOMAIN/" 2>/dev/null; then echo "완료: https://$DOMAIN"; exit 0; fi
  sleep 5
done
echo "아직 접속되지 않습니다. Oracle 콘솔의 Security List에서 80과 443이 열려 있는지 확인해 주세요."
echo "연 뒤 이 명령을 다시 실행하면 됩니다. 기록은 그대로 남습니다."
exit 1
