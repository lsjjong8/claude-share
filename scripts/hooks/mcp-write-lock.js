#!/usr/bin/env node
/**
 * PreToolUse Hook: MCP Write Lock
 * 설계 근거: pmo/docs/adr/006-mcp-write-optimistic-lock.md
 *
 * 일반 파일 Edit/Write 에는 하네스가 낙관적 락을 건다 — 읽은 뒤 외부에서
 * 파일이 바뀌면 편집이 실패한다. MCP 도구를 거치는 덮어쓰기·삭제에는 그
 * 보호가 없다. 이 훅이 그 자리를 메운다.
 *
 * 두 가지 모드 (ADR 3.2)
 *   lock    — 대상 파일이 디스크에 있는 덮어쓰기. 세션이 대상을 확인했고
 *             그 뒤 바뀌지 않았으면 통과. 확인 없거나 변경됐으면 거부
 *   confirm — 삭제처럼 비교 대상이 없는 작업. 첫 호출 차단, 재시도 통과
 *
 * 규칙의 출처 두 곳
 *   1. 내장 규칙     — 예약 작업(전역 자원)에 항상 적용
 *   2. 프로젝트 정책 — <cwd>/.claude/mcp-write-lock.json, 없으면 미적용
 *
 * 점검:  node mcp-write-lock.js --check [프로젝트경로]
 * 해제:  env MCP_WRITE_LOCK=off
 *
 * 외부 네트워크 호출 없음. 로컬 파일만 읽고 자기 상태 파일만 쓴다.
 * 의존성 없는 단독 Node 스크립트.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HOME = process.env.HOME || process.env.USERPROFILE || '/tmp';
const STATE_DIR = process.env.MCP_WRITE_LOCK_STATE_DIR
  || path.join(HOME, '.mcp-write-lock');
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_CHECKED_ENTRIES = 200;
const TRANSCRIPT_TAIL_BYTES = 4 * 1024 * 1024;
const MTIME_TOLERANCE_MS = 1000;
const MAX_BASELINE_MISSES = 2; // 3회째 호출은 통과시켜 교착을 막는다
const DISABLE_VALUES = new Set(['0', 'false', 'off', 'disabled', 'disable']);
const POLICY_FILENAME = 'mcp-write-lock.json';

/** 내장 규칙 — 예약 작업은 ~/.claude 아래 전역 자원이라 프로젝트와 무관하다. */
const BUILTIN_RULES = [
  {
    tools: ['*update_scheduled_task'],
    mode: 'lock',
    target: { arg: 'taskId', template: '~/.claude/scheduled-tasks/{}/SKILL.md' },
    note: '예약 작업 프롬프트는 통째로 교체됩니다. 앱 UI 에서 사용자가 고쳤을 수 있습니다.',
    source: 'builtin'
  },
  {
    tools: ['*delete_scheduled_task'],
    mode: 'confirm',
    note: 'list_sessions 로 이 작업의 세션이 isRunning: true 인지 먼저 확인하십시오. '
      + '실행 중이면 사용자 작업이 중단됩니다 (2026-08-13 실제 발생). '
      + '루틴 해제는 PO 결정 영역입니다.',
    source: 'builtin'
  }
];

// ---------------------------------------------------------------- 기본 유틸

function isDisabled() {
  const v = String(process.env.MCP_WRITE_LOCK || '').trim().toLowerCase();
  return DISABLE_VALUES.has(v);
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

function emitAllow() { process.exit(0); }

function emitWarn(line) {
  try { process.stderr.write('[MCP-Write-Lock] ' + line + '\n'); } catch (_) { /* ignore */ }
}

/** 제어문자·양방향 제어문자를 지워 메시지 위조를 막는다. */
function sanitize(s, max) {
  let out = '';
  for (const c of String(s == null ? '' : s)) {
    const code = c.codePointAt(0);
    const ctl = code <= 0x1f || code === 0x7f;
    const bidi = (code >= 0x200e && code <= 0x200f)
      || (code >= 0x202a && code <= 0x202e)
      || (code >= 0x2066 && code <= 0x2069);
    out += (ctl || bidi) ? ' ' : c;
  }
  return out.trim().slice(0, max || 200);
}

function norm(p) {
  return String(p || '').replace(/\\/g, '/').toLowerCase();
}

function expandHome(p) {
  const s = String(p || '');
  if (s === '~') return HOME;
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(HOME, s.slice(2));
  return s;
}

// ---------------------------------------------------------------- 세션 상태

function sessionKey(data) {
  const id = String((data && (data.session_id || data.sessionId)) || '').trim();
  const tp = String((data && (data.transcript_path || data.transcriptPath)) || '').trim();
  const seed = id || (tp ? path.resolve(tp) : process.cwd());
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24);
}

