---
name: screen
description: Prevue 변경의 뷰어 화면과 MCP 응답을 격리한 서버에서 직접 확인하고 결과를 implement에 반환한다.
---
<!-- 생성물이다. dev-skills-src/screen/SKILL.md 를 고치고 tools/gen-agents.sh 로 만든다 -->

# 화면으로 확인하기

사람이 PR 뒤에 하던 화면 확인을 에이전트가 먼저 한다. 확인하는 때의 커밋을 깨끗한 작업 트리에서 빌드해, 짠 에이전트가 계획 맥락을 쥔 채 직접 하고 서브에이전트로 떼지 않는다.

## 해당 없음

둘 중 하나면 그 이유를 "화면 확인 해당 없음 — <이유>"로 적는다. 제품 입력이 develop과 같거나, 사용자에게 보이는 동작(뷰어 화면 · MCP 응답)이 바뀌지 않았다. 제품 입력은 `sh tools/unit-test.sh --inputs`가 찍는 경로다.

```sh
# sh로 감싼다 — zsh는 $P를 단어로 나누지 않아 plugin/bin만 보고 "해당 없음"으로 잘못 건너뛴다
sh -c 'P="$(sh tools/unit-test.sh --inputs)"; test -n "$P" || exit 2; git diff --quiet "$(git merge-base origin/develop HEAD)" -- plugin/bin $P'
# 0 해당 없음 · 1 제품 입력이 바뀌었다 · 2 INPUTS를 못 읽었다 — 판정하지 않고 멈춘다
```

## 빌드하고 띄운다

이 워크트리에서 `python3 tools/setup-offline.py`를 실행하면 받아 둔 툴체인으로 `build/plugin`에 굽는다. `src/clients/viewer`의 `node_modules`가 필요하다. 뷰어 검사용 `fixtures/pearl`은 아래 `viewer-up.py`가 빌드 · 덤프 · 서버 기동까지 하고 뷰어 URL을 낸다. 툴체인이 없으면 오프라인 확인을 멈춘다. 대상은 저장소 픽스처(`fixtures/pearl` · `fixtures/pearl-kmp` · `fixtures/kmp-legacy` · `fixtures/pearl-demo`)다. 그 밖의 대상은 `implement`의 멈춤 목록(대상 저장소의 Gradle)을 따른다.

**서버는 이 워크트리의 홈과 따로 둔 포트에 띄운다.** 공용 홈의 다른 서버와 섞이지 않게 한다. 툴체인과 덤프는 `~/.prevue`에서 읽는다.

```sh
export PREVUE_HOME="$PWD/.cache/screen/home" PREVUE_PORT_BASE=19791
python3 tools/viewer-up.py
# 화면 확인이 끝난 뒤 같은 셸에서
python3 tools/stop-worktree.py
```

- MCP 응답을 볼 때는 위 두 변수를 물려받은 이 체크아웃의 `src/clients/mcp/bin/prevue-mcp`를 stdio 클라이언트로 연결한다. `tools/prevue-mcp.mjs`의 `prevue`가 이 연결을 연다. 세션에 이미 붙은 MCP는 셸 변수를 모르고 공용 홈을 쓴다.
- `status` 등 파일 인자가 없는 호출에는 `project`로 픽스처의 절대 경로를 준다. `root`가 이 체크아웃의 `plugin`인지 확인한다.
- 격리한 서버를 끌 때도 같은 두 변수를 준다. 공용 홈에서 워크트리를 정리하면 격리한 서버는 남는다.
- 픽스처 소스를 고쳐 봐야 하면 `.cache/spike/src/` 복사본을 감시한다. 픽스처에 실험 산출물을 남기지 않는다.
- 다른 서버가 같은 대상을 보고 있으면(공용 홈의 `status` 응답에서 `servers` 확인) `noWatch: true`로 띄우고 `reload`로 잰다. 같은 대상의 서버 두 개가 동시에 PNG를 쓰면 그림이 깨진다.

## 본다

**바뀐 보이는 동작은 계획에 적혔든 아니든 전부 직접 확인한다.**

- MCP는 호출의 입력 거부 여부와 응답의 `exitCode` · PNG로 본다.
- 뷰어는 Chrome으로 본다 — `tests/viewer/*.mjs`처럼 CDP로 몰아 스크린샷 · DOM · 진행 중인 애니메이션(`getAnimations()`) · 모션 줄이기(`Emulation.setEmulatedMedia`)를 보고, 프레임 간격은 `tools/scroll-jank.mjs --headed --trace`, 크기 조절 끌기 시차는 `tools/resize-drag-lag.mjs`, 서버 안 N프레임 정착은 `tools/motion-probe.py`로 잰다. 계측 전에 바꾸려던 상태(그림 크기 · md5 · 트리)가 실제로 생겼는지 먼저 확인하고, 뷰어 계측 보고에는 화면 배율(`dpr`)을 싣는다. 모션은 `node tools/midframe.mjs <URL>`로 시작 · 중간 · 끝 프레임을 찍어 본다.
- 픽스처 시연 · 모션 diff는 화면 확인을 끝내기 전에 단계마다 중간 프레임 캡처(`node tools/midframe.mjs <URL>` 또는 서버 스트림 `--stream`)를 `.cache/`에 저장하고, 경로와 본 내용을 반환한다.
- Chrome 확장 도구(`mcp__claude-in-chrome__*`)가 있으면 그것으로 뷰어를 조작하고 봐도 된다.
- 확인마다 확인한 커밋과, 무엇을 해서 무엇을 봤는지 호출자에게 돌려준다(그림은 `.cache/` 아래, 경로만). 그 뒤 커밋을 다시 보지 않았으면 그 이유도 반환한다.

**"사람 확인 전"은 에이전트가 할 수 없는 것만**, 이유와 함께 남긴다 — 실제 화면에서 느끼는 부드러움처럼 찍거나 잴 수 없는 것.

**반환** — 실제 SHA, 관찰 결과, 결함과 모호한 점, 확인하지 못한 동작·이유·수동 확인법을 넘긴다. 해당 없음과 확인 불가를 구분한다. 직접 고치거나 진행 기록을 갱신하지 않는다.
