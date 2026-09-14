#!/usr/bin/env node
/**
 * PreToolUse Hook: Decision-Check Gate
 *
 * Forces the model to pause before Edit/Write/MultiEdit and declare whether
 * decision points remain. If ambiguity exists, the same response turn must
 * include an AskUserQuestion tool call (verified via transcript) before the
 * edit proceeds. Complements ECC `gateguard-fact-force` (which checks
 * importers/schema facts).
 *
 * Signals in recent assistant messages (best-effort, transcript_path):
 *   <decision-check ambiguity="none"/>     -> proceed
 *   <decision-check ambiguity="present"/>  -> require AskUserQuestion tool_use in same/prev message
 *
 * Disable: env DECISION_CHECK=off
 *
 * Standalone Node script. No ECC dependency.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STATE_DIR = process.env.DECISION_CHECK_STATE_DIR
  || path.join(process.env.HOME || process.env.USERPROFILE || '/tmp', '.decision-check');
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_CHECKED_ENTRIES = 500;
const MAX_RECENT_MESSAGES = 5;
const TRANSCRIPT_TAIL_BYTES = 256 * 1024;
const DISABLE_VALUES = new Set(['0', 'false', 'off', 'disabled', 'disable']);

function isDisabled() {
  const v = String(process.env.DECISION_CHECK || '').trim().toLowerCase();
  return DISABLE_VALUES.has(v);
}

function sanitizePath(p) {
  let s = '';
  for (const c of String(p || '')) {
    const code = c.codePointAt(0);
    const ctl = code <= 0x1f || code === 0x7f;
    const bidi = (code >= 0x200e && code <= 0x200f)
      || (code >= 0x202a && code <= 0x202e)
      || (code >= 0x2066 && code <= 0x2069);
    s += (ctl || bidi) ? ' ' : c;
  }
  return s.trim().slice(0, 500);
}

function sessionKey(data) {
  const id = String((data && (data.session_id || data.sessionId)) || '').trim();
  const tp = String((data && (data.transcript_path || data.transcriptPath)) || '').trim();
  const seed = id || (tp ? path.resolve(tp) : process.cwd());
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24);
}

function stateFilePath(key) {
  return path.join(STATE_DIR, `state-${key}.json`);
}

function loadState(key) {
  const f = stateFilePath(key);
  try {
    if (fs.existsSync(f)) {
      const s = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (Date.now() - (s.last_active || 0) > SESSION_TIMEOUT_MS) {
        try { fs.unlinkSync(f); } catch (_) { /* ignore */ }
        return { checked: [], last_active: Date.now() };
      }
      if (!Array.isArray(s.checked)) s.checked = [];
      return s;
    }
  } catch (_) { /* ignore malformed */ }
  return { checked: [], last_active: Date.now() };
}

function saveState(key, state) {
  let tmp = null;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const f = stateFilePath(key);
    state.last_active = Date.now();
    if (state.checked.length > MAX_CHECKED_ENTRIES) {
      state.checked = state.checked.slice(-MAX_CHECKED_ENTRIES);
    }
    tmp = `${f}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
    try {
      fs.renameSync(tmp, f);
    } catch (e) {
      if (e && (e.code === 'EEXIST' || e.code === 'EPERM')) {
        try { fs.unlinkSync(f); } catch (_) { /* ignore */ }
        fs.renameSync(tmp, f);
      } else {
        throw e;
      }
    }
    tmp = null;
    return true;
  } catch (_) {
    if (tmp) { try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ } }
    return false;
  }
}

function readRecentAssistantMessages(transcriptPath) {
  // Returns { messages, status } where status is one of:
  //   'ok'           — read succeeded, messages may be []
  //   'absent'       — transcript_path not provided in hook input
  //   'unreadable'   — file missing or read error
  // The status lets the caller distinguish "no signal in transcript"
  // from "couldn't read transcript at all" — the latter should fall
  // back to fact-force-style block-then-retry, not permanently deny.
  if (!transcriptPath) return { messages: [], status: 'absent' };
  try {
    const resolved = path.resolve(String(transcriptPath));
    if (!fs.existsSync(resolved)) return { messages: [], status: 'unreadable' };
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return { messages: [], status: 'unreadable' };
    const start = Math.max(0, stat.size - TRANSCRIPT_TAIL_BYTES);
    const length = stat.size - start;
    if (length <= 0) return { messages: [], status: 'ok' };
    const fd = fs.openSync(resolved, 'r');
    const buf = Buffer.alloc(length);
    try {
      fs.readSync(fd, buf, 0, length, start);
    } finally {
      try { fs.closeSync(fd); } catch (_) { /* ignore */ }
    }
    const text = buf.toString('utf8');
    const lines = text.split('\n');
    const messages = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed);
        if (obj && obj.type === 'assistant' && obj.message) {
          messages.push(obj.message);
        }
      } catch (_) { /* partial line at tail boundary */ }
    }
    return { messages: messages.slice(-MAX_RECENT_MESSAGES), status: 'ok' };
  } catch (_) {
    return { messages: [], status: 'unreadable' };
  }
}

// Strip fenced and inline code from a text block so signal tags placed
// inside code examples or quoted user messages do not satisfy the gate.
function stripCodeContent(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/~~~[\s\S]*?~~~/g, '')
    .replace(/`[^`\n]*`/g, '');
}

