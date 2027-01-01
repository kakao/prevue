<!-- 생성물이다. dev-skills-src/implement/progress.md 를 고치고 tools/gen-agents.sh 로 만든다 -->
# 진행 기록과 재개

워크트리의 `agentdocs/implement/progress.md` 하나를 implement만 쓴다. 아래 명령은 저장소 루트에서 실행하며 파일·PR을 수정하지 않는다.
개발용 Node.js는 `.node-version`에 맞춘다. `sh tools/lint/node_version.sh`가 실패하면 안내한 경로를 PATH 앞에 둔 뒤 다시 실행한다.

- 새 작업이면 `node tools/implement_progress.mts --template`의 머리말로 시작한다. 기존 파일에 덮어쓰지 않는다. 한 줄에 한 필드를 유지한다.
- 시작·재개와 변경 반영 뒤에 `node tools/implement_progress.mts`를 실행한다. 기록과 로컬 Git만 읽는다. 외부 상태는 [submit](../submit/SKILL.md)의 `status`와 `wait`로 확인해 반영한다.

## 판정에 따라 실행하기

JSON의 `current_phase`와 `next_phase`가 다르면 `ready`가 참이다. `phase`는 구현 `implement`, 사용자 리뷰 `review`, 서밋 `submit`이다. 스킬 필드 `review`는 에이전트 코드 리뷰, `submit`은 PR 본문과 CI 반영 상태다.

| action | implement가 할 일 |
|---|---|
| `run` | `candidates` 중 하나를 고르고 해당 스킬을 `running`으로 적은 뒤 실행한다. `submit pr`은 `submit` 필드다. `submit merge`는 PR 반영 상태를 유지하고 본문에 머지 시도를 기록한다. |
| `transition` | `phase`를 `next_phase`로 바꾸고 다시 판정한다. |
| `wait` | 사용자 검토를 기다린다. 대기 프로세스와 대상을 본문에 남긴다. |
| `reconcile` | `reason`에 나온 중단·불일치·실패 원인을 아래 절차로 해소한다. |
| `stop` 또는 명령 오류 | 기록을 덮어쓰거나 전이하지 않고 원인을 보고한다. |

## 기록과 복원

**최초 기록** — 본문에 인계한 작업 이름, 기준 브랜치·merge-base, 합의와 성공 기준을 적는다. 기존 `agentdocs/implement/<브랜치>.md`가 있으면 실제 Git·PR과 대조해 확인된 결과만 옮긴다. 이전 파일은 보존한다. 다른 브랜치나 작업 기록을 재사용하지 않는다. 외부 작업 키는 공개 파일과 PR에 쓰지 않는다.

**결과** — 실행 전은 `pending`, 진행 중은 `running`, 근거를 확인한 성공은 `done`, 결함은 `failed`, 답이나 외부 조치가 필요하면 `blocked`다. 완료 기준과 근거가 빠졌으면 완료로 적지 않는다.

- 계획은 합의한 결정과 성공 기준, 코딩은 검증한 커밋·명령별 결과와 기준별 관찰을 본문에 남긴다. 그림은 `.cache/` 아래 경로만 적는다.
- 리뷰와 화면 확인은 실제 범위·SHA, 지적과 해소 결과, 물은 것과 답, 남은 위험을 적는다. 리뷰 분류기 제외·공용 스킬 부재는 `review: skipped`와 사유를 적고, 부재면 "독립 리뷰 없음"을 보고한다. 필요한 리뷰어를 띄울 수 없으면 `blocked`다.
- 화면 확인 해당 없음은 `screen: skipped`와 근거를 "확인한 것"으로 보낸다. 필요하지만 확인하지 못했으면 `screen: unverified`로 두고 항목·사유·수동 확인법을 PR과 사용자 보고에 싣는다. 결함이나 미결 질문을 생략으로 돌리지 않는다.

**PR과 승인** — 대상은 `<PR 번호>@develop@<전체 SHA>`, 미확정은 `none`이다. 열린 PR의 실제 대상은 `pr_target`, 필수 CI 통과 대상은 `ci_target`에 적는다. 본문과 CI 링크까지 현재 결과를 반영하면 `submit: done`이다. GitHub의 승인 대기 결과 5를 받았을 때만 그 대상을 `approved_target`에 적는다. 본문에 PR 링크와 실행·승인 근거를 남긴다. 재개할 때 저장된 승인만으로 머지하지 않는다.

**변경** — 수정 요청은 `coding`, 재합의는 추가로 `plan`을 `pending`으로 연다. 영향받은 성공 기준과 PR 반영은 다시 열고 승인은 지운다. 새 커밋이면 CI 대상도 지운다. 검증을 건너뛰려고 마지막 대조 커밋인 `head`만 바꾸지 않는다. 코딩 결과를 받을 때 직전 지적과 변경을 대조해 필요한 검증만 다시 연다.

- 한쪽 문에 닿지 않는 주석 삭제만 있으면 이전 리뷰와 화면 확인 SHA를 보존하고 다시 하지 않은 범위와 이유를 적는다.
- 화면 동작이 바뀌면 리뷰와 화면 확인을 다시 연다. 한쪽 문 변경과 스킬 의미 변경은 [리뷰 위임](tools/review.md)을 따른다.
- PR 대상이 바뀌면 이전 승인·CI를 지우고 PR 반영을 다시 연다. 본문이 낡았거나 CI가 실패하면 해당 결과와 승인을 무효화하고 [PR 처리](../submit/pr.md)를 따른다. 승인 철회는 승인 대상을 지운다.

**중단** — 실행 중인 프로세스·산출물·Git·PR을 먼저 대조한다. 살아 있는 검증·리뷰·대기는 기다리고, 완료된 푸시·본문 갱신 등은 근거를 복원한다. 미커밋 변경은 출처와 영향을 확인해 코딩을 다시 연다. 실패·차단은 원인을 파악하고 수정 목록이나 답을 확보한 뒤 해당 스킬을 `pending`으로 돌린다. 수정이 필요하면 코딩도 다시 연다. 머지 시도 중 끊겼으면 실제 PR 상태부터 조회한다. 정리 항목도 완료할 때마다 기록한다.
