---
name: list-up
description: 활성 todo + 모니터링 트랙을 결정된 출력 양식으로 정렬해서 보여주는 skill. 매 turn 반복 작성하는 "리스트업" 패턴을 deterministic 출력으로 대체. 핵심 가치 = 호출 편의가 아닌 **출력 일관성·재현성**. Read-only — TodoWrite/이슈/메모리 mutation 없음. 사용자가 "리스트업" 키워드 사용 시 또는 `/list-up` 명시 호출 시 진입.
---

# list-up

매 turn 반복되는 "리스트업 후 idle" 패턴을 결정된 출력 양식으로 대체한다.

## 핵심 가치 (Honest Value)

호출 편의가 아니라 **출력 일관성·재현성**이 본 skill의 가치. "리스트업해줘" 한국어 자연 요청이 `/list-up` 호출보다 가벼우나, skill 활성 시 출력 양식이 결정적으로 동일하다는 점이 차별점. 본 skill은 사용자가 자연어 "리스트업" 요청을 보내도 동일하게 발동한다.

## Consistency Contract (D-2)

본 skill은 두 종류의 일관성을 **분리** 선언한다:

- **출력 스키마 일관성 (고정)** — Tier 분류 표 + 병렬 그룹 + Phase 일정 표 + 모니터링 + Side track의 형식은 모든 호출에서 동일
- **Source 카탈로그 일관성 (프로젝트 override)** — 어떤 source를 읽을지는 프로젝트별로 다를 수 있음. 활성 조건을 만족하는 source만 읽는다 (개수는 프로젝트마다 다르므로 여기 적지 않는다 — 아래 §Source 카탈로그의 표가 정본)

스키마 일관성은 깨지지 않으며, source 카탈로그 차이는 출력 표의 "내용"에 반영되되 "구조"는 동일하다.

## 입력 처리 (D-1)

| 형식 | 해석 |
|---|---|
| `/list-up` | default — `--brief` 동작 (Tier 1 활성 todo + 모니터링) |
| `/list-up --full` | 모든 source + Phase 일정 표 + Side track 포함 |
| "리스트업" / "리스트업 후 idle" 자연어 | default 동작 + idle 종결 문구 자동 포함 |

옵션 인자는 `--full` 단일만 제공. `--brief` 기본값으로 승격, `--idle-return` 자동 종결 제거(자연어 호출 시만 ON), `--deep`(Phase 2) 삭제.

## Source 카탈로그 (프로젝트 override)

### Default Sources (Tier 1·2·3 분류)

| Tier | Source | 활성 조건 |
|---|---|---|
| Tier 1 SSOT | TodoWrite (세션 todos) | 항상 |
| **Tier 1 SSOT** | ★**세션 간 우편함 — 두 층을 모두 본다.** ①`pmo/mailbox/<프로젝트키>/` — **밖에서 나에게 오는 것** ②`<자기 프로젝트>/.claude/handoff/inbox/` — 프로젝트 안. `_read/`로 옮겨지지 않고 **남아 있는 파일이 곧 미처리**다 | 디렉터리 존재 |
| Tier 2 파생 | MEMORY.md (메모리 인덱스) | 자동 로드 |
| Tier 2 파생 | `.claude/handoff/current-main.md` (현 메인 세션 세대·갱신일) | 파일 존재 |
| Tier 3 safety net | `gh issue list --state open --json number,title,labels,milestone,assignees,state` | **GitHub 원격이 있고 이슈를 그 저장소에서 관리할 때만.** 원격이 없거나 이슈가 다른 트랙 소관이면 건너뛴다 |
| Tier 3 safety net | `gh issue list --state closed --limit 10 --json number,title,closedAt,state` | 위와 같음 (상태 변화 감지용) |

