# AirClass — 스마트 교실 공기질 관리 시스템 (팀 공통 지침)

학교 교실의 공기질(PM2.5, CO₂, 온습도)과 실외 미세먼지를 함께 보고,
공기청정기를 자동으로 제어하고, 창문 열기·닫기를 추천해 사람이 원탭으로 실행하게 하는 IoT 시스템이다.
웹·앱은 더미 데이터(`shared/dummyData.js`)와 라이브 데이터(API 서버의 `/api/live`)를 전환해서 쓴다 (아래 "데이터 모드"). 센서 펌웨어·io7app·실외 PM2.5 예측은 따로 진행 중이다.
텀프로젝트 실제 구현은 **미니어처 교실 1개**(실내·실외 공간 분리)에 연결한다. IoT 플랫폼은 **io7**을 쓴다.

- **학교 라즈베리파이 = io7 엣지:** 장치(ESP32)가 붙는 로컬 브로커, EC2로 올려 주는 게이트웨이, io7app 자동 제어. 인터넷이 끊겨도 자동 제어는 여기서 계속 돈다. 웹·앱은 올리지 않는다. 새 장치는 라파에 붙이면 EC2에 자동 등록된다 (관리 웹에 직접 등록하지 않는다, `MQTT.md` 9-1번).
- **EC2 = io7 클라우드 + 웹·앱·API 서버:** io7 클라우드 브로커(장치 등록), nginx(관리자 웹·앱 웹 빌드, HTTPS), AirClass API 서버(`/api/*`, 예약·제어 이력·알림·센서 추이는 SQLite). 공개 주소는 No-IP 도메인.
- 장치 ID·토픽·필드 이름과 서버 매핑은 **`MQTT.md`**를 따른다.

이 파일은 **팀 전체 공통 규칙**이다. 폴더별 세부 규칙은 각 폴더의 `CLAUDE.md`에 있다 (`web/`, `app/`, `server/`, `pm_predict/`, `sensor/`, `rule_engine/`).
하네스 전체 설명은 `HARNESS.md`에, io7 코드 패러다임(펌웨어·io7app)은 `IO7.md`에, MQTT 장치·토픽·메시지 약속은 `MQTT.md`에 있다.

## 폴더 구조

```
airclass/
├── CLAUDE.md · AGENTS.md · HARNESS.md   # AI 작업 지침과 하네스 설명
├── IO7.md          # io7 코드 패러다임 참고용 (메시지 약속, IO7FuPython·io7app 패턴, 원문 링크)
├── MQTT.md         # MQTT 장치·토픽·필드 약속, 서버 매핑 (펌웨어·io7app·서버 공통)
├── .claude/        # Claude Code 하네스: 권한, 자동 검사 hook, /verify · /self-review 명령
├── .github/        # CI(ci.yml), PR 템플릿, CODEOWNERS
├── docs/           # 디자인 기준 이미지 (수정 금지)
├── shared/         # 웹·앱 공용: dummyData.js(더미 데이터), rules.js(판정·자동 제어·창문 추천)
├── web/            # 관리자 웹 (React + Vite)
├── app/            # 사용자 앱 (Expo / React Native, expo-router) + AirChat 화면
├── server/         # AirClass API 서버 (Node http): AirChat, 공공 API(실외), 라이브 데이터
├── e2e/            # E2E 테스트 (Playwright): 관리자 웹 + 사용자 앱(웹 빌드). 루트 package.json으로 실행
├── pm_predict/     # 실외 PM2.5 3시간 예측 (Python, pandas · scikit-learn)
├── sensor/         # 센서 펌웨어 (ESP32 MicroPython: PMS7003 · SCD41) + 테스트 대시보드
├── rule_engine/    # Rule 엔진: 공기청정기 자동 제어 (Python io7app, 학교 라파에서 실행)
└── deploy/         # EC2 배포 (Dockerfile, nginx 설정: HTTP·HTTPS)
```

