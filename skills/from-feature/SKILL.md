---
name: from-feature
description: feature 브랜치 마무리 skill — PR body 한글 초안 + agent push + 사용자 직접 PR/merge 가이드 + 머지 후 cleanup(브랜치·worktree 삭제는 사용자 PowerShell 직접 실행) + /post-workflow 체인 + MEMORY/vault batch flush + orphan branch scan. to-handoff와 짝 (시작↔끝). state.json phase 기반 재개 지원.
argument-hint: [feature/<name> | --cleanup-only | (blank = current branch)]
origin: local
---

# from-feature

feature 브랜치 마무리 — PR 생성·머지·이슈 close + 브랜치/worktree cleanup. agent는 push까지만 (memory `feedback_no_agent_pr_creation` 정합), PR create/merge/close는 사용자 직접.

> **삭제 권한 경계 (2026-07-29 사용자 지시)**: agent는 **브랜치 삭제와 worktree 삭제를 직접 실행하지 않는다**. 원격 branch 삭제(`git push origin --delete`)·로컬 branch 삭제(`git branch -D`)·worktree 삭제(`git worktree remove`, `Remove-Item`)는 모두 **PowerShell 명령 블록으로 출력**하고 사용자가 자기 환경에서 직접 실행한다. 권한 거부·실패 시 순서를 바꿔 재시도하지 않는다 (sedomain `.claude/rules/git-collaboration.md` §11 정합).

> **PR 상태 뮤테이션 경계 (2026-08-08 개정, R5)**: 같은 원칙으로 **draft 해제 행위 일체(`gh pr ready`·REST·GraphQL `markPullRequestReadyForReview` 경유 포함)·`gh pr merge`·`gh pr close`·`gh pr review --approve`·리뷰어 해제도 agent가 실행하지 않는다** — agent에 허용된 PR 상태·리뷰어 구성 변경 뮤테이션은 ★**Step 4.2 Copilot 리뷰 신청과 Step 4.3 사람 리뷰어 지정 두 행위이며, 둘 다 「추가」뿐이다**(2026-09-12 확장 — PO 지시 2026-09-08. **해제·제거는 종전대로 금지**)(**정본: §"사용자 직접 vs Agent 경계 매트릭스"** — 본문 각 단계는 포인터만 둔다). **sedomain `git-collaboration.md` §12의 "동일 맥락 명시 지시 1회 예외"는 draft 해제에는 적용하지 않는다** — 사용자 지시가 있어도 agent는 명령 텍스트 제시로 갈음한다. **적용 범위: PO 개인 세션 한정** — 본 파일은 `~/.claude/skills/`에만 있어 팀원·클라우드 세션에는 저장소 §12(1회 예외 포함)가 그대로 적용되고, 클라우드 루틴 세션은 GitHub 클론에서 시작해 이 스킬을 읽지 못해 자동 신청이 붙지 않는다(전역화는 저장소 §12 개정 사안 — PMO 2026-08-07 하네스 감사 권고 반영).

> 각주: PR 생성 정책은 프로젝트 룰이 우선한다 — 예: sedomain-ex-system-modeler는 저장소 `.claude/rules/git-collaboration.md` §12가 agent의 `gh pr create --draft` 생성을 허용(draft 해제·머지는 사용자). 해당 룰이 있는 프로젝트에서는 본 skill의 "PR create 사용자 직접" 서술 대신 프로젝트 룰을 따른다.

설계 background는 메모리 `project_meta_skill_design.md`.

## 입력 처리

| 형식 | 해석 |
|------|------|
| `/from-feature feature/171-frd-43-stale` | 명시 branch 지정 |
| `/from-feature` | 현재 branch 사용 (auto-detect) |
| `/from-feature --cleanup-only` | cleanup phase만 실행 (PR 머지 완료 후) |

## Phase 기반 재개

state.json (`.claude/handoff/<id>.state.json`) `from_feature.phase` 필드 기반:

| Phase | 의미 | 재개 동작 |
|---|---|---|
| `null` | 진입 안 함 | 1번부터 시작 |
| `pre-pr` | PR body 작성 + push 완료, PR 생성 대기 | Step 4부터 (사용자 PR create 명령 재출력) |
| `post-pr-pre-merge` | PR 생성 완료, Copilot 리뷰·CI 게이트·머지 대기 | Step 4.2 (Copilot 신청 확인 — 재개 시 선행) → 4.5 (trigger phrase 시) → 4.6 → 4.7 → 5 (조건 충족 시) |
| `post-merge-pre-cleanup` | 머지 완료, 종결 절차 대기 | Step 6(머지 확인+flush) → 7(/post-workflow — post_workflow_completed_at 있으면 skip) → 8(orphan scan) → 9(cleanup 블록 제시·검증·종결) |
| `done` | cleanup + /post-workflow 모두 완료 | "이미 종결" 보고 |

**Phase 갱신 필드 (선택 확장 — schema.json `from_feature` 영역 보강 권고)**:
- `copilot_review_processed_at` (ISO timestamp) — Step 4.5 완료 시점
- `ci_run_id` + `ci_passed_at` (ISO timestamp) — Step 4.7 완료 시점

본 필드는 머지 게이트 (Step 5) 진입 검증에 사용. 본 필드 부재 시 사용자 명시 skip 컨펌 의무.

`--cleanup-only` 플래그 = Step 6부터 직진 (phase 무시).

## Flow

