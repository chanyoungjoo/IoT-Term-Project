# PMS7003 → USB 시리얼로 'PM,<pm1>,<pm25>,<pm10>' 한 줄씩 출력 (ESP32, MicroPython)
# 배선: 센서 TX → GPIO17, 센서 RX → GPIO16, VCC → 5V(VIN), GND → GND
# ESP32에 main.py 이름으로 저장하면 전원을 넣자마자 자동 실행됨
from machine import UART
import time

uart = UART(2, baudrate=9600, rx=17, tx=16, timeout=1000)   # 센서 기본 속도 9600bps


def read_frame():
    """32바이트 프레임 하나를 읽어 (PM1.0, PM2.5, PM10) 대기환경 기준값 반환"""
    while True:
        if uart.read(1) != b'\x42':          # 시작 바이트 1
            continue
        if uart.read(1) != b'\x4d':          # 시작 바이트 2
            continue
        rest = uart.read(30)
        if rest is None or len(rest) != 30:
            continue
        frame = b'\x42\x4d' + rest
        if sum(frame[:30]) & 0xFFFF != (frame[30] << 8) | frame[31]:   # 체크섬
            continue
        return ((frame[10] << 8) | frame[11],
                (frame[12] << 8) | frame[13],
                (frame[14] << 8) | frame[15])


print('PMS7003 예열 30초...')
time.sleep(30)

while True:
    pm1, pm25, pm10 = read_frame()
    print(f'PM,{pm1},{pm25},{pm10}')         # dashboard.html이 읽는 형식
    time.sleep(2)
