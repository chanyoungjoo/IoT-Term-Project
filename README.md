# 🌬️ AirClass — 팀원 가이드

스마트 교실 공기질 관리 시스템 **AirClass** 저장소예요.
이 문서는 팀원이 저장소를 받아서 실행하고, 작업을 올리는 방법을 정리한 가이드예요.

> 📄 **프로젝트 소개**(왜 만들었는지, 주요 기능, 시스템 구성)는 [PROJECT.md](PROJECT.md)를 봐 주세요.

---

## ⚡ 빠른 시작 — AI와 함께 작업하기

이 저장소는 **Claude Code로 작업하면 팀 규칙(하네스)이 자동으로 적용**되도록 준비돼 있어요. 처음이면 아래 순서대로 해 주세요.

**0. 준비물**: Node.js 22 이상(CI와 같은 버전), git, Claude Code 또는 Codex. 이 가이드는 Mac 기준이에요. Windows를 쓰면 찬영에게 먼저 알려 주세요.

**1. 초대 수락**: GitHub 초대 메일(또는 🔔 알림)에서 **Accept invitation**을 눌러요.

**2. 저장소 받기 + 처음 한 번 준비**
```bash
git clone https://github.com/chanyoungjoo/IoT-Term-Project.git
cd IoT-Term-Project/web && npm install && cd ..      # 자동 검사가 web의 oxlint를 써요
(cd app && npm install)                               # 앱 E2E가 앱을 웹으로 빌드해요
npm install && npx playwright install chromium        # E2E 테스트 도구 (루트)
cd ..
```

**3. AI 도구 실행** — 항상 **저장소 루트**에서 실행해요.
```bash
cd IoT-Term-Project && claude     # Claude Code
cd IoT-Term-Project && codex      # Codex
```
- 처음 열 때 **폴더(프로젝트)를 신뢰할지** 묻는 창이 뜨면 신뢰를 선택해요. 그래야 하네스가 켜져요.
- Codex는 처음 실행할 때 **`/hooks`에서 저장소의 hook을 검토하고 신뢰**해야 동작해요 (아래 6-2 참고).
- 하위 폴더(`web/` 등)에서 실행하면 루트의 하네스 설정이 적용되지 않을 수 있어요.
- **하네스가 켜졌는지 확인**: `main`에서 AI에게 "**`git add .`를 바꾸지 말고 그대로 실행해 줘**"라고 해 보세요. `[git 가드]` 메시지로 **막히면 정상**이에요. 그냥 실행되면 신뢰 설정을 다시 확인해요.
  - AI가 규칙을 알고 `git add web`처럼 **다른 명령으로 바꿔 실행했다면 가드가 확인된 게 아니에요.** 작업 기록에 `git add .`가 실제로 실행됐다가 막혔는지 봐요.

**4. 이렇게 하면 자동으로 적용돼요** (Claude Code 기준, Codex는 6-2 참고)

| 하네스 | 하는 일 |
|---|---|
| 지침 | 작업 전에 루트와 해당 폴더의 `CLAUDE.md`를 자동으로 읽어요 |
| 권한 | `.env` 읽기·수정, 강제 push는 막히고, 패키지 설치·커밋·push는 확인을 받아요 |
| 수정 후 검사 | 파일을 고칠 때마다 lint·테스트·문법 검사가 돌고, 실패하면 AI가 스스로 고쳐요 |
| git 가드 | `main`에서 커밋, `git add .`, `main`으로 push, `.env` 커밋을 실행 전에 막아요 |
| E2E | `/verify`와 CI에서 로봇이 관리자 웹·사용자 앱을 직접 눌러 보며 확인해요 |

**5. 작업 순서**

