// 사용자 앱 제어 탭 E2E — 공기청정기 전원·풍량, 자동 제어 전환
import { test, expect, appLoginAsTeacher, goTab, visible } from '../fixtures/app.js'

test.beforeEach(async ({ page }) => {
  await appLoginAsTeacher(page)
  await goTab(page, '제어')
})

test('공기청정기를 직접 켜면 수동 모드로 바뀐다 (자동 규칙이 덮어쓰지 않게)', async ({ page }) => {
  const power = visible(page.getByRole('switch', { name: '공기청정기 전원' }))
  const auto = visible(page.getByRole('switch', { name: '공기청정기 자동 제어' }))
  await expect(visible(page.getByText('꺼져 있어요', { exact: true }))).toBeVisible()
  await expect(auto).toBeChecked()

  await power.click()
  await expect(power).toBeChecked()
  await expect(visible(page.getByText(/^수동으로 가동 중 · 풍량/))).toBeVisible()
  await expect(auto).not.toBeChecked()
})

test('풍량을 고르면 그 풍량으로 가동한다', async ({ page }) => {
  await visible(page.getByRole('radiogroup', { name: '풍량' })).getByRole('radio', { name: '강', exact: true }).click()
  await expect(visible(page.getByText('수동으로 가동 중 · 풍량 강', { exact: true }))).toBeVisible()
  await expect(visible(page.getByRole('switch', { name: '공기청정기 전원' }))).toBeChecked()
})
