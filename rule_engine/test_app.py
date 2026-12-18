# Rule 엔진 테스트: python3 -m unittest discover -s rule_engine (io7app·브로커 없이 실행)
import pathlib
import re
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import app


class RuleEngineTest(unittest.TestCase):
    def setUp(self):
        self.now = 1000.0
        self.sent = []
        self.engine = app.RuleEngine(self.sent.append, clock=lambda: self.now)

    def indoor(self, **data):
        self.engine.on_status("indoor", data)

    def outdoor(self, pm25):
        self.engine.on_status("outdoorpm", {"pm25": pm25})

    def test_켜는_값이_rules_js와_같다(self):
        js = (pathlib.Path(__file__).parents[1] / "shared/rules.js").read_text(encoding="utf-8")
        for name, limits in (("indoorPm25Bad", app.INDOOR_PM25), ("co2High", app.CO2), ("outdoorPm25Bad", app.OUTDOOR_PM25)):
            self.assertEqual(int(re.search(rf"{name}: (\d+)", js)[1]), limits[0], name)

    def test_규칙1_켜고_끄는_값이_다르다(self):
        for pm in (34, 35, 34, 30, 29, 34):
            self.indoor(pm25=pm)
        self.assertEqual(self.sent, ["off", "on", "off"])  # 34 끔, 35 켬, 30까지 유지, 29 끔, 34 유지

    def test_규칙3_CO2_높고_실외_나쁘면_켠다(self):
        self.outdoor(50)
        self.indoor(pm25=10, co2=1200)
        self.assertEqual(self.sent, ["on"])

    def test_CO2만_높으면_켜지_않는다(self):
        self.outdoor(10)
        self.indoor(pm25=10, co2=1200)
        self.assertEqual(self.sent, ["off"])

    def test_실외값이_없으면_규칙3만_쉰다(self):
        self.indoor(pm25=10, co2=1200)
        self.indoor(pm25=40, co2=1200)
        self.assertEqual(self.sent, ["off", "on"])

    def test_실내_PM을_모르면_끄지_않는다(self):
        self.indoor(pm25=40)
        self.indoor(co2=500)
        self.assertEqual(self.sent, ["on"])

    def test_끊긴_값은_쓰지_않는다(self):
        self.outdoor(50)
        self.now += app.STALE_SEC + 1
        self.indoor(pm25=10, co2=1200)
        self.assertEqual(self.sent, ["off"])

    def test_보고된_상태가_다르면_다시_보낸다(self):
        self.indoor(pm25=40)
        self.engine.on_status("purifier", {"power": 1})
        self.assertEqual(self.sent, ["on"])
        self.engine.on_status("purifier", {"power": 0})  # 보드 재부팅
        self.assertEqual(self.sent, ["on", "on"])

    def test_수동_조작_뒤에는_잠시_멈춘다(self):
        self.indoor(pm25=40)
        self.engine.on_command({"purifier": "on", "by": "auto"})  # 자기 명령은 무시
        self.engine.on_command({"purifier": "off", "by": "user"})
        self.indoor(pm25=40)
        self.assertEqual(self.sent, ["on"])
        self.now += app.MANUAL_PAUSE_SEC
        self.indoor(pm25=40)
        self.assertEqual(self.sent, ["on", "on"])


