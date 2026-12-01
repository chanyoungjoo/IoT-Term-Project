// 사용자 앱 홈 E2E — 시연용 상태(정상 / CO₂ 높음 / 실외 나쁨)마다 판정·창문 추천이 규칙대로 보이는지
// 정답은 fixtures/expected-app.js가 더미 데이터 + 규칙으로 계산, ANCHORS는 꼭 지켜야 할 고정 기대값
import { test, expect, appLoginAsTeacher, goTab, visible } from '../fixtures/app.js'
import { appHomeStates, DEMO_LABEL, homeExpected, currentTeacher, roomName } from '../fixtures/expected-app.js'

const demoButton = (page, key) =>
  visible(page.getByRole('radiogroup', { name: '시연용 상태' })).getByRole('radio', { name: DEMO_LABEL[key], exact: true })

async function checkHome(page, exp) {
  await expect(visible(page.getByRole('button', { name: `교실 선택: 지금 ${exp.roomName}` }))).toBeVisible()
  await expect(visible(page.getByRole('heading', { name: exp.title, exact: true }))).toBeVisible()
  await expect(visible(page.getByLabel(exp.co2Label, { exact: true }))).toBeVisible()
  await expect(visible(page.getByLabel(exp.outLabel, { exact: true }))).toBeVisible()
  await expect(visible(page.getByLabel(exp.inBar, { exact: true }))).toBeVisible()
  await expect(visible(page.getByLabel(exp.outBar, { exact: true }))).toBeVisible()
  await expect(visible(page.getByText(exp.windowState, { exact: true }))).toBeVisible()
  await expect(visible(page.getByRole('button', { name: exp.windowButton, exact: true }))).toBeVisible()
  if (exp.recTitle) await expect(visible(page.getByText(exp.recTitle, { exact: true }))).toBeVisible()
  else await expect(visible(page.getByText('지금은 추천이 없어요', { exact: false }))).toBeVisible()
}

// 시연 상태별 고정 기대값: 규칙(rules.js)이나 데이터가 의도와 다르게 바뀌면 여기서 걸린다
const ANCHORS = {
  normal: { title: '공기가 깨끗해요', recTitle: null, windowState: '닫혀 있어요' },
  co2: { recTitle: '창문 열기를 권장해요', windowState: '닫혀 있어요' },     // CO₂ 1,180 ≥ 1,000, 실외 28 양호
  outdoorBad: { recTitle: '창문 닫기를 권장해요', windowState: '열려 있어요' }, // 실외 58 ≥ 36, 창문 열림
}

test.beforeEach(async ({ page }) => {
  await appLoginAsTeacher(page)
})

for (const key of Object.keys(appHomeStates)) {
  test(`홈 [${DEMO_LABEL[key] ?? key}] 상태가 규칙대로 보인다`, async ({ page }) => {
    const exp = homeExpected(key)
    for (const [k, v] of Object.entries(ANCHORS[key] ?? {})) expect(exp[k], `고정 기대값 ${k}`).toBe(v)

    await demoButton(page, key).click()
    await checkHome(page, exp)
  })
}

test('추천대로 창문을 열면 홈과 제어 탭에 같이 반영된다', async ({ page }) => {
  await demoButton(page, 'co2').click()
  await expect(visible(page.getByText('창문 열기를 권장해요', { exact: true }))).toBeVisible()

  await visible(page.getByRole('button', { name: '창문 열기', exact: true })).click()
  await expect(visible(page.getByText('열려 있어요', { exact: true }))).toBeVisible()
  await expect(visible(page.getByText('방금 창문을 열었어요', { exact: true }))).toBeVisible()
  await expect(visible(page.getByText('창문 열기를 권장해요', { exact: true }))).toHaveCount(0) // 열었으니 추천 사라짐

  // 제어 탭 창문 카드에도 같은 상태 (이 문구는 앱에서 연 기록이 있을 때만 나옴)
  await goTab(page, '제어')
  await expect(visible(page.getByText('방금 앱에서 열었어요', { exact: true }))).toBeVisible()
})

test('교실을 바꾸면 그 교실 값이 보이고, 시연값은 2학년 2반에만 적용된다', async ({ page }) => {
  const next = currentTeacher.roomIds.find((id) => id !== currentTeacher.defaultRoomId)
  await demoButton(page, 'co2').click()
  await visible(page.getByRole('button', { name: /^교실 선택/ })).click()

  const exp = homeExpected('co2', next) // 시연값이 아닌 그 교실의 더미값
  expect(exp.isDemo).toBe(false)
  await expect(visible(page.getByRole('button', { name: `교실 선택: 지금 ${roomName(next)}` }))).toBeVisible()
  await expect(visible(page.getByText('시연값은 2학년 2반에만 적용돼요', { exact: false }))).toBeVisible()
  await checkHome(page, exp)
})
