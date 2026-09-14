# Development Workflow

> This file extends [common/git-workflow.md](./git-workflow.md) with the full feature development process that happens before git operations.
>
> **선행 룰**: [`karpathy-guidelines.md`](./karpathy-guidelines.md) §4 Goal-Driven Execution이 "검증 가능한 성공 기준 정의 → 루프" 정신의 1차 출처. 본 문서는 그 정신을 단계별 절차로 구체화.

The Feature Implementation Workflow describes the development pipeline: research, planning, TDD, code review, and then committing to git.

## Feature Implementation Workflow

0. **Research & Reuse** _(mandatory before any new implementation — §3.4 경량 경로는 제외)_

   > **경량 경로 예외** (2026-08-17 A-4): §3.4 3조건을 **모두** 충족하는 변경에는 본 단계를 적용하지 않는다. 오타 수정·주석·docs에 GitHub 코드 검색과 패키지 레지스트리 조사를 요구하면 비용이 변경 자체보다 커진다. "새 구현(new implementation)"이 아니면 애초에 해당하지 않는다.

   - **GitHub code search first:** Run `gh search repos` and `gh search code` to find existing implementations, templates, and patterns before writing anything new.
   - **Library docs second:** Use Context7 or primary vendor docs to confirm API behavior, package usage, and version-specific details before implementing.
   - **Exa only when the first two are insufficient:** Use Exa for broader web research or discovery after GitHub search and primary docs.
   - **Check package registries:** Search npm, PyPI, crates.io, and other registries before writing utility code. Prefer battle-tested libraries over hand-rolled solutions.
   - **Search for adaptable implementations:** Look for open-source projects that solve 80%+ of the problem and can be forked, ported, or wrapped.
   - Prefer adopting or porting a proven approach over writing net-new code when it meets the requirement.

1. **Plan First**
   - Use **ecc:planner** agent to create implementation plan
   - Generate planning docs before coding: PRD, architecture, system_design, tech_doc, task_list
   - Identify dependencies and risks
   - Break down into phases

