---
name: to-handoff
description: 설계 산출물(PRD) + dev-flow 진입 oneliner 핸드오프 생성기. case A(이슈 번호) / case B(자유 텍스트) / blank 모두 지원. light path auto-detect + full path (iterative-retrieval + prp-prd + council + santa-method) + 이슈 등재 결정 단계. 출력 = PRD + branch 명 + worktree 가이드 + dev-flow oneliner. 메인 세션 + context 비대 이중 트리거 시 "세션 인계" 분기로 자동 컨펌 (별도 sub-session 없이 다음 메인 세션으로 인계).
argument-hint: [#issue-num | "free text" | (blank) | --force-light | --force-heavy | --session | --hotfix(OOS v1.0)]
origin: local
---

# to-handoff

설계 → 구현 핸드오프 생성기. 다음 sub-session이 `/dev-flow <oneliner>`로 진입할 수 있게 PRD + 진입 prompt 산출.

추가로 **메인 통합 세션이 비대해진 시점**에는 세션 자체를 다음 메인 세션으로 인계하는 분기 지원 (§ "Session Handoff Mode" 참조).

설계 background는 메모리 `project_meta_skill_design.md` (21 trigger ledger + Partially Accepted v3).

## 입력 처리

| 형식 | 해석 |
|------|------|
| `/to-handoff #171` | case A — 기존 이슈에서 출발 (gh issue view) |
| `/to-handoff "FRD §4.3 정정"` | case B — 자유 텍스트 (이슈 없음) |
| `/to-handoff` | blank — interactive Q1로 작업 정의 수집 |
| `/to-handoff --force-light #N` | light path 강제 (full path skip) |
| `/to-handoff --force-heavy #N` | light path 차단, full path 강제 |
| `/to-handoff --session` | 세션 인계 모드 강제 (§ "Session Handoff Mode") |
| `/to-handoff --hotfix #N` | v1.0 **OOS** — 미지원 (잔여 trigger T-Hotfix) |

## Pre-flight: 세션 인계 분기 감지 (Step 0)

본 step은 **모든** /to-handoff 호출의 최우선 게이트. 다음 **이중 트리거** (A AND B) 충족 시 사용자에게 분기 컨펌.

**Trigger A — 메인 세션 감지** (다음 중 하나):
- cwd가 `worktrees/` 아래가 아님 (본 repo 본체 경로)
- 현재 git branch가 `main` (trunk — 통합·메인 세션 기준 브랜치)
- 사용자 verbatim 키워드: "리스트업", "idle", "세션 무거", "세션 새로", "메인 세션", "통합 세션"

**Trigger B — context 비대 감지** (다음 중 하나):
- 본 세션 user message 수 80+ (SessionStart hook summary `Total user messages` 참조 가능)
- ECC `context-budget` skill 또는 시스템 컨텍스트 사용률 70%+
- 사용자 명시 ("context 꽉 찼", "토큰 많", "압축 필요", "무거워" 등)

**플래그 우선순위**: `--session` 명시 → Trigger 감지 없이 즉시 세션 모드. 다른 force 플래그(`--force-light`/`--force-heavy`)와 동시 사용 시 `--session` 우선.

**분기 컨펌** (이중 트리거 충족 시 다음 양식으로 묻기):

```
메인 통합 세션 + context 비대 감지 (msg=<N>, ctx=<P>%).
이번 /to-handoff를 어느 분기로 진행할까요?
  (a) 설계 핸드오프 — 평소 flow (PRD + dev-flow oneliner)
  (b) 세션 인계   — 다음 메인 세션으로 인계 (slash 진입 없음)
```

사용자 (b) 선택 시 § "Session Handoff Mode" 진입. (a) 선택 시 기존 Light/Full Path 진행. 트리거 미충족 시 본 step skip하고 기존 flow.

## Light Path Auto-detect

다음 조건 모두 충족 시 light path (council/santa skip + standard `/dev-flow` 진입):

1. **단일 파일** 추정 (이슈 body grep 또는 자유 텍스트에서 1 파일만 언급)
2. **<50 LOC** 추정 (변경 라인 추정값)
3. **non-SSOT 키워드** — 다음 deny-list 매치 시 light **차단**:
   - `ContentProvider` · `ADR-` · `protocol` · `schema` · `wire` · `metamodel-manager` · `abstractions` · `provider`
4. 사용자 `--force-heavy` 없음

light 분류 → 출력 oneliner + 종료
full 분류 → 다음 Phase 진입

> **Light Path도 Step 1.5(issue 매핑·내용 확인) + Step 9.5(issue mutation) 영역은 필수 적용**. council/santa skip이라도 case A 기존 이슈 산출 comment + outdated reference 정정은 영구 fact 영속 가치 큼. light path 출력 batch에도 issue mutation URL list 포함.

> sub-session에서 실측 LOC >50 또는 deny-list 키워드 발견 시 **escalate**: state.json `escalated_at` 기록 + `/to-handoff --force-heavy <id>` 재호출 권장. 잔여 trigger T-Light-FN/FP 누적 시 deny-list/임계값 재조정.

## Full Path Flow (10 step)

```
1. 입력 파싱
   ├── case A: gh issue view <num> → body/labels/milestone/state fetch
   │   ├── state=closed → 진입 차단 + 사유 보고
   │   └── state=open → 진행
   ├── case B: 자유 텍스트를 작업 정의로 사용
   └── blank: Q1 interactive "어떤 작업을 설계하나요?"

1.5. 관련 이슈 매핑·내용 확인 (case 무관 의무 단계)
   ├── case A 본 이슈 body에서 `#<num>` reference 추출 → 각 reference 이슈 `gh issue view` fetch
   ├── case B + blank: 작업 영역 관련 키워드로 `gh issue list --search` + 최근 30일 OPEN 이슈 매핑
   ├── milestone 동일 이슈 list (예: doc-editor 2026-05-31) — 영역 중첩 사전 발견
   ├── outdated reference 식별 (예: 본 이슈가 `#X`를 인용했으나 `#X`가 무관 영역 또는 MERGED 상태) → state.json `outdated_refs: []` 기록
   ├── 영역 중첩 후보 식별 (예: 본 작업 scope가 다른 OPEN 이슈와 일부 영역 중첩) → state.json `overlap_candidates: []` 기록
   └── 결과 → Step 4~6 (council/santa) decision input + Step 9.5 mutation 후보

2. 기존 state.json 검사 (`.claude/handoff/<id>.state.json`)
   ├── 존재 → resume/fresh 옵션 제시
   └── 부재 → 신규 진행

3. /iterative-retrieval
   ├── baseline_commit_sha 기록 (HEAD SHA)
   ├── 영향 영역 grep + memory cross-ref + 회의록 SSOT
   └── 결과 → state.json `iterative_retrieval` 필드

4. /prp-prd interactive (Question Set 1~3 + Grounding)

5. /council 4 voice (Architect/Pragmatist/Skeptic/Empath)
   ├── 4 voice 적발 흡수 → 수정 draft
   └── state.json `council_result` 기록

6. /santa-method (santa-loop)
   ├── max-round=3
   ├── Round 3 NICE 미달 시 partial acceptance ADR auto-generate:
   │   ├── location: docs/adr/<NNN>-<slug>.md — 3자리 zero-padding, `ADR-` 접두 없음
   │   │   (저장소 실물 컨벤션. 패키지 단위 ADR은 packages/<pkg>/docs/ADR-<letter>-<slug>.md 로 구분)
   │   ├── frontmatter: status: Partially Accepted, triggers: 배열
   │   │   각 trigger 항목: {condition, action, expiry_days}
   │   ├── ledger 등록 (`project_format_renderer_grilling_ledger.md` 양식 차용)
   │   └── 같은 turn 내 ADR write
   └── 각 round 결과 state.json `santa_rounds: []` append

7. 이슈 등재 결정 (interactive question)
   ├── case A (기존 이슈):
   │   ├── (i) 기존 이슈 body 갱신 (권장 — 작은 PRD)
   │   ├── (ii) body 갱신 + .prd.md (큰 PRD)
   │   └── (iii) 별도 이슈로 분할
   └── case B (이슈 없음):
       ├── (α) 새 이슈 + body PRD (gh issue create)
       ├── (β) 새 이슈 + .prd.md (큰 PRD)
       ├── (γ) .prd.md만 + 메모리 추적
       └── (δ) 메모리만

8. PRD 산출 (선택 위치) — 영속 의무: 채팅 출력 단독 금지, 즉시 Write (`.claude/PRPs/plans/<slug>.prd.md` 또는 이슈 body). fork session이 ADR draft 동반 산출 시 ADR도 즉시 영속 (`docs/adr/...` 또는 `packages/<pkg>/docs/ADR-...`). 상세는 `~/.claude/rules/post-workflow.md` § 산출물 영속 원칙 참조.

9. state.json 작성 (`.claude/handoff/<id>.state.json`)
   ├── 스키마 정합: `.claude/handoff/schema.json` 참조
   └── 필드: id, created_at, baseline, prd, path, council_result, santa_rounds, adr_refs, pending_memory_writes=[], from_feature.phase=null, worktree, issue_mutations=[]

9.5. Issue mutation 정책 — dev-flow 위임 원칙
   ├── **to-handoff 자체는 issue body/comment mutation을 수행하지 않음**.
   │   사유: to-handoff는 설계 단계로 아직 코드 미구현 — 재검증·실측 결과 설계 변경 가능성 잔존, 사전 mutation은 stale risk.
   ├── 예외 — to-handoff 단계에서 mutation 정합한 영역 (사용자 컨펌 필수, 본 § 본문에 명시된 경우만):
   │   ├── (e1) **outdated reference fact 정정** (예: 본 이슈 body가 무관 이슈 인용) — 설계와 무관한 fact 정정이라 stale risk 없음
   │   └── (e2) **이미 적용된 사실의 outdated Success Criteria 정정** (예: 관련 이슈가 "X 적용 필요"인데 실제 코드 확인상 이미 적용됨) — fact 영속 가치 높고 stale risk 없음
   ├── 그 외 mutation (sub-session 산출 보고·scope 결정 코멘트·새 이슈 생성)은 dev-flow 단계로 위임 — § "Oneliner Output Template" 참조.
   ├── **mutation 본문 self-check 의무** (gh issue edit/comment·gh api PATCH 직전 자체 grep):
   │   - 본문 내 `#<숫자>` 패턴 전수 검토
   │   - 실제 GitHub PR/Issue 번호이면 그대로 OK + `PR #N` 또는 `Issue #N` 접두 명시 권장
   │   - 내부 식별자(변경 번호·옵션 번호·작업 번호 등)는 한국어 자연 표현으로 정정 ("변경 1번", "옵션 1", "작업항목 1번" 등)
   │   - 정합 룰: `[[feedback_github_hash_linking_avoid]]` + `communication-style.md` §"GitHub `#번호` PR/Issue 구분 명기" §"내부 번호 한국어 자연 표현"
   ├── **이슈 영속 양식 정합** (sub-session 설계 산출 영역): `[[feedback_subsession_design_artifact_persist_via_comment]]` 정합 — 코멘트 통일 + body 정정 예외 e1·e2만 + PRD 내부 문서 명시 (코멘트 첫 영역에 `.claude/PRPs/plans/<num>-...prd.md` 내부 자료 명시 필수)
   └── 본 단계 결과는 state.json `issue_mutations: []`에 영속 (Step 9 필드 정합) + Step 10 출력 batch 포함.

10. Worktree pre-check + 출력 batch
    ├── 디스크 free <5GB → hard-block (abort)
    ├── 디스크 free <15GB OR active worktree >3 → soft-block (Y/n 컨펌)
    ├── PRD 위치 안내
    ├── 이슈 번호 (등재 시)
    ├── **Issue mutation URL list** (Step 9.5 산출 — body 정정·코멘트 추가 URL 모두 명시)
    ├── Branch 명 출력
    ├── Worktree 사용 권고 (병렬 시 git worktree add 명령)
    ├── **출력 1순위: 칩(spawn_task) 발행** — `/dev-flow <oneliner>` 전문을 prompt로 실어 발행. 제목에 **[워크트리]/[로컬] 권장 모드 표기**(구현·브랜치 생성 작업 = [워크트리] / read-only 조사·리뷰·설계 = [로컬]), tldr에 사유 1줄, cwd에 대상 워크트리(또는 현 위치) 지정. oneliner 본문에 "앱이 이미 워크트리를 만들어 준 경우 브랜치 생성 대신 현 위치·브랜치 확인만" 분기 1줄 포함(중복 워크트리 생성 방지)
    ├── /dev-flow <oneliner> 진입 prompt (단일 코드 블록) — **칩 불가·부적합 상황의 fallback**(대상이 회사 계정·기존 세션 등 칩 발행이 닿지 않는 경우)
    ├── Chain breadcrumb: "Next: paste this into a new sub-session (the /dev-flow slash auto-triggers the dev-flow skill)"
    └── **post-workflow 전달 보장 1줄**: "본 sub-session 종료 후 메인 세션에서 /post-workflow 진행 시 본 issue mutation 내역(state.json `issue_mutations`)이 phase_log·decision-log에 자동 영속"
```

> **변경 이력 (2026-08-10)**: 위 칩 발행 항목 + 아래 Session Handoff Mode S5·S6의 칩 관련 보강은 2026-08-10 PO 채택 "칩 기반 인계 표준"(복붙 인계 폐지, spawn_task 발행이 기본) 반영. 상세 근거·슬롯 관리 정책은 프로젝트 메모리 `feedback_chip_dispatch_slot_management` 참조.

## Session Handoff Mode (세션 인계 분기)

메인 세션이 비대해진 시점에 **별도 sub-session 없이** 다음 메인 세션으로 인계하기 위한 flow. dev-flow / resume-session 모두 진입하지 않음 — 새 메인 세션은 oneliner를 그대로 paste해서 컨텍스트만 복원.

### 차이점 (설계 핸드오프 vs 세션 인계)

| 항목 | 설계 핸드오프 (case A/B) | 세션 인계 (--session) |
|---|---|---|
| 목적 | feature 작업을 sub-session에 위임 | 메인 세션 자체를 다음 메인 세션으로 이관 |
| 출력 | PRD + branch + dev-flow oneliner | 자연어 oneliner (slash 진입 X) |
| state.json | 생성 (`.claude/handoff/<id>.state.json`) | 미생성 |
| 이슈 등재 | 선택 (4 옵션) | 무관 |
| iterative-retrieval / council / santa | 실행 (full path) | skip |
| branch / worktree | 신규 생성 권고 | 현 위치 유지 |

### 세션 인계 Flow (6 step)

```
S1. 활성 작업 수집
    ├── /list-up skill 호출 (~/.claude/skills/list-up/SKILL.md) → 활성 todo + 모니터링 트랙
    │   /list-up 미실행 환경이면 본 step에서 인라인 수집:
    │   - 현 세션 TodoWrite 상태 (pending/in_progress 항목)
    │   - MEMORY.md 검색: `project_pending_external_responses`
    │   - MEMORY.md 검색: `project_active_plans_index_*`
    │   - **GitHub issue 상태** (필수): `gh issue list --state open --limit 30 --json number,title,labels,milestone,assignees`
    │     본인 assigned + milestone 활성 우선. 외부 owner 이슈(예: #159·#160·#161·#162)는 회신 대기 상태로 분류
    └── 결과를 다음 step의 oneliner 입력으로 사용

S2. 최근 phase 인용
    ├── phase_log.md 최근 1~2 phase 1줄 요약 추출
    └── 위치: `~/.claude/projects/<project-slug>/memory/phase_log.md`

S3. git / 워크스페이스 상태 캡처
    ├── git branch 현재명
    ├── git status 요약 (untracked / modified 카운트)
    ├── 최근 commit 1줄 (`git log -1 --oneline`)
    ├── 활성 worktree 목록 (`git worktree list` 요약)
    └── ★**같은 날 교체 겹침 경고** (2026-10-26 PO 결재 — 9-a 전제, `pmo-governance.md` 세대 교체 시점 PO 유의 ⓐ):
        `find ~/projects -maxdepth 5 -path '*/.claude/handoff/current-main.md' -newermt "$(date +%F)"`
        자기 트랙 것 말고 하나라도 나오면 채팅에 「같은 날 교체 겹침 — <트랙>」 한 줄. 판정은 PO 몫이다(경고 없이 넘기는 것이 위반)

S4. 다음 할 일 명시
    ├── 사용자에게 1줄 질문: "다음 메인 세션 첫 액션 한 줄로?"
    └── 사용자 응답을 oneliner의 `다음 할 일:` 필드에 직접 인용

S5. 인계 파일 생성 + 포인터 oneliner
    ├── 파일 작성 (본문): `.claude/handoff/session-resume-<YYYY-MM-DD>-<트랙키>.md`
    │   ├── ★**트랙 키를 반드시 붙인다** (2026-09-09 신설 — KTP 회부, 실증 있음). `<트랙키>`는 그 트랙을 식별하는 짧은 슬러그(`pmo`·`ktp`·`career-agent`·`realtime` 등). **여러 트랙이 같은 저장소의 `.claude/handoff/`를 공유**하므로 날짜만으로는 갈리지 않는다
    │   ├── ⚠**실증 (2026-09-09)**: 같은 날 세 트랙이 인계하면서 KTP(17:12:50 커밋)와 PMO(17:13:51)가 **같은 경로에 써서 PMO가 KTP 파일을 덮었다.** KTP가 커밋을 먼저 해 둔 덕에 `git show <sha>:<경로>`로 복구했고, 커밋 전이었다면 유실이었다. 접미를 이미 쓰던 트랙(`-career-agent`)만 안전했다. **덮은 쪽은 Write 반환이 `File created`가 아니라 `has been updated`였는데 멈추지 않았다** — `ecc-tooling-quirks.md` §Write의 `updated` 반환은 정지 신호다를 어긴 것이다
    │   ├── 같은 날 **같은 트랙이** 재호출하면 기존 파일을 제자리 갱신 (날짜+트랙키가 같아 자연 멱등)
    │   └── **내용 8절 (정본: `~/.claude/rules/pmo-governance.md` §관제 체계 세대 교체 표준 절차 2단계)**:
    │       ①포인터 oneliner 코드블록 ②인계 시점 상태(git branch·HEAD·working tree·워크트리 목록·
    │       열린 PR·열린 이슈 수) ③작업 순서(걷기·처리 순서) ④활성 todo 전체(S5.5 게이트 검증 대상)
    │       ⑤미처리 버퍼·미완 사항(post-workflow 미실행 등) ⑥규약 변화(이번 세대에 바뀐 규칙)
    │       ⑦교훈 ⑧관련 파일 경로(state.json·PRD·메모리)
    │       — ⑥⑦은 2026-08-11 추가. 형식을 앞 세대 모방에 맡기면 한 세대가 빠뜨린 절이 계속 빠진다
    ├── 채팅 출력 (진입점): 짧은 포인터 oneliner 1개 — § "Session Oneliner Template"
    ├── 단일 코드블록 + 가로 스크롤 (memory `feedback_prompt_oneliner_for_subsessions` 정합)
    ├── 슬래시 커맨드 진입 X (자연어 컨텍스트 복원만)
    ├── **포인터 oneliner는 칩(spawn_task)으로도 발행 가능** — prompt=포인터 oneliner 전문, cwd=다음 메인 세션이 쓸 워크트리(또는 현 위치)
    ├── **메인 세션 인계(세대 교체) 칩의 발행 주체 = PMO 세션 — 프로젝트 무관 공통 절차** (2026-08-10 PO 결정): ①본 세션이 위 파일 작성 ②그 경로·요약을 PMO 세션에 직접 메시지로 전달(수시 양방향 채널 — pmo-governance §관제 체계) ③PMO가 후계 메인 칩을 발행(prompt=포인터 oneliner, cwd=새 메인 세션이 쓸 워크트리) ④사용자 클릭으로 차기 메인 기동(칩 = 새 세션을 그 자리에서 신규 생성). 사유: 세대 교체 시점의 메인은 컨텍스트 임계 상태라 칩 발행·검증을 스스로 하기 부적합하고, 세션 수명 관제는 PMO 소관 — 여러 프로젝트를 관장하는 상위 관제 계층이라 어느 트랙이든 동일하게 적용된다(세대 교체 통지 규약과 정합 — 그 통지 지시를 PMO 발행 칩에 포함)
    ├── **칩 제목은 트랙명 승계 — 고정 문구 사용 금지**: 죽는 메인 자신의 현재 세션 제목에서 `<번호>. <트랙명> #<차수>` 형식을 그대로 읽어 차수만 +1(예: "1. 업무 메인 #3" → "1. 업무 메인 #4", "2. PMO 레포 설계 #2" → "2. PMO 레포 설계 #3"). 트랙 번호·이름은 프로젝트마다 다르므로(sedomain은 "업무 메인", 다른 트랙은 "PMO 레포 설계"·"Invest 주식 구조"·"문제 은행 기획" 등) **승계한 트랙 제목을 그대로** 칩 제목에 쓴다 — **접두어를 붙이지 않는다**(2026-08-11 PO. 세션 제목이 곧 채널 대상 특정 키라 `[워크트리]` 같은 접두가 붙으면 대상 탐색이 어긋난다. 구 문구는 접두를 의무화하고 있었고 실제로 오발송 소지를 만들었다)
    ├── **절차 순서의 정본은 `~/.claude/rules/pmo-governance.md` §관제 체계 세대 교체 표준 절차 4단계**다 (2026-08-11): ①`/post-workflow` ②인계 파일 작성 ③칩 발행+이관 통지 ④`/list-up --full`(대조용, 신 세션에 주지 않음). 아래 S1~S6의 내부 순서가 이와 다르면 **정본을 따른다**
    ├── **PMO 세션 부재 시 fallback**: 죽는 메인이 직접 칩 발행(prompt=포인터 oneliner, cwd=다음 메인 워크트리) — PMO가 항상 떠 있지는 않다
    └── **사유**: 채팅 단독 출력은 세션 종료 시 유실된다. 파일이 본문이고 oneliner는 진입점이다.
        긴 oneliner 전문을 채팅에만 남기던 방식은 2026-08-05 사용자 지적으로 폐기 — 붙여넣기
        부담도 컸다. 새 세션은 Read 1회로 전문을 얻는다.

S5.5 정합성 게이트 (post-workflow 차용 — 누락 방지 필수, 2026-06-02 누락 사고 후 신설)
    ├── 완전성 self-check: **인계 파일 §"활성 todo" 절** 항목 수 == 현 TodoWrite 항목 수.
    │   불일치 시 누락 항목 재추가 후 재검. 우선순위(P0/P1)로 떨구기 금지 — T1~T3 전 항목 포함
    ├── 필드 통합 강제: comms·메타·arch-debt·후행 등 T2/T3 항목을 `대기 외부 회신`·`활성 plan`·
    │   `열린 issue` 절로 흩뿌리지 않음. 그 절은 보조 cross-ref(활성 todo의 부분집합 상세)일 뿐,
    │   수신 측 TodoWrite 복원 기준은 §"활성 todo" 단일 절. 분산 시 수신 세션이 그대로 누락
    ├── 포인터 정합: 채팅 oneliner가 가리키는 파일 경로가 실제 생성 경로와 일치하는지 확인.
    │   경로가 틀리면 수신 세션이 Read 에 실패해 인계 전체가 무효가 된다
    ├── 교차 검증 (post-workflow docs-staleness·safety-net 차용): `gh issue list --state open` +
    │   MEMORY.md + 직전 phase_log 1건과 대조 — 인계 파일에 빠진 활성 항목 0건 확인
    └── phase_log 정합 (post-workflow phase-log 차용): 직전 phase_log 최신 entry가 본 세션 산출을
        반영하는지 확인. 미반영 시 S6에서 post-workflow 선행 실행 권고 (인계 전 영속 보장)

S6. 마무리 안내 (출력 마지막)
    ├── "현 세션 종료 권장 — 새 Claude Code 세션 시작 후 위 포인터 oneliner를 첫 메시지로 paste"
    ├── **칩 발행 시**: "칩 클릭으로 다음 메인 시작 — 클릭 1번이 승인·기동·oneliner 주입을 동시에 끝낸다" 안내(PMO 발행 또는 fallback 직접 발행 모두 해당)
    ├── 인계 파일 경로 재명시 (사용자가 직접 열어볼 수 있게)
    ├── 미완 commit / push 잔존 여부 사전 점검 안내
    └── post-workflow 미실행 시 실행 권고 (글로벌 룰 `post-workflow.md`)
```

### Session Oneliner Template

다음 양식을 단일 코드블록(가로 스크롤 1줄 외관)으로 출력. 줄바꿈 X.

**포인터판** — 본문은 S5가 만든 인계 파일에 있고, 이 oneliner는 그 파일로 들어가는 진입점이다. 활성 todo·git 상태·외부 회신 목록을 여기 복제하지 않는다(복제하면 두 곳이 어긋난다).

```
[main session resume <YYYY-MM-DD>] 이 세션은 이전 메인 세션의 인계를 받는다. **첫 액션 순서를 지킬 것 — 실작업은 ③ 이후다.** ① .claude/handoff/session-resume-<YYYY-MM-DD>.md 를 Read (활성 todo <N>건·미완 사항·git 상태가 전부 그 파일에 있다). ② **`/list-up --full` 을 실행해 스스로 목록을 재구성**한다 — 인계 파일은 압축본이므로 `gh issue list --state open` + `gh pr list --state open` + MEMORY.md + phase_log.md 최신 1건을 교차한다. ③ ①과 ②를 **대조해 누락 0건을 확인**하고 차이가 있으면 보고한다(구 세션이 만든 대조용 목록은 사용자가 따로 갖고 있으며 네 산출물과 맞춰 본다 — 먼저 받아 베끼면 검증이 무의미해진다). ④ 그 다음 실작업: <S4 사용자 응답 그대로 인용>. ⚠️ <인계 시점 주의사항 — post-workflow 미완 등, 없으면 "없음">. SSOT: MEMORY.md + phase_log.md + .claude/handoff/ + `gh issue list --state open`.
```

> 2026-08-05 이전 판은 활성 todo 전문을 oneliner에 담아 3000자를 넘겼고, 채팅에만 남아 세션 종료 시 유실됐다. 파일 생성(S5)과 짝을 이뤄 포인터판으로 교체.

### 주의

- **state.json 안 만듦 / `session-resume-*.md`는 만듦** — 둘은 성격이 다르다. `state.json`은 *작업 단위* 추적(phase·baseline·issue_mutations)이라 세션 인계에는 맞지 않아 계속 만들지 않는다. `session-resume-<YYYY-MM-DD>-<트랙키>.md`는 *세션 컨텍스트 스냅샷*이며 S5의 산출물이다 — 같은 디렉토리를 쓰지만 파일명 접두로 구분된다. ~~날짜 접미라 하루 1개로 수렴해 오염되지 않는다~~ ★**이 전제는 틀렸다 (2026-09-09 정정)**: 한 저장소의 `.claude/handoff/`를 **여러 트랙이 공유**하므로 날짜만으로는 하루 1개로 수렴하지 않는다. 같은 날 세 트랙이 인계해 실제로 덮어쓰기가 났다(S5 실증). **트랙 키가 유일성의 근거**이며 날짜는 보조다
- **branch 변경 안 함** — 현 git 위치 그대로 유지. 새 메인 세션이 첫 메시지로 포인터 oneliner paste 후 자유 판단
- **MEMORY 쓰기 금지** — 인계 자체는 메모리 이벤트 아님. 단, post-workflow 미실행 상태라면 본 mode 출력 전 사용자에게 "post-workflow 먼저 실행?" 1회 질문
- **/list-up과 짝** — list-up은 read-only 활성 작업 surface, 본 mode는 그 surface를 인계 파일로 영속화

## Sub-session 모델 라우팅 정책

**oneliner에 넣는 `/model` 토큰은 인계 성격에 따라 갈린다.** 하나로 고정하지 않는다.

| 인계 성격 | oneliner 토큰 | 판정 기준 |
|---|---|---|
| **구현 인계** | `/model sonnet` | 산출물이 코드·커밋·PR. dev-flow Step 5+ ~ from-feature까지 도는 경우 |
| **설계·조사 인계** | `/model fable` | 산출물이 PRD·ADR·스코프 분할표·이슈 코멘트. 코드 수정 없음 |

판정이 모호하면 **`fable`을 기본값으로 한다** — 설계 판단이 섞인 세션을 sonnet으로 내리는 손해가, 단순 구현을 fable로 올리는 비용보다 크다.

### 사유

- 구현 세션 → Sonnet 5 = "Best coding model" + main development work 정합
- 설계·조사 세션 → 심층 추론 티어. `performance.md` §"필수 심층 추론 태스크"가 열거한 항목(Plan 에이전트 · architect · planner · 상세 설계 문서 작성 · `/council` · `/santa-method` 다중 관점 분석)이 그대로 설계 인계 세션의 작업 내용이다

**본 스킬은 인계받는 sub-session의 모델만 정한다.** 메인 세션 자신의 모델은 본 스킬 소관이 아니며 `~/.claude/rules/model-status.md` §"세션 유형별 지정"이 정본이다 (2026-07-28: 이 자리에 있던 "메인 통합 세션 = Fable 유지" 문구는 경계 침범이자 내용도 낡아 제거하고 포인터로 대체).

### 왜 세션 모델 지정이 실제로 필요한가 (2026-07-28 실측)

이전 서술은 "subprocess(council · santa-method · prp-prd · architect · planner · security-review)는 agent frontmatter `model: "fable"` 강제라 세션 모델과 무관"이었으나 **사실과 달랐다**. 실측 결과:

- `/council` — ECC 스킬이며 SKILL.md에 model·Agent 지정이 **0건**. 세션 안에서 그대로 실행되므로 **세션 모델을 그대로 쓴다**
- `/santa-method` — Agent 도구로 리뷰어를 띄우지만 model 지정이 없어 **부모 세션 모델을 상속**한다
- `/prp-prd` · `/iterative-retrieval` — 동일하게 스킬(인라인 실행)
- ECC `architect` · `planner` 에이전트 frontmatter = `model: opus`, `security-reviewer` = `model: sonnet` — **fable 아님**
- 스킬 frontmatter에는 `model` 필드를 쓰는 사례가 0건 — 스킬은 모델을 스스로 못 정한다 (모델 지정은 에이전트 frontmatter 또는 Agent 호출 인자에서만 가능)
- `model: fable`이 실제로 박혀 있는 것은 프로젝트 전용 에이전트(`code-review-*` 등)뿐

즉 설계 인계 세션에서 council·santa·prp-prd의 추론 품질은 **전적으로 세션 모델에 달려 있다**. 그래서 `/model fable` 명시가 형식이 아니라 실효를 갖는다.

### VS Code 확장에서는 `/model`이 실행되지 않는다 — 수신 세션 자가 확인 의무 (2026-07-28 사용자 지적)

Claude Code **VS Code 확장**에서는 붙여넣은 프롬프트 안의 `/model` 슬래시가 실행되지 않는다. 모델은 확장 화면 설정이 정한다. 따라서 oneliner의 `/model` 토큰은 **의도 표시일 뿐 강제력이 없다**. 토큰만 믿으면 설계 인계가 조용히 다른 모델에서 돌아간다.

보완: oneliner·인계 문서에 **수신 세션의 자가 확인 지시**를 반드시 함께 넣는다. 4줄 규칙이며, 문구는 그대로 복사해 쓴다.

1. 수신 세션은 첫 액션으로 자기 모델을 확인한다 (시스템 프롬프트에 모델명이 적혀 있다).
2. 기대 모델과 다르면 **작업 착수 전에 사용자에게 되묻는다.** 물을 내용은 두 가지 — "이 모델이 의도한 지정인지", "기본값이 달라서 생긴 차이인지". 둘을 구분해서 묻는 것이 핵심이다. 사용자가 일부러 바꿨을 수도 있고, 확장 기본값이 달라 모르고 시작했을 수도 있다.
3. 사용자가 그대로 진행을 택하면 진행하되 **산출물에 실제 사용 모델을 기록**한다 (외부 공개물인 이슈 코멘트·PR body에는 적지 않는다 — 내부 기록용).
4. 일치하면 **묻지 않는다.** 불필요한 확인 질문은 첫 응답을 낭비한다.

`/model` 토큰은 그대로 유지한다 — 터미널 CLI에서는 실제로 동작하고, 확장에서는 "이 인계가 어떤 모델을 전제로 쓰였는지" 명시하는 역할을 한다.

본 정책 SSOT: `~/.claude/rules/common/performance.md` §"Model Selection Strategy" + `~/.claude/rules/model-status.md`(모델명·가용성 정본)

## Worktree 운영 권장 (병렬 sub-session)

병렬 2+ sub-session 시 권장 경로 규약 — 메인 프로젝트 sibling `worktrees/` 디렉토리 통합:

프로젝트 상위 폴더는 기기마다 다르다(2026-11-09 8-c) — 씽크북 `C:\Users\<user>\Documents\project\` · 맥북·맥미니 `~/projects/`. 아래는 씽크북 예시다.

```text
C:\Users\<user>\Documents\project\
├── sedomain-ex-system-modeler\            ← 메인 (main trunk), 통합 세션
└── worktrees\                          ← worktree 통합 디렉토리
    ├── 171-frd-43-stale\                ← feature/171-frd-43-stale
    ├── 168-pdf-g\                       ← feature/168-pdf-g
    ├── 172-bootstrap\                   ← feature/172-bootstrap
    └── 166-167-blocknote\               ← feature/166-167-blocknote
```

**신규 worktree 추가 명령**:

```powershell
git worktree add -b feature/<num>-<short> ../worktrees/<short> main
cd ../worktrees/<short>
pnpm install                              # workspace symlink 재구성 — Post-Merge Workspace Sync 정합

# Workspace symlink 검증 (sedomain-abstractions-node 누락 빈발 사례 있음)
# 핵심 workspace 패키지가 의존 패키지의 node_modules에 symlink로 들어왔는지 확인
Test-Path packages\sedomain-doc-editor\node_modules\sedomain-abstractions-node
Test-Path packages\sedomain-doc-editor\node_modules\sedomain-abstractions

# 누락 시 강제 재설치
# pnpm install --force
```

**검증 실패 시그널** (글로벌 룰 `git-workflow.md` § Post-Merge Workspace Sync 정합):
- esbuild: `Could not resolve "sedomain-abstractions-node"` 등 workspace 패키지명
- tsc: TS2307 `Cannot find module 'sedomain-abstractions-node'`
- `packages/<x>/node_modules/`에 workspace symlink 부재 → `pnpm install --force` 재실행

**cleanup (PR 머지 후)** — `/from-feature` Step 6:

```powershell
git worktree remove ../worktrees/<short>
```

**디스크 부담 사전 안내**: per worktree ~2-3GB (node_modules + pnpm store + 빌드 산출물).

## Branch 명명 규약 (출력 결정)

| 입력 형태 | Branch 명 |
|---|---|
| case A (`#171`) | `feature/171-<short-kebab>` (예: `feature/171-frd-43-stale`) |
| case B (자유 텍스트) | `feature/<short-kebab>` (예: `feature/f-phase-ui-mockup`) |
| 묶음 다중 이슈 | `feature/<n1>-<n2>-<area>` (예: `feature/166-167-blocknote`) |

`<short-kebab>`은 PRD 제목 또는 이슈 title에서 추출 (kebab-case, 영문 위주, <30 chars).

## Oneliner Output Template

memory `feedback_prompt_oneliner_for_subsessions` (단일 코드 블록 + 가로 스크롤) + `feedback_session_handoff_prompt_compression` (10-20줄) 정합.

**중요 — oneliner 첫 토큰은 `/dev-flow` slash 의무**: 사용자가 sub-session 첫 메시지로 본 oneliner 그대로 paste 시 dev-flow skill 자동 진입 보장. `/dev-flow` 토큰 누락 시 사용자가 prefix 수동 추가해야 — Chain Breadcrumb 안내만으로는 자동 진입 안 됨.

```
/dev-flow [<area> #<num> <short-title> implement] /model sonnet → main 베이스 신규 feature/<num>-<short> 진입 (git checkout main && git pull --ff-only && git checkout -b feature/<num>-<short>) → state.json: .claude/handoff/<id>.state.json (baseline_sha=<sha>) → 작업 영역: <files> → PRD SSOT: <location> → 검증 단계 (재검증 의무): /iterative-retrieval (delta surface 0건 시 "no drift detected" 명시) + /council partial + /santa-method partial (baseline_sha 기준 diff) → 재검증 결과 설계 변경 발생 시 의무: 변경 영역 명시 + 관련 issue body/comment mutation (gh issue edit <num> --body-file 또는 gh issue comment <num> --body-file, 사용자 컨펌 후) + mutation 본문 self-check 의무(본문 내 #<숫자> 전수 grep → 실제 PR/Issue 번호면 그대로 OK + PR/Issue 접두 권장, 내부 식별자는 한국어 자연 표현 "변경 N번"·"옵션 N"·"작업항목 N번" 등으로 정정 — feedback_github_hash_linking_avoid + communication-style.md 정합) + state.json issue_mutations 영속 → 구현 + 검증 (tdd + code-review + security-review + build) → 단일 한글 commit "<type>(<scope>): <한글 설명> (Refs #<num>)" → git push -u origin feature/<num>-<short> → 본 이슈 산출 보고 코멘트 추가 (gh issue comment <num> — PR URL + scope + santa 결과 + cycle N carry-over, 본문 #<숫자> self-check 동일 적용) + state.json issue_mutations 영속 → MEMORY/phase_log 쓰기 금지 (state.json pending_memory_writes + issue_mutations buffer 활용, 메인 세션 /post-workflow가 phase_log·decision-log 영속) → /from-feature 호출 (사용자 직접 PR/merge/close). 정합 SSOT: feedback_no_agent_pr_creation, .claude/rules/git-collaboration.md (trunk-based 정본), feedback_no_git_add_dot, feedback_github_hash_linking_avoid, communication-style. 글로벌 룰: 중학생 수준 + 비유 배제 + "별도" 일관 표기 + 한글 commit + #<숫자> 내부 식별자 회피.
```

위 템플릿은 **구현 인계**용이라 `/model sonnet`이 박혀 있다. **설계·조사 인계**는 `/model fable`로 바꾸고, 뒷단(브랜치 생성 → 구현 → commit → push → `/from-feature`)을 산출물 경로(PRD·ADR 파일 위치 + `gh issue comment` 게시)로 교체한다. 판정 기준은 §"Sub-session 모델 라우팅 정책" 표 참조 — 모호하면 `fable`.

`/model` 토큰은 어느 경우든 oneliner 본문 첫 액션에 포함한다(누락 시 sub-session이 세션 기본 모델로 시작해 라우팅이 무효화됨).

## Chain Breadcrumb (Empath HIGH #1·#5 정합)

출력 마지막 라인: `Next: paste this into a new sub-session (the /dev-flow slash auto-triggers the dev-flow skill)` — 첫 사용 cognitive load 0.

## Resume

기존 state.json 발견 시 (`.claude/handoff/<id>.state.json` 존재):

- "resume" 옵션 → 이전 phase부터 재개
- "fresh" 옵션 → state.json 백업 (`<id>.state.json.bak`) 후 신규 시작

## OOS (v1.0)

- Hotfix 경로 (`--hotfix`) — 잔여 trigger T-Hotfix
- `/parallelize` skill (worktree 분리 자동화) — 잔여 trigger T-Parallelize

## 관련

- 메모리: `project_meta_skill_design` (본 design 이력 + 21 trigger ledger + 잔여 trigger 7건)
- 짝 skill (설계 핸드오프 분기): `~/.claude/skills/dev-flow/SKILL.md` (sub-session entry), `~/.claude/skills/from-feature/SKILL.md` (PR 마무리)
- 짝 skill (세션 인계 분기): `~/.claude/skills/list-up/SKILL.md` (활성 작업 surface — Session Handoff Mode S1에서 활용)
- 글로벌 룰: `~/.claude/rules/common/communication-style.md`, `git-workflow.md`, `post-workflow.md`
- 프로젝트 스키마: `.claude/handoff/schema.json` (세션 인계 모드는 state.json 미생성)
- oneliner 정합 메모리: `feedback_prompt_oneliner_for_subsessions`, `feedback_session_handoff_prompt_compression`