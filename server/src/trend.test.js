// trend.js 자가 검사: node --test src/trend.test.js (Node 22.13+, 패키지·브로커 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrend } from './trend.js';

const MIN = 60_000;
const START = Date.parse('2026-12-18T00:00:00Z');
function setup() {
  const w = { now: START };
  const trend = createTrend({ path: ':memory:', now: () => w.now });
  return { trend, at: (m) => { w.now = START + m * MIN; } };
}

test('장치마다 1분에 한 번 적고, 10분 평균으로 실내·실외를 한 점에 모은다', () => {
  const { trend, at } = setup();
  at(0); trend.onStatus('indoor', { pm25: 10, co2: 600 });
  at(0.1); trend.onStatus('indoor', { pm25: 99, co2: 9999 }); // 1분 안 → 버림
  at(0.2); trend.onStatus('outdoorpm', { pm25: 20 });
  at(1); trend.onStatus('indoor', { pm25: 21, co2: 801 });
  at(12); trend.onStatus('indoor', { pm25: 40 }); // CO₂ 센서 고장 → 그 값만 없음
  at(13); trend.onStatus('purifier', { power: 1 }); // 장치 상태는 추이가 아님
  trend.onStatus('outdoorpm', { pm25: 'x' }); // 숫자가 아니면 버림
  assert.deepEqual(trend.get(), { stepMinutes: 10, points: [
    { t: START, pm25: 16, co2: 701, outPm25: 20, sim: false }, // 10과 21의 평균 15.5 → 16
    { t: START + 10 * MIN, pm25: 40, co2: null, outPm25: null, sim: false },
  ] });
});

test('가상 센서 값이 섞인 구간은 sim: true, 끝 알림({sim:0})은 적지 않는다', () => {
  const { trend, at } = setup();
  at(0); trend.onStatus('indoor', { pm25: 12, co2: 1300, sim: 1 });
  at(2); trend.onStatus('indoor', { sim: 0 });
  assert.deepEqual(trend.get().points.map((p) => [p.co2, p.sim]), [[1300, true]]);
});

test('최근 24시간만 돌려주고, 7일 지난 기록은 지운다', () => {
  const { trend, at } = setup();
  at(0); trend.onStatus('indoor', { pm25: 1, co2: 1 });
  at(25 * 60); trend.onStatus('indoor', { pm25: 2, co2: 2 });
  assert.deepEqual(trend.get().points.map((p) => p.pm25), [2]); // 25시간 전 값은 빠짐
  at(8 * 24 * 60); trend.onStatus('indoor', { pm25: 3, co2: 3 }); // 이때 0분 값이 지워진다
  at(12 * 60); // 0분 값이 남아 있었다면 보였을 시각에서 확인
  assert.deepEqual(trend.get().points.map((p) => p.pm25), [2, 3]);
});
