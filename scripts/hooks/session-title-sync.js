#!/usr/bin/env node
'use strict';

/**
 * session-title-sync.js
 *
 * SessionStart hook — sets the session title from this worktree's
 * `.claude/handoff/<id>.state.json` (written by /to-handoff and /from-feature)
 * when its `branch` field matches the current git branch.
 *
 * Only SessionStart supports `hookSpecificOutput.sessionTitle` (confirmed
 * against code.claude.com/docs/en/hooks.md, 2026-08-07 — UserPromptSubmit does
 * NOT support it, despite an older local changelog line implying otherwise).
 * That means this hook cannot retitle the moment a PR is created mid-conversation
 * — it only takes effect on the next session start/resume/clear/compact/fork
 * for that branch, once /from-feature has written `pr` into the state file.
 *
 * Fails open: any error (not a git repo, no handoff dir, unparsable JSON,
 * no matching branch) exits 0 with the original stdin passed through
 * unchanged, so a broken hook never blocks session start.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raw = fs.readFileSync(0, 'utf8');

function passThroughAndExit() {
  process.stdout.write(raw);
  process.exit(0);
}

let event;
try {
  event = JSON.parse(raw);
} catch {
  passThroughAndExit();
}

const cwd = event && typeof event.cwd === 'string' ? event.cwd : process.cwd();
const handoffDir = path.join(cwd, '.claude', 'handoff');

if (!fs.existsSync(handoffDir)) {
  passThroughAndExit();
}

let branch;
try {
  branch = execFileSync('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], {
    encoding: 'utf8',
    timeout: 5000,
  }).trim();
} catch {
  passThroughAndExit();
}

if (!branch || branch === 'HEAD') {
  passThroughAndExit();
}

let entries;
try {
  entries = fs
    .readdirSync(handoffDir)
    .filter((f) => f.endsWith('.state.json'))
    .map((f) => {
      const full = path.join(handoffDir, f);
      return { full, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
} catch {
  passThroughAndExit();
}

let matched = null;
for (const { full } of entries) {
  try {
    const state = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (state.branch === branch) {
      matched = state;
      break;
    }
  } catch {
    // skip unparsable file, try next
  }
}

if (!matched) {
  passThroughAndExit();
}

const parts = [];
if (matched.issue) {
  parts.push(`[Issue #${matched.issue}]`);
}

const prSource = matched.pr || (matched.from_feature && matched.from_feature.pr_url) || '';
const prMatch = typeof prSource === 'string' ? prSource.match(/\/pull\/(\d+)/) : null;
if (prMatch) {
  parts.push(`[PR #${prMatch[1]}]`);
}

if (parts.length === 0) {
  passThroughAndExit();
}

const MAX_DESCRIPTION_LENGTH = 60;
const description = typeof matched.title === 'string' ? matched.title : '';
const truncated =
  description.length > MAX_DESCRIPTION_LENGTH
    ? description.slice(0, MAX_DESCRIPTION_LENGTH) + '…'
    : description;

const sessionTitle = truncated ? `${parts.join('')} ${truncated}` : parts.join('');

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      sessionTitle,
    },
  })
);
process.exit(0);
