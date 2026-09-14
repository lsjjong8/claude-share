# skills/

본 디렉토리는 직접 작성 Claude Code agent skill 6개를 담음. 각 skill은 `<skill-name>/SKILL.md` 형식으로 정의되며 Claude Code가 자동으로 검출해 trigger 키워드와 매칭함.

본 디렉토리는 글로벌 `~/.claude/skills/`에 그대로 들어가도록 설계됨.

---

## 파일 개요

| skill | 폴더 | 역할 |
| --- | --- | --- |
| **dev-flow** | `dev-flow/` | 3-tier 개발 흐름 선택기 — Standard / Fast / Complex. 작업 성격에 맞는 step-by-step 슬래시 커맨드 시퀀스 안내 |
| **to-handoff** | `to-handoff/` | 설계 산출물(PRD) + dev-flow 진입 oneliner 핸드오프 생성기. 메인 세션 context 비대 시 다음 세션으로 인계 |
| **from-feature** | `from-feature/` | feature 브랜치 마무리 — PR body 한글 초안 + agent push + cleanup + MEMORY/vault batch flush + orphan branch scan. to-handoff와 짝 |
| **list-up** | `list-up/` | 활성 todo + 모니터링 트랙을 결정된 출력 양식으로 정렬해서 보여주는 skill. deterministic 출력으로 매 turn "리스트업" 반복 패턴 대체. read-only |
| **learned** | `learned/` | 세션에서 추출한 재사용 가능 학습 패턴 모음 (현재 43 파일). instinct·skill로 진화 후보 |
| **setup-matt-pocock-skills** | `setup-matt-pocock-skills/` | Matt Pocock skills(`https://github.com/mattpocock/skills`)를 신규 repo에 셋업하는 스캐폴딩 — AGENTS.md/CLAUDE.md에 `## Agent skills` 블록 + `docs/agents/` 구성 |

---

## skill 검출 메커니즘

Claude Code는 세션 시작 시 `~/.claude/skills/` 아래 모든 디렉토리를 스캔해 `SKILL.md`의 frontmatter `description`을 읽고, 사용자 발화·맥락에 따라 자동으로 매칭함.

```yaml
# SKILL.md frontmatter 예시
---
name: dev-flow
description: 3-tier 개발 흐름 선택기 — Standard/Fast/Complex. 사용자가 작업 시작·계획 단계에서 호출.
---

# 본문
```

수동 호출은 `/<skill-name>` 슬래시 커맨드로 가능.

---

## 통합 방법

```powershell
# 전체 skills 복사 (덮어쓰기 주의)
Copy-Item -Recurse skills "$env:USERPROFILE\.claude\"

# 또는 skill별 선별 복사
Copy-Item -Recurse skills\dev-flow     "$env:USERPROFILE\.claude\skills\"
Copy-Item -Recurse skills\to-handoff   "$env:USERPROFILE\.claude\skills\"
```

기존 동일 이름 skill을 덮어쓰기 전에 본인 환경의 SKILL.md와 충돌 영역을 점검할 것.

---

## 연계 skill (본 repo 미포함)

`dev-flow`·`to-handoff`는 다음 외부 skill과 함께 호출되도록 설계됨. 본 repo에는 포함되지 않으므로 별도 설치 권장.

- `improve-codebase-architecture` (mattpocock/skills)
- `grill-with-docs` (mattpocock/skills)
- `grill-me` (mattpocock/skills)

자세한 출처와 13개 적응본 목록은 share repo root `README.md` §3 참조.
