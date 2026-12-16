// automation.js 자가 검사: node --test src/automation.test.js (Node 22.13+, 패키지·브로커 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAutomation } from './automation.js';

const MIN = 60_000;
function setup(over = {}) {
  const w = { now: 1_000_000, pm: 12, online: true, value: false, at: 0, sent: [], ...over };
  const a = createAutomation({
    path: w.path ?? ':memory:', now: () => w.now, pm: () => w.pm,
    device: () => ({ online: w.online, value: w.value, at: w.at }),
    publish: async (t, p) => { if (w.broken) throw new Error('offline'); w.sent.push([t, JSON.parse(p).d]); },
  });
  const ask = (body) => a.handle({ password: 'pw', ...body }, 'pw');
  const add = (device, action, at = w.now + 10 * MIN) => ask({ op: 'add', device, action, at, quote: '말한 문장' });
  const one = async () => (await ask({ op: 'list' })).body.schedules[0];
  return { w, a, ask, add, one };
}

test('예약: 시간이 돼야 보내고, 장치가 보고해야 완료', async () => {
  const { w, a, add, one } = setup();
  assert.equal((await add('purifier', 'on')).status, 200);
  await a.tick();
  assert.equal(w.sent.length, 0);
  w.now += 10 * MIN;
  await a.tick(); await a.tick();
  assert.deepEqual(w.sent, [['iot3/purifier/cmd/purifier/fmt/json', { purifier: 'on', by: 'user' }]]); // 한 번만
  assert.equal((await one()).status, 'sent');
  w.now += 1000; w.value = true; w.at = w.now;
  await a.tick();
  const s = await one();
  assert.deepEqual([s.status, s.pmAtRun, s.quote], ['done', 12, '말한 문장']);
});

test('보고가 없거나, 명령 전의 옛 보고뿐이면 완료로 보지 않는다', async () => {
  const { w, a, add, one } = setup({ value: true, at: 1 });
  await add('purifier', 'on');
  w.now += 10 * MIN; await a.tick(); await a.tick();
  assert.equal((await one()).status, 'sent');
  w.now += 16_000; await a.tick();
  assert.equal((await one()).status, 'failed');
});

test('실행하면 안 될 때는 보내지 않고 이유를 남긴다', async () => {
  for (const [action, over, reason] of [
    ['off', { pm: 35 }, /PM2.5가 35/], ['off', { pm: null }, /알 수 없어서/],
    ['on', { online: false }, /끊겨/], ['on', { broken: true }, /보내지 못했어요/],
  ]) {
    const { w, a, add, one } = setup(over);
    await add('purifier', action);
    w.now += 10 * MIN; await a.tick();
    const s = await one();
    assert.deepEqual([s.status, w.sent.length], ['skipped', 0]);
    assert.match(s.reason, reason);
  }
});

test('창문: 시간이 돼도 사람이 누르기 전에는 움직이지 않는다', async () => {
  const { w, a, ask, add, one } = setup();
  const { id } = (await add('window', 'open')).body;
  assert.equal((await ask({ op: 'run', id })).status, 409); // 아직 시간 전
  w.now += 10 * MIN; await a.tick(); await a.tick();
  assert.deepEqual([(await one()).status, w.sent.length], ['confirm', 0]);
  assert.equal((await ask({ op: 'run', id })).body.schedules[0].status, 'sent');
  assert.deepEqual(w.sent[0][1], { window: 'open', by: 'user' });
  assert.equal((await ask({ op: 'run', id })).status, 409); // 두 번 눌러도 한 번만
});

test('취소한 예약은 실행되지 않는다', async () => {
  const { w, a, ask, add } = setup();
  const { id } = (await add('purifier', 'on')).body;
  assert.equal((await ask({ op: 'cancel', id })).status, 200);
  w.now += 10 * MIN; await a.tick();
  assert.equal(w.sent.length, 0);
  assert.equal((await ask({ op: 'cancel', id })).status, 409);
});

test('서버를 다시 켜도 예약이 남고, 5분 넘게 지난 예약은 실행하지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'airclass-'));
  try {
    const path = join(dir, 'a.db');
    const first = setup({ path });
    await first.add('purifier', 'on', first.w.now + 10 * MIN);
    await first.add('purifier', 'off', first.w.now + 1 * MIN);
    first.a.close();
    const second = setup({ path, now: first.w.now + 10 * MIN });
    await second.a.tick();
    assert.deepEqual(second.w.sent.map((x) => x[1].purifier), ['on']);
    assert.match((await second.ask({ op: 'list' })).body.schedules.find((s) => s.action === 'off').reason, /제때/);
    second.a.close();
  } finally { rmSync(dir, { recursive: true }); }
});

test('잘못된 요청은 저장하지 않는다', async () => {
  const { w, a, ask, add } = setup();
  for (const [status, r] of [
    [401, await a.handle({ op: 'list', password: 'x' }, 'pw')], [401, await a.handle(null, 'pw')],
    [503, await a.handle({ op: 'list', password: '' }, '')],
    [400, await add('purifier', 'open')], [400, await add('indoor', 'on')],
    [400, await add('purifier', 'on', w.now)], [400, await add('purifier', 'on', '9999999')], [400, await add('purifier', 'on', w.now + 25 * 60 * MIN)],
    [409, await ask({ op: 'cancel', id: 'x' })], [400, await ask({ op: 'drop' })],
  ]) assert.equal(r.status, status);
  assert.equal((await ask({ op: 'list' })).body.schedules.length, 0);
  for (let i = 0; i < 20; i += 1) await add('purifier', 'on');
  assert.equal((await add('purifier', 'on')).status, 409);
});
