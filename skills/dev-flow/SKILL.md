---
name: dev-flow
description: Three-tier development workflow selector — Standard, Fast, Complex flows with step-by-step slash commands. Use to determine which flow fits the current task. /to-handoff에서 handed-off oneliner를 받으면 자동 진입.
argument-hint: [handed-off oneliner from /to-handoff session] (선택 — 미지정 시 사용자/AI 협의 진입)
origin: local
---

# Dev Flow

작업 규모에 따라 세 가지 플로우 중 하나를 선택한다.

## Entry Point — handed-off prompt 인지 (신규, /to-handoff 짝)

`$ARGUMENTS`가 다음 패턴을 포함하면 handed-off mode 자동 진입:

- `state.json: .claude/handoff/<id>.state.json` 참조
- `baseline_sha=<sha>` 표기
- `PRD SSOT: <location>` 명시
- Branch `feature/...` 명시

handed-off mode 자동 처리:

1. **PRD/plan SSOT Read 의무** — handed-off oneliner의 PRD 위치 Read
2. **Step 0a `/iterative-retrieval` 강제** — baseline_sha..HEAD delta surface (재검증)
3. **prp-prd/prp-plan skip** (설계 선행)
4. **council + santa-method 재검증 필수** — diff-based partial (전체 재실행 X, baseline_sha 기준)
5. **Flow 자동 선택** — UI 변경 + 다수 파일 = Complex / 그 외 = Standard / docs only = Fast
6. **MEMORY.md / phase_log write 금지** — state.json `pending_memory_writes` buffer 활용 (`/from-feature`가 batch flush)
7. **Copilot 리뷰 신청 크로스 체크** — state.json에 `pr_url`이 있으면(이미 PR이 생성된 재개 세션) `/from-feature` Step 4.2 절차(확인 → 판정 → 필요 시 신청 → 검증)를 실행해 누락을 보완한다. **확인 쿼리·판정 기준을 포함한 절차 전체의 SSOT는 from-feature Step 4.2 — 여기에 복제하지 않는다.**

설계 background는 메모리 `project_meta_skill_design.md`.

## 설계 선행 시나리오 (중요)

설계 산출물(`prp-prd`, `prp-plan`)은 **다른 세션에서 이미 완료**되어 핸드오프된 경우가 많다.
이때 본 세션은 **구현 + 검증 단계만 수행**하며, 설계 단계는 **선택(skip 가능)** 처리한다.

단, 설계 산출물이 이미 있어도 **`/iterative-retrieval` + `/council` + `/santa-method`로 설계안 재검증은 Standard/Complex에서 항상 수행**한다
(선행 산출물이라도 본 세션 맥락에서 검증 — 인계 누락·assumption drift·범위 변경 차단).

> **santa-method 스킬의 제외 조항에도 불구하고 적용한다** (2026-08-17 스킬 감사). 그 스킬 정의는 내부 초안에 쓰지 말라고 명시하지만, 본 chain의 설계 산출물은 **구현이 그 위에 얹히는 확정 입력**이라 초안이 아니다. 두 문서가 반대를 지시하고 있어 근거를 여기 남긴다.
>
> **라운드 상한(3)을 넘길 때** — 스킬 의사코드는 3회차에서 **수정 → 재리뷰 → 곧바로 에스컬레이션**이라 **마지막 수정분이 게이트를 한 번도 통과하지 않는다.** 초과 속행 여부는 사람이 정하되, 속행하면 ①**직전 수정분부터 다시 리뷰**하고 ②라운드 수와 미해결 항목을 **산출물에 적는다**(세션 안에만 두면 유실된다).
>
> **설계 문서용 루브릭이 스킬에 없다**(확장은 마케팅·코드·규제 3종뿐). 최소한 둘을 리뷰어 프롬프트에 넣는다 — ①**문서 안 참조가 유효한가**(단계·절 번호는 재배열하면 깨진다. 2026-08-17에 두 번 반복돼 이름표 참조 규약을 도입했다) ②**같은 값이 두 곳에 적혀 있지 않은가**. 스킬의 내부 정합 기준은 "주장끼리의 모순"만 보므로 이 둘은 걸리지 않는다.

설계 단계 처리 매트릭스:

| 상황 | prp-prd | prp-plan | iterative-retrieval | council + santa-method |
|------|:-------:|:--------:|:-------------------:|:----------------------:|
| 설계 미선행 (이 세션에서 작성) | 필수 (UI 있는 기능) | 필수 | 필수 | 필수 |
| 설계 선행 (다른 세션 핸드오프) | skip | skip | **필수 (재검증)** | **필수 (재검증)** |
| Fast Flow (소규모 수정) | skip | 선택 | 선택 | skip |

