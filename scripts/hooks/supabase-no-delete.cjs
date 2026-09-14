#!/usr/bin/env node
'use strict';
/*
 * Supabase MCP delete-guard (PreToolUse hook)
 * ------------------------------------------------------------------
 * 목적: mcp__supabase__* 도구 호출의 SQL에서 delete/truncate/drop/alter/grant/revoke
 *       문(statement)을 감지하면 차단한다. select·insert·update·create 는 통과.
 * 배경: 호스팅 Supabase HTTP MCP(OAuth)는 DB 레벨에서 "delete만 금지"를 강제하지
 *       못한다(read-only 는 all-or-nothing). 이 훅은 Claude Code 쪽 보조 가드.
 * 한계: 문자열 난독화·비정상 공백·주석 우회 가능성 있음 → 진짜 방어선은 DB role
 *       권한(GRANT select/insert/update, no delete). 이건 defense-in-depth 층 2다.
 * 프로토콜: stdin 으로 { tool_name, tool_input } JSON 수신. 차단 시
 *       hookSpecificOutput.permissionDecision=deny JSON 을 stdout 으로 반환.
 */

const fs = require('fs');

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (_e) {
    return '';
  }
}

function allow() {
  process.exit(0);
}

function deny(reason) {
  // exit code 2 + stderr = PreToolUse 차단 (모든 Claude Code 버전 지원, stderr가 모델에 전달)
  process.stderr.write(reason + '\n');
  process.exit(2);
}

let data = {};
try {
  data = JSON.parse(readStdin() || '{}');
} catch (_e) {
  allow(); // 파싱 실패 시 개입하지 않음 (다른 가드가 처리)
}

const toolName = String(data.tool_name || '');

// supabase MCP 도구가 아니면 무관 — 통과
if (!/^mcp__supabase__/.test(toolName)) {
  allow();
}

const input = data.tool_input || {};

// SQL 을 담을 법한 필드만 검사 (비-SQL 도구는 통과시켜 read/insert/update 보존)
const SQL_FIELDS = ['query', 'sql', 'statement', 'migration', 'command'];
const sqls = SQL_FIELDS.map((k) => input[k]).filter(
  (v) => typeof v === 'string' && v.length > 0,
);

if (sqls.length === 0) {
  allow();
}

// 차단 범위 (2026-07-21 확정):
//   A. 데이터 파괴   : delete, truncate
//   B. 객체/스키마   : drop, alter
//   C. 권한·보안     : grant, revoke
//   허용            : select, insert, update, create (초기 테이블 생성 위해 create 허용)
// 셋업 완료 후 완전 잠금하려면 아래 정규식에 |create 를 추가.
const BLOCK = /\b(delete|truncate|drop|alter|grant|revoke)\b/i;

// 문자열 리터럴·주석을 먼저 제거 → 키워드가 "SQL 키워드"로 등장할 때만 매칭.
// 이렇게 하면 (1) 데이터 값 안의 단어("삭제 회의" 등) 오탐 회피,
// (2) WITH t AS (...) DELETE ... 같은 CTE 우회 + MERGE ... THEN DELETE 도 탐지.
function stripLiteralsAndComments(sql) {
  // 단일 패스 알터네이션 필수 — 앞에서 시작한 구조가 먼저 소비된다 (SQL lexer 동형).
  // 여러 패스로 나누면 순서와 무관하게 우회가 생긴다 (2026-08-06 벡터 실측):
  //   주석 먼저 지우면: '... -- ' 문자열 안 -- 가 뒤의 DELETE 를 주석으로 오인 제거
  //   문자열 먼저 지우면: -- don't 주석 안 ' 가 뒤의 DELETE 를 문자열로 오인 제거
  return sql.replace(
    /\/\*[\s\S]*?\*\/|--[^\n]*|\$([A-Za-z0-9_]*)\$[\s\S]*?\$\1\$|'(?:''|[^'])*'/g,
    ' ', // 블록 주석 | 라인 주석 | $tag$ 달러 인용 | '...' 문자열 ('' 이스케이프 포함)
  );
}

for (const raw of sqls) {
  const cleaned = stripLiteralsAndComments(raw);
  const m = cleaned.match(BLOCK);
  if (m) {
    deny(
      `Supabase 파괴/권한 쿼리 차단(no-delete 가드): '${m[1].toLowerCase()}' 문이 감지되었습니다. ` +
        '허용: select·insert·update·create. 삭제·스키마 변경·권한 변경이 필요하면 사용자가 Supabase 대시보드에서 직접 수행하세요.',
    );
  }
}

allow();
