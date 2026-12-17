---
name: release
description: Prevue를 릴리즈한다. 버전 커밋을 develop에 올려 develop → main PR 하나를 열고, CI와 스킬 평가를 나란히 돌려 둘 다 통과하면 머지(=배포)하고, Release 워크플로가 태그·GitHub Release를 남긴다. 사용자가 릴리즈·배포를 지시할 때만 쓴다(/release, /release 0.11.0). 멈춘 자리부터 이어 간다.
---

# release — Prevue 릴리즈

릴리즈는 **사용자가 지시할 때만** 한다. 이 스킬이 불렸다는 것이 그 지시다. 규칙(왜 PR이 하나인가 · merge commit · 직접 푸시 예외)은 그 규칙을 쓰는 단계에 이유와 함께 둔다.

- 인자: 버전(`0.11.0`)을 주면 그 값을 쓴다. 없으면 제안한다.
- **사람에게 묻는 곳은 한 번이다** — 2단계의 확인. 승인 뒤에는 끝까지 가고, 실패하면 그 자리에서 멈춰 보고한다.
- 상태는 git · GitHub에서 읽는다. 따로 적어 두는 파일이 없다 — 다시 불리면 1단계가 멈춘 자리를 찾는다.

## 0. 전제

베이스 체크아웃에서 돈다(워크트리가 아니다). 하나라도 어긋나면 이유를 말하고 멈춘다.

```sh
git rev-parse --abbrev-ref HEAD          # develop
git status --porcelain                    # 비어 있다
git fetch -q origin --tags --prune
git pull --ff-only origin develop
```

## 1. 어디서부터인가

```sh
ver() { { git show "$1:plugin/VERSION" 2>/dev/null || git show "$1:VERSION"; } | tr -d ' \n'; }   # plugin/ 로 옮기기 전 판은 루트에 있다(D-123)
D=$(ver origin/develop); M=$(ver origin/main)
git rev-parse -q --verify "refs/tags/v$M"                       # main 버전의 태그
gh pr list --base main --head develop --state open --json number,url
```

위에서부터 처음 맞는 줄로 간다.

| 상태 | 간다 |
|---|---|
| `v$M` 태그가 없다 | 5. 기록 |
| `D` > `M`, 열린 `develop → main` PR이 있다 | 4. 기다리기 — PR head에 `스킬 평가` 상태가 없으면 3단계의 "상태가 없는 head"부터 |
| `D` > `M`, PR이 없다 | 3단계의 PR 열기부터 |
| `D` = `M` | 2. 새 릴리즈 |

이어 가는 경우(`D` > `M`)는 2단계에서 이미 승인받은 버전이라 다시 묻지 않는다. 단, 그 사이 원문(아래 2단계)이나 `[Unreleased]`에 새 항목이 들어왔으면 이 버전의 절로 옮길지 **한 번** 묻는다 — 옮기면 그 항목도 `release-notes.md`의 멘션 점검과 "이어 가는 릴리즈에 늦게 들어온 줄"(어느 절에 넣고 요약을 고치나)을 거치고, 그 커밋을 develop에 밀고(3단계와 같은 방식) 이어 간다.

## 2. 새 릴리즈 — 확인 한 번

**원문.** 릴리즈 노트의 원문은 세션 규칙이 주는 곳이다 — 작업 PR은 `CHANGELOG.md`를 적지 않는다(`dev-skills-src/release-notes.md`). 세션 규칙이 원문을 주지 않으면 `CHANGELOG.md`의 `## [Unreleased]`가 원문이다. 원문이 따로 있어도 `[Unreleased]`에 남은 `- ` 줄은 정리에서 합친다.

실을 것이 없으면 멈춘다: `git log --oneline origin/main..origin/develop`이 비었거나, 원문과 `[Unreleased]` 어디에도 `- ` 줄이 없다.

**버전.** 인자가 있으면 그것. 없으면 원문(과 `[Unreleased]`에 남은 줄)을 읽고 제안한다 — 새 기능·동작 변화가 하나라도 있으면 마이너(`0.10.0 → 0.11.0`), 고친 것뿐이면 패치(`0.10.0 → 0.10.1`). 메이저는 사람이 적을 때만 올린다. `M`보다 높아야 하고 `v<버전>` 태그가 없어야 한다 — 머지(=배포) 전에 이것을 보는 곳은 여기뿐이다.

