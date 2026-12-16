// 라이브 모드의 나머지 메뉴: 시연 모드와 같은 메뉴를 보여 주되, 실제로 받은 값만 쓴다.
// 기록·알림처럼 저장하는 곳(DB)이 아직 없는 화면은 더미로 채우지 않고 안내만 보여 준다.
import { BellOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { THRESHOLDS } from '@shared/rules.js'
import { apiPmText, purifierText, windowText } from '../../../shared/live.js'
import { RULES } from '../api.js'
import { fmt } from '../format.js'
import LiveFrame from '../LiveFrame.jsx'
import { Card, StatusBadge } from '../ui.jsx'
import { AccountSection } from './Settings.jsx'

export function LiveMonitoring() {
  return (
    <LiveFrame emptyTitle="교실별 모니터링">
      {({ room, sensor, judge, purifier, window: win }) => {
        const cell = (k, unit, show = (n) => n) => (sensor?.[k] != null ? `${show(sensor[k])}${unit}` : '데이터 없음')
        return (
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
        )
      }}
    </LiveFrame>
  )
}

export function LiveDevices() {
  return (
    <LiveFrame emptyTitle="장치 제어">
      {({ sensor, outdoor, purifier, window: win, windowRec }) => (
        <div className="live-grid">
          <Card title="장치 상태">
            <dl className="live-rows">
              <div><dt>실내 센서</dt><dd>{sensor ? '연결됨' : '센서 미연결'}</dd></div>
              <div><dt>실외 센서</dt><dd>{!outdoor.sensor ? '센서 미연결' : outdoor.sensor.online ? '연결됨' : '연결 끊김'}</dd></div>
              <div><dt>공기청정기</dt><dd>{purifierText(purifier)}</dd></div>
              <div><dt>창문</dt><dd>{windowText(win)}</dd></div>
              <div><dt>창문 추천</dt><dd>{windowRec ? windowRec.title : '없음'}</dd></div>
            </dl>
          </Card>
          <Card title="원격 제어">
            {/* 실제 명령(cmd) 연결 전이라 눌러도 움직이는 척하지 않도록 모두 비활성화 */}
            <div className="btn-group" role="group" aria-label="공기청정기 원격 제어">
              <button type="button" className="btn" disabled>공기청정기 켜기</button>
              <button type="button" className="btn" disabled>공기청정기 끄기</button>
            </div>
            <div className="btn-group" role="group" aria-label="창문 원격 제어" style={{ marginTop: 10 }}>
              <button type="button" className="btn" disabled>창문 열기</button>
              <button type="button" className="btn" disabled>창문 닫기</button>
            </div>
            <p className="muted" style={{ margin: '12px 0 0' }}>서버 명령을 연결하면 여기서 조작할 수 있어요.</p>
          </Card>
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
        </div>
      )}
    </LiveFrame>
  )
}

export function LiveAlerts() {
  return (
    <>
      <div className="page-head"><div><h1 className="page-title">알림 이력</h1></div></div>
      <Card>
        <div className="live-empty" role="status">
          <BellOff size={40} aria-hidden color="var(--text-sub)" />
          <h2>저장된 알림이 없어요</h2>
          <p>실제 센서의 알림 기록은 저장 기능을 연결하면 여기에 쌓여요.</p>
        </div>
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
