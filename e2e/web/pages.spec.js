// 모든 화면이 에러 없이 열리는지 (콘솔 에러는 fixtures/test.js가 자동으로 확인)
import { test, expect, loginAsAdmin } from '../fixtures/test.js'

// 주 메뉴 → 화면 제목
const MENU = [
  { label: '교실별 모니터링', path: '/monitoring', title: '교실별 모니터링' },
  { label: '장치 제어', path: '/devices', title: '장치 제어' },
  { label: '알림 이력', path: '/alerts', title: '알림 이력' },
  { label: '설정', path: '/settings', title: '설정' },
  { label: '대시보드', path: '/', title: '전체 교실 공기질 현황' },
]

test('주 메뉴를 누르면 각 화면이 열린다', async ({ page }) => {
  await loginAsAdmin(page)
  const nav = page.getByRole('navigation', { name: '주 메뉴' })
  for (const m of MENU) {
    await nav.getByRole('link', { name: m.label }).click()
    await expect(page).toHaveURL(m.path)
    await expect(page.getByRole('heading', { level: 1, name: m.title })).toBeVisible()
  }
})

test('교실 상세 화면이 열린다', async ({ page }) => {
  await loginAsAdmin(page)
  await page.goto('/monitoring/2-2')
  await expect(page.getByRole('heading', { level: 1, name: /2학년 2반/ })).toBeVisible()
})

test('대시보드의 "교실 상세" 버튼으로 선택한 교실 화면에 간다', async ({ page }) => {
  await loginAsAdmin(page)
  await page.locator('.room-panel').getByRole('link', { name: '교실 상세' }).click()
  await expect(page).toHaveURL('/monitoring/2-2')
})

test('없는 교실이면 안내 화면이 뜬다', async ({ page }) => {
  await loginAsAdmin(page)
  await page.goto('/monitoring/no-room')
  await expect(page.getByRole('heading', { level: 1, name: '교실을 찾을 수 없어요' })).toBeVisible()
})

test('없는 주소면 안내 화면이 뜬다', async ({ page }) => {
  await loginAsAdmin(page)
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { level: 1, name: '페이지를 찾을 수 없어요' })).toBeVisible()
})

test('회원가입·계정 찾기 화면은 로그인 없이 열린다', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('link', { name: '회원가입' }).click()
  await expect(page).toHaveURL(/\/signup$/)
  await page.goto('/find')
  await expect(page).toHaveURL(/\/find$/)
})
