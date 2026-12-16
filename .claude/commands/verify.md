---
description: 웹·앱·서버·예측·센서를 CI와 같은 기준으로 한 번에 검사하고 결과 요약
allowed-tools: Bash(npm run lint:*), Bash(npm test:*), Bash(npm run build:*), Bash(npm run build:web:*), Bash(npm run e2e:*), Bash(node --check:*), Bash(python3 -m py_compile:*), Bash(python -m py_compile:*), Bash(python3 -m unittest:*), Bash(cd:*), Bash(ls:*)
---

작업이 끝났는지 전체 검증해 줘. GitHub Actions CI(`.github/workflows/ci.yml`)와 같은 검사(E2E 포함)를 로컬에서 순서대로 실행한다.
폴더가 없거나(`pm_predict/`, `sensor/`가 아직 없는 브랜치 등) `node_modules`가 없어서 실행할 수 없는 단계는 ⏭️로 표시하고 이유를 적는다.

1. **웹** (`web/`): `npm run lint` → `npm test` → `npm run build`
2. **앱** (`app/`): `npm run build:web` — 시간이 걸린다. `$ARGUMENTS`에 `quick`이 있으면 건너뛴다.
3. **서버** (`server/`): `node --check src/index.js` 와 `node --check src/chat.js`
4. **예측** (`pm_predict/`): `python3 -m py_compile *.py`
5. **센서** (`sensor/`): `python3 -m py_compile *.py`, **Rule 엔진** (루트): `python3 -m unittest discover -s rule_engine`
6. **E2E** (루트): `npm run e2e` — 관리자 웹과 사용자 앱(웹 빌드)을 가짜 브라우저로 확인한다. `$ARGUMENTS`에 `quick`이 있으면 건너뛴다. 루트·`app/`의 `node_modules`나 브라우저가 없으면 ⏭️로 표시하고 `npm install && (cd app && npm install) && npx playwright install chromium`을 안내한다.

앞 단계가 실패해도 나머지 단계는 계속 실행해서 전체 상황을 보여 준다.
결과는 단계별 ✅/❌/⏭️ 표로 정리하고, 실패한 항목은 원인과 수정 방법을 설명한다.
py_compile이 만든 `__pycache__`는 깃에서 제외되어 있으니 신경 쓰지 않아도 된다.
코드 수정은 내가 요청할 때만 한다.
