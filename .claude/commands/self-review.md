---
description: PR을 올리기 전 셀프 리뷰 — 검사를 직접 돌리고, 프로젝트 체크리스트로 변경 내용을 리뷰
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git fetch:*), Bash(npm run lint:*), Bash(npm test:*), Bash(npm run build:*), Bash(npm run build:web:*), Bash(node --check:*), Bash(python3 -m py_compile:*), Bash(python -m py_compile:*), Bash(python3 -m unittest:*), Bash(cd:*), Bash(ls:*)
---

PR을 올리기 전에 지금 브랜치의 변경 내용을 리뷰해 줘. 코드는 고치지 말고 리뷰 결과만 보여 준다. $ARGUMENTS

## 1. 변경 범위 파악

- `git branch --show-current`로 현재 브랜치를 확인한다. `main`이면 리뷰를 멈추고 "새 브랜치를 먼저 만드세요"라고 안내한다.
- `git fetch origin main` 후 `git diff origin/main...HEAD --stat`와 `git diff origin/main...HEAD`로 **main과 비교한 변경 내용**을 본다.
- 커밋하지 않은 변경(`git status`)이 있으면 따로 알려 준다.
- 변경된 폴더의 `CLAUDE.md`(`web/`, `app/`, `server/`, `pm_predict/`, `sensor/`)를 읽고 그 규칙을 리뷰 기준에 포함한다.

## 2. 검사 실행 (변경된 폴더만)

- `web/` 또는 `shared/` 변경 → `cd web && npm run lint && npm test && npm run build`
- `app/` 또는 `shared/` 변경 → `cd app && npm run build:web`
- `server/` 변경 → `node --check`로 변경된 JS 파일 검사
- `pm_predict/`, `sensor/` 변경 → `python3 -m py_compile`로 변경된 Python 파일 검사
- `rule_engine/` 또는 `shared/rules.js` 변경 → `python3 -m unittest discover -s rule_engine`

## 3. 체크리스트 리뷰

변경된 줄을 기준으로 아래를 확인한다. 근거가 되는 파일과 줄 번호를 함께 적는다.

**공통**
- [ ] `.env`, API 키, 비밀번호, 개인정보가 들어가지 않았다
- [ ] 데이터셋·결과물·빌드 산출물(`iot_dataSet/`, `outputs/`, `dist/`, `*.pkl`, `*.csv` 로그)이 포함되지 않았다
- [ ] 의도와 관계없는 파일 변경이 섞이지 않았다 (다른 폴더, 포맷만 바뀐 파일)
- [ ] 새 패키지가 추가됐다면 이유가 있고, 팀과 상의한 것이다
- [ ] 디버그용 코드(`console.log`, `print`, 주석 처리된 코드)가 남지 않았다

**웹·앱·shared**
- [ ] 기준값(35, 1000, 36 등)을 하드코딩하지 않고 `shared/rules.js`를 쓴다
- [ ] 데이터는 `src/api.js`를 거친다
- [ ] `shared/rules.js`를 바꿨다면 `web/src/api.test.js`에 시나리오 테스트를 추가했다
- [ ] 사용자에게 보이는 문구는 한국어 "~해요" 체다
- [ ] 클릭 요소는 `<button>`/`<a>`, 아이콘 버튼에 `aria-label`이 있다
- [ ] 창문은 추천만 하고, 사람이 누르거나 예약한 시각에만 움직인다 (조건 규칙으로는 움직이지 않는다) / AirChat은 장치를 직접 제어하지 않는다

**server**
- [ ] 비용 안전장치(글자 수, DAILY_LIMIT, 도구 왕복 수, 타임아웃)를 줄이거나 없애지 않았다
- [ ] 응답 모양을 바꿨다면 `app/src/airchat.js`도 맞췄다
- [ ] 오류 상세가 클라이언트로 새지 않는다

**pm_predict**
- [ ] 특징에 미래 값이 섞이지 않았다 (정답 `y` 외에 `shift(-n)` 없음)
- [ ] 분할이 시간 순서이고, 스케일러는 Train으로만 fit 한다
- [ ] Test(2025)를 설정 조정에 쓰지 않았다

**sensor**
- [ ] MicroPython에서 동작하는 문법·모듈만 쓴다
- [ ] 출력 형식(`PM,...`, `CO2,...`)이 `dashboard.html`과 맞다

## 4. 결과 정리

다음 형식으로 보여 준다.

1. **요약**: 무엇을 바꾼 PR인지 한두 문장
2. **검사 결과**: 단계별 ✅/❌/⏭️ 표
3. **꼭 고칠 것** (머지 전에 반드시): 파일:줄, 문제, 고치는 방법
4. **고려할 것** (개선 제안): 파일:줄, 제안
5. **PR 설명 초안**: `.github/pull_request_template.md` 형식에 맞춰 채운 내용

꼭 고칠 것이 없으면 "머지 준비 완료"라고 명확히 말한다. 확신이 없는 지적은 "확인 필요"로 표시하고 추측으로 단정하지 않는다.
