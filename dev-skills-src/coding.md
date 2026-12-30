# Prevue 코드 규칙

코드를 고칠 때 지키는 이 저장소의 규칙이다. `implement`가 계획할 때 제품 제약을 보고 만들 때 따르며, 리뷰 규약(`dev-skills-src/review.md`)이 코딩 표준으로 읽는다. 고친 뒤에는 아래 "검증"을 통과시킨다.

## 제품 제약

- **문서와 코드가 어긋나면 코드가 기준**이다. 저장소 문서는 같은 PR에서 고친다. 같은 사실을 두 곳에 두지 않는다.
- **하드 제약** — 빌드 무침습(대상 저장소의 빌드 파일·플러그인·태스크를 건드리지 않는다) · 뷰어는 브라우저 · Gradle은 부트스트랩 1회. 이 셋은 뒤집지 않는다. 대상은 소스 정보가 든 산출물이다.

## 뷰어 구조

- 무대와 기기 장면의 껍데기는 빌드 때 SSR로 그린다. 작업 공간과 기기 장면이 실행 중에 그 요소를 직접 갱신한다.
- 실행 중 React는 빌드 때 그린 뷰어 트리를 이어받는다. 아직 옮기지 않은 화면은 비워 둔 요소에 포털로 연결하고, 준비 장면은 뷰어 루트 밖에 둔다.
- 새 원본은 `src/clients/viewer/src`에서 `app`(시작과 종료) → `pages`(화면 조합) → `widgets`(화면 블록) → `features`(사용자 동작) → `entities`(업무 데이터와 규칙) → `shared`(공통 기반) 순으로 하위만 참조한다. 가운데 네 레이어는 기능별 슬라이스를 두고 외부에 `index.ts`만 공개한다. 파일 열기와 갤러리 닫기처럼 동급 기능은 상위에서 조합한다.
- 화면(`ui` · 컴포넌트)은 통신을 `api`에 맡긴다. 순수 계산(`model` · `lib`)은 DOM과 React에서 읽은 값을 인자로 받는다.
- 뷰어와 스토리에서 `useEffect` · `useLayoutEffect`를 쓰거나 감싸지 않는다. 파생값은 렌더 중 계산하고, 사용자 동작은 이벤트로, 노드 연결과 해제는 콜백 ref로, 외부 구독은 `useSyncExternalStore`로 처리한다.
- `src/clients/viewer/lint/migration.json`은 아직 옮기지 않은 파일과 기존 호출만 기록한다. 호출을 없애면 해당 항목을, 파일을 옮기면 그 경로를 지운다. 새 예외는 추가하지 않는다. 이전 중인 원본은 의존 방향을 검사할 때 `app`으로 본다.
- 화면 없이 계산만 하는 모듈은 원본 옆에 Vitest 단위 테스트를 두고, 불러오는 순간 브라우저 기능(`matchMedia` · `document`)을 부르는 모듈을 import하지 않는다 — 테스트가 그 모듈을 불러올 수 없다.

## 검증

저장소 루트에서 아래 세 스크립트를 하나씩 실행한다. 뷰어를 바꿨으면 아래 "뷰어 브라우저 검사"도 돌린다. 로컬 검증은 이것뿐이다.

- `sh tools/lint.sh` (릴리즈 PR은 `--base origin/main`)
- `sh tools/unit-test.sh`
- `sh tools/gen-agents.sh --check`

통합 테스트(`:app:integrationTest`)와 뷰어 브라우저 검사(`tools/viewer-check.mjs` · `tests/viewer`)는 로컬에서 돌리지 않는다 — PR의 CI 결과로 확인한다. 예외는 아래 "뷰어 브라우저 검사" 하나다.

실패하면 원인을 고치고 그 스크립트를 다시 실행한다. 리뷰 전에는 세 스크립트(뷰어를 바꿨으면 뷰어 브라우저 검사까지)를 깨끗한 작업 트리에서 모두 돌리고 커밋 SHA와 각 결과의 마지막 줄을 기록한다.

### 뷰어 브라우저 검사

CI는 서버가 없는 검사(`viewer-check.mjs`의 `SERVERLESS`)만 돌린다. 서버가 필요한 검사(`SERVER`)는 여기서 돌리지 않으면 어디서도 돌지 않는다.

- **뷰어(`src/clients/viewer` · `tests/viewer`)를 바꿨으면 바뀐 화면의 검사만 돌린다** — `python3 tools/viewer-up.py`가 낸 URL로 `node tools/viewer-check.mjs <URL> --only <이름,…>`을 백그라운드로 돌린다. 서버가 없는 검사는 URL 없이 `--only`로 돌린다. `--ref` 전체 대조는 하지 않는다 — 부하가 큰 머신에서 흔들리고 서버가 죽는다.
- **종료 3(서버가 떠 있지 않다)이면** `viewer-up.py`를 다시 부르고 이어 간다.
- **`viewer-up.py`가 1로 끝나면 stderr의 원인을 본다** — "오프라인 setup 이 실패했다"(받아 둔 툴체인 없음)면 내려받지 않고, PR "확인하지 못한 것"에 그 이유와 돌리지 못한 검사를 적고 진행한다. 이때만 해당 검사 대신 미확인 사유를 코딩 결과에 포함한다. 다른 viewer-check가 서버를 쥐고 있다면 그것이 끝난 뒤 다시 부르고, 그 밖의 실패(warmup · start · stop · 준비)는 원인을 고친 뒤 다시 부른다.
- **CI에서 실패한 뷰어 검사는** 같은 명령으로 로컬 재현부터 한다.