function stateFilePath(key) {
  return path.join(STATE_DIR, 'state-' + key + '.json');
}

function loadState(key) {
  const empty = { checked: [], misses: {}, ts: Date.now() };
  try {
    const st = JSON.parse(fs.readFileSync(stateFilePath(key), 'utf8'));
    if (!st || typeof st !== 'object') return empty;
    if (Date.now() - Number(st.ts || 0) > SESSION_TIMEOUT_MS) return empty;
    return {
      checked: Array.isArray(st.checked) ? st.checked : [],
      misses: (st.misses && typeof st.misses === 'object') ? st.misses : {},
      ts: Number(st.ts) || Date.now()
    };
  } catch (_) {
    return empty;
  }
}

function saveState(key, state) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(stateFilePath(key), JSON.stringify({
      checked: state.checked.slice(-MAX_CHECKED_ENTRIES),
      misses: state.misses,
      ts: Date.now()
    }), 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

// ---------------------------------------------------------------- 정책 로딩

/** 규칙 하나를 검증해 정규화한다. 잘못된 규칙은 사유와 함께 버린다. */
function normalizeRule(raw, source, problems) {
  if (!raw || typeof raw !== 'object') {
    problems.push('규칙이 객체가 아닙니다');
    return null;
  }
  const tools = Array.isArray(raw.tools)
    ? raw.tools.filter(t => typeof t === 'string' && t.trim())
    : [];
  if (!tools.length) {
    problems.push('tools 가 비어 있습니다');
    return null;
  }
  const mode = String(raw.mode || '').trim().toLowerCase();
  if (['lock', 'confirm', 'off'].indexOf(mode) === -1) {
    problems.push('mode 는 lock | confirm | off 중 하나여야 합니다 (받은 값: '
      + sanitize(raw.mode, 40) + ')');
    return null;
  }
  let target = null;
  if (mode === 'lock') {
    const t = raw.target;
    if (!t || typeof t !== 'object' || typeof t.arg !== 'string' || !t.arg.trim()) {
      problems.push('mode: lock 에는 target.arg 가 필요합니다 (tools: ' + tools[0] + ')');
      return null;
    }
    const template = (typeof t.template === 'string' && t.template.trim()) ? t.template : '{}';
    if (template.indexOf('{}') === -1) {
      problems.push('target.template 에 {} 자리가 없습니다 (tools: ' + tools[0] + ')');
      return null;
    }
    target = { arg: t.arg.trim(), template: template };
  }
  return {
    tools: tools,
    mode: mode,
    target: target,
    note: typeof raw.note === 'string' ? raw.note : '',
    source: source
  };
}

function policyPathFor(cwd) {
  return path.join(String(cwd || process.cwd()), '.claude', POLICY_FILENAME);
}

/**
 * 프로젝트 정책을 읽는다. 없으면 조용히 빈 목록.
 * 형식이 깨졌으면 내장 규칙만 남기고 경고한다 — 프로젝트 파일 하나가
 * 전역 보호를 꺼뜨리면 안 된다.
 */
function loadProjectPolicy(cwd) {
  const p = policyPathFor(cwd);
  const result = { path: p, exists: false, rules: [], problems: [] };
  let raw;
  try {
    raw = fs.readFileSync(p, 'utf8');
  } catch (_) {
    return result;
  }
  result.exists = true;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    result.problems.push('JSON 을 읽지 못했습니다: ' + sanitize(e && e.message, 120));
    return result;
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.rules)) {
    result.problems.push('최상위에 rules 배열이 필요합니다');
    return result;
  }
  parsed.rules.forEach(function (r, i) {
    const problems = [];
    const rule = normalizeRule(r, 'project', problems);
    problems.forEach(function (m) { result.problems.push('rules[' + i + ']: ' + m); });
    if (rule) result.rules.push(rule);
  });
  return result;
}

function toolMatches(rule, toolName) {
  const n = String(toolName || '');
  return rule.tools.some(function (pat) {
    return pat.charAt(0) === '*' ? n.endsWith(pat.slice(1)) : n === pat;
  });
}

/** 프로젝트 규칙이 내장 규칙보다 우선한다 (내장을 off 로 덮을 수 있게). */
function findRule(toolName, projectRules) {
  const proj = projectRules || [];
  for (let i = 0; i < proj.length; i++) if (toolMatches(proj[i], toolName)) return proj[i];
  for (let i = 0; i < BUILTIN_RULES.length; i++) {
    if (toolMatches(BUILTIN_RULES[i], toolName)) return BUILTIN_RULES[i];
  }
  return null;
}

