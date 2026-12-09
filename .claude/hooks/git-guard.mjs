#!/usr/bin/env node
// AirClass 하네스 — git 가드 (PreToolUse hook, Bash 명령 실행 직전) · Claude Code와 Codex 공용
// 팀 규칙을 어기는 명령을 실행 전에 막는다. 막히면 exit 2 + stderr로 이유를 Claude에게 전달한다.
//   1) .env 파일을 Bash로 읽거나 건드리는 명령 (cat .env 등)
//   2) git add . / -A / --all / -u, git commit -a  → 작업한 파일만 지정해야 함
//   3) .env를 add 하거나, .env가 스테이징된 상태에서 commit
//   4) main(master) 브랜치에서 commit
//   5) main으로 push, 강제 push(--force, -f, --force-with-lease)
// ※ 실수 방지용이다. 명령을 일부러 꼬아 쓰면(변수, 인코딩 등) 통과할 수 있어 완벽한 차단은 아니다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0); // 입력을 못 읽으면 막지 않음
}
const command = input.tool_input?.command;
if (typeof command !== 'string' || !command.trim()) process.exit(0);

const cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();

// Codex의 파일 수정(apply_patch): 패치에 적힌 파일 경로를 보고 보호 경로면 막음
//   (Claude Code는 같은 보호를 .claude/settings.json의 deny 규칙으로 처리)
// Windows 경로(server\.env)도 같은 규칙으로 보도록 \ → /
const norm = (s) => s.replace(/\\/g, '/');

if (input.tool_name === 'apply_patch') {
  const files = [...command.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)]
    .map((m) => norm((m[1] || m[2]).trim()));
  const blocked = files.filter((f) => /(^|\/)\.env$/.test(f) || /(^|\/)(docs|graphify-out)\//.test(f));
  if (blocked.length) {
    process.stderr.write(`[가드] 수정할 수 없는 파일이에요: ${blocked.join(', ')}\n  .env(API 키), docs/(디자인 기준 이미지), graphify-out/(코드 지도)은 AI가 수정하지 않아요.\n`);
    process.exit(2);
  }
  process.exit(0);
}
const PROTECTED = ['main', 'master'];

