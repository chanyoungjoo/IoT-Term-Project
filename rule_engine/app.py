# AirClass Rule 엔진 (학교 라파에서 io7app으로 실행): 공기청정기(purifier)만 자동으로 켜고 끈다.
# 규칙은 MQTT.md 8번. 창문 명령은 보내지 않는다 (창문은 화면에서 추천만, 사람이 누른다).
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
        self.last[device] = (data, self.clock())
        self.evaluate()

    def on_command(self, data):
        """purifier 명령을 엿듣다가 사람이 보낸 것이면 자동 제어를 잠시 멈춘다."""
        if data.get("by") == "user":
            self.commanded = data.get("purifier")
            self.paused_until = self.clock() + MANUAL_PAUSE_SEC
            print(f"수동 조작({self.commanded}) → {MANUAL_PAUSE_SEC}초 동안 자동 제어 멈춤")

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

    print("Rule 엔진 시작")
    app.run()


if __name__ == "__main__":
    main()
