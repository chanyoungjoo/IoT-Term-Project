// 아래 탭으로 모든 화면이 열리는지 (콘솔 에러는 fixtures/test.js가 자동으로 확인)
import { test, expect, appLoginAsTeacher, goTab, visible } from '../fixtures/app.js'

const TABS = [
  { tab: '제어', heading: '장치 제어' },
  { tab: 'AirChat', heading: 'AirChat' },
  { tab: '기록', heading: '오늘의 공기 기록' },
  { tab: '설정', heading: '설정' },
]

test('아래 탭을 누르면 각 화면이 열린다', async ({ page }) => {
  await appLoginAsTeacher(page)
  for (const t of TABS) {
    await goTab(page, t.tab)
    await expect(visible(page.getByRole('heading', { name: t.heading, exact: true }))).toBeVisible()
  }
  await goTab(page, '홈')
  await expect(visible(page.getByRole('button', { name: /^교실 선택/ }))).toBeVisible()
})