### 수동 계측 도구

기본 테스트 실행에서는 빠지며 필요할 때 직접 돌린다. 계측 전에 바꾸려던 상태(그림 크기 · md5 · 트리)가 실제로 생겼는지 먼저 확인하고, 뷰어 계측 보고에는 화면 배율(`dpr`)을 싣는다.

- 크기 조절 끌기 시차: `node tools/resize-drag-lag.mjs <URL>` (기본 `dpr=2`, `--dpr=`로 조정)
- 스크롤 프레임 간격: `node tools/scroll-jank.mjs <URL>`
- 터치 끌기 지연: `python3 tools/drag-lag.py <URL>`
- 접힘 래스터 비용: `node tools/fold-raster.mjs`
- 프리뷰 만들기 · 연속 수정의 요청 · 저장 → 화면 표시: `python3 tools/edit_latency.py prepare` 뒤 `script`(모델 비용 없음) · `agent`(Claude를 실제로 돌려 비용이 든다)
- Pearl에 새 화면 · 개선 · 한 줄 수정을 맡겨 첫 변화 · 가장 긴 정체 · 중간 화면까지: `python3 tools/edit_latency.py prepare` 뒤 `build`(비용이 든다) · `build-report <기록> --labels <라벨.json>`. 시안과 참고 이미지는 `tools/edit-latency/`에 있다
- 같은 편집을 Android CLI와 나란히: `python3 tools/android_cli_latency.py prepare` 뒤 `script`(모델 비용 없음) · `agent`(비용이 든다) · `target <spec.json>`(그 저장소의 Gradle을 돌리므로 먼저 승인받는다)
- 에이전트가 MCP 호출 하나를 기다리는 한도: `python3 tools/mcp_call_limit.py` (약 32분, Claude Code · Codex · agy의 모델을 한 번씩 불러 비용이 든다. `--agent` · `--seconds`로 줄인다)
- 서버 모션 N프레임 정착: `python3 tools/motion-probe.py` (`@Tag("manual")` · `-Pmanual` · `--rerun`)

### 린트

- **0 통과.**
- **1 위반.** 출력의 조언대로 고친다. 거짓 양성으로 보이거나 변경 범위 밖에서 위반이 나면 사용자에게 묻는다.
- **2 실행 실패.** 출력에 나온 원인을 해결한 뒤 다시 실행한다.

린트 규칙을 추가하거나 바꿀 때는 심은 위반도 함께 갱신한다 — Kotlin · 입구는 `tests/lint`, 뷰어 규칙(Stylelint · ESLint · Steiger)은 `src/clients/viewer/lint/*.test.mjs`다. 뷰어 날값을 데이터라서 그대로 둘 때는 그 줄에 `stylelint-disable-next-line <규칙> -- <이유>` · `eslint-disable-next-line <규칙> -- <이유>`를 단다.

## 코멘트 컨벤션

- **주석은 린트가 판정한다**(D-70) — `sh tools/lint.sh`의 `comment/*`가 위반으로 내면 지운다. 이유는 이름 · 테스트로 옮긴다.
  - `comment/new` — Kotlin(`src/server/`의 모듈 `core` · `inbound/http` · `inbound/watcher` · `outbound` · `json` · `app` · `build-logic`의 `src/main`과 `app`의 `src/bridge`)과 셸(`src/mcp/bin/*`) · 파이썬(`src/{mcp,clients/agent}/*.py` · `src/launcher/*.py` · `tools/lint/lint.py`의 `DEV_SCRIPTS`)에 새로 단 주석. KDoc · 한 줄 이유도 새 주석이다.
  - `comment/stale` — PR이 닿은 Kotlin(위 본체와 `src/test` · `src/integrationTest`) · 뷰어(`src/clients/viewer`의 TS · TSX · MJS · JS · CSS, 스토리 포함, 손으로 쓴 자원 `assets/` 제외) · 셸 · 파이썬(위 `src/` 자리) 파일에 남은 주석. 파일에 닿으면 그 파일의 주석을 다 걷는다(이름만 옮긴 파일은 닿은 것이 아니다).
  - 남는 것은 셋뿐이다 — 코드 밖 세계의 사실(라이브러리 버그 · 플랫폼 제약)을 적은 `// 외부:`(셸 · 파이썬은 `# 외부:`) 한 줄, 머리의 생성물 표지(`생성물이다`), 도구 지시문(`eslint-disable…` · `stylelint-disable…` · `@ts-expect-error` · `/* 그림 시작 … */` · `/* 그림 끝 */` · `# noqa` · shebang 따위).
  - 기존 주석은 고치지 말고 지운다 — 문구를 고쳐도 새 주석이다.
- 린트가 보지 않는 자리(도구 · 테스트 · 검증 스크립트)에도 새 주석을 달지 않는다. 무엇을 확인하는지는 테스트 이름이 말한다.
- 디버그 출력(`console.log` · `print` 따위)과 그것을 찍으려고 넣은 계측(요청 가로채기 · 임시 카운터)은 커밋에 남기지 않는다. 테스트 · 스크립트도 같다. 검사 · 도구가 결과를 알리는 출력(`통과 N: …` · 검사 결과 줄)은 해당하지 않는다 — 원인을 찾으려고 잠깐 넣은 출력만이다.
- 워크플로(`.github/workflows/`)는 이름 · 스텝 이름 · 주석 · 메시지를 영어로 쓴다.