- 데이터와 판정 로직은 **반드시 `shared/`에서 import** 한다. 웹·앱에 숫자(35, 1000 등)나 규칙을 하드코딩하지 않는다.
- 웹·앱의 데이터 접근은 `web/src/api.js`, `app/src/api.js` 한 파일만 거친다. 더미/라이브 모드 전환도 이 파일에서만 한다 (아래 "데이터 모드").

## io7 (IoT 플랫폼)

센서 펌웨어(IO7FuPython)와 판단 로직(io7app) 코드는 **`IO7.md`의 패턴을 참고해서** 짠다. io7은 널리 알려진 라이브러리가 아니라서 함수 이름을 추측하지 않고, `IO7.md`에 없는 기능은 거기 적힌 원문(기준 버전)을 확인한다.

## 데이터 모드 (더미 / 라이브)

웹·앱은 두 가지 모드로 동작한다. 실제 값과 더미 값이 한 화면에 섞이지 않게 하는 것이 목적이다.

| | 더미 모드 (기본값) | 라이브 모드 |
|---|---|---|
| 쓰는 곳 | E2E·CI, 센서 없이 화면 개발, 발표용 확장 화면 | EC2 배포, 미니어처 시연·하드웨어 테스트 |
| 데이터 | `shared/dummyData.js` + 시나리오 | API 서버(`/api/…`)의 실제 값만 (공공 API + MQTT 장치) |
| 교실 | 여러 교실 | 실제 연결 교실 1개만 |

- **화면의 전환 버튼**으로 바꾼다: 관리자 웹은 왼쪽 메뉴 아래 '데이터', 사용자 앱은 '설정' 탭의 '데이터' (`시연 데이터` = 더미, `실제 센서` = 라이브). 브라우저는 마지막 선택을 기억한다.
- 처음 값은 환경변수로 정한다 (웹 `VITE_DATA_MODE`, 앱 `EXPO_PUBLIC_DATA_MODE`, 값 `dummy` | `live`). 값이 없으면 **더미 모드**다. EC2 배포처럼 실제 센서가 기본이어야 하면 `live`로 빌드한다.
- 화면 코드는 환경변수를 직접 읽지 않는다. `api.js`가 내보내는 `useDataMode()`, `setDataMode()`, `useLive()`로만 분기한다.
- 라이브 데이터는 API 서버(EC2)의 `GET /api/live`에서 1초마다 받아 온다. 장치 값이 어떤 필드로 들어오는지는 `MQTT.md` 7번 매핑을 따른다. 응답 형태(약속)와 판정·수신 시각 계산은 `shared/live.js` 한 곳에 있다.
- 라이브 모드의 메뉴·탭은 더미 모드와 같다. 실제 값이 있는 화면(현황·모니터링·장치 상태·설정)은 받은 값만 보여 주고, 아직 연결되지 않은 기능은 **더미 대신 안내 문구나 잠긴 버튼**으로 보여 준다. 실제 데이터(명령·DB)를 연결할 때 하나씩 연다.
- 라이브 모드의 추이·제어 이력·알림은 서버가 MQTT로 받은 값을 SQLite에 저장한 것이다 (`GET /api/trend`·`/api/history`, 7일 보관). 아직 쌓인 기록이 없으면 안내 문구를 보여 준다.
- 라이브 모드의 장치 조작은 `shared/control.js` → `POST /api/control`로 보낸다. 장치가 상태를 보고한 뒤에만 성공으로 보여 준다. 비밀번호는 없다 (팀만 쓰는 시연용). **주소를 아는 누구나 조작할 수 있으므로** 팀 밖에 공개하려면 서버 로그인을 먼저 붙인다.
- 라이브 모드의 AirChat 예약(한 번)과 반복 규칙(매일·평일 HH:MM)은 서버가 SQLite에 저장하고 실행한다 (`server/src/automation.js`, `POST /api/automation`). 사람이 시각을 정해 등록한 것만 자동으로 실행하고, 창문도 포함한다. 시간표·센서 값을 조건으로 하는 규칙은 만들지 않는다.
- 실행 우선순위: ① 안전(실내 PM2.5 35 이상이면 청정기 끄지 않음, 실외 나쁨·모름이면 창문 열지 않음, 끊긴 장치 건너뜀) ② 10분 안에 사람이 버튼으로 조작한 장치(반복 규칙이 건너뜀) ③ 예약·반복 규칙 ④ 라파 Rule 엔진. 서버 명령은 `by: "user"`라 라파는 10분 동안 자동 제어를 멈추고, 그 뒤에는 다시 판단한다 (켜기 규칙도 10분 뒤 절전으로 꺼질 수 있음).
- **라이브 모드에서는 절대 더미 값으로 대체하지 않는다.** 값이 없거나 끊기면 "데이터 없음 · 마지막 수신 n분 전"처럼 표시한다.
- 예외는 시연용 **가상 센서** 하나다 (`MQTT.md` 8-1번). 사람이 웹 '장치 제어'나 앱 '설정'에서 켰을 때만 라파가 센서 대신 값을 보내고, 화면은 `LIVE` 대신 "가상 센서"로 표시한다. 센서가 끊겼다고 자동으로 켜지 않는다.
- 라이브 모드에서는 더미 교실, 시나리오 전환(웹), 시연 프리셋(앱 홈)을 숨기고, `LIVE` 배지를 보여 준다. 1분 넘게 새 값이 없으면 마지막 값과 함께 "끊김" 안내를 띄운다.
- **데이터 형태를 맞춘다.** 라이브 응답의 필드 이름·구조를 바꾸거나 추가하면 `shared/dummyData.js`와 `shared/live.js`(형태 주석, `isLivePayload`, `sampleLive`)도 함께 고친다. `web/src/live.test.js`가 더미와 라이브의 형태가 같은지 검사한다.
- E2E의 `web`·`app`은 더미 모드, `live`는 전환 버튼으로 라이브 모드를 골라 가짜 `/api/live` 응답으로 돌린다. 실제 센서·서버에 의존하는 테스트는 만들지 않는다 (CI에는 하드웨어가 없다). 더미 모드나 더미 데이터를 지우지 않는다.
- 판정 기준값은 정부 권고값이 기본이다. 미니어처 시연용 값은 기본값을 덮어쓰지 않고 설정의 별도 프로필로 둔다 *(예정)*.

