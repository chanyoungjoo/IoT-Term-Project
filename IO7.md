# IO7.md — io7 코드 패러다임 (참고용)

센서 펌웨어(ESP32)와 판단 로직(io7app)은 **io7 플랫폼 방식**으로 짠다.
io7은 널리 알려진 라이브러리가 아니라서, AI가 기억으로 짜면 함수 이름이나 토픽 형식을 지어내기 쉽다.
io7 코드를 쓸 때는 이 문서의 패턴을 참고하고, 여기 없는 기능은 아래 원문(기준 버전)을 확인한다.

## 원문과 기준 버전

| 구성 요소 | 저장소 | 기준 |
|---|---|---|
| io7 플랫폼 (클라우드) | https://github.com/io7lab/io7-platform-cloud | 커밋 `b5cab35` |
| io7 엣지 서버 | https://github.com/io7lab/io7-platform-edge | 커밋 `6f783ea` |
| io7app (Python 앱 서버) | https://github.com/io7lab/io7app | **v0.2.0** (`d2edbcb`) |
| IO7FuPython (ESP32 MicroPython 장치) | https://github.com/io7lab/IO7FuPython | 커밋 `291648f` |

- io7app 사용법 전체: `io7app/USER_GUIDE.md`, 예제: `io7app/examples/`
- 단계별 실습(장치 → 앱 → 엣지): `io7-platform-cloud/doc/2-build-an-automation.md`

---

## 1. 공통 약속

```
iot3/<장치ID>/evt/<이벤트ID>/fmt/json     장치 → 플랫폼 (이벤트: 측정값, 상태)
iot3/<장치ID>/cmd/<명령ID>/fmt/json       플랫폼 → 장치 (명령)
```
```json
{"d": {"pm25": 23, "co2": 812}}
```
- **데이터는 항상 `d` 안에 넣는다.** io7app은 `d`가 없는 메시지를 오류 없이 버린다.
- 토픽 문자열은 직접 만들지 않는다. 장치는 `publishEvent`, 앱은 `on_event`·`send_cmd`가 만든다.
- **장치는 보고만, 판단은 앱이 한다.** 장치는 다른 장치를 모른다. 정책을 바꿀 때 펌웨어를 다시 올리지 않는다.
- **장치는 이벤트, 앱은 명령.** 앱은 이벤트를 발행할 수 없다 (`publish_event` 없음).
- **`d` 안의 필드 이름이 장치와 앱 사이의 진짜 약속이다.** 펌웨어와 io7app이 같은 이름을 쓴다.
- 기록·그래프에 남길 값은 숫자로 보낸다 (io7 기록은 숫자만 저장).

---

## 2. 펌웨어 패턴 (IO7FuPython, ESP32 MicroPython)

**설치** (보드에서 한 번): `import mip; mip.install('github:io7lab/IO7FuPython/')`

**파일 구성**
```
main.py       # import device   ← 이 한 줄만
device.py     # 실제 코드
device.cfg    # {"broker": "...", "devId": "...", "token": "..."}   ← 커밋 금지
wifi.cfg      # {"ssid": "...", "pw": "..."}                      ← 커밋 금지
ca.pem        # (선택) 있으면 자동으로 TLS 접속
```

**`device.py` 뼈대**
```python
from IO7FuPython import ConfiguredDevice
from machine import Pin
import uComMgr32, json, time

relay = Pin(15, Pin.OUT)

def handleCommand(topic, msg):
    """명령 처리: msg는 {"d": {...}} JSON 바이트"""
    global lastPub
    jo = json.loads(str(msg, 'utf8'))
    if 'purifier' in jo['d']:
        relay.value(1 if jo['d']['purifier'] in ('on', 1) else 0)
        lastPub = -device.meta['pubInterval']   # 처리 직후 상태를 바로 보고

nic = uComMgr32.startWiFi('device')   # wifi.cfg로 Wi-Fi 연결
device = ConfiguredDevice()           # device.cfg로 설정
device.setUserCommand(handleCommand)
device.connect()

lastPub = time.ticks_ms() - device.meta['pubInterval']
while True:
    if not device.loop():             # False면 종료
        break
    # if device.replMode(): break     # 개발 중: GPIO 0으로 REPL 진입
    if (time.ticks_ms() - device.meta['pubInterval']) > lastPub:
        lastPub = time.ticks_ms()
        device.publishEvent('status', json.dumps({'d': {'purifier': relay.value()}}))
```

**원칙**
- `device.publishEvent(이벤트ID, JSON 문자열)`: 문자열 안에 `{'d': ...}`를 직접 넣는다.
- **받은 명령이 아니라 실제 핀 상태를 보고한다.** 그래야 화면이 누가 바꿨든 사실을 보여 준다.
- 주기(`pubInterval`)마다 상태를 보고하고, 명령을 처리한 직후에도 한 번 보고한다.
- 센서 읽기·핀 번호처럼 장치마다 다른 부분만 바꾸고 뼈대는 유지한다.

---

