# AirClass 공기 센서 펌웨어 (ESP32 + MicroPython): PMS7003(미세먼지) + SCD41(CO2·온습도)
# - USE_IO7 = False: Wi-Fi·io7 없이 터미널에 값만 출력 (배선·센서 확인용)
# - USE_IO7 = True : io7로 5초마다 status 이벤트 전송 (MQTT.md 4장). device.py로 올리고 main.py에는 import device
#     실내 보드: device.cfg의 devId = indoor,    USE_SCD41 = True
#                {"d": {"pm25": 18, "pm10": 25, "co2": 820, "temperature": 23.5, "humidity": 46.2}}
#     실외 보드: device.cfg의 devId = outdoorpm, USE_SCD41 = False -> {"d": {"pm25": 41, "pm10": 60}}
#     창문 보드: device.cfg의 devId = window, USE_WINDOW = True (창문 명령 수신)
#   센서 하나가 값을 못 읽으면 그 센서 필드만 빼고 보내고, 둘 다 없으면 보내지 않는다 (예전 값을 반복하지 않음)
# 배선 (-> ESP32)
#   PMS7003 인터페이스 보드: VCC -> 5V(VIN), GND -> GND, TX -> GPIO17, RX -> GPIO16, SET/RESET -> 연결 안 함
#   SCD41 모듈: VCC -> 3.3V, GND -> GND, SDA -> GPIO21, SCL -> GPIO22
# 터미널 출력 (sensor/dashboard.html 형식): PM,<pm1>,<pm25>,<pm10> / CO2,<ppm>,<온도>,<습도>
from machine import UART, I2C, Pin, PWM
import json
import time

USE_IO7 = True        # Wi-Fi + io7 전송 및 장치 명령 수신
USE_SCD41 = True      # SCD41이 없는 보드(실외)는 False
USE_WINDOW = True     # 자석 센서와 서보가 연결된 보드는 True
PIN_REED = 15
PIN_SERVO = 18
CLOSED_PULSE_US = 1000
OPEN_PULSE_US = 1900
REED_DEBOUNCE_MS = 20
PRINT_MS = 2000       # USE_IO7 = False일 때 PM 출력 주기
STALE_MS = 10000      # 이 시간 동안 새 값이 없으면 그 센서 값은 없는 것으로 본다

# ---------- PMS7003 ----------
UART_ID = 2
PIN_RX = 17           # ESP32가 받는 핀 = 센서 TX
PIN_TX = 16           # ESP32가 보내는 핀 = 센서 RX
WARMUP_MS = 30000     # 데이터시트: 팬이 돌기 시작하고 30초 뒤부터 값이 안정됨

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


# ---------- SCD41 ----------
# SCD41 데이터시트: I2C 주소 0x62, 명령은 16비트, 응답은 [MSB, LSB, CRC] 단위
#   start_periodic_measurement 0x21B1 (5초마다 새 값), read_measurement 0xEC05 (1ms 뒤 읽기),
#   get_data_ready_status 0xE4B8 (하위 11비트가 0이 아니면 준비됨), stop_periodic_measurement 0x3F86 (500ms 대기)
#   CRC-8 다항식 0x31, 초기값 0xFF / 온도 = -45 + 175 * raw / 65535, 습도 = 100 * raw / 65535
SCD_ADDR = 0x62
PIN_SDA = 21
PIN_SCL = 22
SCD_POLL_MS = 1000    # 새 값이 준비됐는지 확인하는 주기
SCD_RESTART_MS = 15000  # 새 값이 이 시간 동안 없으면 측정을 다시 시작한다 (선이 빠졌다가 돌아온 경우)


def crc8(data):
    crc = 0xFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = ((crc << 1) ^ 0x31) & 0xFF if crc & 0x80 else (crc << 1) & 0xFF
    return crc


def scd_cmd(cmd):
    i2c.writeto(SCD_ADDR, bytes([cmd >> 8, cmd & 0xFF]))


def scd_read(cmd, n):
    """명령을 보내고 16비트 값 n개를 CRC 확인 후 돌려준다"""
    scd_cmd(cmd)
    time.sleep_ms(1)
    raw = i2c.readfrom(SCD_ADDR, 3 * n)
    words = []
    for k in range(n):
        w = raw[3 * k:3 * k + 2]
        if crc8(w) != raw[3 * k + 2]:
            raise ValueError('SCD41 CRC error')
        words.append((w[0] << 8) | w[1])
    return words


def scd_start():
    """측정을 처음부터 다시 시작한다. 성공하면 True"""
    try:
        scd_cmd(0x3F86)           # 이미 측정 중이면 멈춤
        time.sleep_ms(500)
        scd_cmd(0x21B1)           # 주기 측정 시작
        return True
    except OSError:
        return False


def fresh(at, now):
    return at is not None and time.ticks_diff(now, at) <= STALE_MS


def move_servo(open_value):
    pulse_us = OPEN_PULSE_US if open_value else CLOSED_PULSE_US
    servo.duty_u16(round(pulse_us * 65535 / 20000))  # 50Hz
    print('WINDOW,%d' % open_value)


