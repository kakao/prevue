# Prevue 코드 규칙

코드를 고칠 때 지키는 이 저장소의 규칙이다. `implement`가 계획할 때 제품 제약을 보고 만들 때 따르며, 리뷰 규약(`dev-skills-src/review.md`)이 코딩 표준으로 읽는다. 린트는 아래 "린트"대로 돌려 결과대로 고친다.

## 제품 제약

- **문서와 코드가 어긋나면 코드가 기준**이다. 저장소 문서는 같은 PR에서 고친다. 같은 사실을 두 곳에 두지 않는다.
- **하드 제약** — 빌드 무침습(대상 저장소의 빌드 파일·플러그인·태스크를 건드리지 않는다) · 뷰어는 브라우저 · Gradle은 부트스트랩 1회 · debug 산출물만. 뒤집을 조건이 "없음"인 것은 뒤집지 않는다.

## 뷰어 값

- **뷰어의 색 · 글자 · 모서리 · 그림자 · 시간 · 간격은 `plugin/viewer/tokens.css`의 역할 이름으로만 쓴다**(D-96) — `sh tools/lint.sh`가 날값을 막는다. 새 값이 필요하면 `tokens.css`와 Storybook `재료/Tokens`(`viewer-src/stories/Tokens.stories.tsx`)를 같은 PR에서 고치고, 색 역할이면 대비 쌍(`tests/viewer/contrast-pairs.json`)도 고친다.

## 린트

코딩을 마치면 `sh tools/lint.sh`를 기계적으로 돌려 통과시킨다(기준 `origin/develop`, 릴리즈 PR이면 `--base origin/main`). 리뷰는 린트를 통과한 diff를 받는다 — 리뷰어는 린트를 돌리지도 해석하지도 않는다.

종료 코드 **0 통과 · 1 위반 · 2 검사를 못 했다.** 위반은 `경로:줄  규칙  조언` 한 줄씩이고, 규칙 갈래는 `slop`(슬롭 규칙) · `metric`(지표) · `dead`(죽은 코드) · `layer`(층 규칙 `tools/lint/detekt.yml`, D-150) · `clock` · `coroutine` · `test` · `comment`(새 주석) · `viewer`(뷰어 날값)다. 경고 단계는 없다. 테스트 소스는 `Thread.sleep`(`test/sleep`)만 본다. 운영 코드의 시계 직접 읽기(`clock/direct-read`) · 테스트 sleep · 운영 코드의 `runBlocking`(`coroutine/run-blocking`)은 기준선(`tools/lint/clock-sleep-baseline.txt`)과 파일마다 개수로 견준다 — 위반을 걷었으면 기준선도 줄인다. `runBlocking`의 기준선은 줄일 빚이 아니라 데몬 입구(`PrevueDaemon`)에서 개수를 지키는 자리다 — 늘리지 않고 suspend로 잇는다.

- **위반은 고친다.** develop은 통과 상태로만 움직이므로 남은 위반은 이 작업 몫이다. 조언 칸이 고치는 방향이다.
- **거짓 양성으로 보이면 사용자에게 묻는다.** 예외 표시를 다는 대신 `tools/lint/`의 규칙과 `tests/lint`의 심은 위반을 함께 고치는 쪽이다.
- **diff가 닿지 않은 파일에 위반이 났으면 사용자에게 묻는다** — detekt 판 · 규칙 변경이 기존 코드를 새로 잡은 것이라 범위를 정해야 한다.
- **종료 2는 통과가 아니다.** 흔한 원인은 `viewer-src/node_modules`가 없거나(`npm ci --prefix viewer-src`) 이 머신에 detekt가 아직 없는 것(`sh tools/lint.sh --online` 한 번)이다.
- 규칙을 더할 때는 `tools/lint/`의 규칙과 심은 위반(`tests/lint`)을 함께 둔다.

## 코멘트 컨벤션

- **Kotlin(`plugin/daemon/`의 모듈 `application` · `infrastructure` · `daemon` · `build-logic`의 `src/main`과 `daemon`의 `src/bridge`)에는 새 주석을 달지 않는다**(D-70) — KDoc 포함. 이유는 이름 · 테스트로 옮긴다. 코드 밖 세계의 사실(라이브러리 버그 · 플랫폼 제약)만 `// 외부:` 한 줄로 둔다. 기존 주석은 고치지 말고 지운다 — 문구를 고쳐도 새 주석이다.
- 다른 파일(뷰어 TS · 셸 · 파이썬 · 빌드 스크립트)도 기본은 주석 없음이다. 쓰고 싶으면 먼저 이름으로 말할 수 있는지 보고, 되면 이름을 고친다.
  - 남기는 것은 코드로 못 담는 이유 · 제약(why)뿐이고, 그 줄 위 한 줄로 한국어로 쓴다. what은 쓰지 않는다.
  - 문서 주석(JSDoc · TSDoc · docstring)은 이름으로 역할이 안 읽히는 모듈 · 클래스 머리에만 역할 한 줄로 둔다. 예외로 public 함수의 호출 계약(순서 · 스레드 · null의 의미)은 적는다. 다른 파일 이름이나 남의 책임은 적지 않는다(낡는다).
  - 고친 코드와 어긋난 주석은 함께 고치거나 지운다.
- 워크플로(`.github/workflows/`)는 이름 · 스텝 이름 · 주석 · 메시지를 영어로 쓴다.
