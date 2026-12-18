# MQTT 토픽·메시지 규칙

AirClass 장치들이 주고받는 MQTT 토픽, 장치 ID, 필드 이름을 정한 문서예요.
펌웨어·io7app·서버·웹·앱이 모두 **이 문서의 이름을 그대로** 써요.

- io7 코드 작성 방법(함수, 패턴)은 [`IO7.md`](IO7.md)를 봐요. 이 문서는 **우리 프로젝트의 약속**이에요.
- 여기 없는 장치 ID·토픽·필드 이름은 **새로 지어내지 않아요.** 필요하면 이 문서부터 고치고 PR로 합의해요.
- 범위: 교실 1곳(미니어처) 기준이에요.

---

## 1. 전체 구성

```
                  학교 라즈베리파이 (io7 엣지)                EC2 (No-IP 도메인)
[ESP32 × 4] ──▶ ┌─────────────────────────┐   evt ▶   ┌──────────────────────────────┐
  (라파 내부 IP)  │ 로컬 브로커               │ ────────▶ │ io7 클라우드 브로커             │
            ◀── │ io7app (자동 제어: 팬)     │ ◀──────── │        ▲ 내부 접속             │
                 │ 게이트웨이                │   ◀ cmd   │ AirClass API 서버 (/api/*)    │
                 └─────────────────────────┘  1883     │ nginx: 웹 · 앱 (HTTPS)         │
                                                        └──────────────────────────────┘
                                                                   ▲ 웹·앱 버튼 (수동 제어)
```

- **학교 라파:** 장치가 붙는 로컬 브로커, io7app 자동 제어, EC2로 올려 주는 게이트웨이. 인터넷이 끊겨도 자동 제어는 계속돼요.
- **EC2:** io7 클라우드 브로커, API 서버, 웹·앱. API 서버는 같은 EC2의 브로커에 내부로 접속해요.
- 게이트웨이가 이벤트(`evt`)는 EC2로 올리고, 명령(`cmd`)은 라파로 내려 줘요. 연결은 **라파 → EC2 방향**으로 맺어요 (학교 방화벽 안에서도 됨).
- **보드 하나 = 장치 ID 하나**예요. 한 장치가 끊겨도 나머지는 계속 동작해요. 실내 센서(PMS7003·SCD41)는 보드 하나에 같이 달아 `indoor` 하나로 보내요.
- 라파 → EC2 연결은 **1883 평문 MQTT**예요 (텀프로젝트 범위라 TLS를 쓰지 않음). 그래서 EC2 보안그룹의 1883은 **학교 공인 IP와 관리자 IP만** 열어요.

## 2. 장치 목록

| 장치 ID | 부품 | 위치 | 보내는 것 | 받는 것 |
|---|---|---|---|---|
| `outdoorpm` | PMS7003 | 미니어처 바깥 | 실외 PM2.5·PM10 | 없음 |
| `indoor` | PMS7003 + SCD41 (보드 하나) | 교실 안 | 실내 PM2.5·PM10·CO₂·온도·습도 | 없음 |
| `window` | 서보 + 리드 스위치(선택) | 창문 | 창문 상태 | 열기·닫기 명령 |
| `purifier` | 릴레이 + 팬 | 교실 안 | 팬 상태 | 켜기·끄기 명령 |

- 장치 ID는 **영어 소문자와 숫자만** 써요.
- 교실이 늘어나면 장치 ID 규칙을 그때 다시 정해요.

## 3. 토픽 형식 (io7 규칙)

```
iot3/<장치ID>/evt/<이벤트ID>/fmt/json    장치 → 브로커 (측정값·상태)
iot3/<장치ID>/cmd/<명령ID>/fmt/json      브로커 → 장치 (제어 명령)
```

- 페이로드는 항상 `{"d": { ... }}` 형식이에요.
- 토픽 문자열은 직접 만들지 않아요. 장치는 `publishEvent`, io7app은 `on_event`·`send_cmd`가 만들어요 (`IO7.md` 참고).

