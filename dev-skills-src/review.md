# Prevue 리뷰 규약

`review` 스킬이 Prevue diff를 판정할 때 읽는 이 저장소의 사실이다. 리뷰하는 법 · 관점 · 고칠 것/물을 것 기준 · 출력 형식은 `review` 스킬이 갖고, 여기에는 Prevue에만 해당하는 것만 둔다. `implement`의 리뷰 맡기기(`dev-skills-src/implement/tools/review.md`)가 등급을 고를 때 아래 `json review-tier` 블록을 넘긴다.

## 코딩 표준

`dev-skills-src/coding.md`를 끝까지 읽고 diff의 신규 · 수정 줄에 댄다 — `coding.md` 전체가 코딩 표준이다.

- **생성물만 바뀌고 원본이 그대로면 고칠 것이다** — 무엇이 생성물이고 원본인지는 생성 스크립트 머리말(`tools/gen-agents.sh` · `tools/plugin-copies.sh`)과 뷰어 빌드의 `handWritten`(`viewer-src/build.mjs`)이 가른다. CI가 각각의 `--check`로 막는다(고지 사본은 릴리즈 PR에서만).
- **결정(`D-<n>`)을 뒤집으면 물을 것이다** — 결정을 뒤집는 일은 사람이 정한다.

반복 리뷰 지적 — 리뷰가 통과시킨 뒤 사람이 잡은 모양이다.

- **성패를 `String?`·null로 돌려주는 반환은 고칠 것이다** — 실패가 값이고 성공이 null인 반환, nullable · boolean이 sealed 타입의 갈래를 대신하는 인자 · 반환. 계획에서 합의한 모양이어도 시그니처는 따로 판정한다.
- **변경한 코드 근처의 기존 주석이 새 원인과 맞는지 본다** — 이 diff가 아니라고 밝힌 옛 원인을 말하는 주석이 남았으면 지우라는 고칠 것이다. 고쳐 쓰라고 하지 않는다.
- **diff가 새로 더한 주석은 지우라는 고칠 것이다** — 테스트 · 픽스처 · 스크립트도 포함하고, 기존 주석의 문구를 바꾼 줄도 새 주석이다. `coding.md`가 남기라고 한 것(why 한 줄 · 역할 한 줄 · 호출 계약 · `// 외부:`)만 통과시킨다.
- **디버그 출력과 계측 잔재는 지우라는 고칠 것이다** — `console.log` · `print` 같은 출력과 그것을 찍으려고 넣은 요청 가로채기 · 임시 카운터. 테스트 · 스크립트에 있어도 같다. 검사 · 도구가 결과를 알리는 출력(`통과 N: …` · CLI의 결과 줄)은 해당하지 않는다.
- **바로 옆 갈래와 같은 일을 되풀이하면 합치라는 고칠 것이다** — 같은 함수 · 파일의 두 분기가 같은 단계를 각자 밟는 모양. 새 갈래를 더한 diff면 이웃 갈래와 나란히 읽는다.
- **규칙 · 지침 문서에 더한 문장이 지킬 경계가 아니면 지우라는 고칠 것이다** — 이 diff가 없앤 것을 다시 설명하는 문장, 다른 파일 · 검사가 이미 강제하는 문장, 따를 행동 없이 경위만 적은 문장. 스킬 원본 · 리뷰 규약 · `coding.md` · `AGENTS.md`가 대상이다.
- **결과를 가변 인자에 채우는 함수는 돌려주라는 고칠 것이다** — `MutableSet` · `MutableList` 같은 인자를 받아 채우는 새 · 고친 함수.
- **도구를 옮긴 diff에 남은 옛 도구의 분류 이름은 고칠 것이다** — 내부 규칙 이름 · 상수 · 사용자 출력이 옮기기 전 도구의 분류를 그대로 쓰는 모양.

## 리뷰 범위

리뷰어는 제품 코드의 동작과 설계를 정적으로 검토한다. 이 저장소에서는 공용 리뷰 스킬의 테스트 품질·검증 범위 판정을 생략한다. 테스트 실행, 커버리지, 단언의 적절성, 테스트 추가·삭제 판단은 구현 단계에서 다룬다.
예외로 테스트 · 스크립트에 새로 더한 주석과 디버그 출력 · 계측 잔재는 위 "반복 리뷰 지적"대로, 고정 대기를 조건 대기로 바꾼 줄은 공용 리뷰 스킬 테스트 거짓말의 "대리 지표 대기"대로 판정한다.

## 기준 ref

`git merge-base origin/develop HEAD`다 — 린트와 등급 분류기가 쓰는 기준과 같다. 릴리즈 PR(`develop` → `main`)이면 `origin/main`과의 merge-base다. `origin/develop`이 없으면 `git fetch -q origin` 뒤 다시 보고, 그래도 정할 수 없으면 추측하지 않고 보고한다.

## 한쪽 문 신호

되돌려도 결과가 남는 것이다.

