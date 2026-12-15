<!-- 생성물이다. dev-skills-src/implement/tools/screen.md 를 고치고 tools/gen-agents.sh 로 만든다 -->
# 화면으로 확인하기

사람이 PR 뒤에 하던 화면 확인을 에이전트가 먼저 한다. 확인하는 때의 커밋을 깨끗한 작업 트리에서 빌드해, 짠 에이전트가 계획 맥락을 쥔 채 직접 하고 서브에이전트로 떼지 않는다.

## 해당 없음

둘 중 하나면 그 이유를 "화면 확인 해당 없음 — <이유>"로 적는다. 제품 입력이 develop과 같거나, 사용자에게 보이는 동작(뷰어 화면 · CLI 출력)이 바뀌지 않았다. 제품 입력은 `sh tools/unit-test.sh --inputs`가 찍는 경로다.

```sh
# sh로 감싼다 — zsh는 $P를 단어로 나누지 않아 plugin/bin만 보고 "해당 없음"으로 잘못 건너뛴다
sh -c 'P="$(sh tools/unit-test.sh --inputs)"; test -n "$P" || exit 2; git diff --quiet "$(git merge-base origin/develop HEAD)" -- plugin/bin $P'
# 0 해당 없음 · 1 제품 입력이 바뀌었다 · 2 INPUTS를 못 읽었다 — 판정하지 않고 멈춘다
```

## 빌드하고 띄운다

이 워크트리를 `src/clients/cli/bin/prevue setup --offline`으로 빌드하고 그 `src/clients/cli/bin/prevue`를 쓴다 — 받아 둔 것만으로 소스에서 `build/plugin`에 굽고(`tools/bake-plugin.sh`, 뷰어까지 굽느라 `src/clients/viewer`의 `node_modules`가 있어야 한다) 툴체인을 채우고, Gradle을 띄울 JDK 21+(Metro)를 셸의 `JAVA_HOME`과 상관없이 스스로 찾는다. 뷰어 검사용 `fixtures/pearl` 서버는 `python3 tools/viewer-up.py`가 빌드 · 덤프 · 띄우기를 한 번에 하고 뷰어 URL을 낸다. 모자라다고 `prevue setup`을 권하면 새로 받는 일이다. CLI는 자기 체크아웃이 띄운 서버만 쓴다(status의 `root`) — 다른 체크아웃의 `src/clients/cli/bin/prevue`를 부르면 그 체크아웃의 서버와 코드로 그린다. 대상은 저장소 픽스처(`fixtures/pearl` · `fixtures/pearl-kmp` · `fixtures/pearl-demo`)다 — 그 밖의 대상은 `implement`의 멈춤 목록(대상 저장소의 Gradle)이다. 파일 인자가 없는 명령(`focus` · `touch` · `scroll` · `log` · `status` 등)은 대상 픽스처 디렉터리 안에서 친다 — 서버가 둘 이상 떠 있으면 워크트리 루트에서는 "Can't tell which repository"가 나고, `focus` · `type` · `scroll` · `log`는 오류가 권하는 `--project`를 옵션으로 받지 않는다.

- 픽스처 소스를 고쳐 봐야 하면 `.cache/spike/src/` 복사본을 `--watch`로 감시하고, 픽스처에 실험 산출물을 남기지 않는다.
- 같은 대상 체크아웃을 다른 워크트리의 서버가 이미 보고 있으면(`prevue status`의 `servers`) `--no-watch`로 띄우고 `reload`로 잰다. 산출물 디렉터리가 대상 경로마다 하나라 저장 한 번에 두 서버가 같은 PNG를 쓰다 깨진다 — 남의 세션 서버도 깨운다.

## 본다

**바뀐 보이는 동작은 계획에 적혔든 아니든 전부 직접 확인한다.**

- CLI는 그 `prevue` 명령의 응답 · 종료 코드 · PNG로 본다.
- 뷰어는 Chrome으로 본다 — `tests/viewer/*.mjs`처럼 CDP로 몰아 스크린샷 · DOM · 진행 중인 애니메이션(`getAnimations()`) · 모션 줄이기(`Emulation.setEmulatedMedia`)를 보고, 프레임 간격은 `tools/scroll-jank.mjs --headed --trace`, 크기 조절 끌기 시차는 `tools/resize-drag-lag.mjs`, 서버 안 N프레임 정착은 `tools/motion-probe.py`로 잰다. 계측 전에 바꾸려던 상태(그림 크기 · md5 · 트리)가 실제로 생겼는지 먼저 확인하고, 뷰어 계측 보고에는 화면 배율(`dpr`)을 싣는다. 모션은 `node tools/midframe.mjs <URL>`로 시작 · 중간 · 끝 프레임을 찍어 본다.
- 픽스처 시연 · 모션 diff는 리뷰 전에 단계마다 중간 프레임 캡처(`node tools/midframe.mjs <URL>` 또는 서버 스트림 `--stream`)를 `.cache/`에 저장하고, 확인 기록에 경로와 본 내용을 싣는다.
- Chrome 확장 도구(`mcp__claude-in-chrome__*`)가 있으면 그것으로 뷰어를 조작하고 봐도 된다.
- 확인마다 확인한 커밋과, 무엇을 해서 무엇을 봤는지 기록 파일에 적는다(그림은 `.cache/` 아래, 경로만). 그 뒤 커밋을 다시 보지 않았으면 그 이유도 적는다.

**"사람 확인 전"은 에이전트가 할 수 없는 것만**, 이유와 함께 남긴다 — 실제 화면에서 느끼는 부드러움처럼 찍거나 잴 수 없는 것.