class VirtualSensorTest(unittest.TestCase):
    def setUp(self):
        self.now = 1000.0
        self.out = []
        self.sent = []
        clock = lambda: self.now
        self.engine = app.RuleEngine(self.sent.append, clock=clock)

        def publish(device, data):
            self.out.append((device, data))
            self.engine.on_status(device, data)
        self.sensor = app.VirtualSensor(publish, clock=clock)

    def run_for(self, sec):
        for _ in range(sec // app.SIM_SEC):
            self.now += app.SIM_SEC
            self.sensor.tick()

    def test_켜기_전에는_아무것도_보내지_않는다(self):
        self.run_for(60)
        self.sensor.on_command({"sim": "stop"})
        self.assertEqual(self.out, [])

    def test_한_바퀴_동안_팬이_규칙1과_규칙3으로_한_번씩_켜졌다_꺼진다(self):
        self.sensor.on_command({"sim": "start"})
        self.run_for(app.SIM_POINTS[-1][0])
        self.assertEqual(self.sent, ["off", "on", "off", "on", "off"])
        co2 = [d["co2"] for dev, d in self.out if dev == "indoor"]
        self.assertTrue(max(co2) > app.CO2[0] + 200 and min(co2) < 650)
        # 창문 열기 추천: CO2 높고 PM2.5는 정상인 구간이 있어야 한다 (누를 시간 25초 이상)
        pairs = list(zip([d for dev, d in self.out if dev == "indoor"], [d for dev, d in self.out if dev == "outdoorpm"]))
        high = [o["pm25"] for d, o in pairs if d["co2"] >= app.CO2[0] and d["pm25"] < app.INDOOR_PM25[0]]
        self.assertGreaterEqual(sum(o < app.OUTDOOR_PM25[0] for o in high) * app.SIM_SEC, 25)
        # 창문 닫기 추천 + 규칙 3: CO2 높고 실외가 나쁜 구간
        self.assertGreaterEqual(sum(o >= app.OUTDOOR_PM25[0] for o in high) * app.SIM_SEC, 25)

    def test_습한_장면은_습도를_따라_실외_값이_오르다가_기준을_넘는다(self):
        js = (pathlib.Path(__file__).parents[1] / "shared/rules.js").read_text(encoding="utf-8")
        limit = int(re.search(r"outdoorHumidityHigh: (\d+)", js)[1])
        rows = [app.sim_values(t)[2:] for t in range(100, app.SIM_POINTS[-1][0], app.SIM_SEC)]  # 실외 PM2.5, 실외 습도
        humid = [pm for pm, h in rows if h >= limit]
        self.assertGreaterEqual(len(humid) * app.SIM_SEC, 14)  # 화면을 보며 설명할 시간
        rising = [r for r in rows if r[1] < limit][:6]
        self.assertEqual(rising, sorted(rising))  # 습도와 센서 값이 함께 오른다
        self.assertLess(max(pm for pm, _ in rows), app.OUTDOOR_PM25[1])  # 라파와 화면의 판단이 갈리지 않게

    def test_켜져_있는_동안_진짜_센서_값은_무시한다(self):
        self.sensor.on_command({"sim": "start"})
        self.engine.on_status("indoor", {"pm25": 80})
        self.assertEqual(self.sent, ["off"])
        self.sensor.on_command({"sim": "stop"})
        self.engine.on_status("indoor", {"pm25": 80})
        self.assertEqual(self.sent, ["off", "on"])

    def test_잊어도_10분_뒤_멈춘다(self):
        self.sensor.on_command({"sim": "start"})
        self.run_for(app.SIM_STOP_SEC)
        self.assertEqual(self.out[-1], ("outdoorpm", {"sim": 0}))
        n = len(self.out)
        self.run_for(60)
        self.assertEqual(len(self.out), n)


class MainTest(unittest.TestCase):
    def test_io7app이_부르는_방식대로_불러도_동작한다(self):
        handlers, injects, out, cmds = {}, [], [], []

        class FakeApp:
            def on(self, topic):
                return lambda fn: handlers.setdefault(topic, fn)

            def on_event(self, device, event):
                return self.on(f"iot3/{device}/evt/{event}/fmt/json")

            def inject(self, every):
                return lambda fn: injects.append(fn)

            def publish(self, topic, payload):
                out.append((topic, payload))

            def send_cmd(self, device, cmd, data):
                cmds.append(data)

            def run(self):
                handlers["iot3/purifier/cmd/purifier/fmt/json"]({"purifier": "on", "by": "user"})
                handlers["iot3/indoor/evt/status/fmt/json"]({"pm25": 12})
                assert cmds == []  # 수동 조작 뒤에는 자동 제어가 멈춰 있다
                handlers["iot3/indoor/cmd/sim/fmt/json"]({"sim": "start", "by": "user"})
                handlers["iot3/indoor/evt/status/fmt/json"](out[0][1]["d"])
                injects[0](None)  # io7app 0.2.0은 주기 함수에 payload 하나를 넘긴다

        with mock.patch.dict(sys.modules, io7app=types.SimpleNamespace(App=FakeApp)):
            app.main()
        self.assertEqual([t for t, _ in out], ["iot3/indoor/evt/status/fmt/json", "iot3/outdoorpm/evt/status/fmt/json"] * 2)
        self.assertEqual(out[0][1]["d"]["sim"], 1)
        self.assertEqual(cmds, [{"purifier": "off", "by": "auto"}])  # 가상 센서를 시작하면 멈춤이 풀린다


if __name__ == "__main__":
    unittest.main()
