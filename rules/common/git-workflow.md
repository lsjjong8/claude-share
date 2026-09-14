# Git Workflow

## 계정 세팅

계정 상태(git 커밋 저자·gh 활성 계정·회사 저장소 로컬 override)의 정본은 [`account-status.md`](../account-status.md) — 2026-08-09 감사에서 상태 SSOT로 분리. 규칙은 하나만 남긴다: **첫 커밋 전에 `git config user.email`로 저자를 확인한다.**

## 에이전트 직접 실행 범위 (정본)

> 2026-08-18 PO 결정으로 신설. 계기가 된 발언: *"각 프로젝트 세션은 git add, commit, push는 해도 되. 권한을 부여하려고 해.. 이거 관련해서 지침 없어서 맨날 나한테 명령어를 주나? 삭제 같은 파괴적인거 외에는 해도 됨."*
>
> ⚠ **원인은 권한 부재가 아니었다.** 실측(2026-08-18): `~/.claude/settings.json` allow에 `Bash(git add:*)`·`Bash(git commit:*)`·`Bash(git push:*)`가 **이미 있었다.** 원인은 **이 조항이 없어서**, 아래 §Branch Hygiene·§Pull Request Workflow와 [`security.md`](security.md) §Tier 3·[`ecc-tooling-quirks.md`](ecc-tooling-quirks.md)의 **좁은 한정이 git 전반으로 번진 것**이다.

### 에이전트가 직접 실행한다 — 사용자에게 명령을 넘기지 않는다

`git add <경로>` · `git commit` · `git push`(일반) · `git checkout`·`git switch`·브랜치 **생성** · `git merge` · `git pull` · `git fetch` · `git stash`(push/list/show) · `git tag`(annotated) · `git worktree add`

### 사용자가 실행한다 — 명령 텍스트만 제공한다

| 작업 | 근거 |
|---|---|
| `git push --force` / `-f` | settings deny |
| `git reset --hard` · `git clean -fd*` | settings deny |
| `git stash pop` | settings deny |
| **브랜치·워크트리 삭제** | 아래 §Branch Hygiene |
| **이력 재작성** (`filter-repo` · `rebase -i`) | 되돌릴 수 없다. PO 개별 승인 사항 |
| PR draft 해제 · 머지 | 아래 §Pull Request Workflow |
| `rm`·`Remove-Item` 계열 | [`ecc-tooling-quirks.md`](ecc-tooling-quirks.md) §Bash Destructive Command Block |
| 클라우드·인프라 CLI 자원 변경 | [`security.md`](security.md) §Cloud/Infra CLI Tier 2·3 |

### ★ 위 둘째 표 밖으로 일반화하지 않는다

*"명령 텍스트만 주고 사용자가 실행한다"*는 **둘째 표에 적힌 것에만** 적용된다. **한 번의 권한 거부를 근거로 "에이전트에게 커밋 권한이 없다"로 넓히지 않는다** — 2026-08-18에 실제로 그 오류가 났고 PO가 *"내가 막지 않았잖니"*로 정정했다. 막힌 것처럼 보이면 먼저 **명령 형태**를 의심한다(아래 실무 1).

### 실무 3가지 (실측 근거 있음)

1. **`cd <경로> && git ...`를 쓰지 않는다 — `git -C <경로> ...`를 쓴다.** `cd`가 allow에 없어 복합 명령 전체가 권한 프롬프트를 띄운다. `git -C`는 통과한다 (2026-08-18 실증 2건).
2. **`git add -A`를 경로 없이 쓰지 않는다.** 글로벌 deny가 `git add -A*`·`git add .`·`git add -u*`를 막는다 — **다른 세션 산출물을 통째로 스테이징하는 사고**를 막는 장치이며 2026-08-18에 2건 발생했다. 삭제·미추적 파일까지 담아야 하면 **`git -C <경로> add -A <경로>`**로 **경로를 지정**한다. 이 형태를 쓰는 이유는 deny 패턴을 비껴가기 위해서가 아니라 **경로를 항상 명시하게 만들기 위해서**다. **프로젝트가 이보다 좁게 정하면 그쪽을 따른다**(2026-08-29 G6 — 예: sedomain은 이 형태도 금지).

