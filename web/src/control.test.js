// shared/control.js 자가 검사: node src/control.test.js
import assert from 'node:assert/strict'
import { createControlStore } from '../../shared/control.js'

function setup({ status = 200, after = { purifier: { online: true, power: true } } } = {}) {
  let data = { purifier: { online: true, power: false } }
  const sent = []
  const store = createControlStore({
    confirmMs: 3, checkMs: 1,
    liveStore: { getState: () => ({ data }), poll: async () => { data = after } },
    fetchFn: async (_, o) => { sent.push(JSON.parse(o.body)); return { status, json: async () => ({}) } },
  })
  return { store, sent }
}

// 잠겨 있으면 보내지 않는다
let t = setup()
await t.store.send('purifier', 'on')
assert.equal(t.sent.length, 0)

// 장치가 켜졌다고 보고해야 성공. 확인 중에는 또 보내지 않는다
t.store.unlock('pw')
const first = t.store.send('purifier', 'on')
await t.store.send('purifier', 'off')
assert.equal(t.store.getState().pending, 'purifier')
await first
assert.deepEqual(t.sent, [{ device: 'purifier', action: 'on', password: 'pw' }])
assert.deepEqual(t.store.getState().message, { ok: true, text: '공기청정기를 켰어요' })

// 상태가 안 바뀌면 성공이라고 하지 않는다
t = setup({ after: { purifier: { online: true, power: false } } })
t.store.unlock('pw')
await t.store.send('purifier', 'on')
assert.equal(t.store.getState().message.ok, false)

// 비밀번호가 틀리면 다시 잠근다
t = setup({ status: 401 })
t.store.unlock('bad')
await t.store.send('purifier', 'on')
assert.equal(t.store.getState().unlocked, false)

// 로그아웃(lock)하면 진행 중이던 결과가 남지 않는다
t = setup()
t.store.unlock('pw')
const p = t.store.send('purifier', 'on')
t.store.lock()
await p
assert.deepEqual(t.store.getState(), { unlocked: false, pending: null, message: null })

console.log('control ok')
