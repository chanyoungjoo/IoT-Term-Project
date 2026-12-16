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
        id="window" icon={Grid2x2} name="창문" data={win} state={windowText(win)} on={win?.open} recommend={windowRec?.action}
        actions={[['open', '창문 열기'], ['close', '창문 닫기']]}
        hint={windowRec ? `${windowRec.title}. ${windowRec.reason}` : '지금은 추천이 없어요. 필요하면 직접 여닫을 수 있어요.'}
      />
      <DeviceCard
        id="purifier" icon={Fan} name="공기청정기" data={purifier} state={purifierText(purifier)} on={purifier?.power}
        actions={[['on', '공기청정기 켜기'], ['off', '공기청정기 끄기']]}
        hint="직접 조작하면 10분 동안 자동 제어가 멈춰요."
      />
    </>
  )
}

// 열림 감지가 틀릴 수도 있어서, 이미 그 상태로 보여도 버튼을 잠그지 않는다
function DeviceCard({ id, icon: Icon, name, data, state, on, recommend, actions, hint }) {
  const { pending, message, device } = useControl()
  const online = Boolean(data?.online)
  const result = device === id && message
  return (
    <Card className="device-card">
      <div className="device-head">
        <span className={`device-icon ${online && on ? 'is-on' : ''}`}><Icon size={26} aria-hidden /></span>
        <div><h2>{name}</h2><strong className="device-state">{state}</strong></div>
      </div>
      <div className="device-actions" role="group" aria-label={`${name} 원격 제어`}>
        {actions.map(([action, label]) => (
          <button
            key={action} type="button" className={`btn ${recommend === action ? 'btn-primary' : ''}`}
            disabled={!online || Boolean(pending)} onClick={() => control.send(id, action)}
          >{label}</button>
        ))}
      </div>
      <p role="status" className={`device-note ${result && !result.ok ? 'txt-bad' : 'muted'}`}>
        {pending === id ? '명령을 보내고 장치를 확인하고 있어요' : result ? result.text : online ? hint : '장치가 연결되면 조작할 수 있어요.'}
      </p>
    </Card>
  )
}
