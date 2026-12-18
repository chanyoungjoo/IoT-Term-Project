// history.js 자가 검사: node --test src/history.test.js (Node 22.13+, 패키지·브로커 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THRESHOLDS } from '../../shared/rules.js';
import { createHistory, eventLog } from './history.js';

function setup() {
  const w = { now: 1_000_000 };
  const h = createHistory({ path: ':memory:', now: () => w.now });
  const later = (ms) => { w.now += ms; };
  const rows = () => h.list(7).reverse().map(({ kind, device, action, by, metric, value, level, sim }) =>
    (kind === 'alert' ? { metric, value, level, sim } : { device, action, by, sim }));
  return { h, later, rows };
}

test('제어 이력: 상태가 실제로 바뀐 순간만, 누가 했는지 맞춰서 남긴다', () => {
  const { h, later, rows } = setup();
  h.onStatus('purifier', { power: 0 }); // 서버를 켠 뒤 첫 보고는 기준으로만 쓴다
  h.onStatus('purifier', { power: 0 });
  h.sent('purifier', 'on', 'user');
  later(3000); h.onStatus('purifier', { power: 1 }); // 버튼
  later(60_000); h.onStatus('purifier', { power: 0 }); // 서버 명령 없음 → 라파 Rule 엔진
  h.sent('window', 'open', 'schedule');
  h.onStatus('window', { open: 0 });
  later(2000); h.onStatus('window', { open: 1 }); // 예약
  later(60_000); h.onStatus('window', { open: 0 }); // 현장에서 직접
  h.sent('purifier', 'on', 'user');
  later(30_000); h.onStatus('purifier', { power: 1 }); // 너무 늦게 바뀜 → 버튼 때문으로 보지 않는다
  h.onStatus('purifier', { power: '1' }); // 약속과 다른 값은 무시
  assert.deepEqual(rows(), [
    { device: 'purifier', action: 'on', by: 'user', sim: 0 },
    { device: 'purifier', action: 'off', by: 'auto', sim: 0 },
    { device: 'window', action: 'open', by: 'schedule', sim: 0 },
    { device: 'window', action: 'close', by: 'device', sim: 0 },
    { device: 'purifier', action: 'on', by: 'auto', sim: 0 },
  ]);
});

test('알림: 기준을 넘을 때 한 번, 충분히 내려간 뒤 다시 넘어야 또 남긴다', () => {
  const { h, later, rows } = setup();
  for (const pm25 of [20, 36, 40, 33, 36, 29, 35]) { h.onStatus('indoor', { pm25, co2: 600 }); later(5000); }
  h.onStatus('indoor', { pm25: null, co2: 1004 }); // 값이 빠져도 다른 항목은 판단한다
  assert.deepEqual(rows(), [
    { metric: 'pm25', value: 36, level: 'bad', sim: 0 },
    { metric: 'pm25', value: 35, level: 'bad', sim: 0 }, // 29로 내려간 뒤에만 다시
    { metric: 'co2', value: 1004, level: 'warn', sim: 0 },
  ]);
});

test('가상 센서: 켜져 있는 동안의 기록에 sim=1, 꺼지면 다시 0', () => {
  const { h, later, rows } = setup();
  h.sent('sim', 'start', 'user'); // 아직 가상 값이 오기 전
  h.onStatus('indoor', { pm25: 12, co2: 1300, sim: 1 });
  h.onStatus('purifier', { power: 0 });
  later(5000); h.onStatus('purifier', { power: 1 });
  later(20_000); h.onStatus('purifier', { power: 0 }); // 가상 값이 15초 넘게 안 옴
  assert.deepEqual(rows().map((r) => r.sim), [0, 1, 1, 0]);
});

test('최근 n일만 돌려주고, 7일이 지난 기록은 지운다', () => {
  const { h, later } = setup();
  h.sent('sim', 'start', 'user');
  later(2 * 24 * 3600_000);
  h.sent('sim', 'stop', 'user');
  assert.equal(h.list(1).length, 1);
  assert.equal(h.list(7).length, 2);
  later(6 * 24 * 3600_000);
  h.sent('sim', 'start', 'user');
  assert.deepEqual(h.list(7).map((r) => r.action), ['start', 'stop']);
});

test('기준값이 라파 Rule 엔진과 같다', () => {
  const py = readFileSync(new URL('../../rule_engine/app.py', import.meta.url), 'utf8');
  assert.match(py, new RegExp(`INDOOR_PM25 = \\(${THRESHOLDS.indoorPm25Bad}, ${THRESHOLDS.indoorPm25Clear}\\)`));
  assert.match(py, new RegExp(`CO2 = \\(${THRESHOLDS.co2High}, ${THRESHOLDS.co2Clear}\\)`));
});

test('AirChat 기록: 자동 제어의 이유를 그때 측정값으로 설명하고, 모르면 지어내지 않는다', () => {
  const { h, later } = setup();
  const step = (indoor, power) => { later(5000); h.onStatus('indoor', indoor); h.onStatus('purifier', { power }); };
  step({ pm25: 20, co2: 600 }, 0);
  step({ pm25: 41, co2: 600 }, 1); // 규칙 1
  step({ pm25: 33, co2: 600 }, 1); // 30~34는 계속 켜 둔다
  step({ pm25: 28, co2: 600 }, 0);
  step({ pm25: 12, co2: 1240 }, 1); // 규칙 3
  step({ pm25: 12, co2: 600 }, 0);
  step({ pm25: 12, co2: 600 }, 1); // 측정값으로 설명되지 않음
  later(60_000); h.onStatus('purifier', { power: 0 }); // 센서가 끊긴 뒤
  h.sent('purifier', 'on', 'user'); h.onStatus('purifier', { power: 1 });
  const text = eventLog(h.list(1), 'purifier', 1_000_000).map((r) => r.text);
  assert.deepEqual(text, [
    '켜짐: 자동 제어, 실내 PM2.5가 41㎍/㎥로 높아서 (35 이상이면 켜고 30 미만이면 끔)',
    '꺼짐: 자동 제어, 실내 PM2.5가 28㎍/㎥로 30 미만이라서',
    '켜짐: 자동 제어, CO₂가 1240ppm으로 높고 실외 공기가 나빠서',
    '꺼짐: 자동 제어, 실내 PM2.5가 12㎍/㎥로 30 미만이라서',
    '켜짐: 자동 제어, 이유가 된 측정값은 기록되지 않음',
    '꺼짐: 자동 제어, 이유가 된 측정값은 기록되지 않음',
    '켜짐: 사람이 웹·앱 버튼으로 조작',
  ]);
  assert.deepEqual(eventLog(h.list(1), 'window'), []);
});

test('AirChat 기록: 한국 시간으로 오늘·어제를 구분한다', () => {
  const at = (s) => Date.parse(`2026-12-${s}+09:00`);
  const row = (s) => ({ kind: 'control', device: 'window', action: 'open', by: 'rule', at: at(s), sim: 1 });
  assert.deepEqual(eventLog([row('18T00:05'), row('17T23:50')], 'window', at('18T08:00')), [
    { time: '어제 23:50', text: '열림: AirChat 반복 규칙 실행 (시연용 가상 센서 값)' },
    { time: '오늘 00:05', text: '열림: AirChat 반복 규칙 실행 (시연용 가상 센서 값)' },
  ]);
});
