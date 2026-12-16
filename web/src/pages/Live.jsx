// 라이브 모드 화면: 엣지 서버가 보내 주는 실제 교실 1개의 값만 보여 준다.
// 값이 없거나 끊기면 더미로 채우지 않고 "데이터 없음 · 마지막 수신 n분 전"을 표시한다.
import { THRESHOLDS } from '../../../shared/rules.js'
import LiveDeviceCards from '../LiveDeviceCards.jsx'
import LiveFrame from '../LiveFrame.jsx'
import { apiPmText, kstTime, weatherText } from '../../../shared/live.js'
import { PendingChart, PendingLog } from '../LivePending.jsx'
import { COLORS } from '../format.js'
import { Card, Meter, Stat, StatusBadge } from '../ui.jsx'

const fmt = (n) => n.toLocaleString('ko-KR')
const OUT_LABEL = { good: '보통', bad: '나쁨', unknown: '알 수 없음' }
const SOURCE_LABEL = { sensor: '실외 센서 값', api: '공공 API 값 (센서 대신)', unknown: '받은 값 없음' }

export default function Live() {
  return (
    <LiveFrame emptyTitle="실시간 교실" title={(v) => v.room.name}>
      {(v) => <LiveBody v={v} />}
    </LiveFrame>
  )
}

function LiveBody({ v }) {
  const { sensor, outdoor, purifier, window: win } = v
  // 실내 센서 미연결(sensor=null)이면 '센서 미연결', 센서 하나만 고장(값 하나만 null)이면 그 칸만 '데이터 없음'
  const has = (k) => sensor?.[k] != null
  const pmBad = has('pm25') && sensor.pm25 >= THRESHOLDS.indoorPm25Bad
  const co2High = has('co2') && sensor.co2 >= THRESHOLDS.co2High
  const NO = '센서 미연결'
  const subOf = (k, text) => (!sensor ? NO : has(k) ? text : '데이터 없음')
  // 기준 대비 막대: 기준값이 막대의 62% 자리에 오게 한다
  const limitOf = (k, limit, over, text) => (has(k) ? <><Meter value={sensor[k]} max={limit * 1.6} level={over ? (k === 'pm25' ? 'bad' : 'warn') : 'ok'} /><span>{text}</span></> : subOf(k))
  const at = (iso) => (kstTime(iso) ? ` (${kstTime(iso)})` : '')

  return (
    <>
      <section className={`live-hero ${v.judge ? `lv-${v.judge.level}` : ''}`} aria-label="지금 판단">
        {v.judge && <StatusBadge level={v.judge.level}>{v.judge.label}</StatusBadge>}
        <h2>{v.decision ? v.decision.title : '실내 센서 연결을 기다리는 중이에요'}</h2>
        <p>{v.decision ? v.decision.message : '실내 센서가 연결되면 공기 상태를 판단해 알려 드려요.'}</p>
      </section>

      <div className="stats-row stats-4">
        <Stat label="실내 PM2.5" value={has('pm25') ? sensor.pm25 : '-'} unit={has('pm25') && '㎍/㎥'} tone={pmBad ? 'bad' : undefined}
          sub={limitOf('pm25', THRESHOLDS.indoorPm25Bad, pmBad, `기준 ${THRESHOLDS.indoorPm25Bad}㎍/㎥ 미만`)} />
        <Stat label="실내 CO₂" value={has('co2') ? fmt(sensor.co2) : '-'} unit={has('co2') && 'ppm'} tone={co2High ? 'warn' : undefined}
          sub={limitOf('co2', THRESHOLDS.co2High, co2High, `기준 ${fmt(THRESHOLDS.co2High)}ppm 미만`)} />
        <Stat label="온도" value={has('temperature') ? sensor.temperature.toFixed(1) : '-'} unit={has('temperature') && '°C'}
          sub={subOf('temperature', `적정 ${THRESHOLDS.comfortTemp.join('~')}°C`)} />
        <Stat label="습도" value={has('humidity') ? sensor.humidity : '-'} unit={has('humidity') && '%'}
          sub={subOf('humidity', `적정 ${THRESHOLDS.comfortHumidity.join('~')}%`)} />
      </div>

      <div className="dash-grid">
        <div className="col">
          <PendingChart title="오늘 실내·실외 PM2.5" extra={
            <span className="legend">
              <span><i className="lg-line" />실내</span>
              <span><i className="lg-line" style={{ borderColor: COLORS.warn }} />실외</span>
            </span>
          } />
          <PendingLog />
        </div>
        <div className="col">
          <LiveDeviceCards purifier={purifier} win={win} windowRec={v.windowRec} />
          <Card title="실외 공기">
            <dl className="live-rows">
              <div><dt>판단에 쓴 값</dt><dd>{v.outPm ?? '-'}㎍/㎥ · {OUT_LABEL[v.outState]}</dd></div>
              <div><dt>출처</dt><dd>{SOURCE_LABEL[v.outSource]}</dd></div>
              <div><dt>실외 센서</dt><dd>{outdoor.sensor ? `${outdoor.sensor.pm25 ?? '-'}㎍/㎥${outdoor.sensor.online ? '' : ' (연결 끊김)'}` : NO}</dd></div>
              <div><dt>공공 API (참고)</dt><dd>{apiPmText(outdoor.api)}{outdoor.api ? at(outdoor.api.measuredAt) : ''}</dd></div>
              <div><dt>날씨</dt><dd>{weatherText(outdoor.weather)}{outdoor.weather ? at(outdoor.weather.observedAt) : ''}</dd></div>
            </dl>
          </Card>
        </div>
      </div>
    </>
  )
}
