// 사용자 앱 홈에 나와야 할 "정답"을 더미 데이터와 규칙으로 계산한다.
// app/src/api.js의 getRoomView()와 같은 방식 (그 파일은 확장자 없는 import라 Node에서 직접 못 불러옴)
import * as d from '../../shared/dummyData.js'
import { judgeRoom, decide, pickOutdoorPm, outdoorStatus, recommendWindow, THRESHOLDS } from '../../shared/rules.js'
import { weatherText } from '../../shared/live.js'

export const { appHomeStates, currentTeacher, SPEEDS } = d

// 홈 화면의 시연용 상태 버튼 이름
export const DEMO_LABEL = { normal: '정상', co2: 'CO₂ 높음', outdoorBad: '실외 나쁨' }

const fmt = (n) => n.toLocaleString('ko-KR')
export const roomName = (id) => d.rooms.find((r) => r.id === id).name

export function homeExpected(demo, roomId = currentTeacher.defaultRoomId) {
  const room = d.rooms.find((r) => r.id === roomId)
  const preset = appHomeStates[demo]
  const usePreset = preset && preset.roomId === roomId
  const sensor = usePreset ? preset.sensor : room.sensor
  const outPm = usePreset ? preset.outdoorPm25 : pickOutdoorPm(d.outdoor).pm25
  const outState = outdoorStatus(outPm)
  const win = d.windows.find((w) => w.roomId === roomId)
  const open = usePreset ? preset.windowOpen : win.open
  const purifier = d.purifiers.find((p) => p.roomId === roomId)
  const decision = decide({ sensor, outdoor: outState, purifierMode: purifier.mode })
  const rec = win.online ? recommendWindow({ sensor, outdoor: outState, windowOpen: open }) : null
  const co2Warn = sensor.co2 >= THRESHOLDS.co2High
  return {
    roomName: room.name,
    title: decision.title,
    status: judgeRoom(sensor).label,
    co2Label: `실내 CO₂ ${fmt(sensor.co2)}, ${co2Warn ? '환기 필요' : '양호'}`,
    outLabel: `실외 PM2.5 ${outPm ?? '-'}, ${outState === 'bad' ? '나쁨' : outState === 'good' ? '보통' : '알 수 없음'}, ${weatherText(d.outdoor.weather).replace('기온 ', '')}`, // 히어로 카드 아래 날씨 한 줄
    inBar: `교실 안 PM2.5 ${sensor.pm25}`,
    outBar: `바깥 PM2.5 ${outPm ?? '알 수 없음'}`,
    windowState: open ? '열려 있어요' : '닫혀 있어요',
    windowButton: open ? '창문 닫기' : '창문 열기',
    recTitle: rec?.title ?? null,
    isDemo: usePreset,
  }
}
