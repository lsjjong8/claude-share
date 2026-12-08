---
name: zip-claude-archive
description: ~/.claude 폴더를 obsidian vault `회사용\04_Archive\claude\.claude-archive.zip` 으로 압축 아카이빙(개인 백업·복구 용도). 세션 cache(jsonl·subagents·tool-results·shell-snapshots·file-history)와 자격증명은 제외하되 `projects/*/memory/`(의사결정 ledger·backlog SSOT)는 포함. 사용자가 "claude 폴더 백업", "claude archive", "/zip-claude-archive" 등을 요청하면 호출.
---

# zip-claude-archive

본인 백업·복구 용도. memory 영역 포함 — 다른 PC에서 복구하면 의사결정 ledger·프로젝트 backlog SSOT가 살아남.

## 동작

- ★**경로는 기기마다 다르다 — 스킬 폴더의 `config.json`에서 읽는다** (2026-11-02 PO 결재, 안건 C-52 / 설계 8-c). `config.json`은 마크다운이 아니라 vault 배포로 퍼지지 않는다 — 기기마다 따로 둔다. 키: `src`·`dst`(`~` 사용 가능)·`device`
  - 맥북 프로: `src` `~/.claude` · `dst` `~/Documents/회사용/04_Archive/claude/.claude-archive-macbook.zip`
  - 씽크북(=레노버): 아직 `config.json`이 없다. 그 기기의 `.ps1`이 종전 고정 경로(`C:\Users\<user>\.claude` → `…\obsidian\회사용\04_Archive\claude\.claude-archive.zip`)를 쓴다
  - ★**zip 이름에 기기를 붙인다** — 같은 이름이면 vault 동기가 zip을 옮기기 시작하는 순간 두 기기가 서로의 백업을 덮는다(2026-10-26 실측으로는 zip을 옮기지 않는다)
- 단일 파일 덮어쓰기. 맥 스크립트는 임시 zip을 다 만든 뒤에만 바꿔 넣으므로 실패해도 이전 백업이 남는다
- **대상 폴더**: 부재 시 자동 생성
- **포함 영역**:
  - `rules/`·`skills/`·`commands/`·`scripts/`·`hooks/`·`agents/` — 룰·skill·hook 정의
  - ★★**심볼릭 링크로 된 스킬도 담는다 — 스크립트에 `-FollowSymlink`가 있다** (2026-09-13 **개정 완료**, PMO 판정. 중복 개정하지 말 것): 씽크북 `~/.claude/skills/` 최상위는 **31개 = 실디렉터리 16 + 심볼릭 링크 15**(`~/.agents/skills/`를 가리킨다)인데 **PowerShell `Get-ChildItem -Recurse`는 디렉터리 심볼릭 링크를 따라 들어가지 않는다**(`-FollowSymlink` 필요) — **오류도 경고도 없다.** 그래서 링크된 스킬 15개·**md 74파일**이 조용히 빠진 채 백업돼 왔다(같은 기본값이 2026-09-09 이관 묶음에서도 같은 누락을 만들었다). **개정 전 실측**: PS **5.1도 `-FollowSymlink`를 지원한다**(5.1.26100.9444 — 「6.0 신설」이라는 기억이 틀렸다. 이 스킬은 `powershell`로 호출되므로 먼저 쟀다) · 열거 **69,834 → 69,907(+73)** · 소요 31.4초 → **21.6초**(증가 없음) · 링크 루프·중복 **0**(`~/.claude` 전체의 링크 디렉터리가 정확히 그 15개) · BOM `ef bb bf` 유지 · 파싱 통과.
  - ⚠★**짝 스킬 `zip-claude-share`에는 이 처방을 넣지 않는다 — 그쪽의 링크 제외는 결함이 아니라 설계다.** 그 SKILL.md §51이 *"Matt Pocock 적응본 skill 13개 … 모두 `~/.agents/skills/` symlink → **allow-list 미포함이므로 자동 제외**"*로 명시한다. `share`는 **본인 작성 자산을 공유 저장소에 push**하므로 `-FollowSymlink`를 넣으면 **외부 출처 13종이 공유 저장소로 나간다**(ADR-001 자료 경계). ⇒ ★**같은 기본값이 한쪽에서는 결함이고 다른 쪽에서는 의도다** — 두 스킬을 한 덩어리로 보고 같은 처방을 주지 않는다. ★**`~/.agents/`를 대상 경로에 「더하는」 우회도 쓰지 않는다**: `~/.agents/skills/` 57개 중 **11개가 `~/.claude/skills/` 실디렉터리의 2026-06-02 낡은 사본**이라(예: `to-handoff` — `~/.claude` 09-09판 35,517B vs `~/.agents` 06-02판 24,119B) **두 판이 함께 담겨 복원 시점에 어느 쪽이 정본인지 알 수 없다.** `-FollowSymlink`는 링크를 따라가 원본 내용을 담으면서 **경로를 `skills/<이름>/`로 유지**하므로 복원 대상이 한 판으로 남는다 — **같은 파일을 담지만 복원 가능성이 다르다.**
  - `_reference/` — 규칙 본문 중 상시 로드에서 빼내 지연 참조로 돌린 문서 (2026-08-03 신설, `rules/common/quality-model.md` 본문 등). **`rules/` 밖이라 자동 로드는 안 되지만 규칙의 일부이므로 백업 대상이다**
  - `projects/<slug>/memory/*` — 모든 프로젝트 의사결정 ledger·backlog SSOT (의사결정 영속)
