// 라이브 모드의 나머지 메뉴: 시연 모드와 같은 메뉴를 보여 주되, 실제로 받은 값만 쓴다.
// 기록·알림처럼 저장하는 곳(DB)이 아직 없는 화면은 더미로 채우지 않고 안내만 보여 준다.
import { BellOff } from 'lucide-react'
import { alertText, kstAt } from '../../../shared/live.js'
import { Link } from 'react-router-dom'
import { THRESHOLDS } from '@shared/rules.js'
import { apiPmText, purifierText, windowText } from '../../../shared/live.js'
import { control, RULES, useControl, useHistory } from '../api.js'
import { COLORS, fmt } from '../format.js'
import LiveDeviceCards from '../LiveDeviceCards.jsx'
import LiveFrame from '../LiveFrame.jsx'
import { ControlLog, TrendChart } from '../LiveHistory.jsx'
import { Card, Stat, StatusBadge } from '../ui.jsx'
import { AccountSection } from './Settings.jsx'

export function LiveMonitoring() {
  return (
    <LiveFrame emptyTitle="교실별 모니터링">
      {({ room, sensor, judge, decision, purifier, window: win }) => {
        const cell = (k, unit, show = (n) => n) => (sensor?.[k] != null ? `${show(sensor[k])}${unit}` : '데이터 없음')
        const rule = decision && RULES.find((r) => r.id === decision.rule)
        return (
          <>
            <Card>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>교실</th><th>상태</th><th>PM2.5</th><th>CO₂</th><th>온도</th><th>습도</th><th>공기청정기</th><th>창문</th><th><span className="sr-only">상세</span></th></tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>{room.name}</strong></td>
                      <td>{judge ? <StatusBadge level={judge.level}>{judge.label}</StatusBadge> : '센서 미연결'}</td>
                      <td className="num">{cell('pm25', '㎍/㎥')}</td>
                      <td className="num">{cell('co2', 'ppm', fmt)}</td>
                      <td className="num">{cell('temperature', '°C', (n) => n.toFixed(1))}</td>
                      <td className="num">{cell('humidity', '%')}</td>
                      <td>{purifierText(purifier)}</td>
                      <td>{windowText(win)}</td>
                      <td><Link to="/" className="link">상세 보기</Link></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
            <div className="live-stack">
              <TrendChart title="최근 24시간 CO₂" unit="ppm" limit={THRESHOLDS.co2High} lines={[{ key: 'co2', name: '실내 CO₂', color: COLORS.primary }]} />
              <div className="detail-grid">
                <ControlLog title="장치 제어 이력" />
                <Card title="지금 적용된 제어 규칙">
                  {rule ? (
                    <ul className="rule-list">
                      <li><span className="rule-no">{rule.id}</span><div><strong>{rule.title}</strong><span className="muted block">{rule.desc}</span></div></li>
                    </ul>
                  ) : <p className="empty">실내 센서가 연결되면 보여요.</p>}
                </Card>
              </div>
            </div>
          </>
        )
      }}
    </LiveFrame>
  )
}

export function LiveDevices() {
  return (
    <LiveFrame emptyTitle="장치 제어">
      {({ sensor, outdoor, purifier, window: win, windowRec, virtual }) => (
        <>
          <div className="stats-row stats-4">
            <Connection label="공기청정기" d={purifier} />
            <Connection label="창문" d={win} />
            <Connection label="실내 센서" d={sensor && { online: true }} virtual={virtual} />
            <Connection label="실외 센서" d={outdoor.sensor} virtual={virtual} />
          </div>
          <div className="dash-grid">
            <div className="col">
              <div className="device-pair"><LiveDeviceCards purifier={purifier} win={win} windowRec={windowRec} /></div>
              <ControlLog />
            </div>
            <div className="col">
              <Card title="자동 제어 규칙">
                <ul className="rule-list">
                  {RULES.map((r) => (
                    <li key={r.id}>
                      <span className="rule-no">{r.id}</span>
                      <div><strong>{r.title}</strong><span className="muted block">{r.desc}</span></div>
                    </li>
                  ))}
                </ul>
              </Card>
              <VirtualSensor on={virtual} />
            </div>
          </div>
        </>
      )}
    </LiveFrame>
  )
}

// 연결 상태 한 칸. d: { online } | null(아직 받은 적 없음)
function Connection({ label, d, virtual }) {
  const [value, tone] = virtual ? ['가상 센서'] : !d ? ['미연결'] : d.online ? ['연결됨', 'ok'] : ['끊김', 'bad']
  return <Stat label={label} value={value} tone={tone} />
}

