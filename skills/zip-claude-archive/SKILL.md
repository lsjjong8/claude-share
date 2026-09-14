---
name: zip-claude-archive
description: ~/.claude 폴더를 obsidian vault `회사용\04_Archive\claude\.claude-archive.zip` 으로 압축 아카이빙(개인 백업·복구 용도). 세션 cache(jsonl·subagents·tool-results·shell-snapshots·file-history)와 자격증명은 제외하되 `projects/*/memory/`(의사결정 ledger·backlog SSOT)는 포함. 사용자가 "claude 폴더 백업", "claude archive", "/zip-claude-archive" 등을 요청하면 호출.
---

# zip-claude-archive

본인 백업·복구 용도. memory 영역 포함 — 다른 PC에서 복구하면 의사결정 ledger·프로젝트 backlog SSOT가 살아남.

## 동작

- **src**: `C:\Users\Seungjong\.claude`
- **dst**: `C:\Users\Seungjong\Documents\obsidian\회사용\04_Archive\claude\.claude-archive.zip` (PARA Archive 하위, 단일 파일 덮어쓰기)
- **대상 폴더**: 부재 시 자동 생성
- **포함 영역**:
  - `rules/`·`skills/`·`commands/`·`scripts/`·`hooks/`·`agents/` — 룰·skill·hook 정의
  - `projects/<slug>/memory/*` — 모든 프로젝트 의사결정 ledger·backlog SSOT (의사결정 영속)
- **제외 디렉토리**:
  - `projects/<slug>/` 안에서 `memory/` 외 모든 영역 — 세션 cache(jsonl·subagents·tool-results 등) 제외, memory만 보존
  - `_archived/` — 이미 archived된 과거 세션·rules 백업
  - `plugins/` — ECC 등 외부 플러그인 (재설치 가능)
  - `file-history/` — Claude Code 자동 파일 시점 백업 (본 zip과 목적 중복)
  - `shell-snapshots/` — 셸 일시 스냅샷
- **제외 파일**: `.credentials.json` (인증 토큰 — 외부 유출 방지)
- 기존 zip 있으면 덮어쓰기

## 실행

`scripts/zip-claude-archive.ps1`을 PowerShell로 실행한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Seungjong\.claude\skills\zip-claude-archive\scripts\zip-claude-archive.ps1"
```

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
