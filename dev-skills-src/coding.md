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

저장소 루트에서 각 명령을 따로 실행한다.

- `sh tools/lint.sh` (릴리즈 PR은 `--base origin/main`)
- `sh tools/unit-test.sh`
- `sh tools/gen-agents.sh --check`
- `sh tools/gen-viewer.sh --check`

`plugin/viewer` · `viewer-src` · `tests/viewer`가 바뀌면 브라우저 검사도 실행한다.

`viewer_url=$(python3 tools/viewer-up.py) && node tools/viewer-check.mjs "$viewer_url" --ref origin/develop`

실패 원인을 고치고 해당 명령을 다시 실행한다. 브라우저 검사가 develop에서도 실패하면 원인을 기록 파일과 PR에 남긴다. 리뷰 전에는 해당 명령을 깨끗한 작업 트리에서 모두 돌리고 커밋 SHA와 각 결과의 마지막 줄을 기록한다.

### 린트

- **0 통과.**
- **1 위반.** 출력의 조언대로 고친다. 거짓 양성으로 보이거나 변경 범위 밖에서 위반이 나면 사용자에게 묻는다.
- **2 실행 실패.** 출력에 나온 원인을 해결한 뒤 다시 실행한다.

린트 규칙을 추가하거나 바꿀 때는 `tests/lint`의 심은 위반도 함께 갱신한다.

## 코멘트 컨벤션

- **Kotlin(`plugin/daemon/`의 모듈 `application` · `infrastructure` · `daemon` · `build-logic`의 `src/main`과 `daemon`의 `src/bridge`)에는 새 주석을 달지 않는다**(D-70) — KDoc 포함. 이유는 이름 · 테스트로 옮긴다. 코드 밖 세계의 사실(라이브러리 버그 · 플랫폼 제약)만 `// 외부:` 한 줄로 둔다. 기존 주석은 고치지 말고 지운다 — 문구를 고쳐도 새 주석이다.
- 다른 파일(뷰어 TS · 셸 · 파이썬 · 빌드 스크립트)도 기본은 주석 없음이다. 쓰고 싶으면 먼저 이름으로 말할 수 있는지 보고, 되면 이름을 고친다.
  - 남기는 것은 코드로 못 담는 이유 · 제약(why)뿐이고, 그 줄 위 한 줄로 한국어로 쓴다. what은 쓰지 않는다.
  - 문서 주석(JSDoc · TSDoc · docstring)은 이름으로 역할이 안 읽히는 모듈 · 클래스 머리에만 역할 한 줄로 둔다. 예외로 public 함수의 호출 계약(순서 · 스레드 · null의 의미)은 적는다. 다른 파일 이름이나 남의 책임은 적지 않는다(낡는다).
  - 고친 코드와 어긋난 주석은 함께 고치거나 지운다.
- 워크플로(`.github/workflows/`)는 이름 · 스텝 이름 · 주석 · 메시지를 영어로 쓴다.