2. **Verification Strategy**

   [`karpathy-guidelines.md`](./karpathy-guidelines.md) §4 Goal-Driven Execution을 작업 유형별로 구체화한다.
   분류는 **파일별** — 한 PR이 여러 파일에 걸치면 파일 단위로 (a)/(b) 적용한다.

   **(a) MANDATORY test-first (TDD RED→GREEN)** — 파일 또는 변경이 다음 중 하나라도 해당하면 적용

   - 버그 수정: 부모 커밋에 RED 재현 테스트 필수. `git stash` 후 RED, restore 후 GREEN.
   - 신규 비-UI 동작 (feature add): 새 behavior는 실패 테스트로 명세 후 구현. karpathy §4 "Add validation" 예시.
     예외 — 순수 presentational UI 컴포넌트는 (b)로 분류.
   - 순수 함수 추가/수정: deterministic input → output, I/O 없음, side-effect 없음
     (validator · parser · schema · escapeHtml · sanitizer · encoder · drift-guard 등).
   - Security-critical 파일 — 다음 패턴이면서 webview 메시지 / fs / path / sandbox 접근 코드 포함:
     `**/Panel*.ts`, `**/*MessageHandler*.ts`, `**/*ContentProvider*.ts`.
     순수 layout / style 컴포넌트는 제외.
   - 그 외: `fs.*` / `path.*` / `vscode.workspace.workspaceFolders` 가드 / iframe sandbox attr 변경.

   Mock setup이 RED 작성을 막으면 **escalation**:
   (1) 작업 중단, (2) commit message 또는 PR comment에 "(a) mock blocker" 기록,
   (3) 사용자 명시 승인 후에만 (b)로 임시 downgrade. 침묵 downgrade 금지.

   **(b) Allowed test-last (regression-style coverage)** — 파일이 (a)에 해당하지 않을 때만

   - UI tweak: `*.tsx` style props, Mantine styles, 테마 / spacing / transition 토큰.
   - 순수 presentational 컴포넌트 신규: 시각 검증 1차, Jest 보조.
   - 순수 refactor: 동작 변경 X + public API 변경 X + (a) security 패턴 미 touch.
     기존 테스트 before/after 모두 GREEN 필수.
   - Type-only / interface-only declaration: 행동 변경 없음 — type check만으로 충분.
   - Docs, config, dep bump (breaking change 0건일 때).

   **(c) Coverage gate (orthogonal)** — 커버리지 게이트는 작업 완료 시점만 검증. test-first/test-last 선택과 독립. **기준값은 [`testing.md`](./testing.md) § Minimum Test Coverage가 정본이며 여기 적지 않는다.**

   **(d) Test-quality 기준 (self-serving 회피)**

   - (a) 신규 테스트 commit 전 self-check:
     (i) observable behavior 단언인가 (implementation detail 아님)?
     (ii) spy/mock 내부 호출이 아닌 외부 결과인가?
     (iii) 부모 커밋에서 RED였는가?
   - (b) 신규 테스트: (i)(ii)만 적용, (iii) 면제.
   - 의심 시 `~/.claude/skills/learned/self-serving-test-audit.md`를 Read해 적용 (learned 문서 — `/`로 호출되는 스킬이 아님, 2026-08-09 감사 표기 정정).

   **(e) testing.md 정합** — testing.md "MANDATORY TDD" 표현은 본 §2 (a) 분류에 한정 적용. (b) 경로에서도 (c) coverage 게이트는 유효.

   **Agent**: (a) 경로에는 `ecc:tdd-guide` agent 호출 권장.

   **(f) /dev-flow chain 안 `/tdd` skill 호출 시점**

   TDD 본질 = Test-Driven = 구현 **전** 영역. 단 작업 분류별 정합:

   - **(a) 영역** (test-first MANDATORY): 구현 **전** `/tdd` 호출 — RED 테스트 작성 → 구현 → `/tdd`로 GREEN 확인 → 리팩토링.
   - **(b) 영역** (test-last allowed): 구현 **후** `/tdd` 호출 — 회귀 가드 작성. 사유: mock setup 부담 + 시각 검증 어려운 영역이라 RED 테스트 작성 자체가 어렵다.
   - 분류는 위 §2 (a)/(b) 목록을 그대로 쓴다 — 여기 다시 열거하지 않는다.
   - **의심 시 default**: 구현 **전** `/tdd` 호출 — karpathy-guidelines §4 "Define success criteria. Loop until verified." 정합 (RED 테스트 = success criteria, GREEN = verification).
   - **영역 분류 모호 시**: (a) 우선 가정 + mock blocker 발생 시 escalation 절차 (위 (a) 본문 mock blocker 영역 정합 — 작업 중단 + commit message 또는 PR comment에 "(a) mock blocker" 기록 + 사용자 명시 승인 후 (b)로 임시 downgrade).

   **dev-flow chain 영역 적용 흐름**:

   ```
   설계 (PRD)
      ↓
   영역 분류 ((a) vs (b) — 파일별)
      ↓
   (a) 영역: /tdd RED → 구현 → /tdd GREEN → 리팩토링
   (b) 영역: 구현 → /tdd 회귀 가드 (또는 jest --coverage 직접)
      ↓
   ecc:code-reviewer + ecc:security-reviewer (§3.5 Pre-Commit Gate)
      ↓
   commit + push
   ```

2.5. **Refactor & Cleanup** _(선택적 — 기능 단위 완료 시점에만)_

   > [`karpathy-guidelines.md`](./karpathy-guidelines.md) §3 Surgical Changes 우선. **본 단계는 자신이 만든 orphan(이번 변경으로 인해 미사용으로 바뀐 import·변수·함수)만 제거**한다. pre-existing dead code는 사용자 승인 또는 명시적 cleanup phase 지시 없이 제거하지 않고 발견 시 보고만 한다.

   - Use **ecc:refactor-cleaner** agent 또는 `/refactor-clean` 실행
   - Dead code, 미사용 export, 중복 로직 제거 (knip / depcheck / ts-prune 기반) — **본 PR 변경분이 만든 orphan에 한정**
   - 매 커밋마다 돌리지 말고 **기능 완료 시점**에만 수행 (느리고 잡음 많음)
   - 제거 후 테스트 재실행으로 회귀 없음 확인
   - 이 단계는 리뷰어가 "이거 안 쓰이는데요?" 지적을 사전 차단하기 위함

