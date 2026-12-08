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
2. **옵션 2~3개 제시** — 중학생 수준 어휘. 비유법 배제 (`communication-style.md`). 선택지마다 **얻는 것과 잃는 것을 사용자 관점으로** 적는다(아래 §「대가는 사용자 관점으로」, 2026-11-25 씽크북판에서 합침)
3. **권고안 표시** — 한 옵션에 `(Recommended)` 라벨 + 이유 한 줄
4. **AskUserQuestion 호출** — 컨펌 받기. 사용자 응답을 받기 전엔 도구 호출 진행 금지
5. ★**되읽기** (2026-10-26 PO 결재 6-b · C-63ⓑ): 도구 결과에 찍힌 질문·선택지 문자열을 **그대로 한 줄 인용**하고, 한글이 `\u` 코드값이나 깨진 글자로 나갔으면 그 질의를 무효로 보고 평문으로 다시 묻는다. 한글은 처음부터 평문으로 적는다(코드값으로 손으로 바꾸지 않는다). 근거: PMO 세대 13이 10-17~10-21에 7회, sedomain 두 세션이 같은 형태를 냈다 — 「다음엔 평문으로」 다짐이 같은 날 세 번 실패했다

**대가는 사용자 관점으로** (2026-11-19 PO 지시 — 원문: 「앞으로 트레이드 오프를 해야되는 시점에는 얻는 것과 잃는 것을 가능하면 사용자 관점에서 이야기 할 수 있으면 의사결정하기가 편할 것 같아」. 2026-11-25 씽크북판에서 합침): 트레이드오프를 물을 때는 선택지마다 **「얻는 것」과 「잃는 것」을 나눠 적고**, 가능하면 **그 기능을 쓰는 사람(사용자)이 겪는 일**로 쓴다.

- 쓰는 순서: 사용자가 겪는 일(화면에 무엇이 보이고 무엇을 할 수 있게/없게 되는가, 결과물이 어떻게 달라지는가, 데이터가 남는가) → 그다음에 일하는 쪽의 대가(일정·PR 규모·리뷰·충돌·사용량).
- 나쁜 예: 「PDF 머리 행 코드도 같이 고친다」 → 좋은 예: 「얻는 것: 머리 행 글자 크기를 바꾸면 편집 화면과 내보낸 파일이 똑같이 보인다. 잃는 것: 이 PR 이 조금 커져 리뷰가 하루 늦어질 수 있다」.
- 사용자에게 보이는 차이가 없는 선택지(내부 구조·도구)는 「사용자에게 보이는 차이 없음」이라고 먼저 적고 일하는 쪽 대가만 쓴다. 억지로 사용자 효과를 지어내지 않는다.

## 사람이 결정 유도를 청할 때 (2026-09-29 이관 — 종전 `session-triggers.md` T-3)

**트리거**: *"의사결정 필요한 것 물어봐"* · *"grill 해줘"* 같은 한마디 → `grill-me` 스킬(문서·용어와 대조하며 정할 때는 `grill-with-docs`)로 시작한다. 스킬이 없는 표면에서는 아래 요건을 손으로 채운다.

사람이 정할 것을 **중요도 순으로** 정리해 하나씩 묻는다. 순위 기준: ①되돌릴 수 없는 피해 ②시간이 악화시키는 것 ③기한 ④다른 것을 막는 것.

**묻기 전에 갖출 것**: ①선택지 2~4개 ②각각의 대가 ③권고안과 이유 ④**모르는 것은 「모른다」로** — 재지 않은 것을 근거에 넣지 않는다.

⚠️ **내가 재서 답할 수 있는 것은 묻지 않는다.** 기록 대조로 풀리는 것은 풀어서 답으로 낸다(2026-09-14: 시험일 27/28 어긋남을 물으려다 저장소 대조로 09-27 확정).

⚠️ **다른 세션 소관이면 묻지 말고 그 세션에 회부한다.** PO 를 세션 간 우회 경로로 쓰지 않는다.

★**출력 양식은 이미 정해져 있어 매번 지시받지 않아도 된다** — 결정 유도·승인 영역에서는 **「배경지식 없는 중학생도 이해 가능 + 비유 배제」가 간결성보다 우선**한다(`communication-style.md` §간결성 — 의사결정·grill 영역 예외).

>
>
> ⇒ ★**그래서 한쪽을 고치면 다른 쪽도 고친다.** 본문이 갈리면 규약이 갈린다. 갈라짐 여부는 기기별 대조표(바이트 + 마지막 개정일 — 안건 C-53)로 본다. **본문은 레노버 원문을 `awk`로 잘라 온 것과 동일하고**(md5 앞 8자리 `946f9b6c`), 이 경위 단락만 맥북 사실을 적으려고 다르다 — 같게 적으면 이 파일이 *"사본이 아니다"*라고 말하는 사본이 된다. 원 자리(레노버 `session-triggers.md`)에는 포인터만 남았다.

> 경위·실증: `~/.claude/_reference/rules-history/common/decision-check.md` §사람이 결정 유도를 청할 때 (2026-09-29 이관 — 종전 `session-triggers.md` T-3)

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

`decision-check.js`가 PreToolUse hook으로 등록되어 다음을 자동 검증한다. ★**경로가 기기마다 다르다 (2026-09-13 정정 — PMO #9 실측)**: 씽크북은 `~/.claude/scripts/hooks/decision-check.js`, **맥북 프로는 `~/.claude/hooks/decision-check.js`**다. **자기 기기의 실물은 `settings.json`의 `command` 값으로 확인한다** — 파일을 찾아 헤매지 않는다. ⚠**이 게이트는 양쪽 다 실제로 돈다**(맥북 `settings.json` 실측: `PreToolUse` `Edit|Write|MultiEdit` 매처에 등록돼 있고 파일도 있다) — 경로 표기만 틀렸던 것이고 §MCP 쓰기 락과 달리 **보호 공백은 아니다**.

| 상황 | Hook 동작 |
|------|-----------|
| 최근 응답 5개에 `ambiguity="none"` 발견 | 통과 |
| `ambiguity="present"` + 같은 윈도우에 AskUserQuestion tool_use 발견 | 통과 |
| `ambiguity="present"`만 있고 AskUserQuestion 없음 | **차단** + present-unconfirmed 메시지 |
| Signal 없음 또는 transcript 읽기 실패 | **차단 (1회)** + 표준 메시지 + state mark → 응답에 signal 추가 후 재시도 시 통과 |
| 같은 세션 같은 파일 N≥2번째 호출 | 통과 (state.checked) |

> 경위·실증: `~/.claude/_reference/rules-history/common/decision-check.md` §Mechanical Gate (Hook)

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
