// 라이브 모드의 추이·제어 이력. 서버가 저장한 실제 기록만 보여 주고, 없으면 안내 문구 (더미로 채우지 않음).
// 추이(/api/trend)·제어 이력(/api/history) 모두 서버 SQLite
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { controlText, kstAt } from '../../shared/live.js'
import { useHistory, useTrend } from './api.js'
import { COLORS, REDUCED } from './format.js'
import { Card } from './ui.jsx'

const HOUR = 3600_000
const hourText = (t) => new Date(t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }) // "10시"

// 가상 센서 값이 섞인 연속 구간 [[시작, 끝], …] — 그래프에 옅게 칠해서 진짜 기록과 구분한다
function simRanges(points) {
  const out = []
  for (const p of points) {
    if (!p.sim) continue
    const last = out[out.length - 1]
    if (last && p.t - last[1] <= 10 * 60_000) last[1] = p.t
    else out.push([p.t, p.t])
  }
  return out
}

function Empty({ title, children }) {
  return <div className="pending-chart"><p><strong>{title}</strong>{children}</p></div>
}

// lines: [{ key: 'pm25', name: '실내', color }], limit: 기준선 값
export function TrendChart({ title, lines, limit, unit }) {
  const { data, error, at } = useTrend()
  const points = data?.points ?? []
  const shown = points.filter((p) => lines.some((l) => p[l.key] != null))
  const legend = (
    <span className="legend">
      {lines.map((l) => <span key={l.key}><i className="lg-line" style={{ borderColor: l.color }} />{l.name}</span>)}
    </span>
  )
  if (!shown.length) {
    return (
      <Card title={title} extra={legend}>
        {!data && error
          ? <Empty title="추이를 불러오지 못했어요">서버에 다시 연결되면 보여요.</Empty>
          : <Empty title="아직 저장된 기록이 없어요">센서 값이 쌓이면 10분 평균으로 그려져요.</Empty>}
      </Card>
    )
  }
  // 시간축 끝은 값을 받은 시각: 화면이 5초마다 다시 그려져도 축이 그대로라 선이 매번 처음부터 그려지지 않는다
  const now = at
  const top = Math.ceil(Math.max(limit, ...shown.flatMap((p) => lines.map((l) => p[l.key] ?? 0))) * 1.15)
  const sims = simRanges(shown)
  const last = shown[shown.length - 1]
  return (
    <Card title={title} extra={legend}>
      <div className="chart" role="img" aria-label={`${title}, 최근 값 ${lines.map((l) => `${l.name} ${last[l.key] ?? '없음'}${unit}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={shown} margin={{ top: 16, right: 16, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke={COLORS.border} />
            <XAxis dataKey="t" type="number" scale="time" domain={[now - 24 * HOUR, now]} ticks={Array.from({ length: 9 }, (_, i) => now - (8 - i) * 3 * HOUR)}
              tickFormatter={(t) => (now - t < HOUR ? '지금' : hourText(t))} tickLine={false} axisLine={false} tick={{ fill: COLORS.sub, fontSize: 12 }} />
            <YAxis domain={[0, top]} tickLine={false} axisLine={false} tick={{ fill: COLORS.sub, fontSize: 12 }} />
            {sims.map(([a, b]) => <ReferenceArea key={a} x1={a - 5 * 60_000} x2={b + 5 * 60_000} fill={COLORS.primaryLight} fillOpacity={0.25} />)}
            <ReferenceLine y={limit} stroke={COLORS.bad} strokeDasharray="4 4" label={{ value: `기준 ${limit.toLocaleString('ko-KR')}`, position: 'insideTopRight', fill: COLORS.bad, fontSize: 12 }} />
            {lines.map((l) => (
              <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={3} dot={false} connectNulls={false} isAnimationActive={!REDUCED} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {sims.length > 0 && <p className="muted chart-note">파란 구간은 가상 센서 값이에요.</p>}
    </Card>
  )
}

// 장치가 실제로 움직인 기록 (최근 하루). 방식: 버튼(웹·앱) · 예약(AirChat) · 자동(Rule 엔진) · 현장
export function ControlLog({ title = '최근 제어 이력', limit = 8 }) {
  const { data, error } = useHistory(1)
  const rows = (data?.events ?? []).filter((e) => e.kind === 'control').slice(0, limit)
  const empty = !data && error ? '제어 이력을 불러오지 못했어요.' : '오늘은 아직 장치가 움직인 기록이 없어요.'
  return (
    <Card title={title}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>시각</th><th>장치</th><th>동작</th><th>방식</th></tr></thead>
          <tbody>
            {rows.length ? rows.map((e) => {
              const t = controlText(e)
              return (
                <tr key={e.id}>
                  <td className="num">{kstAt(e.at)}</td>
                  <td>{t.device}{e.sim ? <span className="muted"> (가상)</span> : null}</td>
                  <td>{t.action}</td>
                  <td><span className={`mode-pill ${e.by === 'auto' ? 'auto' : 'manual'}`}>{t.by}</span></td>
                </tr>
              )
            }) : <tr><td colSpan={4} className="empty">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
