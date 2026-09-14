# ECC Tooling Quirks (도구 환경 인지)

본 문서는 ECC(everything-claude-code) 플러그인이 깐 훅으로 인해 발생하는 **도구 동작 차이**를 모델에게 사전 공지한다. 모르고 시도→차단→재시도하는 round-trip을 줄이고, 첫 시도부터 올바른 패턴으로 진행하기 위함.

## Edit/Write Fact-Forcing Gate

**목적 (우선)**: 편집 전 **실제 영향 분석**을 강제하기 위한 장치. 단순 형식 통과가 아니다. 이 gate는 [`karpathy-guidelines.md`](./karpathy-guidelines.md) §1 *Think Before Coding* 의 자동화이며, 그 정신을 따른다.

### Gate 메커니즘 (기계적)

- 파일당 **첫 Edit/Write/MultiEdit 호출은 차단된다** — 같은 응답 턴에 Grep + facts 텍스트를 함께 보내도 첫 호출은 막힌다.
- 차단된 뒤 **facts를 (재)제시하고 같은 편집을 재시도하면 통과한다** (block-then-retry). 즉 "한 번 막히고 두 번째 호출에서 통과"가 정상 흐름이다.
- **재시도는 다른 도구 호출을 끼우지 말고 곧바로 한다** — 차단과 재시도 사이에 Glob·Bash 등이 끼면 통과 상태가 초기화돼 다시 차단된다(2026-08-13 실측: 개입 있음 = 3회 호출, 개입 없음 = 2회 호출).
- facts는 매 시점 실제 분석을 담아야 한다 — **다른 턴**의 Grep·분석은 인정되지 않으며, 편집 시점 턴에서 확인·요약한다 (gate는 시점별 검증 강제).

> **정정 이력 (2026-07-15)**: 이전 서술은 "같은 턴에 Grep+facts+Edit를 묶어 보내면 (첫 호출에) 통과"였으나 실동작과 달랐다. 실제로는 파일당 첫 호출이 항상 차단되고 재시도에서 통과된다 (block-then-retry). Phase 230~234 연속 실증.
>
> **추가 주의 (2026-08-04)**: 같은 세션에서 이미 통과한 파일도 세션 재시작·컴팩션·날짜 변경 후에는 다시 차단된다 — 훅 오류가 아니다. 같은 세션 안이라도 다른 응답 턴의 재편집은 재차단될 수 있다(파일별 통과 상태에 캐시가 없다).

### Gate 통과의 *실질적 요구* (우선 적용)

편집 전 다음을 **실제로** 확인하라. 형식만 채우면 자기 자신을 속이는 셈.

1. **importers/references** — 이 파일을 import 또는 markdown link로 reference하는 곳을 Grep으로 확인하고, **결과를 읽고** 변경의 영향을 판단한다.
2. **public API / schema / contract** — 변경이 외부 인터페이스, 데이터 형식, 타입 계약에 영향을 주는지 확인.
3. **사용자 요청 verbatim 인용** — 작업 근거가 되는 사용자 지시를 그대로 인용 (해석 X, 추정 X).

→ Grep 결과가 예상 밖이거나 위험 신호이면 **편집 멈추고 사용자에게 보고**. 강행 금지.
→ 같은 파일을 이전 턴에 이미 분석했어도 **이번 턴에 Grep 재실행**. 디스크 상태는 변할 수 있고 gate는 시점별 검증을 강제한다.

### 안티패턴 (자기 점검)

다음에 해당하면 gate를 *형식만* 통과한 것이며, gate의 목적을 어긴 것이다:

- ❌ "통과만 되면 됨" 이라며 부정확하거나 무관한 Grep 호출
- ❌ Grep 결과를 열람·반영하지 않은 채 Edit 진행
- ❌ 직전 턴 분석을 근거로 이번 턴 Grep 생략 (gate가 차단함)
- ❌ facts 텍스트가 "import 없음, schema 없음" 같은 무성의한 한 줄로 끝남 — 의미 있는 영향 분석을 요약해야 함

## MCP 도구 경유 쓰기 — 낙관적 락이 없다 (2026-08-13 신설)

