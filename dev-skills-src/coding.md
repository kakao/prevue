# Prevue 코드 규칙

코드를 고칠 때 지키는 이 저장소의 규칙이다. `implement`가 계획할 때 제품 제약을 보고 만들 때 따르며, 리뷰 규약(`dev-skills-src/review.md`)이 코딩 표준으로 읽는다. 고친 뒤에는 아래 "검증"을 통과시킨다.

## 제품 제약

- **문서와 코드가 어긋나면 코드가 기준**이다. 저장소 문서는 같은 PR에서 고친다. 같은 사실을 두 곳에 두지 않는다.
- **하드 제약** — 빌드 무침습(대상 저장소의 빌드 파일·플러그인·태스크를 건드리지 않는다) · 뷰어는 브라우저 · Gradle은 부트스트랩 1회 · debug 산출물만. 뒤집을 조건이 "없음"인 것은 뒤집지 않는다.

## 뷰어 값

- **뷰어의 색 · 글자 · 모서리 · 그림자 · 시간 · 간격은 `plugin/viewer/tokens.css`의 역할 이름으로만 쓴다**(D-96) — `sh tools/lint.sh`가 날값을 막는다. 새 값이 필요하면 `tokens.css`와 Storybook `재료/Tokens`(`viewer-src/stories/Tokens.stories.tsx`)를 같은 PR에서 고치고, 색 역할이면 대비 쌍(`tests/viewer/contrast-pairs.json`)도 고친다.

## 뷰어 구조

- **무대와 기기 장면의 껍데기는 빌드에서 미리 그린다.** `src/prerender.tsx`가 `WorkspaceShell.tsx`를 SSR로 그려 `index.html`에 넣는다. 작업 공간과 기기 장면이 브라우저에서 그 요소를 직접 갱신하고, 접기 검사도 같은 HTML을 쓴다. 런타임 React의 렌더 범위는 껍데기 안의 조작 칸이다.
- **뷰어의 React 영역은 `index.html`에 놓인 바깥 요소 안에 포털로 그린다.** 기존 모듈이 그 요소를 시작부터 쥐므로 React는 효과에서 바깥 요소의 속성을 맞춘다. Storybook은 같은 바깥 요소를 컴포넌트에서 만든다.

## 검증

코딩은 아래 명령이 모두 0으로 끝나야 끝난다 — 코드를 고친 뒤 통과할 때까지 고친다. 명령마다 따로 돌리고, 고치는 동안은 실패한 명령만 다시 돌린다. 리뷰는 이 검증을 통과한 diff를 받는다 — 리뷰어는 이 명령을 돌리지도 해석하지도 않는다.

| 명령 | 언제 | 무엇을 |
|---|---|---|
| `sh tools/lint.sh` | 늘 | 아래 "린트". 기준 `origin/develop`, 릴리즈 PR이면 `--base origin/main` |
| `sh tools/unit-test.sh` | 늘 | CLI 판정과 데몬 단위 테스트. 데몬 쪽은 그 입력이 develop과 같으면 스스로 건너뛴다 |
| `sh tools/gen-agents.sh --check` | 늘 | 스킬 두 벌 · `CLAUDE.md`가 원본과 맞는지. 커밋 훅(`tools/git-hooks/pre-commit`)이 켜져 있으면 이미 맞다 |
| `sh tools/gen-viewer.sh --check` | 늘 — `viewer-src` 밖의 계약 JSON · 기기 스펙도 읽는다 | 뷰어 생성물 · `viewer.state` 계약 타입. `viewer-src/node_modules`가 없으면 `npm ci --prefix viewer-src` |
| `viewer_url=$(python3 tools/viewer-up.py) && node tools/viewer-check.mjs "$viewer_url" --ref origin/develop` | 뷰어 입력(`plugin/viewer` · `viewer-src` · `tests/viewer`)이 바뀌었을 때 — `tools/viewer-up.py`가 이 체크아웃의 픽스처 `fixtures/pearl` 데몬을 띄우고 뷰어 URL을 낸다 | 뷰어 브라우저 테스트를 이 트리와 develop 뷰어로 나란히 돌린다. 데몬 없는 테스트는 CI도 돌린다. 이 트리에서만 실패하면 고치고, develop에서도 실패하면 이유와 함께 기록 파일 · PR에 적는다 |

- **리뷰를 맡기기 전에는 전부를** 깨끗한 작업 트리에서 다시 돌리고, 돌린 커밋 SHA와 각 명령의 마지막 줄을 기록 파일에 적는다. 검사는 커밋이 아니라 작업 트리를 읽으므로, `git status --porcelain`이 비어 있을 때 돌린 결과만 그 커밋의 것이다.
- **CI는 Ubuntu · sh · python 3.9에서 돈다** — 로컬에서 통과하고 CI에서만 실패하면 macOS에서만 통과하는 것부터 의심한다.
- **데몬 빌드(Gradle)는 JDK 21 이상이 필요하다** — Metro의 Gradle 플러그인 때문이다. `unit-test.sh` · `lint.sh`는 셸 `JAVA_HOME`이 17이어도 21+를 스스로 고른다. `./gradlew`를 직접 칠 때는 한 명령 안에서 같은 JDK를 준다 — `(G="$(python3 tools/lint/gradle_jdk.py)" && cd plugin/daemon && JAVA_HOME="${G:-${JAVA_HOME:-}}" ./gradlew …)`. 에이전트 셸은 호출 사이에 환경 변수를 넘기지 않는다.

### 린트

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
