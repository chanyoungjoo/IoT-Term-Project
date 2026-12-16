# 🛡️ AirClass 하네스

팀원이 **AI로 작업하든 직접 작업하든 같은 규칙으로 작업하고, 규칙을 어기면 자동으로 걸리게** 만든 안전장치 묶음이에요.

## 한눈에 보기

```
[작업 중 · Claude Code / Codex]                      [PR · GitHub]                 [머지]
① 지침 → ② 권한 → ③ 수정 후 검사 → ④ git 가드 → ⑤ /self-review → ⑥ CI (필수 통과) → ⑧ 찬영 승인 → main → EC2
                                                                  ⑦ PR 템플릿
```

| # | 이름 | 파일 | 하는 일 | 적용 대상 |
|---|---|---|---|---|
| ① | 지침 | `CLAUDE.md`(루트·폴더별), `AGENTS.md` | AI가 작업 전에 자동으로 읽는 프로젝트 규칙 | Claude Code / 그 외 AI 도구 |
| ② | 권한 | `.claude/settings.json` | `.env` 읽기·수정, 강제 push, `npm audit fix` 금지. 패키지 설치·커밋·push는 확인 후 실행 | Claude Code |
| ③ | 수정 후 검사 | `.claude/hooks/check.mjs` | 파일을 고칠 때마다 자동 검사. 실패하면 AI가 스스로 고침 | Claude Code / **Codex** |
| ④ | git 가드 | `.claude/hooks/git-guard.mjs` | 규칙에 어긋나는 git 명령을 실행 전에 차단 (Codex에선 `.env`·`docs/`·`graphify-out/` 수정도 차단) | Claude Code / **Codex** |
| ⑤ | 로컬 리뷰 | `.claude/commands/self-review.md`, `verify.md` | `/self-review`, `/verify` 명령 | Claude Code |
| ⑥ | CI | `.github/workflows/ci.yml` | PR마다 웹·앱·서버·예측·센서 검사 | **모든 PR** |
| ⑦ | PR 템플릿 | `.github/pull_request_template.md` | PR 설명 양식과 체크리스트 자동 입력 | **모든 PR** |
| ⑧ | 승인 | `.github/CODEOWNERS` + `main` 보호 규칙 | @chanyoungjoo 승인이 있어야 머지 | **모든 PR** |

①~⑤는 Claude Code 기준이에요. **Codex는 `.codex/hooks.json`이 같은 스크립트(③·④)를 불러서** 검사와 git 가드가 똑같이 동작하고, ①은 `AGENTS.md`로 적용돼요. ②권한과 ⑤명령은 Claude Code 전용이에요. ⑥~⑧은 GitHub에서 **모든 PR에 강제**돼서, 어떤 도구를 쓰든 마지막에 한 번은 반드시 걸러져요.

---

## ③ 수정 후 검사 — 무엇을 검사하나

| 고친 파일 | 검사 |
|---|---|
| `web/`, `app/src/`, `shared/`의 JS | oxlint (error만 실패, warning은 통과) |
| `shared/`, `web/src/api*`의 JS | 위 + 자동 제어 규칙 테스트 (`npm test`) |
| `server/`의 JS | `node --check` 문법 검사 |
| `pm_predict/`, `sensor/`, `rule_engine/`의 Python | Python 문법 검사 |

실패하면 결과가 AI에게 전달되고, AI가 고친 뒤 다음 작업으로 넘어가요.

## ④ git 가드 — 무엇을 막나

| 막는 명령 | 대신 이렇게 |
|---|---|
| `main` 브랜치에서 `git commit` | `git switch -c feat/작업이름` 후 커밋 |
| `git add .` / `-A` / `--all` / `-u`, `git commit -a` | `git add web/src/pages/Alerts.jsx`처럼 파일 지정 |
| `.env`를 add 하거나, 스테이징된 채로 커밋 | `git restore --staged <파일>` |
| `git push origin main`, `HEAD:main`, `main`에서 그냥 `git push` | 작업 브랜치 push → PR |
| `git push --force` / `-f` | 강제 push 없이 새 커밋으로 해결 |
| `cat .env`처럼 Bash로 `.env`를 다루는 명령 | `.env.example` 참고 |

커밋 메시지 안의 글자(`git commit -m "..."`)는 검사하지 않아요.

## ⑤ 명령어

| 명령 | 언제 | 하는 일 |
|---|---|---|
| `/verify` | 작업을 끝내기 전 | CI와 같은 검사를 로컬에서 한 번에. `/verify quick`이면 앱 빌드 생략 |
| `/self-review` | PR 올리기 전 | 변경된 폴더만 검사 + 체크리스트 리뷰 → "꼭 고칠 것 / 고려할 것" + PR 설명 초안 |
| `/harness-test` | 하네스를 고친 뒤 | 검사 hook이 제대로 동작하는지 자가 점검 |

셀프 리뷰는 **코드를 짠 대화가 아닌 새 대화**에서 실행하는 게 좋아요. 같은 대화에서는 같은 착각을 그대로 갖고 있을 수 있어요.

