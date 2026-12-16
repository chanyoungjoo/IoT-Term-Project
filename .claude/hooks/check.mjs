#!/usr/bin/env node
// AirClass 하네스 — 파일 수정 직후 자동 검사 (PostToolUse hook) · Claude Code와 Codex 공용
// - Claude가 Edit/Write로 파일을 고치면 실행된다.
// - web/, app/src/, shared/ 의 JS → oxlint로 린트 (웹의 oxlint와 설정을 같이 씀)
// - shared/ 또는 web/src/api* 의 JS → 자동 제어 규칙 테스트(npm test)까지 실행
// - server/ 의 JS → node --check 문법 검사
// - pm_predict/, sensor/, rule_engine/ 의 Python → py_compile 문법 검사
// - 실패하면 exit 2 + stderr로 결과를 보내서, Claude가 보고 스스로 고치게 한다.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// 1) hook 입력(JSON)에서 수정된 파일 경로 꺼내기
let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0); // 입력을 못 읽으면 작업을 막지 않고 통과
}
// 수정된 파일 목록
//   Claude Code: tool_input.file_path (파일 1개)
//   Codex: apply_patch의 tool_input.command 안 '*** Add/Update File: 경로' (여러 개 가능)
const patch = input.tool_name === 'apply_patch' ? String(input.tool_input?.command || '') : '';
const files = input.tool_input?.file_path
  ? [input.tool_input.file_path]
  : [...patch.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$|^\*\*\* Move to: (.+)$/gm)].map((m) => (m[1] || m[2]).trim());
if (!files.length) process.exit(0);

// 프로젝트 루트: Claude Code는 CLAUDE_PROJECT_DIR, Codex는 git 루트
const baseCwd = input.cwd || process.cwd();
const gitRoot = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: baseCwd, encoding: 'utf8' });
const root = process.env.CLAUDE_PROJECT_DIR || (gitRoot.status === 0 ? gitRoot.stdout.trim() : baseCwd);

const webDir = path.join(root, 'web');
const failures = [];
const run = (cmd, args, cwd = root, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', ...opts });
const output = (r) => ((r.stdout || '') + (r.stderr || '')).trim();
let ranRuleTest = false;

for (const filePath of files) {
  const abs = path.resolve(baseCwd, filePath);
  const rel = path.relative(root, abs).split(path.sep).join('/');

  // 2) 검사 대상이 아니면 건너뜀 (프로젝트 밖, node_modules, 가상환경)
  if (rel.startsWith('..') || /(^|\/)(node_modules|\.venv|venv)\//.test(rel)) continue;

  const isJs = /\.(js|jsx|mjs)$/.test(rel);
  const isPy = /\.py$/.test(rel);

  // 3) 웹·앱·shared JS: oxlint
  if (isJs && (rel.startsWith('web/') || rel.startsWith('app/src/') || rel.startsWith('shared/'))) {
    // .bin/oxlint는 Windows에서 .cmd라 셸 없이 못 돌림 → node 스크립트를 node로 직접 실행
    const oxlint = path.join(webDir, 'node_modules', 'oxlint', 'bin', 'oxlint');
    if (existsSync(oxlint)) {
      const r = run(process.execPath, [oxlint, '-c', path.join(webDir, '.oxlintrc.json'), abs], webDir);
      // oxlint는 error가 있을 때만 0이 아닌 코드로 끝난다 (warning은 통과)
      if (r.error) process.stderr.write(`[하네스] oxlint를 실행하지 못해 린트를 건너뜀: ${r.error.message}\n`);
      else if (r.status !== 0) failures.push(`[oxlint] ${rel}\n${output(r)}`);
    } else {
      process.stderr.write('[하네스] web/node_modules에 oxlint가 없어 린트를 건너뜀 (cd web && npm install)\n');
    }

    // 판정·제어 로직(shared/) 또는 데이터 접근(web/src/api*)을 건드렸을 때만 규칙 테스트
    if ((rel.startsWith('shared/') || rel.startsWith('web/src/api')) && !ranRuleTest) {
      ranRuleTest = true;
      // Windows의 npm은 npm.cmd라 셸이 필요함 (다른 OS는 셸 없이 실행)
      const r = run('npm', ['test', '--silent'], webDir, { shell: process.platform === 'win32' });
      if (r.error) process.stderr.write(`[하네스] npm을 실행하지 못해 규칙 테스트를 건너뜀: ${r.error.message}\n`);
      else if (r.status !== 0) failures.push(`[npm test] 자동 제어 규칙 테스트 실패\n${output(r)}`);
    }
  }

  // 4) 서버 JS: 문법 검사
  if (isJs && rel.startsWith('server/') && existsSync(abs)) {
    const r = run(process.execPath, ['--check', abs]);
    if (r.status !== 0) failures.push(`[node --check] ${rel}\n${output(r)}`);
  }

  // 5) 예측·센서 Python: 문법 검사 (python3 → python 순서로 시도)
  if (isPy && (rel.startsWith('pm_predict/') || rel.startsWith('sensor/') || rel.startsWith('rule_engine/')) && existsSync(abs)) {
    // ast.parse로 문법만 확인 (py_compile과 달리 __pycache__를 만들지 않음)
    const code = 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf-8").read(), sys.argv[1])';
    let r = run('python3', ['-c', code, abs]);
    if (r.error) r = run('python', ['-c', code, abs]);
    if (r.error) {
      process.stderr.write('[하네스] python을 찾지 못해 문법 검사를 건너뜀\n');
    } else if (r.status !== 0) {
      failures.push(`[Python 문법] ${rel}\n${output(r)}`);
    }
  }

} // for files

// 6) 결과 전달: 실패 시 exit 2 → stderr 내용이 Claude에게 전달됨
if (failures.length) {
  process.stderr.write(`하네스 검사 실패. 아래 문제를 고친 뒤 다시 확인하세요.\n\n${failures.join('\n\n')}\n`);
  process.exit(2);
}
process.exit(0);
