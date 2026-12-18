// 라이브 모드 화면: 엣지 서버가 보내 주는 실제 교실 1개의 값만 보여 준다.
// 값이 없거나 끊기면 더미로 채우지 않고 "데이터 없음 · 마지막 수신 n분 전"을 표시한다.
import { CircleCheck, TriangleAlert, Unplug, Wind } from 'lucide-react'
import { THRESHOLDS } from '../../../shared/rules.js'
import LiveDeviceCards from '../LiveDeviceCards.jsx'
import LiveFrame from '../LiveFrame.jsx'
import { outdoorSourceText } from '../../../shared/live.js'
import { ControlLog, TrendChart } from '../LiveHistory.jsx'
import { COLORS } from '../format.js'
import { Meter, Stat, StatusBadge } from '../ui.jsx'

const fmt = (n) => n.toLocaleString('ko-KR')
const HERO_ICON = { ok: CircleCheck, warn: Wind, bad: TriangleAlert }

export default function Live() {
  return (
    <LiveFrame emptyTitle="실시간 교실" title={(v) => v.room.name}>
      {(v) => <LiveBody v={v} />}
    </LiveFrame>
  )
}

function LiveBody({ v }) {
  const { sensor, outdoor } = v
  // 실내 센서 미연결(sensor=null)이면 '센서 미연결', 센서 하나만 고장(값 하나만 null)이면 그 칸만 '데이터 없음'
  const has = (k) => sensor?.[k] != null
  const pmBad = has('pm25') && sensor.pm25 >= THRESHOLDS.indoorPm25Bad
  const co2High = has('co2') && sensor.co2 >= THRESHOLDS.co2High
  const NO = '센서 미연결'
  // 실외 온도는 공공 API(기상청) 값. 습도는 rules.js pickOutdoorPm이 판단에 쓰는 값과 같은 것을 보여 준다
  const outTemp = outdoor.weather?.temperature
  const outHum = outdoor.sensor?.humidity ?? outdoor.weather?.humidity
  const humid = outHum >= THRESHOLDS.outdoorHumidityHigh
  const HeroIcon = HERO_ICON[v.judge?.level] ?? Unplug
  // 칸마다 높이와 줄이 같도록, 값이 없어도 빈 막대를 둔다
  const bar = (k, max, level, text) => <><Meter value={sensor?.[k] ?? 0} max={max} level={level} /><span>{!sensor ? NO : has(k) ? text : '데이터 없음'}</span></>
  // 기준 대비 막대: 기준값이 막대의 62% 자리에 오게 한다
  const limitOf = (k, limit, over, text) => bar(k, limit * 1.6, over ? (k === 'pm25' ? 'bad' : 'warn') : 'ok', text)

  return (
    <>
      <section className={`live-hero ${v.judge ? `lv-${v.judge.level}` : ''}`} aria-label="지금 판단">
        <span className="hero-icon"><HeroIcon size={34} aria-hidden /></span>
        <div>
          <h2>{v.decision ? v.decision.title : '실내 센서 연결을 기다리는 중이에요'}</h2>
          {v.decision && <p>{v.decision.message}</p>}
        </div>
        {v.judge && <StatusBadge level={v.judge.level}>{v.judge.label}</StatusBadge>}
      </section>

      {/* 실내와 실외를 나눠, 어디에서 잰 값인지 바로 보이게 한다 */}
      <div className="live-split live-places">
        <section className="card" aria-label="실내">
          <h2>실내</h2>
          <div className="stats-row live-stats">
            <Stat label="PM2.5" value={has('pm25') ? sensor.pm25 : '-'} unit={has('pm25') && '㎍/㎥'} tone={pmBad ? 'bad' : undefined}
              sub={limitOf('pm25', THRESHOLDS.indoorPm25Bad, pmBad, `기준 ${THRESHOLDS.indoorPm25Bad} 미만`)} />
            <Stat label="CO₂" value={has('co2') ? fmt(sensor.co2) : '-'} unit={has('co2') && 'ppm'} tone={co2High ? 'warn' : undefined}
              sub={limitOf('co2', THRESHOLDS.co2High, co2High, `기준 ${fmt(THRESHOLDS.co2High)} 미만`)} />
            <Stat label="온도" value={has('temperature') ? sensor.temperature.toFixed(1) : '-'} unit={has('temperature') && '°C'}
              sub={bar('temperature', 40, 'info', `적정 ${THRESHOLDS.comfortTemp.join('~')}`)} />
            <Stat label="습도" value={has('humidity') ? sensor.humidity : '-'} unit={has('humidity') && '%'}
              sub={bar('humidity', 100, 'info', `적정 ${THRESHOLDS.comfortHumidity.join('~')}`)} />
          </div>
        </section>
        <section className="card" aria-label="실외">
          <h2>실외</h2>
          <div className="stats-row live-stats">
            {/* 실외 센서 값인지 공공 API 값인지, 바꿨다면 왜인지 값 아래에 적는다 */}
            <Stat label="PM2.5" value={v.outPm ?? '-'} unit={v.outPm != null && '㎍/㎥'} tone={v.outState === 'bad' ? 'bad' : undefined}
              sub={<><Meter value={v.outPm ?? 0} max={THRESHOLDS.outdoorPm25Bad * 1.6} level={v.outState === 'bad' ? 'bad' : 'ok'} /><span>{outdoorSourceText(outdoor)}</span></>} />
            <Stat label="온도" value={outTemp ?? '-'} unit={outTemp != null && '°C'}
              sub={<><Meter value={Math.max(0, outTemp ?? 0)} max={40} level="info" /><span>{outTemp == null ? '데이터 없음' : '공공 API'}</span></>} />
            <Stat label="습도" value={outHum ?? '-'} unit={outHum != null && '%'} tone={humid ? 'warn' : undefined}
              sub={<><Meter value={outHum ?? 0} max={100} level={humid ? 'warn' : 'info'} /><span>{outHum == null ? '데이터 없음' : outdoor.sensor?.humidity == null ? '공공 API' : v.virtual ? '가상 센서' : '실외 센서'}</span></>} />
          </div>
        </section>
      </div>

      <div className="device-pair compact"><LiveDeviceCards purifier={v.purifier} win={v.window} windowRec={v.windowRec} /></div>

      <div className="live-split">
        <TrendChart title="오늘 실내·실외 PM2.5" unit="㎍/㎥" limit={THRESHOLDS.indoorPm25Bad}
          lines={[{ key: 'outPm25', name: '실외 센서', color: COLORS.warn }, { key: 'pm25', name: '실내', color: COLORS.primary }]} />
        <ControlLog limit={6} />
      </div>
    </>
  )
}
