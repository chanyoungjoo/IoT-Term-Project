// 라이브 모드 화면의 공통 틀: 받은 값이 없으면 "데이터 없음", 끊기면 안내를 띄운다 (더미로 채우지 않음).
import { RadioTower, TriangleAlert } from 'lucide-react'
import { useLive } from './api.js'
import { Card } from './ui.jsx'

// title·children은 받은 값(view)으로 그리는 함수
export default function LiveFrame({ emptyTitle, title, children }) {
  const live = useLive()
  const v = live.view
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{v && title ? title(v) : emptyTitle}</h1>
          <p className="page-sub">{v?.virtual ? '가상 센서값 (시연용)' : '실제 센서값'} · {live.ageText}</p>
        </div>
      </div>

      {/* 아직 한 번도 받지 못함 */}
      {!v && (
        <Card>
          <div className="live-empty" role="status">
            <RadioTower size={40} aria-hidden color="var(--text-sub)" />
            <h2>데이터 없음</h2>
            <p>{live.ageText}</p>
            <p className="muted">센서 ESP32와 엣지 서버(라즈베리파이)가 켜져 있는지 확인해 주세요.</p>
            {live.error && <p className="muted">연결 오류: {live.error}</p>}
          </div>
        </Card>
      )}

      {/* 받다가 끊김: 마지막 값은 보여 주되, 지금 값이 아니라는 걸 분명히 알린다 */}
      {v && live.status === 'stale' && (
        <div className="live-banner" role="alert">
          <TriangleAlert size={18} aria-hidden />
          새 값이 들어오지 않아요 · {live.ageText}. 아래는 마지막으로 받은 값이에요.
        </div>
      )}
      {v && children(v)}
    </>
  )
}