**일반 파일 편집에는 보호가 있다.** `Edit`/`Write`는 이 대화에서 Read한 뒤에만 쓸 수 있고, 그 사이 파일이 외부에서 바뀌면 실패한다(하네스가 파일 상태 추적). 사용자가 편집기·앱에서 고친 것을 덮어쓸 수 없다.

**MCP 도구를 거치는 덮어쓰기·삭제에는 그 보호가 없다.** 사전 Read를 요구하지 않고, 대상이 그 사이 바뀌었는지도 보지 않는다.

### 도구별 위험과 훅 적용 여부

**훅 열이 "적용"인 두 줄만 기계적으로 막힌다. 나머지는 여전히 조항일 뿐이다** (2026-08-18 갱신 — 범위·근거는 pmo `docs/adr/006-mcp-write-optimistic-lock.md`).

| 도구 | 위험 | 호출 전 확인 | 훅 |
|---|---|---|---|
| `mcp__scheduled-tasks__update_scheduled_task` | 프롬프트를 **통째로 교체**한다 | `list_scheduled_tasks`의 `path`를 **Read해 현재 내용 확인**. 앱 UI로 작업을 수정하면 SKILL.md가 새로 쓰이므로 mtime으로도 감지 가능 | **적용 (lock)** — 읽지 않았거나 읽은 뒤 바뀌었으면 거부 |
| `mcp__scheduled-tasks__delete_scheduled_task` | 되돌릴 수 없다. **실행 중 세션이 끊긴다** | `list_sessions`에서 그 작업의 세션이 `isRunning: true`인지 확인. SKILL.md는 디스크에 남지만 실행 중 작업은 복구되지 않는다 | **적용 (confirm)** — 첫 호출 차단, 확인 후 재시도 통과 |
| `mcp__scheduled-tasks__create_scheduled_task` | 같은 `taskId`면 기존 것을 덮어쓸 수 있다(미검증) | 기존 ID와 겹치지 않는지 목록 확인 | 미적용 — 덮어쓰기 여부가 미검증이라 막으면 정상 작업이 걸린다 |
| `CronCreate` · `CronDelete` · `RemoteTrigger` | 클라우드 루틴. 같은 구조로 추정(미검증) | 편집 전 현재 설정 조회 | 미적용 — 대상이 로컬에 없어 변경 비교가 성립하지 않는다 |
| Bash `mv` · `cp` | 대상 파일을 조용히 덮어쓴다 | 대상 존재 여부 확인 후 실행 | 미적용 — 훅을 Bash로 넓히면 모든 셸 명령에 붙는다 |

### 대조군 — 이미 락이 구현된 도구

`Artifact`는 같은 문제를 풀어 두었다. 배포 버전을 추적해 다른 세션이 먼저 갱신했으면 **409로 거부**하고, 강제 덮어쓰기는 `force: true`를 명시해야만 가능하다. 위 도구들에 훅을 붙일 때 참고할 형태다.

### 실증 (2026-08-13, 같은 날 2건)

1. `update_scheduled_task`로 루틴 프롬프트를 통째 교체했다 — **현재 내용을 읽지도 않았다.** 그 사이 사용자가 앱에서 프롬프트를 손봤다면 유실됐을 것이다
2. `delete_scheduled_task`로 작업을 지우면서 **실행 중이던 사용자 작업 세션을 끊었다.** 목록에서 `isRunning: true`를 보고도 삭제했다

### 훅 (2026-08-18 — 이전 "훅이 붙기 전까지의 임시 규칙" 절을 대체)

`~/.claude/scripts/hooks/mcp-write-lock.js`가 위 표의 "적용" 두 줄을 막는다. **이전 문언은 "훅 도입은 백로그 21번"이라 아직 없는 것처럼 적고 있었다 — 낡은 서술이었다.**

- **`lock`** — 이 세션이 대상을 읽었고 그 뒤 바뀌지 않았을 때만 통과한다. 읽은 적 없거나 그 사이 바뀌었으면 거부하며, **같은 호출을 반복해도 풀리지 않는다.** 푸는 방법은 대상을 **다시 읽는 것**이다(`Read` 도구든 `cat` 같은 셸 명령이든 인정한다)
- **`confirm`** — 첫 호출을 막고 확인 사항을 알린다. 확인 뒤 같은 호출을 한 번 더 하면 통과
- **프로젝트별 적용** — 위 두 줄 외의 MCP 도구는 프로젝트가 `<프로젝트>/.claude/mcp-write-lock.json`에 적어야 대상이 된다. 파일이 없으면 아무 일도 없다. 작성법은 ADR-006 §6, 점검은 `node "$HOME/.claude/scripts/hooks/mcp-write-lock.js" --check <프로젝트경로>`
- **해제** — 환경변수 `MCP_WRITE_LOCK=off`

