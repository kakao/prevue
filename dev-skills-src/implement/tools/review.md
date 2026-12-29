# 리뷰 맡기기

리뷰 범위를 `<merge-base SHA>..<끝 커밋>`으로 정하고, 워크트리 루트에서 분류기로 등급을 골라 그 등급의 리뷰어(`reviewer-medium` · `reviewer-high` · `reviewer-xhigh`)에게 맡긴다. 리뷰어는 `review` 스킬과 리뷰 규약 `dev-skills-src/review.md`로 판정한다.

```sh
<!-- only:claude -->
test -f ~/.claude/skills/review/scripts/review_tier.py    # 실패하면 review 스킬이 없다 — 건너뛴다
python3 ~/.claude/skills/review/scripts/review_tier.py --range <merge-base SHA>..<끝 커밋> --config dev-skills-src/review.md [--recheck]
<!-- /only -->
<!-- only:codex -->
test -f ~/.codex/skills/review/scripts/review_tier.py     # 실패하면 review 스킬이 없다 — 건너뛴다
python3 ~/.codex/skills/review/scripts/review_tier.py --range <merge-base SHA>..<끝 커밋> --config dev-skills-src/review.md [--recheck]
<!-- /only -->
<!-- only:agy -->
test -f ~/.gemini/antigravity-cli/skills/review/scripts/review_tier.py
python3 ~/.gemini/antigravity-cli/skills/review/scripts/review_tier.py --range <merge-base SHA>..<끝 커밋> --config dev-skills-src/review.md [--recheck]
<!-- /only -->
```

- `test -f`가 실패하면 `review` 스킬이 없는 환경이다 — 건너뛰고 "독립 리뷰 없음"을 적는다. 있는데 리뷰어를 띄울 수 없을 때 자기 diff를 다시 읽는 것으로 리뷰를 대신하지 않는다.
- 출력 첫 줄이 등급이고 나머지가 근거다. `skip`이면 띄우지 않는다. 종료 코드 2면 `high`로 띄우고 stderr를 넘긴다. 수정 확인이면 `--recheck`를 붙인다.
- 수정 확인을 맡기지 않는 수정(아래 "고칠 것")이면 분류기도 돌리지 않는다 — 분류기는 `--recheck`면 문서만 바뀌어도 늘 medium을 낸다. 이 저장소는 분류기의 이 설계를 뜻이 바뀌지 않는 수정에 한해 판단으로 바꿨다.

<!-- only:claude -->
`Agent(subagent_type: "reviewer-<등급>")`로 띄운다.
<!-- /only -->
<!-- only:codex -->
리뷰어 정의는 `~/.codex/agents/reviewer-<등급>.toml`이다.

- 커스텀 에이전트 이름을 지정할 수 있으면 그 리뷰어로 띄운다.
- 일반 협업 도구만 있으면 그 TOML의 `developer_instructions`를 위임 프롬프트 앞에 넣고 `fork_turns: "none"`과 그 TOML의 `model` · `model_reasoning_effort` 값으로 띄운다 — 등급 이름은 effort 값이 아니다.
- 그 모델 · effort를 지원하지 않으면 지원되는 가장 가까운 값으로 띄우고, 요청 값과 실제 값을 PR 본문의 "꼭 봐 주세요"에 적는다. 적용 절은 원래 등급의 지시 그대로 둔다.
- 협업 도구 자체가 없으면 멈추고 독립 리뷰를 못 했다고 보고한다.
<!-- /only -->
<!-- only:agy -->
하네스 플러그인에 등록된 `reviewer-<등급>`을 이름으로 지정해 서브에이전트에 맡긴다. 세 등급은 메인 모델을 상속하고, 리뷰에서 적용할 절은 각 리뷰어 정의가 정한다.
<!-- /only -->

리뷰어에게는 리뷰 규약 · 코딩 표준(`dev-skills-src/coding.md`)의 경로, 기준(`origin/develop`과의 merge-base) · 끝 커밋 SHA, 분류기의 근거, 계획과 성공 기준, 지금까지의 확인 기록을 넘긴다. 린트 결과는 넘기지 않는다. 수정을 확인받는 경우라면 직전 리뷰 결과(화면 확인 결함이나 CI 실패 요지면 그것)와 수정 기준 커밋도 넘긴다.

**반환** — 등급과 근거, 실제 검토 범위와 끝 커밋, 고칠 것·물을 것·머지 위험 줄·diff만으로 확정하지 못한 위험을 넘긴다. 생략이면 그 사유를 넘긴다. 리뷰어가 직접 수정하거나 진행 기록을 쓰지 않는다.

## 고칠 것

수정 확인은 지적을 고치기 전 커밋부터 수정 끝 커밋까지 맡긴다. 주석·공백·뜻이 그대로인 표현과 오타만 고쳤으면 다시 맡기지 않아도 된다. 한쪽 문 경로이거나 스킬·지침 본문의 뜻이 바뀌면 문구 수정도 맡긴다. 분류기 제외나 공용 스킬 부재에 따른 생략은 위 규칙대로 한다.

첫 리뷰 뒤에도 작업 diff에서 `dev-skills-src/review.md`의 한쪽 문 신호에 닿는 커밋은 모두 검토 범위에 넣는다. develop 병합 커밋은 충돌을 풀며 고친 줄만 본다. 여러 번 수정했으면 중간의 미검토 변경을 빠뜨리지 않는다.