## 4. 이벤트 (장치 → 브로커)

모든 장치는 **5초마다** `status` 이벤트를 보내요.

| 토픽 | 페이로드 예시 | 필드 |
|---|---|---|
| `iot3/outdoorpm/evt/status/fmt/json` | `{"d": {"pm25": 41, "pm10": 60}}` | `pm25`, `pm10` (㎍/㎥) |
| `iot3/indoor/evt/status/fmt/json` | `{"d": {"pm25": 18, "pm10": 25, "co2": 820, "temperature": 23.5, "humidity": 46}}` | `pm25`, `pm10` (㎍/㎥), `co2` (ppm), `temperature` (℃), `humidity` (%) |
| `iot3/window/evt/status/fmt/json` | `{"d": {"open": 0, "sensed": 0}}` | `open` (1 열림 / 0 닫힘), `sensed` (1 리드 스위치로 확인 / 0 서보 출력 기준) |
| `iot3/purifier/evt/status/fmt/json` | `{"d": {"power": 1}}` | `power` (1 켜짐 / 0 꺼짐) |

## 5. 명령 (브로커 → 장치)

| 토픽 | 페이로드 예시 | 값 |
|---|---|---|
| `iot3/window/cmd/window/fmt/json` | `{"d": {"window": "close", "by": "user"}}` | `window`: `"open"` / `"close"` |
| `iot3/purifier/cmd/purifier/fmt/json` | `{"d": {"purifier": "on", "by": "user"}}` | `purifier`: `"on"` / `"off"` |

- 시연용 가상 센서 명령(`iot3/indoor/cmd/sim/fmt/json`)은 8-1번을 봐요.
- `by`: 누가 보냈는지예요. `"auto"`는 io7app 자동 제어, `"user"`는 웹·앱 버튼(서버가 보냄)이에요.
- 자동 제어는 **io7app**이, 수동 제어는 **서버**(`POST /api/control`)가 같은 토픽으로 보내요. 화면은 장치가 `status`로 바뀐 상태를 보고해야 성공으로 보여 줘요.
- **창문은 반자동이에요** (`CLAUDE.md` "자동 제어 규칙"). 시스템은 열기·닫기를 **추천만** 하고, 창문 명령은 사람이 웹·앱 버튼을 눌렀을 때와 **사람이 예약한 시각**에만(`by: "user"`, 서버가 보냄) 나가요. 센서 값이나 조건 규칙만으로는 나가지 않아요. io7app은 창문 명령을 보내지 않아요.

## 6. 공통 약속

1. **값은 전부 숫자예요.** 상태도 `true`/`false`가 아니라 `1`/`0`이에요. 서버가 그대로 비교·저장하고(추이·이력은 서버 SQLite), io7의 기록도 숫자만 받기 때문이에요.
2. **주기:** 모든 장치가 5초마다 `status`를 보내요. (SCD41도 5초마다 새 값을 만들어요.)
3. **명령 처리 직후 바로 보고:** 창문·팬은 명령을 받아 움직인 뒤 주기를 기다리지 않고 `status`를 바로 보내요.
4. **부팅 시 기본 상태:** 창문은 **닫힘**, 팬은 **꺼짐**으로 시작하고 바로 `status`를 보내요. 재부팅 후 화면과 실제 모형이 어긋나지 않게 하려는 거예요.
5. **끊김 기준:** 장치에서 **15초**(주기 5초 × 3) 동안 소식이 없으면 그 장치만 끊긴 것으로 봐요.
6. **값 단위 처리:** 끊긴 장치의 값만 비우고(`null`), 나머지 값과 규칙은 계속 동작해요. 없는 값은 추측하지 않아요 (0으로 채우지 않기).
7. **센서 하나만 고장:** `indoor` 보드에서 센서 하나를 못 읽으면 그 필드는 **빼고** 보내요 (예: SCD41 오류 → `{"d": {"pm25": 18, "pm10": 25}}`). 0이나 이전 값으로 채우지 않아요.

