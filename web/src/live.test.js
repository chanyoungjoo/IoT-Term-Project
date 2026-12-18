// 실행: node src/live.test.js — 라이브 모드 약속(응답 형태, 더미와 같은 형태, 더미로 채우지 않기) 확인
import assert from 'node:assert/strict'
import * as d from '../../shared/dummyData.js'
import { isLivePayload, sampleLive, liveView, liveAgeText, liveFreshness, createLiveStore, createModeStore, rainText, weatherText, apiPmText, kstTime, controlText, alertText, kstAt, outdoorSourceText } from '../../shared/live.js'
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

// 3-1) 실외 날씨(weather)도 더미와 같은 형태로 내려간다
assert.deepEqual(keys(sample.outdoor.weather), ['humidity', 'observedAt', 'rain1h', 'rainType', 'temperature', 'windDir', 'windSpeed'])
assert.deepEqual(keys(sample.outdoor.api), keys(d.outdoor.api))

// 3-2) MQTT 연결 전: 실내 센서·팬·창문·실외 센서가 null이어도 받는다. 판정은 null (추측하지 않음)
const noIndoor = {
  room: { ...sample.room, sensor: null },
  outdoor: { sensor: null, api: { ...sample.outdoor.api, pm25: 40 }, weather: sample.outdoor.weather },
  purifier: null,
  window: null,
}
assert.ok(isLivePayload(noIndoor), '미연결(null) 장치가 있어도 응답을 받아야 해요')
assert.equal(isLivePayload({ ...noIndoor, purifier: { power: 'on' } }), false) // 값이 있으면 타입 검사는 그대로
assert.equal(isLivePayload({ ...noIndoor, window: undefined }), false) // 빠진 것과 null(미연결)은 다르다
const nv = liveView(noIndoor)
assert.equal(nv.sensor, null)
assert.equal(nv.judge, null)
assert.equal(nv.decision, null)
assert.equal(nv.windowRec, null)
assert.equal(nv.outPm, 40) // 실외는 공공 API 값으로 판정
assert.equal(nv.outSource, 'api')
assert.equal(nv.outState, 'bad')
// 실내 센서가 없으면 끊김 판단은 수신 시각 기준
assert.equal(liveFreshness({ data: noIndoor, lastReceivedAt: Date.now() }).status, 'ok')

// 3-2-1) 센서 하나만 고장(예: PMS7003만 연결): 그 값만 null이어도 받고, 있는 값으로만 판정한다 (MQTT.md 6번 7항·8번)
const pmOnly = (pm25) => ({ ...sample, room: { ...sample.room, sensor: { ...sample.room.sensor, pm25, co2: null, temperature: null, humidity: null } }, window: { ...sample.window, open: false } })
assert.ok(isLivePayload(pmOnly(12)), '값 하나만 null인 응답도 받아야 해요')
const { co2: _drop, ...noCo2Key } = sample.room.sensor
assert.equal(isLivePayload({ ...sample, room: { ...sample.room, sensor: noCo2Key } }), false) // 빠진 것(undefined)은 여전히 거부
const pv = liveView(pmOnly(50))
assert.equal(pv.judge.level, 'bad') // PM2.5 50 ≥ 35 → 경고
assert.equal(pv.decision.rule, 1) // 공기청정기 가동
assert.equal(liveView(pmOnly(12)).judge.level, 'ok') // CO₂ 값이 없으면 CO₂ 규칙은 쉰다
assert.equal(liveView(pmOnly(12)).windowRec, null) // CO₂를 모르면 창문 열기 추천도 하지 않는다

// 3-3) 표시용 글자: 강수형태, 날씨 한 줄, 측정 중단 Flag, 한국 시간
assert.equal(rainText(0), '강수 없음')
assert.equal(rainText(6), '빗방울눈날림')
assert.equal(rainText(null), '강수 정보 없음')
assert.equal(weatherText({ temperature: 3.7, humidity: 92, rainType: 1 }), '기온 3.7°C · 습도 92% · 비')
assert.equal(weatherText(null), '날씨 정보 없음')
assert.equal(apiPmText({ pm25: null, pm25Flag: '통신장애', station: '종로구' }), '측정 중단: 통신장애 · 종로구')
assert.equal(apiPmText({ pm25: 12, pm25Flag: null, station: '종로구' }), '12㎍/㎥ · 종로구')
assert.equal(kstTime('2026-12-10T06:00:00.000Z'), '오후 3:00') // UTC 06시 = KST 15시
assert.equal(kstTime(null), null)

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

// 7) PM2.5가 높아도 공기청정기가 켜져 있을 때만 "정화하고 있어요"라고 말한다
const dusty = (purifier) => liveView({ ...sample, purifier, room: { ...sample.room, sensor: { ...sample.room.sensor, pm25: 42 } } }).decision
assert.match(dusty({ ...sample.purifier, online: true, power: true }).title, /정화하고 있어요/)
assert.match(dusty({ ...sample.purifier, online: true, power: false }).message, /꺼져 있어요/)
assert.match(dusty({ ...sample.purifier, online: false, power: true }).message, /연결되지 않아/)
assert.match(dusty(null).message, /연결되지 않아/)

// 8) 기록 한 줄: 서버 값(영문 코드)을 화면 문구로, 모르는 코드는 그대로
assert.deepEqual(controlText({ device: 'purifier', action: 'on', by: 'auto' }), { device: '공기청정기', action: '켜짐', by: '자동' })
assert.deepEqual(controlText({ device: 'window', action: 'close', by: 'schedule' }), { device: '창문', action: '닫힘', by: '예약' })
assert.deepEqual(controlText({ device: 'x', action: 'y', by: 'z' }), { device: 'x', action: 'y', by: 'z' })
assert.equal(alertText({ metric: 'pm25', value: 38 }), 'PM2.5 38㎍/㎥ (기준 35)')
assert.equal(alertText({ metric: 'co2', value: 1012 }), 'CO₂ 1,012ppm (기준 1,000)')
assert.equal(kstAt(Date.parse('2026-12-18T00:05:00Z')), '오전 9:05')

// 9) 실외 값 출처: 공공 API로 바꿨으면 이유까지
const api = { pm25: 27, ageMinutes: 10 }
const out = (sensor) => outdoorSourceText({ sensor, api })
assert.equal(out({ pm25: 12, humidity: 50, online: true }), '실외 센서')
assert.equal(out(null), '공공 API (실외 센서 미연결)')
assert.equal(out({ pm25: 12, humidity: 50, online: false }), '공공 API (실외 센서 연결 끊김)')
assert.equal(out({ pm25: null, humidity: 50, online: true }), '공공 API (실외 센서 값 없음)')
assert.equal(out({ pm25: 12, humidity: 85, online: true }), '공공 API (실외 습도 85%라 센서 대신)')
assert.equal(outdoorSourceText({ sensor: null, api: null }), '받은 값 없음 (실외 센서 미연결)')
// 실외 보드에는 습도가 없다 → 기상청 습도로 고습 판단
const rainy = (h) => outdoorSourceText({ sensor: { pm25: 60, humidity: null, online: true }, api, weather: { humidity: h } })
assert.equal(rainy(92), '공공 API (기상청 습도 92%라 센서 대신)')
assert.equal(rainy(60), '실외 센서')
assert.equal(outdoorSourceText({ sensor: { pm25: 60, humidity: null, online: true }, api, weather: null }), '실외 센서') // 습도를 모르면 센서 그대로

console.log('live ok')
