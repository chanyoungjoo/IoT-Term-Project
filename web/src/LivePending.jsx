// 실제 기록을 저장하기 전의 추이·이력 자리. 시연 모드와 같은 모양만 두고, 값은 지어내지 않는다.
// shortcut: 기록 조회 API를 연결하면 시연 모드의 그래프·표로 바꾼다
import { Card } from './ui.jsx'

export function PendingChart({ title, extra }) {
  return (
    <Card title={title} extra={extra}>
      <div className="pending-chart"><p><strong>아직 저장된 기록이 없어요</strong>기록 저장을 연결하면 시간별 추이가 여기에 그려져요.</p></div>
    </Card>
  )
}

export function PendingLog({ title = '최근 제어 이력' }) {
  return (
    <Card title={title}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>시각</th><th>장치</th><th>동작</th><th>방식</th></tr></thead>
          <tbody><tr><td colSpan={4} className="empty">기록 저장을 연결하면 자동·수동·예약 동작이 여기에 쌓여요.</td></tr></tbody>
        </table>
      </div>
    </Card>
  )
}