## 팀 작업 규칙 (git)

- **`main`에서 직접 커밋·push하지 않는다.** 항상 최신 `main`에서 브랜치를 만들고 PR로 합친다. `main` 머지에는 CI 통과와 저장소 주인(@chanyoungjoo)의 승인이 필요하다.
- 브랜치 이름: `feat/`(기능), `fix/`(버그), `docs/`(문서), `chore/`(설정·정리) + 소문자-하이픈. 예) `feat/web-alert-filter`
- 커밋 메시지: `종류(폴더): 무엇을 했는지` 예) `feat(app): 창문 카드 애니메이션`, `fix(server): 빈 메시지 400 처리`
- `git add .` / `git add -A` / `git commit -a`는 쓰지 않는다. **작업한 폴더나 파일만** 지정해서 add 한다.
- 브랜치를 바꾸기 전에 `git status`로 커밋하지 않은 수정이 없는지 확인한다.
- 커밋은 사용자가 요청할 때만 한다. 작업이 끝나면 커밋 메시지를 제안하고 멈춘다.

## 절대 하지 않는 것

- `.env` 파일 읽기·수정·커밋 (`server/.env`에 Claude API 키가 있다). 형식은 `server/.env.example`을 본다.
- `docs/` 기준 이미지와 `graphify-out/` 수정 (설정으로 막혀 있음).
- 데이터셋·결과물 커밋 (`pm_predict/iot_dataSet/`, `pm_predict/outputs/`, `*.pkl`, `*.csv` 로그).
- 상의 없이 패키지 추가, `npm audit fix`, 버전 일괄 업데이트. 패키지 설치는 실행 전에 확인을 받는다.
- 데모 계정(admin/1234)과 인증 코드(123456)를 실제 서버 연결 이후까지 남겨 두는 것.