def handleCommand(topic, msg):
    """io7 창문 명령을 받아 서보를 움직인다. 실제 상태는 리드 스위치로 보고한다."""
    if not USE_WINDOW:
        return
    try:
        payload = json.loads(str(msg, 'utf8'))
        command = payload.get('d', {}).get('window')
    except (TypeError, ValueError):
        print('invalid window command')
        return

    print('window command:', command)
    if command == 'open':
        move_servo(1)
    elif command == 'close':
        move_servo(0)


# ---------- 시작 ----------
uart = UART(UART_ID, baudrate=9600, rx=PIN_RX, tx=PIN_TX, timeout=0)
i2c = I2C(0, sda=Pin(PIN_SDA), scl=Pin(PIN_SCL), freq=100000) if USE_SCD41 else None

if USE_WINDOW:
    reed = Pin(PIN_REED, Pin.IN, Pin.PULL_UP)
    servo = PWM(Pin(PIN_SERVO), freq=50, duty_u16=0)
    window_open = candidate = reed.value()
    candidate_since = time.ticks_ms()
    move_servo(window_open)

if USE_IO7:
    from IO7FuPython import ConfiguredDevice
    import uComMgr32
    nic = uComMgr32.startWiFi('air')     # wifi.cfg로 Wi-Fi 연결
    device = ConfiguredDevice()          # device.cfg로 설정 (broker, devId, token)
    if USE_WINDOW:
        device.setUserCommand(handleCommand)
    device.connect()                     # 접속 실패하면 라이브러리가 보드를 재시작한다
    interval = device.meta['pubInterval']
else:
    device = None
    interval = PRINT_MS
    print('io7 off: printing values only (Ctrl+C to stop)')

if USE_SCD41:
    print('SCD41 start:', 'ok' if scd_start() else 'not found (check SDA/SCL and 3.3V)')
print('PMS7003 warming up 30s... (values in the first 30s may be unstable)')

bootAt = time.ticks_ms()
buf = b''
pm = None              # PMS7003 (pm1, pm25, pm10)
pmAt = None
co2 = None             # SCD41 (ppm, 온도, 습도)
co2At = None
lastOut = time.ticks_add(time.ticks_ms(), -interval)
lastPoll = time.ticks_ms()
lastScdTry = time.ticks_ms()

while True:
    if device and not device.loop():  # GPIO0 버튼을 누르면 False -> REPL로 빠진다
        break

    # PMS7003: 들어온 바이트만 읽는다 (기다리지 않음)
    n = uart.any()
    if n:
        chunk = uart.read(n)
        if chunk:
            values, buf = parse_frames(buf + chunk)
            if values:
                pm = values
                pmAt = time.ticks_ms()

    now = time.ticks_ms()
    window_changed = False
    if USE_WINDOW:
        current = reed.value()
        if current != candidate:
            candidate = current
            candidate_since = now
        if candidate != window_open and time.ticks_diff(now, candidate_since) >= REED_DEBOUNCE_MS:
            window_open = candidate
            move_servo(window_open)
            window_changed = True

    # SCD41: 1초마다 새 값이 있는지 보고, 있으면 읽어서 바로 출력
    if USE_SCD41 and time.ticks_diff(now, lastPoll) >= SCD_POLL_MS:
        lastPoll = now
        try:
            if scd_read(0xE4B8, 1)[0] & 0x07FF:
                ppm, t_raw, rh_raw = scd_read(0xEC05, 3)
                co2 = (ppm, -45 + 175 * t_raw / 65535, 100 * rh_raw / 65535)
                co2At = now
                print('CO2,%d,%.1f,%.1f' % co2)
        except (OSError, ValueError):
            pass
        last = co2At if co2At is not None else bootAt
        if time.ticks_diff(now, last) > SCD_RESTART_MS and time.ticks_diff(now, lastScdTry) > SCD_RESTART_MS:
            lastScdTry = now
            print('no data from SCD41. check SDA/SCL wiring and 3.3V power')
            scd_start()

    # 주기마다 PM 출력, io7 모드면 지금 있는 값만 모아 전송
    if time.ticks_diff(now, lastOut) >= interval or (device and window_changed):
        lastOut = now
        d = {}
        if fresh(pmAt, now):
            print('PM,%d,%d,%d' % pm)
            if time.ticks_diff(now, bootAt) >= WARMUP_MS:
                d['pm25'] = pm[1]
                d['pm10'] = pm[2]
        elif time.ticks_diff(now, bootAt) > STALE_MS:
            print('no data from PMS7003. check TX/RX wiring and 5V power')
        if USE_SCD41 and fresh(co2At, now):
            d['co2'] = co2[0]
            d['temperature'] = round(co2[1], 1)
            d['humidity'] = round(co2[2], 1)
        if USE_WINDOW:
            d['open'] = window_open
            d['sensed'] = 1
        if device and d:
            device.publishEvent('status', json.dumps({'d': d}))

    time.sleep_ms(20)