// ---------------------------------------------------------------- 대상 파일

function resolveTarget(rule, toolInput) {
  if (!rule.target) return null;
  const rawVal = toolInput ? toolInput[rule.target.arg] : undefined;
  const val = sanitize(rawVal, 300);
  if (!val) return null;
  // 경로 조작 방지 — 인자 값에 상위 이동이 섞이면 대상으로 쓰지 않는다
  if (/(^|[\\/])\.\.([\\/]|$)/.test(val)) return null;
  const filled = rule.target.template.replace('{}', val);
  return { key: val, path: path.resolve(expandHome(filled)) };
}

function statTarget(p) {
  try {
    const st = fs.statSync(p);
    return { exists: true, mtimeMs: st.mtimeMs };
  } catch (_) {
    return { exists: false, mtimeMs: 0 };
  }
}

// ------------------------------------------------------- 대화 기록 기준 시각

/** 파일 끝부분만 읽는다. 대화 기록은 계속 자라기 때문이다. */
function readTranscriptTail(tp) {
  const resolved = path.resolve(String(tp));
  const size = fs.statSync(resolved).size;
  if (size <= TRANSCRIPT_TAIL_BYTES) return fs.readFileSync(resolved, 'utf8');
  const fd = fs.openSync(resolved, 'r');
  try {
    const buf = Buffer.alloc(TRANSCRIPT_TAIL_BYTES);
    fs.readSync(fd, buf, 0, TRANSCRIPT_TAIL_BYTES, size - TRANSCRIPT_TAIL_BYTES);
    const text = buf.toString('utf8');
    const nl = text.indexOf('\n');
    return nl === -1 ? text : text.slice(nl + 1); // 잘린 첫 줄 버림
  } finally {
    fs.closeSync(fd);
  }
}

/** 대상 경로를 여러 표기로 만들어 둔다 (절대경로 · ~ 표기 · 상위폴더/파일명 · 식별자). */
function targetNeedles(target) {
  const fwd = String(target.path).replace(/\\/g, '/');
  const homeFwd = String(HOME).replace(/\\/g, '/');
  const needles = [norm(fwd)];
  if (norm(fwd).indexOf(norm(homeFwd)) === 0) {
    needles.push(norm('~' + fwd.slice(homeFwd.length)));
  }
  const parts = norm(fwd).split('/');
  if (parts.length >= 2) needles.push(parts.slice(-2).join('/'));
  const key = norm(target.key);
  if (key.length >= 4) needles.push(key);
  return needles.filter(Boolean);
}

/**
 * 대상을 "확인했다"고 볼 만한 도구 호출의 가장 최근 시각을 찾는다.
 *
 * Read 도구만 보면 안 된다 — 권한 우회 모드에서는 하네스 지시에 따라
 * cat 등 셸 명령으로 파일을 읽으므로, Read 만 인정하면 성실하게 확인한
 * 세션이 영구히 막힌다 (2026-08-18 실측, ADR 3.4).
 *
 * @returns {{status:'ok'|'unreadable', at:number|null}}
 */
function findBaseline(transcriptPath, target) {
  if (!transcriptPath || !target) return { status: 'unreadable', at: null };
  let text;
  try {
    text = readTranscriptTail(transcriptPath);
  } catch (_) {
    return { status: 'unreadable', at: null };
  }

  const needles = targetNeedles(target);
  const lines = text.split('\n');
  let best = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.charAt(0) !== '{') continue;
    let d;
    try { d = JSON.parse(line); } catch (_) { continue; }
    const content = d && d.message && d.message.content;
    if (!Array.isArray(content)) continue;
    const ts = Date.parse(d.timestamp || '');
    if (!ts) continue;
    if (best !== null && ts <= best) continue;
    for (let j = 0; j < content.length; j++) {
      const b = content[j];
      if (!b || b.type !== 'tool_use') continue;
      let hay = '';
      if (b.name === 'Read') hay = norm(b.input && b.input.file_path);
      else if (b.name === 'Bash') hay = norm(b.input && b.input.command);
      else continue;
      if (!hay) continue;
      const hit = needles.some(function (n) { return hay.indexOf(n) !== -1; });
      if (hit) { best = ts; break; }
    }
  }
  return { status: 'ok', at: best };
}

// ---------------------------------------------------------------- 메시지

function footer() {
  return '\n\n해제(최후 수단): 환경변수 MCP_WRITE_LOCK=off'
    + '\n설계·범위: pmo/docs/adr/006-mcp-write-optimistic-lock.md';
}