function checkDecisionSignal(messages) {
  // Returns: 'none' | 'present-confirmed' | 'present-unconfirmed' | null
  //
  // Recency: iterate from the most recent message backward and return on
  // the first message that contains a signal tag. AskUserQuestion is
  // looked for in the same window (any message), since a present-tag in
  // the latest turn may reference an AskUserQuestion call from the
  // immediately-preceding turn or the same turn.
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const noneRe = /<decision-check\s+ambiguity\s*=\s*["']none["']\s*\/?\s*>/i;
  const presentRe = /<decision-check\s+ambiguity\s*=\s*["']present["']\s*\/?\s*>/i;

  let hasAskUserQuestion = false;
  for (const msg of messages) {
    if (!msg) continue;
    const content = Array.isArray(msg.content) ? msg.content : null;
    if (!content) continue;
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'tool_use' && block.name === 'AskUserQuestion') {
        hasAskUserQuestion = true;
        break;
      }
    }
    if (hasAskUserQuestion) break;
  }

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg) continue;
    const content = Array.isArray(msg.content) ? msg.content : null;
    if (!content) continue;
    let hasNoneHere = false;
    let hasPresentHere = false;
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'text' && typeof block.text === 'string') {
        const stripped = stripCodeContent(block.text);
        if (noneRe.test(stripped)) hasNoneHere = true;
        if (presentRe.test(stripped)) hasPresentHere = true;
      }
    }
    if (hasPresentHere) {
      return hasAskUserQuestion ? 'present-confirmed' : 'present-unconfirmed';
    }
    if (hasNoneHere) {
      return 'none';
    }
  }
  return null;
}

function gateMessage(filePath, signal) {
  const safe = sanitizePath(filePath);
  const lines = ['[Decision-Check Gate]', ''];

  if (signal === 'present-unconfirmed') {
    lines.push(`Before editing ${safe}:`);
    lines.push('');
    lines.push('You declared `ambiguity="present"` but did NOT call AskUserQuestion in this turn.');
    lines.push('When ambiguity exists, you MUST do all four steps:');
    lines.push('  1. Verify the relevant facts (Read/Grep, or iterative-retrieval for cross-cutting)');
    lines.push('  2. Present 2-3 options at middle-school reading level, no metaphors');
    lines.push('  3. Mark one as "(Recommended)" with the reason');
    lines.push('  4. Use the AskUserQuestion tool to get explicit confirmation');
    lines.push('');
    lines.push('Then retry the same tool call.');
  } else {
    lines.push(`Before editing/writing ${safe}, add ONE of these self-tags to your next response text:`);
    lines.push('');
    lines.push('  <decision-check ambiguity="none"/>');
    lines.push('    Proceed only if no decision points remain for the user.');
    lines.push('');
    lines.push('  <decision-check ambiguity="present"/>');
    lines.push('    AND call AskUserQuestion in the same turn with:');
    lines.push('      - facts verified (Read/Grep first if uncertain)');
    lines.push('      - 2-3 options at middle-school reading level, no metaphors');
    lines.push('      - one option marked "(Recommended)" with reason');
    lines.push('');
    lines.push('Then retry the same tool call.');
  }

  lines.push('');
  lines.push('Recovery: set env `DECISION_CHECK=off` for this session to bypass the gate.');
  return lines.join('\n');
}

function emitDeny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason
    }
  }));
  process.exit(0);
}

function emitAllow() {
  process.exit(0);
}

function isClaudeSettingsPath(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/').toLowerCase();
  return /(^|\/)\.claude\/settings(?:\.[^/]+)?\.json$/.test(norm);
}

function isSubagentInvocation(data) {
  if (!data || typeof data !== 'object') return false;
  const candidates = [data.agent_id, data.agentId, data.parent_tool_use_id, data.parentToolUseId];
  return candidates.some(v => typeof v === 'string' && v.trim());
}