**우편함 건수를 세기 전에 폴더 실존을 먼저 확인한다** (2026-09-06 sedomain #17 회부 → PMO 채택): `[ -d pmo/mailbox/<키> ] || echo "경로 부재"` 를 건수 명령 앞에 둔다. `ls <없는 폴더>/*.md | wc -l`은 0을 내므로 **없는 폴더와 빈 폴더가 구별되지 않는다** — 실증: 인계 파일이 `mailbox/sedomain/`(없음, 실제 `sedomain-main/`)로 적었고 다음 세대가 같은 경로를 재측정해 「0 일치」로 대조를 통과시켰다. 그 시점 실제 폴더에 미처리 6건이 있었다. 폴더 키는 `ls pmo/mailbox/`로 실물에서 고른다.

**우편함을 읽을 때 — 워크트리가 아니라 주 작업트리 것을 본다.** `.claude/`는 대개 git 미추적이라 워크트리에는 폴더가 생기지 않는다. 각 세션이 자기 워크트리 것을 보면 우편함이 워크트리 수만큼 갈라져 미처리 판별이 불가능해진다. 주 작업트리 경로는 `git worktree list`의 **첫 줄**이다.

> ★**2026-08-30 정정 — 1층을 "PMO 세션만"으로 적어 두었다가 실제로 우편물을 놓쳤다.** 종전 문구는 *"자기 프로젝트 `.claude/handoff/inbox/`. **PMO 세션은** `pmo/mailbox/<프로젝트키>/`도 함께"*였다. 그런데 **`pmo/mailbox/<프로젝트키>/`는 그 프로젝트에게 오는 우편함**이다 — 폴더 이름이 곧 수신자다(pmo-governance §세션 간 우편함). 프로젝트 세션이 안 보면 **아무도 안 본다.**
>
> 실증(2026-08-30, question-bank): `/list-up`이 2층만 훑어 **2026-08-28자 회신을 이틀 놓쳤다.** 그 안에 미결 항목 하나(O18)의 답 전부와, 이 세션이 학습지에 적어 둔 경고 문구가 **뜻이 반대라는 지적**이 들어 있었다. 우연히 다른 일로 폴더를 열어 발견했다.
>
> **2026-08-17 추가 근거**: 우편함 규약은 2026-08-12에 생겼는데 이 카탈로그는 2026-05 시점에 멈춰 있어 **미처리 판별의 핵심 소스가 빠져 있었다.** 세대 교체 절차(`pmo-governance.md`)가 이 스킬로 미처리를 독립 재구성하도록 정하고 있어, 빠진 채로는 그 절차의 근거가 성립하지 않는다. 그동안 인계가 멀쩡했던 것은 스킬이 아니라 **호출 칩이 파일 경로를 손으로 적어 준 덕**이며, 칩을 쓰지 않는 호출에는 그 보정이 없다.

### Opt-in Sources (`--full` 시 추가)

| Tier | Source | 활성 조건 |
|---|---|---|
| Tier 2 파생 | `project_active_plans_index_*.md` (활성 plan 인덱스) | 메모리에 인덱스 존재 |
| Tier 2 파생 | `project_workshop_*.md §Pending tasks` (deadline-aware) | 워크숍 임박 시 |
| Tier 2 파생 | improve-codebase-architecture 도출안 (`project_iso_arch_audit_triggers.md` + 최근 `improve-codebase-architecture` 호출 산출물 메모리) | 메모리에 도출안 존재. `[arch-debt]` prefix 항목 surface용 |
| Tier 2 파생 | 외부 의논 주제 SSOT (예: `project_paksunim_discussion_topics.md` 등 프로젝트별 명명) | 메모리에 §"활성 의제" 1건 이상 존재. §4 모니터링 트랙 분기에 별도 sub-track으로 surface |
| Tier 3 safety net | `phase_log.md` (최근 5건 완료 풀 리포트) | 자동 로드 |
| Tier 3 safety net | `.claude/handoff/*.state.json` (handoff phase 추적) | `.claude/handoff/` 디렉토리 존재 |
| Tier 3 safety net | backlog memory scan (`project_*_backlog.md`) | 메모리 디렉토리 |

### Cold-start (프로젝트별 카탈로그 부재 시)

| 시나리오 | 출력 동작 |
|---|---|
| 0-data | TodoWrite 비어있음 + 이슈 0건 + 메모리 0건 → 출력: "활성 todo·이슈·메모리 모두 비어 있습니다. 카탈로그 등록 후 재호출 권장" 단일 라인 |
| partial-data | 일부 source만 존재 → 존재하는 source만 활성 표시, 부재 source는 출력 표 헤더에 `(source X: 부재)` 명시 |
| full-data | 모든 source 존재 → 전체 출력 |

## 출력 양식 (스키마 고정)

### 1. 활성 todo 표

| Tier | 항목 | 이슈 매핑 | Deadline | 상태 |
|---|---|---|---|---|
| T1 | `[prefix]` <항목> | <이슈 # 또는 "이슈 없음"> | <YYYY-MM-DD> | <pending/in_progress/completed> |

**Prefix 정책 (D-4)**: 항목 내 prefix 인라인 표기. 컬럼 추가 X (D-2 출력 스키마 일관성 보존). 아래 5종:

- `[direction]` — grill-with-docs로 정의된 방향성 항목 (영향도 최상위)
- `[arch-debt]` — improve-codebase-architecture 도출안 (거시적 아키텍처 부채)
- `[design]` — 설계 문서·plan 산출물
- `[impl]` — 일반 구현 todo
- `[unclassified]` — 미분류 (default, 사용자 미입력 시)

**사용자 명시 입력만 허용** — 자동 추론 X (D-2 결정성 보존, santa-method R2 Reviewer B HIGH 흡수). prefix 미입력 시 `[unclassified]` 표기.

### 2. 병렬 그룹 분류

🅐 사용자 직접 · 🅑 sub-session 병렬 트랙 · 🅒 단독 · 🅓 별도 영역 · 🅔 직렬 · 🅕 monitor

> **미해결 (2026-08-17 감사 지적)**: 위 6개 기호에 **배정 기준이 없다.** 같은 목록을 두 번 돌리면 그룹이 달라질 수 있어, 이 스킬이 내건 "재현성"과 어긋난다. 기준을 정하는 것은 새 설계라 이번 정정 범위 밖으로 두고 여기 남긴다.

### 3. Phase 일정 표 (`--full` 시)

| Phase | 기간 | 실행 단위 | 트리거 |
|---|---|---|---|
| 1 | <YYYY-MM-DD ~ YYYY-MM-DD> | <항목> | <조건> |

### 4. 모니터링 트랙 분기

| 트랙 | 상태 | 영향 |
|---|---|---|
| <외부 owner 또는 자연 trigger> | ✅/⏳/⏸ | <영향 설명> |

**Sub-track: 외부 의논 의제** — Opt-in source "외부 의논 주제 SSOT" 활성 시 본 §4 안에 별도 sub-track으로 surface한다. 형식 = `| <의제 번호 + 짧은 제목> | ⏸ 의논 대기 | <관련 PR·파일> |`. brief 모드에서도 활성 의제 1건 이상이면 summary 1줄 surface 권고 (즉시 수정 X·외부 의논 후 방향 결정 영역).

### 5. Side track (`--full` 시)

별도 PR · 완료 시점 등 Tier 1 무관 항목

### 6. 자동 종결 (자연어 호출 시)

"메인 통합 세션 idle 복귀" 문구를 붙인다. **메인 세션에서만 적합** — sub-session에서는 쓰지 않는다. 어느 쪽인지는 **호출자가 판단한다**(자동 식별은 §Out of Scope).

## Safety Net Logic (4건)

| 감지 | logic | 권고 액션 |
|---|---|---|
| **백로그 trigger 활성 + todo 미등재** | 메모리 `project_*_backlog.md` 텍스트에서 trigger 조건 추출, LLM 추론으로 활성 여부 판정 (결정적 X, 사용자 검토 필요) | "등재 필요" surface — 사용자 결정 대기 |
| **phase_log entry + todo `in_progress`** | phase_log.md 최근 5건과 todo content slug 매칭 (LLM 추론, false positive 가능) | "완료 처리 surface" 권고 |
| **GitHub 이슈 상태 mismatch** | `gh issue list --state closed --limit 10` 결과와 todo content slug + 이슈 번호 매칭 — 이슈 closed인데 todo `pending`/`in_progress` 잔존 시 surface (default) | "완료 처리 + todo 정리 권고" surface |
| **git working tree 미감지 변경** (default, D-5) | `git status --short` 결과의 modified/untracked 파일 경로를 본 메인 todo content + 최근 phase_log 매칭 — sub-session scope 외 변경 감지 시 surface | "다른 세션 또는 사용자 직접 작업 추정 — 본 메인 검토 권고" surface |

`state.json from_feature.phase: merged + todo 미정리`, `git log + gh pr merged` 정합은 `--full` 모드에서만 활성.

**이슈 상태 mismatch 감지 우선순위 (default 진입 이유)**: 외부 (다른 세션·사용자 직접) 이슈 close 작업이 빈번 — `feedback_no_agent_pr_creation` 정합으로 agent는 close 미수행, 사용자가 close 후 todo 정리 누락 시 가장 흔한 false in_progress 원인. 본 safety net이 default 진입.

## Source Failure 분기 (fail-soft)

| Source | 실패 모드 | 출력 처리 |
|---|---|---|
| TodoWrite | 비어있음 / 읽기 실패 | "TodoWrite: 비어있음" 헤더 |
| MEMORY.md | 부재 / read error | "MEMORY.md: 부재" 헤더 + 메모리 영역 skip |
| gh CLI | network/auth/repo not found/CLI 미설치/rate limit/permission/timeout | 출력 표 헤더에 `gh: <failure mode>` 명시 + 이슈 영역 skip |
| state.json | parse error / atomic read 실패 | mtime 표시 + `state.json: mtime-fallback` 헤더 |
| 백로그 메모리 | trigger 조건 파싱 실패 | 해당 backlog skip + 다른 backlog 진행 |

Source 실패 시 abort하지 않음. 출력 표 헤더에 source별 상태 명시 (T-SilentFailureRisk mitigation: 침묵 실패 회피).

## Adapting for Other Projects

다른 프로젝트에서 본 skill 사용 시:

1. **Default source 중 TodoWrite·MEMORY.md·우편함은 그대로 사용 가능** — 프로젝트에 무관하다. `gh` 2건은 활성 조건(GitHub 원격 + 그 저장소에서 이슈 관리)을 확인하고 쓴다
2. **Opt-in source는 프로젝트별 카탈로그 정의 필요** — 프로젝트에 `project_active_plans_index_*` 또는 `project_workshop_*` 메모리 없으면 해당 source skip
3. **출력 양식 일관성은 보장**, 단 source 부재 시 해당 표 row는 비어 있음

### 카탈로그 schema (TypeScript interface 형식, 향후 v2.1 도입 가능)

```typescript
interface ListUpSourceCatalog {
  source_name: string;        // 사용자 인식용
  source_type: 'todowrite' | 'memory' | 'gh' | 'json' | 'file_scan';
  path_or_command: string;    // glob 패턴 또는 CLI 명령
  tier: 1 | 2 | 3;            // SSOT / 파생 / safety net
  optional: boolean;          // opt-in (--full)인지 default인지
}
```

v1에서는 SKILL.md inline에 source 카탈로그 정의 + 별도 config 파일 부재. v2.1에서 schema 기반 config-driven으로 전환 가능.

## Out of Scope (v1)

- 링크 무결성 검증 (별도 skill `link-audit` 후보)
- TodoWrite 자동 mutation (사용자 + 메인 세션 영역, `feedback_no_agent_pr_creation` 정합)
- 이슈 자동 close/등재 (사용자 영역)
- 호출 컨텍스트 자동 식별 (메인 vs sub-session, T-CallContextYAGNI 영속 trigger)
- Phase 2 `--deep` 모드 (실 trigger 도래 시 재평가)

## Decisions Log

### D-1: `--brief` default + `--full` 단일 플래그

- **결정 시점**: 2026-05-21 (Santa Reviewer B HIGH-1 흡수)
- **사유**: 옵션 플래그 3개(`--brief`·`--idle-return`·컨텍스트 자동 식별)는 첫 사용자 인지 비용 과다. v1 NAUGHTY 사유였던 "옵션 부풀림"이 형태만 바뀌어 잔존
- **채택**: `--brief` 기본값 승격 + long-form은 `--full` 단일 플래그 + `--idle-return`은 자연어 호출 시 자동 ON

### D-2: 출력 스키마 vs Source 카탈로그 일관성 분리 선언

- **결정 시점**: 2026-05-21 (Santa Reviewer B HIGH-2 흡수)
- **사유**: Source Tier 분리 + abstraction layer 두면 본 프로젝트 8-source 출력과 다른 프로젝트 3-source 출력이 구조적으로 달라짐. "출력 일관성" 가치와 자기모순
- **채택**: "출력 스키마 일관성"(스키마는 모든 호출 동일)과 "Source 카탈로그 일관성"(프로젝트별 다름) 분리 선언

### D-3: GitHub 이슈 상태 mismatch 감지 default 진입

- **결정 시점**: 2026-05-21 (사용자 피드백 — "리스트업하면 여러 소스 중에 github issue도 상태도 참고해야될듯")
- **사유**: 외부 (다른 세션·사용자 직접) 이슈 close 작업이 빈번 — `feedback_no_agent_pr_creation` 정합으로 agent는 close 미수행, 사용자 close 후 todo 정리 누락이 가장 흔한 false `in_progress` 원인
- **채택**: `gh issue list --state closed --limit 10` default Tier 3 source로 진입 + Safety Net Logic 3건째 추가 (default). 기존 Pragmatist T3 "Safety net 2건 축소" 결정을 사용자 피드백으로 정정

### D-4: 우선순위 prefix 4-tier 인라인 표기

- **결정 시점**: 2026-05-23 (council + santa-method R2 부분 채택 후 ship)
- **사유**: 사용자 의견 "todo 우선순위 평가 시 grill-with-docs > architecture 도출안 > 설계 문서 > 구현 영향도 순서" 반영 필요. 컬럼 추가는 D-2 출력 스키마 일관성 위반. ISO weighted scoring은 측정 인프라(SonarQube 등) 미도입으로 표장식(santa R2 Reviewer A HIGH). 자동 추론은 D-2 결정성 위반(santa R2 Reviewer B HIGH)
- **채택**: 항목 description 영역 내 `[prefix]` 인라인 표기 4-tier (`[direction]`/`[arch-debt]`/`[design]`/`[impl]`/`[unclassified]`). 사용자 명시 입력만, 미입력 시 `[unclassified]` default. 자동 추론·자동 점수화 모두 금지
- **보존된 trigger** (`[[project_iso_arch_audit_triggers]]` T-ISO-Measure / T-Threshold-Tune 활성화 시 ISO weighted scoring 재진입 검토 가능)

### D-5: git working tree safety net default 진입

- **결정 시점**: 2026-05-28 (Fork 2D 설계 sub-session 보고에서 surface된 부수 fact 정합)
- **사유**: sub-session 종료 후 본 메인 idle 시점에 `git status --short` 결과로 미감지 변경 파일이 발견되는 경우 발생 (예: Fork 2D 보고 시점에 useEditorMessages·ready·initSldGate 5건 변경 감지). 다른 세션 또는 사용자 직접 작업 추정 영역 — 본 메인 인지·검토 누락 risk. closed 이슈 mismatch와 동일 카테고리 (외부 mutation 결과 본 메인 todo 정합 검증)
- **채택**: Safety Net Logic 4건째 default 진입. `git status --short` 결과의 modified/untracked 파일 경로를 본 메인 todo content + 최근 phase_log entry와 매칭 (LLM 추론, false positive 가능). 일치 영역 surface — "다른 세션 또는 사용자 직접 작업 추정, 본 메인 검토 권고"
- **보존된 trigger** (false positive 빈도 증가 시 — sub-session worktree 분리 작업 영역 잘못 감지 사례 발생 시 — 활성 조건 + worktree path exclude 정합 재검토)

## Partial Acceptance Triggers (영속 6건, ship 후 자연 도래 시 v2.1 검토)

| # | Trigger | severity | 활성 조건 | 흡수 액션 |
|---|---|---|---|---|
| **T-CatalogSchemaConflict** | abstraction config + inline source list SSOT 충돌 | MED | config 위치 충돌 발생 시 | config 위치 명시 |
| **T-OutdatedWarningThreshold** | index 신선도 임계값 (예: 7일) 미정 | MED | outdated false positive 발생 시 | 임계값 명시 |
| **T-SilentFailureRisk** | gh CLI fail-soft + state.json mtime fallback 침묵 위험 | MED | source 0건 잘못 표시 사례 발생 시 | 헤더 명시 강제 + 비교 source 추가 |
| **T-NonDeterministicLLMJudgement** | "활성" LLM 추론 비결정성 통제 안 됨 | MED | 같은 입력 다른 결과 사례 발생 시 | 활성 판정 기준 3-5개 enumerate |
| **T-CallContextYAGNI** | 호출 컨텍스트 식별 (메인/sub) 가치 미입증 | LOW | sub-session에서 잘못 호출 사례 발생 시 | 자동 식별 도입 |
| **T-ColdStartOutput** | cold-start 3 scenario 출력 변화 미구체 | LOW | 다른 프로젝트 도입 시 명세 부재 발견 시 | 시나리오별 출력 예시 추가 |

## 운영 규칙

- **Read-only** — TodoWrite·메모리·이슈 mutation 없음
- **fail-soft** — source 실패 시 abort 없음, 헤더에 상태 명시
- **`feedback_no_agent_pr_creation` 정합** — 이슈 close/등재는 사용자 직접
- **`communication-style` 글로벌 룰 정합** — 중학생 수준 + 비유 배제 + "별도" 표기
- **`karpathy-guidelines` 정합** — Simplicity First + Surgical Changes

## 관련

- 검증 이력: council 4 voice (22 trigger) + santa-method R1 (Reviewer A PARTIAL + Reviewer B PARTIAL, 2026-05-21). Partial Acceptance v1 채택
- 짝 skill 검토 (영속 trigger T-CallContextYAGNI 도래 시): `~/.claude/skills/to-handoff/SKILL.md` + `dev-flow` + `from-feature` 3-skill orchestration
- 글로벌 룰: `~/.claude/rules/common/communication-style.md` · `karpathy-guidelines.md` · `git-workflow.md`
- 프로젝트 메모리 (본 프로젝트 한정 source): `MEMORY.md` 인덱스 + `project_active_plans_index_*` + `project_workshop_*_audience_tone` + `phase_log.md` + `project_*_backlog.md` (14건+)
- 본 skill 설계 검토 메모리 등재 = 보류 (MEMORY.md 25.7KB 한계, Pragmatist T3 정합). 본 SKILL.md `## Decisions Log` + `## Partial Acceptance Triggers` 섹션이 영속 ledger 역할