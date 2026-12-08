---
description: Adversarial dual-review convergence loop — two independent model reviewers must both approve before code ships.
---

# Santa Loop

Adversarial dual-review convergence loop using the santa-method skill. Two independent reviewers — different models, no shared context — must both return NICE before code ships.

## Purpose

Run two independent reviewers (Claude Opus + an external model) against the current task output. Both must return NICE before the code is pushed. If either returns NAUGHTY, fix all flagged issues, commit, and re-run fresh reviewers — up to 3 rounds.

## Usage

```
/santa-loop [file-or-glob | description]
```

## Workflow

### Step 1: Identify What to Review

Determine the scope from `$ARGUMENTS` or fall back to uncommitted changes:

```bash
git diff --name-only HEAD
```

Read all changed files to build the full review context. If `$ARGUMENTS` specifies a path, file, or description, use that as the scope instead.

### Step 2: Build the Rubric

Construct a rubric appropriate to the file types under review. Every criterion must have an objective PASS/FAIL condition. Include at minimum:

| Criterion | Pass Condition |
|-----------|---------------|
| Correctness | Logic is sound, no bugs, handles edge cases |
| Security | No secrets, injection, XSS, or OWASP Top 10 issues |
| Error handling | Errors handled explicitly, no silent swallowing |
| Completeness | All requirements addressed, no missing cases |
| Internal consistency | No contradictions between files or sections |
| No regressions | Changes don't break existing behavior |
| Lint compliance | Code follows project lint/formatting rules (see Lint & Formatting Constraints below) |

Add domain-specific criteria based on file types (e.g., type safety for TS, memory safety for Rust, migration safety for SQL).

### Lint & Formatting Constraints (must be included in every reviewer prompt)