## 7. 서버 → 화면 매핑 (`GET /api/live`)

서버는 장치마다 **마지막 값과 받은 시각**을 기억하고, 화면에 보낼 데이터를 아래처럼 만들어요.

| 장치·필드 | `/api/live` 위치 | 변환 |
|---|---|---|
| `outdoorpm.pm25` | `outdoor.sensor.pm25` | 그대로 |
| `outdoorpm.humidity` | `outdoor.sensor.humidity` | 가상 센서만 보내요 (8-1번). 진짜 보드는 없어서 `null`이고, 기상청 습도로 판단해요 |
| `indoor.pm25` | `room.sensor.pm25` | 그대로 |
| `indoor.co2` | `room.sensor.co2` | 그대로 |
| `indoor.temperature` | `room.sensor.temperature` | 그대로 |
| `indoor.humidity` | `room.sensor.humidity` | 그대로 |
| `window.open` | `window.open` | `1` → `true`, `0` → `false` |
| `purifier.power` | `purifier.power` | `1` → `true`, `0` → `false` |
| (공공 API) | `outdoor.api`, `outdoor.weather` | `server/src/outdoor.js` |

끊긴 장치 처리 (15초 기준):

| 끊긴 장치 | 화면 데이터 |
|---|---|
| `indoor` | `room.sensor`가 `null` |
| `outdoorpm` | `outdoor.sensor`가 `null` (판정은 공공 API 값으로 대신) |
| `window` | `window.online: false` (화면은 "센서 미연결", 버튼 비활성) |
| `purifier` | `purifier.online: false` (화면은 "센서 미연결", 버튼 비활성) |
| 한 번도 받은 적 없음 | 해당 값·장치 전체 `null` |

- `indoor`가 필드를 빼고 보내면(6번 7항) 서버는 그 필드만 `null`로 보내요. `shared/live.js`의 `isLivePayload`·`liveView`와 웹·앱 화면은 **값 하나만 `null`인 경우**도 처리해야 해요 (예: `pm25`는 숫자, `co2`는 `null`).
- 서버 접속 정보는 `server/.env`의 `MQTT_URL`(EC2 컨테이너에서 `mqtt://host.docker.internal:1883`), `MQTT_USER`, `MQTT_PASS`(서버 전용 앱 계정, `app1`과 다른 ID)예요.

## 8. 자동 제어 규칙 원칙 (io7app)

규칙마다 **자기에게 필요한 값만** 확인해요. 필요한 값이 없으면 그 규칙만 쉬고(아무 명령도 안 보냄), 나머지 규칙은 계속 돌아요.

`CLAUDE.md`의 "자동 제어 규칙"을 장치 값 기준으로 나눈 표예요. **io7app이 자동으로 움직이는 건 팬(공기청정기)뿐**이고, 창문은 화면에서 추천만 해요.

| 규칙 (`CLAUDE.md`) | 필요한 값 | io7app 동작 | 화면 (웹·앱) |
|---|---|---|---|
| 1. 실내 PM2.5 나쁨 | 실내 PM2.5 | `purifier` on (정상이면 off) | 공기청정기 상태 |
| 2. CO₂ 높음 + 실외 양호 | 실내 CO₂, 실외 PM2.5 | 없음 | 창문 **열기 추천** |
| 3. CO₂ 높음 + 실외 나쁨 | 실내 CO₂, 실외 PM2.5 | `purifier` on | 창문 **닫기 추천** |
| 실외 나쁨 + 창문 열림 | 실외 PM2.5, 창문 상태 | 없음 | 창문 **닫기 추천** |
| 5. 모두 정상 | 위 값 | `purifier` off (절전) | 정상 |

- 팬은 규칙 1 **또는** 규칙 3이 켜라고 하면 켜요. 값이 없는 규칙은 판단에서 빠져요 (예: CO₂ 센서가 끊기면 규칙 3은 쉬고, 규칙 1만으로 판단).
- 창문 추천은 웹·앱이 `shared/rules.js`의 `recommendWindow()`로 계산해요. io7app이 따로 만들지 않아요.

