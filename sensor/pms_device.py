# AirClass PMS7003 장치 펌웨어 (ESP32 + MicroPython)
# - USE_IO7 = False: Wi-Fi·io7 없이 터미널에 값만 출력 (배선·센서 확인용)
# - USE_IO7 = True : io7로 status {"d": {"pm25": 정수, "pm10": 정수}} 전송 (MQTT.md 4장)
#   이때는 device.py로 올리고 main.py에 import device, device.cfg의 devId는 indoorpm/outdoorpm
# 배선 (PMS7003 인터페이스 보드 -> ESP32)
#   VCC -> 5V(VIN), GND -> GND, TX -> GPIO17, RX -> GPIO16, SET/RESET -> 연결 안 함
from machine import UART
import json
import time

USE_IO7 = False       # True로 바꾸면 Wi-Fi + io7 전송
PRINT_MS = 2000       # USE_IO7 = False일 때 출력 주기

UART_ID = 2
PIN_RX = 17           # ESP32가 받는 핀 = 센서 TX
PIN_TX = 16           # ESP32가 보내는 핀 = 센서 RX
WARMUP_MS = 30000     # 데이터시트: 팬이 돌기 시작하고 30초 뒤부터 값이 안정됨
STALE_MS = 10000      # 이 시간 동안 새 프레임이 없으면 센서 값이 없는 것으로 본다

# PMS7003 데이터시트: 32바이트 프레임, 시작 0x42 0x4D, 프레임 길이(2~3번째 바이트) 28,
# 체크섬 = 앞 30바이트 합(하위 16비트), 대기환경 기준 PM1.0/PM2.5/PM10 = 바이트 10~15
FRAME_LEN = 32
START = b'\x42\x4d'


def parse_frames(buf):
    """buf에서 완성된 프레임을 모두 읽고 (마지막 유효값 또는 None, 남은 바이트)를 돌려준다"""
    latest = None
    while True:
        i = buf.find(START)
        if i < 0:
            # 끝 바이트가 0x42면 다음에 들어올 0x4D와 이어질 수 있어 남겨 둔다
            return latest, (buf[-1:] if buf[-1:] == b'\x42' else b'')
        if len(buf) - i < FRAME_LEN:
            return latest, buf[i:]
        f = buf[i:i + FRAME_LEN]
        if ((f[2] << 8) | f[3]) == 28 and (sum(f[:30]) & 0xFFFF) == ((f[30] << 8) | f[31]):
            latest = ((f[10] << 8) | f[11], (f[12] << 8) | f[13], (f[14] << 8) | f[15])
            buf = buf[i + FRAME_LEN:]
        else:
            buf = buf[i + 2:]   # 깨진 프레임: 다음 시작 바이트부터 다시 찾는다


uart = UART(UART_ID, baudrate=9600, rx=PIN_RX, tx=PIN_TX, timeout=0)

if USE_IO7:
    from IO7FuPython import ConfiguredDevice
    import uComMgr32
    nic = uComMgr32.startWiFi('pms')     # wifi.cfg로 Wi-Fi 연결
    device = ConfiguredDevice()          # device.cfg로 설정 (broker, devId, token)
    device.connect()                     # 접속 실패하면 라이브러리가 보드를 재시작한다
    interval = device.meta['pubInterval']
else:
    device = None
    interval = PRINT_MS
    print('io7 off: printing values only (Ctrl+C to stop)')

bootAt = time.ticks_ms()
buf = b''
latest = None          # (pm1, pm25, pm10)
lastFrameAt = None
lastOut = time.ticks_ms() - interval
print('PMS7003 warming up 30s... (values in the first 30s may be unstable)')

while True:
    if device and not device.loop():  # GPIO0 버튼을 누르면 False -> REPL로 빠진다
        break

    n = uart.any()
    if n:
        chunk = uart.read(n)
        if chunk:
            values, buf = parse_frames(buf + chunk)
            if values:
                latest = values
                lastFrameAt = time.ticks_ms()

    now = time.ticks_ms()
    if time.ticks_diff(now, lastOut) >= interval:
        lastOut = now
        if latest is None or time.ticks_diff(now, lastFrameAt) > STALE_MS:
            if time.ticks_diff(now, bootAt) > STALE_MS:
                print('no data from PMS7003. check TX/RX wiring and 5V power')
        else:
            pm1, pm25, pm10 = latest
            print('PM,%d,%d,%d' % (pm1, pm25, pm10))        # sensor/dashboard.html 형식
            if device and time.ticks_diff(now, bootAt) >= WARMUP_MS:
                device.publishEvent('status', json.dumps({'d': {'pm25': pm25, 'pm10': pm10}}))

    time.sleep_ms(20)