function ago(ms) {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return '1분 이내';
  if (mins < 120) return mins + '분 전';
  return Math.round(mins / 60) + '시간 전';
}

function msgNoBaseline(rule, target, attemptsLeft) {
  const l = ['[MCP Write Lock] 덮어쓰기 전에 현재 내용을 확인해야 합니다.', ''];
  l.push('대상: ' + target.path);
  l.push('이 세션에서 이 파일을 읽은 기록을 찾지 못했습니다.');
  if (rule.note) l.push('안내: ' + sanitize(rule.note, 300));
  l.push('');
  l.push('해야 할 일: 위 경로를 먼저 읽으십시오. 그러면 다음 호출은 통과합니다.');
  l.push('  (같은 차례 안에서 읽고 바로 호출하면 기록 반영이 늦어 다시 막힐 수 있습니다.');
  l.push('   그때는 다음 차례에 재시도하십시오.)');
  if (attemptsLeft > 0) {
    l.push('');
    l.push('교착 방지: 같은 대상으로 ' + attemptsLeft + '번 더 호출하면 통과시킵니다.');
  }
  return l.join('\n') + footer();
}

function msgChanged(rule, target, tstat, baselineAt) {
  const l = ['[MCP Write Lock] 읽은 뒤에 대상이 바뀌었습니다.', ''];
  l.push('대상: ' + target.path);
  l.push('다른 세션이나 앱 UI 에서 고쳤을 수 있습니다.');
  l.push('  읽은 시각:   ' + ago(Date.now() - baselineAt));
  l.push('  수정된 시각: ' + ago(Date.now() - tstat.mtimeMs));
  if (rule.note) l.push('안내: ' + sanitize(rule.note, 300));
  l.push('');
  l.push('해야 할 일: 파일을 다시 읽고, 바뀐 내용을 확인한 뒤 필요하면 내 수정을');
  l.push('그 위에 합쳐서 호출하십시오. 다시 읽으면 통과합니다.');
  l.push('');
  l.push('※ 이 차단은 같은 호출을 반복해도 풀리지 않습니다 — 그것이 락의 목적입니다.');
  return l.join('\n') + footer();
}

function msgConfirm(rule, toolName, targetInfo, missingNote) {
  const l = ['[MCP Write Lock] 이 작업은 되돌릴 수 없습니다.', ''];
  l.push('도구: ' + sanitize(toolName, 120));
  if (targetInfo) l.push('대상: ' + sanitize(targetInfo, 300));
  if (rule.note) {
    l.push('');
    l.push('확인할 것: ' + sanitize(rule.note, 400));
  }
  if (missingNote) {
    l.push('');
    l.push(missingNote);
  }
  l.push('');
  l.push('확인했으면 같은 호출을 한 번 더 하십시오 — 두 번째는 통과합니다.');
  return l.join('\n') + footer();
}

// ---------------------------------------------------------------- 판정 본체

function run(rawInput) {
  if (isDisabled()) return { allow: true };

  let data;
  try {
    data = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  } catch (_) {
    return { allow: true };
  }
  if (!data || typeof data !== 'object') return { allow: true };

  const toolName = data.tool_name || data.toolName || '';
  const toolInput = data.tool_input || data.toolInput || {};
  const cwd = data.cwd || data.workspace_dir || process.cwd();

  const policy = loadProjectPolicy(cwd);
  if (policy.problems.length) {
    emitWarn('정책 파일 문제 (' + policy.path + ') — 내장 규칙만 적용합니다:');
    policy.problems.forEach(function (m) { emitWarn('  - ' + m); });
  }

  const rule = findRule(toolName, policy.rules);
  if (!rule || rule.mode === 'off') return { allow: true };

  const key = sessionKey(data);
  const state = loadState(key);
  const target = rule.mode === 'lock' ? resolveTarget(rule, toolInput) : null;
  let missingNote = null;

  // --- lock 모드 ---------------------------------------------------------
  if (rule.mode === 'lock' && target) {
    const tstat = statTarget(target.path);
    if (tstat.exists) {
      const base = findBaseline(data.transcript_path || data.transcriptPath, target);

      if (base.status === 'unreadable') {
        emitWarn('대화 기록을 읽지 못해 confirm 모드로 낮춥니다');
        // 아래 confirm 경로로 떨어진다
      } else if (base.at === null) {
        const missKey = 'miss:' + target.path;
        const n = Number(state.misses[missKey] || 0) + 1;
        state.misses[missKey] = n;
        saveState(key, state);
        if (n > MAX_BASELINE_MISSES) {
          emitWarn('기준 시각을 ' + n + '회 찾지 못해 통과시킵니다 — ' + target.path);
          return { allow: true };
        }
        return { allow: false, reason: msgNoBaseline(rule, target, MAX_BASELINE_MISSES - n + 1) };
      } else if (tstat.mtimeMs > base.at + MTIME_TOLERANCE_MS) {
        return { allow: false, reason: msgChanged(rule, target, tstat, base.at) };
      } else {
        return { allow: true }; // 락 성립 — 마찰 없음
      }
    } else {
      // 대상 파일이 없으면 덮어쓸 것이 없다 → confirm 으로 낮춘다
      missingNote = '참고: 대상 파일을 찾지 못했습니다 (' + target.path
        + ') — 식별자를 다시 확인하십시오.';
    }
  }

  // --- confirm 모드 (원래 confirm 이거나, lock 에서 낮아진 경우) -----------
  const idPart = target ? target.path : sanitize(
    toolInput.taskId || toolInput.task_id || toolInput.id || toolInput.path || '', 200);
  const marker = 'confirm:' + toolName + ':' + idPart;
  if (state.checked.indexOf(marker) !== -1) return { allow: true };

  state.checked.push(marker);
  if (!saveState(key, state)) {
    emitWarn('상태 저장 실패 — 게이트가 수렴하지 않을 수 있습니다. 막히면 MCP_WRITE_LOCK=off');
    return { allow: true };
  }
  return { allow: false, reason: msgConfirm(rule, toolName, idPart || null, missingNote) };
}