function extractFilePaths(toolName, toolInput) {
  if (!toolInput || typeof toolInput !== 'object') return [];
  if (toolName === 'Edit' || toolName === 'Write') {
    const p = String(toolInput.file_path || '');
    return p ? [p] : [];
  }
  if (toolName === 'MultiEdit') {
    const paths = [];
    if (toolInput.file_path) paths.push(String(toolInput.file_path));
    if (Array.isArray(toolInput.edits)) {
      for (const e of toolInput.edits) {
        if (e && e.file_path) paths.push(String(e.file_path));
      }
    }
    // de-dupe, preserve order
    return Array.from(new Set(paths.filter(Boolean)));
  }
  return [];
}

function emitWarn(line) {
  try { process.stderr.write(`[Decision-Check] ${line}\n`); } catch (_) { /* ignore */ }
}

function run(rawInput) {
  if (isDisabled()) return { allow: true };

  let data;
  try {
    data = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  } catch (_) {
    return { allow: true };
  }
  if (!data || typeof data !== 'object') return { allow: true };

  const TOOL_MAP = { edit: 'Edit', write: 'Write', multiedit: 'MultiEdit' };
  const rawName = String(data.tool_name || '');
  const tool = TOOL_MAP[rawName.toLowerCase()];
  if (!tool) return { allow: true };

  if (isSubagentInvocation(data)) return { allow: true };

  const rawPaths = extractFilePaths(tool, data.tool_input);
  if (rawPaths.length === 0) return { allow: true };

  const targetPaths = rawPaths.filter(p => !isClaudeSettingsPath(p));
  if (targetPaths.length === 0) return { allow: true };

  const key = sessionKey(data);
  const state = loadState(key);

  const uncheckedPaths = targetPaths.filter(p => !state.checked.includes(p));
  if (uncheckedPaths.length === 0) return { allow: true };

  const transcriptPath = data.transcript_path || data.transcriptPath;
  const { messages, status } = readRecentAssistantMessages(transcriptPath);
  const signal = checkDecisionSignal(messages);

  // Strong path: explicit signal in transcript
  if (signal === 'none' || signal === 'present-confirmed') {
    for (const p of uncheckedPaths) state.checked.push(p);
    if (!saveState(key, state)) {
      emitWarn('state persistence failed; gate will re-evaluate on next call');
    }
    return { allow: true };
  }

  // Explicit unconfirmed: model declared `present` but no AskUserQuestion
  // tool_use seen in the recent window. Do NOT mark as checked — force
  // the model to follow up with AskUserQuestion before retry.
  if (signal === 'present-unconfirmed') {
    return { allow: false, reason: gateMessage(uncheckedPaths[0], 'present-unconfirmed') };
  }

  // signal === null. Either transcript unreadable/absent, or no signal
  // yet (the current turn may not be flushed to transcript). Use the
  // fact-force fallback: block this first call, mark all target paths
  // as checked, allow retry. This converges even if the runtime never
  // flushes the current turn before PreToolUse fires.
  if (status !== 'ok') {
    emitWarn(`transcript ${status}; using block-then-retry fallback`);
  }
  for (const p of uncheckedPaths) state.checked.push(p);
  if (!saveState(key, state)) {
    emitWarn('state persistence failed; gate may not converge — set DECISION_CHECK=off if blocked');
  }
  return { allow: false, reason: gateMessage(uncheckedPaths[0], null) };
}

if (require.main === module) {
  let raw = '';
  let settled = false;
  const settle = (allowOnError) => {
    if (settled) return;
    settled = true;
    const result = run(raw);
    if (result.allow || (allowOnError && !raw)) emitAllow();
    else emitDeny(result.reason);
  };
  // Safety timeout: if stdin never closes (deadlock in runner), don't
  // hang the tool call. Allow after 5s with empty input so the gate
  // fails open rather than blocking forever.
  const timer = setTimeout(() => {
    emitWarn('stdin read timed out after 5s; allowing tool call (failed-open)');
    settled = true;
    emitAllow();
  }, 5000);
  if (timer.unref) timer.unref();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => { raw += chunk; });
  process.stdin.on('end', () => { clearTimeout(timer); settle(false); });
  process.stdin.on('error', () => { clearTimeout(timer); settle(true); });
}

module.exports = {
  run,
  checkDecisionSignal,
  readRecentAssistantMessages,
  extractFilePaths,
  stripCodeContent,
  sanitizePath,
  sessionKey,
  isDisabled
};