- **제외 디렉토리**:
  - `projects/<slug>/` 안에서 `memory/` 외 모든 영역 — 세션 cache(jsonl·subagents·tool-results 등) 제외, memory만 보존
  - `_archived/` — 이미 archived된 과거 세션·rules 백업
  - `plugins/` — ECC 등 외부 플러그인 (재설치 가능)
  - `file-history/` — Claude Code 자동 파일 시점 백업 (본 zip과 목적 중복)
  - `shell-snapshots/` — 셸 일시 스냅샷
  - `session-data/` — 세션 요약 임시 파일(`*-session.tmp`, 1,700여 개·회사 작업 요약 포함) — 2026-09-06 PO 승인으로 제외
  - `backups/` — `.claude.json` 백업(로그인 계정 정보 포함) — 2026-09-06 PO 승인으로 제외
  - `metrics/`·`telemetry/`·`tasks/`·`uploads/`·`paste-cache/`·`debug/` — 계측·서브에이전트 출력·업로드/붙여넣기 캐시(재생성 가능) — 2026-09-06 PO 승인 2차(PMO #8 실측: 원본 210MB 중 설정 자산 아닌 것이 대부분)
  - `homunculus/` — ECC 학습 관찰 로그의 **구 저장소**(2026-07-16 이후 미갱신, 인스팅트 0·evolved 0). 활성 store는 `~/.local/share/ecc-homunculus` — 2026-09-06 PO 승인 2차
  - `rules-backup-YYYYMMDD/` 같은 규칙 사본은 목록에 넣지 않고 `_archived/`로 옮긴다(2026-09-06 `rules-backup-20260409/` 이동)
- **제외 파일**: `.credentials.json` (인증 토큰 — 외부 유출 방지) · `cost-tracker*.log`·`bash-commands*.log` 4개(명령·비용 로그 112MB — 2026-09-06 PO 승인 2차. 스크립트는 **패턴으로 판정**하므로 날짜 회전 파일(`cost-tracker.20260906.log` 등)이 새로 생겨도 자동으로 제외된다 — 2026-09-06 변경. 대상은 `~/.claude/` **바로 아래** 파일뿐이고 하위 디렉터리의 동명 파일은 그대로 포함된다)
- 기존 zip 있으면 덮어쓰기

## 실행

기기에 따라 다른 스크립트를 쓴다. 두 스크립트는 제외 목록이 같다(맥은 맥에만 있는 캐시 `cache`·`chrome`·`session-env`·`sessions`·`state`와 계정 정보 `.claude.json`을 더 뺀다).

맥(맥북 프로·맥미니) — `scripts/zip-claude-archive.sh`:

```bash
bash ~/.claude/skills/zip-claude-archive/scripts/zip-claude-archive.sh
```

씽크북 — `scripts/zip-claude-archive.ps1`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\<user>\.claude\skills\zip-claude-archive\scripts\zip-claude-archive.ps1"
```

⚠스크립트(`.sh`·`.ps1`)는 vault 배포로 퍼지지 않는다(마크다운만 간다). 맥미니에 쓰려면 `.sh`와 `config.json`을 따로 옮긴다. 맥 스크립트 첫 실행(2026-11-02): 569파일 · memory 50/50 · 1.4MB · 0.3초 · `unzip -t` 오류 0. 실패 시험 2건(설정 없음·원본 폴더 없음) 모두 종료코드 2로 멈췄다

스크립트는 다음을 출력한다:

- 제외 폴더 크기
- `projects/<slug>/memory/` 포함 사실 + 총 사이즈
- 포함 파일 수 / 총 크기
- 1000개 단위 진행률
- 최종 zip 경로 + 압축 후 크기

## 사용자 확인 사항

- 호출 시 별도 확인 없이 즉시 실행 (제외 정책은 고정)
- 추가 제외나 다른 출력 경로가 필요하면 사용자가 명시한 경우에만 스크립트 임시 수정 (skill 자체는 건드리지 않음)

## 사후 처리

zip 생성 완료 후 사용자에게 보고:

- 출력 경로
- 압축 후 크기
- 포함 영역 요약 (`memory/` 사이즈 + 룰·skill 사이즈)
- 제외 항목 요약 (cache 크기, credentials 제외 사실)

## 짝 skill

- `/zip-claude-share` — 외부 공유용 (memory + session 영역 추가 제외)
