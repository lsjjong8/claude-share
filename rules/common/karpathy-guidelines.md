# Karpathy Guidelines

> **최우선 행동 원칙 — 충돌 시 본 4가지 원칙이 다른 모든 `common/*` 룰보다 우선 적용된다.**
> Source: [Andrej Karpathy's observations on LLM coding pitfalls](https://x.com/karpathy/status/2015883857489522876)
> **Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.
> ⚠️ **"trivial"은 자유 판단이 아니다** — 판단 기준의 정본은 [`development-workflow.md`](./development-workflow.md) §3.4 경량 경로: **diff 20줄 이하 + 비보안 파일 + 동작 변경 없음** 3조건을 **모두** 충족할 때만 게이트를 줄인다. 조건이 모호하면 정규 경로를 따른다.
>
> **sedomain 관계 정정 (2026-08-29 G3)**: sedomain `.claude/rules/coding-guidelines.md`는 ~~사본~~ **자체 정본이며 동기화 의무가 없다** — 그 파일 머리가 스스로 *"사본 아님"*을 선언하고, 저장소 정본 원칙(팀원·클라우드 세션은 글로벌을 못 읽으므로 프로젝트 파일이 그 저장소의 정본이어야 한다)과 그쪽이 맞다. 종전 문언("본 파일을 고치면 사본도 함께 고친다")은 두 파일이 서로 반대로 정의하던 것을 글로벌 쪽이 양보해 해소했다.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

## 관련 룰 (deeper layers)

본 4원칙이 진입점이며, 구체적 패턴은 다음 룰에서 다룬다:

- **Tradeoff("trivial tasks, use judgment")** — [`development-workflow.md`](./development-workflow.md) §3.4 경량 경로가 판단 기준의 정본 (3조건 AND)
- **§1 Think Before Coding** — [`decision-check.md`](./decision-check.md) (모호 영역 발견 시 AskUserQuestion 강제 gate)
- **§2 Simplicity First** — [`coding-style.md`](./coding-style.md) (네이밍/파일 조직/에러 핸들링 등 구체)
- **§3 Surgical Changes** — [`coding-style.md`](./coding-style.md) § Multi-Doc Refactors
- **§4 Goal-Driven Execution** — [`testing.md`](./testing.md) § TDD, [`development-workflow.md`](./development-workflow.md) § 2 Verification Strategy