**CHANGELOG 정리.** 원문을 출발점으로 `dev-skills-src/release-notes.md`의 "릴리즈 정리"대로 한다 — **외부 기여자 · 제보자 멘션 점검**과 **판의 모양**(히어로 그림 · 요약 문단 · 주제별 절)까지. 이 절이 그대로 GitHub Release 본문이 되므로 여기서 빠지면 끝이다. 아직 파일에 쓰지 않는다.
히어로 그림은 `git cat-file -e origin/develop:assets/release-<버전>.png`로 있는지만 본다 — 없으면 그림 없이 가고, 확인 화면에 그렇다고 한 줄 적는다.

**실린 작업.** `git log --first-parent --format='%s' v$M..origin/develop` — squash 커밋 제목의 `(#N)`이 PR이다. 확인 화면의 "실리는 PR"이 된다.

**스킬 평가.** `git diff --name-only v$M origin/develop -- skills-src src/contract src/clients/cli src/clients/mcp src/clients/sdk src/launcher plugin/cli/help plugin/bin/help bin/help tests/evals tools/skill-eval.sh tools/skill-eval-codex.py tools/skill_eval_common.py tools/skill_eval_usage.py plugin/cli/prevue_mcp.py plugin/cli/prevue_envelope.py plugin/bin/prevue-mcp`가 비어 있지 않으면 스킬 · 도움말이 바뀐 판이다 — 3단계에서 **PR을 연 뒤 CI와 나란히 두 스킬 평가를 돌린다.** 평가는 모델 호출이라 CI에 없다 — 배포 전에 여기서 한 번 잰다. 확인 화면에 한 줄로 싣고, 사용자가 빼라고 하면 뺀다. 바뀐 것이 없으면 평가를 돌리지 않는다 — 그래도 `스킬 평가` 상태는 3단계에서 올린다. main ruleset이 모든 릴리즈 PR에 `CI result`와 `스킬 평가` 둘 다를 요구한다.

이것을 한 화면으로 보이고 승인을 받는다.

```
0.10.0 → 0.11.0   (새 기능: 헤더 워드마크 · 파일 빠른 열기 …)
── CHANGELOG [0.11.0] (정리본) ──
히어로 assets/release-0.11.0.png | 없음 — 그림 없이
요약 …
### <주제> — 항목 머리 줄 …
### Fixes — …
── 외부 기여 ──  @Dwite #29 수정 · @sergei-lapin #30 제보 · #31 수정 (정리본에 멘션함) | 없음
── 실리는 PR ──  #44 … · #45 … · #47 …
── 스킬 평가 ──  스킬 · 도움말이 바뀌었다(skills-src 3 · cli/help 1) → PR을 연 뒤 CI와 나란히 Claude · Codex 평가를 돌린다(MCP 켬 · 끔 두 길이라 Claude 약 $8 · 10~20분, 빼려면 말씀)
진행할까요? 버전 커밋 → develop에 밀고 PR → CI ∥ 스킬 평가 → 모두 초록이면 main 머지(배포) → 태그 · Release 순서로 끝까지 갑니다.
```

고쳐 달라면 고쳐 다시 보인다. 거절하면 아무것도 쓰지 않고 멈춘다.

## 3. 버전 커밋 → PR → CI ∥ 스킬 평가

**로컬 검증은 돌지 않는다.** develop에 코드가 들어오는 길은 `implement` PR뿐이고(그 코딩은 `dev-skills-src/coding.md` "검증"으로 린트 · 단위 테스트 · 생성물을 통과해야 끝난다), PR 없이 들어오는 것은 버전 커밋과 릴리즈 뒤 fast-forward뿐이다. PR끼리 합쳐져 깨지는 것과 고지 사본의 어긋남은 릴리즈 PR의 `CI`가 빌드 · CLI 계약 · 최신 Compose 렌더(`Release only`)까지 더해 **머지 전에** 잡는다. 그때 버전 커밋은 이미 develop에 있지만 배포 전이라, 4단계의 실패 경로대로 고침 PR로 이어 간다.

