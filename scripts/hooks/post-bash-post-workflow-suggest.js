// Copyright: SEDomain.AI (c) 2026
// Post-bash hook — git push 성공 시 /post-workflow 파이프라인 제안 트리거
// Paired rule: ~/.claude/rules/post-workflow.md
// Paired command: ~/.claude/commands/post-workflow.md
//
// 동작:
// 1. Bash tool_input.command이 'git push'로 시작하는지 확인
// 2. tool_response.exit_code가 0(성공)인지 확인
// 3. 두 조건 모두 만족 시 hookSpecificOutput.additionalContext에 제안 문구 주입
//    → 다음 assistant 응답에 컨텍스트로 포함되어 "/post-workflow 실행할까요?" 제안 유도
//
// 실패/조건 미부합 시 아무 출력도 하지 않음 (silent pass-through).

const fs = require('fs');

function main() {
    let input;
    try {
        const raw = fs.readFileSync(0, 'utf8');
        input = JSON.parse(raw);
    } catch (_e) {
        return;
    }

    const toolInput = input.tool_input || {};
    const toolResponse = input.tool_response || {};
    const command = String(toolInput.command || '').trim();

    // git push로 시작해야 함 (git push-from-origin 등 파생 명령은 제외)
    if (!/^git\s+push(\s|$)/.test(command)) return;

    // 성공 판정: exit_code 0 또는 (undefined + error 없음)
    const exitCode = toolResponse.exit_code;
    const hasError = Boolean(toolResponse.error);
    const success = exitCode === 0 || (exitCode === undefined && !hasError);
    if (!success) return;

    const output = {
        hookSpecificOutput: {
            hookEventName: 'PostToolUse',
            additionalContext:
                '[post-workflow trigger] git push 성공이 감지되었습니다. ' +
                '개발 워크플로우 규약(~/.claude/rules/post-workflow.md) §분리 실행·§실행 판단 기준에 따라: ' +
                '(0) 먼저 실행 판단 기준 표로 "돌릴 값이 있는가"를 판정하세요 — 읽기 전용 요약·트리거 0건이면 돌리지 않습니다. ' +
                '돌릴 값이 있고 마무리 신호가 맞다면 다음 응답에 "post-workflow 인계 파일을 쓰고 서브에이전트를 발진할까요?" 문장을 포함해 사용자 승인을 받으세요. ' +
                '승인 시: (1) <프로젝트>/.claude/handoff/outbox/ 에 인계 파일 작성 (2) 티켓을 running/ 으로 이동(성공 = 실행권) ' +
                '(3) Agent 도구로 model: "sonnet" 명시해 서브에이전트 발진 — 파이프라인 9단계는 서브에이전트가 돕니다. ' +
                '칩 발행은 세션이 곧 닫힐 때만 예외입니다(2026-08-29 PO 개정).',
        },
    };
    process.stdout.write(JSON.stringify(output));
}

main();
