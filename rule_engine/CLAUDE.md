# rule_engine/ — Rule 엔진 (학교 라파, io7app)

공기청정기(`purifier`)를 자동으로 켜고 끈다. 루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.

- 규칙·장치 ID·필드는 `MQTT.md` 8번, io7app 사용법은 `IO7.md` 3번을 따른다.
- **창문 명령은 보내지 않는다.** 창문은 화면에서 추천만 한다.
- 시연용 **가상 센서**(`VirtualSensor`)도 여기 있다. 사람이 웹·앱에서 켰을 때만 값을 보내고, 모든 값에 `sim`을 붙인다 (`MQTT.md` 8-1번).
- 켜는 값은 `shared/rules.js`의 `THRESHOLDS`와 같아야 한다 (`test_app.py`가 검사). 바꿀 때 두 곳을 같이 고친다.
- 코드는 `app.py` 한 파일에 둔다. io7app 컨테이너는 `app.py`와 `.env`가 바뀔 때만 자동으로 재시작한다.

## 검증

```bash
python3 -m unittest discover -s rule_engine   # 루트에서. io7app·브로커 없이 실행
```

## 라파에서 실행

1. 이 폴더에 `.env`를 만든다 (커밋 금지). 엣지 브로커는 익명 접속이라 토큰은 비어 있지만 않으면 된다.
   ```
   IO7_SERVER=mqtt
   IO7_APP_ID=airclassauto
   IO7_TOKEN=local
   ```
2. 엣지 브로커(`mqtt`)와 같은 Docker 네트워크에서 실행한다.
   ```bash
   cd rule_engine
   NET=$(docker inspect mqtt --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
   docker run -d --restart always --name io7app --network "$NET" -v "$PWD":/app io7lab/io7-app
   docker logs -f io7app
   ```