```sh
# CHANGELOG.md 의 [Unreleased] 를 승인받은 정리본으로 바꾼 뒤
printf '%s\n' 0.11.0 > plugin/VERSION
sh tools/sync-version.sh            # 매니페스트 셋 · CHANGELOG 제목([Unreleased] → [0.11.0] — 날짜) · plugin/ 의 고지 사본. README 배지는 Release를 읽는 동적 배지다
sh tools/sync-version.sh --check
sh tools/bake-plugin.sh plugin      # 배포물을 굽는다 — plugin/server · plugin/toolchain · plugin/viewer · plugin/bin · plugin/cli · plugin/skills(D-254). JDK 21 툴체인과 src/clients/viewer 의 node_modules 가 든다
sh tools/bake-plugin.sh --check
git add plugin
git diff HEAD --stat                # plugin/VERSION · plugin/.claude-plugin/plugin.json · plugin/.codex-plugin/plugin.json · plugin/.antigravity-plugin/plugin.json · CHANGELOG.md · 구운 plugin/server · plugin/toolchain · plugin/viewer · plugin/bin · plugin/cli · plugin/skills, 루트 고지가 바뀌었으면 plugin/LICENSE · plugin/NOTICE.md 뿐이다
git commit -am "0.11.0 릴리즈 — VERSION · 매니페스트 · 구운 배포물, CHANGELOG 정리(<무엇을 합치고 고쳤나>)"
git push origin HEAD:develop        # fast-forward 만
gh pr create --base main --head develop --title "0.11.0 릴리즈" --body "<본문>"
```

이 파일들 밖이 바뀌었으면 밀지 말고 멈춘다 — PR 없이 develop에 바로 가는 예외는 버전 커밋뿐이다. 고지 사본이 함께 바뀌었으면 커밋 메시지 괄호에 그것도 적는다. 커밋 끝에는 세션의 공동 저자 줄을 붙인다. 푸시가 거부되면(그 사이 develop이 움직였다) 버전 커밋을 버리고(`git reset --hard origin/develop`) 2단계부터 다시 본다.

본문: 첫 줄 "`develop` → `main`. **merge commit으로 머지한다**(squash · rebase면 develop과 main이 갈라진다). 머지가 곧 배포다." 그다음 `[0.11.0]` 절의 요지 한 문단, 실린 PR 범위(`#44~#47`). 스킬 · 도움말이 바뀐 판이면 "스킬 평가: CI와 나란히 도는 중 — 결과는 `스킬 평가` 상태와 코멘트"(사용자가 뺐으면 "스킬 평가: 뺐다(사용자)")라고 적는다. 끝에 세션의 PR 서명 줄.

**스킬 평가 — 2단계에서 실었으면 PR을 연 직후 돌린다.** `CI`는 PR을 열면 저절로 돌고, 평가는 그와 나란히 돈다. **먼저 PR head에 `스킬 평가`를 `pending`으로 올린다** — 4단계의 `gh pr checks --watch`는 이미 있는 체크만 기다려서, 상태가 없으면 CI가 끝나는 순간 평가가 돌고 있어도 초록으로 끝난다.

```sh
H=$(gh pr view <N> --json headRefOid -q .headRefOid)     # 평가할 커밋 — 로컬 HEAD 와 같아야 한다(아니면 2단계부터)
R=kakao/prevue
st() { gh api repos/$R/statuses/$H -f context="스킬 평가" -f state="$1" -f description="$2"; }
st pending "Claude · Codex 평가 중"
sh tools/skill-eval.sh --mcp on; sh tools/skill-eval.sh --mcp off      # Claude — tests/evals/cases, 도구 길과 셸 대비책 길
python3 tools/skill-eval-codex.py --mcp on && python3 tools/skill-eval-codex.py --mcp off   # Codex — + codex-cases(끔에서만). 설치 자리가 하나라 차례로. 터미널이 codex 를 감싸면 PREVUE_EVAL_CODEX 로 감싸지 않은 실행 파일을 준다
python3 tools/skill-eval-codex.py --clean    # 끝나면 Codex 캐시에 둔 평가 플러그인을 지운다
st success "Claude 켬 12/12 · 끔 12/12 · Codex 켬 36/36 · 끔 54/54"   # 결과대로 — 실패면 failure
gh pr comment <N> --body "<에이전트별 통과 수 · 실패한 케이스의 채점기와 이유 · 비용>"
```