// ---------------------------------------------------------------- 점검 CLI

function runCheck(dir) {
  const cwd = path.resolve(dir || process.cwd());
  const policy = loadProjectPolicy(cwd);
  const out = [];
  out.push('MCP Write Lock — 설정 점검');
  out.push('프로젝트: ' + cwd);
  out.push('정책 파일: ' + policy.path);
  out.push('  존재 여부: ' + (policy.exists ? '있음' : '없음 (내장 규칙만 적용됩니다)'));
  if (policy.problems.length) {
    out.push('  문제 ' + policy.problems.length + '건:');
    policy.problems.forEach(function (m) { out.push('    - ' + m); });
  }
  out.push('');
  out.push('적용되는 규칙 (프로젝트 규칙이 내장보다 우선):');
  policy.rules.concat(BUILTIN_RULES).forEach(function (r) {
    out.push('  [' + r.source + '] mode=' + r.mode + '  tools=' + r.tools.join(', ')
      + (r.target ? '  target=' + r.target.template + ' (arg: ' + r.target.arg + ')' : ''));
  });
  out.push('');
  out.push('상태: ' + (isDisabled() ? '해제됨 (MCP_WRITE_LOCK=off)' : '작동 중'));
  out.push('판정 결과: ' + (policy.problems.length ? '문제 있음 — 위 항목을 고치십시오' : '정상'));
  process.stdout.write(out.join('\n') + '\n');
  return policy.problems.length ? 1 : 0;
}

// ---------------------------------------------------------------- 진입점

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--check') {
    process.exit(runCheck(argv[1]));
  }

  let raw = '';
  let settled = false;
  const settle = function (allowOnError) {
    if (settled) return;
    settled = true;
    const result = run(raw);
    if (result.allow || (allowOnError && !raw)) emitAllow();
    else emitDeny(result.reason);
  };
  // 입력이 닫히지 않는 경우를 대비한 안전 타임아웃 — 도구 호출을 매달지 않고
  // 통과시킨다(fail-open). 차단이 목적이지 정지가 목적이 아니다.
  const timer = setTimeout(function () {
    emitWarn('입력이 5초 내 종료되지 않음 — 통과 처리(fail-open)');
    settled = true;
    emitAllow();
  }, 5000);
  if (timer.unref) timer.unref();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', function (chunk) { raw += chunk; });
  process.stdin.on('end', function () { clearTimeout(timer); settle(false); });
  process.stdin.on('error', function () { clearTimeout(timer); settle(true); });
}

module.exports = {
  run: run,
  runCheck: runCheck,
  findRule: findRule,
  toolMatches: toolMatches,
  normalizeRule: normalizeRule,
  loadProjectPolicy: loadProjectPolicy,
  resolveTarget: resolveTarget,
  findBaseline: findBaseline,
  targetNeedles: targetNeedles,
  sanitize: sanitize,
  sessionKey: sessionKey,
  isDisabled: isDisabled,
  BUILTIN_RULES: BUILTIN_RULES,
  POLICY_FILENAME: POLICY_FILENAME
};
