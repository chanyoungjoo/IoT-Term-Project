// 화면에 나와야 할 "정답"을 더미 데이터와 규칙에서 직접 계산한다.
// - 웹과 같은 getSnapshot()·규칙을 쓰므로, 시나리오나 교실이 추가돼도 테스트를 고칠 필요가 없다.
// - 대신 이 방식은 "규칙이 화면까지 맞게 연결됐는지"를 본다. 규칙 자체가 맞는지는
//   web/src/api.test.js(단위 테스트)와 아래 테스트들의 고정 기대값이 확인한다.
import { getSnapshot, scenarios, FLOORS } from '../../web/src/api.js'
import { judgeRoom, decide, summarize } from '../../shared/rules.js'

export { scenarios, FLOORS }

// 시연용 시나리오 버튼으로 바꿀 수 있는 시나리오 (base는 '처음 상태로 되돌리기')
export const scenarioKeys = Object.keys(scenarios).filter((k) => k !== 'base')

const fmt = (n) => n.toLocaleString('ko-KR') // 화면과 같은 천 단위 쉼표

// 공기청정기 표시 문구 (교실 카드)
export const purifierText = (p) => (!p.online ? '연결 끊김' : p.power ? '가동 중' : '대기')

export function expectedFor(scenarioKey) {
  const snap = getSnapshot(scenarioKey)
  const sum = summarize(snap.rooms, snap.purifiers)
  const outLabel = snap.outState === 'bad' ? '나쁨' : snap.outState === 'good' ? '보통' : '알 수 없음'
  const rooms = snap.rooms.map((r) => {
    const p = snap.purifiers.find((x) => x.roomId === r.id)
    return {
      id: r.id,
      name: r.name,
      floor: r.floor,
      pm25: String(r.sensor.pm25),
      co2: fmt(r.sensor.co2),
      status: judgeRoom(r.sensor).label,                    // 정상 / 주의 / 경고
      purifier: purifierText(p),
      decision: decide({ sensor: r.sensor, outdoor: snap.outState, purifierMode: p.mode }).title,
    }
  })
  return {
    sum,                                                    // total, ok, warn, bad, purifiersOn ...
    outPm: snap.outPm.pm25 == null ? '-' : String(snap.outPm.pm25),
    outLabel,
    rooms,
    alerts: snap.alerts.map((a) => a.text),
    patchedRoomIds: Object.keys(scenarios[scenarioKey].roomPatch),
  }
}