3. **같은 저장소에 다른 세션이 붙어 있을 수 있다.** 커밋 직전 `git status --porcelain`을 보고 **내가 만들지 않은 파일**이 있으면 그것은 남의 산출물이다 — 담지 않는다. 부득이 담아야 하면 **커밋 메시지가 담긴 것 전부를 대표하게** 쓴다. **실증 (2026-08-18)**: 한 트랙의 회신 문서가 다른 트랙의 *"반영"* 커밋에 들어가 **메시지와 내용이 어긋났다**. `push --force`가 금지라 되돌릴 수 없다. ★**세션을 떠나기 전에도 `git status --porcelain`을 한 번 더 본다** (2026-08-29 sedomain 회부 승격) — 상대는 "커밋 직전"이 아니라 **커밋 이후·세션 종료 전**에도 들어온다(2026-08-27 실증: 마지막 커밋 14:37 직전엔 깨끗했는데 14:46에 다른 세션이 같은 워크트리의 `package.json`을 수정, 우연히 발견). **내가 만들지 않은 변경이 있으면 되돌리지 말고 보고한다** — 발견한 세션이 정리하려 들면 남의 작업을 지운다.
4. **`.git/` 아래 `*.lock`이 보이면 즉시 사용자에게 알린다 — 기다리지 않는다.** 대상은 `index.lock` 하나가 아니다 — `HEAD.lock`·`objects/maintenance.lock` 등 **여러 lock이 한 트랜잭션에서 동시에 남는다**(2026-08-22 invest 실증: 3종 동시 잔존, `index.lock`만 지워 두 번째로 막혔다). 전수 확인: `Get-ChildItem "<repo>\.git" -Recurse -Filter *.lock` (PowerShell). 다른 세션이 쓰는 중이거나 비정상 종료의 잔재인데, 에이전트는 `rm` 계열이 막혀 지울 수 없다. **그 자리에서 작업이 멈추므로** 기다리는 것은 비용만 늘린다.

> ⚠ **2026-08-19 정정 — 위 두 항목을 인과로 묶지 말 것.** 처음 쓸 때 *"lock 방치 중에 다른 세션이 트리 전체를 담아 삼켰다"*는 인과를 **실증이라 달았으나 미검증이었다.** 실측하니 그 커밋은 lock 해제 약 **1시간 뒤**였다 — 저장소에 **타임존이 섞여 있어**(한 트랙만 `+0000`으로 커밋한다) 시각을 잘못 읽은 것이다. **3번과 4번은 각각 타당하나 서로의 근거가 아니다.** 왜 담겼는지는 아직 아무도 모른다.


### 프로젝트 룰이 우선한다

프로젝트가 다르게 정하면 그쪽을 따른다 — 예: sedomain `.claude/settings.json`은 `Bash(git *)`를 열고 자체 deny로 파괴적 명령만 막는다. 프로젝트 설정이 없으면 글로벌을 상속한다(2026-08-18 실측: `.claude/settings.json`을 가진 프로젝트는 sedomain·claude-code-best-practice 둘뿐).

## Commit Message Format
```
<type>: <한글 설명 (자세하게)>

<optional body — 한글>
```

Types: feat, fix, refactor, docs, style, test, chore, perf, ci

- 메시지는 type prefix 뒤 **한글로 자세하게** 작성
- 수정 내역이 여러 기능에 걸쳐 있으면 **기능별로 그룹화하여 별도 커밋**
- 커밋 후 push까지 함께 수행

Note: Attribution disabled globally via ~/.claude/settings.json.

## Post-Merge / Post-Pull Workspace Sync