## 세션 타이틀 프리픽스 (관례 기반, MD 지시문만)

처리 담당 이슈 번호를 알 수 있으면(handoff state.json `issue` 필드, branch 명 `feature/<N>-...` 패턴, 또는 사용자가 첫 prompt에서 직접 명시), 본 세션 첫 실질 응답 최상단에 `[Issue #N]` 대괄호 프리픽스를 붙인다. 이슈 없는 작업은 `[작업 영역 slug]`로 대체.

- 정본: 메모리 `feedback_conversation_title_prefix.md` — 관례 배경·예시·예외 전부 거기 있음.
- **PR 번호는 이 관례로 다루지 않는다** — `/from-feature`가 PR 생성 후 SessionStart 훅(`session-title-sync.js`)으로 확정 반영. 이슈=MD 관례 / PR=훅, 두 경로가 다른 이유는 같은 메모리 §"향후 개선" 참조.
- 자동 타이틀 생성기가 이 프리픽스를 실제로 반영하는지는 미검증(soft convention) — 반영 안 되는 걸 확인하면 이슈 쪽도 훅 기반으로 격상 검토.

## 플로우 선택 기준

| 신호 | 플로우 |
|------|--------|
| 버그 수정, 소규모 기능 수정 | ⚡ Fast |
| 일반 기능 추가, 대부분의 작업 | 🚀 Standard |
| 아키텍처 변경, 대형 기능, 설계 불확실성 높음 | 🧠 Complex |

## 병렬화 가능 영역 (sub-session 내부)

dev-flow 진행 시 다음 단계는 **단일 message 내 multiple tool call**로 병렬 처리한다 — 토큰·시간 비용 절감.

| 영역 | 병렬 단위 | 도구 |
| --- | --- | --- |
| iterative-retrieval Cycle 내부 | 독립 영역 grep/read 다수 | `Read` + `Grep` 다중 호출 단일 message |
| council 4 voice | 4 voice 동시 spawn | `Agent` 4 호출 단일 message (subagent_type=general-purpose) |
| santa 2 reviewer | 2 reviewer 독립 spawn | `Agent` 2 호출 단일 message |
| 다중 파일 Edit (독립 파일) | independent files 동시 | `Edit` 다중 호출 단일 message |
| code-review + security-review | read-only 2 reviewer | `Agent` 2 호출 단일 message |
| 정찰 (read-only research) | 다중 영역 동시 | `Agent` subagent_type=Explore 다수 또는 `Grep`/`Read` 다중 |
| long-running build/test (회피) | sequential 권장 | `Bash run_in_background` 활용 |

★`Agent`를 띄우는 위 줄들은 프롬프트에 금지 3줄(데스크톱 프로그램 자동 실행 · 보안 확인 창 우회 · 남의 프로세스 종료)을 넣는다 — 2026-10-26 PO 결재 6-c, 문언 정본 `~/.claude/rules/post-workflow.md` §분리 실행 2 ⓓ.

**병렬 회피 영역**:

- TDD red→green (test 먼저 RED → impl GREEN, 의존성)
- build → test (build 산출물 의존)
- 동일 파일 동시 Edit (충돌)
- 직렬 commit (각 commit은 이전 commit 결과 반영)

**관련 외부 스킬** (worktree 병렬 + multi-agent 패턴):

- `claude-devfleet` (ECC) — multi-agent + isolated worktree 자동 배치
- `dmux-workflows` (ECC) — multi-agent 워크플로
- `multi-execute` / `multi-plan` (사용자 자작) — multi-model collaborative

본 dev-flow 내부에서는 multi-tool-call 패턴이 1차. 4+ 트랙 정기 운영 시 `claude-devfleet`로 격상 (잔여 trigger T-Parallelize 정합 — memory `project_meta_skill_design`).

---

## 🚀 Standard Flow — 대부분 프로젝트용

가장 밸런스 좋음. 일반 기능 개발의 기본 플로우.

