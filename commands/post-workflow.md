---
description: 워크플로우 커밋/푸시 후 지침 관리 9단계 파이프라인을 순차 실행 (phase-log → learn-eval → instinct-status → prune → evolve → rules-distill → docs-staleness → decision-log → vault-sync). vault-sync는 finalContext=true 시만 진입 (개발 cycle 중간 호출 시 skip).
---

# Post-Workflow 지침 관리 파이프라인

`~/.claude/rules/post-workflow.md`에 정의된 단계를 순차 실행한다.
개발 워크플로우(prp-plan → implement → review → tdd → refactor → security → commit) 완료 직후 호출.

## 실행 순서

각 단계를 순차적으로 수행하고, 각 단계 결과를 1-3줄로 요약 보고한다.

> **sub-session(핸드오프 세션)에서 호출한 경우 — Step 0·6은 메모리에 직접 쓰지 않는다.**
>
> ★**예약 루틴(무인 세션)도 phase_log 쓰기 주체가 아니다** (2026-08-18 신설) — 아래 이유("동시 쓰기 경합")는 **세션 유형과 무관하게 성립하는데 대상이 `sub-session`으로만 적혀 있어** 예약 루틴이 기본값(직접 쓰기)으로 떨어져 있었다. **실증**: doc-editor 주간 루틴과 업무 메인이 같은 `phase_log.md`를 거의 동시에 편집해 항목이 두 판본으로 갈렸다(수습됨). 같은 날 별건으로 **Phase 원본 1건이 `Write` 덮어쓰기로 유실**됐다(백업으로 복구). **링 버퍼가 5건 고정이라 두 주체가 쓰면 밀어내기가 겹친다.** 예약 루틴은 `state.json`이 없어 버퍼 경로가 성립하지 않으므로 **`handoff` 파일이 정본**이고, 메인 세션이 그것을 흡수해 영속한다. 매개가 `state.json`에서 파일로 바뀔 뿐 구조는 같다.
> `/to-handoff` 로 넘어온 세션은 인계문이 "MEMORY/phase_log 쓰기 금지"를 명시하는 것이 기본이다. 그 금지와 아래 Step 0(phase_log prepend)·Step 6(decision-log 파일 저장)의 지시가 정면으로 충돌한다(2026-08-02 Phase 298 · Issue #691 세션 실증 — 어느 쪽을 따를지 모호해 판단이 갈렸다). 충돌 시 **인계문의 금지가 우선**한다.
> 대신 같은 내용을 그 세션의 `state.json` 버퍼에 적재한다 — Step 0 산출물은 `pending_phase_log`, Step 6 산출물은 `pending_memory_writes` 배열. 메인 세션이 나중에 `/post-workflow` 를 돌릴 때 이 버퍼를 읽어 한 번에 영속화한다.
> **같은 트랙에서 두 번째 sub-session 실행이 겹치면** (메인 세션이 아직 이전 `pending_phase_log` 를 드레인하지 않은 채 같은 state.json 트랙에서 `/post-workflow` 를 다시 호출한 경우) `pending_phase_log` 를 object 에서 **array 로 전환**하고 기존 항목은 그대로 둔 채 새 항목을 뒤에 append 한다 — 덮어쓰지 않는다. 각 항목은 배열 안 위치가 이전 phase 일수록 앞(인덱스 0)에 오도록 정렬하고, 메인 세션이 드레인할 때 **인덱스 순서대로 번호를 매기고 그 순서대로 prepend**(오래된 것부터)하도록 note 필드에 적어 둔다(2026-08-14 Issue #807 트랙 sub-session 실증 — 이 절이 없어 즉석 판단이 필요했다).
> 이유: 여러 worktree sub-session 이 동시에 `phase_log.md`·`MEMORY.md` 를 고치면 서로의 기록을 덮어쓴다(Step 0 "동시 세션 주의" 항목과 같은 위험). 쓰기 주체를 메인 세션 하나로 모으면 경합이 사라진다.
> 나머지 단계(1~5.5·7)는 sub-session 에서도 그대로 수행한다 — 탐지·보고 위주라 공유 파일을 건드리지 않는다.
>
> ★**post-workflow 후속 세션(분리 실행의 백그라운드)은 위 예외 대상이 아니다 — 직접 쓴다** (⑦·2026-08-25 PO 승인 + PMO 판정). 위 예외의 근거는 *"동시 쓰기 경합"* 하나인데, **실행 티켓 구조**(`outbox/`→`running/` 원자적 이동, `rules/post-workflow.md` §분리 실행)가 서면 **한 프로젝트에 티켓이 하나라 그 단계를 도는 세션도 하나**다. 경합 근거가 사라진 자리에 버퍼를 두면 홉만 하나 늘어 분리의 이득을 깎는다. **단 조건부다 — 티켓을 `running/`으로 옮기는 데 성공한 세션만 쓴다.** 옮기기에 실패했으면 남이 잡은 것이므로 쓰지 않는다.
> **다만 `~/.claude/rules/**`는 여전히 못 고친다** — 백그라운드는 규칙을 **제안만 하고 적용하지 않는다**(무인성 세션이라 승인받을 상대가 없다). 티켓은 프로젝트 단위라 글로벌 축을 막지 못하므로, 그 축은 **아예 쓰지 않는 것**으로 막는다.

### 실행 프로파일 (2026-09-05 신설 — sedomain D-1 채택)

- **전체(기본)**: Step 0~7.
- **경량 프로파일 = Step 0·1만**: 코드·규칙·설정 변경이 0이고 결정 트리거도 0인데 **세션이 배운 것이 있는** 조사·설계 세션. 근거: 2026-09-03 sedomain 하위 보고 4건에서 2·3·4·5.5·6·7이 전부 skip이었다 — 코드 0·트리거 0이 정상인 세션이라 **구조적**이다. 이때 `rules/post-workflow.md` §실행 판단 기준의 「안 돌린다」를 고르면 실효 있는 0·1까지 빠진다. 보고서 머리에 `프로파일: 경량(0·1)`을 적는다. 보고들이 이미 *"경량 프로파일 skip"*이라 쓰고 있었는데 정의가 없었다.
- 변경 0 + 학습 0 → 안 돌린다(규칙 표 그대로).

### 0. Phase 완료 메모리 갱신

> ★**인계 티켓의 정량 주장은 뒷단이 재검증한 뒤 싣는다** (2026-09-06 PMO 채택 — 뒷단 제안): 티켓 ⓓ의 「우편함 미처리 N건」·「미푸시 N건」 같은 숫자는 **티켓 작성 시점 값**이라 뒷단이 돌 때는 이미 낡아 있을 수 있다(실증: PMO #7 티켓 「미처리 0」 ↔ 뒷단 실측 1 — 티켓 직후 도착분). 뒷단은 같은 명령을 다시 돌려 **실측값과 티켓값을 나란히** phase_log에 적는다. 원칙은 `received-verification-is-not-verification`과 같다.

이번 세션의 Phase 완료 **풀 리포트**를 `memory/phase_log.md` **최상단(frontmatter 바로 아래)** 에 prepend. 파일 첫머리의 `---` frontmatter 블록(`name`·`type`·`modified` 등)보다 앞에 쓰면 frontmatter 가 깨져 메모리 로더가 파일을 인식하지 못한다 — 삽입 지점은 닫는 `---` 다음 줄이다.

- **위치**: `~/.claude/projects/<project-slug>/memory/phase_log.md`
  - ★**파일 이름은 `phase_log-<트랙키>.md`다** (2026-10-26 PO 결재 — `rules/post-workflow.md` ⑨ 판정 집행. 같은 슬러그를 여러 트랙이 쓰면 한 파일에 동시에 prepend해 남의 이력이 밀려났다). 이 문서의 `phase_log.md`는 전부 그 이름으로 읽는다. 전환: 자기 트랙 키 파일이 없고 `phase_log.md`가 **이 트랙만 쓰던 것**이면 이름을 바꿔 이어 쓰고 `MEMORY.md` 링크를 고친다. 여러 트랙이 함께 쓰던 것이면 **`phase_log.md`는 건드리지 않고** 자기 트랙 키 파일을 새로 만든다. archive 이름은 그대로 둔다
  - `<project-slug>` 은 현재 프로젝트의 자동 메모리 디렉토리. 파일/디렉토리 없으면 생성
- **양식**: dev-flow SKILL "풀 양식" 섹션 그대로 (커밋 SHA, 변경 표, 테스트, 검증 체크박스, grep 결과, 관찰, blocker, 다음 단계). 헤더는 `# Phase {N} — {YYYY-MM-DD}` (ISO 8601, 상대 표현 금지)
- **Phase 번호 산정 (동시 세션 주의)**: `{N}`은 고정값을 미리 정해 두지 않는다. prepend 직전 `phase_log.md`를 다시 읽어 최상단 항목의 Phase 번호 + 1로 계산한다. 여러 세션이 동시에 작업 중이면 세션 시작 시점에 계산해 둔 번호를 그대로 쓰다가 그사이 다른 세션이 같은 번호로 먼저 prepend하는 충돌이 생긴다.
- **번호가 이미 겹쳤을 때 — 선착순 tie-break (2026-08-05 신설)**: 재계산은 "읽기와 쓰기 사이의 틈"을 못 막는다. **두 세션이 같은 순간에 같은 값을 읽으면 둘 다 같은 번호를 쓴다.** 이때 각자 "내가 더 최신이니 +1"로 올리면 **정정이 대칭이라 또 겹친다**(2026-08-05 실증 — 334 겹침 → 양쪽이 335로 올림 → 재충돌). 그래서 정정 규칙을 비대칭으로 고정한다.
  1. **먼저 경위 주석을 단 쪽의 전제를 따른다.** 상대 항목 머리에 "이 항목은 N, 상대는 M"이라는 주석이 이미 있으면 **그 전제를 그대로 수용**하고 자기 번호만 거기에 맞춘다. 내가 먼저 주석을 달았다면 상대가 맞춰 온다.
  2. **양쪽 다 주석이 없으면 파일 안 위치가 아래인 쪽이 작은 번호**를 갖는다(아래 = 먼저 쓰인 것).
  3. **상대 항목은 절대 고치지 않는다.** 자기 항목 1건만 다룬다 — 남의 기록을 고치면 그쪽 세션이 다시 되돌려 핑퐁이 된다.
  4. 조정한 쪽은 **자기 항목 머리에 경위 주석 1줄**을 남긴다(왜 위치와 번호가 어긋나는지). 위치와 번호가 어긋난 것은 경합 흔적이지 기록 누락이 아니다 — 주석이 없으면 다음 사람이 유실로 오독한다.
  5. 번호가 유일해진 뒤 **ring buffer 건수를 다시 센다**. 충돌 해소 중 6건이 됐을 수 있고, 그러면 archive-before-drop을 그때 수행한다.
- **재호출 시 중복 방지**: 같은 세션 안에서 이번 Post-Workflow 호출 이전에 이미 이번 Phase 항목을 prepend한 적이 있다면(세션 중간에 `/post-workflow`를 두 번 이상 부른 경우), 새 항목을 추가로 만들지 않고 **기존 항목을 찾아 제자리에서 갱신**한다. 재호출마다 새 항목이 쌓이면 실제 근거 없이 ring buffer가 회전해 오래된 항목이 조기에 archive로 밀려난다.
- ★**쓰기는 `Write`·`Edit` 도구로 한다** (2026-08-29 sedomain 제안 채택) — 셸 히어독·`printf` 연쇄로 조립하지 않는다. 이스케이프가 리터럴 제어문자로 들어가는 사고가 정확히 이 파일군에서 실증됐고(학습 자산 `script-written-escape-becomes-literal-control-char`), 그 손상은 아래 무결성 검증(바이트·항목 수·NUL)을 **통과한다**(8진 이스케이프는 인쇄 가능 문자가 된다). 정본은 `environment.md` §히어독 — 이 줄은 그 조항을 **쓰는 자리에서** 가리키는 포인터다(조항 도입 후 유일한 히어독 위반이 바로 이 Step의 메모리 버퍼 append였다 — 2026-08-28 실측). **Step 6의 파일 저장에도 동일 적용.**
- ★**메모리 버퍼도 확인한다** (2026-08-29 sedomain 회부 B 채택) — `state.json`의 `pending_phase_log`(①)뿐 아니라 **`~/.claude/projects/<slug>/memory/project_pending_phase_log.md`(②)도 연다.** ②는 `state.json`이 없는 주체(메인 세션 자신·예약 루틴)의 유일한 버퍼인데 종전 문언이 ①만 가리켜 구조적으로 배수에서 빠졌다(2026-08-27 실증 — Phase 475가 ②의 미배수분을 지나침). **배수·append 시 파일 머리의 `미배수 N건` 배너 갱신까지 한 묶음**이다 — 배너만 낡으면 다음 세션이 `0건`으로 읽고 건너뛴다(2026-08-28 실증). ★**순서는 본문 먼저, 배너 나중** (2026-09-05 sedomain D-2 채택 — 2026-09-03 08:06 배너 4건·본문 3건 창 실측: 배너를 먼저 쓰면 그 창에 읽는 세션이 없는 항목을 있다고 읽는다. 반대 순서면 불일치가 과소 방향이라 최악이 「한 건 늦게 배수」다). 배수 전 **그 항목이 아직 자라는 중인지** 확인한다(`pending-buffer-drain-check-still-growing` — 작성 중 항목을 완료로 오판해 배수했다 되돌린 실증 있음).
- **Ring buffer (archive-before-drop 의무)**: 최신 항목이 위, 5개 유지. 6번째로 밀려나는 가장 오래된 항목은 **그냥 삭제(prune) 금지** — 반드시 다음 순서로 처리:
  1. 같은 디렉토리의 최신 `phase_log_archive_<YYYY-MM-DD>.md`(없으면 오늘 날짜로 신규 생성, frontmatter `type: project` + 간단 헤더)의 **맨 위(최신 우선)에 밀려나는 항목 전문을 append**
  2. 그 다음 `phase_log.md`에서 해당 항목 제거
  3. archive 신규 생성·갱신 시 `MEMORY.md`의 phase_log 포인터 라인(현황 Phase 범위 + 최신 archive 파일·범위)도 동기화
  - **이유**: archive 없이 drop하면 원본 풀 리포트가 영구 유실됨 (2026-06-18 Phase 138~142 5건 유실 실증, 복원은 stub만 가능). [[feedback_phase_log_prune_archive_before_drop]]
  - ★**상한에 닿았을 때 미리 사본을 만들어 두는 것은 허용된다 — 제거는 밀려날 때만 한다** (2026-09-13 신설. 이 분기가 처음 돌면서 문언 공백이 드러났다): 위 문언은 **「6번째로 밀려나는 항목」**만 말해 **5건 = 상한에 닿은 시점에 대비하는 경우를 다루지 않는다.** 실제로 archive가 0건인 슬러그가 5/5에 닿아, 한 세션이 ★**「밀려날 항목 전문을 새 archive에 복사해 두고 원본은 그대로 남기는」 중간 상태**를 발명해야 했다(복사 2,658자 완전 일치 · 원본 5건·바이트 변화 0 확인). ⇒ **그 형태를 허용으로 명문화한다**: **①사본 생성·복사는 미리 해도 된다 ②원본 제거는 6번째가 들어올 때 그 세션이 한다 ③archive 머리와 `MEMORY.md` 포인터에 「제거 대기」임을 적는다.** ★★**③에 「누가」를 반드시 함께 적는다 — 안 적으면 교착이다** (2026-09-13 같은 날 보강): **6번째를 넣는 세션이 트랙을 가리지 않고 지운다.** 「제거 대기」만 적고 주체를 비우면 *"원 주인 몫"*으로 읽혀 **아무도 지우지 않고 상한을 넘긴 채 남는다**(실제로 그렇게 읽힐 문언이 쓰였다가 작성자가 스스로 고쳤다). ⚠**이것이 §tie-break 3번 「상대 항목은 절대 고치지 않는다」와 충돌하지 않는다** — 그 조항은 **번호 경합용**이고, 여기서는 **전문이 이미 archive에 있어 유실이 0**이다. **남의 항목을 「지우는」 것이 아니라 「이미 보존된 것을 live에서 내리는」 것이다.** ⚠**반대로 5건 시점에 제거하면 그 자리에서 「5개 유지」를 어긴다** — 같은 날 PMO 중계안이 그 오류를 포함했고 두 세션이 각자 바로잡았다(★**전제가 참이어도 처방이 틀릴 수 있다** — `rules/pmo-governance.md` §긴급 건 3축).
  - **동시 세션 주의**: 여러 worktree sub-session이 동시에 phase_log를 prune하면 서로의 보존분을 덮어쓴다. prune은 자기 Phase 1건만 다루고, 대량 정리(split)는 메인 세션 단독 수행
- **MEMORY.md 인덱스 등록**: 아직 없으면 다음 한 줄 추가 — `- [Phase Log](phase_log.md) — 최근 5개 phase 완료 풀 리포트 (dev-flow 핸드오프, 필요시만 Read)`
- **쓰기 후 무결성 검증 (의무)**: prepend·archive 이전·prune 직후 반드시 ① `wc -c`로 파일 바이트 수가 0이 아니고 직전보다 줄지 않았는지 ② `grep -c '^# Phase'` 결과가 기대 건수(5)와 같은지 ③ **파일이 여전히 텍스트인지**(제어문자가 섞이지 않았는지) 확인한다. ③이 필요한 이유: 스크립트로 파일을 쓰면 `\0` 같은 이스케이프가 **리터럴 제어문자**로 들어갈 수 있는데, **①②는 그 상태에서도 그대로 통과한다**(바이트 수도 항목 수도 정상이다). 파일은 바이너리로 취급돼 `grep`·`git diff` 가 내용을 못 읽는다 — 2026-08-20 Phase 438 실증(같은 세션에서 소스 파일과 phase_log.md 2회). 판정: `grep -c` 가 "Binary file matches" 를 내면 의심, `python -c "print(open('<파일>','rb').read().count(b'\x00'))"` 로 확정. 처방과 재발 방지는 학습 스킬 `script-written-escape-becomes-literal-control-char` 참조. 어긋나면 즉시 중단하고 `.claude/file-history` 스냅샷 또는 세션 transcript의 Edit `new_string`에서 복원한다. 조립 스크립트 오류로 phase_log.md가 **0바이트로 wipe된 사고 실증**(2026-07-30 Phase 291) — 복구 절차는 `feedback_memory_file_recovery_from_file_history.md` 참조. **검증 출력이 빈 값이면 중단하고 재시도하지 말 것. 사용자에게 실측을 요청한다**(2026-08-04 실증 — 빈 출력을 내용 부재로 오독해 검증 명령을 여러 번 반복한 뒤에야 중단 판단)
- **채팅 출력 금지**: 풀 리포트는 메모리에만. 채팅에는 "Step 0: phase_log.md 갱신 (Phase {N} prepend)" 한 줄만

### 1. `/learn-eval`
세션 전체를 훑어 재사용 가능한 패턴을 추출, 품질 게이트 후 Save/Absorb/Drop 판정.
- 이미 이번 세션에서 /learn-eval을 1회 이상 실행했다면 **"추가 후보 재검토"**만 수행하고,
  유의미한 신규 패턴이 없으면 Drop 결론 보고 후 다음 단계로.

### 2. `/instinct-status`
continuous-learning-v2 인스팅트의 Project/Global 현황 확인.
- Project instincts 수와 Global instincts 수를 표시.
- **Step 2~4 공통 전제 — 실행 전 `cd <프로젝트 루트>`**: instinct 계열 명령은 현재 작업 디렉토리(cwd)로 프로젝트를 식별한다. Step 0~1에서 메모리 디렉토리(`~/.claude/projects/*/memory`)로 이동한 상태 그대로 실행하면 **다른 프로젝트로 인식해 "0건"으로 오판**하고, 그 cwd 이름으로 허수 프로젝트가 store에 등록된다. Bash 도구는 호출 사이에 cwd를 유지하므로 이 오판이 파이프라인 순서상 구조적으로 발생한다(2026-07-29 Phase 289 실증 — 같은 store를 0건·243건으로 다르게 보고). 표시 개수를 곧이곧대로 믿지 말 것: `project_instinct_store_empty_2026-07-16.md` 참조.
- **두 번째 원인 — store가 두 곳으로 갈려 있다** (2026-08-12 실측): 활성 store는 `~/.local/share/ecc-homunculus`, 잔존 store는 `~/.claude/homunculus`이며 양쪽 다 `instincts`·`evolved` 폴더를 갖고 있다. **어느 쪽을 읽느냐로 건수가 달라지므로 cwd를 맞춰도 "0건"이 나올 수 있다.** 두 store 통합(`migrate-homunculus.sh` 실행) 여부는 **PO 판단 대기** — 통합 전까지 표시 건수를 단독 근거로 삼지 않는다.
- ⚠ **"파일 건수"를 인스팅트 건수로 읽지 말 것** (2026-08-17 정정): 위 store의 파일 대부분은 **관측 로그**(`observations.jsonl` + archive)이고 인스팅트 실물은 `instincts/personal`·`instincts/inherited` 아래 있다. 2026-08-17 실측에서 store 전체 파일은 1,295개인데 **인스팅트는 9건**이었다. 이 자리에 이전에 적혀 있던 "1,082건"은 파일 수였고 인스팅트 건수로 오독되기 쉬웠다. **건수를 여기 적지 않는다** — 아래 명령으로 그때 센다.
  ```bash
  S="$HOME/.local/share/ecc-homunculus"
  echo -n "personal: "; find "$S/instincts/personal" -type f 2>/dev/null | wc -l
  echo -n "inherited: "; find "$S/instincts/inherited" -type f 2>/dev/null | wc -l
  ```
- ⚠ **관측 로그 경로가 도구 기대와 다르다** (2026-08-17 실측): `skill-stocktake`는 사용 빈도를 재려고 `~/.claude/observations.jsonl`을 찾는데 **그 경로에는 파일이 없고** 실물은 위 store 아래에 있다. 그래서 그 도구의 사용량 열은 **모든 항목이 0으로 고정**된다 — 사문화 판정을 그 열로 하면 전부 사문화로 나온다. 사용 이력이 필요하면 `~/.claude.json`의 `skillUsage`를 본다.

### 3. `/prune` — ★전 프로젝트 보류 중 (2026-08-23 C-16). 실행하지 않는다

**이 단계는 건너뛰고 보고에 "보류(C-16)"로 적는다.** 단계 번호는 유지한다 — 다른 문서가 "9단계"로 참조하므로 재번호하면 그쪽이 깨진다.

> ⚠ **표기 경위 (2026-08-25, sedomain 회부)**: 보류 판정은 2026-08-23에 났으나 **규칙 층(`~/.claude/rules/post-workflow.md`)에만 적혀 있었다.** 그런데 규약이 *"단계 수·순서·번호는 명령 파일이 정본"*이라 정하므로, **이 파일만 읽는 세션은 그대로 실행한다.** 실제로 2026-08-25 회차는 칩 프롬프트에 붙은 경고 덕에 막혔고 다음 회차엔 그 방어가 없었다. 학습 자산 `correction-sweeps-all-layers`("같은 결함을 한 층에서만 고치면 다른 층에 그대로 남는다")의 재발이다.

보류 해제 시 원 문언: 30일 이상 미승격 인스팅트 삭제(dry-run 먼저), 삭제 대상 0건이면 "없음" 보고 후 다음 단계로.

### 4. `/evolve`
인스팅트 클러스터링으로 Command/Skill/Agent 진화 제안.
- 인스팅트가 3건 미만이면 분석 불가 메시지만 보고 후 다음 단계로.

### 5. `/rules-distill`
룰 파일 cross-read + 중복/노이즈 정제 제안.
- (분기 종합 감사·전체 룰 4축·토큰 비용 측정은 `rules-audit` 스킬 — 본 단계는 세션 단위 경량 점검이니 혼동해 rules-audit로 격상하지 말 것.)
- 이번 세션에서 발생한 **룰 위반/누락/충돌**이 없으면 이 단계는 "스캔 생략 + 세션 트리거 없음"으로 보고.
- ★**스크립트 실경로 주의 (③·2026-08-25 PO 승인)**: ECC `rules-distill` 스킬 본문이 Phase 1a·1b에서 `bash ~/.claude/skills/rules-distill/scripts/scan-skills.sh`를 실행하라고 적는데 **그 경로에 스크립트가 없다**(그 디렉토리에는 `results.json` 하나뿐). 실물은 `~/.claude/plugins/cache/ecc/ecc/<버전>/skills/rules-distill/scripts/`에 있다 — **활성 버전은 `installed_plugins.json`의 `installPath`로 확인한다**(버전을 여기 적으면 곧 낡는다). **플러그인 파일이라 우리가 고칠 대상이 아니므로** 문서대로 실행해 실패하면 이 주석의 경로로 바꿔 돌린다.
- ★**백그라운드(post-workflow 후속 세션)는 이 단계에서 규칙을 고치지 않는다** — 제안을 완료 보고에 실어 메인 세션으로 올린다(⑥ 2층).
- 있으면 해당 룰 파일만 읽고 pinpoint 개선 제안 1-2건.
- ⚠ **PMO 지침 가드 (2026-08-09 감사 S1)**: 본 단계(또는 evolve·learn-eval)가 PMO 관련 지침 — `~/.claude/rules/pmo-governance.md`·pmo 레포의 README·CONTEXT·docs — 를 수정 제안·수정하게 되면 `pmo-governance.md` §지침 관리 권한이 발동한다: 수정 주체는 원칙적으로 PMO 세션이며, 부득이 수정한 경우 수정 파일·내용·사유를 보고에 "지침 수정" 항목으로 명시해 PO 경유 PMO에 전달한다(하위 세션은 자기 메인 세션 경유). 무보고 수정 금지.

### 5.5. docs-staleness — 문서 정합성 점검 (read-only)

이번 세션 변경(코드·설정·형상)으로 인해 갱신이 필요한 문서 후보를 **탐지·보고만** 한다. 일관성·정합성·품질 유지 목적. 자동 수정은 하지 않음.

**범위**: 프로젝트 + obsidian vault `회사용` (working directory 등록 기준).

**탐지 절차**:

1. **프로젝트 변경 추출 (git diff)**:
   - 기준 SHA: `memory/phase_log.md` 최상단 항목의 commit SHA. 없으면 `origin/main`
   - 명령: `git diff --name-only <기준 SHA>..HEAD`
   - 미커밋 변경도 포함: `git status --short`
2. **변경 카테고리 → 문서 후보 매핑**:

   | 변경 시그널 | 영향 문서 후보 |
   |------------|---------------|
   | `package.json` activation events·contributes·commands·customEditors 변경 | `.claude/rules/sedomain-extensions.md` (확장자·핸들러·라우팅 매핑), 프로젝트 `README.md` |
   | `src/**/*ContentProvider*.ts` / `PanelMessageHandler.ts` / webview 메시지 protocol 변경 | `.claude/rules/sedomain-extensions.md` (메시지 protocol 표·라우팅), `docs/ADR-*` 후속 ADR 필요 여부 |
   | 보안 가드(`_isWithinWorkspace`·sandbox·escapeHtml) 추가/변경 | `.claude/rules/vscode-extension.md` 글로벌, 프로젝트 `vscode-extension.md`, `docs/SECURITY*.md` |
   | UI 토큰(테마 변수·spacing·transition·font stack) 변경 | `.claude/rules/sedomain-ui-conventions.md` |
   | 새 슬래시 명령·skill·agent·hook 추가 또는 정책 변경 | `~/.claude/rules/post-workflow.md` SSOT, 관련 `~/.claude/commands/*.md`, `MEMORY.md` 인덱스 |
   | 새 패키지·workspace 구조 변경 | 루트 `README.md`, `CLAUDE.md`, `pnpm-workspace.yaml` 관련 docs |
   | 새 의존성·dev tool·CI 단계 추가 | `package.json` README 섹션, `.github/workflows/*` 관련 docs |
   | 도메인 어휘·SSOT 개념 변경 (`.sld`/`.slt`/`.slb`/`.sls` 의미론 등) | `.claude/rules/sedomain-extensions.md` "데이터 의미론" 섹션, 관련 메모리 (`project_slt_query_view_semantics.md` 등) |

3. **Vault 영향 추정 (best-effort)**:
   - Vault 경로(기기마다 다르다 — 2026-11-09 8-c): 씽크북 `C:\Users\<user>\Documents\obsidian\회사용\` · 맥북·맥미니 `~/Documents/회사용/` (git 비저장소 — diff 불가)
   - 검출 방식: 위 git diff에서 추출한 **변경 키워드** (예: 패키지명·확장자·command id·도메인 어휘)를 vault 안 `Grep`으로 검색. hit한 노트는 stale 후보로 보고
   - 검색 우선순위: `01_Project/` > `02_Areas/` > `04_Archive/` (PARA 컨벤션 가정. 실제 폴더 명은 vault 구조에 따름)
   - 자동 수정 금지 — vault 편집은 사용자 직접 결정

**출력 형식**:

```text
## Step 5.5 — docs-staleness 후보

### Project
- `<docs path>` — 사유: <변경 시그널 요약>
- ...

### Vault (회사용)
- `<vault relative path>` — 사유: 키워드 "<term>" hit
- ...

### 후속 명령 권고
- 프로젝트 docs 일괄 갱신: `/update-docs`
- 코드맵 재생성: `/update-codemaps`
- ADR 신규 작성 필요 시: `docs/ADR-*` 수동 생성
- Vault 노트 갱신: 사용자 직접 편집 (자동 수정 안 함)
```

**Skip 조건**: git diff 결과가 docs/rules/config·메모리 파일만 변경한 경우 (코드·형상 변경 0건) → "Step 5.5: 코드·형상 변경 없음 (skip)" 한 줄만 보고.

**원칙**: 본 단계는 **탐지·권고만**. 사용자가 `/update-docs` / `/update-codemaps` / vault 편집을 명시적으로 트리거하기 전까지 파일 mutation 금지.

### 6. decision-log (ADR-style 로그 기록)

세션의 의사결정 이력을 ADR-style 메모리로 영속한다. 즉시 가치평가가 아닌 **로그성 기록** — 나중에 retrospect 가능하도록 메타데이터를 구조화한다.

**트리거 조건** (하나라도 해당하면 실행):
- 세션에 `/council`, `/santa-method`, `/santa-loop`, `/grill-me`, `/grill-with-docs` 스킬 호출이 1회 이상
- `AskUserQuestion` 도구 호출이 2회 이상 (모호 영역 해소를 거친 결정 신호)
- 위 모두 해당 없으면 "트리거 없음" 보고 후 다음 단계로

**저장 위치**: `memory/project_decision_<YYYY-MM-DD>_<short-slug>.md`
- `<short-slug>` 은 결정 주제를 kebab-case로 (예: `decision-check-hook-install`)
- 같은 날 여러 건이면 slug로 구분

**파일 양식**:

```markdown
---
name: decision-<short-slug>
description: <한 줄 요약 — 무엇을 결정했는가>
metadata:
  type: project
  decision_date: YYYY-MM-DD
  status: accepted    # accepted | superseded | revisited
  triggers: [council, santa-method]   # 실제 사용된 스킬 목록
  reevaluate_after: YYYY-MM-DD or "n/a"
---

## Context
<왜 결정이 필요했는가 — 1-3줄. 사용자 요청 verbatim 인용 권장>

## Decision (chosen)
<선택한 옵션 한 줄 + 핵심 trade-off 한 줄>

## Alternatives considered
- **Option A (rejected)**: <옵션 요약> — 거부 이유
- **Option B (partial-accept)**: <옵션 요약> — 부분 채택 이유와 어느 부분만 채택했는지

## Consequences
- **Ship 직후 효과**: <1-2줄>
- **Known limitations / 백로그**: <리스크 또는 백로그 메모리 link>
- **재평가 트리거**: <상황 — 예: "fact-force upstream fix 시" 또는 "동시 세션 시나리오 실제 발생 시">

## Source
- council voice 합성 결과 또는 santa-method round 통과 사실
- 산출물 파일 경로
```

**인덱스 등록** (★④·2026-08-25 PO 승인으로 정정): **그 프로젝트가 실제로 쓰는 인덱스 파일**에 한 줄 link를 추가한다 — `memory/MEMORY.md` 또는 `memory/project_index.md`. **없는 쪽을 새로 만들지 않는다.**
- `- [<title>](project_decision_<date>_<slug>.md) — <한 줄 요약>`

> ⚠ **정정 경위**: 소제목은 *"MEMORY.md 인덱스"*인데 본문 경로가 `project_index.md`로 **문서 안에서 어긋나 있었다.** 실측(설계 부록): `project_index.md`는 **sedomain 하나에만** 있고 pmo·investment-council은 `MEMORY.md`를 쓴다. **문서대로 따르면 pmo에 허수 인덱스 파일이 생긴다.** 어느 쪽인지는 `ls memory/`로 확인하고 **있는 것에 쓴다.**

**채팅 출력**: "Step 6: decision-log `<파일명>` 저장 [트리거: council, santa-method]" 또는 "Step 6: 트리거 없음 (skip)"

**가치평가 정책**: 본 단계는 *기록*만. 평가는 나중에 (분기·반기 리뷰 또는 동일 주제 재등장 시) `status` 필드를 `superseded`/`revisited`로 갱신.

**ADR 별도 영속 양립**: decision-log 메모리 영속은 retrospect용이며, 결정이 ADR 등재 조건(hard to reverse + surprising without context + real trade-off) 충족 시 **별도 ADR 파일(`docs/adr/<num>-<slug>.md` 또는 `packages/<pkg>/docs/ADR-<letter>-<slug>.md`)도 동시 영속** 의무. 채팅 출력 단독 + 본 메인 paste 의존 금지. 상세는 `~/.claude/rules/post-workflow.md` § 산출물 영속 원칙 참조.

### 7. vault-sync (conditional — finalContext=true 시만 진입)

워크플로우 final 시점 (feature 머지 완료·직접 dev commit·머지 event) 후 1회만 vault 동기화 권고 surface. 개발 cycle 중간 /post-workflow 호출 시 skip — Copilot 리뷰 등 마무리 영역과 같은 카테고리 (final 1회).

**진입 조건 (finalContext flag)**:

- **finalContext=true** (sync 진입):
  - `/from-feature` Step 7 chain 호출 시 자동 `finalContext=true` 전달 (2026-08-08 재편 — 구 Step 9. cleanup(Step 9)보다 먼저 실행된다)
  - 사용자 명시 컨펌 후 직접 호출 ("vault sync 진행" 또는 `/post-workflow --final`)
  - 직접 dev commit 영역 (architecture grill·decision-log·meeting note 같은 영속 예외) 후 사용자 명시 트리거
- **finalContext=false** (default, skip):
  - 개발 cycle 중간 /post-workflow 호출 (Copilot 리뷰 전·CI 통과 전 단계)
  - 학습·기록 목적 단독 호출
  - "Step 7: dev cycle 중간 호출 (skip — final 시점 1회만 진행)" 한 줄 보고

**Skip 시 동작**: "Step 7: 진입 조건 미충족 (finalContext=false, skip)" 한 줄 보고 후 종료.

**진입 시 동작** (finalContext=true):

1. **메모리 변경 영역 추출 (agent 자동)**:
   - 본 cycle 안 변경된 메모리 파일 list (이번 세션 Edit/Write 추적)
   - 변경 영역 카테고리 분류 — feedback·project·user·reference

2. **Vault 영향 영역 매핑 (best-effort, read-only 검색)**:
   - Vault 경로(기기마다 다르다 — 2026-11-09 8-c): 씽크북 `C:\Users\<user>\Documents\obsidian\회사용\` · 맥북·맥미니 `~/Documents/회사용/`
   - 메모리 slug + 키워드 vault Grep — hit 노트 sync 후보로 보고
   - 검색 우선순위: `02_Areas/` > `01_Projects/` > `04_Archive/`

3. **권고 surface (사용자 영역, mutation 강제 X)**:

   ```text
   ## Step 7 — vault-sync 후보 (finalContext=true)

   ### 변경된 메모리 영역 (이번 cycle)
   - `<memory-slug>` — <한 줄 요약>

   ### Vault sync 후보 (회사용)
   - `<vault relative path>` — 사유: 메모리 `<slug>` 키워드 hit
   - ...

   ### 후속 권고
   - 사용자 직접 vault 편집 (`<vault path>` 갱신)
   - frontmatter `last_synced_with_memory: <date>` 갱신 권고 (중요 변경 시)
   - 자동 mutation 안 함 — 사용자 영역
   ```

**원칙**: 본 단계는 **탐지·권고만**. vault mutation은 사용자 직접 영역 (obsidian-sync 설정·rsync 영역). agent는 sync 후보 surface까지.

**채팅 출력**: "Step 7: vault-sync 후보 Project `<n>`건 · Vault `<n>`건 권고 (사용자 직접 영역)" 또는 "Step 7: finalContext=false (skip)"

## 완료 보고

각 단계 실행 후, **두 part**로 채팅에 보고:

### Part 1 — 이번 세션 완료 보고

phase_log.md 풀 리포트는 메모리에만 prepend되므로, 채팅에는 사용자 가시 종합 보고를 별도 작성:

```text
## 세션 완료 보고

- **세션 목적**: <1줄 요약 — 무엇을 했는가>
- **산출물**: <commit SHA / plan 파일 / skill 파일 / 등>
- **검증 통과**: <build/tsc/jest/santa-method/council 등 통과 항목>
- **컨텍스트 부담**: <agent 호출 수 / 컨텍스트 사용량 / 다음 세션 권고>
- **다음 단계**: <별도 세션 진입 명령 또는 후속 작업>
- **blocker**: <없음 또는 외부 응답 대기 등>
```

작성 원칙:

- phase_log.md 풀 리포트와 **중복 회피** — Part 1은 1-paragraph 요약 수준
- 다음 세션 진입 명령(`/prp-implement <plan>` 등)을 명시해 핸드오프 마찰 최소화
- 외부 응답 대기(박사님 ack 등)가 있으면 blocker 항목에 명시
- **4섹션 PMO 보고(`■ 한 줄 요약 / ■ 진행 내용 / ■ 산출물·참조 / ■ 다음 작업`)는 메인 세션 몫이다.** 설계·구현 sub-session은 Part 1까지만 쓰고 4섹션을 만들지 않는다 — 메인이 sub-session 보고를 실측 대조해 검증한 뒤 4섹션 1건으로 취합한다. 근거: `~/.claude/rules/pmo-governance.md` §관제 체계(2026-08-07 PMO가 문구 반영 완료).
- **대조로 확인하지 못한 항목은 "미검증"으로 표기해 그대로 올린다** — 떨어뜨리지 않는다. 걸러내는 계층이 동시에 정보를 잘라내는 계층이 되면 안 된다(PMO 추가 조항, 2026-08-07).
- **4섹션 보고는 정리(cleanup)까지 끝난 뒤에 쓴다.** 마무리 절차를 먼저 돌리고 정리가 남는 순서에서는 "보고를 마쳤는데 할 일이 남은" 상태가 생기므로, 정리가 아직이면 남은 정리 작업을 `■ 다음 작업`에 명시한다(PMO 권고, 2026-08-07).

### Part 2 — Pipeline 결과 표

```text
## Post-Workflow 결과
| # | 단계 | 결과 |
|---|------|------|
| 0 | phase-log | Phase {N} prepend → memory/phase_log.md (현재 N개 유지) |
| 1 | /learn-eval | <저장 파일 또는 Drop 사유> |
| 2 | /instinct-status | Project: <n>건 · Global: <n>건 |
| 3 | /prune | 삭제 <n>건 |
| 4 | /evolve | 제안 <n>건 (또는 분석 불가 사유) |
| 5 | /rules-distill | <결과 요약> |
| 5.5 | docs-staleness | 후보 Project <n>건 · Vault <n>건 (또는 코드·형상 변경 없음 skip) |
| 6 | decision-log | <파일명 저장 [트리거 목록] / 또는 트리거 없음 (skip)> |
| 7 | vault-sync | 후보 Project <n>건 · Vault <n>건 (또는 finalContext=false skip) |
```

## 세션 유형별 실행 범위 (2026-08-07 신설, PO 결정)

| 세션 유형 | 실행 단계 | 보고 |
|---|---|---|
| **메인 세션** | 전 단계(0~7) | Part 1 + Part 2 + **4섹션 PMO 보고** |
| **설계·구현 sub-session** | **0 · 1 · 5 · 6만** (2·3·4는 생략, 5.5·7은 트리거 시에만) | Part 1 + Part 2(생략 단계는 "경량 프로파일 skip"으로 표기) |

**2·3·4 생략 근거 (실측)**: 2026-08-07 하루 10회 이상 실행에서 `/instinct-status`(store 0건·표시 불일치) · `/prune`(삭제 0건) · `/evolve`(분석 불가 또는 저신뢰 후보 217건 반복)가 **매번 산출 0건**이었다. 원인은 instinct store가 빈 상태로 보이며 `project_instinct_store_empty_2026-07-16` 기록과 같은 계열이다. **store 문제가 해소되면 이 생략을 재검토한다** — 영구 폐지가 아니라 조건부 생략이다.

**sub-session·예약 루틴의 Step 0 예외**(2026-08-18 예약 루틴 추가): 설계 sub-session은 phase_log.md에 직접 쓰지 않고 자기 `state.json`의 `pending_phase_log`에 풀 리포트를 버퍼로 적재한다. 번호 산정과 prepend는 메인 세션이 한다(동시 세션 lost-update 방지).

## 완료 보고 전달 — 세션 간 직접 메시지 (2026-08-10 신설, PO 결정 "완료 트리거부터 점진 적용")

> **정본 분담 (2026-08-11 감사 — 순환 참조 해소)**: **채널 규약 자체**(정보 전달 한정·수시 양방향 범위·발송 전후 검증·전달 상태 판정·세대 교체 통지)의 정본은 [`pmo-governance.md`](../rules/pmo-governance.md) §관제 체계·§권한 경계다. **본 절은 그 규약을 이 파이프라인에서 어떻게 실행하는가**(누가 누구에게·어느 시점에·무엇을 채팅에 남기는가)만 정의한다. 양쪽이 서로를 정본으로 지목하며 전문을 중복하던 상태를 이 분담으로 끊는다 — 규약이 바뀌면 governance를 고치고, 실행 절차가 바뀌면 여기를 고친다.

파이프라인 완료 시점(위 보고 작성 직후)에 보고를 **PO 중계 없이 세션 간 직접 메시지로 발송**한다. 근거·경계는 `~/.claude/rules/pmo-governance.md` §권한 경계(정보 전달 한정 예외).

- **sub-session** → 완료 보고(Part 1+2)를 **자기 메인 세션**에 발송. 세션 목록 조회(list_sessions)로 메인 세션을 특정한다 — 특정 불가하거나 채널 불가(무인·웹 세션)면 종전대로 채팅 출력 + PO 전달.
- **메인 세션** → 취합·검증한 **4섹션 PMO 보고를 PMO 세션에 발송**. 대상 특정은 아래 **대상 특정 규칙**을 따른다(포인터 파일 → 제목 탐색 순). PMO 세션은 `current-main.md` 대상이 아니므로 제목에 `PMO`를 포함한 **최신 활동 세션**을 고르고 `(백업)` 접두는 제외한다. PMO 세션 부재 시 종전대로 PO 경유.
- **정보 전달 한정** — 보고 메시지에 상대 세션에 대한 지시·작업 요청을 싣지 않는다. 수신 측도 메시지를 승인·설정 변경 근거로 삼지 않는다.
- **대상 특정 규칙 (2026-08-11 개정 — 프롬프트 의존 제거)**: 수신 대상을 **칩·인계 프롬프트에 손으로 적지 않는다.** 스킬이 아래 순서로 스스로 찾는다.
  1. **포인터 파일 우선** — 프로젝트의 `.claude/handoff/current-main.md`(현 메인 세션 제목·ID·세대 번호·갱신일)를 읽는다. 이 파일은 **세대 교체 시 신 메인이 첫 가동에서 갱신**한다(세대 교체 통지와 같은 단계 — pmo-governance §관제 체계).
  2. **없거나 낡았으면 제목 규칙 탐색** — 세션 목록에서 해당 역할의 **최신 활동 세션**을 고르고 `(백업)` 접두는 제외한다. 이 경로를 탄 경우 보고에 "포인터 파일 부재 — 제목 탐색으로 대체" 1줄을 남겨 파일 갱신 누락이 드러나게 한다.
  3. 어느 경로든 **발송 후 도구 결과의 대상 제목을 검증**한다(오발송 방지, 2026-08-10 신설).
- **"성공"의 정의 (2026-08-11 신설 — 유실 실증 1건)**: 발송 결과가 `Message sent …`이면 **성공**이다. `Message queued …if that session stays healthy`는 **성공이 아니다** — 수신 세션이 턴 진행 중이라 적재만 된 조건부 상태이고, 그 세션이 상태를 유지하지 못하면 사라진다. queued를 성공으로 판정하면 대체 경로가 발동하지 않고 채팅 재출력도 금지돼 **보고가 상대 세션에도 자기 채팅에도 남지 않는다**(2026-08-11 실제 피해).
- **도착 보장 — 파일 병행이 규약** (이관 2 판정): `queued`이거나 발송이 실패했는데 **보고 내용이 파일로 영속돼 있지 않다면**, 그 내용을 `handoff/`·`state.json` 등 기록 경로에 남긴 뒤 메시지에는 경로만 싣는다. 이미 파일을 가리키는 메시지는 유실돼도 파일이 남으므로 추가 조치가 필요 없다 — **메시지는 알림, 파일이 정본**. (transcript 검색으로 도착을 확인하는 방법도 있으나 확인 시점이 정해지지 않고 종료·무인 세션에는 쓸 수 없어 보조 수단으로만 둔다.)
- **채팅 출력 간소화** — **`sent` 확인 후에만** 채팅에서 보고 전문을 생략하고 **전달 확인 1줄**(대상 세션 제목 + 발송 사실)만 남긴다(vault hit 채팅 재출력 금지 규약과 동일 패턴). `queued`·발송 실패·fallback 시에는 종전대로 전문을 채팅에 출력해 PO 전달용으로 남긴다.
- **발송 후 종결 순서** — 보고 발송 확인 → 정리(cleanup) 블록이 남아 있으면 제시(브랜치·워크트리 삭제는 사용자 PowerShell 수동 실행 — §11 원칙 유지) → 사용자 실행·확인 → **세션 종결(사용자가 닫기/보관)**. 종결된 작업 세션의 보관은 세션 보관 관행(R-1 감사)과 연동.
- **학습 승격 줄 (조건부, 2026-08-10 신설)** — 이 파이프라인의 Step 1(`/learn-eval`)·Step 5(`/rules-distill`)에서 **실제로 학습 스킬·규칙을 승격한 경우에만** 보고에 한 줄 덧붙인다: `■ 학습 승격: <자산명> (한 줄 요지) — 타 프로젝트 적용 가능성 유/무`. 승격 0건이면 줄을 쓰지 않는다. 하위 세션은 자기 메인에, 메인은 4섹션에 실어 PMO로 올리고, PMO가 R-1 감사에서 횡단 승격(프로젝트 자산 → 글로벌 규칙·`_reference`) 후보로 판정한다. 정본: `~/.claude/rules/pmo-governance.md` §관제 체계.
- **적용 범위**: 완료 트리거(본 파이프라인 종료 시점)만. 인계(핸드오프) 트리거는 직접 메시지 미적용 — 대신 **칩(spawn_task) 발행이 인계 표준**이다(2026-08-10 PO 채택, 사용자 클릭 = 승인이라 "작업 요청 PO 경유" 원칙과 충돌 없음). 칩 프롬프트 자기완결 요건·슬롯 관리(완료보고 이벤트 구동, 최대 4)·대기열 SSOT(handoff 파일 — 칩은 앱 재시작에 휘발)는 프로젝트 메모리 `feedback_chip_dispatch_slot_management` 참조.
- **예외 — PMO ↔ 프로젝트 메인 세션 간에는 완료 트리거 한정을 적용하지 않는다** (2026-08-10 PO 결정): 두 관제 계층 사이의 정보 전달(보고·회신·질의 응답·확인·산출물 경로 공유)은 **수시 양방향**으로 직접 주고받는다. 정보 전달 한정 원칙(지시·작업 요청은 PO 경유)은 그대로 유지된다. 하위 세션 ↔ 메인은 종전대로 완료 트리거만 — 하위가 수시 채널까지 얻으면 소통 채널 증식 회피 원칙이 무너진다.

## 실행 조건 메모

- 사용자가 명시적으로 `/post-workflow` 호출 시 실행.
- **자동 제안 규약**: `~/.claude/rules/post-workflow.md`가 "커밋 완료 후 자동 제안한다"고 명시.
  워크플로우 마지막 커밋+푸시 성공 직후 assistant는 다음 응답에 반드시
  "지침 관리 파이프라인(/post-workflow)을 실행할까요?" 문장을 포함해야 한다.