3. **Code Review**
   - Use **ecc:code-reviewer** agent immediately after writing code
   - Address CRITICAL and HIGH issues
   - Fix MEDIUM issues when possible
   - ★**구조 설계 축**(결합·의존 방향·모듈 깊이·계약 단일화)은 `~/.claude/_reference/engineering-principles.md` **§3 체크 절(7문항)로 본다** — code-reviewer 호출 시 이 절을 Read해 적용한다. §3.4 경량 경로 충족 시 생략한다 (2026-08-30 신설 — 배선 없는 참조 문서는 사문화된다는 P-3 실증이 근거)

3.4. **경량 경로 (Trivial Path) — 사소한 변경의 게이트 축소 (정본)**

   다음 3조건을 **모두** 충족하는 변경은 3단계(Code Review)와 §3.5의 리뷰 에이전트 호출을 생략할 수 있다:

   1. **diff 20줄 이하**
   2. **비보안 파일** — §3.5 security-reviewer 조건(fs/path 접근·사용자 입력·인증/권한/비밀·새 의존성·보안 가드 변경)에 해당하지 않음
   3. **동작 변경 없음** — 오타·주석·docs·설정값·순수 포맷팅

   생략 불가: Build·Lint·Tests 통과(§3.5 1~3단계)는 경량 경로에서도 유지. **§2 (a)/(b) 분류도 그대로 적용된다** — 경량 경로는 리뷰 에이전트 생략이지 TDD 면제가 아니다(2026-08-29 G7 보강: 3조건을 다 충족하는 변경은 대개 (b)이지만, 그 판정은 §2가 한다). 조건 충족이 모호하면 정규 경로를 따른다.
   근거: [karpathy-guidelines.md](karpathy-guidelines.md) "For trivial tasks, use judgment" — 본 §가 그 판단 기준의 정본이며, code-review.md·testing.md·agents.md가 본 §를 참조한다.

> **에이전트 이름 표기 (2026-08-17 R-1 2회차 정정)**: 이 문서를 포함한 규칙 4곳(여기 5건·`security.md`·`testing.md` 2건·`performance.md`)이 **접두어 없이** 에이전트를 지시하고 있었다. 실제 등록 타입은 `ecc:` 접두어가 붙은 것뿐이라, **아래 §3.5가 "반드시 실행한다"고 지정한 에이전트가 적힌 이름으로는 호출되지 않는 상태**였다. ~~9곳 전부 `ecc:`를 붙였다.~~ ⚠**그 완료 선언은 사실과 달랐다** (2026-08-28 sedomain 감사 G1 → 2026-08-29 PMO 실측·정정): 본 파일 3곳(`tdd-guide`·§3.4 위 체인 표기·§3.5 Verification Order)과 `performance.md` 1곳이 접두어 없이 남아 있었다 — **완료를 선언한 문단 바로 아래 절에서.** 4곳 전부 이번에 붙였다. 근거·경위는 pmo `audits/2026-08-17-r1-round2.md` §2.