| Step | 커맨드 | 비고 |
|:----:|--------|------|
| 1 | `/ecc:prp-prd` | **선택** — 설계 미선행 시 작성. **⚠️ UI 있는 기능은 필수** (skip 금지) |
| 2 | `/ecc:prp-plan` | **선택** — 설계 미선행 시 plan.md 생성. 선행 핸드오프 시 skip |
| 3 | `/council` | **필수** — 다각도 설계 검토 (선행 산출물도 재검증) |
| 4 | `/santa-method` | **필수** — Generator-Evaluator dual review로 설계안 수렴 |
| 5 | `/ecc:prp-implement` | ⭐ 핵심 구현 |
| 6 | `/tdd` | 테스트 작성/실행 |
| 7 | `/ecc:code-review` | 구현 검토 |
| 8 | `/ecc:refactor-clean` | dead code 정리 |
| 9 | `/ecc:security-review` | 보안 검토 |
| 10 | commit & push | 한글 메시지, 기능별 그룹화. PR 단계(생성·Copilot 리뷰 신청·ready)는 /from-feature 담당 — **에이전트는 draft 해제 행위 일체(gh pr ready·REST·GraphQL 경유 포함)를 실행하지 않는다**(ready = 사실상 머지 승인, sedomain §12.1) |
| 11 | **압축 핸드오프 출력** | 📋 아래 "압축 핸드오프 양식" 채워서 채팅 출력 (10줄 내외) — 풀 리포트는 `/post-workflow` Step 0 가 `memory/phase_log.md` 에 영속화 |

---

## ⚡ Fast Flow — 작은 기능 수정

속도 우선. PRD·설계 없이 바로 구현.

| Step | 커맨드 | 비고 |
|:----:|--------|------|
| 1 | `/ecc:prp-plan` | 간단한 계획 |
| 2 | `/ecc:prp-implement` | ⭐ 핵심 구현 |
| 3 | `/tdd` | 테스트 확인 |
| 4 | commit | 빠른 커밋 |
| 5 | **압축 핸드오프 출력** (선택) | 📋 멀티세션 맥락이면 압축 양식 출력, 단독 수정이면 생략. 풀 리포트 영속화는 `/post-workflow` 에 위임 |

---

## 🧠 Complex Flow — 대형 기능 / 아키텍처 변경

설계 불확실성이 높거나 다수 파일에 영향을 미칠 때.

| Step | 커맨드 | 비고 |
|:----:|--------|------|
| 0 | `/iterative-retrieval` | 외부 문서·코드베이스 반복 탐색 |
| 1 | `/ecc:prp-prd` | **선택** — 설계 미선행 시 작성 (UI 기대결과 + 변경 범위 명시). **⚠️ UI 있는 기능은 필수** (skip 금지) |
| 2 | `/ecc:prp-plan` | **선택** — 설계 미선행 시 plan.md 생성. 선행 핸드오프 시 skip |
| 3 | `/council` | **필수** — 다각도 설계 검토 (4관점, 선행 산출물도 재검증) |
| 4 | `/santa-method` | **필수** — Generator-Evaluator adversarial dual review 수렴 |
| 5 | `/ecc:prp-implement` | ⭐ 핵심 구현 |
| 6 | `/tdd` | 테스트 작성/실행 |
| 7 | `/ai-regression-testing` | AI 기반 회귀 테스트 |
| 8 | `/ecc:code-review` | 구현 검토 |
| 9 | `/ecc:security-review` | 보안 검토 |
| 10 | commit & push | 한글 메시지, 기능별 그룹화. PR 단계(생성·Copilot 리뷰 신청·ready)는 /from-feature 담당 — **에이전트는 draft 해제 행위 일체(gh pr ready·REST·GraphQL 경유 포함)를 실행하지 않는다**(ready = 사실상 머지 승인, sedomain §12.1) |
| 11 | **완료 리포트 생성** | 📋 아래 "완료 리포트 템플릿" 채워서 출력 — 계획 세션이 받아갈 수 있도록 |

---

## 압축 핸드오프 양식 (채팅 출력용 — 10줄 내외)

Standard/Complex/Fast 플로우 마지막 Step에서 **이 압축본만** 채팅에 출력한다.
풀 리포트(검증 체크박스, grep 결과, 라인 수 표 등)는 `/post-workflow` Step 0 가 `memory/phase_log.md` 에 영속화한다 — **채팅에 풀 리포트 출력 금지**.

### 압축 양식

```markdown
**Phase {N} 완료** (→ 다음 세션 핸드오프)
- 커밋: {SHA1} {SHA2} (push: {branch} → origin/{branch})
- 테스트: N passed / M failed (baseline {유지/개선/악화})
- 라인 변화: {file} {before}→{after} (없으면 생략)
- 검증: tsc/test/build/code-review{/security-review} ✅
- Copilot 리뷰: {신청됨 (PR #N) / 생략 — <사유 1줄> / PR 미생성}
- 관찰: {1줄, 없으면 생략}
- 다음 단계: {1줄}
- 📋 풀 리포트: `memory/phase_log.md` (다음 세션 필요시 Read)
```