- **기준값**은 `shared/rules.js`의 `THRESHOLDS`와 같은 값을 써요 (`indoorPm25Bad`, `co2High`, `outdoorPm25Bad`). io7app은 Python이라 직접 불러올 수 없으니, 바꿀 때는 **두 곳을 같이** 고쳐요.
- **히스테리시스:** 기준값 근처에서 켰다 껐다 반복하지 않게, 켜는 값과 끄는 값에 차이를 둬요. 실내 PM2.5는 35 이상에서 켜고 30 미만에서 꺼요. CO₂는 1,000 이상 / 900 미만, 실외 PM2.5는 36 이상 / 31 미만이에요.
- **실내 PM2.5를 모르면 끄지 않아요.** 켜는 규칙이 없어도 지금 상태를 유지해요.
- **같은 명령 반복 금지:** 이미 그 상태면 명령을 다시 보내지 않아요.
- **수동 우선:** `by: "user"` 명령을 보면 그 장치는 10분 동안 자동 제어를 멈춰요 (`rule_engine/app.py`의 `MANUAL_PAUSE_SEC`). 서버가 보내는 버튼·예약·반복 규칙 명령은 모두 `by: "user"`예요. 그래서 켜기 규칙도 10분 뒤에는 자동 제어가 다시 판단해요.
- 실외 값은 실외 센서가 끊기면 공공 API 값(서버가 받음)으로 대신할 수 있어요. 이 연결 방법은 구현할 때 정해요.

## 8-1. 가상 센서 (시연용 예비 수단)

센서가 고장 났을 때, 라파의 Rule 엔진(`rule_engine/app.py`)이 `indoor`·`outdoorpm` **대신** 2초마다 `status`를 보내요 (2분 10초 시나리오 반복: 바깥 좋음 → 규칙 2·1, 바깥 나쁨 → 규칙 3, 바깥 습함 → 실외 값을 공공 API로 바꿈). 값만 가짜이고 자동 제어·추천·화면은 실제 경로 그대로예요.

| 방향 | 토픽 | 페이로드 |
|---|---|---|
| 웹·앱 → 라파 (시작·정지) | `iot3/indoor/cmd/sim/fmt/json` | `{"d": {"sim": "start", "by": "user"}}` / `"stop"` |
| 라파 → 브로커 (값) | `indoor`·`outdoorpm`의 `status` | 평소 필드 + `"sim": 1` (`outdoorpm`은 `humidity`도) |
| 라파 → 브로커 (끝) | 위와 같음 | `{"d": {"sim": 0}}` |

- **자동으로 켜지지 않아요.** 사람이 웹 '장치 제어'나 앱 '설정'에서 켜야 시작하고, 10분 뒤 저절로 멈춰요.
- **시작하면 수동 조작으로 멈춘 자동 제어(8번 "수동 우선")가 바로 풀려요.** 가상 센서가 켜진 동안 팬을 직접 조작하면 다시 10분 멈춰요.
- `sim: 1`을 받는 동안 서버와 Rule 엔진은 `sim`이 없는 **진짜 센서 값을 무시해요.** `sim: 0`을 받거나 15초 동안 소식이 없으면 진짜 값으로 돌아가요.
- `/api/live`의 `virtual`이 `true`가 되고, 화면은 `LIVE` 대신 **"가상 센서"**로 표시해요.
- 센서 보드 펌웨어는 `sim` 필드를 쓰지 않아요.

## 9. 펌웨어·배선 메모

**공통**
- IO7FuPython 패턴을 따라요 (`IO7.md`). `main.py`는 `import device`만, 코드는 `device.py`에.
- **브로커 주소는 학교 라파의 내부 IP**예요 (EC2 주소가 아니에요). 많은 공유기가 안에서 자기 공인 주소로 다시 들어오는 연결을 지원하지 않아서예요. 라파 내부 IP는 바뀌지 않게 고정해 둬요.
- `device.cfg`, `wifi.cfg`는 깃에 올리지 않아요 (`.gitignore`에 등록됨).

