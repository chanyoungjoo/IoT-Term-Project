# AirClass Rule 엔진 (학교 라파에서 io7app으로 실행): 공기청정기(purifier)만 자동으로 켜고 끈다.
# + 시연용 가상 센서: 웹·앱에서 켜면 실내·실외 센서 대신 값을 보낸다 (MQTT.md 8-1번).
# 규칙은 MQTT.md 8번. 창문 명령은 보내지 않는다 (창문은 화면에서 추천만, 사람이 누른다).
import random
import threading
import time

# (켜는 값 이상, 끄는 값 미만). 켜는 값은 shared/rules.js의 THRESHOLDS와 같아야 한다 (test_app.py가 검사)
INDOOR_PM25 = (35, 30)
CO2 = (1000, 900)
OUTDOOR_PM25 = (36, 31)
STALE_SEC = 15            # 이 시간 동안 소식이 없으면 끊긴 장치로 본다 (MQTT.md 6번)
MANUAL_PAUSE_SEC = 10 * 60  # 사람이 조작한 뒤 자동 제어를 멈추는 시간 (시연 때는 60)


class RuleEngine:
    def __init__(self, send, clock=time.monotonic):
        self.send = send          # send("on" | "off")
        self.clock = clock
        self.last = {}            # 장치 ID → (status 값, 받은 시각)
        self.high = {}            # 값 이름 → 높음 여부 (두 기준 사이에서는 직전 판단 유지)
        self.commanded = None     # 마지막 명령. 공기청정기 상태를 모를 때 반복 전송을 막는 데 쓴다
        self.paused_until = None

    def on_status(self, device, data):
        before, at = self.last.get(device, ({}, 0))
        if before.get("sim") == 1 and "sim" not in data and self.clock() - at <= STALE_SEC:
            return  # 가상 센서가 켜져 있는 동안 진짜 센서 값은 무시 (값이 섞이지 않게)
        self.last[device] = (data, self.clock())
        self.evaluate()

    def on_command(self, data):
        """purifier 명령을 엿듣다가 사람이 보낸 것이면 자동 제어를 잠시 멈춘다."""
        if data.get("by") == "user":
            self.commanded = data.get("purifier")
            self.paused_until = self.clock() + MANUAL_PAUSE_SEC
            print(f"수동 조작({self.commanded}) → {MANUAL_PAUSE_SEC}초 동안 자동 제어 멈춤")

    def resume(self):
        """수동 조작으로 멈춘 자동 제어를 바로 다시 켠다 (가상 센서 시작 때)."""
        self.paused_until = None

    def value(self, device, field):
        """최근 값. 끊겼거나 숫자가 아니면 None (추측하지 않음)"""
        data, at = self.last.get(device, ({}, 0))
        v = data.get(field)
        is_number = isinstance(v, (int, float)) and not isinstance(v, bool)
        return v if is_number and self.clock() - at <= STALE_SEC else None

    def is_high(self, device, field, limits):
        """높음 True / 아님 False / 값 없음 None"""
        v = self.value(device, field)
        if v is None:
            return None
        on_at, off_below = limits
        key = (device, field)
        self.high[key] = v >= on_at or (self.high.get(key, False) and v >= off_below)
        return self.high[key]

    def evaluate(self):
        pm_high = self.is_high("indoor", "pm25", INDOOR_PM25)
        co2_high = self.is_high("indoor", "co2", CO2)
        outdoor_bad = self.is_high("outdoorpm", "pm25", OUTDOOR_PM25)
        if self.paused_until is not None and self.clock() < self.paused_until:
            return

        if pm_high or (co2_high and outdoor_bad):   # 규칙 1 또는 규칙 3
            want = "on"
        elif pm_high is False:                      # 실내 PM2.5가 정상인 걸 확인했을 때만 끈다
            want = "off"
        else:
            return                                  # 실내 PM2.5를 모르면 지금 상태 유지

        power = self.value("purifier", "power")     # 장치가 보고한 실제 상태가 우선
        current = self.commanded if power is None else ("on" if power == 1 else "off")
        if want != current:
            self.commanded = want
            print(f"공기청정기 {want} (실내 PM2.5 높음={pm_high}, CO2 높음={co2_high}, 실외 나쁨={outdoor_bad})")
            self.send(want)


