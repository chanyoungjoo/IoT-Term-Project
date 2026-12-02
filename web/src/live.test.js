// 실행: node src/live.test.js — 라이브 모드 약속(응답 형태, 더미와 같은 형태, 더미로 채우지 않기) 확인
import assert from 'node:assert/strict'
import * as d from '../../shared/dummyData.js'
import { isLivePayload, sampleLive, liveView, liveAgeText, liveFreshness, createLiveStore, createModeStore } from '../../shared/live.js'
import { getSnapshot } from './api.js'

// 1) 더미로 만든 견본이 라이브 응답 형태를 통과한다 = 더미와 라이브의 형태가 같다
const sample = sampleLive('2-2')
assert.ok(isLivePayload(sample), '더미 견본이 라이브 응답 형태와 달라요. shared/live.js 주석의 형태와 dummyData.js를 맞추세요.')
const keys = (o) => Object.keys(o).sort()
assert.deepEqual(keys(sample.room), keys(d.rooms[0]))
assert.deepEqual(keys(sample.room.sensor), keys(d.rooms[0].sensor))
assert.deepEqual(keys(sample.purifier), keys(d.purifiers[0]))
assert.deepEqual(keys(sample.window), keys(d.windows[0]))

// 2) 형태가 다르면 받지 않는다
assert.equal(isLivePayload(null), false)
assert.equal(isLivePayload({ ...sample, room: { ...sample.room, sensor: { ...sample.room.sensor, co2: '900' } } }), false)
assert.equal(isLivePayload({ ...sample, window: undefined }), false)

// 3) 라이브 판정은 더미 모드(getSnapshot)와 같은 규칙을 쓴다 — 같은 값이면 같은 결과
const v = liveView(sample)
const snap = getSnapshot('base')
assert.equal(v.outPm, snap.outPm.pm25)
assert.equal(v.outState, snap.outState)
assert.equal(v.decision.purifier === 'on', snap.purifiers.find((p) => p.roomId === '2-2').power)
assert.deepEqual(v.windowRec, snap.windows.find((w) => w.roomId === '2-2').rec)
assert.equal(v.decision.rule, 2) // 2-2: CO₂ 1,180 + 실외 양호 → 환기 필요

// 4) 수신 시각 문구와 끊김 판단
const now = Date.parse('2026-12-02T10:00:00+09:00')
assert.equal(liveAgeText(null, now), '아직 받은 데이터가 없어요')
assert.equal(liveAgeText(now - 5000, now), '방금 받았어요')
assert.equal(liveAgeText(now - 30000, now), '마지막 수신 30초 전')
assert.equal(liveAgeText(now - 3 * 60000, now), '마지막 수신 3분 전')
assert.equal(liveFreshness({ data: null }, now).status, 'connecting')
const at = (ms) => ({ data: { ...sample, room: { ...sample.room, sensor: { ...sample.room.sensor, measuredAt: new Date(now - ms).toISOString() } } } })
assert.equal(liveFreshness(at(20000), now).status, 'ok')
assert.equal(liveFreshness(at(2 * 60000), now).status, 'stale')

// 5) 저장소: 정상 응답만 저장하고, 실패해도 이전 값을 더미로 바꾸지 않는다
const reply = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body })
let fetchFn = reply({ wrong: true })
const store = createLiveStore({ fetchFn: (...a) => fetchFn(...a) })
await store.poll()
assert.equal(store.getState().data, null)
assert.match(store.getState().error, /형태/)
fetchFn = reply(sample)
await store.poll()
assert.equal(store.getState().data.room.id, '2-2')
fetchFn = reply(null, false)
await store.poll()
assert.equal(store.getState().data.room.id, '2-2') // 실패해도 마지막 값 유지
assert.equal(store.getState().error, 'HTTP 500')

// 6) 데이터 모드 저장소: 처음 값은 환경변수, 버튼으로 전환, 이상한 값은 무시
const m = createModeStore('live')
assert.equal(m.get(), 'live')
let changed = 0
m.subscribe(() => changed++)
m.set('dummy'); m.set('dummy'); m.set('없는모드')
assert.equal(m.get(), 'dummy')
assert.equal(changed, 1)
assert.equal(createModeStore().get(), 'dummy') // 값이 없으면 더미

console.log('live ok')