- **배포** — `main`에 머지되는 순간 마켓플레이스가 읽는다. 매니페스트 다섯(`.claude-plugin/marketplace.json` · `.agents/plugins/marketplace.json` · `plugin/.claude-plugin/plugin.json` · `plugin/.codex-plugin/plugin.json` · `plugin/.antigravity-plugin/plugin.json`)과 `plugin/VERSION`이 잘못되면 설치 · 갱신이 모두에게 깨진다.
- **릴리즈 · CI 워크플로**(`.github/workflows/`) — 태그 · GitHub Release를 만들고, main의 머지 관문(`CI`의 `CI result`)이다.
- **공개 CLI 계약** — 종료 코드(사용법 2 · 데몬에 닿지 못함 3, FR-13), JSON 응답의 키, `help/` 문구. 배포 스킬과 사용자 에이전트 · 스크립트가 이것으로 분기한다.
- **배포 스킬 본문**(`skills-src/`) — 사용자의 에이전트가 그대로 실행한다. 릴리즈 뒤 되돌려도 이미 받은 판이 남는다.
- **사용자 기기에 남는 것** — `~/.prevue`의 데몬 기록(`PREVUE_HOME`으로 옮길 수 있다) · 프로젝트별 기록 · 공유 툴체인의 형식과 자리. 새 판이 옛 판이 남긴 것을 읽는다.

폭발 반경이 넓은 곳: 입구 `plugin/bin/prevue`(모든 명령이 지난다), 데몬의 렌더 · 핫스왑 경로와 감시 루프, 컴파일러 `bridge`.

## 빌드 사각지대

- **컴파일러 브리지** — `plugin/daemon/daemon/src/bridge/`는 `kotlin-compiler-embeddable`에 `compileOnly`로 묶인다. 실행 때 데몬은 격리 클래스로더에서 브리지를 리플렉션으로 부른다. 브리지의 이름이나 시그니처가 바뀌면 선언과 `HotCompiler`의 호출부를 대조한다.
- **대상 앱 클래스패스 · Compose 판** — 렌더 결과는 대상 앱의 클래스패스 덤프와 Compose 판에 의존한다. 이 경계를 바꾼 diff는 덤프에서 고른 입력이 렌더러까지 어떻게 전달되는지 추적한다.
- **CLI** — `plugin/bin/prevue`에서 Python으로 넘기는 인자와 JSON 키가 바뀌면 값을 만드는 쪽과 읽는 쪽을 대조한다.
- **버전 핀** — 데몬의 버전 카탈로그를 바꾸면 layoutlib 본체·런타임·리소스와 Kotlin 컴파일러에 연결된 의존성을 확인한다. `tools/lint/detekt.init.gradle.kts`의 detekt 판은 Gradle 플러그인과 `tools/lint/rules`의 `compileOnly` API 의존성이 함께 쓴다. 알파 버전을 올릴 때는 커스텀 규칙에서 쓰는 규칙 API와 Kotlin 분석 API의 변경을 확인한다.

## 외부 근거 도구

```sh
android --no-metrics docs search "<query>"      # Android · Compose 공식 문서의 kb:// URL 목록
android --no-metrics docs fetch "<kb:// url>"   # 그 문서 전문
```

`--no-metrics`는 서브커맨드 앞에 오는 전역 플래그다 — 빠지면 사용 명령이 Google로 전송된다. 이 도구가 없으면 웹 검색으로 공식 문서를 찾는다. Kotlin 컴파일러 · layoutlib · Gradle의 동작은 로컬 Gradle 캐시의 소스 · 바이트코드로 확인해도 된다.

## 등급 분류 패턴

`review` 스킬의 분류기(`scripts/review_tier.py`)가 이 블록을 읽는다. 형식과 규칙 순서는 그 스크립트 머리말이 갖는다.

- **건너뛰기는 경로로 박는다** — Prevue에서는 `*.md`가 곧 동작이다(`skills-src/*/SKILL.md` · `dev-skills-src/` · `AGENTS.md`). 사람용 요약(README 두 벌)과 그림(`assets/`) · 이슈 양식만 건너뛴다. `CHANGELOG.md`는 건너뛰지 않는다 — `.github/workflows/release.yml`이 GitHub Release 본문을 여기서 뽑고 `tools/sync-version.sh`가 판 제목을 검사한다.
- **가벼운 파일은 두지 않는다** — `plugin/daemon/`의 빌드 파일은 버전 핀을 갖고, 그것을 가볍다고 내리면 위험한 diff가 medium으로 빠진다.
- **xhigh는 diff 안에서 맞는지 따질 수 있는 한쪽 문만** — 매니페스트 · `plugin/VERSION` · 워크플로 · CLI 계약(입구와 `help/`). JSON 응답의 키(데몬 · `plugin/cli/`가 만든다) · 배포 스킬 본문 · 사용자 기기 저장 형식은 high로 보고 머지 위험 줄로 사람 리뷰에 넘긴다.
- 레거시 진입점은 아직 없다.

```json review-tier
{
  "test_dirs": ["test", "integrationTest", "tests"],
  "skip": ["README.md", "README.ko.md", "assets/*", ".github/ISSUE_TEMPLATE/*"],
  "light": [],
  "one_way": {
    "배포 매니페스트 · 버전": [".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json", "plugin/.claude-plugin/plugin.json", "plugin/.codex-plugin/*", "plugin/.antigravity-plugin/*", "plugin/VERSION"],
    "릴리즈 · CI 워크플로": [".github/workflows/*"],
    "공개 CLI 계약": ["plugin/bin/prevue", "plugin/cli/help/*"]
  }
}
```