// 현재 브랜치 (git 저장소가 아니면 null)
function currentBranch() {
  const r = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// 스테이징된 파일 목록
function stagedFiles() {
  const r = spawnSync('git', ['diff', '--cached', '--name-only'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : [];
}

// '.env' 파일 자체인지 (.env.example 같은 파일은 허용)
const isEnvPath = (s) => /(^|\/)\.env$/.test(s.replace(/^["']|["']$/g, ''));

// powershell/pwsh -Command "...", cmd /c "..."로 감싼 명령은 안쪽도 꺼내서 같이 검사
const WRAPPED = /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*?\s-(?:c|command)\s+(?:"([^"]*)"|'([^']*)'|(.+))|\bcmd(?:\.exe)?\s+\/[ck]\s+(?:"([^"]*)"|(.+))/gi;
const unwrap = (cmd) => [cmd, ...[...cmd.matchAll(WRAPPED)].flatMap((m) => unwrap(m.slice(1).find((x) => x !== undefined)))];

// 첫 단어 정리: PowerShell 호출 연산자 &, 경로, .cmd/.exe/.bat/.ps1 확장자를 뗀다 (npm.cmd → npm)
const normHead = (s) => s.replace(/^&\s*/, '').replace(/^(?:"([^"]*)"|'([^']*)'|(\S+))/, (_, a, b, c) =>
  norm(a ?? b ?? c).split('/').pop().replace(/\.(cmd|exe|bat|ps1)$/i, '').toLowerCase());

// 명령을 &&, ||, ;, |, 줄바꿈 기준으로 나눠서 하나씩 검사
const segments = unwrap(command).flatMap((c) => c.split(/&&|\|\||;|\||\n/)).map((s) => s.trim()).filter(Boolean);
const problems = [];

for (const original of segments) {
  const raw = normHead(original);
  // 따옴표 안(커밋 메시지 등)은 검사에서 제외: git commit -m "fix -a 옵션" 같은 오탐 방지
  const seg = raw.replace(/"[^"]*"|'[^']*'/g, '""');

  // 1) .env를 Bash로 다루는 명령 (git 명령 여부와 상관없이)
  //    따옴표를 지우기 전 원래 명령으로 검사 (cat "server/.env" 차단).
  //    단 git commit은 메시지에 '.env'가 들어갈 수 있어 따옴표를 지운 버전으로 검사
  const envWords = (/^git\s+(?:-C\s+\S+\s+)?commit\b/.test(seg) ? seg : raw).split(/\s+/).map(norm);
  if (envWords.some(isEnvPath)) {
    problems.push(`'.env' 파일을 다루는 명령은 실행할 수 없어요: ${original}\n  .env에는 API 키가 있어요. 변수 형식은 server/.env.example을 보세요.`);
    continue;
  }

  // 2) npm audit fix: 의존성을 마음대로 올려서 빌드가 깨질 수 있음 (Claude는 settings.json에서도 막음)
  if (/^npm\s+audit\s+fix\b/.test(seg)) {
    problems.push(`'npm audit fix'는 실행할 수 없어요: ${original}\n  의존성 버전이 한꺼번에 바뀌어 빌드가 깨질 수 있어요. 필요하면 팀에 먼저 말해요.`);
    continue;
  }

  // 3) 패키지 설치: Codex에서는 막고 사람이 직접 실행 (Claude는 settings.json의 ask로 확인을 받음)
  //    Claude Code hook에는 CLAUDE_PROJECT_DIR가 있고, Codex에는 없음
  const isInstall = /^(npm\s+(install|i|add|uninstall)\b|npx\s+expo\s+install\b|pip3?\s+install\b|python3?\s+-m\s+pip\s+install\b)/.test(seg);
  if (isInstall && !process.env.CLAUDE_PROJECT_DIR) {
    problems.push(`패키지 설치·삭제는 AI가 실행하지 않아요: ${original}\n  필요한 이유를 설명하고, 사람이 확인한 뒤 직접 실행해요.`);
    continue;
  }

  // git 명령만 아래에서 검사 (git -C <경로> 형태도 처리)
  const m = seg.match(/^git\s+(?:-C\s+\S+\s+)?([\w-]+)\s*(.*)$/);
  if (!m) continue;
  const [, sub, rest] = m;
  const args = rest.split(/\s+/).filter(Boolean);

  // git clean: 추적하지 않는 파일(.env, 데이터셋 등)을 지워 버림
  if (sub === 'clean') {
    problems.push(`'git clean'은 실행할 수 없어요: ${original}\n  깃에 없는 파일(.env, 데이터셋 등)이 지워져요.`);
    continue;
  }

  if (sub === 'add') {
    // 2) 전체 add 금지
    if (args.some((a) => ['.', '-A', '--all', '-u', '--update', ':/', '*'].includes(a))) {
      problems.push(`'git ${sub} ${rest}'처럼 전체를 add 할 수 없어요. 작업한 폴더나 파일만 지정하세요. 예) git add web/src/pages/Alerts.jsx`);
    }
  }

  if (sub === 'commit') {
    // 2) commit -a / -am / --all 금지
    if (args.some((a) => a === '--all' || /^-[a-zA-Z]*a[a-zA-Z]*$/.test(a))) {
      problems.push(`'git commit -a'는 쓸 수 없어요. 'git add <파일>'로 지정한 뒤 커밋하세요.`);
    }
    // 4) main에서 커밋 금지
    const branch = currentBranch();
    if (branch && PROTECTED.includes(branch)) {
      problems.push(`지금 '${branch}' 브랜치예요. main에서는 커밋할 수 없어요.\n  새 브랜치를 먼저 만드세요: git switch -c feat/작업이름`);
    }
    // 3) .env가 스테이징된 상태로 커밋 금지
    const envStaged = stagedFiles().filter(isEnvPath);
    if (envStaged.length) {
      problems.push(`.env가 스테이징되어 있어요 (${envStaged.join(', ')}). 'git restore --staged <파일>'로 빼세요.`);
    }
  }

  if (sub === 'push') {
    // 5) 강제 push 금지
    if (args.some((a) => a === '-f' || a.startsWith('--force') || /^\+/.test(a))) {
      problems.push(`강제 push(--force, -f, +브랜치)는 쓸 수 없어요. 다른 사람의 작업이 지워질 수 있어요.`);
    }
    // 5) main으로 push 금지: 'origin main', 'HEAD:main', 인자 없이 main에서 push
    const targets = args.filter((a) => !a.startsWith('-'));
    const toProtected = targets.some((a) => PROTECTED.includes(a) || PROTECTED.some((p) => a.endsWith(`:${p}`)));
    const branch = currentBranch();
    const implicit = targets.length <= 1 && branch && PROTECTED.includes(branch);
    if (toProtected || implicit) {
      problems.push(`main으로는 push할 수 없어요. 작업 브랜치를 push한 뒤 GitHub에서 PR을 만드세요.`);
    }
  }
}

if (problems.length) {
  process.stderr.write(`[git 가드] 팀 규칙에 맞지 않아 실행하지 않았어요.\n\n- ${problems.join('\n- ')}\n`);
  process.exit(2);
}
process.exit(0);
