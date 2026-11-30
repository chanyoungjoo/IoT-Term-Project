# SCD41 → USB 시리얼로 'CO2,<ppm>,<온도>,<습도>' 한 줄씩 출력 (ESP32, MicroPython)
# 배선: VCC → 3.3V, GND → GND, SDA → GPIO21, SCL → GPIO22
# ESP32에 main.py 이름으로 저장하면 전원을 넣자마자 자동 실행됨
from machine import I2C, Pin
import time

ADDR = 0x62
i2c = I2C(0, sda=Pin(21), scl=Pin(22), freq=100_000)
print('I2C 장치:', i2c.scan())               # [98]이 보이면 배선 OK


def crc8(data):
    """Sensirion CRC-8 (다항식 0x31, 초기값 0xFF)"""
    crc = 0xFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = ((crc << 1) ^ 0x31) & 0xFF if crc & 0x80 else (crc << 1) & 0xFF
    return crc


def send(cmd):
    i2c.writeto(ADDR, bytes([cmd >> 8, cmd & 0xFF]))


def read_words(cmd, n):
    send(cmd)
    time.sleep_ms(1)
    raw = i2c.readfrom(ADDR, 3 * n)
    words = []
    for i in range(n):
        chunk = raw[3 * i: 3 * i + 2]
        if crc8(chunk) != raw[3 * i + 2]:
            raise ValueError('CRC 오류')
        words.append((chunk[0] << 8) | chunk[1])
    return words


send(0x3F86)                                 # stop_periodic_measurement
time.sleep_ms(500)
send(0x21B1)                                 # start_periodic_measurement (5초마다 갱신)
print('SCD41 측정 시작')

while True:
    time.sleep(5)
    try:
        if read_words(0xE4B8, 1)[0] & 0x07FF == 0:      # 데이터 준비 안 됨
            continue
        co2, t_raw, rh_raw = read_words(0xEC05, 3)
        temp = -45 + 175 * t_raw / 65535
        hum = 100 * rh_raw / 65535
        print(f'CO2,{co2},{temp:.1f},{hum:.1f}')        # dashboard.html이 읽는 형식
    except Exception as e:
        print('읽기 실패:', e)