```
1. Pre-flight (agent 자동 수행)
   ├── git branch --show-current → feature/* 확인
   ├── git status (clean 확인)
   ├── git log origin/main..HEAD --oneline (unpushed commits)
   ├── git diff origin/main...HEAD --stat (변경 파일 요약)
   ├── 이슈 번호 추출 (branch 명 또는 commit msg에서)
   ├── **Worktree detect** (S6 cleanup 입력):
   │   ├── `git rev-parse --show-toplevel` (현재 working tree root)
   │   ├── `git rev-parse --git-common-dir` 절대 경로 → `.git` 부분 제거 후 두 경로 비교
   │   ├── 다르면 worktree 환경 — `git worktree list --porcelain`에서 현재 branch 매칭 entry 추출
   │   ├── 같으면 메인 worktree
   │   └── 결과 → state.json `worktree.path` 갱신 (메인 worktree면 `null`, 아니면 절대 경로). schema.json §worktree.path 정합 — last-writer-wins, to-handoff 기록 overwrite 허용
   └── state.json 로드 (없으면 ad-hoc mode + 경고)

2. PR body 한글 초안 생성 (agent 자동)
   ├── 위치: /tmp/pr-body-<branch>.md
   ├── **Step 2.5 — PR template auto-discovery** (옵션 C — discovery 우선 + fallback 보강):
   │   ├── 본 프로젝트 PR template 경로 순서 detect:
   │   │   ① `.github/PULL_REQUEST_TEMPLATE.md`
   │   │   ② `.github/pull_request_template.md`
   │   │   ③ `docs/PULL_REQUEST_TEMPLATE.md`
   │   │   ④ root `PULL_REQUEST_TEMPLATE.md`
   │   ├── 발견 시 → base로 사용:
   │   │   ├── template 그대로 `/tmp/pr-body-<branch>.md`에 복사
   │   │   ├── HTML 코멘트(`<!-- ... -->`)는 보존 (GitHub render 시 invisible)
   │   │   ├── agent populate 영역:
   │   │   │   - `## 요약` — 작업 목적 한글 1~3문장
   │   │   │   - `## 변경 유형` — 해당 type 체크박스
   │   │   │   - `## 영향 범위` — 변경 파일 기반 패키지 체크박스
   │   │   │   - `## 변경 내역` — 파일·모듈·동작 단위 한글 (PR #204 Phase 표 · PR #226 매핑 표 · PR #228 결정 사항 추적 양식 참조)
   │   │   │   - `## 검증` — tsc / test / build / code-review / security-review 결과 인용
   │   │   │   - `## 결정 사항 추적` — council·santa·grill 결과 link (해당 시)
   │   │   │   - `## 후속 백로그` — known-followup 메모리 link
   │   │   │   - `## 관련 이슈` — Closes #<num> 또는 Refs #<num>
   │   │   │   - `## Target` — Base: main / Merge: squash-and-merge (작은 PR 빠른 머지 — trunk-based 정본 §2 정합)
   │   │   │   - ISO `<details>` block — 변경 유형 기반 우선 검토 특성만 사전 체크 (1.1~1.8 매트릭스는 `~/.claude/rules/common/quality-model.md` §2 정합)
   │   │   ├── 사용자 미작성 영역(스크린샷·테스트 계획 등) HTML 코멘트 그대로 보존
   │   │   └── log: "PR template 발견 — `<path>` base 사용"
   │   └── 미발견 시 → fallback 내장 양식 (generic) 사용 — 본문 §"Fallback PR Body 양식" 참조
   ├── 글로벌 룰 4종 검증 강제 (S8 흡수):
   │   ├── 중학생 수준 — 배경지식 없는 독자 이해 가능 (`~/.claude/rules/common/communication-style.md` §"출력 양식 일관 규칙")
   │   ├── 비유 배제 — 은유·직유 X
   │   ├── "별도" 일관 표기 — 관형사 "별" X (communication-style §"한국어 '별' 표기 규칙")
   │   ├── 한글 commit prefix 정합 (type(scope): 한글 설명) (`~/.claude/rules/common/git-workflow.md` §"PR Title Format")
   │   └── GitHub `#번호` PR/Issue 구분 명기 (communication-style §"본문 규칙" — `PR #200` · `Issue #225` 양식)
   ├── ISO 품질 특성 사전 매핑 (`~/.claude/rules/common/quality-model.md` §2):
   │   ├── 신규 기능 → 1.1 Functional + 1.7 Maintainability
   │   ├── 성능 최적화 → 1.2 Performance Efficiency
   │   ├── 외부 통합 → 1.3 Compatibility
   │   ├── UI/UX → 1.4 Interaction Capability
   │   ├── 버그 수정 → 1.5 Reliability
   │   ├── 인증·입력 처리 → 1.6 Security
   │   ├── 리팩토링 → 1.7 Maintainability
   │   └── 의존성·환경 → 1.8 Flexibility
   ├── 구성 (template 미발견 시 fallback 양식 채움):
   │   ├── 요약 (한글, 작업 목적)
   │   ├── 변경 파일 표 (file → 라인 변동)
   │   ├── 검증 (tsc / test / build / code-review / security-review 결과 인용)
   │   ├── 메모리 cross-ref (해당 시)
   │   └── Closes #<num> (Closes block SSOT — C3 정합)
   ├── **PR body 가독성·가시성 santa-loop (의무, 최소 1R, 머지 전 의무)**:
   │   ├── **Timing — 머지 전 의무 (CRITICAL)**:
   │   │   ├── 1차 실행: 본 Step 2 (PR body 초안 생성 직후, push 전)
   │   │   ├── 2차 실행 (조건부): PR 생성 직후 template auto-discovery 결과 반영 시 (Step 2.5에서 template 발견 후 본문 재구성된 경우)
   │   │   └── **머지 후 retroactive 실행 금지** — PR body history 어지럽힘 + 머지된 PR scope 정합 손상. 머지 후 발견 결함은 후속 PR로 처리.
   │   ├── **외부 트리거 대기 race 방지 (CRITICAL)**:
   │   │   ├── 외부 의존 (다른 세션의 PR template 보강·다른 sub-session 결과 인계 등) 대기 시 santa-loop 보류 가능
   │   │   ├── **보류 시 사용자 머지 보류 권고 의무** — santa-loop 미실행 상태 머지는 PR body 품질 손상 + 머지 후 retroactive 불가
   │   │   ├── 사용자 surface 양식: "외부 트리거 (<영역>) 대기 중 — santa-loop 미실행. 트리거 완료까지 머지 보류 권장."
   │   │   └── 외부 트리거 완료 후 santa-loop 1R 실행 → NICE 도달 → 머지 진행
   │   ├── /santa-loop 호출 — adversarial dual-review
   │   │   ├── Reviewer A focus — 가독성·구조 (섹션·표·체크박스 일관성)
   │   │   └── Reviewer B focus — 가시성·정합 (제목 강조·핵심 영역 누락·정합 룰)
   │   ├── 검토 영역:
   │   │   ├── 가독성 — 섹션 구조·표·체크박스 일관성, 영역별 명확 구분, 중학생 수준 어휘
   │   │   ├── 가시성 — 제목 강조, 핵심 영역 (Breaking Changes·후속 백로그·관련 이슈) 누락 회피, PR scope 한 눈에 인지 가능
   │   │   ├── 비유법 배제 정합 (communication-style.md §"출력 양식 일관 규칙")
   │   │   ├── GitHub `#번호` PR/Issue 구분 명기 정합 (communication-style.md §"본문 규칙")
   │   │   └── 내부 번호 한국어 자연 표현 정합 (communication-style.md §"본문 규칙")
   │   ├── NICE 도달까지 escalation 또는 1R 통과 + 사용자 컨펌 분기 (max 3R, escalation 시 사용자 결정 트리거 — santa-method §Phase 4 정합)
   │   └── 결과 영속 — /tmp/pr-body-<branch>.md 또는 `.claude/handoff/pr-body-<branch>.md` 갱신
   └── state.json from_feature.phase = 'pre-pr' 갱신

3. push (agent 자동, 사용자 컨펌 후)
   ├── **push 전 base 최신화 (의무)**: `git fetch origin main` 실행 후 `git status -sb`로 브랜치가 origin/main보다 behind인지 확인.
   │   ├── behind가 아니면 바로 push 진행
   │   └── behind면 rebase 먼저 → **rebase와 push를 한 호출에 묶지 않는다** (rebase가 충돌로 멈춰도 push는 rebase 이전 브랜치 ref를 그대로 올려, 그사이 main에 머지된 남의 변경을 되돌리는 PR이 된다 — 2026-08-04 실제 손실 사고: PR #924의 §9 재구성이 되돌아갈 뻔했다)
   ├── git push -u origin feature/<name>
   └── push 완료 → state.json from_feature.pushed_at 기록

4. 사용자 PR create 명령 출력 (사용자 직접 실행)
   ├── **이슈 변경 필요성 체크 (case 무관 의무, PR create 직전 영역)**:
   │   ├── 관련 이슈 매핑 + 본문 현재 상태 read:
   │   │   ├── PR가 닫을 이슈 + 참조할 이슈 list (branch 명·commit msg에서 추출)
   │   │   └── `gh issue view <N> --json body,labels,milestone` — 본문 outdated 영역 검색
   │   ├── 변경 필요성 검사 (LLM 추론, false positive 가능):
   │   │   ├── 본 PR 변경 영역이 이슈 Success Criteria 일부 충족 시 → 체크박스 정정 권고
   │   │   ├── 이슈 본문 안 `#번호` 표기 outdated 영역 (다른 PR/Issue로 대체된 영역) → 정정 권고 (feedback_github_hash_linking_avoid 정합)
   │   │   └── 이슈 scope 변경 (분리 결정 시점) → body 갱신 권고
   │   ├── 사용자 surface 양식 (변경 필요성 발견 시 paste):
   │   │   ├── (a) Success Criteria 일부 충족 — 체크박스 정정 권고 (`gh issue edit <N> --body-file <갱신>`)
   │   │   ├── (b) outdated `#번호` 표기 정정 (feedback_github_hash_linking_avoid 정합) + 변경 영역 명시
   │   │   ├── (c) scope 변경 — body 갱신 권고 (분리 결정 시점·범위·이유 명시)
   │   │   └── (d) 변경 불필요 — PR 산출 보고 코멘트만 추가 (`gh issue comment <N>`)
   │   ├── 사용자 컨펌 후 mutation 진행 — agent는 권고만, 사용자 직접 실행 (feedback_no_agent_pr_creation 정합. to-handoff Step 9.5 e1·e2 예외 영역 별도 검토)
   │   ├── **이슈 영속 양식 정합** (sub-session 설계 산출·PR 산출 보고): `[[feedback_subsession_design_artifact_persist_via_comment]]` 정합 — 코멘트 통일 + body 정정 예외 e1·e2만 + PRD 내부 문서 명시 (코멘트 첫 영역에 `.claude/PRPs/plans/<num>-...prd.md` 내부 자료 명시 필수)
   │   └── 변경 불필요 또는 mutation 완료 시 다음 sub-step 진행
   ├── **자동 close 기본 동작 (trunk-based)**: PR base=main (기본 브랜치)이므로 PR body `Closes #<num>` 키워드만으로 머지 시 이슈 자동 close 작동 (GitHub 기본 동작). dev-기반에서 필요했던 리포 설정·Development link 수동 연결 등 우회 장치 불필요.
   ├── **양쪽 형식 동시 제공 의무** — 사용자 환경(PowerShell 1차 + bash 2차) 양쪽 모두 ready-to-paste 작동 보장.
   │   PowerShell `` ` `` line continuation을 bash가 인식 못 해 인자 누락 사고 회피. `--base main` 명시 유지 (기본 브랜치라도 명시로 의도 고정).
   │
   ├── **Copilot 리뷰어 포함 판정 — ★2026-09-12부터 이 단계에서 하지 않는다**: 세 템플릿에 `--reviewer`가
   │   없으므로 「뺀 형태로 출력」할 대상이 사라졌다. 판정은 **Step 4.2가 전담**한다(문서 전용 PR = 생략,
   │   그 외 = 포함, 사용자 명시 지시 최우선). 생략 판정이면 Step 4.2가 사유를 1줄 보고한다.
   │   ★**사람 리뷰어 계획은 이 단계에서 고지·승인받는다** — 실제 지정은 Step 4.3이 한다(계획에 없는 인물은 지정하지 않는다).
   │
   ├── 권고안 1 — PowerShell (1차 사용 환경):
   │   ```powershell
   │   gh pr create --draft `
   │     --base main `
   │     --head feature/<name> `
   │     --title "<commit subject 한글>" `
   │     --body-file .claude/handoff/pr-body-<branch>.md
   │   ```
   │
   ├── 권고안 2 — bash / MINGW64 / WSL:
   │   ```bash
   │   gh pr create --draft \
   │     --base main \
   │     --head feature/<name> \
   │     --title "<commit subject 한글>" \
   │     --body-file .claude/handoff/pr-body-<branch>.md
   │   ```
   │
   ├── 권고안 3 — Shell-agnostic 단일 라인 (양쪽 환경 fallback):
   │   `gh pr create --draft --base main --head feature/<name> --title "<...>" --body-file .claude/handoff/pr-body-<branch>.md`
   │
   │
   ├── ★**생성 명령에 `--reviewer`를 넣지 않는다** (2026-09-12 — PO 지시 2026-09-08): 리뷰어는 **생성 뒤** Step 4.2(코파일럿)
   │   → Step 4.3(사람) 순서로 REST로만 붙인다. 생성 시점에 붙이면 사용자가 UI 버튼으로 코파일럿을 뒤에 추가하게 되고,
   │   그 순간 **사람 리뷰어 요청이 교체로 사라진다.** 붙이는 자리를 한 곳으로 모으는 것이 순서 강제의 수단이다
   ├── 경로 표기: `/tmp/` Unix 표기 회피 — `.claude/handoff/pr-body-<branch>.md` 프로젝트 영역 사용
   │   (기존 영속 패턴 `pr-body-eslint-phase0-shared-config.md`·`pr-body-hwpx-bundle.md`·`pr203-body-2026-05-25.md` 정합).
   ├── `--title` 인자 필수 — gh CLI는 commit subject 자동 추출 안 함. 명시 누락 시 사용자에게 대화형 prompt 발생.
   ├── "Warning: N uncommitted changes" 안내 — PR body / tmp comment buffer는 working tree 잔존 정상 (PR 생성 무관).
   │   git status에서 untracked로 표시되어도 무시 가능. 단 본 sub-session이 작성한 코드 변경이라면 commit 누락 — 별도 확인.
   ├── **PR 레이블 적용 (PR 생성 직후, 사용자 직접 — agent 권고만)**:
   │   ├── agent 권고 — 본 PR scope + repo 사용 가능 라벨 매칭:
   │   │   ├── `gh label list --json name,description --limit 100` — repo 라벨 조회
   │   │   ├── 본 PR scope 기반 후보 추천:
   │   │   │   - fix 성격 → `bug`
   │   │   │   - feature 성격 → `enhancement`
   │   │   │   - PRD §1·메모리에 P0/P1/P2 명시 시 우선순위 라벨
   │   │   │   - 프로젝트 default 라벨 (예: `sedomain-modeling`)
   │   │   │   - 도메인 라벨 (예: `area:settings`·`source:internal-usability` — 본 PR scope 정합 시)
   │   │   └── 부적합 라벨 명시 회피 — `documentation`·`ready-for-agent` 등 의미 부적합
   │   ├── 사용자 직접 적용:
   │   │   ```bash
   │   │   gh pr edit <N> --add-label "<label1>,<label2>,..."
   │   │   ```
   │   ├── 적용 후 검증:
   │   │   `gh pr view <N> --json labels --jq '.labels | map(.name) | join(",")'`
   │   └── 기존 PR 정합 확인 권장 (선택):
   │       `gh pr list --state merged --label <후보> --limit 5` — 같은 라벨 사용 PR 확인
   │
   ├── **Copilot 리뷰 처리 (manual trigger 분리 — Step 4.5에서 별도 처리, 2026-05-29 결정)**:
   │   PR 생성 직후 자동 fetch·표·resolve 영역 폐기. 사용자가 GitHub UI에서 Copilot 리뷰 manual 요청 후, trigger phrase ("코파일럿 리뷰 대응" / "코파일럿 리뷰 처리" / "코파일럿 리뷰 반영") 전송 시 Step 4.5 진입. CI 실행은 Step 4.7에서 의무 (Copilot 처리 완료 후, 머지 전).
   │   리뷰 **요청**은 Step 4.2가 자동 수행한다 (2026-08-08 개정) — 2026-05-29에 폐기한 것은 '결과 자동 수집'이며 그 폐기는 유지된다.
   │
   ├── **워크트리 조기 정리 — 폐기 (2026-08-03 사용자 지시로 정정)**:
   │   ├── 2026-07-29에 "PR 등록 직후 워크트리 정리"를 넣었으나 **철회한다. 워크트리는 머지될 때까지 남긴다.**
   │   ├── 사용자 지시 (2026-08-03, verbatim): "워크트리는 머지되기 전까지는 리뷰 등으로 수정이 발생할 수 있으니 로컬본은 남겨둬야해."
   │   ├── 사유: PR 등록과 머지 사이에 Copilot 리뷰 대응(Step 4.5)·CI 실패 수정(Step 4.7)·리뷰어 요청 반영이 들어간다. 그때 워크트리가 없으면 재생성해야 하고 모노레포라 체크아웃만 1만 파일이 넘는다. PR #925에서 실제로 이 비용을 치렀다(등록 직후 정리 → 몇 분 뒤 Copilot 리뷰 2건 → 재생성).
   │   ├── 병렬 작업 모드(`feedback_worktree_first_parallel_mode`)에서 슬롯이 부족하면 **사용자가 판단**한다 — agent가 먼저 조기 정리를 제안하지 않는다.
   │   └── 워크트리 정리는 Step 6(머지 확인 후)에서만 한다. 정본: 메모리 `feedback_worktree_keep_until_merge`.
   │
   ├── 사용자 PR URL 보고 대기
   ├── **타이틀 반영은 SessionStart 훅 담당 (agent 조치 없음)** — `pr_url`을 state.json에 기록하면 그걸로 끝. `session-title-sync.js`(SessionStart 훅, `~/.claude/settings.json` 등록)가 다음 세션 시작/재개(`/resume`)/초기화(`/clear`)/압축(`/compact`) 시점에 `[Issue #N][PR #M]`을 자동 구성한다. **PR 생성 직후 그 자리에서 즉시 반영되지는 않는다** — SessionStart만 세션 타이틀 설정을 지원하고 이 이벤트는 세션 경계에서만 발동하기 때문(공식 문서 확인, 2026-08-07). 즉시 반영이 필요하면 사용자가 `/clear` 또는 `/compact`로 세션 경계를 만들어야 함.
   └── state.json from_feature.phase = 'post-pr-pre-merge' + pr_url 기록 (자동 close 여부는 runtime 재조회 — `gh pr view <num> --json closingIssuesReferences`로 `Closes #N` 인식 확인. schema 캐싱 회피 — santa-method round 1 NAUGHTY 정합)

4.2. Copilot 리뷰 신청 확인·보완 (agent 자동 — PR URL 보고 직후. 재개 세션은 본 단계 선행)
   ├── **판정 (신청 대상 여부)**:
   │   ├── 사용자 명시 지시("Copilot 리뷰 생략" / "신청해줘")가 항상 최우선
   │   ├── **문서 전용 PR** — 변경 파일 전부가 CI paths-ignore 범위 안 → 자동 생략.
   │   │   ├── 판정 시점에 `.github/workflows/ci.yml`의 paths-ignore를 **실측 Read해 대조** (참고 스냅샷 2026-08-07:
   │   │   │   `**/*.md`·`docs/**`·`evals/**`·`.claude/**`·`.gitignore`·`.github/ISSUE_TEMPLATE/**`. 하드코딩 의존 금지 — ci.yml이 paths-filter 전환을 예고)
   │   │   ├── **sedomain 한정 판정** — 근거("문서 전용 = CI run 없음 = auto-merge 미발동 = 저위험")가 sedomain 구성 의존.
   │   │   │   타 프로젝트·확인 불가 시 판정하지 않고 **신청 쪽**
   │   │   └── 생략 시 1줄 보고("문서 전용 PR — Copilot 신청 생략") + state.json `copilot_review_skipped = "docs-only"` 기록 (사용자 이의 시 즉시 신청 전환)
   │   ├── LLM 추론 판정("동작 변경 없음" 등) 금지 — council 2026-08-07 3/3 기각
   │   └── 그 외 전부 → 신청 대상 (모호하면 신청 쪽 — 생략 실패=리뷰 1회 낭비 vs 신청 실패=결함 유출 비대칭)
   ├── **확인 (판정 정본은 GitHub API, state.json 아님)**:
   │   ├── `gh pr view <N> --json reviewRequests,reviews`
   │   ├── reviewRequests에 Copilot 존재 **OR** reviews에 `copilot-pull-request-reviewer` 제출 이력 존재 → 완료 간주, 신청하지 않음
   │   └── ⚠ reviewRequests 단독 판정 금지 — Copilot이 리뷰를 제출하면 요청이 소진되어 목록에서 빠진다. reviews를 함께 보지 않으면 "부재" 오판 → 재신청 → 불필요한 재리뷰 루프
   ├── **신청 (둘 다 부재 + 신청 대상일 때만, 1회)**:
   │   ├── ★주 경로 (2026-09-06 교체 — PMO 채택, sedomain #17 회부): `gh api -X POST repos/:owner/:repo/pulls/<N>/requested_reviewers -f "reviewers[]=copilot-pull-request-reviewer[bot]"`
   │   │   (REST는 **추가**다 — 기존 사람 리뷰어 요청을 보존. PR #1038 실증 2026-08-07)
   │   ├── 대체 1회 — **`gh pr view <N> --json reviewRequests`가 빈 배열일 때만**: `gh pr edit <N> --add-reviewer "@copilot"`
   │   │   ⚠ `--add-reviewer`는 이름과 달리 **교체**다 — 기존 사람 리뷰어 요청을 지우고 timeline에 `review_request_removed`를 남긴다(sedomain 실측 2026-08-22·09-04, 사내 PR에서 `@<리뷰어>` 요청 삭제 → REST로 복구). 규칙(`git-collaboration.md` §12)에 이미 적혀 있었는데도 걸렸다 — **스킬이 그 명령을 손에 쥐여 주는 한 규칙은 못 막는다**. 그래서 주 경로 자체를 바꿨다
   │   ├── 재조회로 reviewRequests 반영 검증
   │   └── state.json `from_feature.copilot_review_requested_at = <ISO>` 기록 (기록용 — 판정 근거로 쓰지 않는다)
   ├── **둘 다 실패 시 (권한·gh 구버전·Enterprise Server 등)**: 재시도 금지. fail-open — 실패 원인 + 수동 명령(위 두 형태 또는 GitHub UI 경로) 제시,
   │   state.json `copilot_review_request_failed = <사유>` 기록 후 진행 차단 없이 대기
   ├── **신청 후 대기 (R3 — CRITICAL, 2026-09-20 개정: Copilot 한정 완화)**: 금지의 대상은 **사람 리뷰**다. (2026-11-25 씽크북판에서 합침)
   │   ★**가르는 축은 「기다리는 대상이 기계인가 사람인가」** — 기계는 반드시 오고 끝난 시점이 판정되지만, 사람은 둘 다 성립하지 않는다.
   │   ├── **사람 리뷰 — 종전대로 폴링 금지** (2026-05-29 결정 그대로). 며칠이 걸릴 수 있어 대기가 성립하지 않는다.
   │   │   사용자가 "리뷰 왔어"라고 알려 줄 때 시작한다. **편의를 이유로 뒤집지 않는다.**
   │   ├── **Copilot 리뷰 — 워크플로 run 종료까지 대기 허용**. 신청하면 `Running Copilot Code Review` **워크플로 run 이 생성**되고
   │   │   그 run 의 완료가 리뷰 도착의 기계 신호다. 2026-09-20 실측(PR #2128): 신청 `00:20:03` → run 생성 `00:20:11`
   │   │   → 완료 `00:23:11`(**3분 0초**) → 그 시점에 리뷰 1건·인라인 3건이 이미 도착해 있었다.
   │   │   ├── 대기는 **백그라운드 실행**으로 한다 — 세션을 붙잡지 않는다:
   │   │   │   `until gh run list --branch <브랜치> --json name,status --jq '.[]|select(.name=="Running Copilot Code Review")|.status' | grep -q completed; do sleep 30; done`
   │   │   ├── **상한 15분.** 넘으면 대기를 끝내고 사용자에게 보고한 뒤 trigger phrase 를 기다린다(fail-open — 진행을 막지 않는다)
   │   │   ├── **run 이 아예 안 생기면 기다리지 않는다** — 신청이 안 걸린 것이므로 즉시 보고한다.
   │   │   │   ⚠ 판정은 `gh run list` 로 한다 — `reviewRequests` 는 Copilot 을 빈 배열로 보여 줄 수 있다(Step 4.2 위 주의 참조)
   │   │   └── state.json `from_feature.copilot_review_run_completed_at = <ISO>` 기록(선택 필드)
   │   └── ★**완화된 것은 「언제 시작하는가」뿐이고 「무엇을 하는가」는 그대로다** — Step 4.5 의 평가·사용자 컨펌·응답 코멘트·resolve 절차를
   │       한 단계도 건너뛰지 않는다. 2026-05-29 결정이 막으려던 것은 **사람 판단 없는 자동 수용**이지 대기 자체가 아니었다.
   │       trigger phrase 진입 경로도 그대로 살아 있다 — 사용자가 먼저 말하면 run 대기를 건너뛰고 바로 Step 4.5 로 간다
   │   종전 (2026-09-20 완화 전, 사람 리뷰에는 그대로 유효): 리뷰 도착 폴링·자동 fetch 금지 (2026-05-29 결정 유지 — 폐기된 것은 '결과 자동 수집'이며
   │   본 단계의 '요청 행위'와 다르다). 즉시 정지하고 trigger phrase("코파일럿 리뷰 대응/처리/반영")로 Step 4.5 진입을 기다린다
   ├── **Step 4.7 진입 조건 정합**: 자동 생략(`copilot_review_skipped`) 시 Step 4.7의 "사용자 명시 생략 컨펌"과 동급 인정
   ├── 계정 컨텍스트: PR·리뷰 조작은 gh(회사 계정), 커밋·브랜치는 git(개인 저자) — 정본 `~/.claude/rules/common/git-workflow.md` §계정 세팅 (여기 재서술 금지)
   └── **권한 경계 (R5)**: 허용·금지의 **정본은 §"사용자 직접 vs Agent 경계 매트릭스"** — 본 단계가 실행할 수 있는 것은 매트릭스
       "Copilot 리뷰 신청" 행(주/대체 두 형태)뿐이다. draft 해제·머지·클로즈·리뷰 승인·리뷰어 해제는 행위 기준 일체 금지(서두 blockquote).
       기존 Step 4.5의 응답 코멘트·thread resolve(`gh api`, 사용자 항목별 컨펌 후)는 별개 층위로 종전 유지

4.3. 사람 리뷰어 지정 (agent 자동 — ★**Step 4.2 뒤에만**. 2026-09-12 신설, PO 지시 2026-09-08)
   ├── **왜 순서가 고정인가**: 코파일럿을 UI 버튼으로 **나중에** 붙이면 사람 리뷰어 요청이 사라진다 — 두 경로가 리뷰어 목록을
   │   더하는 것이 아니라 **바꾸기** 때문이다. PO 지시 원문: *"draft-pr 생성 후에 copilot 리뷰부터 요청하고 리뷰어를 다음에
   │   지정하면 기존 리뷰어들이 삭제되지 않음 … 그럼 사용자 입장에서도 코파일럿 버튼을 누를 필요가 없어지니까 근본적인 원인이
   │   제거 되는 것 같네."*
   │   ⇒ ★**경고문을 더 쓰지 않고 순서를 스킬이 정한다.** 규칙(`git-collaboration.md` §12)에 「`--add-reviewer`는 교체다」가
   │   이미 있었는데도 사내 PR에서 걸렸다 — 규칙은 읽는 시점이 실행 시점이 아니고, **스킬은 실행 시점에 명령을 손에 쥐여 준다.**
   │   Step 4(생성)에서 `--reviewer`를 뺀 것도 같은 이유다: 리뷰어를 붙이는 자리를 4.2·4.3 두 곳으로 모아 순서가 고정된다
   ├── **대상**: Step 4에서 **이미 고지·승인받은 리뷰어 계획**. ★그 자리에서 새로 고르지 않는다 — 계획에 없으면 사용자에게 묻는다
   ├── **명령 (REST · 한 명씩)**: `gh api -X POST repos/:owner/:repo/pulls/<N>/requested_reviewers -f "reviewers[]=<login>"`
   │   ├── ★**`@` 접두를 붙이지 않는다** — 붙이면 GraphQL 로그인 조회가 실패해 **리뷰어 지정만 조용히 빠진다**(PR 자체는
   │   │   성공하므로 놓치기 쉽다. 학습 자산 `gh-reviewer-flag-rejects-at-prefix`, PR #1649 실증)
   │   ├── ★**`gh pr edit --add-reviewer`도, `--reviewer` 반복도 쓰지 않는다** — 전자는 **교체**이고 후자는 **마지막 한 명만** 반영된다
   │   └── 팀 리뷰어는 `-f "team_reviewers[]=<slug>"`
   ├── **확인 (★`reviewRequests` 단독 판정 금지)**: timeline의 `review_requested` 이벤트로 본다 —
   │   `gh api repos/:owner/:repo/issues/<N>/timeline --jq '[.[]|select(.event=="review_requested")|.requested_reviewer.login]'`
   │   코파일럿이 리뷰를 제출하면 요청이 소진돼 `reviewRequests`에서 빠지므로 그 목록만 보면 **「부재」로 오판**한다(Step 4.2의 같은 함정)
   ├── ★**리뷰 처리 후 재확인 1회 (2026-09-13 신설 — sedomain 회부 6번 조건부 채택)**: Step 4.5/4.6에서 코파일럿 리뷰를 처리한 뒤,
   │   위 timeline 명령을 **한 번 더** 돌려 Step 4.3에서 붙인 사람이 전부 남아 있는지 본다. 빠진 사람이 있으면 **REST로 다시 넣는다**(같은 명령).
   │   ⚠**무조건 「복원 절차」를 두지 않는다** — 회부서는 *"리뷰 제출로 기존 리뷰어 요청이 전부 소비된다"*며 기록→요청→복원 3단계를 제안했으나,
   │   ★**빠짐의 원인이 「제출로 소진」이 아니라 「`--add-reviewer` 교체」였다**(학습 자산 `gh-reviewer-flag-rejects-at-prefix` §추기 — PR #1644에서 이미 리뷰를 제출한 사람이 교체로 빠졌다).
   │   2026-09-12 개정으로 **주 경로가 REST(추가)이고 생성 명령에서 `--reviewer`를 뺐으므로 그 원인은 제거됐다.** 남은 것은 UI 경로 등 외부 요인뿐이라
   │   **확인 한 번**으로 족하고, 3단계 절차는 아직 일어나지 않은 일에 대한 장치다(YAGNI). 확인에서 실제로 빠짐이 나오면 그때 절차로 올린다
   ├── ★**원 리뷰어 생존 확인 — 빠졌으면 재지정** (2026-09-20 신설, agent 자동. 2026-11-25 씽크북판에서 합침 — 위 「리뷰 처리 후 재확인 1회」의 timeline 판정 보강):
   │   │   리뷰 처리가 끝나면 **사람 리뷰어가 그대로 있는지** 확인한다. Copilot 요청이 UI 로 들어간 회차에서는 무료 플랜 인원 제한에
   │   │   걸려 기존 사람 리뷰어가 밀려나 있을 수 있다(`git-collaboration.md` §12 — 그래서 요청 순서를 Copilot 먼저로 둔다).
   │   │   ├── **판정은 timeline 으로 한다.** `reviewRequests` 는 요청 이력을 보여 주지 않아 「원래 있었는데 빠진 것」을 못 가른다.
   │   │   │   한 줄로 실행(역슬래시 줄바꿈은 PowerShell 에서 실패):
   │   │   │   `gh api repos/:owner/:repo/issues/<PR번호>/timeline --paginate --jq '.[]|select(.event|test("review_request"))|"\(.created_at) \(.event) 대상=\(.requested_reviewer.login) 행위자=\(.actor.login)"'`
   │   │   ├── `review_request_removed` 가 **0건이면 재지정할 것이 없다** — 그대로 Step 4.6 으로 간다(없는 일을 만들지 않는다).
   │   │   │   2026-09-20 실측(PR #2128, Copilot 먼저 요청): 제거 0건 · 사람 2명 생존 → 재지정 불요.
   │   │   │   반례 2026-09-18(PR #2095, 사람 먼저): 같은 초에 2명 제거 → 재지정 필요했다
   │   │   ├── 제거가 있으면 **REST 로 한 명씩** 되살린다 — `--add-reviewer` 는 교체라 쓰지 않는다(위 Step 4.2 주 경로와 같은 이유):
   │   │   │   `gh api -X POST repos/:owner/:repo/pulls/<N>/requested_reviewers -f "reviewers[]=<handle>"`
   │   │   └── ⚠ **제거를 보고 「그 명령의 부작용」이라 단정하지 말 것** — 같은 초의 제거·추가는 명령 부작용과 사람의 의도적 조작이
   │   │       똑같이 보인다. **행위자(`actor.login`)를 본다.** 사람이 뗀 것이면 되살리지 말고 사용자에게 확인한다
   │   │       (2026-09-05 에 이 자리를 「명령 부작용」으로 단정했다가 행위자 확인으로 철회한 전례가 있고, 2026-09-15 에 같은 오판이 재발했다)
   ├── **권한 경계**: ★**추가만 허용 · 해제(remove)는 금지.** 이 사고의 피해가 「지워진 것」이었으므로 지우는 권한은 주지 않는다.
   │   정본은 §"사용자 직접 vs Agent 경계 매트릭스"
   └── ⚠**미측정 1건 (첫 적용 회차에 재고 이 줄을 갱신한다)**: PO 지시의 「코파일럿 **lite**」를 REST로 고를 수 있는지 재지 않았다
       (sedomain #17 회부 §6). REST 신청이 UI 버튼과 같은 검토 수준인지 확인되지 않았다 — 다르면 그 회차에 PMO로 회부한다

4.5. Copilot 리뷰 manual handler (trigger phrase 진입, agent 자동 + 사용자 컨펌)
   ├── **진입 조건 (경로 2개 — 둘 중 먼저 성립하는 쪽)** (2026-11-25 씽크북판에서 합침 — 종전 「trigger phrase 고정 매칭」 단일 경로에 (가) run 완료 자동 진입을 더함):
   │   ├── Step 4.2 자동 신청(또는 사용자 manual 요청) → Copilot 리뷰 완료
   │   ├── **(가) run 완료 자동 진입** (2026-09-20 신설 — Step 4.2 R3 완화와 한 쌍):
   │   │   Step 4.2 의 백그라운드 대기에서 `Running Copilot Code Review` run 이 `completed` 가 되면 본 단계로 바로 들어간다.
   │   │   ⚠ **자동인 것은 진입뿐이다** — 아래 평가·사용자 컨펌·응답 코멘트·resolve 는 그대로 전부 거친다.
   │   │   ⚠ ★**인라인 코멘트가 0건인 것은 「지적 없음」이 아니다 — 개요 산문을 먼저 읽는다** (2026-10-19 개정).
   │   │       종전 문언은 *"run 이 completed 인데 인라인 코멘트가 0건이면 「지적 없음」이며 Step 4.6 으로 넘긴다"* 였고,
   │   │       **그대로 적용하면 실제 결함을 통째로 넘긴다.** Copilot 은 좌표를 못 잡는 지적(문서 서술이 코드와 다름 등)을
   │   │       **개요 산문에만** 적고 인라인을 0건으로 둔다. 심지어 구조화 필드가 `No open issues` 여도 산문은 정정을 요구한다.
   │   │       ├── **판정 순서**: ①인라인·스레드 0건을 세 축으로 확인(`pulls/<N>/comments` · 리뷰별 `reviews/<id>/comments` ·
   │   │       │   GraphQL `reviewThreads`) ②**리뷰 본문(개요)의 산문과 판정 등급을 읽는다** ③산문이 **검증 가능한 주장**을
   │   │       │   하고 있으면(「A 가 실제 구현과 다르다」 류) 그 주장을 **코드로 대조**한 뒤 평가표에 올린다
   │   │       ├── **판정 등급이 「Needs a closer look」·「Request changes」면 인라인 0건이어도 넘기지 않는다.**
   │   │       │   「Looks good」 + 인라인 0건 + 산문에 주장 없음, 이 셋이 모두 성립할 때만 Step 4.6 으로 직진한다
   │   │       ├── 산문이 좌표를 주지 않으므로 **대조 대상을 내가 뽑아야 한다** — 내가 이 PR 에서 주장한 문장들(doc·PR 본문의
   │   │       │   "~한다" 서술)을 목록으로 만들고 각각을 코드와 맞춰 본다. 파일·행이 문턱을 넘으면 조사 서브에이전트
   │   │       │   (`model: "sonnet"`)에 「문장 ↔ 코드」 대조만 맡기고 **판정은 세션이 한다**
   │   │       └── **스레드가 없으면 응답은 PR 일반 코멘트로 한다**(`gh pr comment`) — resolve 할 스레드가 애초에 없다.
   │   │           이때도 지적별 처리 결과(수용/미수용·근거)를 남기는 의무는 그대로다
   │   │       ★**실증 (2026-10-19 · PR #2815)**: 인라인 0건 · `No open issues` · 등급 「Needs a closer look」 · 산문 한 문장
   │   │       (*"검증 근거와 초기화·쪽 나눔 동작 설명이 실제 구현과 달라 정정이 필요합니다"*)였다. 대조하니 **세 갈래 모두
   │   │       사실**이었다 — 초기화가 구성형 슬롯 전용인데 한정 없이 적혔고, 서로 다른 두 근거가 한 문장에 묶였고,
   │   │       배선 좌표·심볼 이름 2건이 틀렸다. 종전 조항대로면 셋 다 통과했다
   │   ├── **(나) trigger phrase 진입** (종전 유지). 사용자가 먼저 말하면 run 대기를 건너뛰고 즉시 진입. 정확 매칭 (fuzzy X, false positive 회피):
   │   │   - "코파일럿 리뷰 대응" / "코파일럿 리뷰 대응해줘"
   │   │   - "코파일럿 리뷰 처리" / "코파일럿 리뷰 처리해줘"
   │   │   - "코파일럿 리뷰 반영" / "코파일럿 리뷰 반영해줘"
   │   └── 두 경로가 모두 불발이면 본 단계 미실행 — Step 4.7 CI 게이트 진입 차단
   │       (Copilot 리뷰 요청 안 한 경우는 사용자 명시 "Copilot 리뷰 생략" 컨펌 후 skip 가능)
   │
   ├── **리뷰 fetch (agent 자동)**:
   │   ├── 상위 리뷰: `gh pr view <N> --json reviews --jq '.reviews[] | select(.author.login=="copilot-pull-request-reviewer")'`
   │   ├── inline 코멘트: `gh api repos/:owner/:repo/pulls/<N>/comments --jq '.[] | {id, path, line, body}'`
   │   └── thread 상태: `gh api graphql -f query='query { repository(owner:"OWNER", name:"REPO") { pullRequest(number:<N>) { reviewThreads(first:20) { nodes { id isResolved comments(first:1) { nodes { databaseId path body } } } } } } }'`
   │
   ├── **피드백 표 (agent 정리, 무조건 수용 금지 — 평가 강제)**:
   │   각 코멘트당 다음 6 컬럼 표로 사용자에게 paste:
   │
   │   | 번호 | 영역 (path:line) | Copilot 지적 | 평가 + Severity | 검증 trigger | 권고 처리 |
   │
   │   ├── **평가 컬럼**:
   │   │   - 타당 (CRITICAL / HIGH / MEDIUM / LOW)
   │   │   - false positive — reasoning 명시
   │   │
   │   ├── **검증 trigger 컬럼 (council/santa-method 추천 기준 — Severity + 카테고리 조합)**:
   │   │   조건: Severity CRITICAL/HIGH AND 다음 카테고리 중 하나
   │   │   - security 영향 (입력 검증·인증·secret·sandbox·sanitize)
   │   │   - architecture impact (계층 경계 변경·SSOT 변경·인터페이스 변경)
   │   │   - breaking change (외부 API·schema·wire protocol)
   │   │   - 다른 영역 wide impact (5+ 파일·다른 패키지 영향)
   │   │
   │   │   표시 결과:
   │   │   - `/council` 권고 — 4 voice 다관점 검토 (architecture·trade-off 있는 영역)
   │   │   - `/santa-method` 권고 — adversarial dual-review (security·breaking change·wide impact)
   │   │   - 직접 수용 — MEDIUM/LOW + 단순 fix (검증 trigger 부재)
   │   │   - reject — false positive
   │   │
   │   └── **권고 처리 컬럼 (3 경로 — 응답 코멘트 의무, 사일런트 resolve 금지)**:
   │       사용자 룰 (2026-05-29) — fix commit 했으면 코파일럿 코멘트 + resolve까지, fix 안 했으면 그 사유를 코멘트로 등재. 응답 없는 resolve는 trail 단절 + 리뷰어 처리 결과 인지 불가.
   │       - (a) 본 PR scope 내 + 정합 → fix commit + push + **응답 코멘트 (commit SHA 인용 의무)** + resolve
   │         · ⚠️ **케이스 (다) 체크아웃 없는 브랜치**(Step 9 참조 — `worktree.path` = null + 메인 저장소 체크아웃 무접촉)에는 이 경로가 **그대로 성립하지 않는다.** 작업트리가 없어 `git add` 할 대상이 없다. fix commit 은 plumbing 으로 만든다 — 학습 스킬 `plumbing-commit-preserves-foreign-checkout` 참조(`hash-object -w` → 임시 `GIT_INDEX_FILE` + `read-tree` → `update-index` → `write-tree` → `commit-tree` → `update-ref` → push). **체크아웃하지 말 것** — 다른 세션 작업트리를 안 건드리려고 그 방식으로 만든 브랜치다 (2026-08-17 PR #1263 실증)
   │       - (b) cycle 또는 별도 PR scope → **응답 코멘트 (carry-over 사유 명시 의무 — 별도 PR/이슈 번호·예상 일정 인용)** + resolve
   │       - (c) false positive → **응답 코멘트 (reasoning 명시 의무 — 왜 false positive인지 근거)** + resolve 또는 unresolved 유지 (재검토 유도)
   │
   ├── **사용자 컨펌 (AskUserQuestion)**:
   │   - 표 paste 후 각 항목별 처리 옵션 (a/b/c) 컨펌
   │   - 검증 trigger (`/council` 또는 `/santa-method`) 표시 항목은 직접 수용 전 검증 skill 호출 권고
   │   - 사용자가 검증 skill 호출 거부 + 직접 수용 결정 시 위험 영역 (검증 생략 사유) 명시 후 진행
   │
   ├── **검증 skill 호출 (해당 항목 한정)**:
   │   - `/council` 호출 → 4 voice 분석 결과 paste → 사용자 재컨펌
   │   - `/santa-method` 호출 → adversarial review 결과 paste → 사용자 재컨펌
   │   - 결과는 응답 코멘트 본문에 인용 + ADR 또는 메모리 영속 (carry-over 영역)
   │
   ├── **컨펌 후 실행 (agent 자동, 각 항목별)**:
   │   ├── (a) fix commit + push + 응답 + resolve:
   │   │   - 정정 Edit + git add + commit:
   │   │     `fix(<scope>): Copilot 리뷰 <severity> 수용 — <영역 한 줄>`
   │   │   - git push (자동)
   │   │   - 응답 코멘트 — commit SHA 인용 의무:
   │   │     `gh api repos/:owner/:repo/pulls/<N>/comments/<COMMENT_ID>/replies -f body="commit \`<SHA7>\`에서 <영역> 수정 완료. <검증 결과 한 줄>"`
   │   │   - thread resolve:
   │   │     `gh api graphql -f query='mutation { resolveReviewThread(input:{threadId:"<TID>"}) { thread { isResolved } } }'`
   │   ├── (b) carry-over + 응답 + resolve:
   │   │   - 응답 코멘트 — carry-over 사유 명시 의무 (별도 PR/이슈 번호·예상 일정·근거):
   │   │     `gh api repos/:owner/:repo/pulls/<N>/comments/<COMMENT_ID>/replies -f body="본 PR scope 외 — <영역>은 별도 Issue #<N> 또는 cycle <X>에서 진행 예정. 사유: <근거 한 줄>"`
   │   │   - thread resolve (동일 mutation)
   │   ├── (c) false positive + 응답 + resolve 또는 unresolved 유지:
   │   │   - 응답 코멘트 — reasoning 의무 (왜 false positive·근거):
   │   │     `gh api repos/:owner/:repo/pulls/<N>/comments/<COMMENT_ID>/replies -f body="검토 결과 false positive — <reasoning>. <근거 인용: 코드 line·이슈·ADR>"`
   │   │   - resolve 또는 unresolved 유지 (사용자 결정 — reviewer 재검토 유도 의도면 unresolved)
   │   ├── 자기 점검 (resolve 직전 의무): `gh api .../comments/<ID>/replies`로 응답 등재 확인. 응답 누락 시 resolve 보류 + 응답 우선 등재
   │   └── 다중 thread 동시 resolve (alias 사용):
   │       `gh api graphql -f query='mutation { t1: resolveReviewThread(input:{threadId:"<TID1>"}) { thread { isResolved } } t2: resolveReviewThread(input:{threadId:"<TID2>"}) { thread { isResolved } } }'`
   │
   ├── **비-Copilot 리뷰 (사람 reviewer) 처리**:
   │   동일 표 + 옵션 구조 적용. resolve 권한은 PR author + 리뷰어 모두 가능 — 사용자가 resolve 주체.
   │
   └── state.json `from_feature.copilot_review_processed_at = <ISO>` 갱신 (schema 선택 확장 필드)

4.6. 리뷰 처리 후 갈래 제시 (agent는 권고·menu paste만 — 선택은 사용자)
   ├── 진입: Step 4.5 완료(모든 thread 처리) 시 자동. **「지적 0건」 판정은 Step 4.5 의 ⚠ 조항을 따른다** — 인라인 0건만으로는
   │   직진 조건이 아니고, 「Looks good」 + 인라인 0건 + 개요 산문에 검증 가능한 주장 없음 셋이 모두 성립해야 한다(2026-10-19 개정. 2026-11-25 씽크북판에서 합침).
   │   종전: Copilot 지적 0건(리뷰 제출됐으나 코멘트 없음)이면 Step 4.5 없이 본 단계 직진 — 위 조건을 채울 때만 유효
   ├── **"수정 사항 없음" 판정 근거**: Step 4.5 처리 결과에 (a) fix commit 항목이 0건 (전부 (b) carry-over 또는 (c) false positive) — 또는 Copilot 지적 자체가 0건
   ├── menu paste 양식:
   │   ```
   │   Copilot 리뷰 처리 완료 — 다음 갈래 중 선택:
   │   (1) 수동 테스트 (F5·로컬 배포) — 런타임 코드 변경 포함 시 권장. 수행 후 결과 알려주시면 갈래 재제시
   │   (2) ready 전환으로 진행 — 수정 사항 없음(fix commit 0건) + 검증 충족 시.
   │       선택 시 Step 4.7(CI 게이트)·Step 5.0(이슈 연결 검증)을 먼저 통과시킨 뒤 ready 전환 명령을 제시.
   │       ⚠ ready 전환은 사용자만 실행 (ready = CI 통과 시 auto-merge — 사실상 머지 승인.
   │          문서 전용 PR은 CI run이 없어 auto-merge 미발동 — ready 후 수동 머지, §12.1)
   │   (3) 추가 수정 계속 — fix commit이 있었고 재검토 필요 시 push 후 Copilot 재요청 (사용자 지시 시 Step 4.2 절차로 실행)
   │   ```
   ├── **(1) 로컬 배포 테스트의 워크트리 충돌 해법 (2026-08-08 PO 지시)**: 배포 테스트가 메인 저장소 체크아웃을 요구할 때,
   │   feature 브랜치는 워크트리에 체크아웃돼 있어 메인에서 같은 브랜치 checkout이 거부된다.
   │   **워크트리 연결 해제·재연결 금지 — 메인 저장소를 detached HEAD로 세운다**:
   │   `git fetch origin` → `git checkout --detach <feature HEAD SHA>` → `npm run sync`·빌드·F5 → 테스트 후 `git checkout main`.
   │   detached는 브랜치 ref를 점유하지 않아 워크트리와 충돌하지 않는다 (학습 스킬 `worktree-detach-verify-live-branch` 동일 원리).
   │   수정·commit·push는 **항상 워크트리에서** — 메인 detached에서 편집 금지. 새 SHA 재테스트는 다시 `--detach`.
   │   **워크트리 없이 feature 작업 금지** (배포 테스트 필요 + 이력 꼬임 방지 — PO 지시 2026-08-08). CI 실패 수정도 같은 워크트리에서 (재연결 개념 불필요 — 연결을 끊지 않았으므로)
   ├── (1)·(3)은 완료 후 본 단계 재진입(갈래 재제시). (2) 선택 시 Step 4.7 → Step 5 진행 —
   │   `gh pr ready <N>` 명령 텍스트는 **Step 4.7 통과 + Step 5.0 검증 후에만** 제시한다 (menu 단계 노출 금지 —
   │   게이트 전 실행 유인 차단. sedomain §11 "제시 자체가 실행 유인" 원칙, PR #875 실증)
   └── 갈래와 무관하게 agent는 draft 해제 행위를 실행하지 않는다 (R5 — 서두 blockquote·경계 매트릭스 참조)

4.7. CI 통과 게이트 (Step 5 진입 전 의무, Copilot 처리 완료 후)
   ├── **본 프로젝트 CI 정합 (CRITICAL fact — 2026-07-02 자동 트리거 복원)**:
   │   `.github/workflows/ci.yml`는 `pull_request`(types: opened·synchronize·reopened·ready_for_review, base=main)
   │   + `push`(main) 자동 트리거. paths-ignore(`**/*.md`·`docs/**`·`evals/**`·`.claude/**`) + **draft PR skip**(ready_for_review부터 실행)
   │   + PR cancel-in-progress. `workflow_dispatch`도 유지(임의 브랜치 수동 검증용).
   │   (2026-05-13 분 소비 절감으로 manual 전용화했으나 2026-07-02 복원 — 과거 "workflow_dispatch 수동 전용" 서술은 stale.)
   │   ⚠ auto-merge.yml 정합: PR ready 전환 → CI success → 자동 squash 머지(사람 승인 게이트 0). 즉 "draft 해제 = 사실상 머지 승인".
   │
   ├── **진입 조건**:
   │   - Step 4.5 Copilot 처리 완료 (state.json `copilot_review_processed_at` 존재) OR 사용자 명시 "Copilot 리뷰 생략" 컨펌
   │   - 미충족 시 본 단계 진입 차단 — Step 4.5 진행 권고
   │
   ├── **CI 실행 (draft 동안 검증하려면 수동, ready 전환 시 자동)**:
   │   from-feature PR은 항상 draft(§12) → CI가 draft를 skip하므로 ready 전에는 자동 실행 안 됨.
   │   ready 전환 전 검증은 workflow_dispatch 수동 실행(사용자 직접):
   │   ```bash
   │   gh workflow run CI --ref <branch>
   │   ```
   │   또는 GitHub UI Actions → CI → Run workflow.
   │   ⚠ ready로 전환하면 CI가 자동 실행되고, 통과 시 auto-merge가 곧바로 squash 머지한다 —
   │     머지 승인 전이면 draft 유지 + 위 수동 실행으로 먼저 확인할 것.
   │
   ├── **실행 후 결과 대기 + 검증 (agent 자동)**:
   │   ├── 실행 직후 5초 대기 (workflow 등록 race 회피)
   │   ├── run ID 조회: `gh run list --workflow CI --branch feature/<name> --limit 1 --json databaseId,status,conclusion`
   │   ├── 결과 대기 (status=completed 도달까지):
   │   │   - 대화형: `gh run watch <run_id>` (stream 출력)
   │   │   - polling: `gh run view <run_id> --json status,conclusion` (5분 간격 권고)
   │   └── 대기 중 사용자 다른 작업 가능 — agent는 polling 대신 사용자가 다음 trigger ("CI 결과 확인") 시 재조회 권고
   │
   ├── **분기 logic**:
   │   - conclusion=success → 머지 진입 ✓ + state.json `ci_passed_at = <ISO>` 갱신
   │   - conclusion=failure → 사용자에게 fail log surface (`gh run view <run_id> --log-failed`) + fix 진행:
   │     · fix commit + push → Step 4.5 (Copilot 추가 리뷰 필요 시) 또는 본 단계 (CI 재실행) 재호출
   │     · 사용자 결정 영역 — false positive (CI 자체 flaky)면 사용자 직접 재실행 컨펌
   │   - conclusion=cancelled / timed_out → 사용자 컨펌 후 재실행
   │
   └── CI 통과 후 Step 5 진입

5. 사용자 머지 명령 출력 (사용자 직접 실행)
   ├── **Step 5.0 — 머지 직전 이슈 연결 검증** (case 무관 의무, agent 자동):
   │   ├── base=main (기본 브랜치) 머지는 PR body `Closes #<num>` 키워드만으로 머지 시 자동 close 작동 (GitHub 기본 동작). 검증은 키워드 존재 확인 1가지:
   │   │   ① `gh pr view <N> --json closingIssuesReferences --jq '.closingIssuesReferences[].number'` — 키워드 인식 결과 (base=main이면 이 list가 자동 close 대상)
   │   │   ② (①이 비어있을 때 body 직접 확인) `gh pr view <N> --json body --jq '.body' | Select-String -Pattern '(Closes|Fixes|Resolves) #\d+'` (PowerShell)
   │   │       또는 `gh pr view <N> --json body --jq '.body' | grep -E '(Closes|Fixes|Resolves) #[0-9]+'` (bash)
   │   ├── 분기 logic:
   │   │   - case A: ①에 이슈 list 있음 → 머지 시 자동 close 작동, 진행 ✓
   │   │   - case B: ①·② 모두 비어있음 → ⚠️ 사용자 surface (아래 3 옵션 양식 paste)
   │   ├── 사용자 수동 요청 양식 (case B 시 paste용):
   │   │   ```
   │   │   ⚠️ PR <N> ↔ Issue 연결 키워드 미확인 — 머지 진행 전 다음 중 택1:
   │   │
   │   │   (a) body에 close 키워드 추가 (자동 close 활성):
   │   │       `gh pr edit <N> --body-file <path>` (Closes #<issue> 영역 추가 후)
   │   │       또는 GitHub UI에서 body 직접 수정 + 저장
   │   │
   │   │   (b) Refs only — 의도적 close 회피:
   │   │       body에 `Refs #<issue>` 키워드만 사용 (의도적 미연결 — 결정 사유 명시)
   │   │
   │   │   (c) 머지 후 수동 close:
   │   │       머지 진행 → 머지 완료 후 `gh issue close <N> --comment "merged in <PR-URL>"`
   │   │   ```
   │   └── 사용자 결정 대기 → 진행 명령 (case A 또는 사용자 3 옵션 선택 후) 출력
   ├── PR review 통과 후 (사용자 직접):
   │   gh pr merge <num> --squash
   ├── 머지 방식: **squash-and-merge 기본** (작은 PR 빠른 머지 — trunk-based 정본 §2 정합). feature 커밋 이력 보존이 필요하면 사용자가 `--merge`(merge commit) 선택 가능. `--no-ff` 강제 규칙은 dev-기반 정책 폐기로 제거됨.
   ├── **자동 close (trunk-based)**: base=main (기본 브랜치) 머지이므로 PR body `Closes #<num>` 키워드만으로 머지 시 이슈 자동 close 작동 (GitHub 기본 동작). dev-기반에서 필요했던 리포 설정·Development link 수동 연결 등 우회 장치 불필요.
   ├── 자동 close 미작동(키워드 누락) 또는 Refs-only 의도적 미연결 시에만 명시 close (fallback):
   │   gh issue close <num> --comment "merged in PR #<num> (merge commit \`<SHA7>\`)"
   ├── **머지 후 retroactive edit 가이드 (신설 — 머지 race 회복 영역)**:
   │   ├── 발생 조건: Step 2 santa-loop 미실행·외부 트리거 대기·이슈 변경 필요성 체크 (Step 4) 미실행 상태에서 사용자 머지 결정 (race).
   │   ├── 영역별 가능·불가 매트릭스:
   │   │   ├── **PR body retroactive edit** — GitHub allow + history 유지하나 **보류 권장**:
   │   │   │   - 머지된 PR scope·context 어지럽힘
   │   │   │   - santa-loop 미실행 정합 손상은 후속 PR로 처리 (즉 다음 cycle PR에서 정합 정착)
   │   │   │   - 단 사용자 명시 결정 시 `gh pr edit <N> --body-file <갱신>` 가능
   │   │   ├── **PR body retroactive santa-loop** — 보류 권장 (위와 동일 사유)
   │   │   ├── **Issue body edit** — **가능** (OPEN 유지 상태):
   │   │   │   - Success Criteria 체크박스 정정 (`requestSld 3 silent path` ☑️ 등 본 PR 결과 반영)
   │   │   │   - body 안 outdated `#번호` 표기 정정 (feedback_github_hash_linking_avoid 정합)
   │   │   │   - scope 변경·carry-over 영역 명시 갱신
   │   │   │   - 명령: `gh issue edit <N> --body-file <갱신>` 또는 GitHub UI
   │   │   ├── **Issue 산출 보고 코멘트 추가** — **가능** (자유):
   │   │   │   - 머지 후 PR URL·머지 SHA·후속 carry-over 영역 보고
   │   │   │   - 명령: `gh issue comment <N> --body-file <보고>`
   │   │   └── **Copilot 리뷰·thread resolve** — **가능** (PR closed/merged 후도 resolve mutation 작동)
   │   ├── 사용자 surface 양식 (race 발생 시 paste):
   │   │   ```
   │   │   ⚠️ 머지 race 감지 — Step 2 santa-loop 또는 Step 4 이슈 변경 필요성 체크 미실행 상태에서 머지.
   │   │
   │   │   가능 영역:
   │   │     (a) Issue body 정정 (Success Criteria 체크박스·outdated 정정) — 권장
   │   │     (b) Issue 산출 보고 코멘트 추가 — 권장
   │   │     (c) Copilot 리뷰·thread 처리 — 잔여 시 진행
   │   │
   │   │   보류 영역:
   │   │     (d) PR body retroactive edit — 권장 안 함 (history 어지럽힘). 후속 PR에서 정합 정착.
   │   │
   │   │   진행 항목 선택:
   │   │   ```
   │   └── race 회복 정책 의무:
   │       - 본 race 발생 사실은 phase_log/learn-eval로 영속 권장 — santa-loop 머지 전 의무 흐름 강화 신호
   │       - 향후 동일 race 회피: 외부 트리거 대기 시 사용자 머지 보류 권고 (Step 2 santa-loop §"외부 트리거 대기 race 방지" 정합)
   └── state.json from_feature.phase = 'post-merge-pre-cleanup' 갱신 (close 방식은 runtime 재조회 — `gh issue view <num> --json state,closedAt`. schema 캐싱 회피 — santa-method round 1 NAUGHTY 정합)

6. 머지 확인 + MEMORY flush (agent 자동 — 삭제 블록은 Step 9로 이동, 2026-08-08 재편)
   ├── **진입 조건**: Step 5에서 `gh pr view <N> --json state` = `MERGED` 확인 완료.
   │
   ├── **안전 검증 (agent 자동, 명령 블록 출력 전 의무)**:
   │   ├── ① `gh pr view <N> --json state,mergedAt,mergeCommit` — state=MERGED + mergeCommit SHA 존재 확인. 실패 시 본 단계 진입 차단 (Step 5 재진행 권고)
   │   ├── ② `git fetch origin main` + `git log origin/main --grep="<PR-title-or-commit-subject-pattern>" --oneline` — main 브랜치에 본 PR(squash commit 또는 merge commit) 반영 확인. 실패 시 사용자 surface
   │   └── ③ working tree clean 확인 (`git status --short` 비어있음). 잔존 변경 있으면 사용자 surface — Step 9 삭제 블록 출력 차단
   │
   ├── **MEMORY batch flush (agent 자동)**:
   │   ├── state.json pending_memory_writes 읽기
   │   ├── 각 항목 batch로 메모리 파일 작성 또는 갱신
   │   ├── MEMORY.md 인덱스 라인 추가
   │   ├── flush 완료 → state.json 항목 클리어
   │   └── 경계: phase 리포트는 Step 7의 post-workflow Step 0 담당(메인 세션이면 직접 기록, sub-session이면 post-workflow 서두 규약대로 `pending_phase_log` 버퍼 적재 — 버퍼의 최종 처리는 Step 9 잔존 검사). 본 flush는 `pending_memory_writes`만 다루며 phase_log를 직접 쓰지 않는다(이중 기록 방지)
   │
   └── 본 단계 완료 → Step 7 자동 진입 (`cleanup_completed_at` 기록은 Step 9 종결 시점으로 이동 — 2026-08-08 재편)

7. /post-workflow chain (Step 6 완료 후 진입, finalContext=true 전달) — ⚠**2026-08-29 정정: "agent 자동(이 세션이 직접 실행)"이 아니다.** `~/.claude/rules/post-workflow.md` §분리 실행(2026-08-24 PO 결정 → 2026-08-29 개정)이 정본 — **서브에이전트(model: sonnet) 발진이 기본**, 세션이 곧 닫힐 때만 칩. 실행 판단 기준 표("돌릴 값이 있는가")도 그쪽에서 먼저 판정한다. 종전 "agent 자동" 문언은 분리 실행 이전(2026-08-08)의 것이라 낡았다(sedomain 감사 검출) — 2026-08-08 재편: cleanup(Step 9)보다 먼저 실행
   ├── **진입 조건**: Step 6(머지 확인 + flush) 완료. **멱등 가드** — state.json `post_workflow_completed_at` 존재 시 재실행 skip("이미 완료" 보고 후 Step 8 진입)
   ├── **Skill 호출 (agent 자동, finalContext=true 명시 전달)**:
   │   - `~/.claude/commands/post-workflow.md` (또는 ECC `/post-workflow` skill) 호출
   │   - 본 skill은 SSOT (`~/.claude/commands/post-workflow.md`) 본문 follow — 본 단계 안에 단계 목록 명시 회피 (drift 회피)
   │   - vault-sync는 finalContext=true로 진입 (feature 마무리 = final 영역 — 구 Step 7 "vault sync 이관" 2026-05-30 결정 그대로 유효)
   ├── **실행 위치**: 세션 cwd가 worktree여도 그대로 실행 — post-workflow 단계 중 워크트리 삭제를 전제하는 단계는 없다
   │   (구 순서(cleanup 후 실행)가 오히려 세션 cwd 소멸 위험이었다). docs-staleness diff는 worktree(feature 브랜치)에서 `git diff origin/main...HEAD`(three-dot) 권고
   ├── **내부 게이트 유효**: post-workflow 내부 컨펌 게이트(rules-distill 등)는 그대로 유효 — 자동 연쇄가 건너뛰지 않는다
   ├── **미완료 처리**: 사용자가 "/post-workflow 생략" 명시 컨펌 시 skip + state.json `post_workflow_skipped_at = <ISO>` 영속.
   │   실패·중단 시에도 Step 8~9는 진행한다 (Step 9 fallback 참조 — cleanup 미제시 고착 방지)
   ├── **결과 영속**: 결과 출력(Part 1 + Part 2)은 본 메인 응답으로 surface + state.json `post_workflow_completed_at = <ISO>` 갱신
   └── 완료(또는 skip·실패 기록) → Step 8 진입

8. Orphan branch + worktree scan + 출력 batch (agent 자동)
   ├── ★★**주체 한정 (2026-09-13 개정 — PO 발의 2026-09-10, sedomain 회부 14번 채택)**: **전역 orphan 점검은 기능 브랜치 종결 세션이 하지 않는다.**
   │   ├── **종결 세션(이 스킬을 도는 세션)**: 자기 브랜치·워크트리만 본다. 전역 스캔을 돌리지 않고 **「전역 점검은 메인 세션 몫」 한 줄**만 보고한다. Step 9 cleanup 블록은 종전대로 낸다
   │   ├── **메인 세션**: 전역 스캔을 **주 1회 또는 세대 교체 직전**에 모아 돌린다. 그때가 판정할 맥락(진행 중 PR·다른 트랙 작업)이 모여 있는 유일한 지점이다
   │   └── 근거: PO 지적 *"매번 블로킹되는 불필요한 작업"*. 기능 하나 끝낼 때마다 원격 브랜치 131개·PR 1,384건을 훑는 것은 그 기능과 무관하고, **종결 세션에는 남의 브랜치를 판정할 맥락이 없다**(그래서 「유지」로 넘기거나 거짓 양성을 보고하게 된다)
   ├── ⚠ 자기 브랜치·워크트리가 목록에 보이는 것은 정상(2026-08-08 재편으로 본 scan이 cleanup보다 앞) — 별도 오탐 아님, Step 9 블록에 통합 제시
   ├── Orphan branch scan (§"Orphan Branch Scan" 본문):
   │   ├── gh api로 origin branch 목록 fetch
   │   ├── PR 생성 안 된 feature/* branch 식별
   │   ├── 사용자에게 보고 (개수 + branch 목록)
   │   └── 사용자가 삭제를 원하면 **PowerShell 삭제 블록만 출력** (agent 실행 금지) — 결정 후 Step 9 진입
   └── Orphan worktree scan (§"Orphan Worktree Scan" 본문):
       ├── `git worktree list --porcelain` × `gh pr list --state merged --json headRefName`
       ├── 머지 끝난 branch 가리키는 stale worktree 식별
       ├── 사용자에게 보고 (개수 + 경로 목록)
       └── 사용자가 삭제를 원하면 **PowerShell 삭제 블록만 출력** (agent 실행 금지) — 결정 후 Step 9 진입

9. Cleanup 블록 제시 + 완료 검증 + 종결 (삭제 실행은 사용자 — agent는 출력만. 2026-08-08 재편: 구 Step 6 후반 이동)
   ├── **fallback (CRITICAL)**: Step 7 post-workflow가 실패·중단·생략되어도 본 단계 블록 제시는 진행한다
   │   ("post-workflow 미완 — 추후 재실행 필요" 표기와 함께) — cleanup 미제시 고착 방지
   ├── **멱등 가드**: state.json `cleanup_completed_at` 존재 + 읽기 전용 재조회로 잔존 0건이면 블록 재제시 생략("이미 정리 완료" 보고)
   │
   ├── ★**자기 워크트리는 이 세션이 닫힌 뒤에 지운다 (2026-09-13 신설 — sedomain 회부 5번 부분 채택)**:
   │   ├── **세션이 자기 워크트리를 점유하므로 `git worktree remove`는 원리적으로 항상 실패한다**(`Directory not empty`). 실증 2건(2026-09-07·09-08)
   │   ├── ⇒ 블록에 **「이 세션을 닫은 뒤 실행」**을 명시한다. 실패하면 **그 실패는 정상**이며 재시도·순서 변경으로 풀 문제가 아니다
   │   └── ⚠**회부서의 전제 한 줄은 정정한다**: *"작업 세션이 자기 워크트리 삭제를 시도한다"* — 이 스킬은 **이미** 서두(§삭제 권한 경계, 2026-07-29)와 Step 7(*"워크트리 삭제를 전제하는 단계는 없다"*)에서 agent 실행을 금지하고 있다. 실패 2건은 스킬이 시킨 것이 아니라 **출력된 블록을 세션이 살아 있는 동안 실행한 것**이다. 고칠 자리는 주체가 아니라 **실행 시점 표기**였다
   ├── **삭제 명령 블록 출력 (agent는 출력만 — 실행 금지)**:
   │   agent는 아래 PowerShell 블록을 ★**실제 값으로 채워** 출력하고(자리표시자 `<name>`·`<worktree-path>`를 남기지 않는다 — PowerShell이 `<`를 리다이렉션으로 읽어 실행 전에 깨진다. [`~/.claude/rules/environment.md`](../../rules/environment.md) §사용자에게 명령을 줄 때),
   │   사용자가 자기 PowerShell 터미널에서 직접 실행한다. agent가 이 명령들을 Bash 도구로 실행하지 않는다.
   │   ⚠ 사용자가 머지 전에 이 워크트리를 이미 제거했다면(예외 경로 — Step 4 참조), 아래 (가) 블록의 1)~2)는 생략하고 3) 로컬 branch 삭제부터 실행한다.
   │   ⚠ **소유권 재측정 (필수, 블록 채우기 직전)**: `git -C '<메인 저장소 절대 경로>' branch --show-current` 로 메인 저장소 체크아웃의 **현재** 브랜치를 다시 잰다 — Pre-flight(Step 1)에서 잰 값을 재사용하지 않는다. 측정 시점과 제시 시점 사이 다른 세션이 그 체크아웃의 브랜치를 바꿀 수 있다(여러 세션이 번갈아 쓰는 메인 저장소 실증 — 학습 `cleanup-block-must-match-unowned-checkout`).
   │   ├── (가): 결과가 `main`이면 5) 로컬 sync 포함 템플릿 그대로. `main`이 아니면(다른 세션이 쓰는 중) **5) 로컬 sync만 빼고** 1)~4)(워크트리·branch 삭제)는 그대로 제시 — 이 단계들은 메인 저장소의 현재 체크아웃과 무관하게 안전하다.
   │   └── (나): 결과가 `feature/<name>`(본인 브랜치)이면 템플릿 그대로. 아니면(다른 세션의 브랜치 또는 detached) **(나) 블록 전체를 빼고 파일 단위 되돌리기만 제시**한다 — `checkout main`이 그 세션이 쓰는 브랜치를 밀어낼 수 있어서다:
   │       ```powershell
   │       cd '<메인 저장소 절대 경로>'
   │       git restore <내가 만든 파일 1> <내가 만든 파일 2>
   │       ```
   │       제시 전 `git diff origin/main -- <파일들>` 이 비어 있는지 확인해 이미 origin/main에 안전하게 들어갔는지(=되돌려도 유실 없음) 보고에 명시한다. 비어 있지 않으면 되돌리기를 제시하지 않고 사용자에게 상황을 보고한다.
   │   **(가) worktree 환경** (`worktree.path` != null):
   │   ```powershell
   │   # 1) 메인 저장소로 이동 (worktree 안에서 실행하면 2)가 실패한다)
   │   cd '<메인 저장소 절대 경로>'
   │
   │   # 2) worktree 삭제
   │   git worktree remove '<worktree-path>'
   │   #   "Directory not empty" 등으로 실패하면 아래로 정리 (명령은 `;`로 잇는다 — PowerShell 5.1은 `&&` 미지원)
   │   #   Remove-Item -Recurse -Force '<worktree-path>' ; git worktree prune
   │   #   그래도 잠긴 파일 등으로 실패하면: cmd /c rmdir /s /q '<worktree-path>' ; git worktree prune
   │
   │   # 3) 로컬 branch 삭제 (worktree 제거 뒤에 — 체크아웃 중인 branch는 삭제되지 않는다)
   │   git branch -D feature/<name>
   │
   │   # 4) 원격 branch 삭제 — agent가 블록 채우기 전 `git ls-remote --heads origin feature/<name>` 로 실존을 확인하고,
   │   #    실존할 때만 이 줄을 포함한다(auto-merge.yml의 --delete-branch로 보통 이미 지워져 있으나, 문서 전용 PR은 CI 미발동으로 지워지지 않을 수 있다).
   │   #    이미 없음을 확인했으면 이 줄 자체를 빼고 제시한다 — "오류 무시" 안내로 얼버무리지 않는다.
   │   git push origin --delete feature/<name>
   │
   │   # 5) 로컬 sync (맨 마지막 — 위 소유권 재측정에서 메인 저장소가 `main`으로 확인됐을 때만 포함. 다른 브랜치면 이 두 줄은 빼고 제시)
   │   git checkout main
   │   git pull --ff-only
   │   ```
   │
   │   **(나) 메인 worktree** (`worktree.path` = null — 메인 저장소에서 feature branch를 체크아웃한 경우. 소유권 재측정에서 본인 `feature/<name>`으로 확인됐을 때만 이 블록을 쓴다 — 아니면 위 파일 단위 되돌리기로 대체):
   │   ```powershell
   │   cd '<메인 저장소 절대 경로>'
   │
   │   # 1) main으로 이동 — 체크아웃 중인 branch는 삭제할 수 없어 이 줄만 삭제보다 앞선다
   │   git checkout main
   │
   │   # 2) 로컬 branch 삭제
   │   git branch -D feature/<name>
   │
   │   # 3) 원격 branch 삭제 — agent가 블록 채우기 전 `git ls-remote --heads origin feature/<name>` 로 실존을 확인하고,
   │   #    실존할 때만 이 줄을 포함한다. 이미 없음을 확인했으면 이 줄 자체를 빼고 제시한다.
   │   git push origin --delete feature/<name>
   │
   │   # 4) 로컬 sync (맨 마지막)
   │   git pull --ff-only
   │   ```
   │
   │   **(다) 체크아웃 없는 브랜치** (`worktree.path` = null 이면서 메인 저장소 체크아웃도 건드리지 않은 경우 — 임시 인덱스 plumbing으로 브랜치·커밋만 만든 방식. 학습 스킬 `plumbing-commit-preserves-foreign-checkout`):
   │   ```powershell
   │   cd '<메인 저장소 절대 경로>'
   │
   │   # 1) 로컬 branch 삭제 — 체크아웃한 적이 없어 worktree 제거·checkout 단계가 아예 없다
   │   git branch -D <branch>
   │
   │   # 2) 원격 branch 삭제 — (가)·(나)와 동일하게 `git ls-remote --heads origin <branch>` 로 실존 확인 후에만 이 줄을 포함한다
   │   git push origin --delete <branch>
   │   ```
   │   ├── **판별 (셋 다 확인)**: `git branch --list <branch>` 에 `+`(워크트리 점유) 표시 없음 + `git worktree list --porcelain` 의 `branch` 줄에 없음 + `git rev-parse --abbrev-ref HEAD` 도 그 브랜치가 아님. 하나만 보면 detached 점유와 구분되지 않는다.
   │   ├── **`git checkout main` 을 넣지 않는다** — 체크아웃한 적이 없어 되돌릴 것이 없고, 메인 저장소가 다른 세션 점유 상태면 그 세션을 밀어낸다.
   │   ├── **로컬 sync(`git pull --ff-only`)도 넣지 않는다** — 같은 이유. 이 정리가 메인 저장소 상태를 바꿀 이유가 없다.
   │   └── 쓰이는 국면: 주 작업트리가 타 세션 점유이고 워크트리 신설 비용(모노레포 1만+ 파일 체크아웃)이 과한데 커밋할 것은 문서 1~3파일일 때. 2026-08-14 Issue #1197·#1185 두 세션이 연속으로 이 방식을 썼고 (가)·(나) 어느 쪽도 맞지 않아 본 케이스를 신설했다.
   │
   │   ├── 순서 고정: **삭제(worktree → 로컬 branch → 원격 branch) 먼저, `git pull --ff-only`는 항상 맨 마지막**.
   │   ├── (나)에서 `git checkout main`만 삭제보다 앞선다 — 체크아웃 중인 branch는 `git branch -D`로 지워지지 않기 때문. 다른 순서 변경은 하지 않는다.
   │   ├── Pre-flight worktree detect 누락(ad-hoc mode) 시 사용자에게 worktree 경로를 먼저 물은 뒤 (가)/(나) 중 하나를 고른다.
   │   ├── **원격 branch 삭제 줄은 ls-remote 확인 후에만 포함** — 문서 전용 PR은 CI 미발동으로 auto-merge가 브랜치를 못 지워 실존하는 경우가 있다(2026-08-11 PR #1109 실증, `docs/claude-skill-rules-1811` 잔존). 여러 branch를 한 줄로 지우는 `git push origin --delete <a> <b>` 형태는 쓰지 않는다 — ref 하나라도 없으면 push 전체가 실패한다.
   │   └── ⚠ 현재 세션 cwd가 삭제 대상 worktree면 그 사실을 함께 알린다 — 사용자 실행 후 agent의 읽기 전용 검증은 메인 저장소 경로에서 수행한다.
   │
   ├── **사용자 실행 완료 대기**:
   │   ├── 사용자가 "cleanup 완료"(또는 동등 표현) 전송 시 종결 절차 진입
   │   ├── agent는 읽기 전용 조회로만 반영을 확인한다 — `git branch --list feature/<name>`·`git worktree list --porcelain`
   │   └── 잔존 시 실패 원인과 함께 블록을 다시 출력. **순서를 바꿔 재시도하거나 agent가 대신 실행하지 않는다**
   │       (sedomain `.claude/rules/git-collaboration.md` §11 "`git branch -D`·`git worktree remove` 거부 시 재시도 금지" 정합)
   │
   ├── **`pending_phase_log` 잔존 검사 (archive 직전 의무)**: state.json에 `pending_phase_log`가 남아 있으면 archive를 보류하고
   │   "메인 세션 /post-workflow에서 flush 필요"를 surface — 무검사 archive는 Phase 풀 리포트 유실 경로
   ├── 메인 세션이 직접 본 스킬을 돈 경우 4섹션 진행 보고는 본 단계 종결(잔존 0건 확인) 후 작성 — 정리 잔존 시 "■ 다음 작업"에 명시
   │   (post-workflow.md 동일 취지 2026-08-07 반영 — PMO 권고 정합. 하위 세션은 4섹션을 쓰지 않고 Part 1만 메인에 전달)
   └── 완료 → state.json `from_feature.cleanup_completed_at = <ISO>` → `from_feature.phase = 'done'` + state.json archive
       + Chain breadcrumb: "Next: 다음 /to-handoff 진입 가능" (**done·archive 기록은 본 단계가 유일 지점**)
```

## 사용자 직접 vs Agent 경계 매트릭스

> PR 상태·리뷰어 구성 변경 뮤테이션의 허용 목록 **정본은 본 매트릭스** — 본문 단계(Step 4.2 등)는 여기를 포인터로 참조한다 (PMO 2026-08-07 권고: 이중 서술 회피 — santa 지적 8번의 재발 방지).

| 단계 | Agent 자동 | 사용자 직접 |
|---|---|---|
| Pre-flight | ✅ | — |
| PR body 초안 (/tmp) | ✅ | — |
| Push (git push -u) | ✅ (사용자 컨펌 후) | 또는 사용자 |
| gh pr create | ❌ | ✅ |
| Copilot 리뷰 신청 (Step 4.2) — 주: `gh api -X POST repos/:owner/:repo/pulls/<N>/requested_reviewers -f "reviewers[]=copilot-pull-request-reviewer[bot]"`(추가) / 대체(reviewRequests가 비었을 때만 1회): `gh pr edit <N> --add-reviewer "@copilot"`(교체 — 2026-09-06 주·대체 맞바꿈) | ✅ (판정·확인·신청·검증 자동 — PR 상태·리뷰어 구성 변경 뮤테이션 중 **유일 허용 행위**. gh 2.89 실증·REST PR #1038 실증, 2026-08-07) | 옵트아웃·수동 재요청 결정 |
| **사람 리뷰어 지정 (Step 4.3)** — `gh api -X POST repos/:owner/:repo/pulls/<N>/requested_reviewers -f "reviewers[]=<login>"`(추가 · 한 명씩 · `@` 접두 없이) | ✅ (**Step 4에서 고지·승인된 리뷰어 계획대로만** 실행. ★**추가만 허용 — 해제(remove)는 금지**. 2026-09-12 신설, PO 지시 2026-09-08) | 리뷰어 계획 고지·승인 · 계획에 없는 인물 지정 · 리뷰어 해제 |
| draft 해제(`gh pr ready`·REST·GraphQL `markPullRequestReadyForReview`)·머지·클로즈·리뷰 승인·리뷰어 해제 | ❌ **행위 기준 일체 금지** (ready = 사실상 머지 승인. §12 "1회 예외"도 draft 해제엔 비적용) | ✅ |
| Copilot 리뷰 fetch + 피드백 표 + reply + resolve (Step 4.5) | ✅ (trigger phrase 후) | trigger 전송만 |
| 워크트리 조기 정리 (PR 등록 직후) | ❌ 폐기 — 머지 전까지 워크트리 유지 (2026-08-03 정정) | 슬롯 부족 시 사용자 판단 |
| /council 또는 /santa-method 호출 (검증 trigger 표시 항목) | ✅ (사용자 컨펌 후) | 호출 결정 |
| gh workflow run CI (Step 4.7) | ❌ | ✅ (manual 실행) |
| CI 결과 polling + 검증 | ✅ | trigger ("CI 결과 확인") 또는 자동 watch |
| gh pr merge --squash | ❌ | ✅ |
| gh issue close | ❌ (기본) — 단 **현재 턴에 사용자가 "이슈 클로즈해줘" 등 직접·명시 지시 시 그 1회는 agent 실행 허용**(git-collaboration.md §12 "동일 맥락 명시 지시 1회 예외"와 동일 원칙 — PR draft 해제(행 600)와 달리 이슈 close는 재오픈 가능한 낮은 blast radius라 예외 적용 대상. 실행 후 완료 보고에 "사용자 지시로 close" 명시) | ✅ (base=main 머지는 `Closes #N`로 자동 close — 명시 close는 키워드 누락·Refs-only 시 fallback만) |
| 머지 확인 안전 검증 (Step 6 진입 전) | ✅ | — |
| 원격 branch delete (`git push origin --delete`) | ❌ (PowerShell 블록 출력만) | ✅ |
| 로컬 branch delete (`git branch -D`) | ❌ (PowerShell 블록 출력만) | ✅ |
| 로컬 sync (`git checkout main` + `git pull --ff-only`) | ❌ (같은 블록 맨 마지막에 포함) | ✅ |
| Worktree detect (Pre-flight) | ✅ | — |
| worktree remove (`git worktree remove`·`Remove-Item`) | ❌ (PowerShell 블록 출력만) | ✅ |
| 정리 블록 채우기 전 재측정 (`git branch --show-current`·`git ls-remote --heads origin`) | ✅ (읽기 전용) | — |
| 삭제 반영 확인 (읽기 전용 `git branch --list`·`git worktree list`) | ✅ | — |
| MEMORY batch flush | ✅ | — |
| Vault sync | ✅ | — |
| Orphan branch scan | ✅ | — |
| Orphan worktree scan | ✅ | — |
| /post-workflow chain (Step 7) | ✅ (Step 6 머지 확인+flush 후 자동 — `post_workflow_completed_at` 존재 시 skip) | 생략 컨펌 |
| Cleanup 블록 제시·완료 검증·종결 (Step 9) | ✅ (블록 출력·읽기 전용 검증·`pending_phase_log` 잔존 검사 — post-workflow 미완이어도 fallback 제시) | ✅ 삭제 실행 ("cleanup 완료" 전송) |

## Orphan Branch Scan (Skeptic HIGH #4 정합)

매 호출 마지막 단계에서 PR 생성 안 된 feature/* branch 식별:

```bash
gh api repos/:owner/:repo/branches --paginate \
  | jq -r '.[] | select(.name | startswith("feature/")) | .name' \
  > /tmp/all-feature-branches.txt

gh pr list --state all --limit 2000 --json headRefName --jq '.[].headRefName' \
  > /tmp/pr-branches.txt

# diff = orphan (PR 미생성)
comm -23 <(sort /tmp/all-feature-branches.txt) <(sort /tmp/pr-branches.txt)
```

★**`--limit 2000`이 빠지면 결과가 거짓이다 (2026-09-13 정정 — sedomain 회부 14번 채택)**: `gh pr list`의 **기본 limit은 30**이다. PR이 수백·수천 건인 저장소에서 비교 대상 목록이 30건으로 잘리면, **PR이 있는 브랜치가 orphan으로 잡힌다.** sedomain 실측: 기본값으로 orphan 12건이 나왔고 전수(PR 1,384건)로 재산출하니 **진짜 7건 · 거짓 양성 5건(42%)**이었다 — 진행 중 PR과 이미 통합된 PR이 섞여 있었다. ⇒ **목록을 만드는 명령이 조용히 일부를 빼면 그 뒤 계산은 전부 정확하면서 답만 틀린다**([`~/.claude/rules/common/development-workflow.md`](../../rules/common/development-workflow.md) §3.5 「두 번 세어 값이 다르면 멈춘다」의 실례).

orphan 발견 시 사용자에게 표로 보고. 사용자 결정 (delete or 유지). **delete 결정 시 agent는 실행하지 않고 아래 블록만 출력**:

```powershell
cd '<메인 저장소 절대 경로>'
git branch -D feature/<name-1>            # 로컬에도 있는 경우 (main 체크아웃 상태에서)
git push origin --delete feature/<name-1>
```

## Orphan Worktree Scan

매 호출 마지막 단계에서 머지 끝난 branch를 가리키는 stale worktree 식별:

```bash
# 활성 worktree 목록 (branch 컬럼 추출)
git worktree list --porcelain \
  | awk '/^branch refs\/heads\// {sub("refs/heads/",""); print $2}' \
  | sort > /tmp/active-worktree-branches.txt

# 머지 끝난 PR 의 head branch 목록
gh pr list --state merged --limit 2000 --json headRefName --jq '.[].headRefName' \
  | sort > /tmp/merged-branches.txt

# 교집합 = orphan worktree (이미 머지된 branch에 붙어 있는 worktree)
comm -12 /tmp/active-worktree-branches.txt /tmp/merged-branches.txt
```

orphan worktree 발견 시 사용자에게 경로 + branch 매핑으로 보고. 사용자 결정 (일괄 or 개별 or 유지). **remove 결정 시 agent는 실행하지 않고 아래 블록만 출력**:

```powershell
cd '<메인 저장소 절대 경로>'
git worktree remove '<worktree-path-1>'
# 실패 시: Remove-Item -Recurse -Force '<worktree-path-1>' ; git worktree prune
# 그래도 잠긴 파일 등으로 실패하면: cmd /c rmdir /s /q '<worktree-path-1>' ; git worktree prune
git branch -D feature/<name-1>   # worktree 제거 후에 실행
```

> 여러 orphan worktree를 한 번에 정리할 때도 `cmd /c rmdir /s /q`는 경로를 하나만 받는다 — `cmd /c rmdir /s /q '<worktree-path-1>' ; cmd /c rmdir /s /q '<worktree-path-2>' ; git worktree prune`처럼 폴더마다 반복한다. 명령은 항상 `;`로 잇는다(PowerShell 5.1은 `&&` 미지원).

## Fallback PR Body 양식 (Step 2.5 미발견 시 generic)

본 프로젝트에 PR template 부재 시 사용. 본 프로젝트 `.github/PULL_REQUEST_TEMPLATE.md` 발견 시 본 양식 미사용.

````markdown
## 요약

<!-- 변경 내용 + 이유를 1~3문장으로. 어떤 문제를 해결하는지, 어떤 사용자 흐름을 바꾸는지. -->

## 변경 유형

- [ ] feat: 새 기능 추가
- [ ] fix: 버그 수정
- [ ] refactor: 동작 변경 없는 리팩토링
- [ ] docs: 문서만 변경
- [ ] style: 포맷·세미콜론 등 코드 의미 변화 없는 변경
- [ ] test: 테스트 추가·수정
- [ ] chore: 빌드·의존성·도구 설정
- [ ] perf: 성능 개선
- [ ] ci: CI 설정 변경

## 변경 내역

<!-- 주요 변경 사항을 파일·모듈·동작 단위로. 한글로 자세하게. 여러 기능에 걸치면 그룹화. -->

## 검증

- [ ] Build — zero error
- [ ] Lint — zero warning (변경 파일)
- [ ] Tests — all pass, coverage >= 80%
- [ ] Type check — `tsc --noEmit` zero error
- [ ] Diff review — 비밀 노출 0건 · 디버그 코드 0건

## 결정 사항 추적 (해당 시)

<!-- council · santa-method · grill 등의 결과. PRD / plan 링크. -->

## 후속 백로그 (해당 시)

<!-- 본 PR 외 별도 추적할 항목. -->

## 관련 이슈

<!-- Closes #123, Refs #456 -->

## Target

- Base: main <!-- trunk-based 기본. release/*·hotfix/* 대상이면 명시 -->
- Merge: squash-and-merge <!-- 작은 PR 빠른 머지 기본. 커밋 이력 보존 필요 시 merge commit -->

<details>
<summary>ISO/IEC 25010:2023 품질 특성 점검 (선택 — 변경 유형에 해당하면 펼쳐 사용)</summary>

<!--
~/.claude/rules/common/quality-model.md §2 "변경 유형별 우선 검토 특성" 매트릭스 기반.
1.9 Safety는 healthcare 도메인 외 적용 LOW.
-->

- [ ] **1.1 Functional Suitability** — 명세 빠짐없이 구현, edge case 처리
- [ ] **1.2 Performance Efficiency** — UI 블록 없음, 대용량 처리 대응
- [ ] **1.3 Compatibility** — 외부 wire protocol 정합
- [ ] **1.4 Interaction Capability** — 키보드 접근성, visible focus ring
- [ ] **1.5 Reliability** — try/catch + 사용자 메시지, graceful degradation
- [ ] **1.6 Security** — 입력 검증, 경계 가드, HTML 이스케이프, secret 하드코딩 0
- [ ] **1.7 Maintainability** — 함수 < 50줄, 파일 < 800줄, deep nesting (>4) 없음
- [ ] **1.8 Flexibility** — 환경 변수 외부화, 환경 분기 대응

</details>
````

## Memory cross-ref

- 메모리: `project_meta_skill_design` (설계 이력 + 21 trigger ledger)
- 메모리: `feedback_no_agent_pr_creation` (agent push까지만)
- 메모리: `feedback_git_collaboration_policy` (과거 dev-기반 3-tier + --no-ff 정책 — trunk-based 전환으로 폐기. 현행 정본: 저장소 `.claude/rules/git-collaboration.md` + `docs/CICD/integration-release-strategy-ko.md`)
- 메모리: `feedback_memory_vault_sync` (vault sync §5)
- 메모리: `feedback_no_git_add_dot` (명시 파일만)
- 메모리: `feedback_worktree_keep_until_merge` (워크트리는 머지 전까지 유지 — 2026-07-29 조기 정리 결정을 뒤집는 정본)
- 메모리: `feedback_worktree_first_parallel_mode` (폐기된 조기 정리의 원래 동기였던 병렬 작업 모드 배경)
- 메모리: `feedback_worktree_cleanup_keep_branch_for_sync_test` (정리 블록에는 `git worktree remove`만 — branch·원격 삭제 미포함)
- 메모리: `project_decision_2026-05-28_from-feature-template-iso-quality-augmentation` (본 보강 결정 ledger — santa R3 NICE · ecc:santa-loop NICE)
- 메모리: `project_decision_2026-05-29_from-feature-copilot-manual-ci-gate` (Step 4.5 Copilot manual handler + Step 4.7 CI gate 분리 결정 ledger — 2026-05-29 사용자 결정 4 옵션 컨펌 후 ship)
- 메모리: `feedback_conversation_title_prefix` (세션 타이틀 프리픽스 관례 — Issue는 MD 관례, PR은 SessionStart 훅으로 이원화한 배경·§"향후 개선")
- 훅: `~/.claude/scripts/hooks/session-title-sync.js` (`~/.claude/settings.json` SessionStart 등록) — state.json `issue`·`pr`(또는 `from_feature.pr_url`)·`branch` 필드를 읽어 세션 타이틀 자동 구성. PR 생성 직후 즉시 아님 — 다음 세션 경계(시작/resume/clear/compact)에 반영
- 글로벌 룰: `~/.claude/rules/common/communication-style.md`, `git-workflow.md`, `quality-model.md` (ISO/IEC 25010:2023 + 25023:2016 9 품질 특성), `development-workflow.md` §3.5 Pre-Commit Gate
- 짝 skill: `~/.claude/skills/to-handoff/SKILL.md`, `dev-flow/SKILL.md`
- 프로젝트 스키마: `.claude/handoff/schema.json`
- 참고 (대체 안 함): ECC `/prp-pr` (default base=main — trunk-based 전환 후 우리 정책과 정합)
- 정합 기준(SSOT): 저장소 `.claude/rules/git-collaboration.md` (trunk-based, PR #418) + `docs/CICD/integration-release-strategy-ko.md` §2·§3·§7

## 변경 이력

| 날짜 | 변경 | 사유 |
|------|------|------|
| 2026-10-19 (2026-11-25 씽크북판에서 합침) | Step 4.5 (가) 의 ⚠ 조항 교체 — 「인라인 0건이면 지적 없음 → Step 4.6」을 **「개요 산문과 판정 등급을 먼저 읽고, 검증 가능한 주장이 있으면 코드로 대조한다」**로 고침. 직진 조건을 「Looks good + 인라인 0건 + 산문 주장 없음」 셋 모두로 조이고, 스레드가 없을 때의 응답 경로(PR 일반 코멘트)를 명시. Step 4.6 진입 줄도 이 조항을 가리키게 정정 | PR #2815 실증 — 인라인 0건·구조화 필드 `No open issues`·등급 「Needs a closer look」인데 **개요 산문의 지적 세 갈래가 전부 사실**이었다(초기화 범위 한정 누락 · 서로 다른 두 근거를 한 문장에 묶음 · 배선 좌표·심볼 이름 2건 오류). 종전 조항을 그대로 적용하면 셋 다 통과한다 — **Copilot 은 좌표를 못 잡는 지적을 산문에만 적는다**는 것이 조항의 전제에서 빠져 있었다. PO 컨펌 후 개정 |
| 2026-08-11 | Step 9 cleanup 블록 결함 3건 수정: ① 블록 채우기 직전 대상 체크아웃(메인 저장소) 브랜치 재측정 추가 — (나)는 본인 `feature/<name>`이 아니면 블록 전체를 파일 단위 되돌리기(`git restore`)로 대체, (가)는 `main`이 아니면 5) 로컬 sync만 제외 ② 원격 branch 삭제 줄에 `git ls-remote --heads origin` 실존 확인 게이트 추가(실존할 때만 포함, "오류 무시" 안내 제거) ③ worktree 삭제 fallback에 `cmd /c rmdir /s /q`(경로별 반복 호출) 추가 + 명령 연결은 `;`로 고정(PowerShell 5.1 `&&` 미지원) — 경계 매트릭스에 재측정 행 추가 | 학습 `cleanup-block-must-match-unowned-checkout`(2026-08-11) — 여러 세션이 번갈아 쓰는 메인 저장소가 작업 중 다른 세션의 PR 브랜치로 바뀌어 있어, 템플릿을 그대로 채웠다면 남의 체크아웃에 `git checkout main`을 제시할 뻔했다. 같은 날 PR #1109에서 문서 전용 PR의 원격 브랜치 잔존(`docs/claude-skill-rules-1811`), PowerShell 5.1의 `&&` 미지원, `cmd /c rmdir /s /q`의 다중 경로 미지원을 각각 실증 |
| 2026-09-06 | Step 4.2 주·대체 경로 맞바꿈 — 주 = REST `requested_reviewers` POST(추가), 대체 = `gh pr edit --add-reviewer`(교체, `reviewRequests` 빈 배열일 때만). 계기: 사내 PR에서 `--add-reviewer "@copilot"`이 사람 리뷰어 요청을 지움(sedomain #17 회부 → PMO #8 채택). 교훈: 규칙에 함정이 적혀 있어도 스킬이 그 명령을 지시하면 실행 시점에 스킬이 이긴다 — 규칙이 아니라 스킬을 고쳐야 재발이 멎는다(같은 구조 3건째: `environment.md` §히어독 · `/ecc:tdd`→`/tdd`) | 스킬 명령이 규칙을 덮는 구조 |
| 2026-09-12 | ★**리뷰어 지정 순서를 스킬이 정한다** — ①Step 4 생성 명령 3종에서 `--reviewer "@copilot"` 제거(리뷰어는 생성 **뒤** REST로만) ②**Step 4.3 사람 리뷰어 지정 신설**(REST 한 명씩 · `@` 접두 금지 · timeline 확인 · **추가만**) ③서두 경계를 「단 한 행위」→「두 행위, 추가만」으로 확장 ④매트릭스 행 추가. 계기: PO 지시 2026-09-08(*"코파일럿 리뷰부터 요청하고 리뷰어를 다음에 지정하면 기존 리뷰어들이 삭제되지 않음 … 근본적인 원인이 제거"*) + sedomain #17 회부 2건(명령 축 `2026-09-07-…-보충회부-…` / 순서 축 `2026-09-08-…-리뷰어지정순서-…`). ★**재번호는 하지 않았다** — `Step 4.2` 참조가 10곳이라 4.1로 당기면 그 참조가 전부 깨진다. 회부 제안의 번호는 외형이고 본질은 순서다(P-16). ⚠미측정: 코파일럿 **lite**를 REST로 고를 수 있는지 | 경고문이 아니라 순서를 고를 일 자체를 없애 원인을 제거 |
| 2026-08-08 | Step 4.2 신설(Copilot 리뷰 자동 신청 — 판정·확인·주/대체 경로·fail-open·신청 후 대기) + Step 4.6 신설(리뷰 후 3갈래 + 로컬 배포 detached HEAD 해법) + Step 6~9 순서 재편(머지 확인+flush → post-workflow → orphan scan → cleanup 블록 맨 마지막, done·archive는 Step 9 유일 지점) + 경계 매트릭스 정본화(allowlist 주/대체 + draft 해제 행위 기준 금지 + §12 "1회 예외" 비적용 + 적용 범위 PO 개인 세션 한정) + phase 표 2행·Flow 헤더 정정 + PR create 템플릿 3종 `--reviewer "@copilot"` 포함 | gh 2.89 `--add-reviewer @copilot` 공식 지원 실증으로 "gh CLI 미지원" 전제 소멸(관문 0). 사용자 요구 R1~R7 + R8(워크트리 유지·배포 테스트) + council 4-voice + santa-method(critical 8건 흡수) + PMO 하네스 감사 승인·권고 반영(2026-08-07). 2026-05-29 '결과 자동 수집 폐기'는 유지(요청 행위만 자동화). 산출물: sedomain `.claude/handoff/dev-flow-from-feature-copilot-revision.md`. 롤백: `~/.claude/_archived/skill-backup-2026-08-07/` |
| 2026-08-07 | Step 4에 "타이틀 반영은 SessionStart 훅 담당" 서술 추가 + Memory cross-ref에 훅·메모리 포인터 등재 | PR 생성 후 세션 타이틀에 `[PR #N]`을 자동 반영하는 요청 조사 — `set_session_title` MCP 도구는 현재 세션 대상 호출을 명시적으로 거부해 skill 안에서 자기 세션을 못 바꾸고, 유일한 대안은 SessionStart 훅의 `hookSpecificOutput.sessionTitle`(세션 경계에서만 발동, 공식 문서로 확인). 이슈 프리픽스는 dev-flow에 MD 관례로 별도 추가 |
| 2026-08-03 | Step 4 "워크트리 조기 정리" 폐기 — 워크트리는 머지될 때까지 유지. 경계 매트릭스 1행·Step 6 상호 참조·memory cross-ref 동기 정정 | 사용자 지시 — PR 등록과 머지 사이에 리뷰·CI 수정이 들어와 워크트리 재생성 비용이 발생한다. PR #925에서 실증(등록 직후 정리 → 몇 분 뒤 Copilot 리뷰 2건 → 재생성). 2026-07-29 조기 정리 결정을 철회한다 |
| 2026-07-29 | Step 4(PR 등록 직후)에 "워크트리 조기 정리" 신설 — worktree만 제거(PowerShell 블록 출력, branch는 유지), Step 6 (가) 블록에 중복 실행 방지 안내 추가, 경계 매트릭스·memory cross-ref 보강 | 사용자 지시 — 병렬 작업 모드(계정 2개 운영)에서 PR 등록 후 머지까지 워크트리를 붙들고 있으면 다음 작업 착수가 늦어진다. branch는 PR이 열려 있는 동안(Copilot 리뷰·CI 수정 대응) 필요할 수 있어 유지 |
| 2026-07-29 | Step 6 cleanup에서 agent 자동 삭제(원격·로컬 branch, worktree) 폐기 → PowerShell 블록 출력 + 사용자 직접 실행으로 전환. 단일 안전 gate(AskUserQuestion Y/부분/N 3분기) 제거, 경계 매트릭스·orphan scan 두 절도 동일 정책으로 정정 | 사용자 지시 — agent에 삭제 권한이 없어 시도해도 거부되므로 시도 자체를 없앤다. 저장소 `.claude/rules/git-collaboration.md` §11 "`git branch -D`·`git worktree remove` 거부 시 재시도 금지"와 정합 (2026-05-29 "cleanup agent 자동" 결정은 본 항목으로 대체) |
| 2026-07-29 | 블록 순서 정정 — 삭제(worktree → 로컬 branch → 원격 branch)를 앞에, `git checkout main` + `git pull --ff-only`를 맨 마지막에 배치. worktree 유무로 (가)/(나) 두 블록 분리 | 사용자 지시 (원격 삭제는 auto-merge가 대개 처리하므로 "혹시 모르니" 같은 블록에 포함, sync는 맨 마지막). (나) 메인 worktree 케이스만 `git checkout main`이 삭제보다 앞서는데, 체크아웃 중인 branch는 `git branch -D`로 삭제되지 않기 때문 |
