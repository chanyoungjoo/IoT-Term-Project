// 라이브 모드의 장치 카드 (대시보드·장치 제어 공용): 상태와 버튼을 한 카드에 둔다.
// 명령을 보내고, 장치가 바뀐 상태를 보고해야 성공으로 보여 준다 (shared/control.js)
import { Fan, Grid2x2 } from 'lucide-react'
import { purifierText, windowText } from '../../shared/live.js'
import { control, useControl } from './api.js'
import { Card } from './ui.jsx'

export default function LiveDeviceCards({ purifier, win, windowRec }) {
  return (
    <>
      <DeviceCard
        id="window" icon={Grid2x2} name="창문" data={win} state={windowText(win)} on={win?.open} rec={windowRec}
        actions={[['open', '열기'], ['close', '닫기']]}
      />
      <DeviceCard
        id="purifier" icon={Fan} name="공기청정기" data={purifier} state={purifierText(purifier)} on={purifier?.power}
        actions={[['on', '켜기'], ['off', '끄기']]}
      />
    </>
  )
}

// 열림 감지가 틀릴 수도 있어서, 이미 그 상태로 보여도 버튼을 잠그지 않는다
function DeviceCard({ id, icon: Icon, name, data, state, on, rec, actions }) {
  const { pending, message, device } = useControl()
  const online = Boolean(data?.online)
  const result = device === id && message
  return (
    <Card className={`device-card dev-${id} ${online ? (on ? 'is-on' : '') : 'is-off'} ${rec ? 'has-rec' : ''}`}>
      <div className="device-head">
        <span className={`device-icon ${online && on ? 'is-on' : ''}`}><Icon size={26} aria-hidden /></span>
        <div><h2>{name}</h2><strong className="device-state">{state}</strong></div>
        {/* 추천은 상태 옆에 둔다: 추천이 떠도 두 장치 카드의 줄이 어긋나지 않게 */}
        {rec && <p className="device-rec"><strong>{rec.title}</strong>{rec.reason}</p>}
      </div>
      <div className="device-actions" role="group" aria-label={`${name} 원격 제어`}>
        {actions.map(([action, label]) => (
          <button
            key={action} type="button" aria-label={`${name} ${label}`} className={`btn ${rec?.action === action ? 'btn-primary' : ''}`}
            disabled={!online || Boolean(pending)} onClick={() => control.send(id, action)}
          >{label}</button>
        ))}
      </div>
      <p role="status" className={`device-note ${result && !result.ok ? 'txt-bad' : 'muted'}`}>
        {pending === id ? '명령을 보내고 장치를 확인하고 있어요' : result ? result.text : ''}
      </p>
    </Card>
  )
}