3.5. **Pre-Commit Gate (BLOCKING)**

   > 본 게이트는 mechanical 검증(build·lint·test·diff). 변경 유형별 ISO/IEC 25010:2023 9 품질 특성 체크리스트(5단계)는 [`quality-model.md`](./quality-model.md) §3.

   **Verification Order (run before agents)**

   Before invoking ecc:code-reviewer or ecc:security-reviewer, pass in order:
   1. **Build** — zero errors
   2. **Lint** — zero warnings on changed files
   3. **Tests** — all pass, coverage는 [`testing.md`](./testing.md) § Minimum Test Coverage 기준
   4. **Diff review** — `git diff` sanity-check for debug code or secrets. ★그리고 **PR·이슈의 완료 조건 문장마다 그것을 검증하는 테스트가 있는가?** 없으면 그 문장은 검증되지 않은 채 닫힌다 (2026-08-30 로드맵 채택 — P-7 실증: 한 축만 고치고도 테스트·리뷰·CI 전부 녹색 통과)

   Agents catch design issues; this sequence catches mechanical failures.

   **검사가 초록인 것과 안전한 것은 다르다 — 범위를 먼저 센다** (2026-08-22 승격. 사례·근거 원문은 `~/.claude/skills/learned/guard-scope-narrower-than-target-set.md`)

   자동 검사를 근거로 *"여기는 안전하다"*고 말하기 전에 — ①검사해야 할 것 전체를 **코드에서 직접** 센다(가드 파일을 보고 뽑지 않는다) ②**센 것들이 같은 종류인지** 확인한다(이름·문자열이 같아도 용도가 다를 수 있다) ③장치가 **보는 것**을 센다. 차집합이 0이 아니면 그 자리가 무방비다.

   이 절차는 커밋 게이트에 한정되지 않는다 — 감사·리뷰에서 *"이건 이미 가드가 잡는다"*고 판단하는 순간에도 같다.

   **"없다"는 검색 결과는 부재의 증거가 아니다 — 그 축에 안 걸렸다는 뜻이다** (2026-08-22 승격. 축 목록·사례 원문은 `~/.claude/skills/learned/absence-claim-needs-different-axis.md`)

   부재를 결론으로 적기 전에 — ①검색어의 **출처**를 적는다(내 문서에서 온 검색어는 원문의 이름이 아니다) ②**다른 축**으로 재확인한다(이름·내용 문구·범위·서식·어휘 — 같은 축에서 검색어 수만 늘리는 것은 재확인이 아니다) ③안 돈 축이 남으면 *"없다"* 대신 **"이 축으로는 못 찾았다, 나머지 미확인"**으로 적는다 — 상대가 반박할 좌표를 주는 문장만이 검증 가능하다.

   - 구현 완료 후 커밋 직전, 다음 두 agent를 **반드시** 실행한다. 빌드·타입체크·테스트 통과는 필요조건이나 충분조건이 아님.
     - **ecc:code-reviewer** — 모든 코드 변경에 필수 (§3.4 경량 경로 충족 시 생략 가능)
     - **ecc:security-reviewer** — 아래 조건 중 하나라도 해당 시 필수:
       - 파일 시스템 접근 (`fs.*`, `path.*`)
       - 사용자 입력 처리 (웹뷰 메시지·form·외부 URI)
       - 인증·권한·비밀 관리
       - 새 런타임 의존성 추가
       - 기존 보안 가드 변경
   - CRITICAL/HIGH 이슈는 **전부 해결 후**에만 커밋 허용
   - 리뷰 결과 요약(agent verdict + 수정 내역)을 사용자에게 보고하고 "커밋 진행" 명시 승인 획득
     - **무인 세션(클라우드 루틴·예약 작업)은 이 승인 면제** (2026-08-11) — 응답할 사람이 없다. 대신 **draft PR까지만** 진행하고 커밋·push는 자기 `claude/` 브랜치에 한정한다. 머지·draft 해제는 종전대로 사람이 한다. 정본은 [`pmo-governance.md`](../pmo-governance.md) §무인 세션의 사람 컨펌 게이트 면제
   - 3단계(Code Review)가 이 게이트를 대체하지 않는다 — 3은 구현 직후 피드백 루프, 3.5는 커밋 직전 최종 검증

4. **Commit & Push**
   - Detailed commit messages
   - Follow conventional commits format
   - See [git-workflow.md](./git-workflow.md) for commit message format and PR process

5. **Pre-Review Checks**
   - Verify all automated checks (CI/CD) are passing
   - Resolve any merge conflicts
   - Ensure branch is up to date with target branch
   - Only request review after these checks pass
