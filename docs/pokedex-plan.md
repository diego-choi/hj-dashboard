# 포켓몬 도감 + 서버 구현 계획

**목표:** 부모가 확인한 날마다 볼을 주고, 아이가 새 만남과 진화 중 하나를 골라 151마리 도감을 채운다.
**구조:** 의존성 없는 Node 서버가 화면과 API를 한 주소로 제공한다. 상태는 순수 함수(`game.js`)로만 바꾸고 SQLite에 저장한다.
**설계:** [pokedex-design.md](pokedex-design.md) · **실행:** 한 세션에서 차례로 구현

## 공통 조건
- Node 22.13 이상, 외부 패키지 없음. `public/`의 JS는 Safari 12 문법까지만 사용
- 날짜는 서버의 Asia/Seoul 기준. 볼을 주고 쓰는 판정은 서버만 한다
- 비밀번호·PIN·주소 같은 비밀 값은 저장소에 넣지 않는다

## 파일
| 파일 | 역할 |
|---|---|
| `public/dex.js` | 151마리 이름·진화·희귀도 |
| `public/logic.js` | 날짜·표시 계산 (서버와 공용) |
| `server/game.js` | `create()`, `apply(state, action, {now, parent, rand})`, `view(state, now)` |
| `server/store.js` | SQLite 저장, 세션 |
| `server/auth.js` | scrypt 해시, 시도 제한 |
| `server/app.js` | `createApp(store, {now})` HTTP 처리 |
| `public/net.js` | API 호출, 오프라인 체크 대기열 |
| `public/app.js`, `play.js` | 아이 화면, 볼 사용과 도감 |
| `public/parent.html`, `parent.js` | 부모 페이지 |

## 작업
- [x] 1. 놀이 규칙: 완료→대기→확인→볼, 5일/25일 볼, 만남·진화, 150일 완성 (`test/game.test.js`)
- [x] 2. 서버: 로그인, 아이 기기 등록, 권한, PIN 잠금, 저장 유지 (`test/server.test.js`)
- [x] 3. 부모 페이지: 할 일 편집, 확인, 설정, 백업
- [x] 4. 아이 화면: 서버 연결, 오프라인 체크, 볼 사용, 도감
- [x] 5. 전체 흐름 브라우저 검증
- [x] 6. 배포 준비물. 실제 배포는 별도 승인

## 특히 확인할 것
- 볼 버튼을 두 번 빠르게 눌러도 한 번만 쓰인다
- 새로고침해도 만남 후보 셋이 바뀌지 않는다
- 자정을 넘겨 연결된 오프라인 체크가 전날 기록으로 들어간다
- 확인 뒤 체크를 풀어도 볼이 두 번 나오지 않는다
- 서버가 꺼졌다 켜져도 상태와 로그인이 남는다
