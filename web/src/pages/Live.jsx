// 라이브 모드 화면: 엣지 서버가 보내 주는 실제 교실 1개의 값만 보여 준다.
// 값이 없거나 끊기면 더미로 채우지 않고 "데이터 없음 · 마지막 수신 n분 전"을 표시한다.
import { RadioTower, TriangleAlert } from 'lucide-react'
import { THRESHOLDS } from '../../../shared/rules.js'
import { useLive } from '../api.js'
import { apiPmText, kstTime, weatherText } from '../../../shared/live.js'
import { Card, Stat, StatusBadge } from '../ui.jsx'

const fmt = (n) => n.toLocaleString('ko-KR')
const OUT_LABEL = { good: '보통', bad: '나쁨', unknown: '알 수 없음' }
const SOURCE_LABEL = { sensor: '실외 센서 값', api: '공공 API 값 (센서 대신)', unknown: '받은 값 없음' }

export default function Live() {
  const live = useLive()
  const v = live.view

  // 아직 한 번도 받지 못함
  if (!v) {
    return (
      <>
        <PageHead sub={live.ageText} />
        <Card>
          <div className="live-empty" role="status">
            <RadioTower size={40} aria-hidden color="var(--text-sub)" />
            <h2>데이터 없음</h2>
            <p>{live.ageText}</p>
            <p className="muted">센서 ESP32와 엣지 서버(라즈베리파이)가 켜져 있는지 확인해 주세요.</p>
            {live.error && <p className="muted">연결 오류: {live.error}</p>}
          </div>
        </Card>
      </>
    )
  }

  const { room, sensor, outdoor, purifier, window: win } = v
  // 실내 센서 미연결(sensor=null)이면 '센서 미연결', 센서 하나만 고장(값 하나만 null)이면 그 칸만 '데이터 없음'
  const has = (k) => sensor?.[k] != null
  const pmBad = has('pm25') && sensor.pm25 >= THRESHOLDS.indoorPm25Bad
  const co2High = has('co2') && sensor.co2 >= THRESHOLDS.co2High
  const NO = '센서 미연결'
  const subOf = (k, text) => (!sensor ? NO : has(k) ? text : '데이터 없음')
  const at = (iso) => (kstTime(iso) ? ` (${kstTime(iso)})` : '')

  return (
    <>
      <PageHead title={room.name} sub={live.ageText} />

      {/* 받다가 끊김: 마지막 값은 보여 주되, 지금 값이 아니라는 걸 분명히 알린다 */}
      {live.status === 'stale' && (
        <div className="live-banner" role="alert">
          <TriangleAlert size={18} aria-hidden />
          새 값이 들어오지 않아요 · {live.ageText}. 아래는 마지막으로 받은 값이에요.
        </div>
      )}

      <div className="stats-row stats-4">
        <Stat label="실내 PM2.5" value={has('pm25') ? sensor.pm25 : '-'} unit={has('pm25') && '㎍/㎥'} tone={pmBad ? 'bad' : undefined}
          sub={subOf('pm25', `기준 ${THRESHOLDS.indoorPm25Bad}㎍/㎥ 미만`)} />
        <Stat label="실내 CO₂" value={has('co2') ? fmt(sensor.co2) : '-'} unit={has('co2') && 'ppm'} tone={co2High ? 'warn' : undefined}
          sub={subOf('co2', `기준 ${fmt(THRESHOLDS.co2High)}ppm 미만`)} />
        <Stat label="온도" value={has('temperature') ? sensor.temperature.toFixed(1) : '-'} unit={has('temperature') && '°C'}
          sub={subOf('temperature', `적정 ${THRESHOLDS.comfortTemp.join('~')}°C`)} />
        <Stat label="습도" value={has('humidity') ? sensor.humidity : '-'} unit={has('humidity') && '%'}
          sub={subOf('humidity', `적정 ${THRESHOLDS.comfortHumidity.join('~')}%`)} />
      </div>

      <div className="live-grid">
        <Card title="지금 판단" extra={v.judge && <StatusBadge level={v.judge.level}>{v.judge.label}</StatusBadge>}>
          <p style={{ whiteSpace: 'pre-line', fontWeight: 700, fontSize: 18, margin: '0 0 6px' }}>{v.decision ? v.decision.title : '실내 센서 연결을 기다리는 중이에요'}</p>
          <p className="muted" style={{ margin: 0 }}>{v.decision ? v.decision.message : '실내 센서가 연결되면 공기 상태를 판단해 알려 드려요.'}</p>
        </Card>

        <Card title="실외 공기">
          <dl className="live-rows">
            <div><dt>판단에 쓴 값</dt><dd>{v.outPm ?? '-'}㎍/㎥ · {OUT_LABEL[v.outState]}</dd></div>
            <div><dt>출처</dt><dd>{SOURCE_LABEL[v.outSource]}</dd></div>
            <div><dt>실외 센서</dt><dd>{outdoor.sensor ? `${outdoor.sensor.pm25 ?? '-'}㎍/㎥${outdoor.sensor.online ? '' : ' (연결 끊김)'}` : NO}</dd></div>
            <div><dt>공공 API (참고)</dt><dd>{apiPmText(outdoor.api)}{outdoor.api ? at(outdoor.api.measuredAt) : ''}</dd></div>
            <div><dt>날씨</dt><dd>{weatherText(outdoor.weather)}{outdoor.weather ? at(outdoor.weather.observedAt) : ''}</dd></div>
          </dl>
        </Card>

        <Card title="장치 상태">
          <dl className="live-rows">
            <div><dt>공기청정기</dt><dd>{!purifier ? NO : purifier.online ? `${purifier.power ? '켜짐' : '꺼짐'} · ${purifier.mode === 'auto' ? '자동' : '수동'}` : '연결 끊김'}</dd></div>
            <div><dt>창문</dt><dd>{!win ? NO : win.online ? (win.open ? '열림' : '닫힘') : '연결 끊김'}</dd></div>
            <div><dt>창문 추천</dt><dd>{v.windowRec ? v.windowRec.title : '없음'}</dd></div>
          </dl>
          <p className="muted" style={{ margin: '12px 0 0' }}>원격 제어는 엣지 서버 명령(cmd) 연결 후에 열려요.</p>
        </Card>
      </div>
    </>
  )
}

function PageHead({ title = '실시간 교실', sub }) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub">실제 센서값 · {sub}</p>
      </div>
    </div>
  )
}
