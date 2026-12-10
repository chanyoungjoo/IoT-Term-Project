// live.js 자가 검사: node --test src/live.test.js (공공 API 키 없음 → 네트워크 안 씀)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLivePayload, liveView } from '../../shared/live.js';

delete process.env.DATA_GO_KR_KEY;
const { getLive } = await import('./live.js');

test('MQTT 연결 전 응답: 약속한 형태를 지키고, 미연결 장치는 null', async () => {
  const r = await getLive();
  assert.ok(isLivePayload(r));
  assert.equal(r.room.sensor, null);
  assert.equal(r.outdoor.sensor, null);
  assert.equal(r.purifier, null);
  assert.equal(r.window, null);
  assert.ok('weather' in r.outdoor);
  assert.equal(liveView(r).decision, null);
});