# 가상 센서 시나리오: (초, CO2, 실내 PM2.5, 실외 PM2.5, 실외 습도). 사이 값은 직선으로 잇고, 끝나면 처음부터 반복한다
# 장면 1 (0~60초, 바깥 좋음): 3초쯤 창문 열기 추천(규칙 2) → 35초쯤 팬 켜짐(규칙 1) → 53초쯤 팬 꺼짐
# 장면 2 (60~100초, 바깥 나쁨): 63초쯤 팬 켜짐 + 창문이 열려 있으면 닫기 추천(규칙 3) → 93초쯤 팬 꺼짐
# 장면 3 (100~130초, 바깥 습함): 습도를 따라 실외 센서가 실제보다 높게 재다가(12 → 30), 114초쯤 80%를 넘어 화면이 공공 API 값으로 바뀐다 (rules.js pickOutdoorPm)
#   실외는 36 미만으로 둔다: 라파는 습도를 보지 않아서, 넘으면 라파(실외 나쁨)와 화면(공공 API)의 판단이 갈린다
SIM_POINTS = [
    (0, 600, 12, 12, 50), (5, 1300, 12, 12, 50), (30, 1200, 12, 12, 50), (38, 800, 55, 12, 50), (48, 700, 50, 12, 50), (55, 600, 20, 12, 50),
    (60, 600, 12, 12, 50), (65, 1300, 12, 60, 50), (90, 1200, 12, 60, 50), (96, 600, 12, 12, 50), (100, 600, 12, 12, 50),
    (106, 600, 12, 20, 70), (112, 600, 12, 25, 78), (114, 600, 12, 30, 90), (128, 600, 12, 30, 90), (130, 600, 12, 12, 50),
]
SIM_SEC = 2              # 보내는 주기 (짧은 시나리오라 진짜 센서의 5초보다 자주)
SIM_STOP_SEC = 10 * 60   # 끄는 걸 잊어도 이 시간 뒤에 멈춘다


def sim_values(t):
    t %= SIM_POINTS[-1][0]
    for (t0, *a), (t1, *b) in zip(SIM_POINTS, SIM_POINTS[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            return [x + (y - x) * k for x, y in zip(a, b)]


class VirtualSensor:
    def __init__(self, publish, clock=time.monotonic):
        self.publish = publish    # publish(장치 ID, 값)
        self.clock = clock
        self.started = None       # 켜져 있으면 시작 시각
        self.lock = threading.Lock()  # 주기 전송과 정지가 겹쳐서, 멈춘 뒤에 값이 나가지 않게

    def on_command(self, data):
        with self.lock:
            if data.get("sim") == "start":
                self.started = self.clock()
                print("가상 센서 시작")
                self._send()
            elif data.get("sim") == "stop" and self.started is not None:
                self._stop()

    def tick(self):
        with self.lock:
            if self.started is None:
                return
            if self.clock() - self.started >= SIM_STOP_SEC:
                self._stop()
            else:
                self._send()

    def _send(self):
        co2, pm25, outdoor, out_humidity = sim_values(self.clock() - self.started)
        co2, pm25 = round(co2 + random.uniform(-8, 8)), round(pm25 + random.uniform(-1, 1))
        self.publish("indoor", {"pm25": pm25, "pm10": round(pm25 * 1.4), "co2": co2, "temperature": 23.5, "humidity": 46, "sim": 1})
        self.publish("outdoorpm", {"pm25": round(outdoor), "pm10": round(outdoor * 1.4), "humidity": round(out_humidity), "sim": 1})

    def _stop(self):
        self.started = None
        print("가상 센서 정지")
        for device in ("indoor", "outdoorpm"):
            self.publish(device, {"sim": 0})  # 끝났다고 알려야 바로 진짜 센서 값으로 돌아간다


def main():
    from io7app import App  # 여기서 불러와야 io7app 없이도(CI) 규칙만 테스트할 수 있다

    app = App()
    engine = RuleEngine(lambda v: app.send_cmd("purifier", "purifier", {"purifier": v, "by": "auto"}))

    @app.on_event("indoor", "status")
    def indoor(data):
        engine.on_status("indoor", data)

    @app.on_event("outdoorpm", "status")
    def outdoor(data):
        engine.on_status("outdoorpm", data)

    @app.on_event("purifier", "status")
    def purifier(data):
        engine.on_status("purifier", data)

    @app.on("iot3/purifier/cmd/purifier/fmt/json")
    def purifier_cmd(data):
        engine.on_command(data)

    # 앱은 원래 이벤트를 보내지 않지만, 여기서는 센서를 대신한다 (엣지 브로커는 익명 접속이라 보낼 수 있다)
    sensor = VirtualSensor(lambda dev, d: app.publish(f"iot3/{dev}/evt/status/fmt/json", {"d": d}))

    @app.on("iot3/indoor/cmd/sim/fmt/json")
    def sim_cmd(data):
        if data.get("sim") == "start":
            engine.resume()  # 조금 전에 버튼을 눌렀어도 시연에서는 자동 제어가 바로 보이게
        sensor.on_command(data)

    @app.inject(every=SIM_SEC)
    def sim_tick(_payload):  # io7app이 주기 함수에 payload를 넘긴다
        sensor.tick()

    print("Rule 엔진 시작")
    app.run()


if __name__ == "__main__":
    main()