**`window` (서보 + 리드 스위치)**
- 서보: 신호선은 ESP32 GPIO(PWM), **전원은 별도 5V**, **GND는 ESP32와 공통**. 움직인 뒤 PWM을 꺼서 떨림과 전력 소모를 줄여요.
- 리드 스위치: 한쪽은 GPIO(**내부 풀업**), 다른 쪽은 GND. 자석이 가까우면 0(닫힘), 멀면 1(열림).
- 펌웨어 맨 위 설정 `USE_REED = False`로 리드 스위치 사용 여부를 골라요.
  - `True`: `open` = 리드 스위치 값, `sensed: 1`
  - `False`: `open` = 서보에 마지막으로 보낸 위치, `sensed: 0`

**`purifier` (릴레이 + 팬)**
- 팬 전원은 릴레이로 켜고 꺼요. ESP32 핀으로 팬을 직접 켜지 않아요.
- 릴레이 모듈이 3.3V 신호로 동작하는지, LOW일 때 켜지는(active-low) 모듈인지 먼저 확인해요. 반대로 동작하면 펌웨어에서 값을 뒤집어요.

**센서**
- PMS7003: UART, SCD41: I2C. 단독 테스트 코드는 `sensor_test/`에 있어요.
- 보드에 `ca.pem`을 두지 않아요. IO7FuPython은 `ca.pem`이 있으면 TLS로 접속해서, 평문 브로커에 붙지 못해요 (브로커 로그에 `protocol error`).

## 9-1. 장치를 새로 붙일 때 (io7 등록)

장치는 **라파(엣지)에 붙이면 EC2(클라우드)에 자동으로 등록**돼요. **EC2 io7 관리 웹에서 직접 등록하지 않아요.**

- 라파 게이트웨이(`io7edge`)는 EC2가 알려 준 **"이 게이트웨이 소속(edge 타입)" 장치만** 값(`evt`)을 올리고 명령(`cmd`)을 내려요. 목록에 없는 장치를 보면 EC2에 등록 요청만 보내요.
- 관리 웹에서 같은 ID를 먼저 등록해 두면(일반 device 타입) 그 요청이 "이미 있는 이름"으로 **조용히 무시돼요.** 그러면 라파에서는 온라인인데 EC2·웹·앱에는 안 보이고, 명령도 안 내려가요. 가상 센서도 `indoor` 이름을 쓰므로 같이 안 돼요.
- 게이트웨이는 **EC2에 접속할 때만** 목록을 받아요. 그래서 새로 등록된 장치는 게이트웨이를 다시 켜야 넘어가요.

**순서 (라파에서)**
1. 보드의 `device.cfg`: `devId`는 2번 표의 ID 그대로, `broker`는 **라파 내부 IP**. 관리 웹 토큰은 필요 없어요 (로컬 브로커는 익명 접속).
2. 보드를 켜고 라파 브로커에 붙었는지 봐요: `docker exec mqtt mosquitto_sub -h localhost -t 'iot3/<장치ID>/#' -v -W 20`
3. 게이트웨이를 **두 번** 다시 켜요 (첫 번째: 자동 등록, 두 번째: 새 목록 받기).
   ```bash
   docker restart io7edge; sleep 15; docker restart io7edge
   sleep 5; docker logs --since 1m io7edge | grep Subscribing
   ```
   `Subscribing for <장치ID>`가 보이면 돼요.
4. 웹·앱에서 그 장치가 '연결됨'인지 확인해요.

**이미 관리 웹에 등록해 버렸다면:** 관리 웹에서 그 장치를 지우고 3번을 해요. EC2에서 `docker logs io7api 2>&1 | grep -i <장치ID>`에 `already registered`가 보이면 이 경우예요.

## 10. 테스트 명령