## 기술 스택

| 영역 | 스택 |
|---|---|
| 관리자 웹 | React + Vite, react-router-dom, recharts, lucide-react, JavaScript (TypeScript 아님) |
| 사용자 앱 | Expo SDK 58 (React Native), expo-router, react-native-svg, lucide-react-native, JavaScript |
| API 서버 | Node 22, 기본 `http` 모듈 + `@anthropic-ai/sdk` (AirChat, Claude Haiku), 공공 API(에어코리아·기상청) |
| 실외 PM2.5 예측 | Python, pandas, scikit-learn, statsmodels, matplotlib |
| 센서 펌웨어 | ESP32 + MicroPython (PMS7003: UART, SCD41: I2C), io7 장치 라이브러리 IO7FuPython |
| IoT 플랫폼 | io7 클라우드(EC2) · io7 엣지(학교 라즈베리파이) · io7app(Python 3.10+, 판단 로직) — 패턴은 `IO7.md`, 토픽은 `MQTT.md` |

- 위에 없는 라이브러리를 추가하려면 먼저 물어본다.
- UI 문구는 전부 **한국어**. 사용자에게 보이는 문장은 "~해요" 체.

## 디자인 토큰

| 이름 | 값 | 용도 |
|---|---|---|
| primary | `#3a70fc` | 브랜드 색, 아이콘, 그래프 |
| primaryDeep | `#2c5fe6` | 버튼 배경 (흰 글자 대비 확보) |
| primarySoft | `#e9f1ff` | 선택 상태, 강조 카드 배경 |
| bg | `#f4f7fd` | 페이지 배경 |
| primaryLight | `#8bb5fe` | 보조 파랑, 예측 막대 |
| text | `#282828` | 본문 |
| textSub | `#66718a` | 보조 텍스트 (원래 #7a849b였으나 대비 부족으로 조정) |
| border | `#e3e9f5` | 카드 테두리 |
| ok | `#2b9a66` (글자는 `#1e7a50`, 배경 `#eaf6f0`) | 정상 |
| warn | `#f08c00` (글자는 `#a85f00`, 배경 `#fff1dc`) | 주의 (CO₂ 높음) |
| bad | `#e03131` (글자는 `#c42727`, 배경 `#fdecec`) | 경고 (PM2.5 높음) |

- 폰트: **Wanted Sans** (웹: npm `wanted-sans` 패키지 / 앱: expo-font로 로드)
- 숫자는 `font-variant-numeric: tabular-nums`
- 카드 radius: 웹 16px, 앱 18~22px / 작은 요소 8~12px
- 그림자는 은은하게: `0 4px 16px rgba(31,42,68,0.06)`

## 상태 판정 기준 (shared/rules.js에 구현됨)

- 실내 PM2.5 ≥ 35㎍/㎥ → **경고 (나쁨)**
- 실내 CO₂ ≥ 1,000ppm → **주의 (환기 필요)**
- 실외 PM2.5 ≥ 36㎍/㎥ → **실외 나쁨**
- 둘 다 해당하면 경고가 우선

## 자동 제어 규칙 (이번 구현 범위)

| 규칙 | 조건 | 동작 |
|---|---|---|
| 1 | 실내 PM2.5 ≥ 35 | 공기청정기 ON (30 미만으로 내려가면 OFF, `MQTT.md` 8번) |
| 2 | CO₂ ≥ 1,000 + 실외 양호 | 창문 열기 추천 (앱에서 눌러서 실행) |
| 3 | CO₂ ≥ 1,000 + 실외 나쁨 | 창문 닫기 추천 + 공기청정기 가동 |
| 5 | 모두 정상 | 공기청정기 절전 대기 |

- **규칙 4 (ML 실외 미세먼지 예측 + 사전 환기 알림)는 이번 범위에서 제외.**
  화면에 예측 그래프가 있으면 "향후 확장" 표시를 붙이거나 더미 값으로만 보여 준다.
- **창문은 반자동으로 제어한다.** 시스템은 열기·닫기를 **추천만** 하고, 실제로 여닫는 건 담임(앱)이나 관리자(웹)가 버튼을 누르거나 AirChat에서 **시각을 정해 예약·반복 규칙**으로 한다 (실외 나쁨·모름이면 열지 않음). 학생 안전 때문에 센서 값이나 조건 규칙만으로는 자동으로 움직이지 않는다. 시연은 서보모터로 여닫는 **축소 모형**으로 한다.
  - 추천 로직은 `rules.js`의 `recommendWindow({ sensor, outdoor, windowOpen })` 한 곳에만 둔다.
  - 실외 나쁨 또는 알 수 없음 + 창문 열림 → **닫기 추천**
  - CO₂ ≥ 1,000 + 실외 양호 + 실내 PM2.5 정상 + 창문 닫힘 → **열기 추천**
  - 그 밖에는 추천 없음 (직접 여닫기는 언제나 가능), 연결 끊긴 창문은 추천 없음
  - 창문 장치 데이터는 `dummyData.js`의 `windows` (id `WD-…`, 공기청정기와 같은 제어 노드 사용)
- 수동 모드인 장치는 자동 규칙을 건너뛴다.
- 실외값은 실외 센서 우선, 센서 이상·고습(80% 이상)·데이터 없음이면 공공 API 값으로 대체 (`rules.js`의 `pickOutdoorPm`). 실외 보드(PMS7003)에는 습도가 없어서 고습은 공공 API(기상청) 습도로 판단한다.

## 실행 명령

| 대상 | 명령 |
|---|---|
| 웹 | `cd web && npm install && npm run dev` |
| 앱 | `cd app && npm install && npx expo start` |
| 앱 웹 빌드 | `cd app && npm run build:web` → `app/dist/` (기준 경로 `/app`) |
| API 서버 | `cd server && npm install && npm run dev` (`server/.env` 필요) |
| 예측 | `cd pm_predict && pip install -r requirements.txt && python linear_model.py` |
| Rule 엔진 테스트 | `python3 -m unittest discover -s rule_engine` (라파 실행법은 `rule_engine/CLAUDE.md`) |
| 센서 대시보드 | `cd sensor && python3 -m http.server 8000` → Chrome에서 `dashboard.html` |

## 배포 (EC2 + 학교 라즈베리파이)

- **EC2 (웹·앱·API):** `docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build` → `deploy/Dockerfile`이 웹 테스트·빌드 → 앱 웹 빌드 → nginx 이미지로 묶는다. `/`는 관리자 웹, `/app/`은 앱 웹 빌드, `/api/`는 API 서버.
- **HTTPS:** No-IP 도메인으로 받은 인증서(`cert.crt`, `cert.key`)를 `CERT_DIR`(기본 `deploy/certs/`, 깃 제외)에 두면 `docker-compose.ec2.yml`이 nginx에 연결한다. 80은 443으로 넘긴다.
- 라우팅 규칙은 `deploy/nginx.locations.conf` 한 곳에 있다 (HTTP용 `nginx.conf`, HTTPS용 `nginx.ec2.conf`가 같이 씀). 바꾸면 새로고침 처리(`try_files`)도 확인한다.
- **API 서버:** `server/` → `api` 컨테이너(`deploy/api.Dockerfile`), nginx가 `/api/`를 프록시(분당 20회 제한, 예약·기록·추이 `/api/automation`·`/api/history`·`/api/trend`는 분당 120회, 1초마다 부르는 `/api/live`와 `/api/health`는 제한 없음). 같은 EC2의 io7 클라우드 브로커에는 `host.docker.internal`로 접속한다. 비밀값은 `server/.env`(깃 제외), 형식은 `server/.env.example`.
- **EC2 보안그룹:** 80·443 공개, 1883(MQTT 평문, 학교 라파 게이트웨이용)은 학교 공인 IP·관리자 IP만, 22·3000(io7 콘솔)·3003(Grafana)은 관리자 IP만. 8883(TLS)은 쓰지 않는다.
- **학교 라즈베리파이 (io7 엣지):** io7 edge 게이트웨이를 EC2의 io7 클라우드(No-IP 도메인, 1883)에 연결한다. io7app(자동 제어)도 여기서 돈다. ESP32는 라파의 **내부 IP**로 접속한다.
- HTTPS 없이 로컬에서 확인할 때는 `docker compose up -d --build` (80번만).
- 앱은 `remoteReply()`(airchat.js)로 서버에 묻고 실패하면 모의 엔진 `reply()`로 폴백한다. LLM은 제안(`propose_schedule`, `propose_rule`)만 하고, 시각 계산·카드 생성·등급 판단은 코드가 한다.

## 검증 (프로젝트 하네스)

- **파일을 고치면 자동 검사가 돈다** (`.claude/hooks/check.mjs`).
  - `web/`, `app/src/`, `shared/`의 JS → oxlint, `shared/`·`web/src/api*`를 고치면 규칙 테스트(`npm test`)까지
  - `server/`의 JS → `node --check` 문법 검사
  - `pm_predict/`, `sensor/`, `rule_engine/`의 Python → `py_compile` 문법 검사
  - **검사 실패 메시지가 오면 다음 작업으로 넘어가지 말고 먼저 고친다.**
- **git 명령은 가드가 확인한다** (`.claude/hooks/git-guard.mjs`). `main`에서 커밋, `git add .`, `.env` 스테이징, `main`으로 push, 강제 push는 막힌다. 막히면 우회하지 말고 규칙대로 브랜치를 만든다.
- 작업을 끝내기 전에 `/verify`(전체 검사)를, PR을 올리기 전에 `/self-review`(검사 + 체크리스트 리뷰)를 실행한다.
- PR을 올리면 GitHub Actions CI(`.github/workflows/ci.yml`)가 웹·앱·서버·예측·센서와 E2E를 다시 검사한다. 로컬에서 통과해도 CI가 실패하면 머지할 수 없다.
- `shared/rules.js`의 판정·제어 규칙을 바꾸면 `web/src/api.test.js`에 그 시나리오 테스트도 추가한다.
- **E2E** (`e2e/`, 루트에서 `npm run e2e`): 관리자 웹과 사용자 앱(웹 빌드)을 가짜 브라우저로 눌러 보며 로그인·화면·시연 상태·AirChat 흐름을 확인한다.
  - 웹만 바꿨으면 `npm run e2e:web`, 앱만 바꿨으면 `npm run e2e:app`, 라이브 모드를 바꿨으면 `npm run e2e:live`, `shared/`를 바꿨으면 `npm run e2e`(전부)를 작업을 끝내기 전에 실행한다.
  - 앱 테스트는 AirChat 서버(`/api/*`)를 가짜 응답으로 바꿔서 돌린다. 진짜 Claude를 부르는 테스트를 만들지 않는다 (비용, 매번 다른 답).
  - 테스트가 깨지면 먼저 **코드가 틀렸는지** 본다. 화면 문구·구조를 의도적으로 바꾼 경우에만 테스트를 같이 고치고, 테스트를 지우거나 건너뛰게(`test.skip`) 만들지 않는다.
  - 시나리오·시연 상태를 추가하면 테스트는 자동으로 늘어난다. 꼭 지켜야 할 결과는 `e2e/web/scenarios.spec.js`, `e2e/app-web/home.spec.js`의 `ANCHORS`에 고정 기대값으로 추가한다.

## graphify (코드 지도)

- `graphify-out/graph.json`이 있으면 구조 질문("X는 어떻게 동작해?", "Y를 누가 호출해?", 데이터 흐름)은 **먼저 `graphify query "<질문>"`으로 그래프를 조회**한 뒤, 그래프가 가리킨 파일을 직접 읽어 확인한다.
- 단순 위치 검색("이 함수 어디 있어?")과 실제 코드 수정은 grep/Read로 한다. 그래프는 지도이고 원문이 아니다.
- 코드를 바꾼 뒤에는 그래프가 낡을 수 있으니 작업이 끝나면 `/graphify --update`를 제안한다.
