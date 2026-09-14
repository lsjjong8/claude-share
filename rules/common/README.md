# rules/common/

언어·도메인에 무관하게 모든 프로젝트에 적용되는 공통 룰 모음. 본 디렉토리는 글로벌 `~/.claude/rules/common/`에 그대로 들어가도록 설계됨.

---

## 파일 개요

| 파일 | 영역 | 핵심 |
| --- | --- | --- |
| `development-workflow.md` | 기능 구현 파이프라인 | research -> plan -> TDD -> review -> commit. karpathy-guidelines §4 Goal-Driven Execution을 구체화 |
| `git-workflow.md` | git 기본 정책 | commit format, PR title 컨벤션, branching strategy, post-merge sync, release tag 정책 |
| `git-collaboration.md` | git 협업 룰 (3-tier gitflow 변형) | main + dev + feature 3-tier, no-ff merge for feature -> dev, squash merge for dev -> main + multi-tag tagging |
| `performance.md` | 성능 최적화 | 모델 선택 (Haiku/Sonnet/Opus), context window 관리, plan mode 활용, build 문제 해결 |

`post-workflow.md`는 본 디렉토리가 아닌 상위 `rules/post-workflow.md` (top-level)에 있음. 워크플로우 후처리 8단계 파이프라인 (phase-log -> learn-eval -> instinct-status -> prune -> evolve -> rules-distill -> docs-staleness -> decision-log)을 정의하며, slash command 본체는 `commands/post-workflow.md`임.

---

## 적용 우선순위

1. 프로젝트 `.claude/rules/` 안 룰이 있으면 그 룰이 우선 (특정 위임)
2. 글로벌 `~/.claude/rules/` 안 언어별 룰 (`typescript/`·`python/`·`golang/` 등)이 있으면 본 `common/`을 override
3. `common/` 룰은 보편 default

---

## 통합 방법

본인 환경에 가져갈 때:

```powershell
# 전체 common 복사 (덮어쓰기 주의)
Copy-Item -Recurse rules\common "$env:USERPROFILE\.claude\rules\"

# 또는 파일별 선별 복사
Copy-Item rules\post-workflow.md            "$env:USERPROFILE\.claude\rules\"
Copy-Item rules\common\git-collaboration.md "$env:USERPROFILE\.claude\rules\common\"
```

기존 같은 이름 파일을 덮어쓰기 전에 본인 정책과 충돌 영역을 점검할 것.

---

## 관련 디렉토리

- `../README.md` — rules 영역 전체 진입점 (top-level)
- `../post-workflow.md` — 워크플로우 후처리 8단계 본문 (top-level 위치)
- `../../commands/post-workflow.md` — `/post-workflow` slash command 본체
