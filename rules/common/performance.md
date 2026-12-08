# Performance Optimization

## Model Selection Strategy

> 현재 모델 지정·가용성은 [`model-status.md`](../model-status.md)가 SSOT — 본 §는 티어 원칙만 담는다. 모델 버전·가용성 변동 시 status 파일만 갱신한다.

**경량 워커 티어** (비용 최소, 빈번 호출):
- Lightweight agents with frequent invocation
- Pair programming and code generation
- Worker agents in multi-agent systems

**표준 티어** (주 개발):
- Main development work
- Orchestrating multi-agent workflows
- Complex coding tasks

**심층 추론 티어** (최상위 모델):
- Complex architectural decisions
- Maximum reasoning requirements
- Research and analysis tasks

**필수 심층 추론 태스크** (메인 모델과 무관하게 서브에이전트에 심층 추론 티어 모델 명시 강제 — 현재 모델명·fallback은 model-status.md 참조):
- Plan Mode / `/plan` / `/prp-plan` 실행 시 Plan 에이전트
- `ecc:architect`, `ecc:planner` 에이전트
- 상세 설계 문서 작성 (설계 검토, 아키텍처 결정)
- `/santa-loop`, `/ecc:council` 등 다중 관점 분석
- santa-method 라운드 리뷰어·리뷰 에이전트의 모델 지정은 [model-status.md](../model-status.md) §세션 유형별 지정이 정본 (2026-08-09 감사 D5b — 이중 지정 해소)

**`/ecc:council` ↔ `/ecc:santa-method` 구분** (2026-08-17 스킬 감사 — 두 감사가 서로 모른 채 같은 기준에 도달했다):

> **"무엇을 고를지 모른다" = `/ecc:council`** · **"고른 것이 맞는지 모른다" = `/ecc:santa-method`**

- `/ecc:council` — 선택지가 여럿인 결정 국면. 산출물은 합의점·최강 반대의견·권고안이며 **합격·불합격 판정이 없다.** 기본 1라운드. ★**종합(Architect) 단계에서 세 목소리에 없던 사실 주장을 넣을 때는 `파일:행` 좌표를 붙이고, 없으면 「확인 안 됨」으로 적는다** (2026-10-26 PO 결재 · C-65③ⓑ — sedomain Issue #2609 종합본이 없는 자리를 권고했고 santa 라운드 1이 잡았다)
- `/ecc:santa-method` — 산출물이 이미 있고 그것이 맞는지 판정. **리뷰어 2인이 모두 통과해야 하는 게이트** + 불합격 시 수정 루프

**두 단계는 겹치지 않으므로 하나를 빼서 아끼려 하지 않는다.** 호출당 서브에이전트 수는 [model-status.md](../model-status.md) §상속 규칙의 표를 본다 — **두 스킬 모두 모델을 낮추는 인자가 없어**, 상위 모델을 피해야 하면 호출자가 Agent 호출마다 직접 지정한다.

## Context Window Management

Avoid last 20% of context window for:
- Large-scale refactoring
- Feature implementation spanning multiple files
- Debugging complex interactions

Lower context sensitivity tasks:
- Single-file edits
- Independent utility creation
- Documentation updates
- Simple bug fixes

## Extended Thinking + Plan Mode

Extended thinking 토글·budget 설정은 Claude Code 버전에 따라 바뀐다 — 현재 방법은 `/config`와 공식 문서로 확인한다 (2026-08-09 감사: 검증 수단 없는 수치·키바인딩 서술 제거).

복잡한 작업은 **Plan Mode**로 구조화하고, 다중 관점 검토가 필요하면 `/ecc:council`·`ecc:santa-method` 스킬을 쓴다.

## Proactive Context Compaction

Manually `/compact` at logical boundaries rather than waiting for auto-compaction mid-task:
- After exploration before execution begins
- After completing a milestone before starting the next
- Before a major context shift (e.g., switching from planning to implementation)

Rationale: Auto-compaction triggers mid-task and loses in-flight context that cannot be recovered from the summary.

**예외 — 메인 조율·PMO 세션에는 적용하지 않는다** (2026-08-11 정합 정정): [`model-status.md`](../model-status.md) §세션 유형별 지정이 그 세션들에 1M 컨텍스트를 배정한 근거가 "품질 변수는 추론 깊이가 아니라 **컨텍스트 폭** — 중간 압축으로 사실이 잘리면 오보고가 난다"이다. 다수 세션 보고를 흡수·교차 검증하는 세션은 압축이 곧 검증 근거의 소실이므로 **먼저 압축을 권하지 않는다.** 압축 여부는 사용자가 판단한다. 두 규칙이 서로를 모른 채 반대 방향을 지시하던 것을 해소한 조항이다.

## Build Troubleshooting

If build fails:
1. Use **ecc:build-error-resolver** agent
2. Analyze error messages
3. Fix incrementally
4. Verify after each fix
