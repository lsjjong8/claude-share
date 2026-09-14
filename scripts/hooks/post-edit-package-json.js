// PostToolUse(Edit) — package.json 변경 시 pnpm install 안내
const filePath = process.env.CLAUDE_FILE_PATH || '';

if (filePath.endsWith('package.json')) {
  console.error('[Hook] package.json 변경 감지 — pnpm install 필요 여부 확인');
}
