# Rule 엔진 테스트: python3 -m unittest discover -s rule_engine (io7app·브로커 없이 실행)
import pathlib
import re
import sys
import unittest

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


if __name__ == "__main__":
    unittest.main()