## ⑥ CI — PR마다 실행

| 작업 이름 | 검사 | 시간 (대략) |
|---|---|---|
| `web` | `npm ci` → lint → 규칙 테스트 → 빌드 | 1분 |
| `app` | `npm ci` → `npm run build:web` | 2~4분 |
| `server` | `node --check` | 수십 초 |
| `python` | `pm_predict/`, `sensor/`, `rule_engine/`의 `py_compile` (폴더가 없으면 건너뜀) + Rule 엔진 테스트 | 수십 초 |
| `e2e` | 가짜 브라우저로 확인. **관리자 웹**: 로그인·잠금, 모든 화면, 시연 시나리오 전체, 수동 제어 / **사용자 앱**(웹 빌드): 로그인·잠금, 탭, 홈 시연 상태별 판정·창문 추천, 제어, AirChat 제안은 눌러야만 등록 | 4~6분 |

`e2e`가 실패하면 PR의 **Checks → 실패한 e2e → Summary** 아래 **Artifacts**에서 `e2e-report`를 내려받아요. 실패한 순간의 스크린샷과 클릭 기록이 들어 있어요.

결과는 PR 화면 아래 **Checks**에서 볼 수 있어요. 실패한 작업을 누르면 어느 단계에서 왜 실패했는지 나와요.

---

## ⑧ GitHub 설정 (저장소 주인이 1번만)

**CI가 한 번 이상 실행된 뒤에** 설정해야 검사 이름(`web`, `app`, `server`, `python`, `e2e`)을 고를 수 있어요. 그래서 하네스 PR을 먼저 머지하고 설정해요.

1. 저장소 **Settings → Branches → Add branch protection rule** (또는 **Add classic branch protection rule**)
2. **Branch name pattern**: `main`
3. 아래 항목을 켜요.

| 항목 | 설정 |
|---|---|
| **Require a pull request before merging** | ✅ |
| └ Require approvals | ✅ **1** |
| └ **Require review from Code Owners** | ✅ (CODEOWNERS의 @chanyoungjoo 승인 필수) |
| └ Dismiss stale pull request approvals when new commits are pushed | ✅ 권장 (승인 후 코드가 바뀌면 다시 승인) |
| **Require status checks to pass before merging** | ✅ |
| └ Require branches to be up to date before merging | ✅ 권장 |
| └ 검사 선택 | `web`, `app`, `server`, `python`, `e2e` 5개 검색해서 추가 |
| **Do not allow bypassing the above settings** | ❌ **끄기** (저장소 주인이 자기 PR을 머지할 수 있도록) |

4. **Create** (또는 Save changes)

**찬영이 올린 PR은?** GitHub에서는 자기 PR을 자기가 승인할 수 없어요. CI 통과를 확인한 뒤 머지 버튼 옆의 **"Merge without waiting for requirements to be met (bypass rules)"**를 체크하고 머지해요. 다른 팀원은 이 옵션이 없어서 승인이 꼭 필요해요.

> 저장소가 **비공개(private)**이고 무료 계정이면 보호 규칙이 적용되지 않아요. 지금처럼 공개 저장소면 무료로 쓸 수 있어요.

---

## Codex 연결 방식

- `.codex/hooks.json`이 Codex의 hook으로 `.claude/hooks/`의 스크립트를 그대로 불러요. 규칙은 한 곳에서만 관리해요.
  - `PreToolUse` `Bash` → `git-guard.mjs` (git 규칙)
  - `PreToolUse` `apply_patch` → `git-guard.mjs` (보호 파일 수정 차단)
  - `PostToolUse` `apply_patch` → `check.mjs` (수정 후 검사)
- 스크립트는 `tool_name`이 `apply_patch`면 패치 안의 `*** Add/Update File:` 경로를 읽어 Codex 입력도 처리해요. 막을 때는 둘 다 **exit 2 + stderr**를 써요.
- Codex에는 권한 설정(②)이 없어서, 가드가 `npm audit fix`, `git clean`, 패키지 설치를 대신 막아요. 설치는 사람이 직접 실행해요. (Claude Code에서는 설치 전에 확인을 물어봐요.)
- Codex는 프로젝트를 **신뢰**하고, `/hooks`에서 hook을 **신뢰**해야 실행해요. hook 내용이 바뀌면 다시 신뢰해야 해요.

## 하네스를 고칠 때

- 하네스 파일(`CLAUDE.md`, `AGENTS.md`, `.claude/`, `.codex/`, `.github/`)도 다른 코드처럼 **브랜치 → PR → 승인**으로 바꿔요.
- `.claude/settings.local.json`은 개인 설정이라 깃에 올라가지 않아요. 개인적으로 더 허용하고 싶은 명령은 여기에 넣어요.
- 지침(`CLAUDE.md`)은 **안내**이고, 실제로 막는 건 권한·hook·CI·보호 규칙이에요. 꼭 지켜야 하는 규칙은 지침에만 쓰지 말고 장치로도 막아요.
