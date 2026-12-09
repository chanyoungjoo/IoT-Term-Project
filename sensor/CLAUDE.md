# sensor/ — 센서 펌웨어 (ESP32 MicroPython) + 테스트 대시보드

루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.

## 하드웨어 기준

| 센서 | 전원 | 통신 | ESP32 핀 (현재 배선) |
|---|---|---|---|
| PMS7003 (+ 인터페이스 보드) | **5V (VIN)** | UART 9600bps | `rx=17, tx=16` (센서 TX → GPIO17) |
| SCD41 | **3.3V** | I2C, 주소 0x62, 100kHz | SDA GPIO21, SCL GPIO22 |

## 규칙

- 코드는 **MicroPython**이다. CPython 전용 문법·모듈(typing, dataclasses, pathlib 등)을 쓰지 않는다.
- 펌웨어는 ESP32에 `main.py` 이름으로 올린다 (리셋 시 자동 실행). 업로드는 사용자가 MicroPico로 한다.
- USB 출력 형식은 대시보드와 맞춘다: `PM,<pm1>,<pm25>,<pm10>` / `CO2,<ppm>,<온도>,<습도>`. 형식을 바꾸면 `dashboard.html`의 `parseLine()`도 같이 바꾼다.
- 센서 프로토콜(프레임·명령 코드·변환식·CRC)을 바꿀 때는 데이터시트를 근거로 하고, 근거를 주석에 남긴다.
  - PMS7003: 32바이트 프레임(`0x42 0x4D`), 체크섬 = 앞 30바이트 합, 대기환경 기준값은 바이트 10~15
  - SCD41: start 0x21B1, read 0xEC05, ready 0xE4B8, stop 0x3F86, CRC-8(0x31, 초기값 0xFF)
- 사람이 읽는 안내 문구는 영어로 쓴다 (MicroPico 터미널에서 한글이 깨짐). 데이터 줄은 숫자·영어만.
- `dashboard.html`은 외부 라이브러리 없이 한 파일로 유지한다 (Chrome Web Serial).

## io7 장치 펌웨어 (IO7FuPython)

센서값을 MQTT로 보내는 펌웨어는 IO7FuPython으로 만들고, 루트 `IO7.md` 2장의 패턴을 참고한다
(`main.py`에는 `import device`만, 이벤트는 `{'d': ...}`로 감싸기, 실제 핀 상태 보고).
`device.cfg`·`wifi.cfg`에는 토큰·Wi-Fi 비밀번호가 들어 있으므로 커밋하지 않는다.

## 검증

```bash
python3 -m py_compile *.py     # 문법 검사 (CI에서도 실행). 실제 동작은 보드에서만 확인 가능
```