Copilot 리뷰 줄은 크로스 체크 표식 — 다음 세션(handed-off mode 7번)이 이 줄과 무관하게 GitHub를 재확인하므로 기재 누락이 신청 누락으로 이어지지는 않는다.

### 사용자 수동 핸드오프

다음 세션으로 옮길 때 위 압축본 자체를 복사해 붙여넣으면 충분.
풀 컨텍스트가 필요하면 다음 세션에 "memory/phase_log.md 읽어줘" 한 줄 추가.

### 풀 양식 (post-workflow 가 메모리에 영속화 — 참고용)

`/post-workflow` Step 0 가 다음 양식을 `memory/phase_log.md` 최상단에 prepend한다.
사용자/다음 세션이 직접 작성할 일은 없음 — 양식은 **참고용**:

```markdown
# Phase {N} — {YYYY-MM-DD}

## 커밋
- {SHA1} — {한글 제목 1}
- {SHA2} — {한글 제목 2}
- 푸시: {branch} → origin/{branch}

## 변경 요약
| 파일 | 변경 | 라인 (전 → 후) |
|------|------|----------------|
| src/X.ts | +N / -M | 493 → {N} |

## 테스트
- 신규 GREEN: N건
- baseline: N failed ({유지/개선/악화} 사유)
- 최종: N passed / N failed / N total

## 검증 통과
- [x] tsc --noEmit
- [x] pnpm test
- [x] pnpm build
- [x] code-reviewer — verdict
- [x] security-reviewer — verdict (해당 시)

## 선행 grep 결과 (있는 경우)
- 항목 1: {결과 한 줄}

## 관찰
- {라인 수 목표 도달/초과/기술부채}
- {예상 밖 호출자 / 후속 Phase 이관}
- {새 스킬·패턴 — /learn-eval 반영 여부}

## Blocker
- 없으면 "없음"

## 권장 다음 단계
- {1-2줄}
```

### 작성 팁

- **SHA**: `git log --oneline -N` (push 전이면 push 후 갱신)
- **라인 수**: 핸드오프 목표 기준일 때 `wc -l` 결과 명시
- **UI 없는 리팩터링**: "Screenshot/UX 변화 없음" 1줄
- **baseline failure**: 숨기지 않는다 — 개선/악화/무변 중 하나 명시
- **날짜**: ISO 8601 (`YYYY-MM-DD`), 상대 표현 금지

---

## 공통 옵션 (필요 시 어느 플로우에나 삽입)

| 상황 | 커맨드 |
|------|--------|
| 설계 문서 간 일관성 검증 | `/cross-doc-consistency-audit` |
| code-review MEDIUM+ 이슈 → 실패 테스트 변환 | `/review-feedback-as-red-test` |
| UI 컴포넌트 일관성 감사 | `/ecc:design-system` |
| 큰 아키텍처 결정 압축 정리 | `/strategic-compact` |
| 세션 마무리 지침 자동 관리 + Phase 풀 리포트 메모리 영속화 | `/post-workflow` |
| sub-session 산출 후 이슈 영속 양식 (코멘트 통일 + body 정정 예외 e1·e2 + PRD 내부 문서 명시) | `[[feedback_subsession_design_artifact_persist_via_comment]]` |

---

## 프로젝트별 커밋 규칙 (sedomain-ex-system-modeler)

- **커밋 제외**: `data/test_data/system/**` (테스트 데이터)
- **커밋 포함**: `data/test_data/SEdomainDev/**` (설계 문서)
- 다른 세션과 동시 개발 가능 — 우리 세션 파일만 커밋
- 파일 삭제는 경로 불문 사용자 컨펌 필수

---

## 변경 이력

| 날짜 | 변경 | 사유 |
|------|------|------|
| 2026-08-08 | Entry Point handed-off 7번(Copilot 신청 크로스 체크) + Standard/Complex Step 10 비고 권한 경계 + 압축 핸드오프 양식 "Copilot 리뷰" 줄 신설 | /from-feature 개정(Copilot 리뷰 자동 신청, Step 4.2)과 짝 — R2 크로스 체크. 절차 SSOT는 from-feature Step 4.2. PMO 하네스 감사 승인(2026-08-07) + 산출물 `.claude/handoff/dev-flow-from-feature-copilot-revision.md` |
