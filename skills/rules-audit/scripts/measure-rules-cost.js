#!/usr/bin/env node
// rules-audit: 규칙 파일 상시/조건부 분류 + 추정 토큰 비용 측정 (읽기 전용)
// 사용법: node measure-rules-cost.js [프로젝트경로]
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const EST = (words) => Math.round(words * 1.3);

function scanDir(root, label) {
  const rows = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.md')) continue;
      const text = fs.readFileSync(p, 'utf8');
      const hasPaths = text.startsWith('---') && /^---\s*[\s\S]*?\bpaths\s*:/.test(text.slice(0, 400));
      const words = (text.match(/\S+/g) || []).length;
      rows.push({ label, file: path.relative(root, p), always: !hasPaths, tokens: EST(words) });
    }
  };
  walk(root);
  return rows;
}

const globalRules = path.join(os.homedir(), '.claude', 'rules');
let rows = scanDir(globalRules, 'global');

const projArg = process.argv[2];
if (projArg) {
  const projRules = path.join(path.resolve(projArg), '.claude', 'rules');
  if (fs.existsSync(projRules)) rows = rows.concat(scanDir(projRules, 'project'));
  else console.error(`(프로젝트 규칙 없음: ${projRules})`);
}

rows.sort((a, b) => Number(b.always) - Number(a.always) || b.tokens - a.tokens);

let alwaysTotal = 0, condTotal = 0;
console.log('구분\t로드\t토큰(추정)\t파일');
for (const r of rows) {
  if (r.always) alwaysTotal += r.tokens; else condTotal += r.tokens;
  console.log(`${r.label}\t${r.always ? '상시' : '조건부'}\t${r.tokens}\t${r.file}`);
}
console.log('---');
console.log(`상시 로드 합계: ~${alwaysTotal} 토큰 (${rows.filter(r => r.always).length}개 파일) — 매 세션 고정 비용`);
console.log(`조건부 합계:   ~${condTotal} 토큰 (${rows.filter(r => !r.always).length}개 파일) — paths 매칭 시만`);
console.log('절감 후보 = 상시 로드 상위 파일 중 현재 프로젝트 작업과 접점 없는 것 (SKILL.md Workflow 3 참조)');