// 센서가 고장 났을 때 쓰는 시연용 예비 수단: 라파가 센서 대신 값을 보낸다 (rule_engine/app.py)
function VirtualSensor({ on }) {
  const { pending, message, device } = useControl()
  const result = device === 'sim' && message
  return (
    <Card title="가상 센서 (시연용)">
      <p className="muted" style={{ margin: '0 0 12px' }}>센서 대신 가상 값을 보내요. 바깥 공기가 좋을 때와 나쁠 때를 1분 40초 동안 차례로 보여 주기를 반복하고, 자동 제어는 실제로 움직여요.</p>
      <div className="btn-group" role="group" aria-label="가상 센서">
        <button type="button" className="btn" disabled={on || Boolean(pending)} onClick={() => control.send('sim', 'start')}>가상 센서 시작</button>
        <button type="button" className="btn" disabled={!on || Boolean(pending)} onClick={() => control.send('sim', 'stop')}>정지</button>
      </div>
      <p role="status" className={result && !result.ok ? 'txt-bad' : 'muted'} style={{ margin: '12px 0 0' }}>
        {pending === 'sim' ? '라파의 응답을 확인하고 있어요' : result ? result.text : '10분 뒤 저절로 꺼져요.'}
      </p>
    </Card>
  )
}

// 서버가 저장한 실내 기준 초과 기록 (최근 7일). 기준 근처에서 반복해 쌓이지 않게, 충분히 내려간 뒤 다시 넘을 때만 새로 남는다
const dayText = (ms) => new Date(ms).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })

export function LiveAlerts() {
  const { data, error } = useHistory(7)
  const events = data?.events ?? []
  const alerts = events.filter((e) => e.kind === 'alert')
  const today = dayText(Date.now())
  const todayAlerts = alerts.filter((e) => dayText(e.at) === today)
  const count = (level) => (data ? todayAlerts.filter((e) => e.level === level).length : '-')
  const autoOn = data ? events.filter((e) => e.kind === 'control' && e.by === 'auto' && e.action === 'on' && dayText(e.at) === today).length : '-'
  return (
    <>
      <div className="page-head"><div><h1 className="page-title">알림 이력</h1><p className="page-sub">최근 7일 · 실내 기준을 넘은 순간</p></div></div>
      <div className="stats-row stats-4">
        <Stat label="오늘 경고" value={count('bad')} tone={count('bad') ? 'bad' : undefined} sub={`PM2.5 ${THRESHOLDS.indoorPm25Bad}㎍/㎥ 이상`} />
        <Stat label="오늘 주의" value={count('warn')} tone={count('warn') ? 'warn' : undefined} sub={`CO₂ ${fmt(THRESHOLDS.co2High)}ppm 이상`} />
        <Stat label="오늘 자동 가동" value={autoOn} sub="공기청정기가 자동으로 켜진 횟수" />
        <Stat label="7일 알림" value={data ? alerts.length : '-'} sub={alerts[0] ? `마지막 ${dayText(alerts[0].at)} ${kstAt(alerts[0].at)}` : '아직 없어요'} />
      </div>
      <Card title="기록">
        {alerts.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>날짜</th><th>시각</th><th>구분</th><th>내용</th></tr></thead>
              <tbody>
                {alerts.map((e) => (
                  <tr key={e.id}>
                    <td>{dayText(e.at)}</td>
                    <td className="num">{kstAt(e.at)}</td>
                    <td><span className={`tag lv-${e.level}`}>{e.level === 'bad' ? '경고' : '주의'}</span></td>
                    <td>{alertText(e)}{e.sim ? <span className="muted"> (가상 센서)</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="live-empty" role="status">
            <BellOff size={40} aria-hidden color="var(--text-sub)" />
            <h2>{!data && error ? '알림 기록을 불러오지 못했어요' : '저장된 알림이 없어요'}</h2>
            <p>{!data && error ? '서버에 다시 연결되면 보여요.' : '실내 PM2.5나 CO₂가 기준을 넘으면 여기에 쌓여요.'}</p>
          </div>
        )}
      </Card>
    </>
  )
}

export function LiveSettings({ logout }) {
  return (
    <>
      <LiveFrame emptyTitle="설정">
        {({ outdoor, outPm, outSource }) => (
          <Card title="실외 데이터">
            <dl className="live-rows">
              <div><dt>지금 쓰는 값</dt><dd>{outPm ?? '-'}㎍/㎥ · {{ sensor: '실외 센서', api: '공공 API', unknown: '받은 값 없음' }[outSource]}</dd></div>
              <div><dt>공공 API</dt><dd>{apiPmText(outdoor.api)}</dd></div>
            </dl>
          </Card>
        )}
      </LiveFrame>
      <div className="live-grid">
        <Card title="판단 기준값">
          <dl className="live-rows">
            <div><dt>CO₂ 환기 기준</dt><dd>{fmt(THRESHOLDS.co2High)}ppm</dd></div>
            <div><dt>실내 PM2.5 경고 기준</dt><dd>{THRESHOLDS.indoorPm25Bad}㎍/㎥</dd></div>
            <div><dt>실외 PM2.5 나쁨 기준</dt><dd>{THRESHOLDS.outdoorPm25Bad}㎍/㎥</dd></div>
          </dl>
          <p className="muted" style={{ margin: '12px 0 0' }}>기준값 변경은 서버를 연결한 뒤에 열려요.</p>
        </Card>
        <AccountSection logout={logout} />
      </div>
    </>
  )
}