**표의 "미적용" 세 줄에는 여전히 조항만 있다.** 덮어쓰기 전에 대상을 확인하고, 삭제 전에 실행 중 세션을 확인한다 — 조항이라 완전하지 않다(위 실증 2건이 그 증거다).

## Write의 `updated` 반환은 정지 신호다 — 신규 생성 의도일 때 (2026-08-22 승격)

> 사례·재현 원문: `~/.claude/skills/learned/write-tool-overwrite-check-existence-before-append.md`. 하네스 락은 "내가 읽은 뒤 남이 바꾼 파일"만 막고 **"내가 모르는 사이 남이 만든 파일"은 차단 없이 덮는다**(2026-08-22 재현 2건) — 그래서 반환 문구가 유일하게 남은 탐지 층이다.

1. **"없으면 생성" 지시라도 Write 전에 실존을 확인한다** (`ls`·Glob·Read). 조건절이 확인 생략의 근거가 되지 않는다.
2. **동시 세션 환경에서는 확인으로 부족하다** — 확인과 쓰기 사이 틈에 상대가 만들 수 있다. 신규 의도인데 반환이 `File created …`가 아니라 `… has been updated`면 **그 자리에서 멈추고** 무엇을 덮었는지 확인한다(file-history·상대 산출물).
3. **덮었으면 조용히 진행하지 않는다** — 경로를 갈라 다시 쓰고, 덮은 사실을 보고에 남긴다. 사후 점검의 방향은 "내 산출물이 살아 있는가"가 아니라 **"내가 남의 것을 지웠는가"**다.

## Bash Destructive Command Block

`rm` / `rmdir` / `del` 계열 명령은 plain 단건이라도 권한 시스템에 의해 **자동 거부**된다.

- `~/.claude/settings.json` `permissions.deny`에 `Bash(rm -rf /)`, `Bash(rm -rf ~)` 등 wildcard 등록
- 위 리스트 외 plain `rm <file>`도 Claude Code 본체 내장 destructive guard 또는 ECC `pre-bash-dispatcher` 로직에 의해 차단됨 (정확한 출처는 시도 시점에 dispatcher 코드 확인 필요)

### 권장 우회 패턴

| 상황 | 권장 방법 |
|------|----------|
| 사용자가 직접 삭제 가능 | 외부 PowerShell `Remove-Item @(...)` 안내 (사용자 본인 실행) |
| 보존 가능한 정리 | `mv <대상> ~/.claude/_archived/<카테고리>-<날짜>/` 등 **`rules/` 디렉토리 바깥**으로 이동 (`rules/` 하위는 `_backup_*` 같은 접두어와 무관하게 모두 자동 로드됨 — 2026-05-06 검증) |
| 일회성 destructive 작업 | 사용자에게 명령 텍스트 제공 후 직접 수행 요청 |

## settings 위치 (참조)

- 글로벌 settings: `~/.claude/settings.json`
- ECC 플러그인 hook 설정: `~/.claude/plugins/cache/ecc/ecc/<version>/hooks/hooks.json` — 버전 캐시가 여러 개 상주할 수 있으므로 활성 버전은 `installed_plugins.json`의 `installPath`로 확인 (버전 열거는 금방 낡아 적지 않는다 — 2026-08-09 감사)
- ECC 제공 감사 도구: `ecc:security-scan`(command)·`ecc:workspace-surface-audit`(skill) — `ecc:` prefix 필요. 이 안내의 정본은 본 파일이다 (2026-08-09 감사에서 security.md·hooks.md 중복 기재 제거)
- gateguard 스크립트: `<ECC>/scripts/hooks/gateguard-fact-force.js`
- pre-bash dispatcher: `<ECC>/scripts/hooks/pre-bash-dispatcher.js`