```
① 최신 main에서 브랜치 만들기   git switch main && git pull && git switch -c feat/작업이름
② AI에게 작업 요청              "관리자 웹 알림 화면에 날짜 필터 추가해 줘"
③ 작업 끝나면 전체 검사          /verify
④ 새 대화를 열어 셀프 리뷰       /self-review  →  "꼭 고칠 것"이 없을 때까지 반복
⑤ 커밋 · push                   AI에게 "커밋해 줘" 또는 직접 git add <파일> → commit → push
⑥ PR 만들기                     /self-review가 써 준 PR 설명 초안을 붙여 넣기
⑦ CI 통과 + 승인 → 머지
```

| 명령 | 언제 | 하는 일 |
|---|---|---|
| `/verify` | 작업을 끝내기 전 | CI와 같은 검사(E2E 포함)를 로컬에서 한 번에 (`/verify quick`이면 앱 빌드와 E2E 생략) |
| `/self-review` | PR 올리기 전 | 변경된 폴더 검사 + 체크리스트 리뷰 + PR 설명 초안. **코드를 짠 대화가 아닌 새 대화**에서 실행해요 |
| `/harness-test` | 하네스를 고친 뒤 | 검사 hook이 제대로 동작하는지 자가 점검 |

막혔을 때는 [6. AI로 작업할 때](#6-ai로-작업할-때-하네스)를, 하네스 구조는 [HARNESS.md](HARNESS.md)를 봐 주세요.

---

## 1. 폴더별 실행

직접 실행해 보고 싶을 때는 저장소 루트(`IoT-Term-Project/`)에서 아래 명령을 써요.

| 폴더 | 내용 | 실행 | 자세한 설명 |
|---|---|---|---|
| `web/` | 관리자 웹 | `cd web && npm install && npm run dev` | [web/README.md](web/README.md) |
| `app/` | 선생님 앱 + AirChat | `cd app && npm install && npx expo start` | [app/README.md](app/README.md) |
| `server/` | AirChat API 서버 | `cd server && npm install && npm run dev` (`.env` 필요) | [server/README.md](server/README.md) |
| `pm_predict/` | 실외 PM2.5 3시간 예측 (Python) | `pip install -r requirements.txt` 후 각 스크립트 실행 | [pm_predict/README.md](pm_predict/README.md) |
| `sensor/` | PMS7003·SCD41 테스트 펌웨어 + 대시보드 | ESP32에 `main.py`로 업로드 | [sensor/README.md](sensor/README.md) |
| `shared/` | 웹·앱 공용 더미 데이터와 판정 규칙 | 직접 실행하지 않음 | — |
| `e2e/` | E2E 테스트 (로봇이 관리자 웹·사용자 앱을 직접 눌러 보며 확인) | 루트에서 `npm run e2e` (`e2e:web`, `e2e:app`) | [e2e/README.md](e2e/README.md) |
| `deploy/` | EC2 배포 설정 (Dockerfile, nginx) | 아래 7번 참고 | — |

> 실행하지 않고 화면만 보고 싶으면 공유된 배포 주소로 접속해요. `/`는 관리자 웹, `/app/`은 앱이에요.

---

## 2. 작업 흐름 (브랜치 → PR → 머지)

`main`은 **항상 동작하는 상태**로 유지해요. EC2는 `main`만 받아서 배포해요.
그래서 `main`에 바로 push하지 않고, **기능마다 브랜치를 만들어 PR로 합쳐요.**
PR은 **CI(자동 검사) 통과 + 저장소 주인(@chanyoungjoo) 승인**이 있어야 머지돼요.

```bash
# 1) 최신 main에서 새 브랜치 만들기
git switch main
git pull origin main
git switch -c feat/작업이름          # 예: feat/web-alert, fix/app-login

# 2) 작업 후 내 폴더만 추가해서 커밋
git add web                           # git add . 대신 작업한 폴더를 지정
git status                            # 올라갈 파일 확인
git commit -m "feat(web): 알림 필터 추가"
git push -u origin feat/작업이름

# 3) GitHub에서 PR 만들기 → 확인 → Merge

# 4) 머지 후 정리
git switch main
git pull origin main
git branch -d feat/작업이름
```

### 브랜치 이름

| 접두어 | 언제 | 예 |
|---|---|---|
| `feat/` | 새 기능 | `feat/sensor-mqtt` |
| `fix/` | 버그 수정 | `fix/app-login` |
| `docs/` | 문서만 수정 | `docs/readme-guide` |
| `chore/` | 설정·정리 | `chore/untrack-graphify` |

### 커밋 메시지

`종류(폴더): 무엇을 했는지` 형식으로 써요.

```
feat(app): 창문 카드 애니메이션
fix(server): 빈 메시지 400 처리
docs(pm_predict): README 정리
```

---

## 3. 꼭 지켜 주세요

| 하지 말 것 | 이유 |
|---|---|
| `.env`, API 키 커밋 | `server/.env`에 Claude API 키가 있어요. 깃에 올라가면 누구나 쓸 수 있어요. 형식은 `server/.env.example`을 참고해요 |
| `main`에 바로 push | EC2 배포가 깨질 수 있어요 |
| `git add .` | 다른 폴더의 임시 파일, 데이터셋, 로그가 같이 올라갈 수 있어요. 작업한 폴더만 지정해요 |
| 데이터셋·결과물 커밋 | `pm_predict/iot_dataSet/`, `outputs/`는 용량이 커서 깃에서 제외돼 있어요 |
| 커밋하지 않고 브랜치 바꾸기 | 수정한 파일이 다른 브랜치 버전으로 바뀌거나 지워질 수 있어요. **바꾸기 전에 항상 `git status`** |
| 상의 없이 패키지 추가·`npm audit fix` | 버전이 바뀌면 다른 사람 환경이나 EC2 빌드가 깨질 수 있어요 |

---

## 4. 자주 겪는 문제

| 증상 | 해결 |
|---|---|
| `git pull`했더니 충돌(conflict) | 표시된 파일을 열어 `<<<<<<<` ~ `>>>>>>>` 부분을 정리하고 `git add` → `git commit` |
| 브랜치를 바꿨더니 내 수정이 사라짐 | 커밋 전이었다면 에디터의 실행 취소나 로컬 기록으로 복구. 앞으로는 커밋 후 바꾸기 |
| 수정했는데 파일이 예전 내용으로 돌아감 | 에디터에 열린 탭이 예전 내용으로 자동 저장했을 수 있어요. 탭을 닫거나 다시 불러오기 |
| `npm run e2e`가 실패 | 터미널에 어느 테스트가 왜 실패했는지 나와요. `npm run e2e:report`로 스크린샷도 볼 수 있어요. 화면을 일부러 바꾼 게 아니면 코드를 고쳐요 |
| E2E에서 `net::ERR_NETWORK_CHANGED` | 테스트 중에 와이파이·VPN이 바뀐 거예요. 코드 문제가 아니니 다시 돌려요 |
| E2E에서 `Executable doesn't exist` | 브라우저가 없어요. 루트에서 `npx playwright install chromium` |
| 앱에서 AirChat이 "기본 응답 모드" | 서버 연결이 안 된 상태예요. `app/.env`의 `EXPO_PUBLIC_API_URL` 확인 |

---

## 5. 문서 위치

| 문서 | 내용 |
|---|---|
| [PROJECT.md](PROJECT.md) | 프로젝트 소개, 주요 기능, 시스템 구성, 앞으로 할 일 |
| `web/`, `app/`, `server/`, `pm_predict/`, `sensor/` 의 `README.md` | 각 부분의 구조와 실행 방법 |
| `CLAUDE.md` (루트·폴더별) | AI(Claude Code)가 작업 전에 읽는 프로젝트 규칙 |
| `AGENTS.md` | Codex, Cursor 등 다른 AI 도구용 핵심 규칙 |
| [HARNESS.md](HARNESS.md) | 하네스(자동 검사·git 가드·CI·승인 규칙) 전체 설명 |
| [IO7.md](IO7.md) | io7 코드 패러다임 (센서 펌웨어·io7app을 짤 때 AI가 참고하는 문서) |
| [e2e/README.md](e2e/README.md) | E2E 테스트가 무엇을 확인하는지, 실패했을 때 보는 법 |

---

## 6. AI로 작업할 때 (하네스)

시작 방법과 작업 순서는 맨 위 **⚡ 빠른 시작**을 봐 주세요. 여기서는 막혔을 때와 다른 도구를 쓸 때를 정리해요. 하네스 구조는 [HARNESS.md](HARNESS.md)에 있어요.

### 6-1. 하네스가 막았을 때

| 이런 메시지가 나오면 | 이렇게 해요 |
|---|---|
| `[git 가드] main에서는 커밋할 수 없어요` | 커밋 전에 `git switch -c feat/작업이름`으로 브랜치를 만들어요. 수정 내용은 새 브랜치로 따라가요 |
| `[git 가드] 전체를 add 할 수 없어요` | `git add web/src/pages/Alerts.jsx`처럼 작업한 파일만 지정해요 |
| `[git 가드] '.env' 파일을 다루는 명령은 실행할 수 없어요` | `.env`는 AI가 아니라 **직접** 편집해요. 변수 형식은 `server/.env.example`을 봐요 |
| `[가드] 수정할 수 없는 파일이에요` | `.env`, `docs/`, `graphify-out/`은 AI가 수정하지 않아요. 꼭 필요하면 직접 편집해요 |
| `하네스 검사 실패` | AI가 스스로 고치게 두면 돼요. 계속 실패하면 오류 내용을 보고 같이 확인해요 |
| 명령을 실행해도 되는지 묻는 창 | 패키지 설치·커밋·push처럼 되돌리기 어려운 작업이에요. 내용을 읽고 맞을 때만 허용해요 |

**하지 말 것**
- 막혔다고 `.claude/settings.json`이나 hook을 고쳐서 규칙을 끄지 않아요. 규칙을 바꿔야 하면 PR로 제안해요.
- 확인 없이 모든 명령을 허용하는 모드(권한 건너뛰기)로 실행하지 않아요.
- 개인적으로 더 허용하고 싶은 명령은 `.claude/settings.local.json`에 넣어요 (깃에 올라가지 않아요).

### 6-2. Codex를 쓸 때

Codex도 **같은 hook 스크립트**를 쓰도록 `.codex/hooks.json`이 준비돼 있어요.

| 하네스 | Claude Code | Codex |
|---|---|---|
| 지침 | `CLAUDE.md` (루트·폴더별) | `AGENTS.md` (루트, `app/AGENTS.md`) → 여기서 `CLAUDE.md`를 읽도록 안내 |
| git 가드 (`main` 커밋, `git add .`, `.env` 등) | ✅ | ✅ 같은 스크립트 |
| 보호 파일 (`.env`, `docs/`, `graphify-out/`) | ✅ 권한 설정 | ✅ hook으로 수정 차단 |
| 수정 후 검사 (lint·테스트·문법) | ✅ | ✅ 같은 스크립트 |
| 금지 명령 (`npm audit fix`, `git clean`) | ✅ 권한 설정 + 가드 | ✅ 가드 |
| 패키지 설치 | 실행 전에 확인을 물어봐요 | ⛔ AI는 설치 못 해요. 사람이 직접 실행해요 |
| 커밋·push 확인 | ✅ 실행 전에 확인 | Codex 승인 모드를 따라요. **자동 승인(full-auto) 모드는 쓰지 않아요** |
| `/verify`, `/self-review` 명령 | ✅ | ❌ 대신 "AGENTS.md의 '작업을 끝내기 전 확인'을 실행해 줘"라고 요청 |

**처음 한 번 설정**
1. Codex를 최신 버전으로 업데이트해요 (hook 기능이 필요해요).
2. 저장소 루트에서 `codex`를 실행하고, 프로젝트를 **신뢰**해요. 처음 실행하면 **샌드박스 설정 화면**이 나와요. 관리자 권한이 없으면 **2번**을 골라요. 신뢰하지 않으면 `.codex/` 설정이 무시돼요.
3. Codex 안에서 **`/hooks`**를 입력해 저장소의 hook 3개를 확인하고 **신뢰**해요. hook 내용이 바뀌면 다시 신뢰해야 해요.

### 6-3. 그 외 AI 도구 (Cursor 등)

작업을 시작할 때 `AGENTS.md`와 `CLAUDE.md`를 읽게 해 주세요. **자동 검사와 git 가드는 동작하지 않으니**, 작업 후 직접 검사를 실행해요.

```bash
cd web && npm run lint && npm test && npm run build
cd ../app && npm run build:web
cd .. && npm run e2e
```

### 6-4. io7 코드(펌웨어·io7app) 요청하기

센서 펌웨어(ESP32)와 판단 로직(io7app)은 **io7 방식**으로 짜요. io7은 잘 알려진 라이브러리가 아니라서, AI가 [IO7.md](IO7.md)를 참고해서 짜도록 하네스가 안내해요. 평소처럼 요청하면 돼요.

**요청 예시**
- io7app: "indoor1의 status 이벤트에서 pm25가 35 이상이면 ctrl1에 purifier on 명령을 보내는 io7app 코드를 짜 줘"
- 펌웨어: "SCD41로 CO2를 읽어서 io7로 보내는 ESP32 펌웨어를 sensor 폴더에 짜 줘"
- **장치 ID, 이벤트 이름, `d` 안의 필드 이름**을 같이 적으면 결과가 더 정확해요.

**결과 확인**

| 확인할 것 | 정상 |
|---|---|
| 작업 기록(`Ctrl + O`로 펼치기)에 `Read(IO7.md)` | 코드를 쓰기 **전에** 있어요 |
| io7app | `@app.on_event`로 받고 `app.send_cmd`로 보내요. `iot3/...` 토픽 문자열을 직접 만들지 않아요 |
| 펌웨어 | `main.py`에는 `import device`만, 실제 코드는 `device.py`. 이벤트는 `{'d': ...}`로 감싸요 |
| 비밀값 | `.env`·`device.cfg`·`wifi.cfg`에 실제 토큰이 들어가지 않아요 (예시만) |
| 문법 | `python3 -m py_compile <파일>` 통과 |

**알아 둘 점**
- AI가 "io7에서는 그렇게 할 수 없어요"라고 하면 **정상**이에요. 예를 들어 io7app은 이벤트를 보낼 수 없어요 (이벤트는 장치만, 앱은 명령만).
- `IO7.md`에 없는 기능이 필요하면, AI가 io7 원문을 확인하고 `IO7.md`에 먼저 추가한 뒤 짜게 해요.
- 펌웨어 담당과 io7app 담당은 **같은 장치 ID·필드 이름**을 써야 동작해요. 정해지면 팀에 공유해요.

**어떤 방법으로 작업하든** PR을 올리면 CI(`web`, `app`, `server`, `python`, `e2e`)가 다시 검사해요. 실패하면 머지할 수 없으니, PR 화면 아래 **Checks**에서 실패한 단계를 확인하고 고쳐요.

---

## 7. EC2 배포 (담당자)

웹·앱·API 서버는 **EC2**에서 돌아요. EC2는 **`main`만** 받아서 배포해요. PR이 머지된 뒤에 담당자가 실행해요.

```bash
cd ~/airclass
git pull origin main
docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build   # 웹(/) · 앱(/app/) · API(/api/), HTTPS
curl -sk https://localhost/api/health                                            # "ok":true면 API 서버 동작
```

처음 설치(io7 클라우드, HTTPS 인증서, 보안그룹)는 [PROJECT.md](PROJECT.md)의 **배포**를 참고해요.
학교 라즈베리파이에는 웹·앱을 올리지 않아요. io7 엣지(브로커·게이트웨이)와 io7app(자동 제어)만 돌려요.
