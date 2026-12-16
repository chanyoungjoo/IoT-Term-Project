// 라이브 모드의 나머지 메뉴: 시연 모드와 같은 메뉴를 보여 주되, 실제로 받은 값만 쓴다.
// 기록·알림처럼 저장하는 곳(DB)이 아직 없는 화면은 더미로 채우지 않고 안내만 보여 준다.
import { useState } from 'react'
import { BellOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { THRESHOLDS } from '@shared/rules.js'
import { apiPmText, purifierText, windowText } from '../../../shared/live.js'
import { control, RULES, useControl } from '../api.js'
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
      {({ sensor, outdoor, purifier, window: win, windowRec, virtual }) => (
        <div className="live-grid">
          <Card title="장치 상태">
            <dl className="live-rows">
              <div><dt>실내 센서</dt><dd>{virtual ? '가상 센서' : sensor ? '연결됨' : '센서 미연결'}</dd></div>
              <div><dt>실외 센서</dt><dd>{virtual ? '가상 센서' : !outdoor.sensor ? '센서 미연결' : outdoor.sensor.online ? '연결됨' : '연결 끊김'}</dd></div>
              <div><dt>공기청정기</dt><dd>{purifierText(purifier)}</dd></div>
              <div><dt>창문</dt><dd>{windowText(win)}</dd></div>
              <div><dt>창문 추천</dt><dd>{windowRec ? windowRec.title : '없음'}</dd></div>
            </dl>
          </Card>
          <RemoteControl purifier={purifier} win={win} />
          <VirtualSensor on={virtual} />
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

// 명령을 보내고, 장치가 바뀐 상태를 보고해야 성공으로 보여 준다 (shared/control.js)
function RemoteControl({ purifier, win }) {
  const { unlocked, pending, message } = useControl()
  const [pw, setPw] = useState('')
  const button = (device, action, label, online) => (
    <button type="button" className="btn" disabled={!unlocked || !online || Boolean(pending)} onClick={() => control.send(device, action)}>{label}</button>
  )
  return (
    <Card title="원격 제어">
      {!unlocked && (
        <form className="pw-form" style={{ display: 'grid', gridTemplateColumns: '1fr', marginBottom: 14 }} onSubmit={(e) => { e.preventDefault(); control.unlock(pw); setPw('') }}>
          <label className="text-field"><span>조작 비밀번호</span>
            <input type="password" value={pw} autoComplete="off" onChange={(e) => setPw(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!pw}>조작 시작하기</button>
        </form>
      )}
      <div className="btn-group" role="group" aria-label="공기청정기 원격 제어">
        {button('purifier', 'on', '공기청정기 켜기', purifier?.online)}
        {button('purifier', 'off', '공기청정기 끄기', purifier?.online)}
      </div>
      <div className="btn-group" role="group" aria-label="창문 원격 제어" style={{ marginTop: 10 }}>
        {button('window', 'open', '창문 열기', win?.online)}
        {button('window', 'close', '창문 닫기', win?.online)}
      </div>
      <p role="status" className={message && !message.ok ? 'txt-bad' : 'muted'} style={{ margin: '12px 0 0' }}>
        {pending ? '명령을 보내고 장치를 확인하고 있어요' : message?.text ?? '공기청정기를 직접 조작하면 10분 동안 자동 제어가 멈춰요.'}
      </p>
    </Card>
  )
}

// 센서가 고장 났을 때 쓰는 시연용 예비 수단: 라파가 센서 대신 값을 보낸다 (rule_engine/app.py)
function VirtualSensor({ on }) {
  const { unlocked, pending } = useControl()
  return (
    <Card title="가상 센서 (시연용)">
      <p className="muted" style={{ margin: '0 0 12px' }}>센서 대신 가상 값을 보내요. CO₂와 PM2.5가 3분 동안 차례로 올랐다가 내려가고, 자동 제어는 실제로 움직여요.</p>
      <div className="btn-group" role="group" aria-label="가상 센서">
        <button type="button" className="btn" disabled={!unlocked || on || Boolean(pending)} onClick={() => control.send('sim', 'start')}>가상 센서 시작</button>
        <button type="button" className="btn" disabled={!unlocked || !on || Boolean(pending)} onClick={() => control.send('sim', 'stop')}>정지</button>
      </div>
      <p className="muted" style={{ margin: '12px 0 0' }}>{unlocked ? '10분 뒤 저절로 꺼져요.' : '원격 제어에서 조작 비밀번호를 입력하면 쓸 수 있어요.'}</p>
    </Card>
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
