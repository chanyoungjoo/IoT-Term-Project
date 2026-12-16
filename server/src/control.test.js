// control.js 자가 검사: node --test src/control.test.js (패키지·브로커 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { control } from './control.js';

async function run(body, over = {}) {
  const sent = [];
  const deps = { token: 'secret-1', isOnline: () => true, publish: async (t, p) => { sent.push([t, JSON.parse(p)]); }, ...over };
  const r = await control(body, deps);
  return { status: r.status, sent };
}
const on = { device: 'purifier', action: 'on', password: 'secret-1' };

test('비밀번호가 맞으면 MQTT.md 5번 형식으로 보낸다', async () => {
  assert.deepEqual(await run(on), { status: 200, sent: [['iot3/purifier/cmd/purifier/fmt/json', { d: { purifier: 'on', by: 'user' } }]] });
  const w = await run({ device: 'window', action: 'close', password: 'secret-1' });
  assert.deepEqual(w.sent, [['iot3/window/cmd/window/fmt/json', { d: { window: 'close', by: 'user' } }]]);
});

test('거절하는 요청은 아무 명령도 보내지 않는다', async () => {
  const cases = [
    [401, { ...on, password: 'wrong' }],
    [401, { ...on, password: undefined }],
    [401, { ...on, password: ['secret-1'] }],
    [401, null],
    [503, { ...on, password: '' }, { token: '' }], // 서버에 비밀번호가 없으면 빈 비밀번호로도 열리지 않는다
    [503, { ...on, password: undefined }, { token: undefined }],
    [400, { ...on, action: 'open' }],
    [400, { ...on, device: 'indoor' }],
    [400, { ...on, device: 'constructor' }],
    [409, on, { isOnline: () => false }],
  ];
  for (const [status, body, over] of cases) {
    assert.deepEqual(await run(body, over), { status, sent: [] }, JSON.stringify(body));
  }
});

test('가상 센서: 센서가 끊겨 있어도 켤 수 있고, 비밀번호는 필요하다', async () => {
  const offline = { isOnline: () => false };
  const start = { device: 'sim', action: 'start', password: 'secret-1' };
  assert.deepEqual(await run(start, offline), { status: 200, sent: [['iot3/indoor/cmd/sim/fmt/json', { d: { sim: 'start', by: 'user' } }]] });
  assert.deepEqual(await run({ ...start, password: 'x' }, offline), { status: 401, sent: [] });
  assert.deepEqual(await run({ ...start, action: 'on' }), { status: 400, sent: [] });
});

test('브로커에 못 보내면 성공이라고 답하지 않는다', async () => {
  assert.equal((await run(on, { publish: async () => { throw new Error('offline'); } })).status, 503);
});
