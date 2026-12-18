// trend.js 자가 검사: node --test src/trend.test.js (InfluxDB 없이, 실제 응답과 같은 CSV로)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrend, parseCsv, toPoints } from './trend.js';

// 맥에서 io7과 같게 설정한 InfluxDB 2.7.12가 돌려준 응답 그대로 (줄 끝 \r\n, 장치마다 표가 나뉨)
const CSV = [
  ',result,table,_start,_stop,_time,_measurement,device,co2,pm25,sim',
  ',_result,0,2026-12-17T23:55:31Z,2026-12-18T00:55:31Z,2026-12-18T00:30:00Z,alldevices,indoor,900,40,',
  ',_result,0,2026-12-17T23:55:31Z,2026-12-18T00:55:31Z,2026-12-18T00:40:00Z,alldevices,indoor,812.5,30.4,',
  ',_result,0,2026-12-17T23:55:31Z,2026-12-18T00:55:31Z,2026-12-18T00:55:31Z,alldevices,indoor,1200,40,1',
  '',
  ',result,table,_start,_stop,_time,_measurement,device,pm25',
  ',_result,1,2026-12-17T23:55:31Z,2026-12-18T00:55:31Z,2026-12-18T00:30:00Z,alldevices,outdoorpm,50',
  ',_result,1,2026-12-17T23:55:31Z,2026-12-18T00:55:31Z,2026-12-18T00:50:00Z,alldevices,outdoorpm,30',
  '', '',
].join('\r\n');

test('io7 기록(CSV)을 시각별 점으로 합친다: 실내·실외가 같은 시각에 모이고, 없는 값은 null', () => {
  assert.deepEqual(toPoints(parseCsv(CSV)), [
    { t: Date.parse('2026-12-18T00:30:00Z'), pm25: 40, co2: 900, outPm25: 50, sim: false },
    { t: Date.parse('2026-12-18T00:40:00Z'), pm25: 30, co2: 813, outPm25: null, sim: false },
    { t: Date.parse('2026-12-18T00:50:00Z'), pm25: null, co2: null, outPm25: 30, sim: false },
    { t: Date.parse('2026-12-18T00:55:31Z'), pm25: 40, co2: 1200, outPm25: null, sim: true }, // 가상 값이 섞인 구간
  ]);
  assert.deepEqual(toPoints(parseCsv('')), []); // 아직 기록 없음
});

test('읽기 토큰으로 io7 버킷에 묻고, 30초 동안은 다시 묻지 않는다', async () => {
  const w = { now: 0, calls: [] };
  const trend = createTrend({
    url: 'http://influx:8086/', token: 'read-only', now: () => w.now,
    fetchFn: async (u, o) => { w.calls.push({ u, o }); return { ok: true, text: async () => CSV }; },
  });
  assert.equal((await trend.get()).points.length, 4);
  await trend.get();
  assert.equal(w.calls.length, 1);
  w.now = 31_000;
  await trend.get();
  assert.equal(w.calls.length, 2);
  const { u, o } = w.calls[0];
  assert.equal(u, 'http://influx:8086/api/v2/query?org=io7org');
  assert.equal(o.headers.Authorization, 'Token read-only');
  assert.match(JSON.parse(o.body).query, /from\(bucket: "bucket01"\)[\s\S]*alldevices/);
});

test('InfluxDB가 거절하면 빈 추이 대신 오류로 알린다', async () => {
  const trend = createTrend({ url: 'http://x', token: 't', fetchFn: async () => ({ ok: false, status: 401, text: async () => '' }) });
  await assert.rejects(trend.get(), /401/);
});
