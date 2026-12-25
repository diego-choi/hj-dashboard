# VM 배포

Ubuntu 24.04 기준. 2026-12-26에 Oracle Cloud 무료 VM에 설치했다. VM 회수 뒤의 복원은 아직 해 보지 않았다.

## 처음 설치

1. DuckDNS에서 이름을 만들고 `current ip`에 VM의 공인 IP를 넣는다. 주소는 공개되니 아이 이름은 넣지 않는다.
2. Oracle 콘솔의 Security List에서 TCP 80, 443을 연다. 8348은 열지 않는다.
3. Mac의 이 폴더에서 실행한다. 중간에 부모 비밀번호와 PIN을 묻는다.
   `bash deploy/deploy.sh <사용자@VM주소> <도메인>`
4. 매일 Mac으로 백업을 가져오게 한다.
   `bash deploy/mac-backup.sh install <사용자@VM주소>`

앱을 고친 뒤에는 커밋하고 3번을 다시 실행한다. 기록과 비밀번호는 그대로 남고, 새 버전이 켜지지 않으면 이전 버전으로 되돌린다.

## 놓이는 곳

- 앱: `/opt/hj-dashboard` → `/opt/hj-dashboard-releases/<시각>`, Node: `/opt/node` → `/opt/node-<버전>`
- 기록: `/var/lib/hj-dashboard/data.db`, 백업: `/var/lib/hj-dashboard/backups` (매일 03:30, 14개)
- Mac이 가져가는 최신 백업: `/var/lib/hj-dashboard-export/latest.db`

## 알아 둘 것

- 비밀번호 설정, 복원, 백업은 반드시 `hj-dashboard` 사용자와 같은 `DB_FILE`로 실행한다. root로 실행하면 서비스가 DB를 열지 못한다.
- 무료 VM은 7일 동안 사용량이 적으면 회수될 수 있다. 새 VM에서 되살리려면 위 순서로 설치한 뒤 `hj-dashboard` 서비스를 멈추고, `data.db-wal`과 `data.db-shm`이 남아 있지 않은지 확인하고, 백업 파일을 `hj-dashboard` 소유의 `data.db`로 바꿔 넣는다.
- Caddy는 Ubuntu가 자동으로 업데이트한다. Node는 `install.sh`의 버전과 체크섬을 바꿔 다시 설치한다.
- 2026-12-26에 이름을 `pokedex`에서 `hj-dashboard`로 바꿨다. `install.sh`가 옛 기록을 복사해 이어받고, 옛 `/var/lib/pokedex`와 꺼진 옛 서비스는 만일을 위해 남겨 둔다.
