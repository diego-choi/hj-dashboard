# 등원 준비 대시보드

아이가 등원 전에 할 일을 직접 체크하는 iPad용 웹앱입니다. 비영리 개인 용도로 만들었습니다.

- 구형 iPad Safari에서 돌아가도록 빌드 도구 없이 HTML·CSS·JavaScript로만 만들었습니다.
- 할 일과 체크 기록은 기기의 localStorage에만 저장됩니다.
- 앱 파일을 고치면 `sw.js`의 `VERSION`을 올려야 기기에 반영됩니다.
- 테스트: `node --test test/logic.test.js`

## 출처
- 포켓몬 이름과 이미지: [PokéAPI](https://pokeapi.co/). 이미지는 이 저장소에 포함하지 않고 실행할 때 불러옵니다. Pokémon과 관련 이름·이미지의 권리는 Nintendo, Creatures Inc., GAME FREAK inc.에 있으며, 이 앱은 이들과 관련이 없습니다.
- 날씨: [Open-Meteo](https://open-meteo.com/)