`git merge` 또는 `git pull` 직후 `pnpm-workspace.yaml` 또는 패키지 `dependencies`가 변동된 경우, build/test 실행 이전에 `pnpm install`(또는 사용 패키지 매니저 install)을 선행하여 workspace symlink를 재동기화한다.

누락 시그널:
- esbuild: `Could not resolve "<workspace-pkg>"`
- tsc: TS2307 `Cannot find module '<workspace-pkg>'`
- `packages/<x>/node_modules/`에 workspace 패키지 symlink 부재

이 시그널을 즉시 build 도구 설정 오류로 진단하지 말고 symlink 누락을 먼저 의심한다.

## Pull Request Workflow

When creating PRs:
1. Analyze full commit history (not just latest commit)
2. Use `git diff [base-branch]...HEAD` to see all changes
3. Draft comprehensive PR summary
4. Include test plan with TODOs
5. Push with `-u` flag if new branch
6. **PR 생성 주체는 프로젝트 룰과 `from-feature` 스킬의 경계 매트릭스가 정본이다** (이 한정은 **PR 생성·머지에만** 걸린다 — §에이전트 직접 실행 범위 참조) — 기본값은 사용자 직접 생성이고, 프로젝트 룰이 에이전트 생성을 허용하면(예: sedomain `git-collaboration.md` §12) 그쪽이 우선한다. 에이전트가 생성하는 경우 **항상 `--draft`** — 미완성 PR이 검토(ready) 전에 머지되는 사고를 기계적으로 방지한다(draft는 머지 버튼 비활성). draft 해제(`gh pr ready`)·머지는 사용자가 검토 후 직접 수행한다. (2026-08-09 감사 S2 — 본 파일과 from-feature의 기본값 역전 해소)

### PR Title Format

- 형식: `<type>(<scope>): <한글 설명>` (commit format과 동일 컨벤션 적용)
- scope는 모노레포 패키지명 권장. 예: `feat(doc-editor): ...`, `fix(mapping-matrix): ...`
- type 목록은 §Commit Message Format과 동일 (재열거하지 않는다 — 2026-08-09 감사 D10)

### PR Size Guideline

- 변경 < 500 lines ideal. 초과 시 분리 검토 권장
- 초과가 불가피한 경우(예: 패키지 신설, 누적 dev → main 통합) PR body 요약에 사유 명시

### PR Description Structure

**수신자 축으로 양식이 갈린다** (2026-08-22 PO 지시 — 이슈·PR 공통):

- **외부 개발자에게 논의·리뷰를 요청하는 이슈·PR → W2HO 양식**: `## What`(무엇을 바꾸나/제안하나) / `## Why`(왜 필요한가) / `## How`(어떻게 구현/해결하나) / `## Opinion`(작성자 의견 + **리뷰어가 답해 줄 판단 지점을 명시**). 외부 대상이므로 [`communication-style.md`](communication-style.md) §청중별 톤 차등화의 강화 항목(풀어쓰기 필수·식별자 의미 부기·절대 날짜)도 함께 적용된다.
- **PO만 보는 이슈·PR → 프로젝트 `.github/` 기본 템플릿** 활용:
  - 프로젝트별 `.github/PULL_REQUEST_TEMPLATE.md`가 있으면 우선 적용
  - 부재 시 최소 권장 섹션: `## 요약` / `## 변경 유형` / `## 영향 범위` / `## 검증` / `## 관련 이슈`
- ★**규모가 크거나 배포에 영향을 미치는 변경(CI·빌드 파이프라인·릴리스 설정 등)은 W2HO로 리뷰를 요청하고 승인을 기다린다 — 승인 없이 머지하지 않는다** (2026-08-22 PO). 셀프 머지·즉시 머지 금지가 이 유형의 기본값이다.
  - **우선순위 판정 (2026-08-23 sedomain 회부 → PMO)**: 외부 대상이면 **W2HO가 프로젝트 템플릿을 덮는다** — "템플릿 우선"의 근거는 프로젝트 사정이고 W2HO의 근거는 수신자 축이라 층이 다르다. PO 전용일 때만 템플릿 우선.
  - **자동 머지 저장소 번역**: 그런 저장소에서 "승인 대기"는 **"승인 없이 `gh pr ready` 전환하지 않는다"로 읽는다.** 상세(함정 2건 포함) 정본은 sedomain `git-collaboration.md` §12.2 — 프로젝트 사실이라 여기 복제하지 않는다(2026-08-29 G5 축소 — 종전에 sedomain 실측 문단이 글로벌 본문에 들어와 있던 역방향 오염 해소).