하드웨어 없이 서버·io7app·화면을 개발할 때 써요. 브로커에 인증이 있으면 `-h <주소> -u <사용자> -P <비밀번호>`를 붙여요.

- 라파·EC2에는 `mosquitto_pub`·`mosquitto_sub`가 따로 깔려 있지 않아요. 브로커 컨테이너 안에서 실행해요: `docker exec mqtt mosquitto_pub -h localhost -t … -m '…'` (EC2는 서버 계정 `-u`·`-P`도 붙여요).

- **학교 라파에서** 이벤트를 보내면 게이트웨이를 거쳐 EC2까지 올라가요. 장치 → EC2 전체 경로를 확인할 때 써요.
- **EC2에서** 구독하면 라파에서 올라온 이벤트가 보여요. 명령을 EC2에서 보내면 라파까지 내려가야 해요.
- 서버·화면만 개발할 때는 **로컬 Mosquitto**(내 컴퓨터)에 보내고 `MQTT_URL`을 로컬로 바꿔서 써도 돼요.

```bash
# 전체 토픽 지켜보기
mosquitto_sub -v -t 'iot3/#'

# 실내: 정상
mosquitto_pub -t iot3/indoor/evt/status/fmt/json -m '{"d":{"pm25":12,"pm10":20,"co2":620,"temperature":23.5,"humidity":46}}'

# 실내: CO₂ 높음
mosquitto_pub -t iot3/indoor/evt/status/fmt/json -m '{"d":{"pm25":12,"pm10":20,"co2":1250,"temperature":24,"humidity":45}}'

# 실외: 미세먼지 나쁨
mosquitto_pub -t iot3/outdoorpm/evt/status/fmt/json -m '{"d":{"pm25":58,"pm10":80}}'

# 창문·팬 상태 보고 흉내
mosquitto_pub -t iot3/window/evt/status/fmt/json   -m '{"d":{"open":1,"sensed":0}}'
mosquitto_pub -t iot3/purifier/evt/status/fmt/json -m '{"d":{"power":0}}'

# 명령 보내기 (장치가 받는지 확인)
mosquitto_pub -t iot3/window/cmd/window/fmt/json       -m '{"d":{"window":"close","by":"user"}}'
mosquitto_pub -t iot3/purifier/cmd/purifier/fmt/json   -m '{"d":{"purifier":"on","by":"user"}}'
```

끊김 테스트: 위 값을 보낸 뒤 **15초 이상** 아무것도 보내지 않으면, 그 장치의 값만 화면에서 "센서 미연결"로 바뀌어야 해요.

## 11. 아직 정하지 않은 것

- [x] 학교 라파 내부 IP: `192.168.0.9` (공유기 DHCP 예약으로 고정할 것). 로컬 브로커는 익명 접속(io7 엣지 기본값)
- [x] 라파 게이트웨이 → EC2 io7 클라우드: `mqtt://<No-IP 도메인>:1883`, 게이트웨이 `gateway1`(type gateway). 장치는 게이트웨이가 자동 등록 — EC2 콘솔에 같은 ID를 직접 등록해 두면 자동 등록이 막혀요
- [x] EC2 io7 콘솔에서 앱 계정 발급 (서버 `MQTT_USER`, `MQTT_PASS`)
- [x] 장치 4개(`indoor`, `outdoorpm`, `window`, `purifier`) 게이트웨이 자동 등록 확인 (2026-12-18, 9-1번 순서)
- [ ] 실외 고습 판단: `outdoorpm`(PMS7003)에는 습도가 없어서(습도는 `indoor`의 SCD41만) 지금은 고습이어도 실외 센서 값을 그대로 씀. 기상청 습도로 판단할지 정하기
- [ ] 서보 열림·닫힘 각도 (미니어처에 맞춰 조정)
- [x] 히스테리시스 값, 수동 조작 후 자동 제어 멈춤 시간 (8번)
- [ ] 미니어처 시연용 기준값 (실제 환경에 맞춰 조정)