Formatting rules come from **the repository under review**, not from this file (2026-11-29 PO: the old table copied VS Code's `build/hygiene.js` rules -- tabs, ASCII only, Microsoft copyright -- which do not exist in our repos and made reviewers flag Korean comments and space indentation as FAIL).

Before building the reviewer prompt, look for the repo's own config and pass its rules in the prompt:

| Look for | Use |
|---|---|
| `.prettierrc*`, `.editorconfig` | indentation (tabs or spaces, width), quotes, line width, line endings |
| `eslint.config.*`, `.eslintrc*` | lint rules; existing violations recorded in a baseline file are not new FAILs |
| pre-commit / pre-push hooks (`.husky/`, `lefthook.yml`, `scripts/`) | checks a fix must pass |
| project rules (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/`) | language of comments, headers, naming |

- If none exists, do not invent formatting rules -- reviewers judge content only.
- Korean (or other non-ASCII) comments and docs are allowed unless the repo's own rules forbid them.
- When suggesting code fixes in the NAUGHTY path (Step 5), match the repo's rules above. A formatting issue is a valid FAIL only when it breaks a rule the repo actually enforces.

### Step 3: Dual Independent Review

Launch two reviewers **in parallel** using the Agent tool (both in a single message for concurrent execution). Both must complete before proceeding to the verdict gate.

Each reviewer evaluates every rubric criterion as PASS or FAIL, then returns structured JSON:

```json
{
  "verdict": "PASS" | "FAIL",
  "checks": [
    {"criterion": "...", "result": "PASS|FAIL", "detail": "..."}
  ],
  "critical_issues": ["..."],
  "suggestions": ["..."]
}
```

The verdict gate (Step 4) maps these to NICE/NAUGHTY: both PASS → NICE, either FAIL → NAUGHTY.

#### Reviewer A: Claude Agent (always runs)

Launch an Agent (subagent_type: `code-reviewer`, model: `opus`) with the full rubric + all files under review. The prompt must include:
- The complete rubric
- All file contents under review
- "You are an independent quality reviewer. You have NOT seen any other review. Your job is to find problems, not to approve."
- Return the structured JSON verdict above

#### Reviewer B: Codex `gpt-6.1-sol` first, Claude Sonnet as fallback (2026-11-06 PO)

(2026-11-25 씽크북판에서 합침 — 이 절의 값이 정본이다. 종전 「Sonnet only」 문장은 아래 「종전 (2026-09-02)」 경위로 남긴다.)

PO decision 2026-11-06 (원문: 「santa loop는 앞으로 opus + codex sol?(사용량 없으면 sonnet)으로 해줄래?」). This replaces the 2026-09-02 「Sonnet only」 rule. The 2026-09-02 problem (Codex quota ran out and the round returned no verdict) is handled by the fallback below, so a round always ends with two verdicts.

**B-1. Codex (default).** In the same message that launches Reviewer A, start Codex in the background with the Bash tool (`run_in_background: true`):

```bash
codex exec -m gpt-6.1-sol -s read-only --skip-git-repo-check --ephemeral \
  -C "<repo or folder under review>" -o "<scratchpad>/santa-r<N>-codex.json" \
  "<same prompt as Reviewer A, ending with: return ONLY the JSON verdict>" < /dev/null
```

- **Always close stdin with `< /dev/null`.** Without it a background run can print `Reading additional input from stdin...` and wait until the 15-minute limit (2026-11-06: council run timed out with exit 124 this way).
- Same prompt as Reviewer A: same rubric, same "you have NOT seen any other review" line, same JSON verdict.
- `-s read-only`: Codex must not edit files. The read-only sandbox may also block network, so **facts that need `gh` or other network lookups go into the prompt as source values** (PR/issue numbers with times, counts). Say in the prompt which values were given and which it must check from files.
- Pass the prompt as one argument. For long prompts, write it to a scratchpad file and pass `"$(cat <file>)"`.

**B-2. Fall back to Sonnet when Codex gives no verdict.** Launch an Agent (subagent_type: `code-reviewer`, **model: `sonnet`**) with the identical prompt if any of these is true:

- `codex` is missing, or the command exits non-zero (quota, login, network)
- no output file after 15 minutes
- the output file has no parsable JSON with `verdict` = `PASS` or `FAIL`

Record which one ran and why, in the final report (`Reviewer B: Codex gpt-6.1-sol` or `Reviewer B: Sonnet (Codex fallback — <reason>)`). Do not retry Codex in the same round; try Codex again in the next round.

In all cases, the reviewer must return the same structured JSON verdict as Reviewer A.

종전 (2026-09-02, 2026-11-06 에 대체됨 — 경위 기록): Reviewer B = Claude Sonnet(always runs), 같은 프롬프트, independence = context isolation + model difference (Opus vs Sonnet). 「Do **not** shell out to an external CLI (`codex`, `gemini`). Those were removed on 2026-09-02 by PO decision: the external quota ran out mid-review and the loop returned no verdict at all, which is worse than a same-family reviewer that always answers. Two in-process agents also start together, so neither blocks the other.」 — 이 금지는 위 Codex 우선 + Sonnet 대체 규칙으로 대체됐다.

### Step 4: Verdict Gate

- **Both PASS** → **NICE** — proceed to Step 6 (push)
- **Either FAIL** → **NAUGHTY** — merge all critical issues from both reviewers, deduplicate, proceed to Step 5

### Step 5: Fix Cycle (NAUGHTY path)

1. Display all critical issues from both reviewers
2. Fix every flagged issue — change only what was flagged, no drive-by refactors
3. Commit all fixes in a single commit:
   ```
   fix: address santa-loop review findings (round N)
   ```
4. Re-run Step 3 with **fresh reviewers** (no memory of previous rounds)
5. Repeat until both return PASS

**Maximum 3 iterations.** If still NAUGHTY after 3 rounds, stop and present remaining issues:

```
SANTA LOOP ESCALATION (exceeded 3 iterations)

Remaining issues after 3 rounds:
- [list all unresolved critical issues from both reviewers]

Manual review required before proceeding.
```

Do NOT push.

### Step 6: Push (NICE path)

When both reviewers return PASS:

```bash
git push -u origin HEAD
```

### Step 7: Final Report

Print the output report (see Output section below).

### Step 8: Feed recurring findings back into the guidelines (2026-11-19 PO)

(2026-11-25 씽크북판에서 합침)

PO decision 2026-11-19 (원문: 「앞으로 지침에 santa-loop에 나오는 지적들을 지침에 지속적으로 보완하는 게 어떨까? 이걸 지침에 반영하고 싶어」).

After the final report, look at all rounds' findings and pick the ones that are a **kind** of defect, not a one-off:

- flagged by **both** reviewers, or
- flagged again in **two or more rounds**.

For each such kind that the guidelines do not already cover:

- **Documents for people** (issue/PR bodies, reports, meeting notes): add one line in the same turn to `~/.claude/rules/common/communication-style.md` §문서 정리 양식, under the item for that document type (see that section's 갱신 규칙).
- **Code**: propose the line to the user instead of editing — code rules belong to the project and need a decision.

Then add one line to the final report: `Guideline updates: <file § item — one-line summary>` or `Guideline updates: none (no recurring kind)`. Skip one-off typos and wrong file:line coordinates.

## Output

```
SANTA VERDICT: [NICE / NAUGHTY (escalated)]

Reviewer A (Claude Opus):   [PASS/FAIL]
Reviewer B (Codex gpt-6.1-sol | Sonnet fallback — reason):  [PASS/FAIL]

Agreement:
  Both flagged:      [issues caught by both]
  Reviewer A only:   [issues only A caught]
  Reviewer B only:   [issues only B caught]

Iterations: [N]/3
Result:     [PUSHED / ESCALATED TO USER]
```

## Notes

- Reviewer A (Claude Opus) always runs — guarantees at least one strong reviewer regardless of tooling.
- Reviewer B runs Codex (`gpt-6.1-sol`) first, so the two reviewers come from different vendors and share fewer blind spots. When Codex gives no verdict, Sonnet takes its place in that round (B-2) — a round never ends with only one verdict. History: 2026-09-02 Sonnet only (Codex quota failure) → 2026-11-06 Codex first with Sonnet fallback (PO).
- Opus for Reviewer A, Codex (or Sonnet) for Reviewer B. Both are started in one message so they run concurrently.
- 종전 (2026-09-02, 대체됨): 「Reviewer B runs Sonnet. Independence comes from context isolation plus the tier difference, not from a different vendor … a reviewer that always answers beats one that sometimes does.」 — 한계 문장(같은 계열 두 모델은 일부 맹점을 공유)은 Codex 대체로 Sonnet 이 들어간 라운드에만 해당한다.
- Fresh reviewers each round prevents anchoring bias from prior findings.
- The rubric is the most important input. Tighten it if reviewers rubber-stamp or flag subjective style issues.
- Commits happen on NAUGHTY rounds so fixes are preserved even if the loop is interrupted.
- Push only happens after NICE — never mid-loop.