- 이슈 자동 연결: `Closes #N` 또는 `Refs #N` footer (양쪽 공통)

## Branch Naming

| 접두 | 용도 |
|------|------|
| `feature/<설명>` | 새 기능 |
| `fix/<설명>` | 버그 수정 |
| `hotfix/<설명>` | 프로덕션 긴급 수정 |
| `refactor/<설명>` | 동작 변경 없는 리팩토링 |
| `docs/<설명>` | 문서 |
| `release/<version>` | 릴리스 준비 |
| `experiment/<설명>` 또는 `poc/<설명>` | 실험 · 검증 |

- 설명은 kebab-case, 영문 권장 (CI · 필터링 · 검색 호환)
- 이슈 번호 prefix 허용. 예: `feature/189-doc-editor-demo`
- **프로젝트 규칙이 접두·형식을 다르게 정하면 그쪽이 우선한다** (2026-08-29 G4 — sedomain `git-collaboration.md` §16.2가 override를 선언하는데 글로벌 쪽에 위임 문구가 없던 공백 해소)

## Branching Strategy

- **GitHub Flow** 채택 (기본). `main`은 항상 deployable. feature branch → PR → review → merge → release
- 일부 프로젝트는 3-tier (`feature → dev → main`) 사용. 프로젝트 CLAUDE.md 또는 `.claude/rules/`에 명시되어 있으면 그쪽이 우선

## Merge / Rebase Policy

- 공유 브랜치(`main`, `dev`) → **merge 사용**. 이미 push된 브랜치 rebase 금지 (협업자 작업 깨짐)
- 로컬 feature 브랜치를 main과 동기화 → **rebase 허용**
- force push가 필요한 경우 **`--force-with-lease` 강제**. `main` · `dev`에는 force push 금지
- merge 방식 선택은 PR Target 섹션에 명시 (squash-and-merge / `--no-ff` / rebase)

## Release & Tagging

- **SemVer 준수**: MAJOR.MINOR.PATCH
- annotated tag 사용: `git tag -a vX.Y.Z -m "<요약>"` (lightweight tag 금지 — metadata 보존)
- 모노레포의 경우 각 패키지 `package.json` version 동기화 정책 명시
- changelog 생성:
  - 간단: `git log vPrev..vNew --oneline --no-merges`
  - 자동: conventional-changelog 또는 release-please

## Branch Hygiene

- merged 브랜치는 정리 대상 — **단 에이전트는 브랜치·워크트리 삭제를 직접 실행하지 않는 것이 기본값이다.** (이 한정은 **삭제에만** 걸린다. 브랜치 생성·체크아웃·머지는 에이전트가 직접 한다 — §에이전트 직접 실행 범위) 사용자가 직접 실행할 명령 텍스트를 제시한다(`from-feature` 스킬·pmo ADR-002·sedomain `git-collaboration.md` §11 전부 같은 원칙). 프로젝트 룰이 다르게 정하면 그쪽이 우선한다. (2026-08-09 감사 S3 — 기존 "규정 없으면 에이전트가 삭제 진행" 기본값을 반전)
- 정기적으로 `git fetch -p`로 stale remote ref 정리
- orphan branch (push만 됐고 PR 없는 브랜치) 감지: `from-feature` skill의 orphan branch scan 활용

> For the full development process (planning, TDD, code review) before git operations,
> see [development-workflow.md](./development-workflow.md).
