# Decision-Check 정책

> 본 룰은 [`karpathy-guidelines.md`](./karpathy-guidelines.md) §1 *Think Before Coding*의 자동화 강제 layer. 도구 호출 전 "사용자가 결정해야 할 항목이 남아 있는가"를 매 응답마다 self-check하도록 mechanical gate를 통해 강제한다.

## 정책 (모든 응답에 적용)

Edit/Write/MultiEdit 도구 호출이 포함된 응답에는 다음 self-tag 중 **하나**를 텍스트 블록에 포함한다.

```text
<decision-check ambiguity="none"/>
<decision-check ambiguity="present"/>
```

- `none` — 사용자가 결정해야 할 항목이 남아 있지 않음. 사용자 명시 지시 + 직전 합의대로 진행
- `present` — 모호 영역이 있음. **반드시** 같은 응답 턴 또는 직전 1개 응답에 `AskUserQuestion` 도구 호출을 동반

## "present"일 때 의무 4단계

`ambiguity="present"`를 적는 경우, 도구 호출 전에 다음을 모두 수행한다.

1. **사실 확인** — Read/Grep으로 관련 코드·문서·상태를 실제로 확인. 광범위 영역은 `ecc:iterative-retrieval` 스킬 사용 (ECC 플러그인 제공 — `ecc:` prefix 필요)
2. **옵션 2~3개 제시** — 중학생 수준 어휘. 비유법 배제 (`communication-style.md`)
3. **권고안 표시** — 한 옵션에 `(Recommended)` 라벨 + 이유 한 줄
4. **AskUserQuestion 호출** — 컨펌 받기. 사용자 응답을 받기 전엔 도구 호출 진행 금지

## 형식 예시

### 결정 사항 없음

```text
<decision-check ambiguity="none"/>

settings.json에 PreToolUse 항목 추가.
```

### 결정 사항 있음

```text
<decision-check ambiguity="present"/>

옵션 A: 단일 파일 수정 — 영향 범위 좁음
옵션 B: 패키지 전체 리팩토링 — 영향 큼

권고: 옵션 A (Recommended) — 본 PR 범위 안에 맞음

[AskUserQuestion 호출로 컨펌 요청]
```

## Mechanical Gate (Hook)

`~/.claude/scripts/hooks/decision-check.js`가 PreToolUse hook으로 등록되어 다음을 자동 검증한다.

| 상황 | Hook 동작 |
|------|-----------|
| 최근 응답 5개에 `ambiguity="none"` 발견 | 통과 |
| `ambiguity="present"` + 같은 윈도우에 AskUserQuestion tool_use 발견 | 통과 |
| `ambiguity="present"`만 있고 AskUserQuestion 없음 | **차단** + present-unconfirmed 메시지 |
| Signal 없음 또는 transcript 읽기 실패 | **차단 (1회)** + 표준 메시지 + state mark → 응답에 signal 추가 후 재시도 시 통과 |
| 같은 세션 같은 파일 N≥2번째 호출 | 통과 (state.checked) |

### 알려진 한계

- **Goodhart 위험**: 모델이 매 응답에 `ambiguity="none"` 반사적으로 적고 통과하는 안티패턴 가능. 본 hook은 텍스트 블록 위조를 막지 못함. 단 `ambiguity="present"`는 AskUserQuestion tool_use 검증이 필수라 위조 어려움. 이 비대칭이 의도된 설계.
- **Transcript flush 타이밍**: PreToolUse가 현재 응답 turn의 transcript flush 전에 fire하면 signal 검출 실패. 이 경우 block-then-retry fallback이 작동 — 첫 호출 차단 후 state mark, 모델이 재시도하면 통과.
- **동시 세션 state 공유**: 같은 cwd에 session_id/transcript_path 모두 없는 두 세션은 state 파일 공유. fact-force도 동일 한계 — 별도 백로그 항목.

## Bypass

- 세션 비활성: 환경변수 `DECISION_CHECK=off`
- 차단 메시지 자체에 위 안내 포함됨

## 관련 룰

- [`karpathy-guidelines.md`](./karpathy-guidelines.md) §1 — Think Before Coding (1차 정책)
- [`communication-style.md`](./communication-style.md) — 옵션 제시 시 어휘 수준·비유법 정책
- [`ecc-tooling-quirks.md`](./ecc-tooling-quirks.md) — ECC fact-force gate와의 관계 (별개 책임)

## 적용 범위

- PreToolUse 매처: `Edit|Write|MultiEdit`
- Bash 도구는 ECC `gateguard-fact-force` hook이 다룸 — 본 decision-check는 Bash에 발동하지 않음
- `.claude/settings*.json` 편집은 자동 면제 (자기 자신 lock 방지)
- Subagent 호출은 자동 면제 (부모 세션 gate 통과로 처리됨)
- **무인 세션(클라우드 루틴·예약 작업)은 대기 면제** (2026-08-11) — 응답할 사람이 없어 `present` 시 대기가 성립하지 않는다. 대신 모호 항목을 **추측해 진행하지 않고 건너뛴 뒤 보고에 "판단 보류"로 남긴다.** 조건·근거의 정본은 [`pmo-governance.md`](../pmo-governance.md) §무인 세션의 사람 컨펌 게이트 면제. (이 면제가 없으면 §알려진 한계의 Goodhart — 항상 `none`을 적는 형해화 — 가 무인 세션에서 구조적으로 굳는다.)
