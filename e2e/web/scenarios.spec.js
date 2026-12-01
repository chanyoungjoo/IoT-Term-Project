// 시연용 시나리오 E2E — 더미 데이터의 모든 시나리오가 규칙대로 화면에 나오는지
// - 정답은 fixtures/expected.js가 더미 데이터 + 규칙으로 계산 (시나리오가 늘어나면 테스트도 자동으로 늘어남)
// - 아래 "고정 기대값"은 규칙이 바뀌어 정답 계산까지 같이 틀어지는 경우를 잡기 위한 기준점
import { test, expect, loginAsAdmin } from '../fixtures/test.js'
import { expectedFor, scenarioKeys, scenarios, FLOORS } from '../fixtures/expected.js'

// ─── 화면 요소 찾기 ───
const stat = (page, label) => page.locator('.stat').filter({ hasText: label })
const tile = (page, name) =>
  page.locator('.room-tile').filter({ has: page.locator('strong').getByText(name, { exact: true }) })
const metric = (t, label) =>
  t.locator('.tile-metric').filter({ has: t.page().locator('small').getByText(label, { exact: true }) }).locator('b')
const scenarioButton = (page, key) =>
  page.locator('.scenario').getByRole('button', { name: scenarios[key].label, exact: true })
const floorButton = (page, label) =>
  page.getByRole('group', { name: '층 선택' }).getByRole('button', { name: label, exact: true })

// 상단 요약 카드 확인
async function checkSummary(page, exp) {
  const rooms = stat(page, '관리 교실')
  await expect(rooms).toContainText(`정상 ${exp.sum.ok}`)
  await expect(rooms).toContainText(`주의 ${exp.sum.warn}`)
  await expect(rooms).toContainText(`경고 ${exp.sum.bad}`)

  const out = stat(page, '실외 PM2.5')
  await expect(out.locator('.stat-value')).toHaveText(`${exp.outPm}㎍/㎥`)
  await expect(out.locator('.stat-sub')).toContainText(exp.outLabel)

  await expect(stat(page, '공기청정기 가동').locator('.stat-value')).toContainText(String(exp.sum.purifiersOn))
}

// 층마다 교실 카드(상태, PM2.5, CO₂, 공기청정기) 확인
async function checkTiles(page, exp) {
  for (const f of FLOORS) {
    await floorButton(page, f.label).click()
    for (const r of exp.rooms.filter((x) => x.floor === f.id)) {
      const t = tile(page, r.name)
      await expect(t.locator('.badge'), `${r.name} 상태`).toHaveText(r.status)
      await expect(metric(t, 'PM2.5'), `${r.name} PM2.5`).toHaveText(`${r.pm25}㎍/㎥`)
      await expect(metric(t, 'CO₂'), `${r.name} CO₂`).toHaveText(`${r.co2}ppm`)
      await expect(t.locator('.dot-text'), `${r.name} 공기청정기`).toHaveText(`공기청정기 ${r.purifier}`)
    }
  }
}

// 바뀐 교실을 눌러서 오른쪽 패널의 환기 판단(규칙) 확인
async function checkPatchedRooms(page, exp) {
  for (const id of exp.patchedRoomIds) {
    const r = exp.rooms.find((x) => x.id === id)
    await floorButton(page, FLOORS.find((f) => f.id === r.floor).label).click()
    await tile(page, r.name).click()
    const panel = page.locator('.room-panel')
    await expect(panel.getByRole('heading', { level: 2 })).toHaveText(r.name)
    await expect(panel.locator('.badge')).toHaveText(r.status)
    await expect(panel.locator('.decision strong')).toHaveText(r.decision)
  }
}

// 실시간 알림 카드 확인
async function checkAlerts(page, exp) {
  const list = page.locator('.alert-list')
  for (const text of exp.alerts) await expect(list.getByText(text, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page)
})

test('처음 상태가 더미 데이터·규칙대로 보인다', async ({ page }) => {
  const exp = expectedFor('base')
  // 고정 기대값 (dummyData.js 주석: 정상 20 / 주의 3 / 경고 1, 실외 28 보통)
  expect([exp.sum.ok, exp.sum.warn, exp.sum.bad]).toEqual([20, 3, 1])
  await checkSummary(page, exp)
  await checkTiles(page, exp)
  await checkAlerts(page, exp)
})

// 시나리오별 고정 기대값: 규칙(rules.js)이나 데이터가 의도와 다르게 바뀌면 여기서 걸린다
const ANCHORS = {
  pm: { room: '2학년 5반', status: '경고', purifier: '가동 중' },          // 실내 PM2.5 47 ≥ 35 → 규칙 1
  co2: { room: '2학년 1반', status: '주의', purifier: '대기' },            // CO₂ 1,240 ≥ 1,000, 실외 양호 → 환기
  outdoorBad: { outPm: '41', outLabel: '나쁨' },                           // 실외 41 ≥ 36
}

for (const key of scenarioKeys) {
  test(`시나리오 [${scenarios[key].label}] 규칙대로 화면에 반영된다`, async ({ page }) => {
    const exp = expectedFor(key)
    const a = ANCHORS[key]
    if (a?.room) {
      const r = exp.rooms.find((x) => x.name === a.room)
      expect([r.status, r.purifier]).toEqual([a.status, a.purifier])
    }
    if (a?.outPm) expect([exp.outPm, exp.outLabel]).toEqual([a.outPm, a.outLabel])

    await scenarioButton(page, key).click()
    await expect(scenarioButton(page, key)).toHaveAttribute('aria-pressed', 'true')

    await checkSummary(page, exp)
    await checkTiles(page, exp)
    await checkPatchedRooms(page, exp)
    await checkAlerts(page, exp)
  })
}

test('"처음 상태로 되돌리기"를 누르면 처음 상태로 돌아온다', async ({ page }) => {
  await scenarioButton(page, scenarioKeys[0]).click()
  await page.locator('.scenario').getByRole('button', { name: '처음 상태로 되돌리기' }).click()
  await checkSummary(page, expectedFor('base'))
})

test('공기청정기를 수동으로 끄면 자동 판정이 다시 켜지 않는다', async ({ page }) => {
  // 미세먼지 상승: 2학년 5반 공기청정기가 자동으로 켜진 상태에서 시작
  await scenarioButton(page, 'pm').click()
  await floorButton(page, '2층').click()
  const t = tile(page, '2학년 5반')
  await t.click()
  await expect(t.locator('.dot-text')).toHaveText('공기청정기 가동 중')

  const panel = page.locator('.room-panel')
  await panel.getByRole('switch', { name: '공기청정기 전원' }).click()

  // 전원 끄기 → 수동 모드로 바뀌고, PM2.5가 높아도 꺼진 상태 유지
  await expect(panel.getByRole('switch', { name: '공기청정기 전원' })).toHaveAttribute('aria-checked', 'false')
  await expect(panel.getByRole('switch', { name: '자동 제어' })).toHaveAttribute('aria-checked', 'false')
  await expect(t.locator('.dot-text')).toHaveText('공기청정기 대기')
  await expect(t.locator('.badge')).toHaveText('경고')
})
