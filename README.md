# claude-share

Claude Code 워크플로우용 글로벌 룰·skill·설정 묶음 (작성자가 직접 작성 자산만).

---

## 1. 한 줄 소개

이 묶음의 목적: [Claude Code](https://docs.claude.com/en/docs/claude-code) 사용자가 본인 환경에 가져다 쓸 수 있도록, 작성자가 직접 만든 워크플로우용 글로벌 룰·skill·설정을 외부 공유함.

---

## 2. 포함 자산

### 한국어 라벨 (2 분류)

| 라벨 | 의미 | 본 repo 포함 여부 |
| --- | --- | :--: |
| **직접 작성** | 작성자가 직접 설계·작성한 핵심 자산 (skill·rule·hooks·settings) | ◯ |
| **외부 출처 적응본** | `https://github.com/mattpocock/skills` 등 외부 origin을 작성자 환경에 맞춰 적응한 자산 | ✗ (§3 안내) |

### 본 repo에 들어 있는 자산

본 repo는 §"한국어 라벨 (2 분류)" 표의 **직접 작성** 자산만 담음. 따라서 아래 표는 라벨 컬럼 없이 경로·역할만 나열함.

| 경로 | 역할 |
| --- | --- |
| `skills/dev-flow/` | 개발 흐름 선택기 (Standard/Fast/Complex 3-tier) |
| `skills/to-handoff/` | 핸드오프 생성기 (PRD + dev-flow 진입 oneliner) |
| `skills/from-feature/` | feature 브랜치 마무리 (to-handoff와 짝) |
| `skills/list-up/` | todo·모니터링 트랙 deterministic 리스트업 |
| `skills/learned/` | 세션에서 추출한 학습 패턴 모음 |
| `skills/setup-matt-pocock-skills/` | Matt Pocock skills 셋업 스캐폴딩 (원본 환경에서는 정리됨 — 참고용 보존) |
| `skills/rules-audit/` | 글로벌 rules 비용·중복 감사 skill |
| `skills/zip-claude-archive/` | `~/.claude` 백업 아카이브 생성 skill |
| `rules/post-workflow.md` | 워크플로우 후처리 8단계 (rule 문서. slash command는 `commands/post-workflow.md` 참조) |
| `commands/post-workflow.md` | `/post-workflow` slash command — 8단계 파이프라인 자동 실행 본체 |
| `commands/santa-loop.md` | `/santa-loop` slash command — 독립 리뷰어 2모델 동시 승인(dual-review) 수렴 루프 |
| `rules/common/development-workflow.md` | 기능 구현 파이프라인 |
| `rules/common/git-workflow.md` | git 기본 정책 (commit format·PR 컨벤션·branching) |
| `rules/common/git-collaboration.md` | git 협업 룰 (3-tier gitflow 변형 — 원본 환경에서는 git-workflow.md로 통합됨. 참고용 보존) |
| `rules/common/performance.md` | 성능 최적화 룰 |
| `rules/common/karpathy-guidelines.md` | 코드 작성 판단 기준 (Karpathy 가이드라인 적응) |
| `rules/common/decision-check.md` | 의사결정 사전 점검 룰 |
| `rules/common/quality-model.md` | 품질 평가 모델 |
| `rules/common/communication-style.md` | 커뮤니케이션 스타일 룰 |
| `rules/common/ecc-tooling-quirks.md` | ECC 도구 사용 시 주의점 모음 |
| `rules/web/` | 웹 프론트엔드 rules 5종 (coding-style·hooks·patterns·security·testing) |
| `hooks/` | hook 메타 (`hooks.json` + README) |
| `scripts/hooks/` | 38개 hook 스크립트 (`.js`·`.py`·`.sh`). PreToolUse·PostToolUse·Stop·SessionStart·PreCompact 매처별로 동작 |
| `settings.json` | Claude Code permissions·hooks·env (본인 환경 검수 후 적용) |

### 표 하단 의미 안내

- **직접 작성** — 본 repo의 핵심. AI 선별 적용 또는 수동 복사로 본인 환경에 통합한다 (§4).
- **외부 출처 적응본** — 본 repo에 포함되지 않음. 원본 GitHub에서 직접 설치할 것 (§3).

---

## 3. 외부 출처 안내 (본 repo 미포함)

본 repo는 작성자가 직접 만든 자산만 담고 있음. 다음 외부 출처는 작성자 환경에서 함께 쓰이지만 본 repo에는 포함되지 않으며, 각자 원본에서 직접 설치해야 함.

### 3.1 Matt Pocock skills (13개)

- **원본**: `https://github.com/mattpocock/skills`
- **적응본 13개**: `caveman`·`diagnose`·`find-skills`·`grill-me`·`grill-with-docs`·`improve-codebase-architecture`·`prototype`·`tdd`·`to-issues`·`to-prd`·`triage`·`write-a-skill`·`zoom-out`
- **연계**: 본 repo의 `dev-flow`·`to-handoff`는 `improve-codebase-architecture`·`grill-with-docs`·`grill-me`와 함께 호출되도록 설계되어 있어, 원본 mattpocock/skills도 함께 설치하는 것을 권장함.

### 3.2 ECC plugin

- 작성자 환경에서 hook·skill 영역을 보강하는 외부 plugin.
- 본 repo는 ECC 의존 영역(`gateguard`·`fact-force` 등)을 포함하지 않음.
- 출처는 ECC 공개 배포처에서 확인할 것.

### 3.3 Karpathy guidelines plugin

- LLM 코딩 안티패턴 회피용 행동 룰. `karpathy-guidelines` skill로 제공됨.
- 본 repo의 `rules/common/development-workflow.md`가 §1~4 정신을 참조하나, plugin 본체는 본 repo에 포함되지 않음.

---

## 4. 설치 가이드

본 repo의 자산은 **전부 가져가지 말고 필요한 것만 골라서** 가져갈 것을 권장함. 일괄 덮어쓰기는 본인 환경과 충돌할 수 있음.

### 4.1 권장 방식 — AI에게 선별을 맡긴다

Claude Code 세션 안에서 다음과 같이 물어봄.

```text
이 repo (https://github.com/lsjjong8/claude-share)의 README.md를 읽고,
내 ~/.claude 환경에 어떤 자산을 어떤 순서로 통합하면 좋을지 제안해줘.
충돌 가능 영역은 미리 알려줘.
```

Claude가 본인 환경(`~/.claude/skills/`·`~/.claude/rules/`)을 살펴본 뒤,

- 어떤 skill·rule을 가져갈 만한지
- 기존 자산과 어떻게 공존시킬지
- 어떤 영역이 본인 환경과 충돌할지

를 함께 제안함. 그 결과를 확인한 후 실제 통합을 진행하면 충돌·중복 도입을 줄일 수 있음.

### 4.2 수동 적용 (대안)

원하는 자산만 직접 복사함.

```powershell
Copy-Item -Recurse skills\dev-flow      "$env:USERPROFILE\.claude\skills\"
Copy-Item -Recurse skills\to-handoff    "$env:USERPROFILE\.claude\skills\"
Copy-Item         rules\post-workflow.md "$env:USERPROFILE\.claude\rules\"
Copy-Item         rules\common\git-workflow.md "$env:USERPROFILE\.claude\rules\common\"
```

`settings.json`은 절대 경로·secret이 들어 있을 수 있으므로 본인 환경 기준으로 검수한 뒤 필요한 키만 부분 통합함. **전체 덮어쓰기는 금지**.

### 4.3 hook 도입 방식

본 repo는 `hooks/` (38개 스크립트 + 메타 통합) + `settings.json`의 `hooks` 섹션을 함께 제공함. 두 영역이 함께 있어야 hook이 실제로 동작함.

#### 단계

1. **hooks 디렉토리 통째 복사** — 본 repo의 `hooks/` 전체(38개 스크립트 + `hooks.json` + `README.md`)를 본인 환경 `~/.claude/hooks/`로 복사함.

   ```powershell
   Copy-Item -Recurse hooks "$env:USERPROFILE\.claude\"
   ```

2. **`settings.json` hooks 섹션 머지** — `settings.json`의 `hooks` 키에 등록된 항목 중 필요한 것만 본인 settings에 추가함. 본 repo는 `hooks/` 단일 디렉토리로 통합된 구조이지만, `settings.json` 본문은 작성자 환경(분리 구조였던 이전 시점)의 절대 경로(`C:\Users\Seungjong\.claude/scripts/hooks/...`)를 그대로 담고 있음. 사용 시 본인이 통합 경로(`~/.claude/hooks/...`)로 재작성함.

3. **검증** — Claude Code 재시작 후 새 세션에서 hook이 발동하는지 확인. `[Hook] ...` 로그가 stderr에 보이면 정상.

각 hook 동작 개요는 `hooks/README.md` 참조 (PreToolUse·PostToolUse·Stop·SessionStart·PreCompact 매처별 카테고리 + 매처별 hook 표).

> 주의 — settings.json에 등록된 hook 외에도 ECC plugin 출처 hook이 섞여 있을 수 있음. plugin 의존 hook은 ECC가 설치되지 않으면 동작하지 않음. 본인 환경에서 동작 안 하는 hook은 settings.json에서 해당 항목을 제거하거나 ECC plugin을 함께 설치하면 됨.

---

## 5. harness-audit 점수

본 share repo 자체(`claude-share/`) 기준으로 ECC `harness-audit` skill을 자동 실행해 측정한 점수임. **본 점수는 일부 점수임** — 외부 공유 가능한 자산만 골라 노출했기 때문이며, 작성자 메인 프로젝트 환경에서는 **39/39 만점**이 측정됨 (§5.3 비교 참조).

- **본 repo 점수**: **4/39 (10.3%)**
- **기준일**: 2026-05-27
- **측정 도구**: ECC harness-audit.js (rubric `2026-03-30`)

### 5.1 카테고리별 점수 (본 share repo 기준)

각 카테고리는 ECC harness-audit이 0-10으로 정규화한 점수(`정규화` 컬럼)와 카테고리별 max 가중치를 반영한 가중치 점수(`가중치` 컬럼)를 함께 보고함. 본문의 총점 **4/39**는 모든 카테고리의 가중치 점수 합산이며, max 합산은 `7+5+7+2+2+6+10 = 39`임.

| 카테고리 | 정규화 | 가중치 | 비고 |
| --- | :---: | :---: | --- |
| Tool Coverage | 6/10 | 4/7 | 글로벌 ECC skill·command은 share 자산 안에 일부 노출 |
| Context Efficiency | 0/10 | 0/5 | share repo 자체에 `AGENTS.md`·`CLAUDE.md` 없음 (외부 공유 부적합 영역 제외) |
| Quality Gates | 0/10 | 0/7 | share repo 자체 CI workflow 부재 |
| Memory Persistence | 0/10 | 0/2 | memory 영역은 개인 의사결정 ledger라 share 정책상 제외 |
| Eval Coverage | 0/10 | 0/2 | share repo 자체 test 폴더 없음 (자산 정의만 담은 repo이므로 의도된 결과) |
| Security Guardrails | 0/10 | 0/6 | hooks는 본 repo에 포함되나 audit이 share repo 자체에 한정해 평가 |
| GitHub Integration | 0/10 | 0/10 | `.github/workflows/` 부재 (외부 공유용 자산 정의 repo이므로 자연스러움) |

### 5.2 단서 — 본 점수가 낮은 이유

본 점수는 ECC harness-audit의 **consumer mode** (`claude-share/`가 ECC repo 자체가 아닌 자산 정의 repo) 기준임. 점수가 낮은 사유:

1. **자산 정의 repo의 성격** — 본 repo는 작성자가 만든 skill·rule·hooks를 외부 사용자가 가져다 쓸 수 있도록 노출하는 영역임. CI workflow·테스트 폴더·프로젝트 단위 `.claude/` 등은 실제 작업 프로젝트에서 동작하지 본 repo에서 동작할 영역이 아님.
2. **개인 영역은 share 정책상 제외** — `memory/`(의사결정 ledger·backlog SSOT)·세션 기록·자격증명 등은 외부 공유 부적합으로 제외됨. audit은 이 영역 부재를 감점함.
3. **자산 일부만 노출** — 작성자가 직접 작성한 skill 6개·rules 5개·hooks 38개·`commands/post-workflow.md` 등 핵심 자산만 골라 담음. 이는 PRD 정책에 따른 의도된 결과임.

### 5.3 작성자 메인 프로젝트 비교 — 39/39 만점

같은 ECC `harness-audit`을 작성자 메인 프로젝트(`sedomain-ex-system-modeler/`) 환경에서 실행하면 **39/39 만점**이 측정됨.

| 환경 | 점수 | 의미 |
| --- | :---: | --- |
| 작성자 메인 프로젝트 (`sedomain-ex-system-modeler/`) | **39/39 (100%)** | 프로젝트 단위 `.claude/`·`AGENTS.md`·`CLAUDE.md`·`.github/workflows/`·tests·hooks·memory 모두 완비 |
| 작성자 글로벌 환경 (`~/.claude`) | 15/39 (38.5%) | 글로벌 자산만 측정 (프로젝트 영역 미포함) |
| 본 share repo (`claude-share/`) | **4/39 (10.3%)** | 외부 공유 가능 자산 일부만 노출 (본 repo) |

본 share repo의 자산을 외부 사용자가 자기 프로젝트에 통합한 뒤 그 프로젝트 환경에서 `harness-audit`을 실행하면 작성자 메인 프로젝트 점수에 가깝게 측정될 수 있음. 본 repo 점수는 "자산 정의 repo 자체의 audit"이며 "자산 통합 후의 효과"가 아님을 유의할 것.

---

## 6. 본 묶음이 만들어지는 방식

본 repo는 작성자 환경의 `~/.claude/` 폴더에서 `/zip-claude-share` skill로 자산을 추출해 만들어짐.

- 추출 정책 (allow-list): 직접 작성 skill 6개 + 글로벌 rules 5개(post-workflow + common/{development-workflow, git-workflow, git-collaboration, performance}) + `commands/post-workflow.md` + `hooks/` 통합 (38개 스크립트 + 메타) + `settings.json` + `handoff/schema.json`(있는 경우)
- 제외 정책: `CLAUDE.md`·`projects/`·외부 plugin 본체·Matt Pocock 적응본·세션 기록·자격증명은 allow-list에 없으므로 자동 제외
- skill SSOT: `skills/zip-claude-share/SKILL.md` (작성자 환경 전용. 본 repo 미포함)

---

## 7. 음성 hook (개발 예정)

`grill-with-docs` 같은 사용자 입력 대기 시점에 음성 알림(TTS)으로 주의를 환기하는 hook을 별도 트랙으로 **개발 예정**임.

- 활용 의도: `grill-with-docs` 진행 중 답변 대기 시점에 TTS 알림
- 기술 후보: Windows SAPI (PowerShell `Add-Type System.Speech`) 또는 Web Speech API
- 트리거 후보: `PreToolUse:AskUserQuestion` 또는 `Notification`
- 공개 시점 미정. 우선순위 낮음.

---

## 8. LICENSE

**Dual License** — 코드와 문서를 분리 적용함.

| 자산 종류 | 라이선스 | 적용 파일 |
| --- | --- | --- |
| 코드 (`.ps1`·`.js`·`.json` schema 등) | **MIT** | `LICENSE-CODE` |
| 문서 (`.md`·README) | **CC-BY-4.0** | `LICENSE-DOCS` |

### Attribution 가이드

본 repo 자산을 downstream에서 사용·수정·재배포할 때:

- **코드** — MIT 표준 attribution: copyright 표기 + 라이선스 사본 동봉
- **문서** — CC-BY-4.0 attribution: 원저자·repo URL·변경 사실 명시

```text
Source: https://github.com/lsjjong8/claude-share
Modified: <변경 내역 한 줄>
License: MIT (code) / CC-BY-4.0 (docs)
```

### 외부 출처 자산

본 repo는 직접 작성 자산만 포함하므로 Matt Pocock skills·ECC plugin·Karpathy plugin 등 외부 출처는 본 라이선스 범위 밖임. 각 출처의 라이선스를 별도 확인할 것.