## 3. io7app 패턴 (Python 앱 서버, 판단 로직)

**실행에 필요한 것:** `app.py` + `.env` (커밋 금지)
```
IO7_SERVER=mqtt        # 브로커 주소 (같은 Docker 망이면 컨테이너 이름)
IO7_APP_ID=app2        # 프로그램마다 다른 앱 ID (같으면 서로 접속을 끊음)
IO7_TOKEN=...
# IO7_LOG=DEBUG        # 개발할 때: 받은 메시지·보낸 명령이 로그에 보임
```

**기본 형태**
```python
from io7app import App

app = App()

@app.on_event("sw1", "status")          # iot3/sw1/evt/status/fmt/json 구독
def on_switch(data):                     # data = "d" 안쪽 dict
    app.send_cmd("lamp1", "lamp", {"lamp": data["switch"]})   # {"d": ...}로 자동 포장

if __name__ == "__main__":
    app.run()                            # 접속·구독·스케줄 시작, 끊기면 자동 재접속
```

**쓸 수 있는 것 (이것만 쓴다)**

| 이름 | 예 | 설명 |
|---|---|---|
| `@app.on_event(장치, 이벤트)` | `@app.on_event("indoor1", "status")` | 이벤트 받기. `+` 와일드카드 가능 |
| `@app.on(토픽)` | `@app.on("iot3/+/evt/+/fmt/json")` | 원시 토픽. 함수는 `(topic, data)` |
| `@app.filter(키, ...)` | `@app.filter("pm25", min_delta=5)` | **값이 바뀔 때만 실행.** 등록 데코레이터 **아래**에 둔다 |
| `@app.inject(...)` | `every=60` / `at="17:00"` / `cron="0 7 * * *"` | 주기 실행 (`cron`은 `croniter` 필요). `at_start=True`, `payload=` |
| `app.send_cmd(장치, 명령, data)` | `app.send_cmd("ctrl1", "purifier", {"purifier": "on"})` | 명령 보내기 |
| `app.publish(토픽, payload)` | | 원시 발행 (`d` 포장 없음, `iot3` 밖 토픽용) |
| `app.unregister("함수이름")` | | 실행 중 핸들러·스케줄 제거 |

- 핸들러 인자: 1개 → `data` / 2개 → `(topic, data)` / 인자 이름이 `t`면 타임스탬프.
- `@app.filter` 옵션: `act_on_first=True`(첫 값에도 실행), `valid=("on","off")`(허용 값만), `min_delta=N`, `max_delta=N`, `key="a.b"`(중첩 필드).

**짜는 방식 (io7app의 설계 의도)**
- **관심사 하나에 작은 함수 하나.** 같은 이벤트에 함수 여러 개를 걸어도 각각 실행되고, 하나가 예외를 내도 나머지는 실행된다.
  ```python
  @app.on_event("dimmer1", "status")
  @app.filter("switch")                     # 전원이 바뀔 때만
  def on_power(data): ...

  @app.on_event("dimmer1", "status")
  @app.filter("brightness", min_delta=10)   # 밝기가 10 이상 바뀔 때만
  def on_level(data): ...
  ```
- **필터는 장치마다 함수를 따로** 등록한다 (와일드카드 하나에 필터를 걸면 장치끼리 상태를 공유해서 변화 감지가 깨짐).
- **양방향 동기화는 필터로 무한 반복을 끊는다** (명령의 메아리가 같은 값이면 걸러짐). → `examples/03_lux_auto_lamp.py`
- **켜는 값과 끄는 값을 다르게 두고(히스테리시스), 상태가 바뀔 때만 명령한다.** → `examples/04_thermostat_valve.py`
  ```python
  state = {"valve": "off"}

  @app.on_event("thermo1", "status")
  def thermostat(data):
      temp, target = data["temperature"], data.get("target", 22.0)
      desired = ("on" if temp < target - 0.5
                 else "off" if temp > target + 0.5
                 else state["valve"])
      if desired != state["valve"]:
          state["valve"] = desired
          app.send_cmd("valve1", "valve", {"valve": desired})
  ```

**제약**
- 이벤트를 발행할 수 없다 (명령과 원시 발행만).
- 상태를 저장하지 않는다. 재시작하면 메모리가 비므로, 남아야 하는 값은 파일·DB에 직접 저장한다.
- 핸들러는 MQTT 스레드에서 실행된다. 오래 걸리는 일(외부 API 호출 등)은 이벤트 핸들러 안에서 하지 않는다.
- async/await를 쓰지 않는다. 앱 ID 하나당 프로세스 하나.

**Docker로 실행할 때** (`io7lab/io7-app` 이미지)
- 폴더에 `app.py`와 `.env`를 두고 `/app`으로 마운트한다. 둘 중 하나가 바뀌면 약 2초 안에 자동 재시작된다 (다른 모듈을 고쳤으면 `touch app.py`).
- 추가 패키지는 `docker exec io7app pip install ...` → `.local/`에 설치되므로 커밋하지 않는다.
