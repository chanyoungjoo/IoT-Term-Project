# AGENTS.md — AI 코딩 도구 공통 지침 (AirClass)

이 저장소의 **전체 규칙은 `CLAUDE.md`**에 있고, io7 코드 패러다임은 `IO7.md`에, MQTT 장치·토픽 약속은 `MQTT.md`에 있다. Claude Code가 아닌 도구(Cursor, Codex 등)도 작업 전에 루트 `CLAUDE.md`와, 작업하는 폴더의 `CLAUDE.md`(`web/`, `app/`, `server/`, `pm_predict/`, `sensor/`)를 먼저 읽는다.
아래는 그중 반드시 지켜야 하는 핵심만 모은 것이다.

## 핵심 규칙

1. **`main`에서 직접 커밋·push하지 않는다.** 최신 `main`에서 `feat/`·`fix/`·`docs/`·`chore/` 브랜치를 만들고 PR로 합친다. 머지에는 CI 통과와 @chanyoungjoo 승인이 필요하다.
2. **`git add .` / `-A` / `commit -a` 금지.** 작업한 폴더·파일만 add 한다. 커밋은 사용자가 요청할 때만 한다.
3. **`.env`는 읽지도, 고치지도, 커밋하지도 않는다.** (`server/.env`에 API 키가 있음)
4. `docs/`(디자인 기준 이미지), `graphify-out/`은 수정하지 않는다. 데이터셋·결과물(`pm_predict/iot_dataSet/`, `outputs/`)은 커밋하지 않는다.
5. 데이터·판정 기준은 `shared/`에서 가져온다. 웹·앱은 `src/api.js`만 거쳐 데이터를 가져오고, 기준값(35, 1000, 36)을 하드코딩하지 않는다.
6. 패키지 추가, `npm audit fix`, 버전 업데이트는 실행 전에 사용자 확인을 받는다.
7. UI 문구는 한국어, 사용자에게 보이는 문장은 "~해요" 체. 웹·앱은 JavaScript(TypeScript 아님).
8. AirChat(LLM)은 장치를 직접 제어하지 않는다. 제안 카드만 만들고 사람이 눌러야 등록된다.
9. 데이터 모드(더미/라이브)는 `api.js`에서만 고른다. 라이브 모드에서는 더미 값으로 대체하지 않고, 라이브 응답 형태를 바꾸면 `shared/dummyData.js`도 같은 형태로 고친다. E2E·CI는 더미 모드로 돌리며 더미 데이터를 지우지 않는다. (자세한 내용은 `CLAUDE.md`의 "데이터 모드")
10. io7 펌웨어(IO7FuPython)·io7app 코드는 `IO7.md`의 패턴을 참고한다. 함수 이름을 추측하지 않는다.
11. MQTT 장치 ID·토픽·필드 이름과 서버 매핑은 `MQTT.md`를 따른다. 새로 지어내지 않고, 바꿔야 하면 `MQTT.md`부터 고친다.

## 작업을 끝내기 전 확인

```bash
cd web && npm run lint && npm test && npm run build      # 웹
cd app && npm run build:web                              # 앱 웹 빌드
node --check server/src/index.js server/src/chat.js      # 서버 문법
python3 -m py_compile pm_predict/*.py sensor/*.py        # 예측·센서 문법
python3 -m unittest discover -s rule_engine              # Rule 엔진 테스트
npm run e2e                                              # E2E (루트, 웹·앱 화면이나 규칙을 바꿨을 때. e2e:web / e2e:app / e2e:live 로 하나만)
```

PR을 올리면 GitHub Actions CI가 같은 검사를 다시 실행한다. 실패하면 머지할 수 없다.

## Codex 사용자

- `.codex/hooks.json`이 `.claude/hooks/`의 git 가드와 수정 후 검사를 실행한다. 가드나 검사가 막으면 우회하지 말고 메시지대로 고친다.
- 저장소 루트에서 실행하고, 프로젝트와 hook(`/hooks`)을 신뢰해야 동작한다.
- 패키지 설치, `npm audit fix`, `git clean`은 가드가 막는다. 설치가 필요하면 이유를 설명하고 사람이 직접 실행하게 한다.
- 자동 승인(full-auto) 모드로 커밋·push를 하지 않는다.
