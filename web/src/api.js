// 데이터 접근은 이 파일만 거친다. 더미/라이브 모드 전환도 여기서만 한다 (CLAUDE.md "데이터 모드").
import { useEffect, useState, useSyncExternalStore } from 'react'
import * as d from '../../shared/dummyData.js'
import { createControlStore } from '../../shared/control.js'
import { createLiveStore, createModeStore, HISTORY_POLL_MS, HISTORY_URL, liveFreshness, liveView, TREND_URL } from '../../shared/live.js'
import { applyScenario, pickOutdoorPm, outdoorStatus, decide, recommendWindow } from '../../shared/rules.js'

export const { school, currentAdmin, FLOORS, SPEEDS, scenarios, controlLog, RULES, historyFor, alertHistory } = d

// 시나리오 + 화면에서 바꾼 장치 설정(edits)을 반영한 현재 상태.
// edits는 장치 id로 묶는다 (공기청정기 AP-…, 창문 WD-…).
// 자동 모드·온라인 공기청정기는 규칙(decide)대로 전원을 다시 계산한다.
// 창문은 자동으로 움직이지 않고, 추천(rec)만 붙인다.
export function getSnapshot(scenarioKey = 'base', edits = {}) {
  const sc = d.scenarios[scenarioKey]
  const { rooms, outdoor } = applyScenario(d, sc)
  const outPm = pickOutdoorPm(outdoor)
  const outState = outdoorStatus(outPm.pm25)
  const purifiers = d.purifiers.map((base) => {
    const p = { ...base, ...edits[base.id] }
    if (!p.online || p.mode !== 'auto') return p
    const room = rooms.find((r) => r.id === p.roomId)
    return { ...p, power: decide({ sensor: room.sensor, outdoor: outState }).purifier === 'on' }
  })
  const windows = d.windows.map((base) => {
    const w = { ...base, ...edits[base.id] }
    const room = rooms.find((r) => r.id === w.roomId)
    const rec = w.online ? recommendWindow({ sensor: room.sensor, outdoor: outState, windowOpen: w.open }) : null
    return { ...w, rec }
  })
  return {
    rooms,
    outdoor,
    outPm,
    outState,
    purifiers,
    windows,
    alerts: [...sc.newAlerts, ...d.alerts],
  }
}

// ─────────────────────────────────────────────
// 데이터 모드: 'dummy'(시연 데이터) | 'live'(실제 센서)
// 처음 값은 환경변수(VITE_DATA_MODE=live면 라이브), 화면의 전환 버튼(setDataMode)으로 바꾼다.
// 화면은 환경변수를 직접 읽지 않고 useDataMode() / useLive()로만 분기한다.
// ─────────────────────────────────────────────
const modeStore = createModeStore(import.meta.env?.VITE_DATA_MODE === 'live' ? 'live' : 'dummy')
export const setDataMode = modeStore.set
export const useDataMode = () => useSyncExternalStore(modeStore.subscribe, modeStore.get)

// 라이브 값은 라이브 모드일 때만 받아 온다 (구독이 없으면 요청도 멈춤)
const liveStore = createLiveStore()
// 실제 장치 조작 (라이브 모드 전용). control.send('purifier', 'on') / control.reset()은 로그아웃 때
export const control = createControlStore({ liveStore })
export const useControl = () => useSyncExternalStore(control.subscribe, control.getState)
const NO_LIVE = { data: null }
const noSubscribe = () => () => {}
const noLive = () => NO_LIVE

// 라이브 모드의 현재 값. 더미 모드에서는 null.
// { status: 'connecting'|'ok'|'stale', ageText, error, view } — view는 데이터가 없으면 null (더미로 채우지 않음)
export function useLive() {
  const live = useDataMode() === 'live'
  const state = useSyncExternalStore(live ? liveStore.subscribe : noSubscribe, live ? liveStore.getState : noLive)
  if (!live) return null
  return { ...liveFreshness(state), error: state.error, view: state.data ? liveView(state.data) : null }
}

// 라이브 모드의 기록 (서버가 저장한 제어 이력·알림, io7 InfluxDB의 센서 추이). 화면에 있는 동안만 15초마다 받는다.
// { data, error, at } — data는 아직 못 받았으면 null, at은 받은 시각(ms). 실패해도 마지막 값은 유지한다 (더미로 채우지 않음)
function usePoll(url) {
  const [state, setState] = useState({ data: null, error: null, at: 0 })
  useEffect(() => {
    let stop = false
    const tick = async () => {
      try {
        const res = await fetch(url, { headers: { accept: 'application/json' } })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!stop) setState({ data, error: null, at: Date.now() })
      } catch (err) {
        if (!stop) setState((s) => ({ ...s, error: err.message }))
      }
    }
    tick()
    const id = setInterval(tick, HISTORY_POLL_MS)
    return () => { stop = true; clearInterval(id) }
  }, [url])
  return state
}
// days: 1(오늘) | 7
export const useHistory = (days = 1) => usePoll(`${HISTORY_URL}?days=${days}`)
export const useTrend = () => usePoll(TREND_URL)