<!-- only:claude -->
두 평가는 `run_in_background`로 나란히 띄운다. 4단계의 CI 기다림도 PR에 CI 체크가 붙은 것을 본 뒤 같이 띄운다. 셋 다 끝났다는 알림에 이어 간다.
<!-- /only -->
<!-- only:codex -->
두 평가 모두 모델을 부르고 `~/.codex` · 네트워크를 쓴다 — 처음부터 샌드박스 밖 실행(권한 상승)으로 친다.
<!-- /only -->
<!-- only:agy -->
두 평가는 모델을 부르고 네트워크와 각 CLI의 홈 설정을 쓴다. 평가 명령과 Codex 평가의 `--clean`은 Antigravity에서 샌드박스 밖 실행 권한을 요청한다.
<!-- /only -->
- Codex 평가의 종료 코드는 **0 전부 통과 · 1 스킬 실패 있음 · 3 스킬 실패 없이 측정하지 못한 것만 남음**이다. 3은 모델 장애 · 시간 초과 · 판정 호출 실패(하네스 오류)이거나 평가 도구가 멈춘 것 · 잰 케이스가 하나도 없는 것이고, 하네스 오류는 도구가 이미 한 번 다시 시도했다. 측정하지 못한 것은 통과가 아니다 — `success`는 0일 때 올린다(예외는 아래의 사람 승인 · 건너뜀 · 뺐다 · 변화 없음뿐이다). `--mcp on`이 0이 아니면 `&&` 뒤의 `--mcp off`가 돌지 않았으니 따로 돌린다.
- 하네스 오류가 남은 케이스도 아래 실패한 케이스처럼 그 케이스만 한 번 다시 돌리고, 그래도 남으면 `failure`(설명 "스킬 실패 0 · 하네스 오류 N")로 올리고 멈춰 이유를 보고한다. 상태 설명과 코멘트에는 보고 표의 합계대로 스킬 실패와 하네스 오류를 따로 적는다.
- 실패한 케이스는 그 케이스만 한 번 다시 돌린다(`--case <이름>`, `--mcp`는 실패한 실행의 값 그대로 — 한쪽에서만 도는 케이스가 있다) — 모델 행동이라 회차마다 흔들린다. 다시 돌려도 실패하면 `failure`로 올리고 **멈춰** 실패한 채점기 · 트레이스 요지를 보고한다. 사람이 그 결과를 보고 진행하라고 하면 그 말을 코멘트에 남기고 `success`(설명 "사람 승인 — …")로 올려 4단계로 간다.
- `claude` · `codex`가 없거나 로그인이 안 됐으면 그 평가를 건너뛰고 `success`로 올리되 설명을 "건너뜀(…)"으로 **시작한다** — 평가 때문에 릴리즈를 멈추지 않는 대신 체크 목록에서 보이게 한다. 6단계 보고에도 싣는다.
- 사용자가 2단계에서 평가를 뺐으면 돌리지 않고 `success`(설명 "뺐다(사용자)")를 바로 올린다 — 다시 불렸을 때 1단계가 빠진 평가로 읽지 않게.
- 스킬 · 도움말이 바뀌지 않은 판이면 PR을 연 직후 `success`(설명 "변화 없음 — v$M 이후 스킬 · 도움말이 같다")를 바로 올린다 — 보증서가 없으면 main ruleset이 머지를 막는다.

**상태가 없는 head.** 평가 도중이나 실패 뒤 고침으로 PR head가 바뀌면(develop이 움직였다) 새 head에는 상태가 없다. 1단계 · 4단계 모두 같은 규칙이다:

```sh
git diff --name-only <상태가 있는 앞 head> <새 head> -- skills-src src/contract src/clients/cli src/clients/mcp src/clients/sdk src/launcher plugin/cli/help plugin/bin/help bin/help tests/evals tools/skill-eval.sh tools/skill-eval-codex.py tools/skill_eval_common.py tools/skill_eval_usage.py plugin/cli/prevue_mcp.py plugin/cli/prevue_envelope.py plugin/bin/prevue-mcp
```

비었으면 앞 결과를 새 head에 그대로 올리고(설명 끝에 "· 앞 커밋 <짧은 sha> 결과"), 아니면 새 head에서 평가를 다시 돌린다. 앞 head는 PR 코멘트의 평가 결과나 `gh api repos/$R/commits/<sha>/status`로 찾는다.

## 4. CI · 평가를 기다리고 머지

```sh
gh pr checks <N> --watch
```

`CI`의 판정 `CI result`가 초록이어야 하고, PR head의 `스킬 평가` 상태도 `success`여야 한다 — 3단계가 `pending`부터 올려 두어 `gh pr checks`가 둘을 함께 기다린다. 머지 직전에 PR head와 그 상태가 붙은 커밋이 같은지 한 번 더 본다(다르면 3단계의 "상태가 없는 head"). `CI`는 Ubuntu에서 돌아 macOS에서만 통과하는 것도 잡는다. 막 연 PR은 체크가 아직 안 붙어 "no checks"로 끝날 수 있다 — 그러면 조금 뒤 다시 본다.
<!-- only:claude -->
기다림은 `run_in_background`로 돌리고 끝났다는 알림에 이어 간다(포그라운드 sleep은 막혀 있다).
<!-- /only -->

