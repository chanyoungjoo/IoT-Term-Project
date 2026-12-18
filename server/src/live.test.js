// live.js 자가 검사: node --test src/live.test.js (공공 API 키 없음, 브로커 접속 없음 → 네트워크 안 씀)
import { pickOutdoorPm } from '../../shared/rules.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { isLivePayload, liveView } from '../../shared/live.js';

delete process.env.DATA_GO_KR_KEY;
const { getLive } = await import('./live.js');
const { record, clearForTest, OFFLINE_MS } = await import('./mqtt.js');

const T0 = Date.parse('2026-12-11T03:00:00Z');
const pub = (dev, d, at = T0) => record(`iot3/${dev}/evt/status/fmt/json`, Buffer.from(JSON.stringify({ d })), at);

beforeEach(() => clearForTest());

test('장치 값을 받기 전: 약속한 형태를 지키고, 미연결 장치는 null', async () => {
  const r = await getLive(T0);
  assert.ok(isLivePayload(r));
  assert.equal(r.room.sensor, null);
  assert.equal(r.outdoor.sensor, null);
  assert.equal(r.purifier, null);
  assert.equal(r.window, null);
  assert.ok('weather' in r.outdoor);
  assert.equal(liveView(r).decision, null);
});

test('MQTT.md 7번 매핑: indoor·outdoorpm·window·purifier → /api/live', async () => {
  pub('indoor', { pm25: 18, pm10: 25, co2: 1250, temperature: 23.5, humidity: 46 });
  pub('outdoorpm', { pm25: 41, pm10: 60 });
  pub('window', { open: 1, sensed: 1 });
  pub('purifier', { power: 0 });

  const r = await getLive(T0 + 1000);
  assert.ok(isLivePayload(r));
  assert.deepEqual(r.room.sensor, { pm25: 18, co2: 1250, temperature: 23.5, humidity: 46, measuredAt: '2026-12-11T03:00:00.000Z' });
  assert.equal(r.outdoor.sensor.pm25, 41);
  assert.equal(r.outdoor.sensor.online, true);
  assert.equal(r.window.open, true); // 1 → true
  assert.equal(r.window.online, true);
  assert.equal(r.purifier.power, false); // 0 → false
  assert.ok(liveView(r).decision); // 실내 값이 있으면 판정이 나온다
});

test('15초 넘게 소식 없음: 센서는 null, 창문·팬은 마지막 값 + online:false', async () => {
  pub('indoor', { pm25: 18, pm10: 25, co2: 620, temperature: 23.5, humidity: 46 });
  pub('outdoorpm', { pm25: 41, pm10: 60 });
  pub('window', { open: 1, sensed: 1 });
  pub('purifier', { power: 1 });

  const at15 = await getLive(T0 + OFFLINE_MS); // 딱 15초는 아직 연결
  assert.ok(at15.room.sensor);
  assert.equal(at15.window.online, true);

  const r = await getLive(T0 + OFFLINE_MS + 1);
  assert.ok(isLivePayload(r));
  assert.equal(r.room.sensor, null);
  assert.equal(r.outdoor.sensor, null);
  assert.equal(r.window.online, false);
  assert.equal(r.window.open, true);
  assert.equal(r.purifier.online, false);
  assert.equal(r.purifier.power, true);
});

test('장치 하나만 끊김: 나머지는 그대로', async () => {
  pub('indoor', { pm25: 18, pm10: 25, co2: 620, temperature: 23.5, humidity: 46 }, T0 + 20_000);
  pub('window', { open: 0, sensed: 1 }); // 20초 전 값

  const r = await getLive(T0 + 20_000);
  assert.equal(r.room.sensor.pm25, 18);
  assert.equal(r.window.online, false);
});

test('센서 하나 고장으로 필드가 빠지면 그 값만 null (0으로 채우지 않음)', async () => {
  pub('indoor', { pm25: 18, pm10: 25 }); // SCD41 오류 → co2·온습도 없음 (MQTT.md 6번 7항)
  const r = await getLive(T0);
  assert.equal(r.room.sensor.pm25, 18);
  assert.equal(r.room.sensor.co2, null);
  assert.equal(r.room.sensor.temperature, null);
});

test('약속에 없는 메시지는 버린다', () => {
  assert.equal(record('iot3/indoorpm/evt/status/fmt/json', Buffer.from('{"d":{"pm25":1}}')), false); // 옛 장치 ID
  assert.equal(record('iot3/indoor/evt/connection/fmt/json', Buffer.from('{"d":{"status":"online"}}')), false); // status 이벤트 아님
  assert.equal(record('iot3/indoor/evt/status/fmt/json', Buffer.from('not json')), false);
  assert.equal(record('iot3/indoor/evt/status/fmt/json', Buffer.from('{"pm25":1}')), false); // d 없음
  assert.equal(record('iot3/window/evt/status/fmt/json', Buffer.from('{"d":{"open":"1"}}'), T0), true);
});

test('숫자가 아닌 값은 null, 창문 open이 1이 아니면 닫힘', async () => {
  pub('indoor', { pm25: '18', pm10: 25, co2: 620, temperature: 23.5, humidity: 46 });
  pub('window', { open: '1', sensed: 1 });
  const r = await getLive(T0);
  assert.equal(r.room.sensor.pm25, null); // 문자열 "18"은 추측해서 바꾸지 않음
  assert.equal(r.window.open, false);
});

test('가상 센서: 켜져 있는 동안 진짜 값을 버리고, 끄면 바로 돌아온다', async () => {
  const real = { pm25: 3, pm10: 5, co2: 500, temperature: 20, humidity: 40 };
  pub('indoor', real);
  assert.equal((await getLive(T0)).virtual, false);
  pub('indoor', { ...real, pm25: 55, sim: 1 }, T0 + 1000);
  pub('indoor', real, T0 + 2000);
  const on = await getLive(T0 + 2000);
  assert.deepEqual([on.virtual, on.room.sensor.pm25], [true, 55]);
  pub('indoor', { sim: 0 }, T0 + 3000);
  pub('indoor', real, T0 + 4000);
  const off = await getLive(T0 + 4000);
  assert.deepEqual([off.virtual, off.room.sensor.pm25], [false, 3]);
  // 라파가 꺼져 정지 신호를 못 받아도 15초 뒤에는 진짜 값을 받는다
  pub('indoor', { ...real, pm25: 55, sim: 1 }, T0 + 5000);
  pub('indoor', real, T0 + 5000 + OFFLINE_MS + 1);
  assert.equal((await getLive(T0 + 5000 + OFFLINE_MS + 1)).room.sensor.pm25, 3);
});

test('가상 센서의 실외 습도: 기상청 습도보다 먼저 쓰고, 80% 이상이면 공공 API 값으로 바뀐다', async () => {
  const pick = async (humidity, at) => {
    pub('outdoorpm', { pm25: 60, pm10: 84, humidity, sim: 1 }, at);
    const { sensor } = (await getLive(at)).outdoor;
    return pickOutdoorPm({ sensor, api: { pm25: 13, ageMinutes: 10 }, weather: { humidity: 95 } });
  };
  const at = T0 + 60_000;
  assert.deepEqual(await pick(50, at), { pm25: 60, source: 'sensor' }); // 비가 와도 규칙 3 장면이 그대로 나온다
  assert.deepEqual(await pick(90, at + 2000), { pm25: 13, source: 'api' });
});
