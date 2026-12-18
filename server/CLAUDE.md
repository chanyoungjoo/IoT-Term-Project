# server/ — AirClass API 서버 (AirChat, 공공 API, 라이브 데이터)

Node 22.13 이상, 기본 `http` 모듈 + `@anthropic-ai/sdk` + `mqtt`(io7 브로커 구독). 외부 패키지를 늘리지 않는다. 루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.

## 규칙

- **`.env`는 읽거나 수정하지 않는다.** 필요한 변수는 `.env.example`에 이름과 설명만 추가한다.
- `GET /api/outdoor`: 에어코리아·기상청 공공 API를 `src/outdoor.js`에서 받아 메모리 캐시. `api` 항목은 `shared/live.js`의 `outdoor.api` 형식과 맞춘다. 검사: `node --test src/outdoor.test.js`
- `GET /api/live`: `src/live.js`. 실외는 `outdoor.js` 캐시, 장치 값은 `src/mqtt.js`가 기억한 마지막 값을 `read*` 함수가 `MQTT.md` 7번 매핑대로 바꾼다 (15초 넘게 소식이 없으면 끊김). 형태는 `shared/live.js` 주석. 검사: `node --test src/live.test.js`
- EC2에서 돈다. 장치 값은 같은 EC2의 io7 클라우드 브로커에서 받는다 (`.env`의 `MQTT_URL`·`MQTT_USER`·`MQTT_PASS`). 장치 ID·토픽·필드와 `/api/live` 매핑은 **`MQTT.md`**를 따르고 이름을 지어내지 않는다. `MQTT_URL`이 없거나 브로커가 끊겨도 서버는 계속 돌고 장치 값만 null이 된다.
- 수동 제어 명령을 보낼 때는 `MQTT.md`에 있는 장치·동작만 허용하고, `by: "user"`를 넣는다. 비밀번호 확인은 없다 (`src/control.js`, 검사: `node --test src/control.test.js`).
- 엔드포인트: `GET /api/health`, `POST /api/chat`, `POST /api/control`, `POST /api/automation`, `GET /api/history`, `GET /api/trend`. 응답 모양(`{ text, proposal, lookedUpLog, usage, model }`)을 바꾸면 앱의 `app/src/airchat.js`(`fromServer`)도 같이 맞춘다.
- `POST /api/automation`: `src/automation.js`. 예약(한 번)과 반복 규칙(매일·평일 한국 시간 HH:MM, 하루 한 번)을 SQLite(`node:sqlite`, 파일은 `DB_PATH`)에 저장하고 1초마다 확인해 실행한다. 창문은 사람이 시각을 정한 것만 실행하고, 센서 조건으로는 움직이지 않는다. 우선순위(안전 → 10분 안의 버튼 조작 → 예약·규칙 → 라파)는 파일 맨 위 주석. 검사: `node --test src/automation.test.js`
- `GET /api/history`: `src/history.js`. 장치 상태가 실제로 바뀐 순간(제어 이력)과 실내 기준 초과(알림)를 예약과 같은 SQLite에 남긴다. 누가 했는지는 서버가 보낸 명령과 맞춰 보고, 자동 제어는 그때 이유가 된 측정값도 적는다. AirChat의 "왜 켜졌어?"는 실제 센서 모드일 때 이 기록(`eventLog`)으로 답한다. 센서 추이는 `trend.js`가 같은 파일에 둔다. 검사: `node --test src/history.test.js`
- `GET /api/trend`: `src/trend.js`. MQTT로 받은 실내·실외 센서값을 장치마다 1분에 한 번 같은 SQLite에 적고(7일 보관), 10분 평균으로 돌려준다. io7의 InfluxDB는 읽지 않는다 (토큰·설정 의존을 없애려고). 검사: `node --test src/trend.test.js`
- 도구는 `propose_schedule`, `propose_rule`(제안만, `days`·`time` 시각 규칙), `get_event_log`(조회). **장치를 직접 제어하는 도구는 만들지 않는다.**
- 공기 등급(좋음·나쁨)은 LLM이 아니라 코드가 판단해 프롬프트에 넣는다. 기준값은 `shared/rules.js`의 `THRESHOLDS`를 쓴다.
- 비용 안전장치(메시지 300자, 본문 32KB, `DAILY_LIMIT`, 도구 왕복 3회, 대화 기록 8개, 응답 대기 25초)를 줄이거나 없애지 않는다.
- 오류 상세(스택, API 응답 원문)는 서버 로그에만 남기고 클라이언트에는 상태 코드와 짧은 메시지만 보낸다.

## 검증

```bash
node --check src/index.js && node --check src/chat.js   # 문법 검사 (CI에서도 실행)
npm run dev                                              # .env가 있을 때 로컬 실행
curl -s localhost:3000/api/health                        # "keySet":true 확인
```