실패하면(rollup에서 `CI result`의 conclusion이 `SUCCESS`가 아니거나 `스킬 평가`가 `success`가 아니다 — `gh pr checks`의 종료 코드가 아니다) **머지하지 않고 멈추고** 어느 체크 · 어느 스텝이 무엇으로 실패했는지(`gh run view <id> --log-failed`의 요지 · 평가의 채점기) 보고한다. 고치는 일은 이 스킬 밖이다 — 평소처럼 작업 PR을 develop에 넣고 `/release`를 다시 치면 PR에 새 커밋이 실려 4단계부터 이어진다. 버전 커밋을 되돌리지 않는다 — 머지 전이라 사용자에게 간 것은 없다. 새 head에는 `스킬 평가` 상태가 없으니 3단계의 "상태가 없는 head"대로 한다.

**다시 굽기.** PR이 열린 뒤 develop에 들어온 작업 PR이 `src/`를 바꾸면 구운 `plugin/`이 낡아 `Check that plugin/ is what the source bakes`가 실패한다. 그 스텝만 실패했으면 다시 구워 develop에 직접 민다 — 버전 커밋과 같은 직접 푸시 예외이고, 구운 폴더 밖이 바뀌었으면 밀지 않고 멈춘다. 굽기는 javac를 JDK 21 툴체인으로 고정하므로(`-Pprevue.bakeJavac=21`) Gradle이 찾을 JDK 21이 있어야 한다.

```sh
git pull --ff-only origin develop
sh tools/bake-plugin.sh plugin
git status --short                  # plugin/server · plugin/toolchain · plugin/viewer · plugin/bin · plugin/cli · plugin/skills 뿐이다
git add -A -- plugin/server plugin/toolchain plugin/viewer plugin/bin plugin/cli plugin/skills
git commit -m "<버전> 릴리즈 — 배포물 다시 굽기"
git push origin HEAD:develop        # fast-forward 만
```

초록이면:

```sh
gh pr merge <N> --merge             # merge commit. --delete-branch 를 붙이지 않는다 — head 가 develop 이다
```

이 순간이 배포다. 마켓플레이스 둘이 `main`을 읽는다. main ruleset이 두 조건 · merge commit · up to date를 강제하므로 머지가 거절되면 그 이유를 보고하고 멈춘다.

**머지 뒤 develop을 그 머지 커밋으로 fast-forward한다** — 머지 커밋은 main에만 생기는데, up to date 요구 때문에 다음 릴리즈 PR의 head(develop)가 그것을 담아야 머지된다. 머지 커밋은 develop 끝을 두 번째 부모로 가져 코드가 없다. 사람이 손으로 머지했어도 여기서 이어 한다.

```sh
git fetch -q origin
git rev-parse origin/main                      # 머지 커밋 SHA — 아래에 리터럴로 적는다(명령 치환이 비면 원격 브랜치가 지워진다)
git push origin <머지 커밋 SHA>:develop          # fast-forward 만. --force 를 붙이지 않는다
```

거부되면(그 사이 develop이 움직였다) `main`을 develop에 합치는 PR을 연다 — 다음 릴리즈 전까지만 들어가면 된다.

## 5. 기록 — 태그 · GitHub Release

머지가 main에 들어오면 Release 워크플로가 저절로 돈다. 그 실행을 지켜본다.

```sh
gh run list --workflow release.yml --branch main --limit 1 --json databaseId,status,createdAt,headSha   # headSha 가 머지 커밋인 실행
gh run watch <id> --exit-status
gh release view v0.11.0 --json tagName,url
```

태그가 이미 있으면 워크플로가 아무것도 하지 않는다 — 다시 돌려도 안전하다(`gh workflow run release.yml --ref main`). 머지 커밋이 release PR head와 트리가 다르면(검증하지 않은 판) 태그를 달지 않고 실패한다 — 그대로 보고한다. Release를 만들지 못했으면(태그는 나갔다) 실패 스텝을 보고하고 6단계(보고)로 간다 — 설치하는 사람에게 영향이 없다.

## 6. 보고

버전 · PR 링크 · 머지 커밋 · Release 링크 · 스킬 평가 결과(돌렸으면)를 한 덩어리로 말한다. 건너뛰거나 실패한 단계가 있으면 그대로 말한다.
