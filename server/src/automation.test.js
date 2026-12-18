// automation.js 자가 검사: node --test src/automation.test.js (Node 22.13+, 패키지·브로커 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAutomation } from './automation.js';

const MIN = 60_000;
function setup(over = {}) {
  const w = { now: 1_000_000, pm: 12, online: true, value: false, at: 0, outdoor: 'good', sent: [], ...over };
  const a = createAutomation({
    path: w.path ?? ':memory:', now: () => w.now, pm: () => w.pm, outdoor: async () => w.outdoor,
    device: () => ({ online: w.online, value: w.value, at: w.at }),
    publish: async (t, p) => { if (w.broken) throw new Error('offline'); w.sent.push([t, JSON.parse(p).d]); },
  });
  const ask = (body) => a.handle(body);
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

test('창문 예약: 시간 전에는 움직이지 않고, 시간이 되면 한 번만 보낸다', async () => {
  const { w, a, add, one } = setup();
  await add('window', 'open');
  w.now += 9 * MIN; await a.tick();
  assert.equal(w.sent.length, 0);
  w.now += 1 * MIN; await a.tick(); await a.tick();
  assert.deepEqual(w.sent, [['iot3/window/cmd/window/fmt/json', { window: 'open', by: 'user' }]]);
  w.now += 1000; w.value = true; w.at = w.now; await a.tick();
  assert.equal((await one()).status, 'done');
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
  const { w, ask, add } = setup();
  for (const [status, r] of [
    [400, await ask(null)],
    [400, await add('purifier', 'open')], [400, await add('indoor', 'on')],
    [400, await add('purifier', 'on', w.now)], [400, await add('purifier', 'on', '9999999')], [400, await add('purifier', 'on', w.now + 25 * 60 * MIN)],
    [409, await ask({ op: 'cancel', id: 'x' })], [400, await ask({ op: 'drop' })],
  ]) assert.equal(r.status, status);
  assert.equal((await ask({ op: 'list' })).body.schedules.length, 0);
  for (let i = 0; i < 20; i += 1) await add('purifier', 'on');
  assert.equal((await add('purifier', 'on')).status, 409);
});

// ── 반복 규칙 ─────────────────────────────────
const kst = (day, h, m) => Date.UTC(2026, 11, day, h - 9, m); // 2026-12-18은 금요일
const rule = (ask, over = {}) => ask({ op: 'rule_add', name: '하교 후 절전', device: 'purifier', action: 'off', days: 'weekdays', time: '16:30', quote: '평일 4시 반에 꺼줘', ...over });
const ruleRow = async (ask) => (await ask({ op: 'list' })).body.rules[0];

test('반복 규칙: 평일 그 시각에 하루 한 번, 주말은 쉬고, 장치 보고로 완료', async () => {
  const { w, a, ask } = setup({ now: kst(18, 16, 0), value: true });
  assert.equal((await rule(ask)).status, 200);
  w.now = kst(18, 16, 29); await a.tick();
  assert.equal(w.sent.length, 0);
  w.now = kst(18, 16, 30); await a.tick(); await a.tick();
  assert.deepEqual(w.sent, [['iot3/purifier/cmd/purifier/fmt/json', { purifier: 'off', by: 'user' }]]);
  w.now += 2000; w.value = false; w.at = w.now; await a.tick();
  assert.equal((await ruleRow(ask)).lastStatus, 'done');
  w.value = true;
  w.now = kst(19, 16, 30); await a.tick(); // 토요일
  w.now = kst(20, 16, 31); await a.tick(); // 일요일
  assert.equal(w.sent.length, 1);
  w.now = kst(21, 16, 32); await a.tick(); // 월요일, 5분 안이면 늦어도 실행
  assert.equal(w.sent.length, 2);
});

test('반복 규칙: 만들 때 이미 지난 시각이면 오늘은 실행하지 않고, 5분 넘게 늦으면 건너뛴다', async () => {
  const { w, a, ask } = setup({ now: kst(18, 16, 31), value: true });
  await rule(ask, { days: 'daily' });
  await a.tick();
  w.now = kst(19, 16, 36); await a.tick(); // 서버가 꺼져 있다가 6분 늦게 켜짐
  assert.equal(w.sent.length, 0);
  w.now = kst(20, 16, 30); await a.tick();
  assert.equal(w.sent.length, 1);
});

test('반복 규칙 우선순위: 안전 → 방금 누른 버튼 → 규칙, 이미 그 상태면 보내지 않는다', async () => {
  for (const [over, ruleOver, reason, status] of [
    [{ pm: 40, value: true }, {}, /PM2.5가 40/, 'skipped'],
    [{ outdoor: 'bad' }, { device: 'window', action: 'open' }, /실외 공기가 나빠서/, 'skipped'],
    [{ outdoor: 'unknown' }, { device: 'window', action: 'open' }, /알 수 없어서/, 'skipped'],
    [{ value: true, manual: true }, {}, /직접 조작/, 'skipped'],
    [{ value: false }, {}, /이미 그 상태/, 'done'],
  ]) {
    const { w, a, ask } = setup({ now: kst(18, 16, 0), ...over });
    await rule(ask, ruleOver);
    w.now = kst(18, 16, 25);
    if (over.manual) a.manual('purifier'); // 5분 전에 버튼으로 조작
    w.now = kst(18, 16, 30); await a.tick();
    const r = await ruleRow(ask);
    assert.deepEqual([w.sent.length, r.lastStatus], [0, status]);
    assert.match(r.lastReason, reason);
  }
});

test('반복 규칙: 꺼 두면 실행하지 않고, 같은 이름은 고친 규칙으로 바뀌고, 잘못된 요청은 거절', async () => {
  const { w, a, ask } = setup({ now: kst(18, 16, 0), value: true });
  const { id } = (await rule(ask)).body;
  assert.equal((await ask({ op: 'rule_toggle', id, enabled: false })).status, 200);
  w.now = kst(18, 16, 30); await a.tick();
  assert.equal(w.sent.length, 0);
  await rule(ask, { time: '17:00' });
  const { rules } = (await ask({ op: 'list' })).body;
  assert.deepEqual(rules.map((r) => [r.time, r.enabled]), [['17:00', true]]);
  for (const bad of [{ days: 'weekend' }, { time: '4:30' }, { time: '24:00' }, { action: 'open' }, { name: ' ' }]) {
    assert.equal((await rule(ask, bad)).status, 400);
  }
  assert.equal((await ask({ op: 'rule_toggle', id: 999, enabled: true })).status, 409);
  assert.equal((await ask({ op: 'rule_delete', id: rules[0].id })).status, 200);
  assert.equal((await ask({ op: 'list' })).body.rules.length, 0);
});

test('창문 열기 예약도 실외 공기가 나쁘거나 모르면 열지 않는다', async () => {
  const { w, a, add, one } = setup({ outdoor: 'unknown' });
  await add('window', 'open');
  w.now += 10 * MIN; await a.tick();
  assert.deepEqual([w.sent.length, (await one()).status], [0, 'skipped']);
});
