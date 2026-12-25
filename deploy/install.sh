#!/bin/bash
# VM 안에서 관리자 권한으로 실행한다. 보통은 Mac의 deploy/deploy.sh가 불러 준다.
# 사용법: sudo bash deploy/install.sh <도메인>     여러 번 실행해도 기록은 그대로 둔다.
set -euo pipefail
umask 022
DOMAIN=${1:-}
SRC=$(cd "$(dirname "$0")/.." && pwd)
NODE=v26.15.1
SHA_X64=1866b4e5a0116e006cdffd40c32980429760613406df18fa5e8900efd0a662cd
SHA_ARM64=445cbe20f8dd106dabd470c81bcb0f7758684dac81dc2b68dffcb8af6de927b5
DATA=/var/lib/hj-dashboard

step() { printf '\n== %s\n' "$1"; }
fail() { printf '\n중단했습니다: %s\n' "$1" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "sudo로 실행해 주세요."
[[ $DOMAIN =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || fail "도메인을 적어 주세요. 예: 이름.duckdns.org"
case $(uname -m) in
  x86_64) ARCH=x64 SHA=$SHA_X64 ;;
  aarch64) ARCH=arm64 SHA=$SHA_ARM64 ;;
  *) fail "지원하지 않는 CPU입니다." ;;
esac

step "필요한 프로그램 (Caddy, Node용 라이브러리)"
export DEBIAN_FRONTEND=noninteractive
if ! command -v caddy >/dev/null || ! dpkg -s libatomic1 >/dev/null 2>&1; then
  apt-get -o DPkg::Lock::Timeout=300 update -q
  apt-get -o DPkg::Lock::Timeout=300 install -y -q caddy libatomic1
fi

step "Node $NODE"
if [ ! -x "/opt/node-$NODE/bin/node" ]; then
  tmp=$(mktemp -d)
  curl -fsSL --retry 3 -o "$tmp/node.tar.gz" "https://nodejs.org/dist/$NODE/node-$NODE-linux-$ARCH.tar.gz"
  echo "$SHA  $tmp/node.tar.gz" | sha256sum -c - || fail "Node 파일의 체크섬이 다릅니다."
  install -d "/opt/node-$NODE"
  tar -xzf "$tmp/node.tar.gz" -C "/opt/node-$NODE" --strip-components=1 --no-same-owner
fi
"/opt/node-$NODE/bin/node" --version || fail "Node가 실행되지 않습니다."
ln -sfn "/opt/node-$NODE" /opt/node

step "앱 파일"
REL=/opt/hj-dashboard-releases/$(date -u +%Y%m%d-%H%M%S)
install -d "$REL"
cp -R "$SRC/server" "$SRC/public" "$SRC/package.json" "$REL/"
id hj-dashboard >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin hj-dashboard
install -d -o hj-dashboard -g hj-dashboard -m 700 "$DATA"
OLD=$(readlink /opt/hj-dashboard || true)

# 예전 이름(pokedex)으로 설치한 VM이면 기록을 새 이름으로 복사한다. 옛 기록은 지우지 않는다.
# 새 이름의 앱이 켜지기 전에 멈추면 옛 이름의 서비스를 다시 켠다.
MIGRATING=
back_to_old() {
  [ -n "$MIGRATING" ] || return 0
  echo "옛 이름의 앱으로 되돌립니다. 기록은 그대로입니다."
  systemctl disable --now hj-dashboard.service hj-dashboard-backup.timer 2>/dev/null || true
  mv "$DATA" "$DATA.failed-$(date +%s)" || true
  systemctl enable --now pokedex.service pokedex-backup.timer
}
trap back_to_old EXIT
if [ -f /var/lib/pokedex/data.db ] && [ ! -f "$DATA/data.db" ]; then
  step "예전 이름(pokedex)의 기록 이어받기"
  MIGRATING=1
  systemctl disable --now pokedex-backup.timer pokedex.service
  cp -a /var/lib/pokedex/. "$DATA/"
  chown -R hj-dashboard:hj-dashboard "$DATA"
fi
ln -sfn "$REL" /opt/hj-dashboard

if [ ! -f "$DATA/data.db" ]; then
  step "부모 비밀번호와 PIN (입력한 글자는 화면에 보이지 않습니다)"
  (cd /opt/hj-dashboard && umask 077 && runuser -u hj-dashboard -- env "DB_FILE=$DATA/data.db" NODE_NO_WARNINGS=1 /opt/node/bin/node server/set-password.js) \
    || fail "비밀번호를 정하지 못했습니다. 같은 명령을 다시 실행해 주세요."
fi

step "서비스 등록"
install -m 644 "$SRC/deploy/hj-dashboard.service" "$SRC/deploy/hj-dashboard-backup.service" "$SRC/deploy/hj-dashboard-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable hj-dashboard.service hj-dashboard-backup.timer
systemctl restart hj-dashboard.service hj-dashboard-backup.timer
up=
for _ in $(seq 20); do
  if curl -fsS -o /dev/null http://127.0.0.1:8348/ 2>/dev/null; then up=1; break; fi
  sleep 1
done
if [ -z "$up" ]; then
  journalctl -u hj-dashboard -n 20 --no-pager || true
  if [ -n "$OLD" ]; then
    ln -sfn "$OLD" /opt/hj-dashboard
    systemctl restart hj-dashboard.service
    fail "새 버전이 켜지지 않아 이전 버전으로 되돌렸습니다."
  fi
  fail "앱이 켜지지 않았습니다. 위 기록을 확인해 주세요."
fi
MIGRATING=
systemctl start hj-dashboard-backup.service || fail "첫 백업에 실패했습니다."

step "Caddy (HTTPS)"
[ -f /etc/caddy/Caddyfile.orig ] || cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.orig
sed "s/^example\.duckdns\.org {/$DOMAIN {/" "$SRC/deploy/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || fail "Caddy 설정이 올바르지 않습니다."
systemctl enable caddy
systemctl restart caddy

step "VM 방화벽: 80, 443 열기"
RULES=$(iptables -S INPUT 2>/dev/null || true)
if grep -qE -- '-j (REJECT|DROP)|^-P INPUT DROP' <<<"$RULES"; then
  for port in 80 443; do
    rule=(INPUT -p tcp -m state --state NEW -m tcp --dport "$port" -j ACCEPT)
    iptables -C "${rule[@]}" 2>/dev/null || iptables -I "${rule[@]}"
  done
  if command -v netfilter-persistent >/dev/null; then netfilter-persistent save; else echo "주의: 재부팅하면 방화벽 규칙이 사라질 수 있습니다."; fi
fi

step "VM 설치 완료"
