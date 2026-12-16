// shared/control.js 자가 검사: node src/control.test.js
import assert from 'node:assert/strict'
import { createControlStore } from '../../shared/control.js'

function setup({ status = 200, error, after = { purifier: { online: true, power: true } } } = {}) {
  let data = { purifier: { online: true, power: false } }
  const sent = []
  const store = createControlStore({
    confirmMs: 3, checkMs: 1,
    liveStore: { getState: () => ({ data }), poll: async () => { data = after } },
    fetchFn: async (_, o) => { sent.push(JSON.parse(o.body)); return { status, json: async () => ({ error }) } },
  })
  return { store, sent }
}

// 장치가 켜졌다고 보고해야 성공. 확인 중에는 또 보내지 않는다
let t = setup()
const first = t.store.send('purifier', 'on')
await t.store.send('purifier', 'off')
assert.equal(t.store.getState().pending, 'purifier')
await first
assert.deepEqual(t.sent, [{ device: 'purifier', action: 'on' }])
assert.deepEqual(t.store.getState().message, { ok: true, text: '공기청정기를 켰어요' })

// 상태가 안 바뀌면 성공이라고 하지 않는다
t = setup({ after: { purifier: { online: true, power: false } } })
await t.store.send('purifier', 'on')
assert.equal(t.store.getState().message.ok, false)

// 서버가 거절하면 그 이유를 보여 준다
t = setup({ status: 409, error: '장치 연결이 끊겨 있어요' })
await t.store.send('purifier', 'on')
assert.deepEqual(t.store.getState().message, { ok: false, text: '장치 연결이 끊겨 있어요' })

// 로그아웃(reset)하면 진행 중이던 결과가 남지 않는다
t = setup()
const p = t.store.send('purifier', 'on')
t.store.reset()
await p
assert.deepEqual(t.store.getState(), { pending: null, message: null })

console.log('control ok')
