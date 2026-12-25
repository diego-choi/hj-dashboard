# 등교 준비 도감

아이가 등교 전에 할 일을 직접 체크하고, 부모가 확인하면 받은 EXP로 볼을 사고 파트너를 키워 포켓몬 도감을 채우는 웹앱입니다. 비영리 개인 용도로 만들었습니다.

## 실행
Node 22.13 이상이 필요하고, 설치할 패키지는 없습니다.

```bash
npm run try   # http://localhost:8348 에서 비밀번호를 정하고 바로 써보기
npm test
```

- 외부에 공개할 서버에서는 `npm run try`를 쓰지 않는다. `node server/set-password.js`로 비밀번호를 정한 뒤 `npm start`로 켠다.
- 아이 화면은 `/`, 부모 페이지는 `/parent.html`입니다.
- 데이터는 `DB_FILE`(기본 `data.db`)에 저장됩니다.
- 구형 iPad Safari에서 돌아가도록 `public/`은 빌드 없이 옛 문법으로 작성합니다.
- 백업은 `node server/backup.js <폴더>`, 복원은 서버를 멈추고 `node server/restore.js <파일>`로 합니다.
- VM 배포에 쓸 설정은 `deploy/`에, 설계는 [docs/pokedex-design.md](docs/pokedex-design.md)에 있습니다.

## 출처
- 포켓몬 이름·진화 정보·이미지: [PokéAPI](https://pokeapi.co/). 이미지는 이 저장소에 포함하지 않고 실행할 때 불러옵니다. Pokémon과 관련 이름·이미지의 권리는 Nintendo, Creatures Inc., GAME FREAK inc.에 있으며, 이 앱은 이들과 관련이 없습니다.
- 날씨: [Open-Meteo](https://open-meteo.com/)
- 시·군·구 좌표: 통계청 행정구역경계(2018), [southkorea-maps](https://github.com/southkorea/southkorea-maps)에서 계산
